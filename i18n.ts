// Text shown to people and written into documents, in Chinese or English.
//
// The Chinese text in the code is the key: tr("没有这个项目") and tr`共 ${n} 条` look the translation up in
// locales/en.json, where `{0}`, `{1}` stand for the inserted values. Text without a translation stays Chinese.
// A project's `language` decides (vibedoc.config.json): Chinese for a Chinese name of any kind, English otherwise.
// The board server serves projects of both kinds, so it runs each one's work inside `withLanguage`.
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { listProjects } from "./registry.ts";

export type Lang = "zh" | "en";
const here = dirname(fileURLToPath(import.meta.url));
const current = new AsyncLocalStorage<Lang>();

export const langOf = (language: string): Lang => (/中文|汉语|漢語|华语|chinese|mandarin|^zh\b/i.test(language) ? "zh" : "en");
export const withLanguage = <T>(language: string, fn: () => T): T => current.run(langOf(language), fn);

// A config without `language` is from before the setting mattered, when everything was Chinese.
function configLang(root: string): Lang | null {
  const file = join(root, "vibedoc.config.json");
  if (!existsSync(file)) return null;
  try {
    const language = JSON.parse(readFileSync(file, "utf8")).language;
    return langOf(typeof language === "string" && language ? language : "简体中文");
  } catch {
    return "zh";
  }
}

/** Outside a project: VIBEDOC_LANG, else the language of the registered projects, else the system's. */
export function defaultLang(): Lang {
  if (process.env.VIBEDOC_LANG) return langOf(process.env.VIBEDOC_LANG);
  let langs: (Lang | null)[] = [];
  try {
    langs = listProjects().map(configLang).filter(Boolean);
  } catch {}
  if (langs.length) return langs.includes("zh") ? "zh" : "en";
  return langOf(process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG?.replace(/^(C|POSIX)\b.*/, "") || Intl.DateTimeFormat().resolvedOptions().locale);
}

let processLang: Lang | null = null;
function detect(): Lang {
  for (let dir = resolve(process.env.VIBEDOC_REPO || process.cwd()); ; dir = dirname(dir)) {
    const found = configLang(dir);
    if (found) return found;
    if (dirname(dir) === dir) return defaultLang();
  }
}
export const lang = (): Lang => current.getStore() ?? (processLang ??= detect());

let english: Record<string, string> | null = null;
export const dictionary = () => (english ??= JSON.parse(readFileSync(join(here, "locales/en.json"), "utf8")) as Record<string, string>);

export function tr(text: string | TemplateStringsArray, ...values: unknown[]): string {
  if (typeof text === "string") return lang() === "en" ? dictionary()[text] ?? text : text;
  const key = text.reduce((out, part, i) => `${out}{${i - 1}}${part}`);
  const found = lang() === "en" ? dictionary()[key] : undefined;
  if (found === undefined) return text.reduce((out, part, i) => out + String(values[i - 1]) + part);
  return found.replace(/\{(\d+)\}/g, (_, i) => String(values[Number(i)]));
}

/** An object of texts that are translated when read, for constants shared by projects in both languages. */
export function localized<T extends Record<string, string>>(texts: T): Record<keyof T, string> {
  const out = {} as Record<keyof T, string>;
  for (const key of Object.keys(texts)) Object.defineProperty(out, key, { enumerable: true, get: () => tr(texts[key]) });
  return out;
}

/** A file below templates/, in the current language. */
export const templateFile = (path: string) => join(here, lang() === "en" ? "templates/en" : "templates", path);
