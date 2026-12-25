// The managed document system besides rules/features/tables: change logs, open questions, todo,
// QA handoffs, goals, requests and sketches. Used by the CLI (for AI agents) and the board.
import { tr } from "../i18n.ts";
import { posix, readText, relative, writeText } from "../files.ts";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { versionOf } from "../rules/store.ts";
import { Roadmap } from "./roadmap.ts";
import type { Config } from "../config.ts";

const pad = (n: number) => String(n).padStart(2, "0");
export const dateOf = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeOf = (d = new Date()) => `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const zone = () => new Intl.DateTimeFormat("en-US", { timeZoneName: "short" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? "";

const read = (path: string) => (existsSync(path) ? readText(path) : "");
const write = (path: string, text: string) => {
  mkdirSync(dirname(path), { recursive: true });
  writeText(path, text);
};

// ---------- change log roles ----------
// A role is a responsibility title, "<what it is responsible for>-<duty>", e.g. docs-feature-developer,
// survey-website-developer, tab-button-fixer. Agent or model names never count as a role, and a role
// made only of layer and generic job words (frontend, fullstack-developer, docs, ops, ...) names nobody's
// responsibility; it is accepted only with `generic` (the user said this change is generic developer work).
const AGENT_WORDS = new Set(["claude", "codex", "gpt", "chatgpt", "openai", "anthropic", "gemini", "copilot", "opus", "sonnet", "llm", "deepseek", "qwen", "grok", "windsurf", "aider", "devin"]);
const GENERIC_WORDS = new Set([
  // layers and areas
  "frontend", "backend", "fullstack", "front", "back", "end", "full", "stack", "web", "website", "site", "client", "server", "mobile", "app", "ui", "ux", "api",
  "db", "database", "infra", "devops", "ops", "docs", "doc", "tooling", "tools", "tool", "qa", "test", "tests", "data", "core", "code",
  "general", "generic", "misc", "common", "all", "main", "project", "bug", "bugs",
  // job words
  "developer", "dev", "engineer", "programmer", "coder", "fixer", "maintainer", "implementer", "writer", "author", "tester", "reviewer",
  "assistant", "agent", "bot", "ai", "helper", "worker", "contributor", "owner", "lead", "manager", "designer", "architect", "admin", "user",
]);
const ROLE_HINT = () => tr("请写成「负责对象 + 职责」的小写连字符头衔，例如 docs-feature-developer、survey-website-developer、tab-button-fixer");

/// Throws (in Chinese) unless `role` is a lowercase hyphenated responsibility title: no agent or model
/// name in any segment, at least two segments, and not only layer/generic job words unless `generic`.
export function checkChangelogRole(role: string, generic = false): void {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(role)) throw new Error(tr`角色只能用小写字母、数字和单个连字符。${ROLE_HINT()}`);
  const words = role.split("-");
  const agent = words.find((w) => AGENT_WORDS.has(w.replace(/\d+$/, "")));
  if (agent) throw new Error(tr`角色「${role}」写的是 agent 或模型名（${agent}），不是职责。${ROLE_HINT()}`);
  if (generic) return;
  if (words.every((w) => GENERIC_WORDS.has(w))) throw new Error(tr`角色「${role}」只写了层级或通用岗位，看不出负责什么。${ROLE_HINT()}；只有用户明确说这次是通用 developer 时才加 --generic`);
  if (words.length < 2) throw new Error(tr`角色「${role}」只有一个词，缺少负责对象或职责。${ROLE_HINT()}`);
}

/// The checked-out branch of the repository at `root`, `detached@<short sha>` on a detached HEAD,
/// or "" outside a Git repository. Change logs record it so a change can be traced to its branch.
export function currentBranch(root: string): string {
  const git = (args: string[]) => {
    try {
      return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      return "";
    }
  };
  const branch = git(["symbolic-ref", "--short", "-q", "HEAD"]);
  if (branch) return branch;
  const sha = git(["rev-parse", "--short", "HEAD"]);
  return sha ? `detached@${sha}` : "";
}

export class DocSystem {
  root: string;
  cfg: Config;
  constructor(root: string, cfg: Config) {
    this.root = root;
    this.cfg = cfg;
  }
  abs(rel: string) {
    return join(this.root, rel);
  }

  // A repository-relative path that must stay inside one of the managed document directories.
  safePath(rel: string): string {
    const abs = resolve(this.root, rel);
    const allowed = [this.cfg.docs.root, this.cfg.docs.human, this.cfg.rulesDir, this.cfg.featuresDir, this.cfg.tablesDir, this.cfg.issuesDir].map((d) => resolve(this.root, d));
    if (!allowed.some((d) => abs === d || abs.startsWith(d + sep))) throw Object.assign(new Error(tr("只能访问文档目录内的文件")), { status: 403 });
    return abs;
  }

  // ---------- change logs ----------
  changelogs(limit = 400) {
    const base = this.abs(this.cfg.docs.changelogs);
    if (!existsSync(base)) return [];
    const out: { path: string; date: string; time: string; role: string; slug: string; branch: string; title: string }[] = [];
    for (const day of readdirSync(base).sort().reverse()) {
      const dir = join(base, day);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !statSync(dir).isDirectory()) continue;
      for (const f of readdirSync(dir).filter((x) => x.endsWith(".md")).sort().reverse()) {
        const m = /^(\d{6})_([^_]+)_(.+)\.md$/.exec(f);
        const text = read(join(dir, f));
        const first = text.split("\n").find((l) => /^\s*-\s+\S/.test(l))?.replace(/^\s*-\s+/, "") ?? "";
        const branch = /^## time:[^\n]*\|\s*branch:\s*(\S+)/.exec(text)?.[1] ?? "";
        out.push({ path: relative(this.root, join(dir, f)), date: day, time: m?.[1] ?? "", role: m?.[2] ?? "", slug: m?.[3] ?? f.replace(/\.md$/, ""), branch, title: first.slice(0, 160) });
        if (out.length >= limit) return out;
      }
    }
    return out;
  }
  // `body` replaces the empty section skeleton (the board sends what the user wrote).
  // `generic` admits a generic developer role, only when the user said this change is generic work.
  // The header records the current Git branch (`| branch: <name>`) when the repository has one.
  newChangelog(role: string, slug: string, body = "", opts: { generic?: boolean } = {}): string {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error(tr("短名只能用小写字母、数字和连字符"));
    checkChangelogRole(role, opts.generic);
    const now = new Date();
    const rel = posix(join(this.cfg.docs.changelogs, dateOf(now), `${timeOf(now)}_${role}_${slug}.md`));
    if (existsSync(this.abs(rel))) throw new Error(tr`${rel} 已存在`);
    const stamp = `${dateOf(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())} ${zone()}`.trim();
    const sections = body.trim() || tr("### 变更内容\n\n- 用户要求：\n- \n\n### 影响范围\n\n- \n\n### 文档\n\n- \n\n### 验证\n\n- ");
    const branch = currentBranch(this.root);
    write(this.abs(rel), `## time: ${stamp} | role: ${role}${branch ? ` | branch: ${branch}` : ""}\n\n${sections}\n`);
    return rel;
  }

  // ---------- open questions ----------
  // Numbered items under "## 待决策事项": "N. 标题" followed by indented or "-" lines; answers are "> 用户答复…" lines.
  questions() {
    const text = read(this.abs(this.cfg.docs.questions));
    const lines = text.split("\n");
    const items: { n: number; title: string; body: string; answers: string[]; start: number; end: number }[] = [];
    let cur: (typeof items)[number] | null = null;
    lines.forEach((line, i) => {
      const m = /^(\d+)\.\s+(.*)$/.exec(line);
      if (m) {
        if (cur) cur.end = i;
        cur = { n: Number(m[1]), title: m[2].replace(/[：:]\s*$/, ""), body: "", answers: [], start: i, end: lines.length };
        items.push(cur);
      } else if (cur && /^#{1,6}\s/.test(line)) {
        cur.end = i;
        cur = null;
      } else if (cur) {
        const a = /^\s*>\s*(?:用户答复|User answer)(?:\s*[（(]([^）)]*)[）)])?[：:]\s*(.*)$/.exec(line);
        if (a) cur.answers.push(a[2]);
        else cur.body += `${line}\n`;
      }
    });
    return items.map(({ n, title, body, answers }) => ({ n, title, body: body.trim(), answers }));
  }
  private questionLines() {
    const path = this.abs(this.cfg.docs.questions);
    const lines = read(path).split("\n");
    const spans: { n: number; start: number; end: number }[] = [];
    lines.forEach((line, i) => {
      const m = /^(\d+)\.\s/.exec(line);
      if (m) {
        if (spans.length && spans[spans.length - 1].end === -1) spans[spans.length - 1].end = i;
        spans.push({ n: Number(m[1]), start: i, end: -1 });
      } else if (/^#{1,6}\s/.test(line) && spans.length && spans[spans.length - 1].end === -1) spans[spans.length - 1].end = i;
    });
    if (spans.length && spans[spans.length - 1].end === -1) spans[spans.length - 1].end = lines.length;
    return { path, lines, spans };
  }
  addQuestion(title: string, body: string): number {
    const clean = title.replace(/\s+/g, " ").trim();
    if (!clean) throw new Error(tr("问题不能为空"));
    const path = this.abs(this.cfg.docs.questions);
    let text = read(path);
    if (!/^## (?:待决策事项|Open decisions)\s*$/m.test(text)) text = tr`${text.replace(/\n*$/, "")}${text ? "\n\n" : tr("# 待决问题\n\n")}## 待决策事项\n`;
    const n = Math.max(0, ...this.questions().map((q) => q.n)) + 1;
    const extra = body.trim() ? `\n${body.trim().split("\n").map((l) => (l.startsWith("-") ? l : `- ${l}`)).join("\n")}` : "";
    const mark = /[？?。！!：:]$/.test(clean) ? "" : tr("：").trimEnd();
    write(path, `${text.replace(/\n*$/, "")}\n\n${n}. ${clean}${mark}${extra}\n`);
    return n;
  }
  answerQuestion(n: number, answer: string) {
    const clean = answer.trim().replace(/\n+/g, " ");
    if (!clean) throw new Error(tr("答复不能为空"));
    const { path, lines, spans } = this.questionLines();
    const span = spans.find((s) => s.n === n);
    if (!span) throw Object.assign(new Error(tr`没有第 ${n} 个问题`), { status: 404 });
    let at = span.end;
    while (at > span.start + 1 && !lines[at - 1].trim()) at--;
    lines.splice(at, 0, tr`> 用户答复（${dateOf()}）：${clean}`);
    write(path, lines.join("\n"));
  }
  resolveQuestion(n: number) {
    const { path, lines, spans } = this.questionLines();
    const span = spans.find((s) => s.n === n);
    if (!span) throw new Error(tr`没有第 ${n} 个问题`);
    lines.splice(span.start, span.end - span.start);
    write(path, lines.join("\n").replace(/\n{3,}/g, "\n\n"));
  }

  // ---------- todo ----------
  static TODO_SECTIONS: Record<string, string> = { backlog: "Backlog", doing: "In Progress", testing: "Under Test", done: "Done" };
  private parseTodo(lines: string[]) {
    const sections: { name: string; key: string | null; start: number; end: number; tasks: { text: string; start: number; end: number }[] }[] = [];
    let cur: (typeof sections)[number] | null = null;
    let task: (typeof sections)[number]["tasks"][number] | null = null;
    let fence = "";
    let fencedTask = false;
    for (const [i, line] of lines.entries()) {
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (fence) {
        if (fencedTask && task) task.end = i + 1;
        if (marker?.startsWith(fence) && /^ {0,3}(?:`+|~+)\s*$/.test(line)) {
          fence = "";
          fencedTask = false;
        }
        continue;
      }
      if (marker) {
        fence = marker;
        fencedTask = !!task && line.startsWith("  ");
        if (fencedTask && task) task.end = i + 1;
        else task = null;
        continue;
      }
      if (/^#{1,6}\s/.test(line)) {
        if (cur) cur.end = i;
        const h = /^##\s+(?:\d+\.\s*)?(.+?)\s*$/.exec(line);
        cur = h ? { name: h[1], key: Object.keys(DocSystem.TODO_SECTIONS).find((k) => DocSystem.TODO_SECTIONS[k] === h[1]) ?? null, start: i, end: lines.length, tasks: [] } : null;
        if (cur) sections.push(cur);
        task = null;
      } else if (cur && /^- /.test(line)) {
        task = { text: line.slice(2), start: i, end: i + 1 };
        cur.tasks.push(task);
      } else if (task && /^\s+\S/.test(line)) {
        task.text += ` ${line.trim()}`;
        task.end = i + 1;
      } else if (line.trim()) task = null;
    }
    return { sections, unclosedFence: !!fence };
  }
  private todoSnapshot() {
    const path = this.abs(this.cfg.docs.todo);
    const text = existsSync(path) ? readFileSync(path, "utf8") : ""; // keeps the line ends of the file
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const lines = text ? text.split(/\r?\n/) : [];
    return { path, text, eol, lines, ...this.parseTodo(lines) };
  }
  todo(snapshot = this.todoSnapshot()) {
    return snapshot.sections.map(({ name, key, tasks }) => ({ name, key, items: tasks.map((item) => item.text) }));
  }
  private insertTodo(lines: string[], section: string, block: string[]) {
    const name = DocSystem.TODO_SECTIONS[section];
    const { sections, unclosedFence } = this.parseTodo(lines);
    if (unclosedFence) throw new Error(tr("待办文档有未结束的代码块，请修复后重试"));
    const matches = sections.filter((s) => s.key === section);
    if (matches.length > 1) throw new Error(tr`有多个 ${name} 分组，请合并后重试`);
    const target = matches[0];
    if (!target) {
      while (lines.length && !lines.at(-1)!.trim()) lines.pop();
      if (lines.length) lines.push("");
      lines.push(`## ${name}`, "", ...block, "");
      return;
    }
    let at = target.end;
    while (at > target.start + 1 && !lines[at - 1].trim()) at--;
    lines.splice(at, 0, ...(at === target.start + 1 ? [""] : []), ...block);
  }
  addTodo(section: string, item: string) {
    if (!["backlog", "doing", "testing"].includes(section)) throw new Error(tr("分组只能是 backlog、doing、testing"));
    const clean = item.replace(/\s+/g, " ").trim();
    if (!clean) throw new Error(tr("内容不能为空"));
    const { path, lines, eol } = this.todoSnapshot();
    this.insertTodo(lines, section, [`- ${clean}`]);
    write(path, lines.join(eol));
  }
  moveTodo(from: string, number: number, to: string, evidence: string, version?: string) {
    if (![from, to].every((k) => Object.hasOwn(DocSystem.TODO_SECTIONS, k)) || from === to) throw new Error(tr("请选择两个不同的待办分组"));
    const proof = evidence.replace(/\s+/g, " ").trim();
    if (to === "done" && !proof) throw new Error(tr("标记完成前请填写验收证据"));
    const { path, text, eol, lines, sections, unclosedFence } = this.todoSnapshot();
    if (unclosedFence) throw new Error(tr("待办文档有未结束的代码块，请修复后重试"));
    if (version !== undefined && version !== versionOf(text)) throw Object.assign(new Error(tr("待办已在别处更新，请确认当前顺序后重试")), { status: 409 });
    const source = sections.filter((s) => s.key === from);
    if (source.length !== 1) throw new Error(tr("没有唯一的来源分组"));
    const task = source[0].tasks[number - 1];
    if (!Number.isInteger(number) || !task) throw new Error(tr("待办编号不存在"));
    const block = lines.splice(task.start, task.end - task.start);
    if (to === "done") block.push(tr`  验收证据：${proof}`);
    this.insertTodo(lines, to, block);
    write(path, lines.join(eol));
  }

  // ---------- files for the board ----------
  // Markdown files and images under a directory, newest first.
  listFiles(dirRel: string, exts = [".md"]) {
    const base = this.abs(dirRel);
    const out: { path: string; name: string; size: number; mtime: number }[] = [];
    const walk = (dir: string) => {
      if (!existsSync(dir)) return;
      for (const name of readdirSync(dir)) {
        if (name.startsWith(".")) continue;
        const p = join(dir, name);
        const st = statSync(p);
        if (st.isDirectory()) walk(p);
        else if (exts.includes(extname(name).toLowerCase())) out.push({ path: relative(this.root, p), name: relative(base, p), size: st.size, mtime: st.mtimeMs });
      }
    };
    walk(base);
    return out.sort((a, b) => b.mtime - a.mtime);
  }
  overview() {
    const d = this.cfg.docs;
    const todo = this.todoSnapshot();
    const files = (dir: string) => this.listFiles(dir).filter((f) => !/(^|\/)(README|AGENTS)\.md$/.test(f.name));
    return {
      paths: d,
      questions: this.questions(),
      todo: this.todo(todo),
      todoVersion: versionOf(todo.text),
      roadmap: new Roadmap(this.root, d.roadmap).overview(),
      totest: files(d.totest),
      requests: files(d.requests),
      sketches: this.listFiles(d.sketches, [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".pdf", ".md"]).filter((f) => !/(^|\/)README\.md$/.test(f.name)),
      deliverables: files(d.deliverables),
      goals: existsSync(this.abs(d.goals)),
    };
  }
  readFile(rel: string): string {
    const abs = this.safePath(rel);
    if (!existsSync(abs) || statSync(abs).isDirectory()) throw Object.assign(new Error(tr("文件不存在")), { status: 404 });
    return readText(abs);
  }
  // The user's own request files: create or overwrite one under the requests directory.
  saveRequest(name: string, text: string): string {
    return this.saveMarkdown(this.cfg.docs.requests, name, text, true);
  }
  // A Markdown file named by the user inside one document directory; `overwrite` false refuses an existing name.
  saveMarkdown(dirRel: string, name: string, text: string, overwrite: boolean): string {
    const clean = name.trim().replace(/\.md$/, "");
    if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,80}$/u.test(clean)) throw new Error(tr("文件名只能用文字、数字、空格、下划线和连字符"));
    if (!text.trim()) throw new Error(tr("内容不能为空"));
    const rel = join(dirRel, `${clean}.md`);
    if (!overwrite && existsSync(this.abs(rel))) throw Object.assign(new Error(tr("同名文件已存在，换个名字")), { status: 409 });
    write(this.abs(rel), `${text.trim()}\n`);
    return rel;
  }
  // A `## 标题` section appended to the goals file.
  addGoal(title: string, text: string) {
    const clean = title.replace(/\s+/g, " ").trim();
    if (!clean) throw new Error(tr("标题不能为空"));
    const path = this.abs(this.cfg.docs.goals);
    const current = read(path) || tr(`# 目标记录\n`);
    write(path, `${current.replace(/\n*$/, "")}\n\n## ${clean}\n\n${text.trim() || tr("- 目标：")}\n`);
  }
  saveSketch(name: string, data: Buffer): string {
    const clean = name.trim().split(/[\\/]/).pop()!;
    if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,120}\.(png|jpe?g|gif|webp|svg|pdf)$/iu.test(clean)) throw new Error(tr("只能上传图片或 PDF，文件名只能用文字、数字、空格、点、下划线和连字符"));
    const rel = posix(join(this.cfg.docs.sketches, clean));
    if (existsSync(this.abs(rel))) throw Object.assign(new Error(tr("同名文件已存在，换个名字再传")), { status: 409 });
    write(this.abs(rel), data as unknown as string);
    return rel;
  }
}
