// Source files of any language for the AI index. The code map understands Rust and TypeScript down to functions;
// every other language is indexed file by file: one line per file, and references to the file go stale when it changes.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { globToRegExp } from "../codemap/model.ts";
import type { Config } from "../config.ts";

const SOURCE = /\.(py|pyx|go|java|kt|kts|scala|groovy|swift|m|mm|c|cc|cpp|cxx|h|hh|hpp|cs|fs|vb|rb|php|pl|lua|r|jl|dart|ex|exs|erl|hs|ml|clj|cljs|elm|zig|nim|v|sol|gd|rs|ts|tsx|mts|cts|js|jsx|mjs|cjs|vue|svelte|astro|sql|graphql|gql|proto|sh|bash|zsh|fish|ps1|bat|cmake|tf|css|scss|sass|less|html)$/i;
const SKIP_DIR = /(^|\/)(node_modules|bower_components|vendor|third_party|dist|build|out|target|coverage|__pycache__|venv|\.[^/]+)\//;
const SKIP_FILE = /(\.d\.ts|\.min\.(js|css))$/i;
const MAX_BYTES = 1024 * 1024;

export const isSource = (path: string) => SOURCE.test(path) && !SKIP_FILE.test(path) && !SKIP_DIR.test(path);

function listFiles(root: string): string[] {
  // Git knows what is ignored; quoted names are avoided with -z.
  const r = spawnSync("git", ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", maxBuffer: 64 << 20 });
  if (r.status === 0) return r.stdout.split("\0").filter(Boolean);
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP_DIR.test(`${rel}/`)) walk(rel); }
      else if (e.isFile()) out.push(rel);
    }
  };
  walk("");
  return out;
}

/** File-level sources: those matching `index.sources`, or every source file when the project has no code map. */
export function plainSources(root: string, cfg: Config): string[] {
  const globs = cfg.index?.sources ?? [];
  if (!cfg.index || (!globs.length && cfg.codemap)) return [];
  const wanted = globs.map(globToRegExp);
  const docs = `${cfg.docs.root}/`;
  return [...new Set(listFiles(root))].filter((p) => {
    if (p.startsWith(docs) || !(wanted.length ? wanted.some((re) => re.test(p)) : isSource(p))) return false;
    const abs = join(root, p);
    if (!existsSync(abs)) return false;
    const st = statSync(abs);
    return st.isFile() && st.size <= MAX_BYTES;
  }).sort();
}
