"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getTranslations, type Locale, type TranslationDictionary } from "@/lib/i18n";

const STORAGE_KEY = "bf-save-the-date-locale";

type I18nContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: TranslationDictionary;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("pt-BR");
  const [preferenceLoaded, setPreferenceLoaded] = useState(false);

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "pt-BR" || stored === "en") setLocaleState(stored);
    setPreferenceLoaded(true);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    if (preferenceLoaded) window.localStorage.setItem(STORAGE_KEY, locale);
  }, [locale, preferenceLoaded]);

  const setLocale = useCallback((nextLocale: Locale) => {
    setLocaleState(nextLocale);
  }, []);

  const value = useMemo(() => ({ locale, setLocale, t: getTranslations(locale) }), [locale, setLocale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider");
  return context;
}

export function LanguageToggle() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div className="language-toggle" role="group" aria-label={t.language.label}>
      <button
        type="button"
        className={locale === "pt-BR" ? "is-active" : ""}
        aria-label={t.language.portuguese}
        aria-pressed={locale === "pt-BR"}
        onClick={() => setLocale("pt-BR")}
      >PT</button>
      <span aria-hidden="true">/</span>
      <button
        type="button"
        className={locale === "en" ? "is-active" : ""}
        aria-label={t.language.english}
        aria-pressed={locale === "en"}
        onClick={() => setLocale("en")}
      >EN</button>
    </div>
  );
}
