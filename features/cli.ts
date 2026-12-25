// Feature document CLI for AI agents. <featuresDir>/<module>.md is written by the AI and may be edited
// by the user; status lives in the managed lines and is changed only here (or by board buttons).
//   vibedoc features list [--all] [模块]        items needing action (new, modified, confirm, doing)
//   vibedoc features show <id>                  one item, with the text the AI last recorded if modified
//   vibedoc features set <状态> <id> [<id>...] [--impl a,b] [--skip 原因]
//                                               set status and record the current text as handled; `done` first
//                                               passes the completion gate when `index` is configured (index/gate.ts)
//   vibedoc features summary [模块]              counts per module and status
//   vibedoc features refresh                    number new items and refresh badges
//   vibedoc features add <模块> --title <标题> [--section <分组>] [--body <正文>]
//                                               write a new item with an id handed out by VibeDoc and print the id
//   vibedoc features id <模块>                   reserve the next id without writing anything
// Ids are never chosen by hand: refresh, add and id all take numbers from the ledger shared by every worktree
// (rules/ids.ts), so parallel agents cannot hand out the same id.
// 状态：new confirm doing done(已持久化，合入开发主分支) released(已上线正式站) parked

import { tr } from "../i18n.ts";
import { relative } from "../files.ts";
import { execFileSync } from "node:child_process";
import { RuleStore, FEATURES, FEATURE_STATUSES, parseRules, kindsFor, type RuleItem } from "../rules/store.ts";
import { findRoot, loadConfig } from "../config.ts";
import { afterCompletion, checkCompletion } from "../index/gate.ts";

const root = findRoot();
const cfg = loadConfig(root);
const kind = kindsFor(cfg).features;
const store = new RuleStore(root, new Map(), kind);
const [command, ...args] = process.argv.slice(2);
// New items written by hand get their ids before anything is listed or shown.
if (["list", "show", "summary", "sql"].includes(command)) for (const m of store.modules()) store.refresh(m);
const NAMES = FEATURES.names;
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const warnDuplicates = () => {
  const dup = store.duplicates();
  if (dup.length) console.error(tr`编号重复：${dup.join(tr("、"))}（通常是合并了旧版本分别编号的分支）；不要自行改号，先问用户保留哪一条。`);
};

const line = (r: RuleItem) =>
  `${(r.id ?? tr("（未编号）")).padEnd(16)} ${NAMES[r.effective].padEnd(5)} ${r.section ?? tr("未分组")}  ${r.title}`;

// The same item at the last commit where its content hash matched the recorded one.
function previousBody(r: RuleItem): string | null {
  if (!r.meta?.h) return null;
  const file = relative(root, store.file(r.module));
  try {
    const commits = execFileSync("git", ["log", "--format=%H", "-n", "50", "--", file], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
    for (const c of commits) {
      const text = execFileSync("git", ["show", `${c}:${file}`], { cwd: root, encoding: "utf8" });
      const old = parseRules(r.module, text, kind).find((x) => x.id === r.id);
      if (old && old.hash === r.meta.h) return `${old.title}\n${old.body}`;
    }
  } catch {}
  return null;
}

try {
  if (command === "list") {
    warnDuplicates();
    const module = args.find((a) => !a.startsWith("--"));
    const all = module ? store.parse(module) : store.all();
    const shown = args.includes("--all") ? all : all.filter((r) => ["new", "modified", "confirm", "doing"].includes(r.effective));
    if (!shown.length) console.log(tr("没有待处理的功能"));
    for (const r of shown) console.log(line(r));
  } else if (command === "show" && args[0]) {
    const r = store.find(args[0]);
    console.log(line(r));
    console.log(`\n### ${r.title}\n${r.body}\n`);
    if (r.effective === "modified") {
      const prev = previousBody(r);
      console.log(prev ? tr`AI 上次记录时的原文：\n${prev}` : tr("上次记录时的原文不在 Git 历史中（可能尚未提交），请对照当前原文与已实现代码。"));
    }
  } else if (command === "set" && args.length >= 2) {
    const [status, ...ids] = args.filter((a, i) => !a.startsWith("--") && !["--impl", "--skip"].includes(args[i - 1]));
    if (!(FEATURE_STATUSES as readonly string[]).includes(status)) throw new Error(tr`未知状态：${status}（可用：${FEATURE_STATUSES.join(" ")}）`);
    const impl = flag("--impl")?.split(",").map((s) => s.trim()).filter(Boolean);
    for (const m of new Set(ids.map((id) => id.replace(/-f\d+$/, "")))) store.refresh(m);
    if (status === "done") checkCompletion(root, cfg, ids, impl, flag("--skip"));
    for (const id of ids) console.log(line(store.setStatus(id, status, { impl })));
    if (status === "done") afterCompletion(root, cfg);
  } else if (command === "summary") {
    const modules = args[0] ? [args[0]] : store.modules();
    const order = ["released", "done", "doing", "confirm", "modified", "new", "parked"];
    for (const m of modules) {
      const items = store.parse(m);
      const counts = order.map((s) => [s, items.filter((r) => r.effective === s).length] as const).filter(([, n]) => n);
      console.log(`${m.padEnd(14)} ${counts.map(([s, n]) => `${NAMES[s]} ${n}`).join(tr("　")) || tr("（空）")}`);
    }
  } else if (command === "add" && args[0] && !args[0].startsWith("--")) {
    const title = flag("--title");
    if (!title) throw new Error(tr("用法：vibedoc features add <模块> --title <标题> [--section <分组>] [--body <正文>]"));
    console.log(store.add(args[0], flag("--section") ?? tr("待规划"), title, flag("--body") ?? "", null).id);
  } else if (command === "id" && args[0]) {
    console.log(store.reserve(args[0]));
  } else if (command === "refresh") {
    const changed = store.modules().filter((m) => store.refresh(m));
    console.log(changed.length ? tr`已刷新：${changed.join(tr("、"))}` : tr("无需刷新"));
  } else {
    console.log(tr("用法：vibedoc features list [--all] [模块] | show <id> | set <状态> <id...> [--impl a,b] [--skip 原因] | summary [模块] | refresh | add <模块> --title <标题> [--section <分组>] [--body <正文>] | id <模块>"));
    process.exitCode = command ? 1 : 0;
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
