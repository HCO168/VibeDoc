// End-to-end tests: every command and every board API against throwaway repositories.
//   node --test test/
// Nothing outside the temp directory is touched: the project registry lives in a temp XDG_CONFIG_HOME.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { request } from "node:http";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HOME = join(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = mkdtempSync(join(tmpdir(), "vibedoc-test-"));
const env = {
  ...process.env, VIBEDOC_LANG: "zh", XDG_CONFIG_HOME: join(tmp, "xdg"), XDG_CACHE_HOME: join(tmp, "cache"), VIBEDOC_REPO: "",
  GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.com", GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.com",
};
delete (env as Record<string, string | undefined>).VIBEDOC_REPO;
const A = join(tmp, "alpha");
const B = join(tmp, "beta");

function vibedoc(cwd: string, ...args: string[]) {
  const r = spawnSync(process.execPath, [join(HOME, "vibedoc.ts"), ...args], { cwd, env, encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
const write = (path: string, text: string) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const read = (path: string) => readFileSync(path, "utf8");

// alpha: a Rust + SQL + React project with a code map and a plugin; beta: documents only.
function makeAlpha() {
  mkdirSync(A, { recursive: true });
  spawnSync("git", ["init", "-q"], { cwd: A });
  assert.equal(vibedoc(A, "init", "--name", "Alpha").code, 0);
  const cfg = JSON.parse(read(join(A, "vibedoc.config.json")));
  delete cfg.index; // the index test turns it on
  Object.assign(cfg, {
    modules: { items: "条目" },
    modulesFile: "doc/modules/modules.yaml",
    plugins: ["tools/hello/plugin.ts"],
    codemap: { outDir: "doc/modules", crates: [{ dir: "backend/api", lib: "api" }], migrationsDir: "backend/migrations", frontendRoots: ["frontend/src"] },
  });
  write(join(A, "vibedoc.config.json"), JSON.stringify(cfg, null, 2));
  write(join(A, "doc/modules/modules.yaml"), "modules:\n  items:\n    title: 条目\n    metadata:\n      manifest: item-manifest.json\n      cargo: backend/api/Cargo.toml\n    backend: [backend/api/src/**]\n    frontend: [frontend/src/**]\n    schemas: [shop]\n");
  write(join(A, "backend/api/Cargo.toml"), '[package]\nname = "api"\n');
  write(join(A, "backend/api/src/lib.rs"), [
    "use axum::{routing::get, Router, Json};",
    "pub mod items;",
    "/// 组装路由。",
    "pub fn build_app() -> Router {",
    '    Router::new().route("/items", get(items::list_items))',
    "}",
  ].join("\n"));
  write(join(A, "backend/api/src/items.rs"), [
    "use axum::Json;",
    "use serde::Serialize;",
    "#[derive(Serialize)]",
    "pub struct ItemDto {",
    "    pub id: i64,",
    "    pub title: String,",
    "}",
    "/// 列出全部条目。",
    "pub async fn list_items() -> Json<Vec<ItemDto>> {",
    '    let _ = sqlx::query("SELECT id, title FROM shop.items");',
    "    Json(vec![])",
    "}",
  ].join("\n"));
  write(join(A, "backend/api/src/main.rs"), "fn main() { let _ = api::build_app(); }\n");
  write(join(A, "backend/migrations/shop/0001_items.sql"), "CREATE TABLE shop.items (id BIGINT PRIMARY KEY, title TEXT NOT NULL);\n");
  write(join(A, "frontend/src/api.ts"), "const API = 'https://api.example.com';\nexport async function listItems() {\n  return (await fetch(`${API}/items`)).json();\n}\n");
  write(join(A, "frontend/src/unused.ts"), 'import { listItems } from "./api";\nexport const unused = listItems;\n');
  write(join(A, "frontend/src/App.tsx"), 'import { Route } from "react-router-dom";\nimport ItemsPage from "./ItemsPage";\nexport default function App() { return <Route path="/items" element={<ItemsPage />} />; }\n');
  write(join(A, "frontend/src/ItemsPage.tsx"), 'import { listItems } from "./api";\nexport default function ItemsPage() { listItems(); return null; }\n');
  write(join(A, "tools/hello/plugin.ts"), [
    'import { writeFileSync } from "node:fs";',
    'import { join } from "node:path";',
    "export default {",
    '  name: "hello", title: "问候", client: "client.js", watch: ["hello.txt"],',
    '  rules: "- Say hello in `hello.txt` with `vibedoc hello <名字>`.",',
    '  commands: { hello: { describe: "写问候", run(args, ctx) { writeFileSync(join(ctx.root, "hello.txt"), `你好 ${args[0]}`); console.log("done"); } } },',
    '  get: { greeting: (q, ctx) => ({ to: q.get("to") ?? "世界", name: ctx.cfg.name }) },',
    '  post: { greet: (data, ctx) => { writeFileSync(join(ctx.root, "hello.txt"), `你好 ${data.name}`); ctx.notify(); return { ok: true }; } },',
    "};",
  ].join("\n"));
  write(join(A, "tools/hello/client.js"), 'VibeDoc.registerView("hello", (vd) => vd.h("div", {}, "hello"));\n');
  // Plugins and the code map were added after init, so the rule block must be synced again.
  assert.equal(vibedoc(A, "agents", "check").code, 1);
  vibedoc(A, "agents", "sync");
}

let server: ChildProcess;
let base = "";
let token = "";
async function api(method: string, path: string, data?: unknown, withToken = true) {
  // 同步 CLI 测试可能超过服务端的空闲超时，避免复用已关闭的测试连接。
  const res = await fetch(`${base}${path}`, { method, headers: { Connection: "close", "Content-Type": "application/json", ...(withToken ? { "X-Board-Token": token } : {}) }, body: data === undefined ? undefined : JSON.stringify(data) });
  const text = await res.text();
  let json: any = text;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json };
}

before(async () => {
  makeAlpha();
  mkdirSync(B, { recursive: true });
  assert.equal(vibedoc(B, "init", "--name", "Beta").code, 0);
  // Documents only, without the index new projects start with.
  const beta = JSON.parse(read(join(B, "vibedoc.config.json")));
  delete beta.index;
  beta.git = { promotion: ["dev", "main"], branchPrefix: "codex/" };
  write(join(B, "vibedoc.config.json"), JSON.stringify(beta, null, 2));
  assert.equal(vibedoc(B, "agents", "sync").code, 0);
  const port = 47000 + Math.floor(Math.random() * 1000);
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(HOME, "server.ts")], { cwd: tmp, env: { ...env, PORT: String(port) }, stdio: "pipe" });
  for (let i = 0; i < 100; i++) {
    try {
      const html = await (await fetch(`${base}/`, { headers: { Connection: "close" } })).text();
      token = /(?:const|let) TOKEN = "([a-f0-9]+)"/.exec(html)![1];
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  assert.ok(token, "server did not start");
});
after(async () => {
  if (server && server.exitCode === null) {
    const closed = new Promise((r) => server.once("exit", r));
    server.kill();
    await closed;
  }
  // Windows keeps a folder busy for a moment after the last process using it has ended.
  rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

test("init scaffolds the document tree, rule blocks and registry", () => {
  for (const f of ["CLAUDE.md", "AGENTS.md", "doc/AGENTS.md", "doc/README.md", "doc/human/open_questions.md", "doc/human/rules/README.md", "doc/features/README.md", "doc/table-changes/README.md", "doc/todo.md", "doc/totest/AGENTS.md", "doc/change_logs/README.md"]) {
    assert.ok(existsSync(join(B, f)), f);
  }
  assert.match(read(join(B, "AGENTS.md")), /<!-- vibedoc:rules:begin[\s\S]*`dev` → `main`[\s\S]*<!-- vibedoc:rules:end -->/);
  assert.doesNotMatch(read(join(B, "doc/README.md")), /\{\{/);
  assert.match(vibedoc(B, "projects").out, /alpha[\s\S]*beta/);
});

test("agents sync keeps project text, follows config and plugin rules", () => {
  const path = join(B, "AGENTS.md");
  write(path, read(path).replace("（在这里写本项目特有的规则", "- 只属于 Beta 的规则\n（在这里写本项目特有的规则"));
  assert.equal(vibedoc(B, "agents", "check").code, 0);
  const cfgPath = join(B, "vibedoc.config.json");
  const cfg = JSON.parse(read(cfgPath));
  cfg.git.promotion = ["dev", "beta", "main"];
  write(cfgPath, JSON.stringify(cfg));
  assert.equal(vibedoc(B, "agents", "check").code, 1);
  assert.match(vibedoc(B, "agents", "sync").out, /AGENTS.md: 已更新/);
  assert.match(read(path), /`dev` → `beta` → `main`/);
  assert.match(read(path), /只属于 Beta 的规则/);
  assert.match(read(join(A, "AGENTS.md")), /vibedoc codemap generate[\s\S]*## Project Plugins[\s\S]*vibedoc hello/);
});

test("document commands: change logs, questions, todo, totest", () => {
  const log = vibedoc(B, "changelog", "new", "--role", "tab-button-fixer", "--slug", "first").out.trim();
  assert.match(log, /^doc\/change_logs\/\d{4}-\d{2}-\d{2}\/\d{6}_tab-button-fixer_first\.md$/);
  assert.match(read(join(B, log)), /^## time: .* \| role: tab-button-fixer\n\n### 变更内容[\s\S]*### 文档[\s\S]*### 验证/);
  assert.equal(vibedoc(B, "changelog", "new", "--role", "Bad Role", "--slug", "x").code, 1);
  assert.match(vibedoc(B, "changelog", "list").out, /tab-button-fixer\s+first/);
  // Roles are responsibility titles: agent names, bare layers and generic jobs are refused with a hint.
  const before = vibedoc(B, "changelog", "list", "100").out;
  for (const role of ["frontend", "claude", "codex", "fullstack", "backend", "developer", "docs", "ops", "tooling", "frontend-developer", "fullstack-developer", "backend-developer", "full-stack-developer", "web-developer", "claude-docs-fixer", "gpt5", "tester", "tab--fixer", "-fixer"]) {
    const r = vibedoc(B, "changelog", "new", "--role", role, "--slug", "x");
    assert.equal(r.code, 1, role);
    assert.match(r.out, /负责对象 \+ 职责[\s\S]*tab-button-fixer/, role);
  }
  assert.match(vibedoc(B, "changelog", "new", "--role", "frontend", "--slug", "x").out, /--generic/);
  assert.equal(vibedoc(B, "changelog", "list", "100").out, before);
  for (const role of ["docs-feature-developer", "survey-website-developer"]) assert.equal(vibedoc(B, "changelog", "new", "--role", role, "--slug", "ok").code, 0, role);
  // --generic only admits generic developer roles; agent names stay refused.
  assert.match(vibedoc(B, "changelog", "new", "--role", "fullstack-developer", "--slug", "generic", "--generic").out.trim(), /_fullstack-developer_generic\.md$/);
  assert.equal(vibedoc(B, "changelog", "new", "--role", "claude", "--slug", "generic", "--generic").code, 1);
  // Outside Git no branch is written; inside, the header records the checked-out branch and list shows it.
  assert.doesNotMatch(read(join(B, log)), /branch:/);
  const L = join(tmp, "logs-branch");
  mkdirSync(L, { recursive: true });
  spawnSync("git", ["init", "-q", "-b", "codex/tab-button-fix"], { cwd: L });
  assert.equal(vibedoc(L, "init", "--name", "Logs").code, 0);
  const onBranch = vibedoc(L, "changelog", "new", "--role", "tab-button-fixer", "--slug", "branch").out.trim();
  assert.match(read(join(L, onBranch)), /^## time: .* \| role: tab-button-fixer \| branch: codex\/tab-button-fix\n\n### 变更内容/);
  assert.match(vibedoc(L, "changelog", "list").out, /tab-button-fixer\s+branch  \[codex\/tab-button-fix\]/);
  vibedoc(B, "question", "add", "要不要深色模式？", "--body", "默认跟随系统");
  vibedoc(B, "question", "add", "是否允许匿名");
  assert.match(vibedoc(B, "question", "list").out, /1\. 要不要深色模式？[\s\S]*默认跟随系统[\s\S]*2\. 是否允许匿名/);
  vibedoc(B, "question", "resolve", "1");
  assert.doesNotMatch(read(join(B, "doc/human/open_questions.md")), /深色模式/);
  vibedoc(B, "todo", "add", "backlog", "支持导出");
  assert.equal(vibedoc(B, "todo", "add", "later", "x").code, 1);
  assert.match(vibedoc(B, "todo", "list").out, /## Backlog（1）\n- 支持导出/);
  write(join(B, "doc/totest/login.md"), "# 登录\n");
  assert.match(vibedoc(B, "totest", "list").out, /doc\/totest\/login\.md/);
});

test("rule, feature and table commands", () => {
  write(join(B, "doc/human/rules/app.md"), "# 应用\n\n## 后端\n\n### 登录失败五次锁定\n锁十分钟。\n");
  assert.match(vibedoc(B, "rules", "list").out, /app-1\s+新提出/);
  vibedoc(B, "rules", "confirm", "app-1");
  vibedoc(B, "rules", "start", "app-1");
  assert.match(vibedoc(B, "rules", "mark", "app-1", "--impl", "login").out, /已实现/);
  write(join(B, "doc/human/rules/app.md"), read(join(B, "doc/human/rules/app.md")).replace("锁十分钟。", "锁三十分钟。"));
  assert.match(vibedoc(B, "rules", "list").out, /app-1\s+已修改/);
  write(join(B, "doc/features/app.md"), "# 应用\n\n## 账号\n\n### 登录\n密码登录。\n");
  vibedoc(B, "features", "refresh");
  assert.match(vibedoc(B, "features", "set", "done", "app-f1").out, /已持久化/);
  assert.match(vibedoc(B, "features", "summary").out, /app\s+已持久化 1/);
  assert.equal(vibedoc(B, "features", "set", "bogus", "app-f1").code, 1);
});

test("plugins: listing, commands", () => {
  assert.match(vibedoc(A, "plugins").out, /hello（问候）[\s\S]*vibedoc hello/);
  assert.match(vibedoc(A, "hello", "小明").out, /done/);
  assert.equal(read(join(A, "hello.txt")), "你好 小明");
  assert.equal(vibedoc(A, "no-such-command").code, 1);
});

test("code map: routes, handlers, tables and frontend calls", () => {
  assert.match(vibedoc(A, "codemap", "route", "/items").out, /GET\s+\/items[\s\S]*list_items[\s\S]*列出全部条目/);
  assert.match(vibedoc(A, "codemap", "fn", "list_items").out, /shop\.items/);
  assert.equal(vibedoc(A, "codemap", "generate").code, 0);
  assert.ok(existsSync(join(A, "doc/modules/items/api.md")));
  assert.equal(vibedoc(B, "codemap", "generate").code, 1);
});

test("server: projects, health and token checks", async () => {
  const health = await api("GET", "/api/health");
  assert.equal(health.json.mode, "registry");
  const { json } = await api("GET", "/api/projects");
  const alpha = json.projects.find((p: any) => p.id === "alpha");
  const beta = json.projects.find((p: any) => p.id === "beta");
  assert.ok(alpha && beta);
  assert.equal(alpha.codemap, true);
  assert.equal(beta.codemap, false);
  assert.deepEqual(alpha.plugins, [{ name: "hello", title: "问候", view: true }]);
  assert.deepEqual(beta.agents, []);
  assert.equal((await api("POST", "/api/p/beta/rules", { module: "app", layer: "api", title: "x", body: "" }, false)).status, 403);
  assert.equal((await api("GET", "/api/p/nope/rules")).status, 404);
});

test("模块元信息随来源更新，区分缺失、空依赖和构建版本", async () => {
  const getModule = async () => {
    const { json } = await api("GET", "/api/projects");
    return json.projects.find((p: any) => p.id === "alpha").modules.find((m: any) => m.id === "items").metadata;
  };
  assert.equal((await getModule()).errors.length, 2);
  const cargo = join(A, "backend/api/Cargo.toml");
  write(cargo, '[package]\nversion = "1.2.3"\n[dependencies]\n');
  const path = join(A, "item-manifest.json");
  write(path, JSON.stringify({ module_id: "items", requires: [], conflicts: [] }));
  const first = await getModule();
  assert.equal(first.sourceVersion, "1.2.3");
  assert.deepEqual(first.manifest.requires, []);
  assert.equal(first.manifest.buildVersion, undefined);
  write(path, JSON.stringify({ module_id: "items", module_version: "2.0.0", conflicts: [
    { module_id: "legacy", capability: "legacy.api", api_version: "^1" }
  ] }));
  const next = await getModule();
  assert.equal(next.manifest.buildVersion, "2.0.0");
  assert.equal(next.manifest.requires, undefined);
  assert.deepEqual(next.manifest.conflicts, ["legacy legacy.api ^1"]);
  write(path, JSON.stringify({ module_id: "other" }));
  assert.equal((await getModule()).errors.length, 1);
});

// A raw request, so Origin and Host can be set like a browser on another site would.
function raw(method: string, path: string, headers: Record<string, string>): Promise<{ status: number; headers: Record<string, any>; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(`${base}${path}`, { method, headers }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("hosted board: allowed origins, preflight and loopback-only hosts", async () => {
  const site = "https://vibedoc.hconet.com";
  // Off by default: a website gets no CORS access and no token.
  let r = await raw("GET", "/api/session", { Origin: site });
  assert.equal(r.status, 403);
  assert.equal(r.headers["access-control-allow-origin"], undefined);
  assert.equal(vibedoc(tmp, "web", "on").code, 0);
  r = await raw("GET", "/api/session", { Origin: site });
  assert.equal(r.status, 200);
  assert.equal(r.headers["access-control-allow-origin"], site);
  assert.equal(JSON.parse(r.body).token, token);
  assert.equal(JSON.parse(r.body).api, 1);
  const pre = await raw("OPTIONS", "/api/p/beta/rules", { Origin: site, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type,x-board-token", "Access-Control-Request-Private-Network": "true" });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers["access-control-allow-private-network"], "true");
  assert.match(pre.headers["access-control-allow-headers"], /X-Board-Token/);
  // Other websites stay refused, and so does a request addressed to another host name (DNS rebinding).
  assert.equal((await raw("GET", "/api/projects", { Origin: "https://evil.example" })).status, 403);
  assert.equal((await raw("GET", "/api/p/alpha/rules", { Host: "evil.example:80" })).status, 403);
  assert.equal((await raw("GET", "/", { Host: "evil.example" })).status, 403);
  // The board page cannot be framed by another site.
  assert.equal((await raw("GET", "/", {})).headers["x-frame-options"], "DENY");
  // Self-hosted copies are added explicitly; plain http websites are rejected.
  assert.equal(vibedoc(tmp, "web", "on", "--origin", "https://board.example.org/x").code, 0);
  assert.equal((await raw("GET", "/api/session", { Origin: "https://board.example.org" })).status, 200);
  assert.equal(vibedoc(tmp, "web", "on", "--origin", "http://example.com").code, 1);
  // An allowed website edits documents, but cannot make this machine load code or stop the server.
  const asSite = { Origin: site, "X-Board-Token": token, "Content-Type": "application/json" };
  for (const [method, path] of [["POST", "/api/projects"], ["DELETE", "/api/projects/beta"], ["POST", "/api/p/beta/plugins"], ["POST", "/api/p/beta/plugins/new"], ["POST", "/api/shutdown"]]) {
    const denied = await raw(method, path, asSite);
    assert.equal(denied.status, 403, path);
  }
  assert.ok((await api("GET", "/api/projects")).json.projects.some((p: any) => p.id === "beta"));
  assert.equal(vibedoc(tmp, "web", "off").code, 0);
  // Without an Origin header the browser still says that another site asked; a followed link is fine.
  assert.equal((await raw("GET", "/api/session", { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "no-cors" })).status, 403);
  assert.equal((await raw("GET", "/", { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate" })).status, 200);
  assert.equal((await raw("GET", "/api/projects", { "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "cors" })).status, 200);
  assert.equal((await raw("GET", "/api/session", { Origin: site })).status, 403);
});

test("server: rules board", async () => {
  const created = await api("POST", "/api/p/beta/rules", { module: "app", layer: "api", title: "分享链接 7 天过期", body: "可延长", target: null });
  assert.equal(created.status, 201);
  const id = created.json.id;
  assert.equal((await api("PUT", `/api/p/beta/rules/${id}`, { title: "分享链接 30 天过期", body: "可延长" })).json.title, "分享链接 30 天过期");
  assert.equal((await api("POST", `/api/p/beta/rules/${id}/status`, { status: "parked" })).json.effective, "parked");
  assert.equal((await api("POST", `/api/p/beta/rules/${id}/status`, { status: "done" })).status, 409);
  assert.equal((await api("POST", "/api/p/beta/rules", { module: "nope", layer: "api", title: "x" })).status, 400);
  assert.ok((await api("GET", "/api/p/beta/rules")).json.items.some((r: any) => r.id === id));
});

test("server: feature document", async () => {
  const f = await api("POST", "/api/p/beta/features", { module: "app", section: "待规划", title: "深色模式", body: "跟随系统" });
  assert.equal(f.status, 201);
  const doc = (await api("GET", "/api/p/beta/features")).json.modules.find((m: any) => m.module === "app");
  const text = doc.text.replace("### 登录\n密码登录。", "### 密码登录\n用户名或邮箱加密码。").replace("跟随系统", "跟随系统，可手动切换");
  assert.equal((await api("PUT", "/api/p/beta/features/doc/app", { text, version: doc.version })).status, 200);
  const items = (await api("GET", "/api/p/beta/features")).json.items;
  assert.equal(items.find((i: any) => i.title === "密码登录").effective, "modified"); // renamed in place keeps its state
  assert.equal(items.find((i: any) => i.title === "深色模式").effective, "new");
  assert.equal((await api("PUT", "/api/p/beta/features/doc/app", { text, version: doc.version })).status, 409); // stale version
});

test("server: table requests", async () => {
  const spec = { op: "create", schema: "shop", name: "orders", comment: "订单", columns: [{ name: "id", type: "uuid", pk: true }, { name: "total", type: "integer", notNull: true }], notes: "" };
  const preview = await api("POST", "/api/p/alpha/tables/preview", { spec });
  assert.match(preview.json.sql, /CREATE TABLE shop\.orders/);
  const created = await api("POST", "/api/p/alpha/tables", { spec });
  assert.equal(created.status, 201);
  assert.match(vibedoc(A, "tables", "show", created.json.id).out, /CREATE TABLE/);
  const edited = await api("PUT", `/api/p/alpha/tables/${created.json.id}`, { spec: { ...spec, comment: "订单，每次结算一张" } });
  assert.equal(edited.status, 200);
  assert.equal((await api("DELETE", `/api/p/alpha/tables/${created.json.id}`)).status, 200);
});

test("server: project documents", async () => {
  const docs = (await api("GET", "/api/p/beta/docs")).json;
  assert.equal(docs.questions.length, 1);
  assert.equal((await api("POST", `/api/p/beta/docs/questions/${docs.questions[0].n}/answer`, { answer: "允许，但要登录" })).status, 200);
  assert.match(vibedoc(B, "question", "list").out, /用户已答复[\s\S]*允许，但要登录/);
  assert.equal((await api("POST", "/api/p/beta/docs/todo", { section: "doing", item: "改登录页" })).status, 201);
  assert.equal((await api("POST", "/api/p/beta/docs/requests", { name: "分享", text: "我想要分享链接" })).status, 201);
  const up = await fetch(`${base}/api/p/beta/docs/sketches?name=login%20v1.png`, { method: "POST", headers: { Connection: "close", "X-Board-Token": token }, body: new Uint8Array([137, 80, 78, 71]) });
  assert.equal(up.status, 201);
  assert.equal((await fetch(`${base}/api/p/beta/docs/raw?path=${encodeURIComponent("doc/human/ui-sketch/login v1.png")}`, { headers: { Connection: "close" } })).headers.get("content-type"), "image/png");
  const after = (await api("GET", "/api/p/beta/docs")).json;
  assert.ok(after.requests.some((f: any) => f.name === "分享.md"));
  assert.ok(after.sketches.some((f: any) => f.name === "login v1.png"));
  assert.ok(after.todo.find((s: any) => s.name === "In Progress").items.includes("改登录页"));
  assert.ok((await api("GET", "/api/p/beta/docs/changelogs")).json.items.length >= 1);
  assert.equal((await api("GET", `/api/p/beta/docs/file?path=${encodeURIComponent("doc/todo.md")}`)).status, 200);
  assert.equal((await api("GET", `/api/p/beta/docs/file?path=${encodeURIComponent("../../etc/passwd")}`)).status, 403);
  assert.equal((await api("GET", `/api/p/beta/docs/file?path=vibedoc.config.json`)).status, 403);
});

test("server: code map and plugin routes", async () => {
  const map = (await api("GET", "/api/p/alpha/codemap")).json;
  const route = map.routes.find((r: any) => r.path === "/items");
  assert.ok(route);
  assert.ok(route.frontend.some((f: any) => f.file === "frontend/src/api.ts" && f.fn === "listItems"), JSON.stringify(route.frontend));
  assert.ok(map.frontendRoutes.some((r: any) => r.path === "/items" && r.component === "ItemsPage"), JSON.stringify(map.frontendRoutes));
  assert.ok(map.tables.some((t: any) => t.key === "shop.items"));
  assert.equal((await api("GET", "/api/p/beta/codemap")).json.disabled, true);
  assert.deepEqual((await api("GET", "/api/p/alpha/plugins/hello/greeting?to=VibeDoc")).json, { to: "VibeDoc", name: "Alpha" });
  assert.equal((await api("POST", "/api/p/alpha/plugins/hello/greet", { name: "看板" })).json.ok, true);
  assert.equal(read(join(A, "hello.txt")), "你好 看板");
  const client = await fetch(`${base}/api/p/alpha/plugins/hello/client.js`, { headers: { Connection: "close" } });
  assert.match(await client.text(), /registerView\("hello"/);
  assert.equal((await api("GET", "/api/p/alpha/plugins/nope/x")).status, 404);
});

test("registry: add and remove follow into the running server", async () => {
  const C = join(tmp, "gamma");
  mkdirSync(C, { recursive: true });
  vibedoc(C, "init", "--name", "Gamma");
  for (let i = 0; i < 30 && !(await api("GET", "/api/projects")).json.projects.some((p: any) => p.id === "gamma"); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok((await api("GET", "/api/projects")).json.projects.some((p: any) => p.id === "gamma"));
  assert.match(vibedoc(tmp, "remove", "gamma").out, /已移除/);
  for (let i = 0; i < 30 && (await api("GET", "/api/projects")).json.projects.some((p: any) => p.id === "gamma"); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(!(await api("GET", "/api/projects")).json.projects.some((p: any) => p.id === "gamma"));
});

test("adding things: modules, plugins and documents from the board and the CLI", async () => {
  // Module into modules.yaml (alpha): inserted first under modules:, and immediately known.
  const mod = await api("POST", "/api/p/alpha/modules", { id: "billing", title: "计费: 账单", backend: ["backend/api/src/billing*"], schemas: ["billing"] });
  assert.equal(mod.status, 201);
  assert.match(read(join(A, "doc/modules/modules.yaml")), /^modules:\n  billing:\n    title: "计费 账单"|^modules:\n  billing:\n    title: "计费: 账单"/m);
  assert.equal((await api("POST", "/api/p/alpha/modules", { id: "billing", title: "重复" })).status, 409);
  assert.equal((await api("POST", "/api/p/alpha/modules", { id: "Bad-Id", title: "x" })).status, 400);
  const projects = (await api("GET", "/api/projects")).json.projects;
  assert.ok(projects.find((p: any) => p.id === "alpha").modules.some((m: any) => m.id === "billing"));
  assert.equal((await api("POST", "/api/p/alpha/rules", { module: "billing", layer: "backend", title: "发票编号连续", body: "" })).status, 201);
  // Module into the config's inline modules (beta) through the CLI.
  assert.match(vibedoc(B, "module", "add", "search", "搜索").out, /vibedoc\.config\.json/);
  assert.equal(JSON.parse(read(join(B, "vibedoc.config.json"))).modules.search, "搜索");
  assert.equal((await api("POST", "/api/p/beta/modules", { id: "export", title: "导出" })).status, 201);
  assert.ok((await api("GET", "/api/projects")).json.projects.find((p: any) => p.id === "beta").modules.some((m: any) => m.id === "export"));
  // Plugins: registered once, outside paths refused.
  write(join(B, "tools/p/plugin.ts"), 'export default { name: "p", commands: { ping: { describe: "ping", run() { console.log("pong"); } } } };\n');
  assert.equal((await api("POST", "/api/p/beta/plugins", { path: "tools/p/plugin.ts" })).status, 201);
  assert.equal((await api("POST", "/api/p/beta/plugins", { path: "tools/p/plugin.ts" })).status, 409);
  assert.equal((await api("POST", "/api/p/beta/plugins", { path: "../outside.ts" })).status, 400);
  assert.match(vibedoc(B, "ping").out, /pong/);
  // Documents.
  assert.equal((await api("POST", "/api/p/beta/docs/questions", { title: "要不要导出 CSV？", body: "" })).status, 201);
  assert.match(read(join(B, "doc/human/open_questions.md")), /要不要导出 CSV？/);
  assert.equal((await api("POST", "/api/p/beta/docs/goals", { title: "上线 1.0", text: "- 目标：发布" })).status, 201);
  assert.match(read(join(B, "doc/goal_logs.md")), /## 上线 1\.0\n\n- 目标：发布/);
  assert.equal((await api("POST", "/api/p/beta/docs/totest", { name: "export", text: "# 导出\n\n## 待验证行为" })).status, 201);
  assert.equal((await api("POST", "/api/p/beta/docs/totest", { name: "export", text: "again" })).status, 409);
  assert.equal((await api("POST", "/api/p/beta/docs/deliverables", { name: "manual", text: "# 手册" })).status, 201);
  const vague = await api("POST", "/api/p/beta/docs/changelogs", { role: "frontend-developer", slug: "plan", body: "x" });
  assert.equal(vague.status, 400);
  assert.match(vague.json.error, /负责对象 \+ 职责/);
  assert.equal((await api("POST", "/api/p/beta/docs/changelogs", { role: "developer", slug: "plan-generic", body: "x", generic: "1" })).status, 201);
  const log = await api("POST", "/api/p/beta/docs/changelogs", { role: "roadmap-planner", slug: "plan", body: "### 变更内容\n\n- 定计划" });
  assert.equal(log.status, 201);
  assert.match(read(join(B, log.json.path)), /^## time: .* \| role: roadmap-planner\n\n### 变更内容\n\n- 定计划/);
  // Projects: a plain folder needs init, then appears; removing only unregisters.
  const D = join(tmp, "delta");
  mkdirSync(D, { recursive: true });
  const needs = await api("POST", "/api/projects", { path: D });
  assert.equal(needs.status, 409);
  assert.equal(needs.json.needsInit, true);
  const added = await api("POST", "/api/projects", { path: D, init: true, name: "Delta" });
  assert.equal(added.status, 201);
  assert.equal(added.json.id, "delta");
  assert.ok(existsSync(join(D, "AGENTS.md")));
  assert.ok((await api("GET", "/api/projects")).json.projects.some((p: any) => p.id === "delta"));
  assert.equal((await api("DELETE", "/api/projects/delta")).status, 200);
  assert.ok(!(await api("GET", "/api/projects")).json.projects.some((p: any) => p.id === "delta"));
  assert.ok(existsSync(join(D, "vibedoc.config.json")));
});

test("standard modules, plugin scaffold and the AI skill", async () => {
  assert.match(vibedoc(tmp, "module", "catalog").out, /auth\s+账号与安全[\s\S]*gameplay\s+核心玩法/);
  const catalog = (await api("GET", "/api/module-catalog")).json;
  assert.ok(catalog.groups.some((g: any) => g.modules.some((m: any) => m.id === "files")));
  // init with standard modules and feature drafts
  const E = join(tmp, "epsilon");
  mkdirSync(E, { recursive: true });
  assert.equal(vibedoc(E, "init", "--name", "Epsilon", "--modules", "auth,profile", "--features").code, 0);
  assert.deepEqual(Object.keys(JSON.parse(read(join(E, "vibedoc.config.json"))).modules), ["auth", "profile"]);
  assert.match(read(join(E, "doc/features/auth.md")), /## 常见功能（待确认）[\s\S]*### 注册\n<!-- feature:auth-f1 status=new/);
  assert.match(vibedoc(E, "features", "list").out, /auth-f1\s+新提出/);
  assert.equal(vibedoc(E, "init", "--modules", "nope").code, 1);
  // add standard modules later, from the board and the CLI; existing ones are skipped
  for (let i = 0; i < 30 && !(await api("GET", "/api/projects")).json.projects.some((p: any) => p.id === "epsilon"); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal((await api("POST", "/api/p/epsilon/modules", { standard: ["notifications", "auth"], features: false })).status, 201);
  assert.ok(JSON.parse(read(join(E, "vibedoc.config.json"))).modules.notifications);
  assert.ok(!existsSync(join(E, "doc/features/notifications.md")));
  assert.match(vibedoc(E, "module", "add", "--standard", "settings", "--features").out, /settings/);
  assert.ok(existsSync(join(E, "doc/features/settings.md")));
  // a new project from the board, initialized with modules
  const F = join(tmp, "phi");
  mkdirSync(F, { recursive: true });
  assert.equal((await api("POST", "/api/projects", { path: F, init: true, name: "Phi", modules: ["gameplay", "economy"], features: true })).status, 201);
  assert.deepEqual(Object.keys(JSON.parse(read(join(F, "vibedoc.config.json"))).modules), ["gameplay", "economy"]);
  assert.ok(existsSync(join(F, "doc/features/economy.md")));
  // plugin scaffold: files, registration, command, board route and script
  assert.match(vibedoc(E, "plugins", "new", "release-notes", "--title", "发布说明", "--view").out, /已创建并登记插件/);
  assert.ok(existsSync(join(E, "tools/vibedoc-plugins/release-notes/client.js")));
  assert.match(vibedoc(E, "plugins").out, /release-notes（发布说明）[\s\S]*vibedoc release-notes/);
  assert.match(vibedoc(E, "release-notes").out, /"project": "Epsilon"/);
  assert.equal(vibedoc(E, "plugins", "new", "release-notes").code, 1);
  assert.equal((await api("POST", "/api/p/epsilon/plugins/new", { name: "board-only", title: "看板", view: true })).status, 201);
  for (let i = 0; i < 30 && !(await api("GET", "/api/projects")).json.projects.find((p: any) => p.id === "epsilon").plugins.some((x: any) => x.name === "board-only"); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal((await api("GET", "/api/p/epsilon/plugins/board-only/summary")).json.project, "Epsilon");
  assert.match(await (await fetch(`${base}/api/p/epsilon/plugins/board-only/client.js`, { headers: { Connection: "close" } })).text(), /registerView\("board-only"/);
  // skill: path and project install
  assert.match(vibedoc(E, "skill", "path").out.trim(), /skills[\\/]vibedoc-plugin$/);
  assert.match(vibedoc(E, "skill", "install", "--project").out, /\.claude[\\/]skills[\\/]vibedoc-plugin/);
  assert.match(read(join(E, ".claude/skills/vibedoc-plugin/SKILL.md")), /^---\nname: vibedoc-plugin/);
  assert.ok(existsSync(join(E, ".claude/skills/vibedoc-plugin/references/examples.md")));
});

test("web and game presets can be previewed and customized without partial writes", async () => {
  const cat = (await api("GET", "/api/module-catalog")).json;
  const known = new Set(cat.groups.flatMap((g: any) => g.modules.map((m: any) => m.id)));
  assert.equal(new Set(cat.presets.map((p: any) => p.id)).size, 8);
  for (const p of cat.presets) assert.ok(p.modules.every((id: string) => known.has(id)), p.id);
  assert.match(vibedoc(tmp, "preset", "show", "website").out, /accessibility\s+响应式与无障碍/);
  const W = join(tmp, "preset-web"), G = join(tmp, "preset-game");
  mkdirSync(W);
  mkdirSync(G);
  assert.equal(vibedoc(W, "init", "--preset", "invalid").code, 1);
  assert.equal(vibedoc(W, "init", "--preset", "website", "--modules", "content,bad").code, 1);
  assert.ok(!existsSync(join(W, "vibedoc.config.json")));
  assert.equal(vibedoc(W, "init", "--preset", "website", "--features").code, 0);
  assert.deepEqual(Object.keys(JSON.parse(read(join(W, "vibedoc.config.json"))).modules), cat.presets.find((p: any) => p.id === "website").modules);
  const contentFile = join(W, "doc/features/content.md");
  write(contentFile, "# 自己维护的内容文档\n");
  assert.equal(vibedoc(W, "module", "add", "--preset", "community-site", "--features").code, 0);
  assert.equal(read(contentFile), "# 自己维护的内容文档\n");
  assert.ok(existsSync(join(W, "doc/features/community.md")));
  const added = await api("POST", "/api/projects", { path: G, init: true, preset: "simulation-game", modules: ["gameplay", "simulation", "playtest"], features: true });
  assert.equal(added.status, 201);
  assert.deepEqual(Object.keys(JSON.parse(read(join(G, "vibedoc.config.json"))).modules), ["gameplay", "simulation", "playtest"]);
  assert.match(read(join(G, "doc/features/simulation.md")), /### 模拟规则\n<!-- feature:simulation-f1 status=new/);
});

test("todo changes preserve Markdown, reject stale moves, and record completion evidence", async () => {
  const doc = join(B, "doc/todo.md");
  const original = read(doc);
  try {
    write(doc, "# 待办\r\n\r\n## 1. Backlog\r\n\r\n- 首次登录\r\n  - 保留原有步骤\r\n  ```text\r\n  - 代码示例\r\n  ```\r\n\r\n## In Progress\r\n\r\n## Under Test\r\n\r\n## 团队笔记\r\n\r\n- 不移动这行\r\n");
    const snapshot = async () => (await api("GET", "/api/p/beta/docs")).json;
    const move = (version: string, from: string, to: string, evidence = "") => api("POST", "/api/p/beta/docs/todo/move", { from, to, version, evidence, number: 1 });
    const version = (await snapshot()).todoVersion;
    assert.equal((await move(version, "backlog", "doing")).status, 200);
    assert.equal((await move(version, "doing", "testing")).status, 409);
    assert.equal(vibedoc(B, "todo", "move", "doing", "1", "testing").code, 0);
    const current = (await snapshot()).todoVersion;
    assert.equal((await move(current, "testing", "done")).status, 400);
    assert.equal((await move(current, "testing", "done", "登录回归用例通过")).status, 200);
    assert.match(read(doc), /## Done\r\n\r\n- 首次登录\r\n  - 保留原有步骤\r\n  ```text\r\n  - 代码示例\r\n  ```\r\n  验收证据：登录回归用例通过/);
    assert.match(read(doc), /## 团队笔记\r\n\r\n- 不移动这行/);
  } finally {
    write(doc, original);
  }
});

test("roadmap milestones validate dependencies, concurrent edits and release checks", async () => {
  const route = "/api/p/beta/docs/roadmap";
  const item = (id: string) => ({ id, title: id === "prototype" ? "可玩原型" : "首发", due: "2027-01-12", owner: "小林", goal: "完成核心流程" });
  const create = (value: object) => api("POST", route, value);
  const update = (value: object) => api("PUT", route, value);
  const list = async () => (await api("GET", route)).json.items;
  assert.equal((await create({ ...item("../secret") })).status, 400);
  assert.equal((await create({ ...item("prototype"), due: "2027-02-30" })).status, 400);
  assert.equal((await create(item("prototype"))).status, 201);
  assert.equal((await create(item("prototype"))).status, 409);
  assert.equal((await create({ ...item("release"), dependsOn: ["absent"] })).status, 400);
  assert.equal((await create({ ...item("release"), dependsOn: ["prototype"], checks: [{ text: "测试包可启动", checked: false }] })).status, 201);
  const [prototype, release] = await list();
  assert.deepEqual(release.blockedBy, ["prototype"]);
  assert.equal((await update({ ...prototype, dependsOn: ["release"] })).status, 400);
  assert.equal((await update({ ...release, status: "done" })).status, 400);
  assert.equal(vibedoc(B, "roadmap", "set", "prototype", "done").code, 0);
  assert.equal((await update({ ...release, status: "done" })).status, 400);
  assert.equal((await update({ ...release, checks: [{ text: "测试包可启动", checked: true }] })).status, 200);
  assert.equal((await update({ ...release, status: "done" })).status, 409);
  assert.equal(vibedoc(B, "roadmap", "set", "release", "done").code, 0);
  const [done] = (await list()).filter((m: any) => m.id === "release");
  assert.equal(done.status, "done");
  assert.deepEqual(done.blockedBy, []);
  assert.match(read(join(B, "doc/roadmap/release.md")), /- 状态：done[\s\S]*- \[x\] 测试包可启动/);
  assert.match(vibedoc(B, "roadmap", "show", "release").out, /首发[\s\S]*完成核心流程/);
});

test("AI index: generation, freshness ledger and the completion gate", () => {
  const G = join(tmp, "gamma");
  mkdirSync(G, { recursive: true });
  spawnSync("git", ["init", "-q"], { cwd: G });
  assert.equal(vibedoc(G, "init", "--name", "Gamma").code, 0);
  const cfg = JSON.parse(read(join(G, "vibedoc.config.json")));
  Object.assign(cfg, {
    modules: {}, modulesFile: "doc/modules/modules.yaml",
    codemap: { outDir: "doc/modules", crates: [{ dir: "backend/api", lib: "api" }], migrationsDir: "backend/migrations", frontendRoots: ["frontend/src"] },
    index: {},
  });
  write(join(G, "vibedoc.config.json"), JSON.stringify(cfg, null, 2));
  write(join(G, "doc/modules/modules.yaml"), "modules:\n  items:\n    title: 条目\n    backend: [backend/api/src/**]\n    frontend: [frontend/src/**]\n    schemas: [shop]\n");
  write(join(G, "backend/migrations/shop/0001_items.sql"), "CREATE TABLE shop.items (id BIGINT PRIMARY KEY, title TEXT NOT NULL);\n");
  write(join(G, "backend/api/src/lib.rs"), 'use axum::{routing::get, Router};\npub mod items;\n/// 组装路由。\npub fn build_app() -> Router {\n    Router::new().route("/items", get(items::list_items))\n}\n');
  const items = (body: string) => `/// 列出全部条目。\npub async fn list_items() -> Vec<i64> {\n    let _ = sqlx::query("SELECT id, title FROM shop.items");\n    ${body}\n}\n\npub fn helper() -> i64 { 1 }\n`;
  write(join(G, "backend/api/src/items.rs"), items("vec![]"));
  write(join(G, "frontend/src/api.ts"), "export async function listItems() {\n  return (await fetch(`/items`)).json();\n}\n");

  // Generation: one line per file, an overview, and the ledger.
  assert.match(vibedoc(G, "index", "generate").out, /3 个文件/);
  const indexFile = join(G, "doc/index/items.txt");
  assert.match(read(indexFile), /^backend\/api\/src\/items\.rs \[api\] role: \? \| api: GET \/items \| reads: shop\.items \| defines: list_items, helper$/m);
  assert.match(read(indexFile), /^frontend\/src\/api\.ts \[frontend\] role: \? \| api: GET \/items \| defines: listItems$/m);
  assert.match(read(join(G, "doc/index/INDEX.txt")), /module items \[条目\] files: 3 \| blank: 3/);
  assert.match(read(join(G, "doc/index/ledger.json")), /"api::items::list_items": "[0-9a-f]{10}:[0-9a-f]{10}"/);

  // The gate lists everything still missing before a feature may be done.
  write(join(G, "doc/features/items.md"), "# 条目（items）\n\n条目的增删查。\n\n## 列表\n\n### 条目列表\n列出全部条目。\n");
  vibedoc(G, "features", "refresh");
  let r = vibedoc(G, "features", "set", "done", "items-f1", "--impl", "items::list_items,items::helper");
  assert.equal(r.code, 1);
  assert.match(r.out, /函数缺注释：items::helper/);
  assert.match(r.out, /索引行缺 role：backend\/api\/src\/items\.rs/);
  assert.match(r.out, /没有行为文档小节引用 items-f1/);
  assert.match(vibedoc(G, "features", "list", "--all").out, /items-f1\s+新提出/);

  // Do the documentation work, then the gate passes and the overview is refreshed.
  write(indexFile, read(indexFile).replace("items.rs [api] role: ?", "items.rs [api] role: 条目列表接口").replace(" | defines: list_items, helper", " | defines: list_items, helper | note: 只读"));
  write(join(G, "doc/behavior/items.md"), "# 条目行为\n\n## 列表\n<!-- refs: items-f1 items::list_items table:shop.items -->\n返回全部条目。\n");
  assert.match(vibedoc(G, "index", "ack", "items::helper").out, /已确认：函数 items::helper/);
  assert.equal(vibedoc(G, "index", "check", "items-f1", "--impl", "items::list_items,items::helper").code, 0);
  r = vibedoc(G, "features", "set", "done", "items-f1", "--impl", "items::list_items,items::helper");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /已持久化/);
  assert.match(read(join(G, "doc/features/items.md")), /impl=items%3A%3Alist_items%2Citems%3A%3Ahelper/);
  assert.match(read(indexFile), /role: 条目列表接口 \| api: GET \/items[^\n]*\| note: 只读$/m);
  assert.match(vibedoc(G, "index", "stale").out, /没有过期内容/);

  // A code change without its comment, index line or behavior section marks all three stale.
  write(join(G, "backend/api/src/items.rs"), items("vec![1]"));
  let out = vibedoc(G, "index", "stale").out;
  assert.match(out, /函数注释\s+items::list_items/);
  assert.match(out, /索引行\s+backend\/api\/src\/items\.rs/);
  assert.match(out, /文档小节\s+doc\/behavior\/items\.md#列表[^\n]*items::list_items/);
  assert.equal(vibedoc(G, "index", "check", "items-f1").code, 1);
  assert.match(read(indexFile), /role: 条目列表接口/);
  vibedoc(G, "index", "generate");
  assert.match(read(indexFile), /\| state: stale$/m);

  // Updating the text clears it; `ack` confirms text that is still accurate.
  write(join(G, "backend/api/src/items.rs"), items("vec![1]").replace("/// 列出全部条目。", "/// 列出全部条目，至少一条。"));
  write(join(G, "doc/behavior/items.md"), read(join(G, "doc/behavior/items.md")).replace("返回全部条目。", "返回全部条目，至少一条。"));
  assert.match(vibedoc(G, "index", "ack", "backend/api/src/items.rs").out, /已确认：索引/);
  vibedoc(G, "index", "generate");
  assert.match(vibedoc(G, "index", "stale").out, /没有过期内容/);
  assert.doesNotMatch(read(indexFile), /\| state: stale$/m);

  // Broken references are reported; --skip lets an item through and records why.
  write(join(G, "doc/behavior/items.md"), read(join(G, "doc/behavior/items.md")).replace("table:shop.items", "table:shop.items items::gone"));
  assert.match(vibedoc(G, "index", "stale").out, /失效引用\s+doc\/behavior\/items\.md#列表[^\n]*items::gone/);
  write(join(G, "doc/features/items.md"), read(join(G, "doc/features/items.md")) + "\n### 条目导出\n导出 CSV。\n");
  vibedoc(G, "features", "refresh");
  assert.equal(vibedoc(G, "features", "set", "done", "items-f2").code, 1);
  r = vibedoc(G, "features", "set", "done", "items-f2", "--skip", "只改了文案");
  assert.equal(r.code, 0, r.out);
  assert.match(read(join(G, "doc/index/ledger.json")), /"item":"items-f2","reason":"只改了文案"/);
  assert.match(vibedoc(G, "index", "show", "backend/api/src/items.rs").out, /list_items[\s\S]*文档：doc\/behavior\/items\.md#列表/);

  // Coverage: constants-only files, guarded renames, directory references, the body under the title, history skipped.
  write(join(G, "backend/api/src/limits.rs"), "pub const MAX_ITEMS: usize = 10;\nconst SECRET_LEN: usize = 32;\n");
  write(join(G, "backend/api/src/reexport.rs"), "pub use crate::items::helper;\n");
  write(join(G, "backend/migrations/shop/0002_rename.sql"), "DO $$\nBEGIN\n  IF to_regclass('shop.listings') IS NULL THEN\n    ALTER TABLE shop.items RENAME TO listings;\n  END IF;\nEND $$;\n");
  write(join(G, "doc/behavior/limits.md"), "# 限制\n<!-- refs: backend/api/src/ table:shop.listings -->\n条目最多十个。\n\n## 旧表\n<!-- refs: table:shop.items -->\n已改名。\n");
  write(join(G, "doc/behavior/old/x.md"), "# 旧\n\n## 记录\n<!-- refs: items::gone -->\n历史。\n");
  cfg.docs = { deploylogs: "doc/behavior/old" };
  write(join(G, "vibedoc.config.json"), JSON.stringify(cfg, null, 2));
  vibedoc(G, "index", "generate");
  assert.match(read(indexFile), /^backend\/api\/src\/limits\.rs \[types\] role: \? \| defines: MAX_ITEMS$/m);
  assert.doesNotMatch(read(indexFile), /reexport\.rs/);
  out = vibedoc(G, "index", "stale").out;
  assert.doesNotMatch(out, /limits\.md#限制/);
  assert.match(out, /失效引用\s+doc\/behavior\/limits\.md#旧表[^\n]*table:shop\.items/);
  assert.doesNotMatch(out, /old\/x\.md/);
  assert.match(read(join(G, "doc/index/ledger.json")), /"doc\/behavior\/limits\.md#限制"/);
  write(join(G, "backend/api/src/limits.rs"), "pub const MAX_ITEMS: usize = 20;\n");
  assert.match(vibedoc(G, "index", "stale").out, /文档小节\s+doc\/behavior\/limits\.md#限制[^\n]*backend\/api\/src\//);
  assert.match(vibedoc(G, "index", "show", "backend/api/src/limits.rs").out, /文档：doc\/behavior\/limits\.md#限制/);
  write(join(G, "doc/behavior/limits.md"), "# 限制\n<!-- refs: backend/api/src/ table:shop.listings -->\n条目最多二十个。\n");
  vibedoc(G, "index", "generate");

  // The rule blocks tell the AI about the index and the completion chain only when it is configured.
  vibedoc(G, "agents", "sync");
  const guidance = read(join(G, "AGENTS.md"));
  assert.match(guidance, /doc\/index\/INDEX.txt[\s\S]*vibedoc index show <路径>[\s\S]*vibedoc index check <id>/);
  assert.match(read(join(G, "doc/index/INDEX.txt")), /vibedoc index show <路径>/);
  assert.doesNotMatch(guidance, /\{\{/);
  assert.match(read(join(G, "doc/AGENTS.md")), /`doc\/index\/` 是 AI 索引/);
  assert.match(read(join(G, "doc/AGENTS.md")), /`doc\/behavior\/old\/` 部署与验收记录/);
  assert.doesNotMatch(read(join(A, "AGENTS.md")), /vibedoc index show|vibedoc index check/);
});

test("server: document and code browser", async () => {
  let projects: any[] = [];
  for (let i = 0; i < 50 && !projects.some((p) => p.id === "gamma"); i++) {
    projects = (await api("GET", "/api/projects")).json.projects;
    if (!projects.some((p) => p.id === "gamma")) await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(projects.find((p) => p.id === "gamma")?.index, true);
  assert.equal(projects.find((p) => p.id === "alpha")?.index, false);
  const ix = (await api("GET", "/api/p/gamma/index")).json;
  assert.equal(ix.counts.files, 4);
  const items = ix.entries.find((e: any) => e.path === "backend/api/src/items.rs");
  assert.equal(items.role, "条目列表接口");
  assert.ok(!("file" in items));
  assert.deepEqual(ix.items.find((i: any) => i.id === "items-f1").impl.map((r: any) => [r.ref, r.file, r.fn]), [
    ["items::list_items", "backend/api/src/items.rs", "api::items::list_items"],
    ["items::helper", "backend/api/src/items.rs", "api::items::helper"],
  ]);
  assert.equal(ix.sections[0].key, "doc/behavior/items.md#列表");
  const file = (await api("GET", `/api/p/gamma/index/file?path=${encodeURIComponent("backend/api/src/items.rs")}`)).json;
  assert.match(file.text, /pub async fn list_items/);
  assert.deepEqual(file.fns.map((f: any) => [f.key, f.state]), [["items::list_items", "fresh"], ["items::helper", "bare"]]);
  assert.equal(file.sections[0].key, "doc/behavior/items.md#列表");
  // Only indexed source files are served.
  assert.equal((await api("GET", `/api/p/gamma/index/file?path=${encodeURIComponent("vibedoc.config.json")}`)).status, 404);
  assert.equal((await api("GET", `/api/p/gamma/index/file?path=${encodeURIComponent("../../etc/passwd")}`)).status, 404);
  assert.equal((await api("GET", "/api/p/alpha/index")).json.disabled, true);
});

test("ids come from a ledger shared by every worktree, so parallel agents never collide", async () => {
  const repo = join(tmp, "ids");
  mkdirSync(repo, { recursive: true });
  const git = (cwd: string, ...args: string[]) => {
    const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  git(repo, "init", "-q", "-b", "dev");
  assert.equal(vibedoc(repo, "init", "--name", "Ids").code, 0);
  const featureFile = (dir: string) => join(dir, "doc/features/app.md");
  assert.equal(vibedoc(repo, "features", "add", "app", "--title", "起点").out.trim(), "app-f1");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "init");
  const W1 = join(tmp, "ids-w1");
  const W2 = join(tmp, "ids-w2");
  git(repo, "worktree", "add", "-q", "-b", "w1", W1);
  git(repo, "worktree", "add", "-q", "-b", "w2", W2);

  // Eight agents ask at once from two worktrees: eight different ids.
  const run = (cwd: string, title: string) => new Promise<string>((resolve) => {
    const child = spawn(process.execPath, [join(HOME, "vibedoc.ts"), "features", "add", "app", "--title", title], { cwd, env });
    let out = "";
    child.stdout.on("data", (c) => (out += c));
    child.on("close", () => resolve(out.trim()));
  });
  const ids = await Promise.all(Array.from({ length: 8 }, (_, i) => run(i % 2 ? W2 : W1, `并发 ${i}`)));
  assert.equal(new Set(ids).size, 8, ids.join(" "));
  for (const id of ids) assert.match(id, /^app-f([2-9])$/);

  // A heading written by hand in a third place is numbered above everything handed out, including the
  // other worktrees' uncommitted items.
  write(featureFile(repo), `${read(featureFile(repo))}\n### 手写的条目\n正文\n`);
  assert.equal(vibedoc(repo, "features", "refresh").code, 0);
  assert.match(read(featureFile(repo)), /feature:app-f10 /);
  assert.equal(vibedoc(repo, "features", "id", "app").out.trim(), "app-f11");

  // Numbers already on another branch count even when the ledger never saw them (older VibeDoc, another clone):
  // w2 commits an item numbered by hand and its worktree goes away, the ledger is lost, and only the branch knows.
  write(featureFile(W2), `${read(featureFile(W2))}\n### 旧版本编号\n<!-- feature:app-f40 status=new -->\n正文\n`);
  git(W2, "add", "-A");
  git(W2, "commit", "-q", "-m", "w2");
  git(repo, "worktree", "remove", W2);
  const ledger = join(repo, ".git/vibedoc/ids.json");
  assert.ok(existsSync(ledger));
  rmSync(ledger);
  const W3 = join(tmp, "ids-w3");
  git(repo, "worktree", "add", "-q", "-b", "w3", W3, "dev");
  assert.equal(vibedoc(W3, "features", "id", "app").out.trim(), "app-f41");

  // Duplicates left by merging branches numbered the old way are reported, not silently renumbered.
  write(featureFile(W3), `${read(featureFile(W3))}\n### 重号\n<!-- feature:app-f1 status=new -->\n正文\n`);
  const listed = vibedoc(W3, "features", "list");
  assert.match(listed.out, /编号重复：app-f1/);
});

test("issues: bugs and improvements per module, with board routes and the moved-to-feature status", async () => {
  assert.ok(existsSync(join(A, "doc/issues/README.md")), "init scaffolds the issues README");
  const bug = vibedoc(A, "issues", "add", "items", "--type", "bug", "--title", "列表为空时报错", "--body", "复现：没有条目时打开列表页。");
  assert.equal(bug.code, 0, bug.out);
  assert.equal(bug.out.trim(), "items-i1");
  assert.equal(vibedoc(A, "issues", "add", "items", "--type", "improvement", "--title", "列表支持按标题搜索").out.trim(), "items-i2");
  assert.equal(vibedoc(A, "issues", "add", "items", "--type", "other", "--title", "x").code, 1);
  const text = read(join(A, "doc/issues/items.md"));
  const at = (re: RegExp) => text.search(re);
  assert.ok(at(/^## 缺陷$/m) < at(/^### 列表为空时报错$/m) && at(/^### 列表为空时报错$/m) < at(/^## 改进$/m), text);
  assert.match(vibedoc(A, "issues", "list", "--type", "bug").out, /items-i1[\s\S]*缺陷/);
  assert.doesNotMatch(vibedoc(A, "issues", "list", "--type", "bug").out, /items-i2/);
  assert.equal(vibedoc(A, "issues", "set", "moved", "items-i2").code, 1, "moved needs the feature id");
  assert.match(vibedoc(A, "issues", "set", "moved", "items-i2", "--to", "items-f1").out, /已转功能.*转为 items-f1/);

  const list = await api("GET", "/api/p/alpha/issues");
  assert.equal(list.status, 200);
  assert.deepEqual(list.json.items.map((i: any) => [i.id, i.section, i.effective]), [["items-i1", "缺陷", "new"], ["items-i2", "改进", "moved"]]);
  assert.equal(list.json.items[1].note, "转为 items-f1");
  const added = await api("POST", "/api/p/alpha/issues", { module: "items", type: "improvement", title: "列表分页" });
  assert.equal(added.status, 201);
  assert.equal(added.json.id, "items-i3");
  assert.equal((await api("POST", "/api/p/alpha/issues", { module: "items", type: "x", title: "y" })).status, 400);
  assert.equal((await api("POST", "/api/p/alpha/issues", { module: "nope", type: "bug", title: "y" })).status, 400);
  assert.equal((await api("POST", "/api/p/alpha/issues", { module: "items", type: "bug", title: "y" }, false)).status, 403);
  assert.equal((await api("POST", "/api/p/alpha/issues/items-i3/status", { status: "parked" })).json.effective, "parked");
  assert.equal((await api("POST", "/api/p/alpha/issues/items-i1/status", { status: "done" })).status, 409, "only the AI marks an issue solved");
  const edited = await api("PUT", "/api/p/alpha/issues/items-i1", { title: "列表为空时报错 500", body: "复现：没有条目时打开列表页，接口返回 500。" });
  assert.equal(edited.json.title, "列表为空时报错 500");
  assert.match(vibedoc(A, "issues", "summary", "items").out, /缺陷：新提出 1　改进：搁置 1 已转功能 1/);
});

test("工作区按路径与任务定位，按依赖关系提示检查，限制索引上下文", () => {
  const dir = join(tmp, "workspace-test");
  const library = join(dir, "library");
  const host = join(dir, "host");
  const mobile = join(host, "app");
  const cfg = join(dir, "settings/vibedoc");
  for (const path of [library, host, mobile]) {
    write(join(path, "vibedoc.config.json"), JSON.stringify({ name: path.split("/").at(-1), modules: { mail: "邮件", tools: "工具" }, index: {} }));
  }
  write(join(cfg, "projects.json"), JSON.stringify({ projects: [host, mobile] }));
  const setup = {
    library: { root: library, aliases: ["词条引擎"], dependsOn: ["app"], checks: ["npm test"] },
    host: { dependsOn: ["library"], checks: ["检查宿主"] },
    app: { dependsOn: ["host"] },
  };
  write(join(cfg, "workspace.json"), JSON.stringify({ projects: setup }));
  write(join(library, "vibedoc.config.json"), JSON.stringify({ name: "Core", modulesFile: "modules.yaml", index: {} }));
  write(join(library, "modules.yaml"), "modules:\n  dict:\n    title: 词典\n    frontend: [lib/**]\n  internal:\n    title: 内部\nshared_files:\n  lib/internal.ts: internal\n");
  write(join(library, "doc/index/dict.txt"), "lib/entry.ts [frontend] role: 入口\n");
  write(join(library, "doc/index/internal.txt"), "lib/internal.ts [frontend] role: 非目标索引\n");
  write(join(library, "lib/entry.ts"), "");
  const invoke = (...args: string[]) => spawnSync(process.execPath, [join(HOME, "vibedoc.ts"), "workspace", ...args, "--json"],
    { cwd: dir, env: { ...env, XDG_CONFIG_HOME: join(dir, "settings") }, encoding: "utf8" });
  const result = (...args: string[]) => {
    const p = invoke(...args);
    assert.equal(p.status, 0, p.stderr);
    return JSON.parse(p.stdout);
  };
  assert.equal(result("list").length, 3);
  const match = result("plan", "lib/entry.ts");
  assert.equal(match.matches[0].module, "dict");
  assert.deepEqual(match.context.files, ["doc/index/dict.txt"]);
  assert.equal(match.context.excerpts.length, 1);
  assert.deepEqual(match.affected[2].via, ["library", "host", "app"]);
  assert.deepEqual(match.affected[1].checks, ["检查宿主"]);
  assert.equal(result("plan", "lib/internal.ts").matches[0].module, "internal");
  assert.equal(result("plan", "维护词条引擎").matches[0].project, "library");
  assert.equal(result("plan", "邮件").state, "ambiguous");
  assert.equal(result("plan", "邮件").context, undefined);
  assert.equal(result("plan", "邮件", "--project", "host").matches[0].module, "mail");
  assert.equal(result("plan", join(mobile, "file.ts")).matches[0].project, "app");
  assert.equal(result("plan", "没有匹配").state, "unknown");
  assert.equal(invoke("plan", "邮件", "--project", "nonexistent").status, 1);
  write(join(cfg, "workspace.json"), JSON.stringify({ projects: { host: { dependsOn: ["absent"] } } }));
  assert.equal(invoke("list").status, 1);
});

test("工作树检查保留改动，创建从最新集成分支开始，远端缺失基线时停止", () => {
  const home = join(tmp, "workspace-home");
  const repo = join(home, "project");
  const upstream = join(home, "upstream");
  const settings = join(home, "config");
  mkdirSync(upstream, { recursive: true });
  const options = { ...env, XDG_CONFIG_HOME: settings, HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: "1" };
  const git = (cwd: string, ...args: string[]) => {
    const p = spawnSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", ...args], { env: options, cwd, encoding: "utf8" });
    assert.equal(p.status, 0, p.stderr);
    return p.stdout.trim();
  };
  const ws = (...args: string[]) => spawnSync(process.execPath, [join(HOME, "vibedoc.ts"), "workspace", ...args, "--json"],
    { env: options, cwd: home, encoding: "utf8" });
  git(upstream, "init", "-q", "-b", "dev");
  write(join(upstream, "vibedoc.config.json"), JSON.stringify({ name: "Project", git: { branchPrefix: "task/" } }));
  git(upstream, "add", ".");
  git(upstream, "commit", "-qm", "初始");
  git(home, "clone", "-q", upstream, repo);
  write(join(settings, "vibedoc/projects.json"), JSON.stringify({ projects: [repo] }));
  write(join(repo, "pending.txt"), "保留");
  write(join(upstream, "new.txt"), "新版本");
  git(upstream, "add", ".");
  git(upstream, "commit", "-qm", "新版本");
  assert.equal(ws("start", "project", "../escape").status, 1);
  const start = ws("start", "project", "demo");
  assert.equal(start.status, 0, start.stderr);
  const created = JSON.parse(start.stdout);
  assert.equal(created.branch, "task/demo");
  assert.equal(created.commit, git(upstream, "rev-parse", "HEAD"));
  assert.equal(read(join(created.path, "new.txt")), "新版本");
  assert.equal(git(repo, "branch", "--show-current"), "dev");
  assert.equal(read(join(repo, "pending.txt")), "保留");
  assert.equal(ws("start", "project", "demo").status, 1);
  write(join(created.path, "change.txt"), "独有改动");
  git(created.path, "add", "change.txt");
  git(created.path, "commit", "-qm", "独有");
  git(repo, "mv", "vibedoc.config.json", "settings.json");
  write(join(repo, "settings.json"), "已修改");
  const result = JSON.parse(ws("status", "project").stdout);
  assert.equal(result.trees.length, 2);
  assert.equal(result.trees[0].behind, 1);
  assert.equal(result.trees[0].dirty, true);
  assert.deepEqual(result.trees[0].changes, { staged: 1, unstaged: 1, untracked: 1 });
  assert.equal(result.trees[1].ahead, 1);
  assert.equal(result.trees[1].dirty, false);
  assert.equal(JSON.parse(ws("plan", "project").stdout).context.revision.behind, 1);
  git(upstream, "branch", "-m", "other");
  assert.equal(ws("start", "project", "missing").status, 1);
  assert.equal(git(repo, "branch", "--list", "task/missing"), "");
});

test("the board reads and writes the integration branch through its own checkout, not the registered folder", async () => {
  const sh = (cwd: string, ...args: string[]) => {
    const r = spawnSync("git", args, { cwd, env, encoding: "utf8" });
    assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const remote = join(tmp, "branchy-origin.git");
  const C = join(tmp, "branchy");
  const D = join(tmp, "branchy-agent");
  mkdirSync(remote);
  sh(remote, "init", "-q", "--bare", "-b", "dev");
  sh(tmp, "clone", "-q", remote, C);
  sh(C, "switch", "-q", "-c", "dev");
  assert.equal(vibedoc(C, "init", "--name", "Branchy").code, 0);
  const shared = JSON.parse(read(join(C, "vibedoc.config.json")));
  shared.git.boardPush = true;
  write(join(C, "vibedoc.config.json"), JSON.stringify(shared, null, 2));
  sh(C, "add", "-A");
  sh(C, "commit", "-q", "-m", "init");
  sh(C, "push", "-q", "origin", "dev");
  const startHead = sh(C, "rev-parse", "HEAD");
  // An agent works in another clone and pushes; the registered folder never pulls.
  sh(tmp, "clone", "-q", "-b", "dev", remote, D);
  assert.equal(vibedoc(D, "features", "add", "app", "--title", "远端功能").code, 0);
  sh(D, "add", "-A");
  sh(D, "commit", "-q", "-m", "feature from an agent");
  sh(D, "push", "-q", "origin", "dev");

  const wait = async (check: () => Promise<boolean>, what: string) => {
    for (let i = 0; i < 100; i++) {
      if (await check()) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.fail(`timed out waiting for ${what}`);
  };
  const loaded = async () => (await api("GET", "/api/projects")).json.projects.some((p: any) => p.id === "branchy");
  // While the folder was registered it was as new as origin, so the board used it directly; register it again now
  // that it is behind, as a restart would.
  await wait(loaded, "the project to load");
  assert.equal((await api("GET", "/api/p/branchy/board")).json.status, "local");
  vibedoc(tmp, "remove", "branchy");
  await wait(async () => !(await loaded()), "the project to unload");
  assert.equal(vibedoc(C, "add").code, 0);
  await wait(loaded, "the project to load again");
  // The folder is used first, then the first fetch finds it behind and the project reopens on the board checkout.
  await wait(async () => (await api("GET", "/api/p/branchy/board")).json.remote === true, "the switch to the board checkout");
  const board = await api("GET", "/api/p/branchy/board");
  assert.equal(board.json.branch, "dev");
  assert.equal(board.json.remote, true);
  assert.deepEqual(board.json.branches, ["dev"]);
  await api("POST", "/api/p/branchy/board/refresh", {});
  const titles = async () => (await api("GET", "/api/p/branchy/features")).json.items.map((f: any) => f.title);
  assert.ok((await titles()).includes("远端功能"), "the board shows origin/dev, not the stale folder");

  // A board edit is committed on dev and pushed.
  assert.equal((await api("POST", "/api/p/branchy/features", { module: "app", section: "待规划", title: "看板功能", body: "" })).status, 201);
  await wait(async () => (await api("GET", "/api/p/branchy/board")).json.status === "synced" && sh(remote, "log", "-1", "--format=%s", "dev").startsWith("docs: update"), "the board push");
  sh(D, "pull", "-q", "origin", "dev");
  assert.match(read(join(D, "doc/features/app.md")), /### 看板功能/);
  assert.equal(sh(C, "rev-parse", "HEAD"), startHead, "the registered folder is left alone");
  assert.equal(sh(C, "status", "--porcelain"), "");

  // Another branch can be shown; the choice is per machine and switching back works.
  sh(D, "switch", "-q", "-c", "topic");
  sh(D, "push", "-q", "origin", "topic");
  sh(C, "fetch", "-q");
  assert.equal((await api("POST", "/api/p/branchy/board/branch", { branch: "nope" })).status, 400);
  const switched = await api("POST", "/api/p/branchy/board/branch", { branch: "topic" });
  assert.equal(switched.status, 200, JSON.stringify(switched.json));
  assert.equal(switched.json.board.branch, "topic");
  assert.equal((await api("GET", "/api/p/branchy/board")).json.branch, "topic");
  assert.equal((await api("POST", "/api/p/branchy/board/branch", { branch: "dev" })).json.board.branch, "dev");
});

test("项目知识按概念查询，区分引用和候选，沿依赖找使用方", async () => {
  const dir = join(tmp, "knowledge-test");
  const root = join(dir, "engine");
  const site = join(dir, "site");
  for (const repo of [root, site]) write(join(repo, "vibedoc.config.json"), "{}");
  write(join(dir, "settings/vibedoc/workspace.json"), JSON.stringify({ projects: {
    engine: { root, dependsOn: ["site"] }, site: { root: site, dependsOn: ["engine"], checks: ["检查站点"] },
  } }));
  write(join(root, "doc/knowledge.json"), JSON.stringify([
    { name: "contain", aliases: ["包含"], relations: { belong: "反向关系", hasPart: "属性" }, refs: ["src/verb.rs", "missing.rs"] },
    { name: "belong", aliases: ["属于"], relations: { owner: "主体" } },
  ]));
  write(join(root, "src/verb.rs"), "fn check() {}");
  write(join(root, "tests/verb.rs"), "assert!(belong());");
  write(join(root, "locales/zh.json"), '{"hasPart":"有"}');
  write(join(root, "doc/features/core.md"), "# 语法\n## 物主\nowner");
  write(join(root, "doc/expired/old.md"), "contain");
  write(join(site, "src/site.ts"), "engine.contain()");
  const cli = (...args: string[]) => {
    const r = spawnSync(process.execPath, [join(HOME, "vibedoc.ts"), "knowledge", ...args, "--json"], {
      cwd: root, env: { ...env, XDG_CONFIG_HOME: join(dir, "settings") }, encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const path = cli("decide", "语义", "--why", "歧义", "--concepts", "包含", "--choice", "显式", "--alternatives", "隐式", "--consequences", "更多标注").path;
  assert.match(readFileSync(join(root, path), "utf8"), /更多标注/);
  const [one] = cli("search", "属于");
  assert.ok(one.terms.includes("contain"));
  assert.ok(!one.terms.includes("haspart"));
  const [first, second, third] = cli("impact", "包含", "--workspace");
  assert.equal(third, undefined);
  assert.deepEqual(second.via, ["engine", "site"]);
  assert.equal(second.hits[0].file, "src/site.ts");
  assert.equal(first.links.length, 3);
  assert.match(first.hits[0].reason, /明确引用/);
  assert.deepEqual(first.hits.map((x: any) => x.kind).sort(), ["实现", "测试", "语言包", "功能", "决策"].sort());
  assert.equal(first.hits.find((x: any) => x.kind === "功能").line, 3);
  assert.match(first.warnings[0], /missing.rs/);
  const { searchKnowledge } = await import("../knowledge.ts");
  assert.equal(searchKnowledge(root, "未命中", false, false, undefined, (_, c) => c.file === "src/verb.rs" ? 1 : 0)[0].hits[0].reason, "扩展召回");
});

test("看板项目知识无需代码地图，写入和查询校验令牌", async () => {
  const path = "/api/p/beta/knowledge";
  const data = { title: "选择本地检索", concepts: "知识查询", choice: "本地", why: "离线", alternatives: "远程", consequences: "本机扫描" };
  assert.equal((await api("POST", path, { query: "知识查询" }, false)).status, 403);
  assert.equal((await api("POST", path + "/decision", data, false)).status, 403);
  assert.equal((await api("POST", path + "/decision", {})).status, 400);
  const saved = await api("POST", path + "/decision", data);
  assert.equal(saved.status, 201, JSON.stringify(saved.json));
  const result = await api("POST", path, { query: "知识查询" });
  assert.equal(result.status, 200, JSON.stringify(result.json));
  assert.equal(result.json[0].project, "beta");
  assert.ok(result.json[0].hits.some((x: any) => x.file === saved.json.path));
});

test("知识查询遵守 Git 忽略规则，拒绝向符号链接写决策", async () => {
  const { symlinkSync } = await import("node:fs");
  const { decision, searchKnowledge } = await import("../knowledge.ts");
  const root = join(tmp, "knowledge-git");
  write(join(root, "vibedoc.config.json"), "{}");
  write(join(root, ".gitignore"), "hidden.rs\n");
  write(join(root, "hidden.rs"), "marker");
  write(join(root, "visible.rs"), "marker");
  assert.equal(spawnSync("git", ["init", "-q"], { cwd: root }).status, 0);
  symlinkSync(join(root, "hidden.rs"), join(root, "alias.rs"));
  assert.deepEqual(searchKnowledge(root, "marker")[0].hits.map(h => h.file), ["visible.rs"]);
  symlinkSync(tmp, join(root, "doc"), "dir");
  assert.throws(() => decision(root, { title: "标题", concepts: "语义", why: "背景", choice: "选择", alternatives: "其他", consequences: "后果" }), /符号链接/);
});

test("TypeScript 独立项目：路径别名、重导出、重载、方法、递归与动态调用", () => {
  const root = join(tmp, "typescript");
  write(join(root, "vibedoc.config.json"), JSON.stringify({ name: "TS", modules: { core: "核心" }, codemap: { typescriptRoots: ["src"], tsconfig: "tsconfig.app.json" }, index: {} }));
  write(join(root, "tsconfig.app.json"), JSON.stringify({ compilerOptions: { paths: { "@/*": ["./src/*"] } } }));
  const library = (n: number) => [
    "/** 返回一个常量。 */",
    "export const leaf = () => " + n + ";",
    "export function run(x: number): number;",
    "export function run(x: string): number;",
    "export function run(x: unknown) { return leaf(); }",
    "export class Client { constructor() {} load() { return run(1); } }",
    "export const object = { load() { return 0; } };",
  ].join("\n");
  write(join(root, "src/lib.ts"), library(1));
  write(join(root, "src/barrel.ts"), 'export { Client as Service, leaf } from "./lib";');
  write(join(root, "src/main.ts"), [
    'import { Service as S, leaf } from "@/barrel";',
    "export function main() { return new S().load(); }",
    "export function other(leaf: () => number) { return leaf(); }",
    "export function recurse(n: number): number { return n ? recurse(n-1) : main(); }",
    "export function dynamic(x: any) { return x.load(); }",
    "main();",
  ].join("\n"));
  write(join(root, "src/view.tsx"), "function Child() { return null; } export const View = () => <Child />;");
  const run = (...args: string[]) => {
    const r = vibedoc(root, ...args);
    assert.equal(r.code, 0, r.out);
    return r.out;
  };
  run("codemap", "generate");
  const map = JSON.parse(read(join(root, "doc/modules/codemap.json")));
  const fn = (id: string) => map.functions.find((f: any) => f.id === "src/" + id);
  assert.deepEqual(fn("main.ts::main").callees.sort(), ["src/lib.ts::Client.constructor", "src/lib.ts::Client.load"]);
  assert.deepEqual(fn("main.ts::other").callees, []);
  assert.deepEqual(fn("main.ts::dynamic").callees, []);
  assert.equal(fn("main.ts::dynamic").sites[0].target, null);
  assert.deepEqual(fn("lib.ts::run").callers, ["src/lib.ts::Client.load"]);
  assert.deepEqual(fn("lib.ts::leaf").callers, ["src/lib.ts::run"]);
  assert.deepEqual(fn("view.tsx::View").callees, ["src/view.tsx::Child"]);
  assert.ok(fn("main.ts::main").callers.includes("src/main.ts::<module>"));
  assert.equal(fn("main.ts::main").sites[0].line, 2);
  assert.equal(fn("main.ts::main").sites[0].column, 33);
  assert.match(read(join(root, "doc/modules/core/backend.md")), /返回一个常量/);
  assert.match(run("codemap", "fn", "src/lib.ts::leaf", "--depth", "6"), /src\/main.ts::recurse → src\/main.ts::main/);
  assert.match(run("codemap", "fn", "src/main.ts::main", "--depth", "4"), /src\/lib.ts::run → src\/lib.ts::leaf/);
  run("index", "generate");
  assert.match(read(join(root, "doc/index/core.txt")), /src\/main.ts \[backend\].*uses: .*lib.ts/);
  write(join(root, "src/lib.ts"), library(2));
  assert.match(run("index", "stale"), /src\/lib.ts::leaf/);
});

test("混合项目在同一张图中保留前端函数和 Rust 函数", async () => {
  const map = (await api("GET", "/api/p/alpha/codemap")).json;
  const client = map.functions.find((f: any) => f.id === "frontend/src/api.ts::listItems");
  assert.equal(client.layer, "frontend");
  assert.deepEqual(map.frontendFiles.find((f: any) => f.file.endsWith("/unused.ts")).calls, []);
  assert.deepEqual(client.callers, ["frontend/src/ItemsPage.tsx::ItemsPage"]);
  assert.ok(map.functions.some((f: any) => f.language === "rust" && f.key.includes("list_items")));
});

test("two processes numbering the same new item agree on its id and keep text written meanwhile", async () => {
  const repo = join(tmp, "race");
  mkdirSync(repo, { recursive: true });
  spawnSync("git", ["init", "-q", "-b", "dev"], { cwd: repo });
  assert.equal(vibedoc(repo, "init", "--name", "Race").code, 0);
  assert.equal(vibedoc(repo, "features", "add", "app", "--title", "起点").out.trim(), "app-f1");
  const file = join(repo, "doc/features/app.md");
  const ledger = join(repo, ".git/vibedoc/ids.json");
  // Holding the ledger's lock keeps both runs waiting for a number, with the document already read.
  writeFileSync(`${ledger}.lock`, "");
  write(file, `${read(file)}\n### 手写功能\n正文。\n`);
  const run = () => new Promise<number | null>((resolve) => {
    spawn(process.execPath, [join(HOME, "vibedoc.ts"), "features", "refresh"], { cwd: repo, env, stdio: "ignore" }).on("exit", resolve);
  });
  const runs = [run(), run()];
  await new Promise((r) => setTimeout(r, 1500));
  write(file, `${read(file)}\n等待期间补的一段。\n`);
  rmSync(`${ledger}.lock`);
  assert.deepEqual(await Promise.all(runs), [0, 0]);
  assert.deepEqual(read(file).match(/feature:app-f\d+/g), ["feature:app-f1", "feature:app-f2"]);
  assert.match(read(file), /等待期间补的一段。/);
  assert.equal(JSON.parse(read(ledger)).files["doc/features/app.md"], 2);
});

test("files are replaced whole, keep their permissions and follow links", async () => {
  const { writeText } = await import("../files.ts");
  const { chmodSync, readdirSync, statSync, symlinkSync, lstatSync } = await import("node:fs");
  const dir = join(tmp, "atomic");
  const file = join(dir, "a.md");
  writeText(file, "一");
  if (process.platform !== "win32") {
    chmodSync(file, 0o600);
    symlinkSync(file, join(dir, "link.md"));
    writeText(join(dir, "link.md"), "二");
    assert.ok(lstatSync(join(dir, "link.md")).isSymbolicLink());
    assert.equal(statSync(file).mode & 0o777, 0o600);
  } else writeText(file, "二");
  assert.equal(read(file), "二");
  assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith(".tmp")), []);
});

test("the board refuses to initialize home, its parents and settings folders", async () => {
  const { unsuitable } = await import("../registry.ts");
  const { homedir } = await import("node:os");
  for (const dir of [homedir(), dirname(homedir()), join(tmp, "missing")]) assert.ok(unsuitable(dir), dir);
  const plain = join(tmp, "plain-folder");
  mkdirSync(plain, { recursive: true });
  assert.equal(unsuitable(plain), null);
});

test("new projects get neutral defaults; configs without the new keys keep the old behavior", async () => {
  const { loadConfig } = await import("../config.ts");
  const make = (name: string, ...branches: string[]) => {
    const dir = join(tmp, name);
    mkdirSync(dir, { recursive: true });
    spawnSync("git", ["init", "-q", "-b", branches[0]], { cwd: dir });
    spawnSync("git", ["commit", "-q", "--allow-empty", "-m", "init"], { cwd: dir, env });
    for (const b of branches.slice(1)) spawnSync("git", ["branch", b], { cwd: dir });
    assert.equal(vibedoc(dir, "init").code, 0);
    vibedoc(dir, "remove", dir);
    return dir;
  };
  const single = make("neutral-one", "master");
  const cfg = JSON.parse(read(join(single, "vibedoc.config.json")));
  assert.deepEqual(cfg.git, { promotion: ["master"], branchPrefix: "task/", autoMerge: false, boardPush: false, worktrees: "~/.vibedoc/worktrees" });
  const rules = read(join(single, "AGENTS.md"));
  assert.match(rules, /由用户决定是否合并和推送/);
  assert.doesNotMatch(rules, /codex\/|逐级进行|合并到 `master`，有远端则推送/);
  assert.deepEqual(JSON.parse(read(join(make("neutral-two", "main", "dev"), "vibedoc.config.json"))).git.promotion, ["dev", "main"]);
  const old = join(tmp, "old-config");
  write(join(old, "vibedoc.config.json"), '{"name":"Old","git":{"promotion":["main"]}}');
  assert.deepEqual(loadConfig(old).git, { promotion: ["main"], branchPrefix: "codex/", autoMerge: true, boardPush: true, worktrees: "~/.codex/worktrees" });
  assert.equal(vibedoc(old, "agents", "sync").code, 0);
  assert.match(read(join(old, "AGENTS.md")), /合并到 `main`，有远端则推送/);
});

test("AI index for any language: file-level staleness and the completion gate", () => {
  const P = join(tmp, "python");
  mkdirSync(P, { recursive: true });
  spawnSync("git", ["init", "-q", "-b", "main"], { cwd: P });
  write(join(P, "app.py"), "def focus(minutes=25):\n    return minutes\n");
  write(join(P, "src/store.go"), "package store\n");
  write(join(P, "node_modules/x/index.js"), "1\n");
  write(join(P, "ignored.py"), "1\n");
  write(join(P, ".gitignore"), "ignored.py\n");
  assert.equal(vibedoc(P, "init", "--name", "Py").code, 0);
  vibedoc(P, "remove", P);
  const id = vibedoc(P, "features", "add", "app", "--title", "专注").out.trim();
  write(join(P, "doc/behavior/timer.md"), `# 计时\n\n<!-- refs: ${id} app.py -->\n\n默认 25 分钟。\n`);
  assert.equal(vibedoc(P, "index", "generate").code, 0);
  const index = join(P, "doc/index/app.txt");
  assert.match(read(index), /^app\.py \[source\] role: \?$/m);
  assert.match(read(index), /^src\/store\.go \[source\]/m);
  assert.doesNotMatch(read(index), /node_modules|ignored/);
  write(index, read(index).replaceAll("role: ?", "role: 计时"));
  assert.equal(vibedoc(P, "index", "generate").code, 0);
  // Only the line endings differ: nothing is stale.
  write(join(P, "app.py"), read(join(P, "app.py")).replaceAll("\n", "\r\n"));
  assert.match(vibedoc(P, "index", "stale").out, /没有过期内容/);
  write(join(P, "app.py"), "def focus(minutes=50):\n    return minutes\n");
  const stale = vibedoc(P, "index", "stale").out;
  assert.match(stale, /索引行\s+app\.py/);
  assert.match(stale, /doc\/behavior\/timer\.md#计时.*app\.py/);
  const refused = vibedoc(P, "features", "set", "done", id, "--impl", "app.py");
  assert.equal(refused.code, 1);
  assert.match(refused.out, /行为文档待更新/);
  write(join(P, "doc/behavior/timer.md"), read(join(P, "doc/behavior/timer.md")).replace("25", "50"));
  assert.equal(vibedoc(P, "index", "ack", "app.py").code, 0);
  assert.equal(vibedoc(P, "features", "set", "done", id, "--impl", "app.py").code, 0);
});

test("English projects: commands, documents and rules without Chinese, and both kinds side by side on one server", async () => {
  const { readdirSync } = await import("node:fs");
  const E = join(tmp, "english");
  mkdirSync(join(E, "src"), { recursive: true });
  spawnSync("git", ["init", "-q", "-b", "main"], { cwd: E });
  write(join(E, "src/app.py"), "x = 1\n");
  const outputs: string[] = [];
  const run = (...args: string[]) => {
    const r = vibedoc(E, ...args);
    outputs.push(r.out);
    return r;
  };
  assert.equal(run("init", "--name", "Focus", "--language", "English", "--modules", "auth", "--features").code, 0);
  assert.equal(JSON.parse(read(join(E, "vibedoc.config.json"))).language, "English");
  const id = run("features", "add", "auth", "--title", "Timer").out.trim();
  run("features", "set", "confirm", id);
  assert.match(run("features", "list").out, /Needs your OK/);
  const bug = run("issues", "add", "auth", "--type", "bug", "--title", "Wrong sound", "--body", "Severity: high.").out.trim();
  run("issues", "add", "auth", "--type", "improvement", "--title", "Faster");
  assert.match(run("issues", "summary").out, /Bug: New 1\s+Improvement: New 1/);
  assert.match(read(join(E, "doc/issues/auth.md")), /## Bugs\n\n### Wrong sound[\s\S]*## Improvements\n\n### Faster/);
  run("question", "add", "Dark mode?");
  run("changelog", "new", "--role", "timer-developer", "--slug", "x");
  assert.equal(run("changelog", "new", "--role", "claude", "--slug", "x").code, 1);
  for (const args of [["index", "generate"], ["index", "stale", "--blank"], ["index", "check", id], ["todo", "add", "doing", "Ship"], ["todo", "list"], ["question", "list"], ["roadmap", "list"], ["agents", "check"], ["rules", "list"], ["tables", "list"], ["preset", "list"], ["module", "catalog"], ["knowledge", "search", "focus"], ["plugins", "new", "notes"], ["unknown"]]) run(...args);
  const chinese = /[\u4e00-\u9fff：（），、。「」]/;
  for (const line of outputs.join("\n").split("\n")) assert.doesNotMatch(line, chinese);
  for (const f of readdirSync(E, { recursive: true, encoding: "utf8" })) {
    if (f.startsWith(".git") || !/\.(md|txt|json|ts|js)$/.test(f)) continue;
    assert.doesNotMatch(read(join(E, f)), chinese, f);
  }

  // One server, two languages: each project answers and writes in its own.
  for (let i = 0; i < 100 && !(await api("GET", "/api/projects")).json.projects.some((p: any) => p.id === "english"); i++) await new Promise((r) => setTimeout(r, 100));
  const issues = (await api("GET", "/api/p/english/issues")).json.items;
  assert.equal(issues.find((i: any) => i.id === bug).type, "bug");
  const table = await api("POST", "/api/p/english/tables", { spec: { op: "create", schema: "shop", name: "orders", comment: "Orders", notes: "", columns: [{ name: "id", type: "uuid", pk: true }, { name: "user_id", type: "uuid", notNull: true, ref: "public.users(id)", onDelete: "cascade" }] } });
  assert.equal(table.status, 201, JSON.stringify(table.json));
  assert.match(read(join(E, "doc/table-changes/shop.md")), /## New tables[\s\S]*\| Column \| Type \| Constraints \| Description \|[\s\S]*\| user_id \| uuid \| not null, → public\.users\(id\), on delete cascade \|/);
  const stored = (await api("GET", "/api/p/english/tables")).json.items[0].spec;
  assert.deepEqual([stored.op, stored.columns[0].pk, stored.columns[1].notNull, stored.columns[1].onDelete], ["create", true, true, "cascade"]);
  const milestone = await api("POST", "/api/p/english/docs/roadmap", { id: "beta", title: "Beta", status: "planned", owner: "", due: "", dependsOn: [], checks: [{ text: "Build", checked: false }], goal: "Playable" });
  assert.equal(milestone.status, 201, JSON.stringify(milestone.json));
  assert.match(read(join(E, "doc/roadmap/beta.md")), /- Status: planned\n- Owner: \n[\s\S]*## Checks[\s\S]*## Goal/);
  assert.match(run("roadmap", "show", "beta").out, /Status: planned/);
  assert.match((await api("POST", "/api/p/english/issues", { module: "auth", type: "x", title: "x" })).json.error, /must be bug or improvement/);
  assert.match((await api("POST", "/api/p/beta/issues", { module: "app", type: "x", title: "x" })).json.error, /类型只能是/);
  vibedoc(tmp, "remove", "english");
});

test("every text on the board and the command line has an English translation", async () => {
  const { default: ts } = await import("typescript");
  const { readdirSync } = await import("node:fs");
  const english = JSON.parse(read(join(HOME, "locales/en.json")));
  const files = ["", "codemap", "docs", "features", "index", "issues", "rules", "tables"]
    .flatMap((d) => readdirSync(join(HOME, d)).filter((f) => f.endsWith(".ts")).map((f) => join(HOME, d, f)));
  const missing: string[] = [];
  const used = new Set<string>();
  const check = (name: string, code: string, kind: import("typescript").ScriptKind) => {
    const visit = (n: import("typescript").Node) => {
      const inTag = ts.isTaggedTemplateExpression(n) && n.tag.getText() === "tr";
      const inCall = ts.isCallExpression(n) && n.expression.getText() === "tr";
      const text = inTag ? n.template : inCall ? n.arguments[0] : null;
      if (text) {
        const key = ts.isStringLiteralLike(text) ? text.text : ts.isTemplateExpression(text) ? text.head.text + text.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join("") : null;
        if (key !== null && english[key] === undefined) missing.push(`${name}: ${key}`);
        if (key !== null) used.add(key);
      }
      ts.forEachChild(n, visit);
    };
    visit(ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, kind));
  };
  for (const f of files) check(f, read(f), ts.ScriptKind.TS);
  check("web/index.html", /<script>([\s\S]*)<\/script>/.exec(read(join(HOME, "web/index.html")))![1], ts.ScriptKind.JS);
  assert.deepEqual(missing, []);
  assert.ok(used.size > 1000);
  for (const [key, value] of Object.entries(english)) assert.deepEqual([...(value as string).matchAll(/\{\d+\}/g)].map(String).sort(), [...key.matchAll(/\{\d+\}/g)].map(String).sort(), key);
  // Every template has its English version.
  const list = (dir: string) => readdirSync(join(HOME, dir), { recursive: true, encoding: "utf8" }).filter((f) => /\.\w+$/.test(f) && !f.startsWith("en")).sort();
  assert.deepEqual(list("templates/en"), list("templates"));
});
