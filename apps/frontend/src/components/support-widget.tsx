'use client';

import Script from 'next/script';
import { usePathname } from 'next/navigation';

/**
 * Stamposa's own support chat. Left off pages where its auto-opening popup
 * covers the one button that matters on a phone: guest table ordering (where
 * a diner would also take it for a way to message the restaurant) and code
 * redemption.
 */
const HIDDEN_ON = ['/t/', '/redeem'];

export function SupportWidget() {
  const pathname = usePathname();
  if (pathname && HIDDEN_ON.some((p) => pathname.startsWith(p))) return null;
  return (
    <Script
      src="https://dash.araraa.com/widget.js"
      data-key="wgt_A9LaWwIIQpNKmnU9"
      strategy="afterInteractive"
    />
  );
}
