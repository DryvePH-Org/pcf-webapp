// The app's words in English and Tagalog (everyday Taglish). English is the full set; Tagalog may leave a word out,
// and that word then shows in English, so a page is never blank while its translation is still being written.
// Both languages are plain modules, so server pages, server actions and client components all read the same words.

import { en } from "@/i18n/en";
import { tl } from "@/i18n/tl";

export type Lang = "en" | "tl";
export const LANGS: readonly Lang[] = ["en", "tl"];
export const LANG_NAMES: Record<Lang, string> = { en: "English", tl: "Tagalog" };

export type Messages = typeof en;

// Tagalog has the same shape as English, but any word may still be missing.
export type PartialMessages<T = Messages> = {
  [K in keyof T]?: T[K] extends (...args: never[]) => unknown ? T[K] : T[K] extends object ? PartialMessages<T[K]> : T[K];
};

export const readLang = (value: unknown): Lang | null => (value === "en" || value === "tl" ? value : null);

function fill<T>(base: T, over: PartialMessages<T> | undefined): T {
  if (!over) return base;
  const out = { ...base } as Record<string, unknown>;
  for (const [key, value] of Object.entries(over as Record<string, unknown>)) {
    if (value === undefined) continue;
    const from = out[key];
    out[key] =
      from && typeof from === "object" && typeof value === "object" && value && !Array.isArray(value)
        ? fill(from, value as PartialMessages<typeof from>)
        : value;
  }
  return out as T;
}

const tagalog = fill(en, tl);

export function messagesFor(lang: Lang): Messages {
  return lang === "tl" ? tagalog : en;
}
