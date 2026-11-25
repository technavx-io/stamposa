'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { CheckCircle2, Gift, Layers, Stamp } from 'lucide-react';
import { siteHref } from '@stamposa/ui/lib/hosts';
import { Button } from '@stamposa/ui/components/button';
import { ApiError } from '@/lib/api/client';
import { merchantApi, publicApi } from '@/lib/api/endpoints';
import type { AuthSession, PlanTier, RedeemPreview, SubscriptionState } from '@/lib/api/types';
import { merchantSession } from '@/lib/auth/session';
import { useStoredSession } from '@/lib/auth/use-stored-session';
import { EmailAuth } from '@/components/auth/email-auth';
import { Field, Input } from '@/components/ui/field';
import { PageLoader, Spinner } from '@/components/ui/surface';

type Step = 'code' | 'auth' | 'business' | 'redeeming' | 'done';

const DRAFT_KEY = 'stamposa.redeem.draft';
const MAX_STACKED_CODES = 3;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const TIER_NAME: Record<PlanTier, string> = {
  FREE: 'Free',
  STARTER: 'Starter',
  GROWTH: 'Growth',
  PRO: 'Pro',
};

/**
 * stamposa.com/redeem → app.stamposa.com/redeem (the site host forwards
 * anything that isn't an informational page). A buyer enters their email and
 * code; we show what the code unlocks, have them create an account or sign in
 * with that email, name their business if it's new, then claim the code.
 */
export default function RedeemPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <RedeemFlow />
    </Suspense>
  );
}

