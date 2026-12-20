import { defineRouting } from 'next-intl/routing';

/**
 * The marketing site is localised with URL prefixes for SEO: every language,
 * including English, lives under its own prefix (/en/pricing, /es/pricing,
 * /ar/pricing …). Bare paths 308-redirect to the detected/default locale.
 *
 * We use `always` rather than `as-needed` deliberately: `as-needed` makes
 * next-intl do an internal REWRITE for the default locale, and behind the
 * CloudStick nginx (X-Forwarded-Proto: https, app bound to 127.0.0.1:3000)
 * Next builds that rewrite as https://localhost:3000/… and proxies it over
 * HTTPS to its own HTTP port → EPROTO 500 on every English page. `always`
 * serves prefixed paths directly with no rewrite, sidestepping it.
 *
 * Arabic (ar) renders right-to-left — see the `dir` handling in [locale]/layout.
 */
export const routing = defineRouting({
  locales: ['en', 'es', 'fr', 'de', 'pt', 'it', 'hi', 'ar', 'zh'],
  defaultLocale: 'en',
  localePrefix: 'always',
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
