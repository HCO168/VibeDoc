import { tr } from "./i18n.ts";
import { posix, relative } from "./files.ts";
import { moduleMetadata } from "./modulemeta.ts";
// One repository served by VibeDoc: its config, rule/feature/table stores, the rest of the document system,
// the code map cache, file watchers, live-event clients, and the per-project API (`/api/p/<id>/...`, prefix removed).
import { existsSync, readFileSync, watch, type FSWatcher } from "node:fs";
import { join, basename, dirname, extname } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { decision } from "./knowledge.ts";
import { buildModel, loadModules } from "./codemap/model.ts";
import { toJson } from "./codemap/json.ts";
import { RuleStore, LAYERS, issueSection, issueType, outline, editableText, versionOf, kindsFor, type DocKind, type Layer, type RuleItem } from "./rules/store.ts";
import { specOf, normalize, formatSpec, toSql } from "./tables/spec.ts";
import { Roadmap } from "./docs/roadmap.ts";
import { DocSystem } from "./docs/store.ts";
import { syncAgents } from "./agents.ts";
import { loadConfig, type Config } from "./config.ts";
import { loadPlugins, pluginContext, pluginRules, type LoadedPlugin } from "./plugins.ts";
import { addModule, addPlugin } from "./configedit.ts";
import { applyStandardModules } from "./catalog.ts";
import { scaffoldPlugin } from "./skill.ts";
import { browserJson, fileJson, scan, type Scan } from "./index/fresh.ts";
import { isSource, plainSources } from "./index/sources.ts";
import { Board, listBranches } from "./board.ts";

export const send = (res: ServerResponse, status: number, data: unknown, type = "application/json; charset=utf-8") => {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data));
};

const view = (r: RuleItem) => ({
  id: r.id,
  module: r.module,
  layer: r.layer,
  section: r.section,
  title: r.title,
  body: r.body,
  status: r.status,
  effective: r.effective,
  target: r.meta?.target ?? null,
  date: r.meta?.date ?? null,
  impl: r.meta?.impl ?? [],
  note: r.meta?.note ?? null,
});
const tableView = (r: RuleItem) => {
  const spec = specOf(r);
  return { ...view(r), spec, sql: toSql(spec, r.id) };
};

// Status changes the user may make from the board; the AI sets the others through the `vibedoc` commands.
const HUMAN_MOVES: Record<string, string[]> = { new: ["parked"], parked: ["new"], confirm: ["doing", "new"], modified: [], doing: [], done: [], released: [], moved: [] };
const MEDIA: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml", ".pdf": "application/pdf" };

const debounce = (fn: () => void, ms: number) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(fn, ms);
  };
};

export class Project {
  id: string;
  // The registered folder; `root` is where files are read and written (the board checkout of the shown branch).
  repo: string;
  root: string;
  board: Board | null;
  cfg: Config;
  kinds: { rules: DocKind; features: DocKind; tables: DocKind; issues: DocKind };
  rules: RuleStore;
  features: RuleStore;
  tables: RuleStore;
  issues: RuleStore;
  docs: DocSystem;
  plugins: LoadedPlugin[] = [];
  pluginErrors: string[] = [];
  // Resolves once the plugins are loaded; requests wait for it.
  ready: Promise<void>;
  private codemap: string | null = null;
  private model: ReturnType<typeof buildModel> | null = null;

  private codeModel() {
    return this.model ??= buildModel(this.root, this.cfg);
  }
  // AI index scan (index/fresh.ts), rebuilt lazily after code, document or status changes.
  private indexScan: Scan | null = null;
  private clients = new Set<ServerResponse>();
  private watchers: FSWatcher[] = [];
  private pluginWatchers: FSWatcher[] = [];

