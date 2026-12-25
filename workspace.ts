// 工作区配置只存在本机。定位任务时读模块元数据，选定目标之后才读取该模块的索引。
import { tr } from "./i18n.ts";
import { relative } from "./files.ts";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { CONFIG_FILE, loadConfig } from "./config.ts";
import { globToRegExp, loadModules } from "./codemap/model.ts";
import { listProjects, projectIds, registryFile } from "./registry.ts";
import { contextRevision, inspectTrees, startTree } from "./workspaceGit.ts";

type Project = { id: string; root: string; aliases: string[]; dependsOn: string[]; checks: string[] };
type Match = { project: string; module: string | null; reason: string; rank: number };
const validId = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const usage = [
  "vibedoc workspace list",
  tr("vibedoc workspace plan <任务或路径> [--project 项目] [--module 模块]"),
  tr("vibedoc workspace status <项目>"),
  tr("vibedoc workspace start <项目> <任务短名>"),
  tr("所有命令都可加 --json。只有 start 创建工作树。"),
].join("\n");

export function catalog() {
  const file = join(dirname(registryFile()), "workspace.json");
  let settings;
  try {
    settings = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  } catch {
    throw new Error(tr("无法读取本机 workspace.json，请检查文件权限和 JSON 格式"));
  }
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error(tr("workspace.json 必须是对象"));
  const definitions = settings?.projects ?? {};
  if (!definitions || Array.isArray(definitions) || typeof definitions !== "object") throw new Error(tr("workspace.json 的 projects 必须是对象"));
  const roots = new Map([...projectIds(listProjects())].map(([path, id]) => [id, path]));
  for (const [id, entry] of Object.entries(definitions)) {
    if (!validId.test(id) || !entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error(tr("项目配置无效 ") + id);
    const path = definitions[id].root;
    if (path !== undefined) {
      if (typeof path !== "string" || !isAbsolute(path)) throw new Error(id + tr(" 的 root 必须是绝对路径"));
      if (roots.has(id) && resolve(roots.get(id)!) !== resolve(path)) throw new Error(tr("项目编号已指向另一目录 ") + id);
      roots.set(id, resolve(path));
    }
    if (!roots.has(id)) throw new Error(tr("未登记的项目需要配置 root ") + id);
  }
  const projects = new Map<string, Project>();
  for (const [id, root] of roots) {
    const list = (key: string): string[] => {
      const items = definitions[id]?.[key] ?? [];
      if (!Array.isArray(items) || items.some((s) => typeof s !== "string" || !s.trim() || /[\x00-\x1f]/.test(s))) {
        throw new Error(id + tr(" 的 ") + key + tr(" 必须是非空字符串列表"));
      }
      return [...new Set<string>(items.map((s) => s.trim()))];
    };
    const dependsOn = list("dependsOn");
    for (const dep of dependsOn) if (!roots.has(dep)) throw new Error(id + tr(" 依赖的项目未登记 ") + dep);
    projects.set(id, { id, root, aliases: list("aliases"), dependsOn, checks: list("checks") });
  }
  return projects;
}

function inside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel !== ".." && !rel.startsWith("../") && !isAbsolute(rel);
}

function localFile(root: string, path: string): boolean {
  const file = join(root, path);
  return inside(root, file) && existsSync(file) && inside(realpathSync(root), realpathSync(file)) && statSync(file).isFile();
}

function mentions(text: string, term: string): boolean {
  const name = term.toLowerCase().trim();
  if (!name) return false;
  if (!/^[a-z0-9_-]+$/.test(name)) return text.includes(name);
  return new RegExp("(^|[^a-z0-9_])" + name + "($|[^a-z0-9_])").test(text);
}

