import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import Script from 'next/script';
import { Bricolage_Grotesque, IBM_Plex_Mono, Inter } from 'next/font/google';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Monitoring } from '@stamposa/ui/components/monitoring';
import { ThemeProvider, themeScript } from '@stamposa/ui/lib/theme';
import { RTL_LOCALES, routing, type Locale } from '@/i18n/routing';
import '../globals.css';

/*
 * Fonts are declared per app because next/font must run inside the app that
 * serves them. The three CSS variables match what the shared theme expects.
 * These carry Latin glyphs; non-Latin scripts (Arabic, Devanagari, CJK) fall
 * back to the system UI font via the theme's font stack.
 */
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

/** Display face — used only for headlines, so it stays characterful. */
const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

/** Utility face for codes, eyebrows and data labels. */
const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono-brand',
  display: 'swap',
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'meta' });
  return {
    title: { default: t('title'), template: '%s · Stamposa' },
    description: t('description'),
    metadataBase: new URL('https://stamposa.com'),
    openGraph: {
      title: t('ogTitle'),
      description: t('ogDescription'),
      url: 'https://stamposa.com',
      siteName: 'Stamposa',
      type: 'website',
    },
  };
}

export const viewport: Viewport = {
  themeColor: '#4f46e5',
  width: 'device-width',
  initialScale: 1,
};

/**
 * The marketing site has no signed-in state and makes no client-side API
 * calls, so there is no query client or toaster here — just theme and error
 * monitoring. This is the root layout (all pages live under [locale]).
 */
export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  // Enables static rendering for this locale.
  setRequestLocale(locale);

  const dir = RTL_LOCALES.includes(locale as Locale) ? 'rtl' : 'ltr';

  return (
    <html
      lang={locale}
      dir={dir}
      className={`${inter.variable} ${bricolage.variable} ${plexMono.variable}`}
    >
      <head>
        {/* Set the theme before first paint so dark-mode users never see
            a white flash on load. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh bg-canvas text-body">
        <ThemeProvider>
          <NextIntlClientProvider>
            <Monitoring />
            {children}
          </NextIntlClientProvider>
        </ThemeProvider>
        <Script
          src="https://dash.araraa.com/widget.js"
          data-key="wgt_A9LaWwIIQpNKmnU9"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
