import Image from 'next/image';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  Download,
  Gift,
  Newspaper,
  QrCode,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Stamp,
  Store,
  Tag,
  Users,
  Wallet,
} from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Button } from '@stamposa/ui/components/button';
import { ThemeToggleCompact } from '@stamposa/ui/components/theme-toggle';
import { CounterDemo } from '@/components/marketing/counter-demo';
import { LanguageSwitcher } from '@/components/marketing/language-switcher';
import { StaffConsoleDemo } from '@/components/marketing/staff-console-demo';
import { StampDemo } from '@/components/marketing/stamp-demo';
import { StayInTheLoop } from '@/components/marketing/stay-in-the-loop';
import { Link } from '@/i18n/navigation';

import { appHref } from '@stamposa/ui/lib/hosts';

/** Structural data for the three role blocks; copy comes from messages. */
const roleMeta = [
  {
    key: 'owner',
    shot: '/screens/merchant-dashboard.png',
    shotAlt: 'Stamposa merchant dashboard showing today’s stamps, live activity and campaign status',
    wide: true,
  },
  {
    key: 'counter',
    shot: '/screens/staff-console.png',
    shotAlt: 'Stamposa staff console on a phone showing customer search and add-stamp buttons',
    wide: false,
  },
  {
    key: 'customer',
    shot: '/screens/customer-card.png',
    shotAlt: 'A Stamposa customer loyalty card on a phone with stamps, QR code and wallet buttons',
    wide: false,
  },
] as const;

/** Icons for the "included" grid, in the same order as the messages array. */
const includedIcons = [QrCode, ScanLine, RotateCcw, Users, BarChart3, Gift, Wallet, ShieldCheck, Download];

