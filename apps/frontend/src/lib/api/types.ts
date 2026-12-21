/**
 * API contract types.
 *
 * Historically hand-maintained to mirror the NestJS response DTOs
 * (apps/backend/src/[module]/dto). The interfaces below are still the
 * source of truth for the frontend today — but new code should prefer the
 * generated schema, which cannot drift:
 *
 *   import type { ApiSchemas } from '@stamposa/api-client';
 *   type BusinessFromApi = ApiSchemas['BusinessDto'];
 *
 * Regenerate the schema after any backend DTO change:
 *   npm run api-client:generate   (from repo root)
 *
 * Migration plan: replace each hand-maintained interface below with an
 * alias to its generated counterpart, one screen at a time. Once every
 * consumer has moved over, delete the hand-maintained version and rename
 * the alias to the canonical short name.
 */
export type { ApiSchemas } from '@stamposa/api-client';

export type ActorRole = 'MERCHANT' | 'STAFF' | 'CUSTOMER';
export type CampaignStatus = 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
export type StampIssuerType = 'STAFF' | 'MERCHANT' | 'ADJUSTMENT';
export type RedemptionStatus = 'PENDING' | 'REDEEMED' | 'VOID' | 'EXPIRED';
export type StaffRole = 'STAFF' | 'MANAGER';

/**
 * Every error response carries both the legacy Stamposa envelope AND the
 * RFC 7807 "Problem Details" fields. New code should read `title`, `detail`,
 * `status`, `instance`, `type`. The legacy `code`, `message`, `statusCode`,
 * `path` remain populated during the transition and will be dropped once
 * every consumer has migrated (task 2.6 follow-up).
 */
export interface ApiErrorBody {
  // RFC 7807 canonical fields.
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  // Legacy Stamposa envelope (still populated by the backend today).
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  retryAfterSec?: number;
  requestId?: string;
  path: string;
  timestamp: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// ── Auth ────────────────────────────────────────────────────────────────

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresInSec: number;
}

export interface SessionActor {
  id: string;
  role: ActorRole;
  name: string | null;
  email: string | null;
  phone: string | null;
}

export interface AuthSession {
  tokens: Tokens;
  actor: SessionActor;
  business: Business | null;
}

export interface OtpRequested {
  expiresInSec: number;
  resendInSec: number;
  devCode?: string;
}

export interface EmailVerificationRequested {
  verificationRequired: true;
  email: string;
  expiresInSec: number;
  resendInSec: number;
  devCode?: string;
}

export interface AuthResult {
  status: 'AUTHENTICATED' | 'REGISTRATION_REQUIRED';
  session: AuthSession | null;
  registrationToken: string | null;
}

export interface ImpersonationInfo {
  sessionId: string;
  adminLabel: string;
  expiresAt: string;
}

export interface Me {
  role: ActorRole;
  actor: SessionActor;
  business: Business | null;
  /** Set when this session is an admin impersonating the merchant. */
  impersonation?: ImpersonationInfo | null;
}

// ── Business / campaigns / staff ────────────────────────────────────────

export interface Business {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  googleReviewUrl: string | null;
  /** Guests can order from table QR codes. */
  orderingEnabled: boolean;
  joinUrl: string;
  /** White-label brand name (effective only on white-label plans). */
  brandName: string | null;
  brandColor: string | null;
  stampIcon: string | null;
  rewardIcon: string | null;
  cardImageUrl: string | null;
  cardImageTint: boolean;
  category: string | null;
  timezone: string;
  consentText: string | null;
  notifyDailySummary: boolean;
  notifyWeeklyDigest: boolean;
  notifyStaffInactive: boolean;
  suspended: boolean;
  createdAt: string;
}

export interface Campaign {
  id: string;
  name: string;
  description: string | null;
  stampsRequired: number;
  reward: string;
  status: CampaignStatus;
  dailyStampCap: number | null;
  /** Merchant-set cooldown between stamps for the same customer (bug #10). Null on legacy campaigns. */
  stampCooldownMinutes: number | null;
  /** Days a reward voucher stays valid. Null = never expires. */
  rewardExpiryDays: number | null;
  terms: string | null;
  cardColor: string | null;
  stampIcon: string | null;
  rewardIcon: string | null;
  cardImageUrl: string | null;
  cardImageTint: boolean;
  memberCount: number;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string | null;
  role: StaffRole;
  isActive: boolean;
  stampsIssued: number;
  createdAt: string;
}

export interface QrInfo {
  joinUrl: string;
  qrDataUrl: string;
}

// ── Loyalty (cards, memberships, stamps) ────────────────────────────────

export interface CardBusiness {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  address: string | null;
  brandColor: string | null;
  googleReviewUrl: string | null;
}

export interface CardCampaign {
  id: string;
  name: string;
  description: string | null;
  stampsRequired: number;
  reward: string;
  status: CampaignStatus;
}