function candidates(project: Project, task: string, explicit?: string): Match[] {
  const { id, root } = project;
  if (!existsSync(root)) throw new Error(tr("项目目录不存在"));
  if (existsSync(join(root, CONFIG_FILE)) && !localFile(root, CONFIG_FILE)) throw new Error(tr("配置文件越界"));
  const cfg = loadConfig(root);
  if (cfg.modulesFile && existsSync(join(root, cfg.modulesFile)) && !localFile(root, cfg.modulesFile)) throw new Error(tr("模块文件越界"));
  const { modules, shared } = loadModules(root, cfg);
  const text = task.toLowerCase();
  const alias = project.aliases.some((name) => mentions(text, name));
  const named = alias || mentions(text, id) || mentions(text, cfg.name);
  const exactName = alias || text === id || text === cfg.name.toLowerCase();
  const hits: Match[] = [];
  const add = (module: string | null, reason: string, rank: number) => hits.push({ project: id, module, reason, rank });
  const absolute = isAbsolute(task);
  if (absolute && !inside(root, task)) return [];
  const file = relative(root, resolve(root, task));
  if (file === ".." || file.startsWith("../")) return [];
  const exact = absolute || (task.includes("/") && localFile(root, file));
  const owner = shared.get(file);
  for (const mod of modules) {
    if (!validId.test(mod.id) || (explicit && explicit !== mod.id)) continue;
    const match = owner ? owner === mod.id : [...mod.backend, ...mod.frontend, ...mod.docs].some((pattern) => globToRegExp(pattern).test(file));
    if (explicit) add(mod.id, tr("指定模块"), 100);
    else if (match) add(mod.id, tr("模块路径"), exact ? 95 : 85);
    else if (mentions(text, mod.id) || mentions(text, mod.title)) add(mod.id, tr("模块名称"), named ? 80 : 60);
  }
  if (!explicit && !hits.length) {
    if (exact) add(null, tr("项目路径"), 70);
    else if (named) add(null, tr("项目名称或别名"), exactName ? 80 : 50);
  }
  return hits;
}

function context(project: Project, module: string | null, task: string) {
  const root = project.root;
  const cfg = loadConfig(root);
  const files = ["AGENTS.md", cfg.docs.root + "/AGENTS.md"];
  const excerpts: string[] = [];
  if (module) {
    for (const dir of [cfg.rulesDir, cfg.featuresDir, cfg.docs.behavior, cfg.issuesDir]) files.push(dir + "/" + module + ".md");
    const path = cfg.index?.dir + "/" + module + ".txt";
    if (cfg.index && localFile(root, path)) {
      files.push(path);
      const lines = readFileSync(join(root, path), "utf8").split(/\r?\n/).filter((line) => line.trim() && !line.startsWith("#"));
      const needle = relative(root, resolve(root, task));
      const direct = lines.filter((line) => line.startsWith(needle + " "));
      const words = task.toLowerCase().split(/[\s，。、/]+/).filter((word) => word.length > 1 && word !== module);
      const related = lines.filter((line) => words.some((word) => line.toLowerCase().includes(word)));
      for (const line of [...new Set([...direct, ...related, ...lines])].slice(0, 6)) excerpts.push(line.slice(0, 420));
    }
  }
  return { root, revision: contextRevision(root), files: files.filter((f) => localFile(root, f)), excerpts };
}

// 沿依赖的反方向逐层找使用方，保留最短的一条路径，循环不重复遍历。
export function impact(projects: Map<string, Project>, id: string) {
  const paths = new Map([[id, [id]]]);
  for (const [key, path] of paths) {
    for (const p of projects.values()) {
      if (p.dependsOn.includes(key) && !paths.has(p.id)) paths.set(p.id, [...path, p.id]);
    }
  }
  return [...paths].map(([project, via]) => ({ project, via, checks: projects.get(project)!.checks }));
}

