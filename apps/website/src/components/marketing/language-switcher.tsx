'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Globe } from 'lucide-react';

import { usePathname, useRouter } from '@/i18n/navigation';
import { LOCALE_LABELS, routing, type Locale } from '@/i18n/routing';

/**
 * Language picker for the marketing nav. Switching re-renders the current page
 * under the chosen locale (next-intl rewrites the path and sets the locale
 * cookie). English has no URL prefix; every other language gets one.
 */
export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations('switcher');

  return (
    <label
      className={`relative inline-flex items-center gap-1.5 text-body transition-colors hover:text-strong ${className}`}
      title={t('label')}
    >
      <Globe className="size-4 shrink-0" aria-hidden />
      <span className="sr-only">{t('label')}</span>
      <select
        aria-label={t('label')}
        value={locale}
        onChange={(e) => router.replace(pathname, { locale: e.target.value as Locale })}
        className="cursor-pointer appearance-none bg-transparent pr-1 text-[14px] outline-none"
      >
        {routing.locales.map((l) => (
          <option key={l} value={l} className="bg-surface text-body">
            {LOCALE_LABELS[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
