// 项目知识按查询读取当前检出，不写索引账本，也不执行仓库内的程序。
import { tr } from "./i18n.ts";
import { relative } from "./files.ts";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { join, basename, resolve, sep } from "node:path";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { findRoot, loadConfig } from "./config.ts";
import { catalog, impact } from "./workspace.ts";

type Concept = { name: string; aliases: string[]; relations: Record<string, string>; refs: string[] };
type Hit = { file: string; line: number; kind: string; section: string; excerpt: string; reason: string; score: number };
// 向量召回器只能给本次扫描中的片段打分，路径、来源与明确引用由主流程控制。
export type Retriever = (query: string, chunk: Readonly<Pick<Hit, "file" | "line" | "excerpt">>) => number;
const fold = (s: string) => s.trim().toLowerCase();
const valid = (s: unknown): s is string => typeof s === "string" && !!s.trim() && s.length <= 120 && !/[\x00-\x1f]/.test(s);
const local = (s: string) => !!s && !s.startsWith("/") && !s.includes("\\") && s.split("/").every(p => p && p !== ".." && p !== ".");

function settings(root: string) {
  const cfg = loadConfig(root);
  const docs = cfg.docs.root.replace(/^\.\//, "").replace(/\/$/, "");
  if (!local(docs)) throw new Error(tr("文档目录必须是仓库内的相对路径"));
  return { cfg, docs };
}

// 逐级检查目录，避免通过中间符号链接越界读写。
function checked(root: string, path: string, create = false) {
  if (!local(path)) throw new Error(tr("无效的项目路径"));
  let target = root;
  for (const part of path.split("/")) {
    target = join(target, part);
    const st = lstatSync(target, { throwIfNoEntry: false });
    if (st?.isSymbolicLink()) throw new Error(tr("知识目录不支持符号链接"));
    if (!st && create) mkdirSync(target);
  }
  return target;
}

export function decision(root: string, data: Record<string, unknown>) {
  const { title, why, choice, alternatives, consequences, concepts } = data;
  if (!valid(title) || !valid(concepts)) throw new Error(tr("请填写决策标题和关联概念（各限 120 字）"));
  const fields = [why, choice, alternatives, consequences];
  if (fields.some(x => typeof x !== "string" || !x.trim() || x.length > 8000)) throw new Error(tr("请填写背景、选择、备选方案和后果（各限 8000 字）"));
  const dir = settings(root).docs + "/decisions";
  const name = new Date().toISOString().slice(0, 10) + "-" + randomUUID() + ".md";
  const body = ["# " + title, tr("关联概念：") + concepts, ...fields.map((v, i) => "## " + [tr("背景与原因"), tr("决定"), tr("备选方案"), tr("后果")][i] + "\n\n" + v)].join("\n\n");
  writeFileSync(join(checked(root, dir, true), name), body + "\n", { flag: "wx" });
  return dir + "/" + name;
}

function conceptsAt(root: string, docs: string): Concept[] {
  const path = checked(root, docs + "/knowledge.json");
  if (!existsSync(path)) return [];
  const bad = new Error(tr("请检查 knowledge.json 中的概念、别名、关系和文件引用"));
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > 1024 * 1024) throw bad;
  const rows = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(rows)) throw bad;
  const seen = new Set<string>();
  return rows.map(({ name, aliases = [], relations = {}, refs = [] }) => {
    if (!valid(name) || !Array.isArray(aliases) || !aliases.every(valid) || !Array.isArray(refs) ||
        !refs.every(s => valid(s) && local(s)) || !relations || typeof relations !== "object" || Array.isArray(relations) ||
        !Object.entries(relations).every(([k, v]) => valid(k) && valid(v))) throw bad;
    for (const word of [name, ...aliases]) {
      if (seen.has(fold(word))) throw new Error(tr("概念或别名重复：") + word);
      seen.add(fold(word));
    }
    return { name, aliases, relations, refs };
  });
}

