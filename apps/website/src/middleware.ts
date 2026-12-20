import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';

import { APP_ORIGIN, isSitePath } from '@stamposa/ui/lib/hosts';
import { routing } from './i18n/routing';

/**
 * This app only knows the informational pages. Anything else — an old link
 * to /merchant/login on stamposa.com, a customer's /card URL typed on the
 * wrong host — is sent to the app host instead of 404ing here.
 *
 * Pages are now locale-prefixed for non-English (/es/pricing, /ar/…), so we
 * strip any leading locale segment before deciding whether a path belongs to
 * this site. next-intl's middleware then handles locale detection/routing.
 *
 * With no APP_ORIGIN configured (a bare `next dev` with no env), the off-site
 * redirect is skipped and next-intl handles everything.
 */
const intlMiddleware = createMiddleware(routing);

const LOCALE_PREFIX = new RegExp(`^/(?:${routing.locales.join('|')})(?=/|$)`);

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const pathWithoutLocale = pathname.replace(LOCALE_PREFIX, '') || '/';

  if (APP_ORIGIN && !isSitePath(pathWithoutLocale)) {
    return NextResponse.redirect(`${APP_ORIGIN}${pathname}${search}`, 307);
  }

  // next-intl handles locale routing. Its `/` → `/<locale>` redirect emits an
  // absolute Location whose host is the container bind address (a Next
  // standalone limitation); the CloudStick nginx vhost rewrites that back to
  // the public origin with `proxy_redirect` (see deploy notes). Keeping this
  // response untouched is deliberate — rewriting the Location here instead
  // breaks Next's internal routing.
  return intlMiddleware(request);
}

export const config = {
  // Skip Next's own assets and static files — only page requests need routing.
  // /version answers here directly so a deploy can be verified per host.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|version|screens/|.*\\.(?:png|jpg|jpeg|svg|ico|webp|txt|xml)$).*)'],
};
