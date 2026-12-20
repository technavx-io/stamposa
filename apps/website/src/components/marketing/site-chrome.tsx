import { BookOpen, Newspaper, Stamp, Store, Tag } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@stamposa/ui/components/button';
import { ThemeToggleCompact } from '@stamposa/ui/components/theme-toggle';
import { appHref } from '@stamposa/ui/lib/hosts';
import { Link } from '@/i18n/navigation';
import { LanguageSwitcher } from './language-switcher';

/**
 * The header and footer shared by the informational pages that don't carry
 * their own (currently the blog). The landing page and guide keep their
 * bespoke headers because their in-page anchors differ.
 *
 * Internal links use the locale-aware Link so they keep the active language
 * prefix; links to things a visitor performs stay on the app host.
 */

export function SiteHeader({ active }: { active?: 'guide' | 'blog' | 'pricing' }) {
  const t = useTranslations('nav');
  const link = (key: 'guide' | 'blog' | 'pricing') =>
    `transition-colors hover:text-strong ${active === key ? 'text-strong font-medium' : ''}`;

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-surface/85 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5">
        <Link
          href="/"
          className="flex items-center gap-2 font-display text-[17px] font-semibold tracking-tight text-strong"
        >
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-600 text-white">
            <Stamp className="size-4" />
          </span>
          Stamposa
        </Link>
        <nav className="hidden items-center gap-7 text-[14px] text-body md:flex">
          <Link href="/#how" className="transition-colors hover:text-strong">
            {t('howItWorks')}
          </Link>
          <Link href="/#included" className="transition-colors hover:text-strong">
            {t('features')}
          </Link>
          <Link href="/guide" className={link('guide')}>
            {t('guide')}
          </Link>
          <Link href="/pricing" className={link('pricing')}>
            {t('pricing')}
          </Link>
          <Link href="/blog" className={link('blog')}>
            {t('blog')}
          </Link>
        </nav>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <LanguageSwitcher className="hidden sm:inline-flex" />
          <ThemeToggleCompact />
          <a href={appHref('/staff/login')}>
            <Button variant="ghost" size="sm" className="whitespace-nowrap">
              {t('staffLogin')}
            </Button>
          </a>
          <a href={appHref('/merchant/login')}>
            <Button variant="brand" size="sm" className="whitespace-nowrap">
              {t('merchantSignIn')}
            </Button>
          </a>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const t = useTranslations('footer');

  return (
    <footer className="border-t border-line/70">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="flex items-center gap-2 font-display font-semibold text-strong">
            <span className="flex size-7 items-center justify-center rounded-md bg-brand-600 text-white">
              <Stamp className="size-3.5" />
            </span>
            Stamposa
          </p>
          <p className="mt-2 text-[13px] text-muted">{t('tagline')}</p>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-body">
          <Link href="/guide" className="transition-colors hover:text-strong">
            <BookOpen className="mr-1.5 inline size-3.5" aria-hidden />
            {t('guide')}
          </Link>
          <Link href="/pricing" className="transition-colors hover:text-strong">
            <Tag className="mr-1.5 inline size-3.5" aria-hidden />
            {t('pricing')}
          </Link>
          <Link href="/blog" className="transition-colors hover:text-strong">
            <Newspaper className="mr-1.5 inline size-3.5" aria-hidden />
            {t('blog')}
          </Link>
          <a href={appHref('/merchant/login')} className="transition-colors hover:text-strong">
            <Store className="mr-1.5 inline size-3.5" aria-hidden />
            {t('merchantSignIn')}
          </a>
          <a href={appHref('/staff/login')} className="transition-colors hover:text-strong">
            {t('staffLogin')}
          </a>
          <a href={appHref('/my-cards')} className="transition-colors hover:text-strong">
            {t('myCards')}
          </a>
        </nav>
      </div>
      <div className="border-t border-line/70">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-5 py-5 text-[12.5px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>{t('copyright', { year: new Date().getFullYear() })}</p>
          <nav className="flex flex-wrap gap-x-4 gap-y-1">
            <Link href="/legal/privacy" className="transition-colors hover:text-strong">
              {t('privacy')}
            </Link>
            <Link href="/legal/terms" className="transition-colors hover:text-strong">
              {t('terms')}
            </Link>
            <Link href="/legal/refunds" className="transition-colors hover:text-strong">
              {t('refunds')}
            </Link>
            <Link href="/legal/cookies" className="transition-colors hover:text-strong">
              {t('cookies')}
            </Link>
            <Link href="/legal/dpa" className="transition-colors hover:text-strong">
              {t('dpa')}
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
