// Which branch the board shows, and the checkout it reads and writes.
//
// Agents work in their own worktrees and push to the integration branch, so the folder a project was registered
// with (often a long-lived main checkout) falls behind. The board therefore reads a checkout of its own: a detached
// worktree at `origin/<branch>` under ~/.cache/vibedoc/boards (XDG_CACHE_HOME respected), fetched every minute.
// Edits made on the board are committed there and pushed to `<branch>` in the background, so agents that start
// from that branch see them; a push that loses a race is rebased once and retried.
//
// The branch is the integration branch (`git.promotion[0]`, usually dev) unless chosen otherwise on this machine
// (settings.json `boardBranches`, keyed by repository root). Whichever is newer is shown: the registered folder is
// used as is when it has the branch checked out and is not behind origin (work done right in that folder, not yet
// pushed), and the board checkout when the folder is behind or elsewhere. Without a remote copy of the branch the
// folder is used, except that a different local branch chosen on purpose is shown read-only.
import { tr } from "./i18n.ts";
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Config } from "./config.ts";
import { readSettings, updateSettings } from "./web.ts";

const run = promisify(execFile);
const REFRESH_MS = 60_000;
const COMMIT_DELAY_MS = 1_500;

export type BoardStatus = "local" | "behind" | "readonly" | "synced" | "pending" | "pushing" | "error";

const gitSync = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const git = async (cwd: string, ...args: string[]) => (await run("git", args, { cwd, maxBuffer: 16 * 1024 * 1024 })).stdout.trim();
// Checkouts, fetches and rebases run without the repository's hooks (a post-checkout hook that syncs submodules
// would make every refresh slow or fail); commits and pushes keep them, so a repository's push gates still apply.
const noHooks = () => {
  const dir = join(boardsDir(), ".no-hooks");
  mkdirSync(dir, { recursive: true });
  return ["-c", `core.hooksPath=${dir}`];
};
const tryGit = (cwd: string, ...args: string[]) => {
  try {
    return gitSync(cwd, ...args);
  } catch {
    return null;
  }
};

export const boardsDir = () => join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "vibedoc", "boards");

/** The branch the board shows for this repository: the one chosen on this machine, else the integration branch. */
export function boardBranch(repo: string, cfg: Config): string {
  return chosenBranch(repo) ?? cfg.git.promotion[0];
}
const chosenBranch = (repo: string): string | null => {
  const chosen = (readSettings().boardBranches as Record<string, unknown> | undefined)?.[repo];
  return typeof chosen === "string" && chosen ? chosen : null;
};

export function setBoardBranch(repo: string, branch: string) {
  const all = { ...((readSettings().boardBranches as Record<string, string> | undefined) ?? {}) };
  all[repo] = branch;
  updateSettings({ boardBranches: all });
}

/** Branches the board can show: the remote ones, or the local ones when there is no remote; `first` (the promotion
 * chain) leads, the rest follow by name. */
export function listBranches(repo: string, first: string[] = []): string[] {
  const remote = tryGit(repo, "for-each-ref", "--format=%(refname:lstrip=3)", "refs/remotes/origin");
  let names = (remote ?? "").split("\n").filter((b) => b && b !== "HEAD");
  if (!names.length) names = (tryGit(repo, "for-each-ref", "--format=%(refname:lstrip=2)", "refs/heads") ?? "").split("\n").filter(Boolean);
  return [...first.filter((b) => names.includes(b)), ...names.filter((b) => !first.includes(b))];
}

