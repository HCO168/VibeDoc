// The projects one VibeDoc server manages: ~/.config/vibedoc/projects.json (XDG_CONFIG_HOME respected),
// a list of repository roots that each hold a vibedoc.config.json.
import { tr } from "./i18n.ts";
import { writeText } from "./files.ts";
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { CONFIG_FILE } from "./config.ts";

export const registryFile = () => join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "vibedoc", "projects.json");

export function listProjects(): string[] {
  try {
    const raw = JSON.parse(readFileSync(registryFile(), "utf8"));
    return Array.isArray(raw.projects) ? raw.projects.map(String) : [];
  } catch {
    return [];
  }
}

function save(roots: string[]) {
  mkdirSync(dirname(registryFile()), { recursive: true });
  writeText(registryFile(), `${JSON.stringify({ projects: roots }, null, 2)}\n`);
}

// The same folder can be reached through symlinks (macOS /var vs /private/var); register its real path.
const canonical = (path: string) => {
  try {
    return realpathSync(resolve(path));
  } catch {
    return resolve(path);
  }
};

/** Why a folder must not be initialized from the board, or null. A mistyped path should not fill the home folder,
 * a disk's root or a settings folder with documents. */
export function unsuitable(path: string): string | null {
  const dir = canonical(path);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return tr("这不是文件夹");
  const home = canonical(homedir());
  if (dir === home || home.startsWith(dir.endsWith(sep) ? dir : dir + sep)) return tr("不能在用户主目录或它的上级目录里初始化，请选择项目文件夹");
  if (dirname(dir) === dir) return tr("不能在磁盘根目录里初始化，请选择项目文件夹");
  // A repository was put there on purpose (agents keep their worktrees in such folders); so were temporary folders.
  if (existsSync(join(dir, ".git")) || dir.startsWith(canonical(tmpdir()) + sep)) return null;
  const inHome = dir.startsWith(home + sep) ? dir.slice(home.length + 1).split(sep)[0] : "";
  if (inHome.startsWith(".") || inHome === "Library" || inHome === "AppData") return tr("不能在系统或应用的设置目录里初始化，请选择项目文件夹");
  return null;
}

// Returns false when it was already registered.
export function addProject(path: string): boolean {
  const root = canonical(path);
  if (!existsSync(join(root, CONFIG_FILE))) throw new Error(tr`${root} 里没有 ${CONFIG_FILE}，先在那里运行 vibedoc init。`);
  const roots = listProjects();
  if (roots.includes(root)) return false;
  save([...roots, root]);
  return true;
}

// Accepts a path or a project id as `projectIds` assigns it; returns the removed root.
export function removeProject(pathOrId: string): string | null {
  const roots = listProjects();
  const ids = projectIds(roots);
  const root = roots.find((r) => r === canonical(pathOrId) || r === resolve(pathOrId)) ?? roots.find((r) => ids.get(r) === pathOrId) ?? null;
  if (root) save(roots.filter((r) => r !== root));
  return root;
}

// Stable URL ids from directory names: lowercase letters, digits and dashes, numbered on collision.
export function projectIds(roots: string[]): Map<string, string> {
  const ids = new Map<string, string>();
  const used = new Set<string>();
  for (const root of roots) {
    const base = basename(root).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    ids.set(root, id);
  }
  return ids;
}