  // `useBoard`: read the chosen branch through a board checkout (board.ts); off for `vibedoc serve --only`, which
  // serves the folder it runs in.
  // `reopen` is called when the folder in use falls behind origin; the server then reopens the project.
  constructor(id: string, repo: string, useBoard = true, reopen: () => void = () => {}) {
    this.id = id;
    this.repo = repo;
    const own = loadConfig(repo);
    this.board = useBoard && own.git.boardPush ? new Board(repo, own, () => this.emit("board", this.board!.info()), reopen) : null;
    const root = this.board?.dir ?? repo;
    this.root = root;
    this.cfg = loadConfig(root);
    this.kinds = kindsFor(this.cfg);
    this.rules = new RuleStore(root, new Map(), this.kinds.rules);
    this.features = new RuleStore(root, new Map(), this.kinds.features);
    // Table requests are filed per schema, so their files have no module title.
    this.tables = new RuleStore(root, new Map(), this.kinds.tables);
    this.issues = new RuleStore(root, new Map(), this.kinds.issues);
    this.docs = new DocSystem(root, this.cfg);
    this.rules.titles = this.features.titles = this.issues.titles = this.titles();
    this.watch();
    this.ready = this.loadPlugins();
  }

  private async loadPlugins() {
    const { plugins, errors } = await loadPlugins(this.root, this.cfg);
    for (const w of this.pluginWatchers) w.close();
    this.pluginWatchers = [];
    this.plugins = plugins;
    this.pluginErrors = errors;
    for (const e of errors) console.error(tr`vibedoc: ${this.id}: 插件加载失败：${e}`);
    for (const { plugin } of plugins) {
      for (const rel of plugin.watch ?? []) {
        const abs = join(this.root, rel);
        if (!existsSync(abs)) continue;
        const notify = debounce(() => this.emit("plugin", { name: plugin.name }), 400);
        try {
          this.pluginWatchers.push(watch(abs, { recursive: true }, () => notify()));
        } catch (error) {
          console.error(`vibedoc: ${this.id}: cannot watch ${rel}: ${(error as Error).message}`);
        }
      }
    }
  }
  private ctx(name: string) {
    return pluginContext(this.root, this.cfg, () => this.emit("plugin", { name }));
  }

  info() {
    const c = this.cfg;
    const defs = loadModules(this.root, c).modules;
    const metadata = new Map(defs.filter(m => m.metadata).map(m => [m.id, moduleMetadata(this.root, m.id, m.metadata!)]));
    return {
      id: this.id, name: c.name, root: this.repo, board: this.board?.info() ?? null, rulesDir: c.rulesDir, featuresDir: c.featuresDir, tablesDir: c.tablesDir, issuesDir: c.issuesDir,
      migrationsDir: c.codemap?.migrationsDir ?? null, codemap: !!c.codemap, index: !!c.index, docs: c.docs,
      agents: syncAgents(this.root, c, false, pluginRules(this.plugins)).filter((r) => r.state !== "unchanged").map((r) => r.file),
      plugins: this.plugins.map(({ plugin }) => ({ name: plugin.name, title: plugin.title ?? plugin.name, view: !!plugin.client })),
      pluginPaths: c.plugins,
      modulesFile: c.modulesFile,
      modules: [...this.titles(defs)].map(([id, title]) => ({ id, title, metadata: metadata.get(id) })),
      pluginErrors: this.pluginErrors,
    };
  }

  // Configured modules plus any module that already has a rule or feature file.
  titles(defs = loadModules(this.root, this.cfg).modules): Map<string, string> {
    const map = new Map(defs.map((m) => [m.id, m.title]));
    for (const s of [this.rules, this.features]) for (const m of s?.modules() ?? []) if (!map.has(m)) map.set(m, m);
    return map;
  }

