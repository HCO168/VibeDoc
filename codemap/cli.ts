// Code map CLI (needs `codemap` in vibedoc.config.json).
//   vibedoc codemap generate      write <outDir>/INDEX.md, <module>/{frontend,api,backend,database,structs}.md, codemap.json
//   vibedoc codemap fn <query>    print functions whose name or key contains <query>
//   vibedoc codemap route <query> print routes whose path contains <query>
import { tr } from "../i18n.ts";
import { writeText } from "../files.ts";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { buildModel, LAYERS, type Model, type FnNode } from "./model.ts";
import { renderModule, renderIndex } from "./render.ts";
import { toJson } from "./json.ts";

import { findRoot, loadConfig } from "../config.ts";

const root = findRoot();
const cfg = loadConfig(root);
if (!cfg.codemap) {
  console.error(tr("这个仓库没有启用代码地图：在 vibedoc.config.json 里加上 codemap（见 VibeDoc 的 README）。"));
  process.exit(1);
}

function meta() {
  let head = "unknown";
  try {
    head = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  } catch {}
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return { head, generatedAt: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}` };
}

function generate() {
  const started = Date.now();
  const model = buildModel(root, cfg);
  const m = meta();
  const out = join(root, cfg.codemap!.outDir);
  for (const mod of model.modules) {
    const pages = renderModule(model, mod, m);
    mkdirSync(join(out, mod.id), { recursive: true });
    for (const page of [...LAYERS, "structs"] as const) writeText(join(out, mod.id, `${page}.md`), pages[page]);
  }
  writeText(join(out, "INDEX.md"), renderIndex(model, m));
  writeText(join(out, "codemap.json"), JSON.stringify(toJson(model)));
  const documented = [...model.fns.values()].filter((n) => n.fn.docs).length;
  console.log(
    tr`codemap: ${model.modules.length} 个模块 × 5 份文档，${model.fns.size} 个函数（${documented} 个有说明），${model.routes.length} 条路由，${model.schema.tables.size} 张表，用时 ${Date.now() - started} ms`,
  );
  const unassigned = model.unassigned.backend.length + model.unassigned.frontend.length;
  if (unassigned) console.log(tr`codemap: ${unassigned} 个文件未归属任何模块，见 ${cfg.codemap!.outDir}/INDEX.md`);
}

function printFn(model: Model, n: FnNode) {
  const name = (id: string) => model.fns.get(id)?.key ?? id;
  console.log(`\n${n.key}  [${n.module} · ${n.layer}]  ${n.file}:${n.fn.line}`);
  console.log(`  ${n.fn.docs ? n.fn.docs.replace(/\n/g, "\n  ") : tr("（缺少说明）")}`);
  console.log(`  ${n.fn.signature}`);
  if (n.handlerOf.length) console.log(tr`  接口：${n.handlerOf.map((r) => r.id).join(tr("，"))}`);
  if (n.callers.size) console.log(tr`  被调用：${[...n.callers].map(name).join(tr("，"))}`);
  if (n.callees.size) console.log(tr`  调用：${[...n.callees].map(name).join(tr("，"))}`);
  for (const s of n.sites ?? []) console.log("  " + s.line + ":" + s.column + " " + s.expression + " → " + (s.target ?? tr("外部或未解析")));
  if (n.tables.size) console.log(tr`  表：${[...n.tables].map(([t, w]) => `${t}${w ? tr("（写）") : ""}`).join(tr("，"))}`);
}

// 两种语言共用有界遍历，递归和菱形调用只展开一次。
function printChain(model: Model, start: FnNode, direction: "callers" | "callees", limit: number) {
  console.log(direction === "callers" ? tr("  上游调用链") : tr("  下游调用链"));
  const seen = new Set([start.id]);
  const queue = [{ node: start, depth: 0 }];
  for (const { node, depth } of queue) {
    if (depth >= limit) continue;
    for (const id of node[direction]) {
      const next = model.fns.get(id);
      if (!next) continue;
      const [from, to] = direction === "callers" ? [next, node] : [node, next];
      const lines = from.sites?.filter(s => s.target === to.id).map(s => s.line + ":" + s.column);
      console.log("    " + (depth + 1) + " · " + from.key + " → " + to.key + (lines?.length ? " @ " + lines.join(", ") : ""));
      if (!seen.has(id)) {
        seen.add(id);
        queue.push({ node: next, depth: depth + 1 });
      }
    }
  }
}

const [command, ...args] = process.argv.slice(2);
if (command === "generate") generate();
else if (command === "fn" && args[0]) {
  const model = buildModel(root, cfg);
  const q = args[0].toLowerCase();
  const exact = model.fns.get(args[0]);
  const hits = exact ? [exact] : [...model.fns.values()].filter((n) => n.key.toLowerCase().includes(q));
  const depth = args.includes("--depth") ? Number(args[args.indexOf("--depth") + 1]) : 1;
  if (!Number.isInteger(depth) || depth < 1 || depth > 30) {
    console.error(tr("--depth 需要 1 至 30 的整数"));
    process.exit(1);
  }
  for (const n of hits.slice(0, 30)) {
    printFn(model, n);
    if (depth > 1) {
      printChain(model, n, "callers", depth);
      printChain(model, n, "callees", depth);
    }
  }
  if (hits.length > 30) console.log(tr`\n…共 ${hits.length} 个匹配，只显示前 30 个`);
  if (!hits.length) console.log(tr("没有匹配的函数"));
} else if (command === "route" && args[0]) {
  const model = buildModel(root, cfg);
  const q = args[0].toLowerCase();
  for (const r of model.routes.filter((x) => x.path.toLowerCase().includes(q))) {
    const h = r.handler ? model.fns.get(r.handler) : undefined;
    console.log(`${r.method.padEnd(6)} ${r.path}  [${r.module}]  → ${h?.key ?? tr("（内联闭包）")}  ${h?.fn.docs ? "— " + h.fn.docs.split("\n")[0] : ""}`);
    for (const f of r.frontend) console.log(tr`         前端：${f.file}${f.fn ? ` · ${f.fn}` : ""}`);
  }
} else {
  console.log(tr("用法：vibedoc codemap generate | fn <名称> [--depth 层数] | route <路径片段>"));
  process.exitCode = command ? 1 : 0;
}
