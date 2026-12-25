// Problems and improvements CLI for AI agents. <issuesDir>/<module>.md has a `## 缺陷` section (what is broken)
// and a `## 改进` section (works, but could be better without being a new feature); status lives in the managed
// lines and is changed only here (or by board buttons).
//   vibedoc issues list [--all] [--type bug|improvement] [模块]   items needing action (new, modified, confirm, doing)
//   vibedoc issues show <id>                                     one item
//   vibedoc issues add <模块> --type bug|improvement --title <标题> [--body <正文>]
//                                                                record a problem or improvement and print its id
//   vibedoc issues set <状态> <id> [<id>...] [--impl a,b] [--skip 原因] [--to <功能编号>]
//                                                                `done` first passes the completion gate when `index` is
//                                                                configured; `moved` needs --to, the feature item it became
//   vibedoc issues summary [模块] | refresh | id <模块>
// Ids are handed out by VibeDoc from the ledger shared by every worktree (rules/ids.ts), never chosen by hand.
// 状态：new confirm doing done(已解决，合入开发主分支) released(已上线) parked moved(已转为功能条目)
import { tr } from "../i18n.ts";
import { RuleStore, ISSUES, ISSUE_STATUSES, ISSUE_TYPES, issueSection, issueType, kindsFor, type RuleItem } from "../rules/store.ts";
import { findRoot, loadConfig } from "../config.ts";
import { afterCompletion, checkCompletion } from "../index/gate.ts";

const root = findRoot();
const cfg = loadConfig(root);
const kind = kindsFor(cfg).issues;
const store = new RuleStore(root, new Map(), kind);
const [command, ...args] = process.argv.slice(2);
if (["list", "show", "summary"].includes(command)) for (const m of store.modules()) store.refresh(m);
const NAMES = ISSUES.names;
const VALUED = ["--impl", "--skip", "--type", "--title", "--body", "--to"];
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const positional = () => args.filter((a, i) => !a.startsWith("--") && !VALUED.includes(args[i - 1]));
const typeOf = (r: RuleItem) => (ISSUE_TYPES[issueType(r.section) ?? ""] ?? r.section ?? tr("未分组"));
const line = (r: RuleItem) =>
  `${(r.id ?? tr("（未编号）")).padEnd(16)} ${NAMES[r.effective].padEnd(5)} ${typeOf(r)}  ${r.title}${r.effective === "moved" && r.meta?.note ? `  ${r.meta.note}` : ""}`;
const typeFlag = () => {
  const t = flag("--type");
  if (t === undefined) return undefined;
  if (!ISSUE_TYPES[t]) throw new Error(tr`未知类型：${t}（可用：bug 缺陷、improvement 改进）`);
  return t;
};

try {
  if (command === "list") {
    const dup = store.duplicates();
    if (dup.length) console.error(tr`编号重复：${dup.join(tr("、"))}；不要自行改号，先问用户保留哪一条。`);
    const module = positional()[0];
    const section = typeFlag();
    const all = (module ? store.parse(module) : store.all()).filter((r) => !section || issueType(r.section) === section);
    const shown = args.includes("--all") ? all : all.filter((r) => ["new", "modified", "confirm", "doing"].includes(r.effective));
    if (!shown.length) console.log(tr("没有待处理的问题或改进"));
    for (const r of shown) console.log(line(r));
  } else if (command === "show" && args[0]) {
    const r = store.find(args[0]);
    console.log(line(r));
    console.log(`\n### ${r.title}\n${r.body}\n`);
  } else if (command === "add" && args[0] && !args[0].startsWith("--")) {
    const section = typeFlag();
    const title = flag("--title");
    if (!section || !title) throw new Error(tr("用法：vibedoc issues add <模块> --type bug|improvement --title <标题> [--body <正文>]"));
    console.log(store.add(args[0], section, title, flag("--body") ?? "", null).id);
  } else if (command === "set" && args.length >= 2) {
    const [status, ...ids] = positional();
    if (!(ISSUE_STATUSES as readonly string[]).includes(status)) throw new Error(tr`未知状态：${status}（可用：${ISSUE_STATUSES.join(" ")}）`);
    const to = flag("--to");
    if (status === "moved" && !to) throw new Error(tr("转为功能时用 --to 写明对应的功能编号，例如 --to app-f12"));
    const impl = flag("--impl")?.split(",").map((s) => s.trim()).filter(Boolean);
    for (const m of new Set(ids.map((id) => id.replace(/-i\d+$/, "")))) store.refresh(m);
    if (status === "done") checkCompletion(root, cfg, ids, impl, flag("--skip"));
    for (const id of ids) console.log(line(store.setStatus(id, status, { impl, ...(status === "moved" ? { note: tr`转为 ${to}` } : {}) })));
    if (status === "done") afterCompletion(root, cfg);
  } else if (command === "summary") {
    const modules = args[0] ? [args[0]] : store.modules();
    const order = ["new", "modified", "confirm", "doing", "done", "released", "parked", "moved"];
    for (const m of modules) {
      const items = store.parse(m);
      const part = (label: string, section: string) => {
        const own = items.filter((r) => issueType(r.section) === section);
        const counts = order.map((s) => [s, own.filter((r) => r.effective === s).length] as const).filter(([, n]) => n);
        return counts.length ? tr`${label}：${counts.map(([s, n]) => `${NAMES[s]} ${n}`).join(" ")}` : "";
      };
      console.log(`${m.padEnd(14)} ${[part(ISSUE_TYPES.bug, "bug"), part(ISSUE_TYPES.improvement, "improvement")].filter(Boolean).join(tr("　")) || tr("（空）")}`);
    }
  } else if (command === "id" && args[0]) {
    console.log(store.reserve(args[0]));
  } else if (command === "refresh") {
    const changed = store.modules().filter((m) => store.refresh(m));
    console.log(changed.length ? tr`已刷新：${changed.join(tr("、"))}` : tr("无需刷新"));
  } else {
    console.log(tr("用法：vibedoc issues list [--all] [--type bug|improvement] [模块] | show <id> | add <模块> --type bug|improvement --title <标题> [--body <正文>] | set <状态> <id...> [--impl a,b] [--skip 原因] [--to <功能编号>] | summary [模块] | refresh | id <模块>"));
    process.exitCode = command ? 1 : 0;
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