  emit(event: string, data: unknown = {}) {
    for (const res of this.clients) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  close() {
    this.board?.close();
    for (const w of [...this.watchers, ...this.pluginWatchers]) w.close();
    for (const res of this.clients) res.end();
  }

  private scanIndex(): Scan {
    if (!this.cfg.index) throw Object.assign(new Error(tr("这个项目没有启用 AI 索引")), { status: 404 });
    return (this.indexScan ??= scan(this.root, this.cfg, this.codeModel()));
  }

  private codemapJson() {
    return (this.codemap ??= JSON.stringify(
      this.cfg.codemap ? toJson(this.codeModel()) : { disabled: true, modules: [...this.titles()].map(([id, title]) => ({ id, title })) },
    ));
  }

  private watch() {
    const refreshAll = (s: RuleStore, event: string) => () => {
      this.indexScan = null;
      for (const m of s.modules()) {
        try {
          s.refresh(m);
        } catch (error) {
          console.error(`vibedoc: ${this.id}: refresh ${s.kind.tag} ${m} failed: ${(error as Error).message}`);
        }
      }
      this.emit(event);
    };
    const onRules = debounce(refreshAll(this.rules, "rules"), 250);
    const onFeatures = debounce(refreshAll(this.features, "features"), 250);
    const onTables = debounce(refreshAll(this.tables, "tables"), 250);
    const onIssues = debounce(refreshAll(this.issues, "issues"), 250);
    const onDocs = debounce(() => {
      this.indexScan = null;
      this.emit("docs");
    }, 400);
    const onCode = debounce(() => {
      this.codemap = null;
      this.model = null;
      this.indexScan = null;
      this.cfg = loadConfig(this.root);
      this.docs = new DocSystem(this.root, this.cfg);
      this.rules.titles = this.features.titles = this.issues.titles = this.titles();
      this.ready = this.loadPlugins();
      this.ready.then(() => {
        this.emit("code");
        this.emit("projects");
      });
    }, 800);
    // Watch a directory, or (until it exists) its nearest existing ancestor filtered to paths inside it.
    const watchPath = (rel: string, cb: (file: string) => void) => {
      let dir = join(this.root, rel);
      while (!existsSync(dir) && dir !== this.root) dir = dirname(dir);
      if (!existsSync(dir)) return;
      const prefix = relative(dir, join(this.root, rel));
      try {
        this.watchers.push(watch(dir, { recursive: true }, (_e, file) => {
          if (!file) return;
          const f = posix(String(file));
          if (!prefix) cb(f);
          else if (f === prefix || f.startsWith(`${prefix}/`)) cb(f.slice(prefix.length + 1));
        }));
      } catch (error) {
        console.error(`vibedoc: ${this.id}: cannot watch ${rel}: ${(error as Error).message}`);
      }
    };
    const cfg = this.cfg;
    watchPath(cfg.rulesDir, (f) => f.endsWith(".md") && onRules());
    watchPath(cfg.featuresDir, (f) => f.endsWith(".md") && onFeatures());
    watchPath(cfg.tablesDir, (f) => f.endsWith(".md") && onTables());
    watchPath(cfg.issuesDir, (f) => f.endsWith(".md") && onIssues());
    for (const d of new Set([cfg.docs.root, cfg.docs.human, ...(cfg.docs.roadmap.startsWith(`${cfg.docs.root}/`) ? [] : [cfg.docs.roadmap])])) watchPath(d, () => onDocs());
    if (cfg.codemap) {
      const dirs = [...cfg.codemap.crates.map((c) => `${c.dir}/src`), ...(cfg.codemap.migrationsDir ? [cfg.codemap.migrationsDir] : []), ...cfg.codemap.frontendRoots, ...cfg.codemap.typescriptRoots, ...cfg.watch];
      for (const d of new Set(dirs)) watchPath(d, onCode);
      const config = cfg.codemap.tsconfig ?? "tsconfig.json";
      watchPath(dirname(config), f => f === basename(config) && onCode());
    }
    // Sources indexed file by file: watch the folders that hold them, and the files next to the config.
    const plain = plainSources(this.root, cfg);
    const dependency = /(^|\/)(node_modules|target|dist|build|\.[^/]+)(\/|$)/;
    for (const d of new Set(plain.filter((p) => p.includes("/")).map((p) => p.split("/")[0]))) watchPath(d, (f) => !dependency.test(f) && onCode());
    if (plain.length) this.watchers.push(watch(this.root, (_e, file) => { if (file && isSource(String(file))) onCode(); }));
    if (cfg.modulesFile) watchPath(dirname(cfg.modulesFile), (f) => f === basename(cfg.modulesFile!) && onCode());
    watchPath("vibedoc.config.json", () => onCode());
  }

  private featureDoc() {
    return {
      modules: this.features.modules().map((m) => {
        const text = this.features.read(m);
        return { module: m, title: this.rules.titles.get(m) ?? m, ...outline(text), text: editableText(text, this.kinds.features), version: versionOf(text) };
      }),
      items: this.features.all().map(view),
    };
  }

  // Requests under /api/p/<id>; `path` starts with "/". Writes arrive authenticated; `data` is parsed JSON,
  // or the raw bytes for an upload.
  handle(req: IncomingMessage, res: ServerResponse, path: string, query: URLSearchParams, data: any): void {
    const { rules, features, tables, issues, docs } = this;
    if (path === "/board" && req.method === "GET") return send(res, 200, { ...(this.board?.info() ?? { branch: null, status: "local" }), branches: this.board ? listBranches(this.repo, this.cfg.git.promotion) : [] });
    if (path === "/board/refresh" && req.method === "POST") {
      void (this.board?.refresh() ?? Promise.resolve()).then(() => send(res, 200, this.board?.info() ?? {}));
      return;
    }
    if (req.method !== "GET") {
      if (this.board && !this.board.writable) return send(res, 409, { error: tr`看板正在只读查看 ${this.board.branch}，切回可写的分支后再改` });
      // Whatever the request wrote is committed on the shown branch and pushed (board.ts).
      res.on("finish", () => { if (res.statusCode < 300) this.board?.changed(); });
    }
    const plug = /^\/plugins\/([a-z0-9-]+)\/(.+)$/.exec(path);
    if (plug) return this.handlePlugin(req, res, plug[1], plug[2], query, data);
    const roadmap = new Roadmap(this.root, this.cfg.docs.roadmap);
    if (req.method === "GET") {
      if (path === "/docs/roadmap") return send(res, 200, roadmap.overview());
      if (path === "/codemap") return send(res, 200, this.codemapJson());
      if (path === "/index") return send(res, 200, this.cfg.index ? browserJson(this.scanIndex()) : { disabled: true });
      if (path === "/index/file") return send(res, 200, fileJson(this.root, this.scanIndex(), query.get("path") ?? ""));
      if (path === "/rules") return send(res, 200, { items: rules.all().map(view) });
      if (path === "/features") return send(res, 200, this.featureDoc());
      if (path === "/tables") return send(res, 200, { items: tables.all().map(tableView) });
      if (path === "/issues") return send(res, 200, { items: issues.all().map((r) => ({ ...view(r), type: issueType(r.section) })) });
      if (path === "/docs") return send(res, 200, docs.overview());
      if (path === "/docs/changelogs") return send(res, 200, { items: docs.changelogs(Number(query.get("limit") ?? 400)) });
      if (path === "/docs/file") {
        const rel = query.get("path") ?? "";
        return send(res, 200, { path: rel, text: docs.readFile(rel) });
      }
      if (path === "/docs/raw") {
        const abs = docs.safePath(query.get("path") ?? "");
        const type = MEDIA[extname(abs).toLowerCase()];
        if (!type || !existsSync(abs)) return send(res, 404, { error: tr("文件不存在") });
        res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" });
        return void res.end(readFileSync(abs));
      }
      if (path === "/events") {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
        res.write("retry: 2000\n\n");
        this.clients.add(res);
        req.on("close", () => this.clients.delete(res));
        return;
      }
      return send(res, 404, { error: "not found" });
    }
    const known = (module: unknown) => typeof module === "string" && this.titles().has(module);
    const done = (event: string, status: number, body: unknown) => {
      this.emit(event);
      send(res, status, body);
    };
    // ---------- project setup ----------
    if (req.method === "POST" && path === "/modules") {
      // Either standard modules ({ standard: [ids], features }) or one custom module.
      const file = Array.isArray(data.standard)
        ? (applyStandardModules(this.root, this.cfg, data.standard.map(String), !!data.features), "standard")
        : addModule(this.root, this.cfg, data);
      this.cfg = loadConfig(this.root);
      this.docs = new DocSystem(this.root, this.cfg);
      this.codemap = null;
      this.model = null;
      this.indexScan = null;
      this.rules.titles = this.features.titles = this.titles();
      this.emit("projects");
      return done("code", 201, { file });
    }
    if (req.method === "POST" && (path === "/plugins" || path === "/plugins/new")) {
      const file = path === "/plugins" ? addPlugin(this.root, String(data.path ?? "")) : scaffoldPlugin(this.root, String(data.name ?? ""), data.title ? String(data.title) : undefined, !!data.view)[0];
      this.cfg = loadConfig(this.root);
      this.ready = this.loadPlugins();
      this.ready.then(() => this.emit("projects"));
      return send(res, 201, { file });
    }
    // ---------- documents ----------
    if (path === "/docs/roadmap" && (req.method === "POST" || req.method === "PUT")) {
      if (req.method === "PUT" && typeof data.version !== "string") return send(res, 400, { error: tr("缺少里程碑版本，请重新打开编辑面板") });
      const item = roadmap.save(String(data.id ?? ""), data, req.method === "PUT" ? data.version : undefined);
      return done("docs", req.method === "PUT" ? 200 : 201, { id: item.id });
    }
    if (req.method === "POST" && path === "/docs/questions") return done("docs", 201, { n: docs.addQuestion(String(data.title ?? ""), String(data.body ?? "")) });
    if (req.method === "POST" && path === "/docs/goals") {
      docs.addGoal(String(data.title ?? ""), String(data.text ?? ""));
      return done("docs", 201, { path: this.cfg.docs.goals });
    }
    if (req.method === "POST" && path === "/docs/totest") return done("docs", 201, { path: docs.saveMarkdown(this.cfg.docs.totest, String(data.name ?? ""), String(data.text ?? ""), false) });
    if (req.method === "POST" && path === "/docs/deliverables") return done("docs", 201, { path: docs.saveMarkdown(this.cfg.docs.deliverables, String(data.name ?? ""), String(data.text ?? ""), false) });
    if (req.method === "POST" && path === "/docs/changelogs") return done("docs", 201, { path: docs.newChangelog(String(data.role ?? ""), String(data.slug ?? ""), String(data.body ?? ""), { generic: data.generic === true || data.generic === "1" }) });
    const answer = /^\/docs\/questions\/(\d+)\/answer$/.exec(path);
    if (req.method === "POST" && answer) {
      docs.answerQuestion(Number(answer[1]), String(data.answer ?? ""));
      return done("docs", 200, { success: true });
    }
    if (req.method === "POST" && path === "/knowledge/decision") return done("docs", 201, { path: decision(this.root, data) });
    if (req.method === "POST" && path === "/docs/requests") return done("docs", 201, { path: docs.saveRequest(String(data.name ?? ""), String(data.text ?? "")) });
    if (req.method === "POST" && path === "/docs/sketches") return done("docs", 201, { path: docs.saveSketch(query.get("name") ?? "", data as Buffer) });
    if (req.method === "POST" && path === "/docs/todo/move") {
      if (typeof data.version !== "string") return send(res, 400, { error: tr("缺少待办版本，请刷新后重试") });
      docs.moveTodo(String(data.from ?? ""), Number(data.number), String(data.to ?? ""), String(data.evidence ?? ""), data.version);
      return done("docs", 200, { success: true });
    }
    if (req.method === "POST" && path === "/docs/todo") {
      docs.addTodo(String(data.section ?? ""), String(data.item ?? ""));
      return done("docs", 201, { success: true });
    }
    // ---------- rules ----------
    if (req.method === "POST" && path === "/rules") {
      if (!known(data.module)) return send(res, 400, { error: tr("未知模块") });
      if (!(LAYERS as readonly string[]).includes(data.layer)) return send(res, 400, { error: tr("未知层") });
      return done("rules", 201, view(rules.add(data.module, data.layer as Layer, String(data.title ?? ""), String(data.body ?? ""), data.target ? String(data.target) : null)));
    }
    // ---------- features ----------
    if (req.method === "POST" && path === "/features") {
      if (!known(data.module)) return send(res, 400, { error: tr("未知模块") });
      return done("features", 201, view(features.add(data.module, String(data.section ?? ""), String(data.title ?? ""), String(data.body ?? ""), null)));
    }
    const docPut = /^\/features\/doc\/([a-z0-9_]+)$/.exec(path);
    if (req.method === "PUT" && docPut) {
      if (!known(docPut[1])) return send(res, 400, { error: tr("未知模块") });
      features.replaceText(docPut[1], String(data.text ?? ""), String(data.version ?? ""));
      return done("features", 200, { success: true });
    }
    // ---------- issues: the type picks the `##` section ----------
    if (req.method === "POST" && path === "/issues") {
      if (!known(data.module)) return send(res, 400, { error: tr("未知模块") });
      const section = ["bug", "improvement"].includes(data.type) ? issueSection(data.type) : null;
      if (!section) return send(res, 400, { error: tr("类型只能是缺陷或改进") });
      return done("issues", 201, view(issues.add(data.module, section, String(data.title ?? ""), String(data.body ?? ""), null)));
    }
    // ---------- table requests: the board sends a structured spec and the server writes the Markdown ----------
    if (req.method === "POST" && path === "/tables/preview") {
      const spec = normalize(data.spec, false);
      return send(res, 200, { sql: toSql(spec, data.id ? String(data.id) : null), body: formatSpec(spec).body });
    }
    if (req.method === "POST" && path === "/tables") {
      const spec = normalize(data.spec);
      const { section, title, body } = formatSpec(spec);
      return done("tables", 201, tableView(tables.add(spec.schema, section, title, body, null)));
    }
    const tableEdit = /^\/tables\/([a-z0-9_]+-t\d+)$/.exec(path);
    if (req.method === "PUT" && tableEdit) {
      const current = tables.find(tableEdit[1]);
      // A request stays in its schema file and section; only the table name and content change.
      const spec = normalize({ ...data.spec, schema: current.module, op: specOf(current).op });
      const { title, body } = formatSpec(spec);
      return done("tables", 200, tableView(tables.edit(tableEdit[1], title, body)));
    }
    if (req.method === "DELETE" && tableEdit) {
      const current = tables.find(tableEdit[1]);
      if (!["new", "parked"].includes(current.effective)) return send(res, 409, { error: tr("AI 已经处理过这条，不能删除；不需要了可以搁置") });
      tables.remove(tableEdit[1]);
      return done("tables", 200, { success: true });
    }
    // ---------- shared edit / status for rules, features, tables and issues ----------
    const edit = /^\/(rules|features|issues)\/([a-z0-9_]+-[fi]?\d+)$/.exec(path);
    if (req.method === "PUT" && edit) {
      const s = edit[1] === "rules" ? rules : edit[1] === "issues" ? issues : features;
      return done(edit[1], 200, view(s.edit(edit[2], String(data.title ?? ""), String(data.body ?? ""))));
    }
    const move = /^\/(rules|features|tables|issues)\/([a-z0-9_]+-[fti]?\d+)\/status$/.exec(path);
    if (req.method === "POST" && move) {
      const s = move[1] === "rules" ? rules : move[1] === "features" ? features : move[1] === "issues" ? issues : tables;
      const current = s.find(move[2]);
      if (!HUMAN_MOVES[current.effective]?.includes(data.status)) return send(res, 409, { error: tr("这个状态需要由 AI 设置") });
      const item = s.setStatus(move[2], data.status);
      return done(move[1], 200, move[1] === "tables" ? tableView(item) : view(item));
    }
    send(res, 404, { error: "not found" });
  }

  // /plugins/<name>/client.js serves the plugin's browser script; other routes go to its get/post handlers.
  private handlePlugin(req: IncomingMessage, res: ServerResponse, name: string, route: string, query: URLSearchParams, data: any) {
    const loaded = this.plugins.find((p) => p.plugin.name === name);
    if (!loaded) return send(res, 404, { error: tr`没有插件 ${name}` });
    const { plugin, dir } = loaded;
    if (req.method === "GET" && route === "client.js") {
      if (!plugin.client) return send(res, 404, { error: tr("这个插件没有页面") });
      return send(res, 200, readFileSync(join(dir, plugin.client), "utf8"), "text/javascript; charset=utf-8");
    }
    const handler = req.method === "GET" ? plugin.get?.[route] : req.method === "POST" ? plugin.post?.[route] : undefined;
    if (!handler) return send(res, 404, { error: tr`插件 ${name} 没有 ${req.method} ${route}` });
    Promise.resolve()
      .then(() => handler(req.method === "GET" ? query : data, this.ctx(name)))
      .then((result) => send(res, 200, result ?? { success: true }))
      .catch((error) => send(res, (error as { status?: number }).status ?? 400, { error: (error as Error).message }));
  }
}
