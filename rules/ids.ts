// Item numbers for rules (`app-3`), features (`app-f3`) and table changes (`billing-t3`), handed out by VibeDoc
// instead of being picked by whoever writes the item. Agents in parallel worktrees used to take "highest number in my
// copy + 1" and merged into duplicates. Each number now comes from a ledger shared by every worktree of the repository
// (<git common dir>/vibedoc/ids.json), under a file lock, and is above every number already used:
//   - in the file being numbered,
//   - in that file on every local and remote-tracking branch (`git grep` over the refs),
//   - in that file in every other worktree's working copy (uncommitted items),
//   - and every number the ledger already handed out (reserved but not yet written or committed).
// Outside a Git repository there is nothing to share, and the file's own highest number is used.
// Clones on other machines do not see this ledger; numbers from them only show up once fetched.
import { tr } from "../i18n.ts";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

function git(cwd: string, args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 });
  } catch {
    return null;
  }
}

/** The ledger shared by the repository's worktrees, or null outside Git. */
export function ledgerFile(root: string): string | null {
  const common = git(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"])?.trim();
  return common ? join(common, "vibedoc", "ids.json") : null;
}

const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// An exclusive lock file next to `file`; a lock older than 30 s is left over from a killed process.
function withLock<T>(file: string, fn: () => T): T {
  const lock = `${file}.lock`;
  mkdirSync(dirname(file), { recursive: true });
  const deadline = Date.now() + 15_000;
  for (;;) {
    try {
      closeSync(openSync(lock, "wx"));
      break;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      // Windows answers EPERM/EACCES while a just-deleted lock file is still being closed.
      if (code !== "EEXIST" && !(process.platform === "win32" && (code === "EPERM" || code === "EACCES") && Date.now() < deadline)) throw error;
      try {
        if (Date.now() - statSync(lock).mtimeMs > 30_000) rmSync(lock, { force: true });
      } catch {}
      if (Date.now() > deadline) throw new Error(tr`文件被占用：${lock}（确认没有 vibedoc 进程在运行后可删除这个文件）`);
      pause(10 + Math.random() * 40);
    }
  }
  try {
    return fn();
  } finally {
    rmSync(lock, { force: true });
  }
}

const lockDirs = new Map<string, string>();
/**
 * Runs `fn` while no other VibeDoc process (the board server, a command in a terminal) changes the document `file`:
 * they all read it, work out new managed lines and write it back, and would otherwise undo each other's change.
 * Not reentrant. Always taken before the ledger's lock, never while holding it.
 */
export function withDocumentLock<T>(root: string, file: string, fn: () => T): T {
  let dir = lockDirs.get(root);
  if (!dir) {
    const ledger = ledgerFile(root);
    lockDirs.set(root, (dir = join(ledger ? dirname(ledger) : join(tmpdir(), "vibedoc"), "locks")));
  }
  return withLock(join(dir, createHash("sha1").update(file).digest("hex").slice(0, 16)), fn);
}

type Ledger = { version: 1; files: Record<string, number> };
function readLedger(file: string): Ledger {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    if (raw?.version === 1 && raw.files && typeof raw.files === "object") return raw;
  } catch {}
  return { version: 1, files: {} };
}
function writeLedger(file: string, ledger: Ledger) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(ledger, null, 2)}\n`);
  renameSync(tmp, file);
}

/** Highest number with this prefix in `relFile` on any branch or in any other worktree's working copy. */
function usedElsewhere(root: string, relFile: string, tag: string, prefix: string): number {
  const pattern = new RegExp(`${tag}:${prefix}(\\d+)\\b`, "g");
  let max = 0;
  const take = (text: string | null) => {
    for (const m of (text ?? "").matchAll(pattern)) max = Math.max(max, Number(m[1]));
  };
  const refs = (git(root, ["for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes"]) ?? "")
    .split("\n").filter((r) => r && !r.endsWith("/HEAD"));
  if (refs.length) take(git(root, ["grep", "-h", "-o", "-E", `${tag}:${prefix}[0-9]+`, ...refs, "--", relFile]));
  for (const line of (git(root, ["worktree", "list", "--porcelain"]) ?? "").split("\n")) {
    if (!line.startsWith("worktree ")) continue;
    const file = join(line.slice("worktree ".length), relFile);
    try {
      if (existsSync(file)) take(readFileSync(file, "utf8"));
    } catch {}
  }
  return max;
}

/**
 * Reserves `count` consecutive numbers for ids `<prefix><n>` (for example prefix `tools-f`) in `relFile`, a path
 * relative to `root`. `inFile` is the highest number in the caller's copy of the file.
 */
export function allocateNumbers(root: string, relFile: string, tag: string, prefix: string, inFile: number, count: number): number[] {
  if (count <= 0) return [];
  const range = (start: number) => Array.from({ length: count }, (_, i) => start + i);
  const ledger = ledgerFile(root);
  if (!ledger) return range(inFile + 1);
  return withLock(ledger, () => {
    const data = readLedger(ledger);
    const start = Math.max(inFile, data.files[relFile] ?? 0, usedElsewhere(root, relFile, tag, prefix)) + 1;
    data.files[relFile] = start + count - 1;
    writeLedger(ledger, data);
    return range(start);
  });
}
