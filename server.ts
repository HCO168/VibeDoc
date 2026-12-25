// VibeDoc local server: rule board, feature documents, table requests, project documents, code map and
// relationship graph for every registered project (~/.config/vibedoc/projects.json), on http://127.0.0.1:<port>.
//   vibedoc serve          all registered projects (the repository you run it in is registered first)
//   vibedoc serve --only   just the repository found from the current directory (or VIBEDOC_REPO)
// Port: PORT, else the `port` of the repository it runs in, else 4870. Listens on loopback only and answers only
// requests addressed to 127.0.0.1/localhost; writes need the per-start token embedded in the served page. A hosted
// copy of the board (web.ts, `vibedoc web on`) gets the token from /api/session once its origin is allowed.
// Per-project API lives under /api/p/<project id>/.
import { defaultLang, dictionary, lang, tr, withLanguage } from "./i18n.ts";
import { createServer, type IncomingMessage } from "node:http";
import { existsSync, readFileSync, realpathSync, watch } from "node:fs";
import { join, dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { randomBytes } from "node:crypto";
import { CONFIG_FILE, findRoot, loadConfig } from "./config.ts";
import { addProject, listProjects, projectIds, registryFile, removeProject, unsuitable } from "./registry.ts";
import { spawnSync } from "node:child_process";
import { runSearch } from "./knowledgeWorker.ts";
import { Project, send } from "./project.ts";
import { listBranches, setBoardBranch } from "./board.ts";
import { loadCatalog, loadPresets } from "./catalog.ts";
import { skillDir } from "./skill.ts";
import { WEB_API_VERSION, gate, localOnly } from "./web.ts";

const here = dirname(fileURLToPath(import.meta.url));
const VERSION = JSON.parse(readFileSync(join(here, "package.json"), "utf8")).version as string;
const only = process.argv.includes("--only");
const token = randomBytes(24).toString("hex");

let cwdRoot: string | null = null;
try {
  cwdRoot = findRoot();
} catch {}
if (only && !cwdRoot) throw new Error(tr`--only 需要在含 ${CONFIG_FILE} 的仓库里运行`);
if (!only && cwdRoot) addProject(cwdRoot);
const port = Number(process.env.PORT ?? (cwdRoot ? loadConfig(cwdRoot).port : 4870));

const projects = new Map<string, Project>();
function loadProjects() {
  const roots = (only ? [cwdRoot!] : listProjects()).filter((r) => existsSync(join(r, CONFIG_FILE)));
  const ids = projectIds(roots);
  const wanted = new Map(roots.map((r) => [ids.get(r)!, r]));
  for (const [id, p] of projects) {
    if (wanted.get(id) !== p.repo) {
      p.close();
      projects.delete(id);
    }
  }
  for (const [id, root] of wanted) {
    if (projects.has(id)) continue;
    try {
      const { language } = loadConfig(root);
      projects.set(id, withLanguage(language, () => new Project(id, root, !only, () => reopen(id))));
    } catch (error) {
      console.error(tr`vibedoc: 无法加载 ${root}: ${(error as Error).message}`);
    }
  }
  for (const p of projects.values()) p.emit("projects");
}
// Reopens a project so its board picks the newest copy again (board.ts), keeping the open pages' live connection.
function reopen(id: string) {
  const p = projects.get(id);
  if (!p) return;
  p.emit("reopen");
  p.close();
  projects.delete(id);
  loadProjects();
}
loadProjects();
if (!only) {
  // The registry changes when `vibedoc add/remove/init` runs elsewhere.
  const dir = dirname(registryFile());
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (existsSync(dir)) watch(dir, () => {
    clearTimeout(timer);
    timer = setTimeout(loadProjects, 300);
  });
}

const UPLOAD_LIMIT = 20 * 1024 * 1024;
async function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error(tr("请求太大")), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const from = gate(req, res, port);
  if (!from) return;
  if (from === "web" && localOnly(req.method ?? "GET", url.pathname)) return send(res, 403, { error: tr("增减项目、登记插件和停止服务只能在本机看板或命令行里操作") });
  try {
    if (req.method === "GET" && url.pathname === "/") {
      const html = readFileSync(join(here, "web/index.html"), "utf8").replace("__BOARD_TOKEN__", token)
        .replace("__BOARD_LANG__", only ? lang() : defaultLang())
        .replace("/*__BOARD_EN__*/ null", () => JSON.stringify(dictionary()).replace(/</g, "\\u003c"));
      // Not framable: another page must not overlay the board and steer clicks.
      res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
      res.setHeader("X-Frame-Options", "DENY");
      return send(res, 200, html, "text/html; charset=utf-8");
    }
    // A hosted board page (allowed origin) fetches the write token here; the local page has it embedded.
    if (req.method === "GET" && url.pathname === "/api/session") return send(res, 200, { app: "vibedoc", version: VERSION, api: WEB_API_VERSION, token, mode: only ? "only" : "registry", from });
    if (req.method === "GET" && url.pathname === "/api/health") {
      return send(res, 200, { app: "vibedoc", version: VERSION, api: WEB_API_VERSION, mode: only ? "only" : "registry", root: cwdRoot, roots: [...projects.values()].map((p) => p.repo), pid: process.pid });
    }
    if (req.method === "GET" && url.pathname === "/api/module-catalog") return send(res, 200, { groups: loadCatalog(), presets: loadPresets(), skill: skillDir() });
    if (req.method === "GET" && url.pathname === "/api/projects") {
      await Promise.all([...projects.values()].map((p) => p.ready));
      return send(res, 200, { projects: [...projects.values()].map((p) => withLanguage(p.cfg.language, () => p.info())), mode: only ? "only" : "registry" });
    }
    if (req.method !== "GET" && url.pathname.startsWith("/api/")) {
      if (req.headers["x-board-token"] !== token) return send(res, 403, { error: tr("缺少或错误的看板令牌，请刷新页面") });
    }
    if (req.method === "POST" && url.pathname === "/api/shutdown") {
      send(res, 200, { success: true });
      console.log(tr("VibeDoc: 收到停止请求，退出"));
      setTimeout(() => process.exit(0), 100);
      return;
    }
    // Adding a project from the board: an existing VibeDoc repository, or (with `init`) any folder,
    // which gets `vibedoc init` first. Removing only unregisters; files stay.
    if (req.method === "POST" && url.pathname === "/api/projects") {
      if (only) return send(res, 409, { error: tr("只服务单个仓库时不能增加项目") });
      const data = JSON.parse((await readBody(req, 64 * 1024)).toString("utf8") || "{}");
      const dir = resolve(String(data.path ?? "").trim().replace(/^~(?=[\\/]|$)/, () => homedir()));
      if (!String(data.path ?? "").trim() || !existsSync(dir)) return send(res, 400, { error: tr("文件夹不存在") });
      if (!existsSync(join(dir, CONFIG_FILE))) {
        if (!data.init) return send(res, 409, { error: tr("这个文件夹还没有 vibedoc.config.json"), needsInit: true });
        if (data.preset !== undefined && (typeof data.preset !== "string" || !/^[a-z][a-z0-9-]*$/.test(data.preset))) return send(res, 400, { error: tr("项目预设编号无效") });
        if (data.modules !== undefined && (!Array.isArray(data.modules) || data.modules.some((m: unknown) => typeof m !== "string" || !/^[a-z][a-z0-9_]*$/.test(m)))) return send(res, 400, { error: tr("标准模块编号无效") });
        const refused = unsuitable(dir);
        if (refused) return send(res, 400, { error: refused });
        const args = [join(here, `vibedoc${extname(fileURLToPath(import.meta.url))}`), "init", ...(data.language ? ["--language", String(data.language).slice(0, 40)] : []), ...(data.name ? ["--name", String(data.name)] : []),
          ...(data.preset ? ["--preset", data.preset] : []), ...(data.modules ? ["--modules", data.modules.join(",")] : []), ...(data.features ? ["--features"] : [])];
        const r = spawnSync(process.execPath, args, { cwd: dir, encoding: "utf8" });
        if (r.status !== 0) return send(res, 400, { error: tr`初始化失败：${(r.stderr || r.stdout).trim()}` });
      }
      addProject(dir);
      loadProjects();
      const roots = listProjects();
      const ids = projectIds(roots);
      return send(res, 201, { id: ids.get(roots.find((r) => r === dir || r === realpathSync(dir)) ?? dir) });
    }
    const removing = /^\/api\/projects\/([a-z0-9-]+)$/.exec(url.pathname);
    if (req.method === "DELETE" && removing) {
      if (only) return send(res, 409, { error: tr("只服务单个仓库时不能移除项目") });
      const p = projects.get(removing[1]);
      if (!p) return send(res, 404, { error: tr("没有这个项目") });
      removeProject(p.repo);
      loadProjects();
      return send(res, 200, { success: true });
    }
    const scoped = /^\/api\/p\/([a-z0-9-]+)(\/.*)$/.exec(url.pathname);
    if (scoped) {
      const project = projects.get(scoped[1]);
      if (!project) return send(res, 404, { error: tr("没有这个项目，请刷新页面") });
      await project.ready;
      if (req.method === "POST" && scoped[2] === "/knowledge") {
        const { query, analyze, cross } = JSON.parse((await readBody(req, 4096)).toString("utf8"));
        if (only && cross) throw new Error(tr("单仓模式不支持跨仓检索"));
        const visible = Object.fromEntries([...projects].map(([id, p]) => [id, p.root]));
        const result = await withLanguage(project.cfg.language, () => runSearch([project.root, query, analyze === true, cross === true, { id: scoped[1], repo: project.repo, visible }]));
        return send(res, 200, result);
      }
      // Switching the shown branch reloads the project on the new branch's board checkout.
      if (req.method === "POST" && scoped[2] === "/board/branch") {
        if (only) return send(res, 409, { error: tr("只服务单个仓库时看的就是当前文件夹") });
        const { branch } = JSON.parse((await readBody(req, 4096)).toString("utf8") || "{}");
        if (typeof branch !== "string" || !listBranches(project.repo).includes(branch)) return send(res, 400, { error: tr("没有这个分支") });
        if (project.board?.unpushed()) return send(res, 409, { error: tr`看板在 ${project.board.branch} 上还有未推送的修改，等推送完成再切换` });
        setBoardBranch(project.repo, branch);
        reopen(scoped[1]);
        return send(res, 200, projects.get(scoped[1])?.info() ?? {});
      }
      let data: any = {};
      if (req.method !== "GET") {
        const upload = scoped[2] === "/docs/sketches";
        const raw = await readBody(req, upload ? UPLOAD_LIMIT : 256 * 1024);
        data = upload ? raw : raw.length ? JSON.parse(raw.toString("utf8")) : {};
      }
      return await withLanguage(project.cfg.language, () => project.handle(req, res, scoped[2], url.searchParams, data));
    }
    send(res, 404, { error: "not found" });
  } catch (error) {
    const e = error as Error & { status?: number };
    if (!res.headersSent) send(res, e.status ?? 400, { error: e.message });
  }
});

server.listen(port, "127.0.0.1", () => {
  const list = [...projects.values()].map((p) => tr`${p.cfg.name}（${p.repo}${p.board?.remote ? ` · ${p.board.branch}` : ""}）`).join(tr("、")) || tr("（还没有项目，在仓库里运行 vibedoc init 或 vibedoc add）");
  console.log(tr`VibeDoc: http://127.0.0.1:${port}  ${only ? tr("仅本仓库") : tr("全部项目")}：${list}`);
});
