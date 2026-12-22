"use client";

import { createContext, useContext } from "react";

import { messagesFor, type Lang } from "@/i18n";

const LangContext = createContext<Lang>("en");

// Only the language crosses from the server: the words themselves (some are functions) load in the browser.
export function I18nProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);
export const useMessages = () => messagesFor(useContext(LangContext));
