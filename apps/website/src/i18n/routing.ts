import { defineRouting } from 'next-intl/routing';

/**
 * The marketing site is localised with URL prefixes for SEO: English stays at
 * the bare path (/pricing) and every other language is prefixed (/es/pricing,
 * /ar/pricing …). `as-needed` keeps all existing English links working
 * unchanged while giving each translation its own crawlable URL.
 *
 * Arabic (ar) renders right-to-left — see the `dir` handling in [locale]/layout.
 */
export const routing = defineRouting({
  locales: ['en', 'es', 'fr', 'de', 'pt', 'it', 'hi', 'ar', 'zh'],
  defaultLocale: 'en',
  localePrefix: 'as-needed',
});

export type Locale = (typeof routing.locales)[number];

/** Languages written right-to-left. */
export const RTL_LOCALES: readonly Locale[] = ['ar'];

/** Native names shown in the language switcher. */
export const LOCALE_LABELS: Record<Locale, string> = {
  en: 'English',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  pt: 'Português',
  it: 'Italiano',
  hi: 'हिन्दी',
  ar: 'العربية',
  zh: '中文',
};
