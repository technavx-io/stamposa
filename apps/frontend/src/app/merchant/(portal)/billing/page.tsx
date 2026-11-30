'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, CalendarClock, Gift, Sparkles } from 'lucide-react';
import type { Plan, SubscriptionState, SubscriptionStatus } from '@/lib/api/types';
import { merchantApi, publicApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/client';
import { formatDate } from '@stamposa/ui/lib/utils';
import { PageHeader } from '@/components/layout/page-header';
import { PlanGrid, type Interval } from '@stamposa/ui/components/plan-grid';
import { Button } from '@stamposa/ui/components/button';
import { Input } from '@/components/ui/field';
import { Badge, Panel, Spinner } from '@/components/ui/surface';
import { LoadError } from '@/components/ui/load-error';

/** Fallback sales inbox shown only when online checkout isn't configured yet. */
const BILLING_EMAIL = 'hello@stamposa.com';

type PaidTier = 'STARTER' | 'GROWTH' | 'PRO';

const statusTone: Record<SubscriptionStatus, 'brand' | 'green' | 'amber' | 'red' | 'zinc'> = {
  ACTIVE: 'green',
  TRIALING: 'brand', // reads as a positive, on-plan state
  PAST_DUE: 'red',
  CANCELED: 'amber',
  EXPIRED: 'zinc',
};

const statusLabel: Record<SubscriptionStatus, string> = {
  ACTIVE: 'Active',
  TRIALING: 'Free trial',
  PAST_DUE: 'Payment due',
  CANCELED: 'Cancels soon',
  EXPIRED: 'Expired',
};

export default function BillingPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const params = useSearchParams();

  const sub = useQuery({
    queryKey: ['merchant', 'subscription'],
    queryFn: merchantApi.subscription,
  });
  const plans = useQuery({
    queryKey: ['public', 'plans'],
    queryFn: publicApi.plans,
    staleTime: 60 * 60 * 1000,
  });

  const checkout = useMutation({
    mutationFn: (v: { tier: PaidTier; interval: Interval }) => merchantApi.subscriptionCheckout(v),
    onSuccess: ({ checkoutUrl }) => {
      // Hand the merchant to Dodo's hosted checkout; the plan flips on webhook.
      window.location.href = checkoutUrl;
    },
    onError: () =>
      toast.error(`Couldn't start checkout. Please try again or email ${BILLING_EMAIL}.`),
  });

  const cancel = useMutation({
    mutationFn: merchantApi.cancelSubscription,
    onSuccess: async () => {
      toast.success('Your plan will end when the current period closes.');
      await qc.invalidateQueries({ queryKey: ['merchant', 'subscription'] });
    },
    onError: () => toast.error("Couldn't cancel the plan. Please try again."),
  });

  const redeem = useMutation({
    mutationFn: (code: string) => merchantApi.redeemCode(code),
    onSuccess: async (state) => {
      toast.success(
        state.interval === 'LIFETIME'
          ? `Code applied. You're on ${state.effectivePlanName} for life.`
          : 'Code applied — your free plan is active!',
      );
      await qc.invalidateQueries({ queryKey: ['merchant', 'subscription'] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiError ? e.message : "That code couldn't be applied."),
  });

  // Returning from Dodo checkout. Dodo drops the merchant back at our
  // `?checkout=return` marker on BOTH success and cancel/failure, so we
  // don't trust the URL — we refetch the subscription and decide from
  // its actual state. The ref guard makes this fire exactly once per
  // page load; we deliberately do NOT wire cancellation to the effect
  // cleanup because clearing the URL flips `params` right away and the
  // cleanup would then race with the fetch — the earlier version of this
  // code dismissed the loading toast that way and left the merchant with
  // no visible feedback at all (the "blank screen" report from 0.13.4).
  const returnHandled = useRef(false);
  useEffect(() => {
    if (params.get('checkout') !== 'return') return;
    if (returnHandled.current) return;
    returnHandled.current = true;
    router.replace('/merchant/billing');

    (async () => {
      // Give Dodo's webhook ~1.5s to update the subscription row before we read.
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const fresh = await merchantApi.subscription();
        qc.setQueryData(['merchant', 'subscription'], fresh);
        const paidActive = fresh.status === 'ACTIVE' && fresh.effectiveTier !== 'FREE';
        if (paidActive) {
          toast.success('Payment received — your new plan is active.');
          return;
        }
        if (fresh.status === 'PAST_DUE') {
          toast.error(
            `Your payment didn't go through. Try again with a different card, or email ${BILLING_EMAIL} if you were charged.`,
            { duration: 9000 },
          );
          return;
        }
        // Any other state (still TRIALING, FREE, EXPIRED, CANCELED) after a
        // Dodo redirect means the paid plan did not activate.
        toast.error(
          `Your payment didn't complete. Please try again, or email ${BILLING_EMAIL} if the amount was charged.`,
          { duration: 9000 },
        );
      } catch {
        toast.error(
          "Couldn't confirm your payment. Please refresh in a moment or try again.",
        );
      }
    })();
  }, [params, qc, router]);

  // Auto-checkout: when the merchant arrives from the marketing pricing page
  // (`/merchant/billing?tier=GROWTH&interval=MONTHLY`), skip the Choose-plan
  // step and hand them straight to Dodo. Guarded so it fires once per URL,
  // and skips if they already hold the requested plan.
  const autoCheckoutFired = useRef(false);
  useEffect(() => {
    if (autoCheckoutFired.current) return;
    if (checkout.isPending) return;
    if (!sub.data?.billingEnabled) return;
    const tierParam = params.get('tier');
    const intervalParam = params.get('interval');
    if (!tierParam || !intervalParam) return;
    if (!['STARTER', 'GROWTH', 'PRO'].includes(tierParam)) return;
    if (!['MONTHLY', 'YEARLY'].includes(intervalParam)) return;
    if (tierParam === sub.data.effectiveTier) return;
    autoCheckoutFired.current = true;
    checkout.mutate({ tier: tierParam as PaidTier, interval: intervalParam as Interval });
  }, [params, sub.data, checkout]);

  const onCancel = () => {
    if (window.confirm('Cancel your paid plan? You keep access until the current period ends.')) {
      cancel.mutate();
    }
  };

  return (
    <div>
      <PageHeader
        title="Plan &amp; billing"
        description="Your current plan and everything Stamposa offers as you grow."
      />

      {sub.isError ? (
        <LoadError
          title="Couldn't load your plan"
          error={sub.error}
          onRetry={() => void sub.refetch()}
        />
      ) : sub.isPending ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : (
        <CurrentPlanCard
          sub={sub.data}
          plan={plans.data?.find((p) => p.tier === sub.data.effectiveTier)}
        />
      )}

      {sub.data && (
        <PromoRedeemCard
          onRedeem={(code) => redeem.mutate(code)}
          pending={redeem.isPending}
        />
      )}

      {plans.isError ? (
        <div className="mt-8">
          <LoadError
            title="Couldn't load plans"
            error={plans.error}
            onRetry={() => void plans.refetch()}
          />
        </div>
      ) : plans.isPending ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : (
        <section id="all-plans" className="mt-10 scroll-mt-6">
          <h2 className="mb-6 text-lg font-semibold text-strong">All plans</h2>
          <PlanGrid
            plans={plans.data}
            currentTier={sub.data?.effectiveTier}
            defaultInterval={sub.data?.interval === 'YEARLY' ? 'YEARLY' : 'MONTHLY'}
            renderCta={(plan, interval) => (
              <PlanCta
                plan={plan}
                interval={interval}
                sub={sub.data}
                onCheckout={(tier) => checkout.mutate({ tier, interval })}
                checkoutPendingTier={checkout.isPending ? checkout.variables?.tier : undefined}
                onCancel={onCancel}
                cancelPending={cancel.isPending}
              />
            )}
          />
          <p className="mt-6 text-center text-[13px] text-muted">
            {sub.data?.billingEnabled
              ? 'Prices exclude tax; the exact tax for your location is shown at checkout. Yearly billing gives you two months free.'
              : `Online payments aren't switched on yet — email ${BILLING_EMAIL} to change your plan.`}
          </p>
        </section>
      )}
    </div>
  );
}

function PromoRedeemCard({
  onRedeem,
  pending,
}: {
  onRedeem: (code: string) => void;
  pending: boolean;
}) {
  const [code, setCode] = useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim();
    if (c) onRedeem(c);
  };
  return (
    <Panel className="mt-4 p-5">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <label htmlFor="promo" className="flex items-center gap-1.5 text-[13px] font-medium text-strong">
            <Gift className="size-4 text-brand-600" />
            Have a promo or AppSumo code?
          </label>
          <p className="mt-0.5 text-[12.5px] text-muted">
            Partner codes unlock a plan. AppSumo codes stack: 1 for Starter, 2 for Growth, 3 for Pro.
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <Input
            id="promo"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ENTER CODE"
            autoCapitalize="characters"
            className="w-full font-mono uppercase tracking-wide sm:w-48"
          />
          <Button type="submit" variant="secondary" disabled={pending || !code.trim()}>
            {pending ? 'Applying…' : 'Redeem'}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

/** "Unlimited" for null, otherwise the number with a singular/plural noun. */
function quantity(n: number | null, one: string, many: string): string {
  if (n === null) return `Unlimited ${many}`;
  return `${n} ${n === 1 ? one : many}`;
}

/** The headline allowances of a plan, shown under the current plan name. */
function planAllowances(plan: Plan): string[] {
  const l = plan.limits;
  const analytics =
    l.analyticsHistoryDays === null
      ? 'Full analytics history'
      : l.analyticsHistoryDays <= 1
        ? "Today's analytics"
        : `${l.analyticsHistoryDays}-day analytics history`;
  return [
    quantity(l.maxManagers, 'manager', 'managers'),
    quantity(l.staffDevices, 'staff device', 'staff devices'),
    quantity(l.liveCampaigns, 'live campaign', 'live campaigns'),
    analytics,
    l.badgeRemoved ? 'No "Powered by Stamposa" badge' : '"Powered by Stamposa" badge shown',
  ];
}

function CurrentPlanCard({ sub, plan }: { sub: SubscriptionState; plan?: Plan }) {
  const trialing = sub.status === 'TRIALING';
  const lifetime = sub.interval === 'LIFETIME';
  const showRenewal =
    !lifetime && sub.currentPeriodEnd && (sub.status === 'ACTIVE' || sub.status === 'PAST_DUE');

  // A lifetime plan moves up by stacking codes, not by checkout.
  const scrollToPlans = () =>
    document
      .getElementById(lifetime ? 'promo' : 'all-plans')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  return (
    <Panel className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-muted">Current plan</p>
          <div className="mt-1 flex items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight text-strong">
              {sub.effectivePlanName}
            </h2>
            <Badge tone={statusTone[sub.status]}>
              {lifetime && sub.status === 'ACTIVE' ? 'Lifetime' : statusLabel[sub.status]}
            </Badge>
          </div>
        </div>
        {sub.effectiveTier !== 'PRO' && (
          <Button variant="brand" size="sm" onClick={scrollToPlans} className="shrink-0">
            <Sparkles className="size-4" />
            Upgrade
          </Button>
        )}
      </div>

      {plan && (
        <div className="mt-5 border-t border-line-soft pt-4">
          <p className="text-[13px] font-medium text-muted">What your plan includes</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {planAllowances(plan).map((item) => (
              <li
                key={item}
                className="rounded-full border border-line-soft bg-canvas/60 px-2.5 py-1 text-[12.5px] text-body"
              >
                {item}
              </li>
            ))}
          </ul>
          {plan.limits.maxManagers !== 0 && (
            <p className="mt-2 text-[12.5px] text-muted">
              Assign managers in Staff: add a member with the Manager role, or use &ldquo;Make
              manager&rdquo; on an existing one.
            </p>
          )}
        </div>
      )}

      {lifetime && sub.status === 'ACTIVE' && (
        <div className="mt-5 border-t border-line-soft pt-4 text-[13.5px]">
          <p className="flex items-center gap-2 text-body">
            <Gift className="size-4 shrink-0 text-brand-600" />
            {sub.effectiveTier === 'PRO'
              ? 'Lifetime plan from AppSumo. No renewals, no charges.'
              : 'Lifetime plan from AppSumo. Redeem another code below to move up a plan.'}
          </p>
        </div>
      )}

      {(trialing || showRenewal || sub.cancelAtPeriodEnd) && (
        <div className="mt-5 space-y-2 border-t border-line-soft pt-4 text-[13.5px]">
          {trialing && sub.trialEndsAt && (
            <p className="flex items-center gap-2 text-body">
              <CalendarClock className="size-4 shrink-0 text-brand-600" />
              {sub.trialDaysLeft != null && sub.trialDaysLeft > 0 ? (
                <>
                  <strong className="font-medium text-strong">
                    {sub.trialDaysLeft} {sub.trialDaysLeft === 1 ? 'day' : 'days'} left
                  </strong>{' '}
                  in your free trial — ends {formatDate(sub.trialEndsAt)}.
                </>
              ) : (
                <>Your free trial ends {formatDate(sub.trialEndsAt)}.</>
              )}
            </p>
          )}
          {showRenewal && sub.currentPeriodEnd && !sub.cancelAtPeriodEnd && (
            <p className="flex items-center gap-2 text-body">
              <CalendarClock className="size-4 shrink-0 text-muted" />
              Renews {formatDate(sub.currentPeriodEnd)} · billed{' '}
              {sub.interval === 'YEARLY' ? 'yearly' : 'monthly'}.
            </p>
          )}
          {sub.cancelAtPeriodEnd && sub.currentPeriodEnd && (
            <p className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
              <AlertTriangle className="size-4 shrink-0" />
              Your plan ends {formatDate(sub.currentPeriodEnd)} and won&apos;t renew.
            </p>
          )}
          {sub.status === 'PAST_DUE' && (
            <p className="flex items-center gap-2 text-red-700 dark:text-red-300">
              <AlertTriangle className="size-4 shrink-0" />
              We couldn&apos;t take your last payment. Update it to keep your plan features.
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}

function PlanCta({
  plan,
  interval,
  sub,
  onCheckout,
  checkoutPendingTier,
  onCancel,
  cancelPending,
}: {
  plan: Plan;
  interval: Interval;
  sub?: SubscriptionState;
  onCheckout: (tier: PaidTier) => void;
  checkoutPendingTier?: PaidTier;
  onCancel: () => void;
  cancelPending: boolean;
}) {
  // The current plan renders its own "Current plan" badge inside PlanGrid.
  if (sub && plan.tier === sub.effectiveTier) return null;

  // Lifetime (AppSumo) plans have no checkout or cancel: higher tiers are
  // reached by stacking codes, lower ones don't apply.
  if (sub?.interval === 'LIFETIME' && sub.status === 'ACTIVE') {
    const more = tierRank(plan.tier) - tierRank(sub.effectiveTier);
    if (more <= 0) return null;
    return (
      <p className="text-center text-[13px] text-muted">
        Redeem {more} more AppSumo {more === 1 ? 'code' : 'codes'}
      </p>
    );
  }

  // Billing not configured yet → keep a working "contact us" path.
  if (sub && !sub.billingEnabled) {
    const subject = `Switch my Stamposa plan to ${plan.name} (${interval.toLowerCase()})`;
    return (
      <a href={`mailto:${BILLING_EMAIL}?subject=${encodeURIComponent(subject)}`} className="block">
        <Button variant={plan.recommended ? 'brand' : 'secondary'} className="w-full">
          {plan.tier === 'FREE' ? 'Contact us to downgrade' : `Contact us for ${plan.name}`}
        </Button>
      </a>
    );
  }

  // Downgrade to Free = cancel the paid subscription at period end.
  if (plan.tier === 'FREE') {
    return (
      <Button variant="secondary" className="w-full" onClick={onCancel} disabled={cancelPending}>
        {cancelPending ? 'Cancelling…' : 'Cancel paid plan'}
      </Button>
    );
  }

  const pending = checkoutPendingTier === plan.tier;
  const rank = tierRank(plan.tier) - tierRank(sub?.effectiveTier ?? 'FREE');
  const verb = rank >= 0 ? 'Switch to' : 'Change to';

  return (
    <Button
      variant={plan.recommended ? 'brand' : 'secondary'}
      className="w-full"
      onClick={() => onCheckout(plan.tier as PaidTier)}
      disabled={pending}
    >
      {pending ? 'Redirecting…' : `${verb} ${plan.name}`}
    </Button>
  );
}

function tierRank(tier: Plan['tier']): number {
  return { FREE: 0, STARTER: 1, GROWTH: 2, PRO: 3 }[tier];
}