export class Board {
  readonly repo: string;
  readonly branch: string;
  /** Where the project's files are read and written. */
  readonly dir: string;
  /** Reads and writes the board checkout and pushes to origin/<branch>; otherwise the folder is used as is. */
  readonly remote: boolean;
  /** The folder is used while origin/<branch> exists: a refresh reports when the folder falls behind. */
  private tracking = false;
  status: BoardStatus;
  error = "";
  private onChange: () => void;
  // Called when the folder in use falls behind origin, so the owner can reopen the project on the board checkout.
  private onBehind: () => void;
  private timer: ReturnType<typeof setInterval> | null = null;
  private commitTimer: ReturnType<typeof setTimeout> | null = null;
  private busy: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(repo: string, cfg: Config, onChange: () => void, onBehind: () => void = () => {}, branch = boardBranch(repo, cfg)) {
    this.repo = repo;
    this.branch = branch;
    this.onChange = onChange;
    this.onBehind = onBehind;
    const inGit = tryGit(repo, "rev-parse", "--is-inside-work-tree") === "true";
    const hasRemote = inGit && tryGit(repo, "rev-parse", "--verify", "--quiet", `refs/remotes/origin/${branch}`) !== null;
    const current = inGit ? tryGit(repo, "branch", "--show-current") : null;
    const folderCurrent = current === branch && (!hasRemote || tryGit(repo, "merge-base", "--is-ancestor", `origin/${branch}`, "HEAD") !== null);
    if (!hasRemote || folderCurrent) {
      this.remote = false;
      const local = inGit && tryGit(repo, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`) !== null;
      if (inGit && local && current !== branch && chosenBranch(repo) === branch) {
        this.dir = this.ensureWorktree(branch);
        this.status = "readonly";
        return;
      }
      // Not a Git repository, a branch only on this machine that is checked out here, an integration branch the
      // repository does not have (a stale `git.promotion`), or a folder at least as new as origin: use the folder.
      this.dir = repo;
      this.status = "local";
      if (hasRemote) {
        this.tracking = true;
        this.timer = setInterval(() => void this.refresh(), REFRESH_MS);
        this.timer.unref?.();
        setTimeout(() => void this.refresh(), 0);
      }
      return;
    }
    this.remote = true;
    this.dir = this.ensureWorktree(`origin/${branch}`);
    this.status = this.unpushed() ? "pending" : "synced";
    this.timer = setInterval(() => void this.refresh(), REFRESH_MS);
    this.timer.unref?.();
    if (this.status === "pending") this.queue(() => this.push());
    else setTimeout(() => void this.refresh(), 0);
  }

  /** A detached worktree of `ref` in the cache, reused across restarts. */
  private ensureWorktree(ref: string): string {
    const key = createHash("sha1").update(this.repo).digest("hex").slice(0, 10);
    const dir = join(boardsDir(), `${key}-${this.branch.replace(/[^A-Za-z0-9._-]+/g, "_")}`);
    if (existsSync(join(dir, ".git"))) return dir;
    mkdirSync(boardsDir(), { recursive: true });
    tryGit(this.repo, "worktree", "prune");
    gitSync(this.repo, ...noHooks(), "worktree", "add", "--detach", "--quiet", dir, ref);
    return dir;
  }

  get writable() {
    return this.status !== "readonly";
  }

  info() {
    return { branch: this.branch, status: this.status, error: this.error, remote: this.remote, dir: this.dir, head: tryGit(this.dir, "rev-parse", "--short", "HEAD") };
  }

  close() {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    if (this.commitTimer) clearTimeout(this.commitTimer);
  }

  /** Local commits not yet on origin/<branch>. */
  unpushed(): boolean {
    if (!this.remote) return false;
    return (tryGit(this.dir, "rev-list", "--count", `origin/${this.branch}..HEAD`) ?? "0") !== "0";
  }

  private set(status: BoardStatus, error = "") {
    if (this.status === status && this.error === error) return;
    this.status = status;
    this.error = error;
    this.onChange();
  }

  private queue(job: () => Promise<void>): Promise<void> {
    this.busy = this.busy.then(job).catch((e) => this.set("error", (e as Error).message.split("\n").slice(-3).join(" ").slice(0, 400)));
    return this.busy;
  }

  /** After a board write: commit what changed (debounced, so a burst of edits becomes one commit) and push. */
  changed() {
    if (!this.remote || this.closed) return;
    if (this.commitTimer) clearTimeout(this.commitTimer);
    this.commitTimer = setTimeout(() => void this.queue(async () => {
      await this.commit();
      await this.push();
    }), COMMIT_DELAY_MS);
  }

  private async commit() {
    const changes = (await git(this.dir, "status", "--porcelain")).split("\n").filter(Boolean);
    if (!changes.length) return;
    const files = changes.map((l) => l.slice(3));
    await git(this.dir, "add", "-A");
    const subject = files.length === 1 ? `docs: update ${files[0]} from the VibeDoc board` : `docs: update ${files.length} files from the VibeDoc board`;
    await git(this.dir, "commit", "-q", "-m", subject, "-m", files.map((f) => `- ${f}`).join("\n"));
    this.set("pending");
  }

  private async push() {
    if (!this.unpushed()) return this.set("synced");
    this.set("pushing");
    for (let attempt = 0; ; attempt++) {
      try {
        await git(this.dir, "push", "-q", "origin", `HEAD:refs/heads/${this.branch}`);
        await git(this.dir, ...noHooks(), "fetch", "-q", "origin", this.branch);
        return this.set("synced");
      } catch (error) {
        if (attempt > 0) throw error;
        // Someone pushed first: put the board's commits on top of theirs and try once more.
        await git(this.dir, ...noHooks(), "fetch", "-q", "origin", this.branch);
        try {
          await git(this.dir, ...noHooks(), "rebase", "-q", `origin/${this.branch}`);
        } catch {
          await git(this.dir, ...noHooks(), "rebase", "--abort").catch(() => {});
          throw new Error(tr`看板的修改与 ${this.branch} 上的新提交冲突，已保留在 ${this.dir}，需要手动合并后推送`);
        }
      }
    }
  }

  /** Fetch the branch and move the checkout to it when nothing of the board's own is waiting. */
  refresh(): Promise<void> {
    if (this.tracking && !this.closed) {
      // Using the folder: only say when others have pushed past it (reloading the project then switches to the board checkout).
      return this.queue(async () => {
        await git(this.dir, ...noHooks(), "fetch", "-q", "origin", this.branch);
        const behind = tryGit(this.dir, "merge-base", "--is-ancestor", `origin/${this.branch}`, "HEAD") === null;
        this.set(behind ? "behind" : "local");
        if (behind) this.onBehind();
      });
    }
    if (!this.remote || this.closed) return Promise.resolve();
    return this.queue(async () => {
      await git(this.dir, ...noHooks(), "fetch", "-q", "origin", this.branch);
      if (this.unpushed()) return this.push();
      if ((await git(this.dir, "status", "--porcelain")).trim()) return;
      const head = await git(this.dir, "rev-parse", "HEAD");
      const target = await git(this.dir, "rev-parse", `origin/${this.branch}`);
      if (head !== target) await git(this.dir, ...noHooks(), "checkout", "-q", "--detach", `origin/${this.branch}`);
      this.set("synced");
    });
  }
}
