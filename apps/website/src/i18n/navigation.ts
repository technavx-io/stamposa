import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

/**
 * Locale-aware navigation helpers. Use these `Link`/`useRouter`/`usePathname`
 * instead of the ones from `next/link` and `next/navigation` so internal links
 * keep the active locale prefix automatically.
 */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
