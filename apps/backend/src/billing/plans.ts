import { PlanTier } from '@prisma/client';

/**
 * The plan catalog — the single source of truth for pricing, limits and
 * features. Only the PlanTier identity is stored per tenant, so changing a
 * price or a limit here never needs a migration.
 *
 * Prices are in cents (USD minor units) to keep money integer-exact. Yearly is
 * two months free. A `null` limit means unlimited. Pricing decided 2026-09-10
 * (competitor scan): Free $0 · Starter $19 · Growth $39 · Pro $69 — positioned
 * 30–45% below the market median at every tier (Loopy $25/$69/$95, Stampioo
 * $32/$54/$108, Stamp Me $49/$79/$199).
 */

/** A quantity limit; null means unlimited. */
export type Limit = number | null;

export interface PlanLimits {
  /** Concurrent staff scanner devices/accounts. */
  staffDevices: number;
  /** Active staff members holding the MANAGER role. null = unlimited. */
  maxManagers: Limit;
  /**
   * Live (non-archived) campaigns at once. Every plan is 1 for now: the join,
   * stamping and dashboard flows all run on a single campaign (see
   * CampaignsService.create). Raise this only once multi-campaign ships.
   */
  liveCampaigns: Limit;
  /** Enrolled customers (members). */
  customers: Limit;
  /** Wallet push broadcasts per calendar month (0 = feature off). */
  broadcastsPerMonth: Limit;
  /** Days of analytics history; 1 = today only. The Analytics page tops out at 90 days. */
  analyticsHistoryDays: Limit;
  /** Card colour / image / emoji customization. */
  cardCustomization: boolean;
  /** CSV exports. */
  csvExport: boolean;
  /** Hide the "Powered by Stamposa" badge on the customer card. */
  badgeRemoved: boolean;
  /**
   * White-label: show the merchant's own brand name (and hide Stamposa) across
   * the customer-facing surfaces — card, join page, titles. A superset of
   * badgeRemoved. Tier gating (PRO only for now) is a pricing decision.
   */
  whiteLabel: boolean;
}

export interface Plan {
  tier: PlanTier;
  name: string;
  tagline: string;
  /** Price in cents (USD minor units), keyed by billing interval. */
  price: { monthly: number; yearly: number };
  limits: PlanLimits;
  /** Human-readable feature bullets for the pricing page. */
  features: string[];
  /** Features listed but not yet shipped (shown as "coming soon"). */
  comingSoon: string[];
  /** The one plan highlighted on the pricing page. */
  recommended: boolean;
}

const DOLLAR = 100; // cents per dollar

export const PLANS: Record<PlanTier, Plan> = {
  FREE: {
    tier: 'FREE',
    name: 'Free',
    tagline: 'Get your loyalty card live at no cost.',
    price: { monthly: 0, yearly: 0 },
    limits: {
      staffDevices: 1,
      maxManagers: 0,
      liveCampaigns: 1,
      customers: 100,
      broadcastsPerMonth: 0,
      analyticsHistoryDays: 1,
      cardCustomization: false,
      csvExport: false,
      badgeRemoved: false,
      whiteLabel: false,
    },
    features: [
      'Digital stamp card',
      'Apple & Google Wallet',
      'Menu & info page',
      '1 staff device',
      'Up to 100 customers',
    ],
    comingSoon: [],
    recommended: false,
  },
  STARTER: {
    tier: 'STARTER',
    name: 'Starter',
    tagline: 'For a single outlet finding its regulars.',
    price: { monthly: 19 * DOLLAR, yearly: 190 * DOLLAR },
    limits: {
      staffDevices: 2,
      maxManagers: 1,
      liveCampaigns: 1,
      customers: null,
      broadcastsPerMonth: 2,
      analyticsHistoryDays: 7,
      cardCustomization: false,
      csvExport: true,
      badgeRemoved: false,
      whiteLabel: false,
    },
    features: [
      'Everything in Free',
      'Unlimited customers',
      '2 wallet broadcasts / month',
      '2 staff devices',
      '1 manager',
      'CSV export',
      '7-day analytics',
    ],
    comingSoon: [],
    recommended: false,
  },
  GROWTH: {
    tier: 'GROWTH',
    name: 'Growth',
    tagline: 'For a growing brand that markets to its customers.',
    price: { monthly: 39 * DOLLAR, yearly: 390 * DOLLAR },
    limits: {
      staffDevices: 5,
      maxManagers: 3,
      liveCampaigns: 1,
      customers: null,
      broadcastsPerMonth: 30,
      analyticsHistoryDays: 90,
      cardCustomization: true,
      csvExport: true,
      badgeRemoved: true,
      whiteLabel: false,
    },
    features: [
      'Everything in Starter',
      '30 wallet broadcasts / month',
      '5 staff devices',
      'Up to 3 managers',
      'Custom card look & image',
      '90-day analytics history',
      'No "Powered by Stamposa" badge',
    ],
    comingSoon: [],
    recommended: true,
  },
  PRO: {
    tier: 'PRO',
    name: 'Pro',
    tagline: 'For established outlets that want it all.',
    price: { monthly: 69 * DOLLAR, yearly: 690 * DOLLAR },
    limits: {
      staffDevices: 15,
      maxManagers: null,
      liveCampaigns: 1,
      customers: null,
      broadcastsPerMonth: null,
      analyticsHistoryDays: 90,
      cardCustomization: true,
      csvExport: true,
      badgeRemoved: true,
      whiteLabel: true,
    },
    features: [
      'Everything in Growth',
      'Unlimited wallet broadcasts',
      '15 staff devices',
      'Unlimited managers',
      'White-label — your brand, not ours',
    ],
    comingSoon: [],
    recommended: false,
  },
};

/** How many days the free trial lasts, and which plan it grants. */
export const TRIAL_DAYS = 30;
export const TRIAL_PLAN: PlanTier = 'GROWTH';

export const ALL_PLANS: Plan[] = [PLANS.FREE, PLANS.STARTER, PLANS.GROWTH, PLANS.PRO];

export function planFor(tier: PlanTier): Plan {
  return PLANS[tier];
}