export default async function LandingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('home');
  const tn = await getTranslations('nav');
  const tf = await getTranslations('footer');

  const roles = roleMeta.map((r) => ({
    ...r,
    eyebrow: t(`roles.${r.key}Eyebrow`),
    title: t(`roles.${r.key}Title`),
    body: t(`roles.${r.key}Body`),
    points: t.raw(`roles.${r.key}Points`) as string[],
  }));
  const included = (t.raw('included.items') as { title: string; text: string }[]).map((item, i) => ({
    ...item,
    icon: includedIcons[i],
  }));
  const replaces = [
    { before: t('replaces.before1'), after: t('replaces.after1') },
    { before: t('replaces.before2'), after: t('replaces.after2') },
    { before: t('replaces.before3'), after: t('replaces.after3') },
  ];
  const steps = [
    { t: t('setup.step1Title'), d: t('setup.step1Desc') },
    { t: t('setup.step2Title'), d: t('setup.step2Desc') },
    { t: t('setup.step3Title'), d: t('setup.step3Desc') },
  ];

  return (
    <div className="min-h-dvh bg-surface text-strong">
      {/* ── Nav ───────────────────────────────────────────────────────── */}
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
            <a href="#how" className="transition-colors hover:text-strong">{tn('howItWorks')}</a>
            <a href="#roles" className="transition-colors hover:text-strong">{tn('whatYouGet')}</a>
            <a href="#included" className="transition-colors hover:text-strong">{tn('features')}</a>
            <Link href="/guide" className="transition-colors hover:text-strong">{tn('guide')}</Link>
            <Link href="/pricing" className="transition-colors hover:text-strong">{tn('pricing')}</Link>
            <Link href="/blog" className="transition-colors hover:text-strong">{tn('blog')}</Link>
          </nav>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LanguageSwitcher className="hidden sm:inline-flex" />
            <ThemeToggleCompact />
            <a href={appHref('/staff/login')}>
              <Button variant="ghost" size="sm" className="whitespace-nowrap">{tn('staffLogin')}</Button>
            </a>
            <a href={appHref('/merchant/login')}>
              <Button variant="brand" size="sm" className="whitespace-nowrap">{tn('merchantSignIn')}</Button>
            </a>
          </div>
        </div>
      </header>

      {/* ── Hero ──────────────────────────────────────────────────────── */}
      <section className="mx-auto grid w-full max-w-6xl items-center gap-14 px-5 py-16 lg:grid-cols-2 lg:py-24">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 font-brand-mono text-[11px] tracking-widest text-brand-700 uppercase">
            <Stamp className="size-3" aria-hidden /> {t('hero.badge')}
          </span>
          <h1 className="mt-5 font-display text-[2.6rem] leading-[1.04] font-semibold tracking-tight text-strong sm:text-6xl">
            {t('hero.titleLine1')}
            <span className="block text-brand-600">{t('hero.titleLine2')}</span>
          </h1>
          <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-body">
            {t('hero.subtitle')}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a href={appHref('/merchant/login')}>
              <Button variant="brand" size="lg" className="rounded-xl">
                {t('hero.startProgram')} <ArrowRight className="size-4" />
              </Button>
            </a>
            <a href={appHref('/join/brew-and-bean')}>
              <Button variant="secondary" size="lg" className="rounded-xl">
                <ScanLine className="size-4" /> {t('hero.tryDemo')}
              </Button>
            </a>
          </div>
          <p className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-3.5 text-emerald-600" aria-hidden /> {t('hero.check1')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-3.5 text-emerald-600" aria-hidden /> {t('hero.check2')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="size-3.5 text-emerald-600" aria-hidden /> {t('hero.check3')}
            </span>
          </p>
        </div>

        <div className="flex justify-center lg:justify-end">
          <StampDemo />
        </div>
      </section>

      {/* ── What it replaces ──────────────────────────────────────────── */}
      <section className="border-y border-line/70 bg-paper-tint">
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-5 py-14 sm:grid-cols-3">
          {replaces.map((row) => (
            <div key={row.before}>
              <p className="font-brand-mono text-[11px] tracking-widest text-zinc-400 uppercase line-through decoration-zinc-300">
                {row.before}
              </p>
              <p className="mt-2 text-[15px] leading-relaxed text-body">{row.after}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── How it works (a real sequence, hence numbered) ────────────── */}
      <section id="how" className="mx-auto w-full max-w-6xl px-5 py-20 sm:py-24">
        <div className="max-w-2xl">
          <p className="font-brand-mono text-[11px] tracking-widest text-brand-600 uppercase">
            {t('how.eyebrow')}
          </p>
          <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-strong sm:text-4xl">
            {t('how.title')}
          </h2>
          <p className="mt-4 text-[16px] leading-relaxed text-body">
            {t('how.body')}
          </p>
        </div>

        <div className="mt-12 rounded-3xl border border-line/80 bg-paper-tint p-6 sm:p-10">
          <CounterDemo />
        </div>
      </section>

      {/* ── Set-up strip ──────────────────────────────────────────────── */}
      <section className="border-y border-line/70 bg-ink">
        <div className="mx-auto w-full max-w-6xl px-5 py-16">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            {t('setup.title')}
          </h2>
          <ol className="mt-9 grid gap-8 sm:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.t}>
                <span className="font-brand-mono text-[11px] tracking-widest text-brand-300">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <p className="mt-2 font-display text-lg font-medium text-white">{s.t}</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-white/60">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── Roles, with real product screenshots ─────────────────────── */}
      <section id="roles" className="mx-auto w-full max-w-6xl px-5 py-20 sm:py-24">
        <div className="max-w-2xl">
          <p className="font-brand-mono text-[11px] tracking-widest text-brand-600 uppercase">
            {t('roles.eyebrow')}
          </p>
          <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-strong sm:text-4xl">
            {t('roles.title')}
          </h2>
        </div>

        <div className="mt-14 space-y-20">
          {roles.map((role, i) => (
            <div
              key={role.key}
              className={`grid items-center gap-10 lg:grid-cols-2 lg:gap-16 ${
                i % 2 === 1 ? 'lg:[&>*:first-child]:order-2' : ''
              }`}
            >
              <div>
                <p className="font-brand-mono text-[11px] tracking-widest text-zinc-400 uppercase">
                  {role.eyebrow}
                </p>
                <h3 className="mt-2.5 font-display text-2xl font-semibold tracking-tight text-strong sm:text-3xl">
                  {role.title}
                </h3>
                <p className="mt-4 text-[15px] leading-relaxed text-body">{role.body}</p>
                <ul className="mt-6 space-y-2.5">
                  {role.points.map((p) => (
                    <li key={p} className="flex items-start gap-2.5 text-[14px] text-body">
                      <Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                      {p}
                    </li>
                  ))}
                </ul>
              </div>

              <div className={role.wide ? '' : 'flex justify-center'}>
                {role.key === 'counter' ? (
                  // Rendered inline instead of a screenshot so the counter's
                  // customer names aren't burned into a PNG regenerated only
                  // by re-running the dev seed. Same phone-frame silhouette
                  // as the surrounding shots.
                  <StaffConsoleDemo />
                ) : role.wide ? (
                  <div className="overflow-hidden rounded-2xl border border-line shadow-2xl shadow-ink/10">
                    <Image
                      src={role.shot}
                      alt={role.shotAlt}
                      width={1440}
                      height={900}
                      sizes="(max-width: 1024px) 100vw, 560px"
                      className="w-full"
                    />
                  </div>
                ) : (
                  <div className="w-[248px] overflow-hidden rounded-[2rem] border-[7px] border-ink bg-ink shadow-2xl shadow-ink/25">
                    <Image
                      src={role.shot}
                      alt={role.shotAlt}
                      width={390}
                      height={844}
                      sizes="248px"
                      className="w-full rounded-[1.5rem]"
                    />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Analytics highlight ──────────────────────────────────────── */}
      <section className="border-y border-line/70 bg-paper-tint">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 py-20 lg:grid-cols-[0.85fr_1.15fr]">
          <div>
            <p className="font-brand-mono text-[11px] tracking-widest text-brand-600 uppercase">
              {t('analytics.eyebrow')}
            </p>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-strong sm:text-4xl">
              {t('analytics.title')}
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-body">
              {t('analytics.body')}
            </p>
            <a
              href={appHref('/merchant/login')}
              className="mt-6 inline-flex items-center gap-1.5 text-[14px] font-medium text-brand-600 transition-colors hover:text-brand-700"
            >
              {t('analytics.link')} <ArrowRight className="size-4" />
            </a>
          </div>
          <div className="overflow-hidden rounded-2xl border border-line shadow-2xl shadow-ink/10">
            <Image
              src="/screens/merchant-analytics.png"
              alt="Stamposa analytics showing stamps, new customers, repeat rate and a daily activity chart"
              width={1440}
              height={980}
              sizes="(max-width: 1024px) 100vw, 660px"
              className="w-full"
            />
          </div>
        </div>
      </section>

      {/* ── Everything included ──────────────────────────────────────── */}
      <section id="included" className="mx-auto w-full max-w-6xl px-5 py-20 sm:py-24">
        <div className="max-w-2xl">
          <p className="font-brand-mono text-[11px] tracking-widest text-brand-600 uppercase">
            {t('included.eyebrow')}
          </p>
          <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-strong sm:text-4xl">
            {t('included.title')}
          </h2>
          <p className="mt-4 text-[16px] leading-relaxed text-body">
            {t('included.body')}
          </p>
        </div>

        <div className="mt-12 grid gap-x-8 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {included.map((f) => (
            <div key={f.title}>
              <span className="flex size-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                <f.icon className="size-4.5" aria-hidden />
              </span>
              <p className="mt-3.5 font-display text-[17px] font-medium text-strong">{f.title}</p>
              <p className="mt-1.5 text-[14px] leading-relaxed text-body">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Wallet ───────────────────────────────────────────────────── */}
      <section className="border-y border-line/70 bg-paper-tint">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 py-20 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <p className="font-brand-mono text-[11px] tracking-widest text-brand-600 uppercase">
              {t('wallet.eyebrow')}
            </p>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-strong sm:text-4xl">
              {t('wallet.title')}
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-body">
              {t('wallet.body')}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <span className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-[14px] font-medium text-white">
                <Wallet className="size-4" aria-hidden /> {t('wallet.appleBadge')}
              </span>
              <span className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-[14px] font-medium text-white">
                <Smartphone className="size-4" aria-hidden /> {t('wallet.googleBadge')}
              </span>
            </div>
          </div>
          <div className="flex justify-center">
            <div className="w-[230px] overflow-hidden rounded-[2rem] border-[7px] border-ink bg-ink shadow-2xl shadow-ink/25">
              <Image
                src="/screens/join-page.png"
                alt="The Stamposa join page a customer sees after scanning the shop’s QR code"
                width={390}
                height={844}
                sizes="230px"
                className="w-full rounded-[1.5rem]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* ── Close ────────────────────────────────────────────────────── */}
      <section className="mx-auto w-full max-w-6xl px-5 py-20 sm:py-28">
        <div className="rounded-3xl bg-ink px-6 py-14 text-center sm:px-14">
          <h2 className="mx-auto max-w-xl font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            {t('close.title')}
          </h2>
          <p className="mx-auto mt-4 max-w-md text-[16px] leading-relaxed text-white/65">
            {t('close.body')}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <a href={appHref('/merchant/login')}>
              <Button variant="brand" size="lg" className="rounded-xl">
                {t('close.startProgram')} <ArrowRight className="size-4" />
              </Button>
            </a>
            <a href={appHref('/join/brew-and-bean')}>
              <Button
                size="lg"
                className="rounded-xl border border-white/25 bg-transparent text-white hover:bg-white/10"
              >
                {t('close.seeCard')}
              </Button>
            </a>
          </div>
        </div>
      </section>

      {/* ── Stay in the loop ─────────────────────────────────────────── */}
      <StayInTheLoop />

      {/* ── Footer ───────────────────────────────────────────────────── */}
      <footer className="border-t border-line/70">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="flex items-center gap-2 font-display font-semibold text-strong">
              <span className="flex size-7 items-center justify-center rounded-md bg-brand-600 text-white">
                <Stamp className="size-3.5" />
              </span>
              Stamposa
            </p>
            <p className="mt-2 text-[13px] text-muted">
              {tf('tagline')}
            </p>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-body">
            <Link href="/guide" className="transition-colors hover:text-strong">
              <BookOpen className="mr-1.5 inline size-3.5" aria-hidden />{tf('guide')}
            </Link>
            <Link href="/pricing" className="transition-colors hover:text-strong">
              <Tag className="mr-1.5 inline size-3.5" aria-hidden />{tf('pricing')}
            </Link>
            <Link href="/blog" className="transition-colors hover:text-strong">
              <Newspaper className="mr-1.5 inline size-3.5" aria-hidden />{tf('blog')}
            </Link>
            <a href={appHref('/merchant/login')} className="transition-colors hover:text-strong">
              <Store className="mr-1.5 inline size-3.5" aria-hidden />{tf('merchantSignIn')}
            </a>
            <a href={appHref('/staff/login')} className="transition-colors hover:text-strong">
              {tf('staffLogin')}
            </a>
            <a href={appHref('/my-cards')} className="transition-colors hover:text-strong">
              {tf('myCards')}
            </a>
          </nav>
        </div>
        <div className="border-t border-line/70">
          <p className="mx-auto w-full max-w-6xl px-5 py-5 text-[12.5px] text-muted">
            {tf('copyright', { year: new Date().getFullYear() })}
          </p>
        </div>
      </footer>
    </div>
  );
}
