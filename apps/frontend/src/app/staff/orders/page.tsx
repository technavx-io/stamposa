'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { ApiError } from '@/lib/api/client';
import { staffApi } from '@/lib/api/endpoints';
import { staffBoardApi } from '@/lib/api/ordering';
import { staffSession } from '@/lib/auth/session';
import { useStaffIdleLogout } from '@/lib/auth/use-staff-idle-logout';
import { useStoredSession } from '@/lib/auth/use-stored-session';
import { OrderBoard } from '@/components/ordering/order-board';
import { LogoAvatar } from '@/components/ui/logo-avatar';
import { PageLoader } from '@/components/ui/surface';
import { ThemeToggleCompact } from '@stamposa/ui/components/theme-toggle';

export default function StaffOrdersPage() {
  const router = useRouter();
  const { session, ready } = useStoredSession('STAFF');

  const context = useQuery({
    queryKey: ['staff', 'context'],
    queryFn: staffApi.context,
    enabled: !!session,
  });

  useEffect(() => {
    if (ready && !session) router.replace('/staff/login');
  }, [session, ready, router]);

  const authFailed =
    context.isError &&
    context.error instanceof ApiError &&
    (context.error.status === 401 || context.error.status === 403);

  useEffect(() => {
    if (authFailed) {
      staffSession.clear();
      router.replace('/staff/login');
    }
  }, [authFailed, router]);

  useStaffIdleLogout(session);

  if (!session || context.isPending) return <PageLoader label="Opening the order board…" />;
  const business = context.data?.business;

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-10 border-b border-line/80 bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/staff"
              className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-strong"
              aria-label="Back to the staff console"
            >
              <ArrowLeft className="size-4" />
            </Link>
            {business && <LogoAvatar name={business.name} logoUrl={business.logoUrl} size="sm" />}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-strong">Table orders</p>
              <p className="truncate text-xs text-muted">
                {business?.name} · {context.data?.staff.name}
              </p>
            </div>
          </div>
          <ThemeToggleCompact />
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl px-4 py-6">
        <OrderBoard api={staffBoardApi} queryKey="staff" />
      </main>
    </div>
  );
}
