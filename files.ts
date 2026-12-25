// File helpers shared by every part that writes documents or prints repository paths.
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative as nativeRelative, sep } from "node:path";

/** Repository paths are written with `/` on every system: they are committed, compared and shown in the board. */
export const posix = (path: string) => (sep === "/" ? path : path.split(sep).join("/"));
export const relative = (from: string, to: string) => posix(nativeRelative(from, to));

/** Text with `\n` line ends: Git on Windows may check files out with `\r\n`, which must not look like an edit. */
export const readText = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

// Windows refuses to replace a file another process has open for a moment (an editor, a virus scanner).
const BUSY = new Set(["EPERM", "EACCES", "EBUSY"]);
const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Writes the whole file or nothing: a temporary file next to it is renamed over it, so an interrupted write
 * never leaves half a document. Links are followed and the file keeps its permissions. */
export function writeText(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true });
  let target = path;
  let mode: number | undefined;
  try {
    target = realpathSync(path);
    mode = statSync(target).mode & 0o777;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const temp = join(dirname(target), `.${basename(target)}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`);
  try {
    writeFileSync(temp, text, { flag: "wx", mode });
    for (let attempt = 0; ; attempt++) {
      try {
        renameSync(temp, target);
        return;
      } catch (error) {
        if (process.platform !== "win32" || attempt >= 20 || !BUSY.has((error as NodeJS.ErrnoException).code ?? "")) throw error;
        sleep(25);
      }
    }
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}
