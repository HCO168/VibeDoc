// Runs the whole suite in parallel parts: node test/run.mjs [parts]
// The first tests build on each other and stay together; every later test uses folders of its own. Each part is a
// process with its own temporary folder and server. Fails unless every test ran exactly once.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(new URL("vibedoc.test.ts", import.meta.url));
const names = [...readFileSync(file, "utf8").matchAll(/^test\("((?:[^"\\]|\\.)*)"/gm)].map((m) => JSON.parse(`"${m[1]}"`));
const LAST_SHARED = "server: document and code browser";
const cut = names.indexOf(LAST_SHARED) + 1;
if (!cut) throw new Error(`no test named "${LAST_SHARED}"`);
const count = Math.max(1, Number(process.argv[2] ?? 4) - 1);
const parts = [names.slice(0, cut), ...Array.from({ length: count }, (_, i) => names.slice(cut).filter((_, n) => n % count === i))].filter((p) => p.length);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

const results = await Promise.all(parts.map((part) => new Promise((done) => {
  const child = spawn(process.execPath, ["--test", "--test-reporter=spec", ...part.map((n) => `--test-name-pattern=/^${escape(n)}$/`), file], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  child.on("close", (code) => {
    process.stdout.write(out);
    done({ code, passed: Number(/^ℹ pass (\d+)/m.exec(out)?.[1] ?? 0) });
  });
})));
const passed = results.reduce((n, r) => n + r.passed, 0);
console.log(`\ntotal: ${passed}/${names.length} passed in ${parts.length} parts`);
process.exit(passed === names.length && results.every((r) => r.code === 0) ? 0 : 1);