function RedeemFlow() {
  const router = useRouter();
  const params = useSearchParams();
  const { session, ready } = useStoredSession('MERCHANT');

  const [step, setStep] = useState<Step>('code');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<RedeemPreview | null>(null);
  const [businessName, setBusinessName] = useState('');
  const [createdBusiness, setCreatedBusiness] = useState(false);
  const [result, setResult] = useState<SubscriptionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Prefill from ?code=&email= (partner links) or a draft saved before a reload.
  useEffect(() => {
    let draft: { email?: string; code?: string } = {};
    try {
      draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? '{}');
    } catch {
      // Storage blocked — start empty.
    }
    setCode((params.get('code') ?? draft.code ?? '').toUpperCase());
    setEmail(params.get('email') ?? draft.email ?? '');
  }, [params]);

  // A signed-in merchant redeems into their own account.
  const signedInEmail = session?.actor.email ?? null;
  useEffect(() => {
    if (signedInEmail) setEmail(signedInEmail);
  }, [signedInEmail]);

  useEffect(() => {
    try {
      if (step === 'done') sessionStorage.removeItem(DRAFT_KEY);
      else sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ email, code }));
    } catch {
      // ignore
    }
  }, [email, code, step]);

  if (!ready) return <PageLoader />;

  const redeem = async () => {
    setStep('redeeming');
    setError(null);
    try {
      setResult(await merchantApi.redeemCode(code.trim()));
      setStep('done');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not redeem the code. Please try again.');
      setStep('code');
    }
  };

  const afterAuth = async (s: AuthSession | null) => {
    const business = s ? s.business : (await merchantApi.auth.me().catch(() => null))?.business;
    if (business) await redeem();
    else setStep('business');
  };

  const checkCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim();
    const trimmedCode = code.trim();
    if (!EMAIL_RE.test(trimmedEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (trimmedCode.length < 3) {
      setError('Enter the code you received.');
      return;
    }
    setBusy(true);
    try {
      setPreview(await publicApi.checkRedeemCode(trimmedCode));
      if (session) await afterAuth(null);
      else setStep('auth');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not check the code. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const createBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (businessName.trim().length < 2) {
      setError('Give your business a name.');
      return;
    }
    setBusy(true);
    try {
      await merchantApi.createBusiness({ name: businessName.trim() });
      setCreatedBusiness(true);
      await redeem();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create your business.');
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    const refreshToken = merchantSession.get()?.tokens.refreshToken;
    merchantSession.clear();
    if (refreshToken) await merchantApi.auth.logout(refreshToken).catch(() => undefined);
    setEmail('');
  };

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="mx-auto flex h-16 w-full max-w-5xl items-center px-6">
        <Link
          href={siteHref('/')}
          className="flex items-center gap-2 font-semibold tracking-tight text-strong"
        >
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand-600 text-white">
            <Stamp className="size-4" />
          </span>
          Stamposa
        </Link>
      </header>

      <main className="mx-auto w-full max-w-md px-6 pb-16 pt-4 sm:pt-10">
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
          {step === 'code' && (
            <>
              <Gift className="mb-3 size-8 text-brand-600" />
              <h1 className="text-xl font-semibold tracking-tight text-strong">Redeem your code</h1>
              <p className="mt-1 text-sm text-muted">
                Bought Stamposa on AppSumo or got a promo code? Enter it with your email to unlock
                your plan.
              </p>
              <form className="mt-6 space-y-4" onSubmit={checkCode} noValidate>
                <Field label="Email">
                  {(p) => (
                    <Input
                      {...p}
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setError(null);
                      }}
                      placeholder="you@example.com"
                      autoComplete="email"
                      readOnly={!!signedInEmail}
                      autoFocus={!signedInEmail && !email}
                    />
                  )}
                </Field>
                {signedInEmail && (
                  <p className="-mt-2 text-[13px] text-muted">
                    Signed in as {signedInEmail}.{' '}
                    <button
                      type="button"
                      onClick={() => void signOut()}
                      className="font-medium text-brand-600 hover:text-brand-700"
                    >
                      Use a different email
                    </button>
                  </p>
                )}
                <Field label="Code" error={error ?? undefined}>
                  {(p) => (
                    <Input
                      {...p}
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value.toUpperCase());
                        setError(null);
                      }}
                      placeholder="SUMO-XXXX-XXXX-XXXX"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={40}
                      className="font-mono uppercase tracking-wide"
                      autoFocus={!!email && !code}
                    />
                  )}
                </Field>
                <Button type="submit" size="lg" variant="brand" className="w-full" loading={busy}>
                  Continue
                </Button>
              </form>
            </>
          )}

          {step === 'auth' && preview && (
            <>
              <PlanSummary preview={preview} code={code} />
              <p className="mb-4 mt-5 text-sm text-muted">
                Create your Stamposa account to claim it — or sign in if you already have one.
              </p>
              <EmailAuth
                role="MERCHANT"
                allowSignup
                initialEmail={email.trim()}
                initialMode="signup"
                forgotPasswordHref="/merchant/forgot-password"
                onAuthenticated={(s) => void afterAuth(s)}
              />
              <button
                type="button"
                onClick={() => setStep('code')}
                className="mt-4 text-[13px] text-muted hover:text-strong"
              >
                ← Use a different code
              </button>
            </>
          )}

          {step === 'business' && (
            <>
              {preview && <PlanSummary preview={preview} code={code} />}
              <h2 className="mt-5 text-lg font-semibold text-strong">Name your business</h2>
              <p className="mt-1 text-sm text-muted">
                This is what customers see on their loyalty card. You can change it later.
              </p>
              <form className="mt-4 space-y-4" onSubmit={createBusiness} noValidate>
                <Field label="Business name" error={error ?? undefined}>
                  {(p) => (
                    <Input
                      {...p}
                      value={businessName}
                      onChange={(e) => {
                        setBusinessName(e.target.value.slice(0, 80));
                        setError(null);
                      }}
                      placeholder="Brew & Bean Coffee"
                      autoFocus
                    />
                  )}
                </Field>
                <Button type="submit" size="lg" variant="brand" className="w-full" loading={busy}>
                  Unlock my plan
                </Button>
              </form>
            </>
          )}

          {step === 'redeeming' && (
            <div className="flex flex-col items-center gap-3 py-10 text-sm text-muted">
              <Spinner className="size-6" />
              Unlocking your plan…
            </div>
          )}

          {step === 'done' && result && (
            <div className="text-center">
              <CheckCircle2 className="mx-auto size-12 text-emerald-600" />
              <h1 className="mt-3 text-xl font-semibold tracking-tight text-strong">
                {result.effectivePlanName} unlocked
              </h1>
              <p className="mt-1 text-sm text-muted">{grantLine(result)}</p>
              {result.interval === 'LIFETIME' && preview?.stackable && (
                <p className="mt-3 rounded-lg bg-canvas px-3 py-2 text-[13px] text-muted">
                  Have another code? Redeem it here to raise your plan — up to {MAX_STACKED_CODES}{' '}
                  codes stack.
                </p>
              )}
              <Button
                size="lg"
                variant="brand"
                className="mt-6 w-full"
                onClick={() =>
                  router.replace(createdBusiness ? '/merchant/onboarding' : '/merchant/dashboard')
                }
              >
                {createdBusiness ? 'Set up your loyalty card' : 'Go to your dashboard'}
              </Button>
              {preview?.stackable && (
                <button
                  type="button"
                  onClick={() => {
                    setCode('');
                    setPreview(null);
                    setResult(null);
                    setStep('code');
                  }}
                  className="mt-3 text-[13px] font-medium text-brand-600 hover:text-brand-700"
                >
                  Redeem another code
                </button>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function PlanSummary({ preview, code }: { preview: RedeemPreview; code: string }) {
  const plan = TIER_NAME[preview.tier];
  return (
    <div className="flex items-start gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4 dark:border-brand-500/30 dark:bg-brand-500/10">
      {preview.stackable ? (
        <Layers className="mt-0.5 size-5 shrink-0 text-brand-600" />
      ) : (
        <Gift className="mt-0.5 size-5 shrink-0 text-brand-600" />
      )}
      <div className="min-w-0">
        <p className="text-sm font-semibold text-strong">
          {preview.kind === 'LIFETIME_DEAL'
            ? `Stamposa ${plan} — lifetime access`
            : preview.freeMonths === null
              ? `Stamposa ${plan} — lifetime access`
              : `Stamposa ${plan} free for ${preview.freeMonths} month${preview.freeMonths === 1 ? '' : 's'}`}
        </p>
        <p className="mt-0.5 text-[13px] text-muted">
          {preview.stackable
            ? 'Stack codes to go higher: 2 codes unlock Growth, 3 unlock Pro.'
            : 'No card needed — the plan starts as soon as you claim it.'}
        </p>
        <p className="mt-1 truncate font-mono text-[12px] text-muted">
          {code.trim().toUpperCase()}
        </p>
      </div>
    </div>
  );
}

function grantLine(s: SubscriptionState): string {
  if (
    s.interval === 'LIFETIME' ||
    (s.status === 'ACTIVE' && !s.currentPeriodEnd && !s.trialEndsAt)
  ) {
    return 'Yours for life — no renewals, no card on file.';
  }
  if (s.trialEndsAt) {
    const until = new Date(s.trialEndsAt).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return `Free until ${until}.`;
  }
  return 'Your plan is active.';
}