export interface StampEntry {
  id: string;
  createdAt: string;
  delta: number;
  reason: string | null;
  completedCard: boolean;
  issuerType: StampIssuerType;
  issuerName: string;
}

/** A reward voucher: earned by completing a card, handed over at the counter. */
export interface RedemptionSummary {
  id: string;
  code: string;
  formattedCode: string;
  rewardText: string;
  earnedAt: string;
  /** When the voucher expires. Null = never expires. */
  expiresAt: string | null;
}

export interface RedemptionRow extends RedemptionSummary {
  status: RedemptionStatus;
  redeemedAt: string | null;
  redeemedBy: string | null;
  voidedAt: string | null;
  membershipId: string;
  customer: CustomerSummary;
  customerCode: string;
}

/** Resolved card look (campaign override → business default → built-in). */
export interface CardStyle {
  color: string;
  stampIcon: string | null;
  rewardIcon: string | null;
  cardImageUrl: string | null;
  imageTinted: boolean;
}

export interface Card {
  id: string;
  code: string;
  formattedCode: string;
  stampCount: number;
  completedCount: number;
  totalStamps: number;
  lastStampAt: string | null;
  joinedAt: string;
  pendingRewards: RedemptionSummary[];
  redeemedCount: number;
  business: CardBusiness;
  campaign: CardCampaign;
  style: CardStyle;
}

export interface CardDetail extends Card {
  recentStamps: StampEntry[];
  /** False when the business's plan removes the "Powered by Stamposa" badge. */
  showPoweredBy: boolean;
  /** White-label brand name to show instead of "Stamposa"; null = use Stamposa. */
  brandName: string | null;
}

export interface JoinResult {
  card: Card;
  alreadyMember: boolean;
}

export interface CustomerSummary {
  id: string;
  name: string | null;
  /** A customer has a phone OR an email — exactly one is guaranteed. */
  phone: string | null;
  email: string | null;
  /** Whichever identity they have, ready to display. Prefer this in UI. */
  contact: string;
}

export interface MembershipListItem {
  id: string;
  code: string;
  formattedCode: string;
  notes: string | null;
  tags: string[];
  blockedAt: string | null;
  blockedReason: string | null;
  customer: CustomerSummary;
  stampCount: number;
  stampsRequired: number;
  completedCount: number;
  totalStamps: number;
  lastStampAt: string | null;
  joinedAt: string;
  pendingRewards: RedemptionSummary[];
}

export interface MembershipDetail extends MembershipListItem {
  campaign: CardCampaign;
}

export interface ConsentRecord {
  id: string;
  granted: boolean;
  text: string;
  textVersion: number;
  channel: string;
  createdAt: string;
}

export interface AddStampResult {
  card: MembershipListItem;
  rewardEarned: boolean;
  reward: string;
  stamp: StampEntry;
  redemption: RedemptionSummary | null;
}

export interface RedeemResult {
  redemption: RedemptionRow;
  card: MembershipListItem;
}

// ── Staff console ───────────────────────────────────────────────────────

export interface StaffContext {
  staff: { id: string; name: string; phone: string; role: StaffRole };
  business: Business;
  campaign: CardCampaign | null;
}

export interface TodaySummary {
  mine: { stamps: number; redemptions: number };
  totals: { stamps: number; newCustomers: number; rewardsRedeemed: number } | null;
  team: { id: string; name: string; stamps: number; redemptions: number }[] | null;
}

export interface EnrollResult {
  card: MembershipListItem;
  alreadyMember: boolean;
  isNewCustomer: boolean;
}

export interface UndoStampResult {
  card: MembershipListItem;
  voucherVoided: boolean;
}

export interface CardQr {
  dataUrl: string;
  code: string;
}

export interface WalletAvailability {
  apple: { available: boolean };
  google: { available: boolean };
}

// ── Dashboard ───────────────────────────────────────────────────────────

export interface DashboardStats {
  customers: number;
  stampsToday: number;
  stampsTotal: number;
  rewardsEarned: number;
  rewardsPending: number;
  rewardsRedeemed: number;
}

export interface DashboardActivityItem {
  id: string;
  type: 'STAMP' | 'REDEMPTION';
  rewardText: string | null;
  customerName: string | null;
  customerCode: string;
  membershipId: string;
  issuerName: string;
  issuerType: StampIssuerType;
  completedCard: boolean;
  createdAt: string;
}

export interface DashboardChecklist {
  hasLogo: boolean;
  hasCampaign: boolean;
  hasStaff: boolean;
  hasCustomers: boolean;
}

export interface Dashboard {
  stats: DashboardStats;
  campaign: Campaign | null;
  activity: DashboardActivityItem[];
  checklist: DashboardChecklist;
}

// ── Public ──────────────────────────────────────────────────────────────

export interface PublicCampaign {
  name: string;
  description: string | null;
  stampsRequired: number;
  reward: string;
  terms: string | null;
}