export function planTask(projects: Map<string, Project>, task: string, only?: string, module?: string) {
  const warnings: string[] = [];
  const hits: Match[] = [];
  const scope = [...projects.values()].filter((p) => !only || p.id === only);
  if (isAbsolute(task)) {
    // 嵌套仓库以最深的根目录为准。子项目不可用时不能把任务误派给外层项目。
    const owners = scope.filter((p) => inside(p.root, task));
    const depth = Math.max(...owners.map((p) => p.root.length));
    scope.splice(0, scope.length, ...owners.filter((p) => p.root.length === depth));
  }
  for (const p of scope) {
    try {
      const choices = candidates(p, task, module);
      if (!choices.length && only && !module && !isAbsolute(task)) choices.push({ project: only, module: null, reason: tr("指定项目"), rank: 40 });
      hits.push(...choices);
    } catch {
      warnings.push(p.id + tr(" 的目录或配置不可用"));
    }
  }
  const rank = Math.max(...hits.map((h) => h.rank));
  const matches = hits.filter((h) => h.rank === rank);
  if (matches.length !== 1) return { state: matches.length ? "ambiguous" : "unknown", matches, warnings };
  const hit = matches[0];
  const project = projects.get(hit.project)!;
  const selected = context(project, hit.module, task);
  const rev = selected.revision;
  if (rev?.behind) warnings.push(tr("本地检出落后 ") + rev.ref + tr(" 共 ") + rev.behind + tr(" 个提交，索引可能过期"));
  if (rev && !rev.base) warnings.push(tr("无法核对集成分支，请确认本机引用"));
  return { state: "matched", matches, warnings, context: selected, affected: impact(projects, project.id) };
}

export function workspace(args: string[]) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    json: { type: "boolean" }, project: { type: "string" }, module: { type: "string" }, help: { type: "boolean" },
  } });
  const [action, id, slug] = positionals;
  if (!action || values.help || action === "help") return console.log(usage);
  const projects = catalog();
  function get(key: string) {
    const p = projects.get(key);
    if (!p) throw new Error(tr("未登记项目 ") + key);
    return p;
  }
  const emit = (data: unknown, lines: string[]) => console.log(values.json ? JSON.stringify(data, null, 2) : lines.join("\n"));
  if (action !== "plan" && (values.project || values.module)) throw new Error(usage);
  if (action === "list" && !id) {
    const rows = [...projects.values()];
    return emit(rows, rows.map((p) => [p.id, p.root, p.dependsOn.join(", ")].join("  ")));
  }
  if (action === "plan" && id) {
    if (values.module && !validId.test(values.module)) throw new Error(tr("模块编号无效"));
    if (values.project) get(values.project);
    const result = planTask(projects, positionals.slice(1).join(" "), values.project, values.module);
    const lines = result.matches.map((m) => [m.project, m.module || tr("整个项目"), m.reason].join("  "));
    if (result.context) {
      lines.push(result.context.root + (result.context.revision ? " @ " + result.context.revision.head.slice(0, 12) : ""), ...result.context.files, ...result.context.excerpts, tr("可能受影响的项目与建议检查（按本机声明）"));
      for (const p of result.affected!) lines.push("  " + p.via.join(" → ") + "  " + (p.checks.join(tr("，")) || tr("未配置检查")));
    } else lines.push(tr("请用 --project 和 --module 明确范围。"));
    return emit(result, [...lines, ...result.warnings]);
  }
  if (action === "status" && positionals.length === 2) {
    const result = inspectTrees(get(id).root);
    return emit(result, [tr("本地比较基线 ") + result.base, ...result.trees.map((t) =>
      [t.branch || tr("分离头"), t.path, t.state, t.behind == null ? "" : tr("落后 ") + t.behind + tr("，独有提交 ") + t.ahead, t.dirty && "changes" in t ? tr("暂存 ") + t.changes.staged + tr("，未暂存 ") + t.changes.unstaged + tr("，未跟踪 ") + t.changes.untracked : "", t.locked ? tr("锁定") : ""].filter(Boolean).join("  "))]);
  }
  if (action === "start" && positionals.length === 3) {
    const created = startTree(get(id).root, slug);
    return emit(created, [created.branch, created.path, created.commit]);
  }
  throw new Error(usage);
}
