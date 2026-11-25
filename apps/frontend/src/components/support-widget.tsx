'use client';

import Script from 'next/script';
import { usePathname } from 'next/navigation';

/**
 * Stamposa's own support chat. Left off the guest table-ordering pages: a
 * diner there would take it for a way to message the restaurant, and it
 * covers the order button.
 */
export function SupportWidget() {
  const pathname = usePathname();
  if (pathname?.startsWith('/t/')) return null;
  return (
    <Script
      src="https://dash.araraa.com/widget.js"
      data-key="wgt_A9LaWwIIQpNKmnU9"
      strategy="afterInteractive"
    />
  );
}