export interface PublicBusiness {
  name: string;
  slug: string;
  logoUrl: string | null;
  address: string | null;
  campaign: PublicCampaign | null;
  brandColor: string | null;
  style: CardStyle;
  consentText: string;
  acceptingJoins: boolean;
  /** False when the business's plan removes the "Powered by Stamposa" badge. */
  showPoweredBy: boolean;
  /** White-label brand name to show instead of "Stamposa"; null = use Stamposa. */
  brandName: string | null;
}

/** Merchant-facing menu & info-page fields. All optional; nulls hide sections. */
export interface BusinessInfo {
  menuUrl: string | null;
  aboutText: string | null;
  address: string | null;
  phone: string | null;
  websiteUrl: string | null;
  hoursText: string | null;
  contactEmail: string | null;
  googleMapsUrl: string | null;
  instagramUrl: string | null;
  facebookUrl: string | null;
  youtubeUrl: string | null;
  xUrl: string | null;
  linkedinUrl: string | null;
  tiktokUrl: string | null;
  whatsappUrl: string | null;
}

/** Public /b/<slug> payload: business identity + info-page fields. */
export interface PublicBusinessInfo extends BusinessInfo {
  businessName: string;
  slug: string;
  brandColor: string | null;
  logoUrl: string | null;
  /** False when the business's plan removes the "Powered by Stamposa" badge. */
  showPoweredBy: boolean;
  /** White-label brand name to show instead of "Stamposa"; null = use Stamposa. */
  brandName: string | null;
}

// ── Analytics, ledger, exports ──────────────────────────────────────────

export type RangeKey = '7d' | '30d' | '90d';

export interface MetricValue {
  value: number;
  change: number | null;
}

export interface AnalyticsSummary {
  range: RangeKey;
  from: string;
  stats: {
    stamps: MetricValue;
    newCustomers: MetricValue;
    rewardsRedeemed: MetricValue;
    activeCustomers: MetricValue;
  };
  totals: {
    customers: number;
    repeatCustomers: number;
    repeatRatePct: number;
    pendingRewards: number;
  };
}

export interface SeriesPoint {
  day: string;
  stamps: number;
  joins: number;
}

export interface TopCustomer {
  membershipId: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  contact: string;
  totalStamps: number;
  completedCount: number;
  lastStampAt: string | null;
}

export interface StaffPerformance {
  id: string;
  name: string;
  isActive: boolean;
  role: StaffRole;
  stamps: number;
}

export interface TransactionRow {
  id: string;
  createdAt: string;
  delta: number;
  reason: string | null;
  completedCard: boolean;
  issuerType: StampIssuerType;
  issuerName: string;
  membershipId: string;
  customerName: string | null;
  customerCode: string;
}

export interface TransactionTotals {
  entries: number;
  netStamps: number;
  adjustments: number;
}

export type BroadcastStatus = 'QUEUED' | 'SENDING' | 'SENT' | 'FAILED';

/** Who a broadcast targets. REWARD_HOLDERS = only members with an unclaimed reward. */
export type BroadcastAudienceScope = 'ALL_PASS_HOLDERS' | 'REWARD_HOLDERS';

export interface Broadcast {
  id: string;
  title: string;
  body: string;
  status: BroadcastStatus;
  audience: BroadcastAudienceScope;
  recipientCount: number;
  appleDevices: number;
  googleNotified: boolean;
  sentAt: string | null;
  createdAt: string;
}

export interface BroadcastAudience {
  passHolders: number;
  appleDevices: number;
  googleCards: number;
  /** Reachable members with a currently-valid PENDING reward voucher. */
  rewardHolders: number;
  sentThisMonth: number;
  monthlyLimit: number | null;
}

import type { Plan, PlanLimits, PlanTier } from '@stamposa/ui/types/plans';

export type { Plan, PlanLimits, PlanTier };

export type SubscriptionStatus = 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'CANCELED' | 'EXPIRED';

/** What a code unlocks — from the public redeem check, before sign-in. */
export interface RedeemPreview {
  kind: 'LIFETIME_DEAL' | 'PROMO';
  tier: PlanTier;
  /** null = lifetime. */
  freeMonths: number | null;
  /** More lifetime-deal codes raise the plan. */
  stackable: boolean;
}

export interface SubscriptionState {
  plan: PlanTier;
  effectiveTier: PlanTier;
  effectivePlanName: string;
  status: SubscriptionStatus;
  /** LIFETIME = AppSumo codes: never renews, raised by stacking codes. */
  interval: 'MONTHLY' | 'YEARLY' | 'LIFETIME';
  trialEndsAt: string | null;
  trialDaysLeft: number | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  billingEnabled: boolean;
}

// Marketing lead — re-exported from the admin surface so callers can import
// it from the shared types module too. See admin-types for the source shape.
export type { Lead } from './admin-types';