function expand(rows: Concept[], seeds: string[], depth: number) {
  const names = new Map<string, string>();
  for (const c of rows) for (const word of [c.name, ...c.aliases]) names.set(fold(word), c.name);
  const canonical = (s: string) => names.get(fold(s)) ?? s;
  const edges = rows.flatMap(c => Object.entries(c.relations).map(([to, label]) => ({ from: c.name, label, to: canonical(to) })));
  const reached = new Map(seeds.map(s => [fold(canonical(s)), 0]));
  for (let i = 0; i < depth; i++) {
    for (const { from, to } of edges) {
      const a = fold(from), b = fold(to);
      if (reached.get(a) === i && !reached.has(b)) reached.set(b, i + 1);
      if (reached.get(b) === i && !reached.has(a)) reached.set(a, i + 1);
    }
  }
  const terms = new Set(seeds.map(fold));
  const refs = new Map<string, string[]>();
  for (const [name] of reached) terms.add(name);
  for (const c of rows) if (reached.has(fold(c.name))) {
    for (const s of c.aliases) terms.add(fold(s));
    for (const file of c.refs) refs.set(file, [...(refs.get(file) ?? []), c.name]);
  }
  const links = edges.filter(e => reached.has(fold(e.from)) && reached.has(fold(e.to)));
  return { terms: [...terms], links, refs };
}

const ignored = /(^|\/)(\.|node_modules\/|dist\/|target\/|build\/|vendor\/|coverage\/|secrets?\/|credentials?\/)/i;
function paths(root: string) {
  if (existsSync(join(root, ".git"))) {
    return execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      cwd: root, encoding: "utf8", maxBuffer: 32 << 20, timeout: 10000,
    }).split("\0").filter(Boolean);
  }
  const files: string[] = [];
  function walk(dir: string) {
    for (const item of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = dir + item.name;
      if (ignored.test(path + "/")) continue;
      if (item.isDirectory() && !existsSync(join(root, path, ".git"))) walk(path + "/");
      if (item.isFile()) files.push(path);
    }
  }
  walk("");
  return files;
}

function scan(root: string, query: string, seeds: string[], analyze: boolean, retrieve?: Retriever) {
  root = realpathSync(root);
  const { cfg, docs } = settings(root);
  const graph = expand(conceptsAt(root, docs), seeds, analyze ? 2 : 1);
  const exclude = [cfg.docs.changelogs, cfg.docs.deploylogs, cfg.docs.expired, cfg.index?.dir].filter(Boolean).map(d => relative(root, resolve(root, d!)) + "/");
  const hits: Hit[] = [], warnings: string[] = [];
  const missing = new Set(graph.refs.keys());
  const words = graph.terms.sort((a, b) => Number(b === fold(query)) - Number(a === fold(query)) || b.length - a.length);
  if (words.length > 256) throw new Error(tr("概念关联超过 256 个检索词，请缩小范围"));
  const pattern = new RegExp(words.map(w => w.replace(/[.*+?^$()|[\]\\]/g, "\\$&")).join("|"), "i");
  let skipped = 0;
  for (const file of new Set(paths(root))) {
    if (!local(file) || ignored.test(file) || exclude.some(d => file.startsWith(d)) ||
        file === docs + "/knowledge.json" || /(^|\/)(credentials|secrets?|package-lock|pnpm-lock|vibedoc\.config)\./i.test(file) ||
        !/\.(md|mdx|rs|[jt]sx?|mjs|py|go|java|kt|swift|dart|c|cpp|h|vue|svelte|sql|json|ya?ml|toml|csv|ntr|ntrlang|txt|ftl)$/i.test(file)) continue;
    let body: string;
    try {
      const path = checked(root, file);
      const st = lstatSync(path);
      if (!st.isFile() || st.size > (2 << 20) || relative(root, realpathSync(path)).startsWith("../")) { skipped++; continue; }
      body = readFileSync(path, "utf8");
    } catch { skipped++; continue; }
    missing.delete(file);
    const kind = file.startsWith(docs + "/decisions/") ? "决策" : file.startsWith(cfg.featuresDir + "/") ? "功能" :
      /(^|[./_-])(tests?|specs?)([./_-]|$)/i.test(file) ? "测试" :
      /(^|\/)(i18n|locales?|langs?|languages?|translations?|packs?|language[-_]packs?)\//i.test(file) ? "语言包" :
      /\.mdx?$/.test(file) ? "文档" : "实现";
    const ref = graph.refs.get(file);
    const matchedPath = basename(file).match(pattern)?.[0];
    if (!ref && !matchedPath && !retrieve && !pattern.test(body)) continue;
    let section = "", best: Hit | undefined;
    const sections: string[] = [];
    const flush = () => { if (best) hits.push(best); best = undefined; };
    const lines = body.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const heading = /\.mdx?$/.test(file) && /^(#{1,6})\s+(.+)/.exec(line);
      if (heading) {
        flush();
        sections.length = heading[1].length - 1;
        sections.push(heading[2].slice(0, 120));
        section = sections.filter(Boolean).join(" › ");
      }
      const match = line.match(pattern);
      if (!match && !retrieve && !(i === 0 && (ref || matchedPath))) continue;
      const start = Math.max(0, (match?.index ?? 0) - 75);
      const excerpt = line.slice(start, start + 240).trim();
      const extra = retrieve?.(query, { file, line: i + 1, excerpt }) ?? 0;
      if (!match && !(i === 0 && (ref || matchedPath)) && !(extra > 0)) continue;
      const term = match?.[0] ?? matchedPath;
      const score = (ref ? 100 : 0) + (match ? fold(match[0]) === fold(query) ? 30 : 20 : 0) + (heading ? 5 : 0) + Math.min(10, extra);
      const reason = ref ? tr("明确引用 · ") + ref.join(tr("、")) : term ? tr("文本候选 · ") + term : tr("扩展召回");
      if (!best || score > best.score) best = { file, line: i + 1, kind, section, excerpt, reason, score };
    }
    flush();
  }
  for (const f of missing) warnings.push(tr("引用未找到或不在扫描范围：") + f);
  if (skipped) warnings.push(tr("跳过超限、链接或不可读文件：") + skipped);
  hits.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file) || a.line - b.line);
  return { terms: words, links: graph.links, warnings, total: hits.length, hits: hits.slice(0, analyze ? 300 : 80) };
}

