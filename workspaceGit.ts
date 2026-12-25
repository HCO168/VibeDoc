import { tr } from "./i18n.ts";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { loadConfig } from "./config.ts";

// Git prints long paths on Windows; only the native call expands short ones such as RUNNER~1.
const realpath = realpathSync.native;

// Git 钩子里继承的环境变量可能把 -C 指回另一个仓库。
function git(root: string, args: string[], optional = false): string | null {
  const env: NodeJS.ProcessEnv = { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1" };
  for (const key of ["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_PREFIX", "GIT_OBJECT_DIRECTORY",
    "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_QUARANTINE_PATH", "GIT_NAMESPACE"]) delete env[key];
  const p = spawnSync("git", ["-C", root, ...args], {
    env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
  });
  if (p.status === 0) return p.stdout.replace(/\n$/, "");
  if (optional && p.status !== null) return null;
  // 不回显含私有远端地址的 stderr。
  throw new Error(tr("Git 操作失败 ") + args[0] + tr("，请检查项目目录、仓库权限和分支状态"));
}

function repo(root: string) {
  const top = git(root, ["rev-parse", "--show-toplevel"]);
  if (!top || realpath(top) !== realpath(root)) throw new Error(tr("项目必须指向 Git 工作树根目录"));
  const cfg = loadConfig(root);
  const branch = cfg.git.promotion[0];
  if (!/^[a-zA-Z0-9_][\w./-]*$/.test(branch) || git(root, ["check-ref-format", "refs/heads/" + branch], true) === null) {
    throw new Error(tr("集成分支名不合法"));
  }
  const remote = git(root, ["remote"])!.split("\n").includes("origin");
  const ref = remote ? "refs/remotes/origin/" + branch : "refs/heads/" + branch;
  return { branch, remote, ref, prefix: cfg.git.branchPrefix, worktrees: cfg.git.worktrees };
}

function resolveCommit(root: string, ref: string) {
  const commit = git(root, ["rev-parse", "--verify", ref + "^{commit}"], true);
  if (!commit) throw new Error(tr("找不到集成分支 ") + ref + tr("，请确认项目设置并获取最新引用"));
  return commit;
}

// 只比较本机已有引用，不在只读查询中 fetch。索引来源始终是选中的工作目录。
export function contextRevision(root: string) {
  const head = git(root, ["rev-parse", "--verify", "HEAD"], true);
  if (!head) return null;
  try {
    const { ref } = repo(root);
    const base = resolveCommit(root, ref);
    const counts = git(root, ["rev-list", "--left-right", "--count", base + "..." + head])!;
    const [behind, ahead] = counts.split(/\s+/).map(Number);
    return { head, ref, base, behind, ahead };
  } catch {
    return { head, ref: null, base: null, behind: null, ahead: null };
  }
}

export function inspectTrees(root: string) {
  const { ref } = repo(root);
  const commit = resolveCommit(root, ref);
  const common = realpath(git(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"])!);
  const records = git(root, ["worktree", "list", "--porcelain", "-z"])!.split("\0\0").filter(Boolean);
  const trees = records.map((record, i) => {
    const fields = new Map(record.split("\0").map((line) => {
      const pos = line.indexOf(" ");
      return pos < 0 ? [line, ""] : [line.slice(0, pos), line.slice(pos + 1)];
    }));
    let path = fields.get("worktree")!;
    // 使用独立 gitdir 的检出有时会把第一个工作树报告为 .git/modules/...。
    if (!i && existsSync(path) && realpath(path) === common) path = root;
    const head = fields.get("HEAD");
    const row = { path, branch: fields.get("branch")?.replace(/^refs\/heads\//, "") ?? null, head,
      locked: fields.has("locked"), ahead: null as number | null, behind: null as number | null, dirty: null as boolean | null };
    if (!head || fields.has("prunable") || !existsSync(path)) return { ...row, state: tr("不可用") };
    const dir = git(path, ["rev-parse", "--path-format=absolute", "--git-common-dir"], true);
    if (!dir || !existsSync(dir) || realpath(dir) !== common) return { ...row, state: tr("仓库不匹配") };
    const diff = git(root, ["rev-list", "--left-right", "--count", commit + "..." + head], true);
    const status = git(path, ["status", "--porcelain=v1", "-z", "--untracked-files=normal"], true);
    if (!diff || status === null || git(path, ["rev-parse", "--verify", "HEAD"], true) !== head) return { ...row, state: tr("需复查") };
    const [behind, ahead] = diff.split(/\s+/).map(Number);
    const changes = { staged: 0, unstaged: 0, untracked: 0 };
    // -z 的重命名记录在目标名之后还有一个单独的源路径。
    const files = status.split("\0");
    for (let j = 0; j < files.length; j++) {
      const xy = files[j].slice(0, 2);
      if (!xy) continue;
      if (xy === "??") { changes.untracked++; continue; }
      if (xy[0] !== " ") changes.staged++;
      if (xy[1] !== " ") changes.unstaged++;
      if (/[RC]/.test(xy)) j++;
    }
    return { ...row, ahead, behind, changes, dirty: status.length > 0,
      state: ahead ? (behind ? tr("已分叉") : tr("领先")) : behind ? tr("提交已包含") : tr("与基线一致") };
  });
  return { base: ref, commit, trees };
}

export function startTree(root: string, slug: string) {
  if (!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(slug)) throw new Error(tr("任务短名只允许小写字母、数字、下划线和连字符"));
  const { remote, branch: base, ref, prefix, worktrees } = repo(root);
  const branch = prefix + slug;
  if (!/^[a-zA-Z0-9_][\w./-]*$/.test(branch) || git(root, ["check-ref-format", "refs/heads/" + branch], true) === null) {
    throw new Error(tr("任务分支前缀不合法"));
  }
  const parent = join(resolve(root, worktrees.replace(/^~(?=[\\/]|$)/, () => homedir())), slug);
  const path = join(parent, basename(root));
  if (lstatSync(parent, { throwIfNoEntry: false })?.isSymbolicLink() || lstatSync(path, { throwIfNoEntry: false })) {
    throw new Error(tr("工作树目标已存在或任务目录为符号链接"));
  }
  if (git(root, ["show-ref", "--verify", "--quiet", "refs/heads/" + branch], true) !== null) throw new Error(tr("任务分支已存在"));
  if (remote) {
    const fetched = git(root, ["fetch", "--no-tags", "--no-recurse-submodules", "--no-write-fetch-head",
      "origin", "refs/heads/" + base + ":" + ref], true);
    if (fetched === null) throw new Error(tr("无法获取 origin/") + base + tr("，已停止创建工作树"));
  }
  const commit = resolveCommit(root, ref);
  git(root, ["worktree", "add", "--no-track", "-b", branch, path, commit]);
  return { path, branch, base: ref, commit };
}
