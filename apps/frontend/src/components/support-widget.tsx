'use client';

import Script from 'next/script';
import { usePathname } from 'next/navigation';

/**
 * Stamposa's own support chat, for merchants, staff and admins. Left off every
 * page a merchant's CUSTOMERS see (join, menu & info, their card, guest table
 * ordering): its auto-opening popup covers the one button that matters on a
 * phone, a customer takes it for a way to message the shop, and it is
 * Stamposa branding on pages paid plans promise are badge-free. Also off code
 * redemption.
 */
const HIDDEN_ON = ['/t/', '/redeem', '/join/', '/b/', '/card/', '/my-cards'];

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
