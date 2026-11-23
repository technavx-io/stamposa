'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { staffApi } from '@/lib/api/endpoints';
import { staffSession, type StoredSession } from './session';

/**
 * Bug #N2: shared iPad at the counter should not stay signed in indefinitely.
 * After 15 min of no user interaction we clear the session and bounce to the
 * login screen with a security toast — mousemove/keydown/touchstart/scroll all
 * reset the timer, so an active shift never trips it.
 */
export const STAFF_IDLE_MS = 15 * 60 * 1000;

export function useStaffIdleLogout(session: StoredSession | null) {
  const router = useRouter();

  useEffect(() => {
    if (!session) return;
    let timer: ReturnType<typeof setTimeout>;
    const signOutForIdle = () => {
      const refreshToken = staffSession.get()?.tokens.refreshToken;
      staffSession.clear();
      if (refreshToken) {
        // Fire-and-forget — the local session is already cleared, and we
        // don't want a slow network to keep the previous shift signed in.
        void staffApi.auth.logout(refreshToken).catch(() => undefined);
      }
      toast.info('Signed out for security — tap to sign back in.');
      router.replace('/staff/login');
    };
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(signOutForIdle, STAFF_IDLE_MS);
    };
    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [session, router]);
}