type Scope = { id: string; repo: string; visible: Record<string, string> };
export function searchKnowledge(root: string, query: string, analyze = false, cross = false, scope?: Scope, retrieve?: Retriever) {
  if (!valid(query)) throw new Error(tr("请输入 1 到 120 字的查询"));
  query = query.trim();
  const projects: ReturnType<typeof catalog> = cross ? catalog() : new Map();
  if (scope) {
    for (const id of projects.keys()) {
      if (!Object.hasOwn(scope.visible, id)) projects.delete(id);
    }
  }
  const current = realpathSync(scope?.repo ?? root);
  const id = [...projects.values()].find(p => {
    try { return realpathSync(p.root) === current; } catch { return false; }
  })?.id;
  if (cross && !id) throw new Error(tr("当前检出未登记到工作区，请先用 vibedoc add 登记或关闭跨仓查询"));
  const project = id ?? scope?.id ?? basename(root);
  const first = scan(root, query, [query], analyze, retrieve);
  const results = [{ project, via: [project], checks: projects.get(project)?.checks ?? [], ...first }];
  if (id) for (const item of impact(projects, id).slice(1)) {
    try {
      const path = scope ? scope.visible[item.project] : projects.get(item.project)!.root;
      results.push({ ...item, ...scan(path, query, first.terms, analyze, retrieve) });
    } catch (error) {
      first.warnings.push(item.project + tr(" 未能检索：") + (error as Error).message);
    }
  }
  return results;
}

export function knowledge(args: string[]) {
  const { positionals: [command, value, ...rest], values } = parseArgs({ args, allowPositionals: true, options: {
    json: { type: "boolean" }, workspace: { type: "boolean" }, concepts: { type: "string" },
    why: { type: "string" }, choice: { type: "string" }, alternatives: { type: "string" }, consequences: { type: "string" },
  } });
  if (rest.length) throw new Error(tr("多个词请用引号括起来"));
  if (command === "decide") {
    const path = decision(findRoot(), { ...values, title: value });
    console.log(values.json ? JSON.stringify({ path }) : path);
    return;
  }
  if (!["search", "impact"].includes(command) || !value) throw new Error(tr("用法：vibedoc knowledge search|impact <概念> [--workspace] [--json] 或 decide <标题> --concepts <概念> --why <原因> --choice <决定> --alternatives <备选> --consequences <后果>"));
  const results = searchKnowledge(findRoot(), value, command === "impact", values.workspace);
  if (values.json) return console.log(JSON.stringify(results, null, 2));
  for (const r of results) {
    console.log("\n" + r.via.join(" → ") + " · " + r.hits.length + "/" + r.total + " · " + r.terms.join(tr("、")));
    for (const e of r.links) console.log(e.from + " —" + e.label + "→ " + e.to);
    for (const h of r.hits) console.log(tr(h.kind), h.file + ":" + h.line, h.section, h.reason, h.excerpt);
    for (const note of r.warnings) console.log(tr("注意"), note);
    for (const check of r.checks) console.log(tr("建议检查"), check);
  }
}
