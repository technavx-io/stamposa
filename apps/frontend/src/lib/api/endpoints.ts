import { ApiClient, customerClient, merchantClient, staffClient } from './client';
import type {
  ActorRole,
  AddStampResult,
  AuthResult,
  AuthSession,
  Broadcast,
  BroadcastAudience,
  Business,
  BusinessInfo,
  Campaign,
  Card,
  CardDetail,
  Dashboard,
  EmailVerificationRequested,
  JoinResult,
  Me,
  MembershipDetail,
  MembershipListItem,
  OtpRequested,
  Plan,
  SubscriptionState,
  AnalyticsSummary,
  ConsentRecord,
  Paginated,
  PublicBusiness,
  PublicBusinessInfo,
  RangeKey,
  SeriesPoint,
  StaffPerformance,
  TopCustomer,
  TransactionRow,
  TransactionTotals,
  QrInfo,
  RedeemPreview,
  RedeemResult,
  RedemptionRow,
  RedemptionStatus,
  StaffContext,
  StaffMember,
  StaffRole,
  StampEntry,
  CardQr,
  WalletAvailability,
  EnrollResult,
  TodaySummary,
  UndoStampResult,
} from './types';

// ── Auth (role-parameterised) ───────────────────────────────────────────

const rolePath: Record<ActorRole, string> = {
  MERCHANT: 'merchant',
  STAFF: 'staff',
  CUSTOMER: 'customer',
};

/** me() + logout(), shared by every role regardless of how they sign in. */
function sessionApi(client: ApiClient) {
  return {
    me: () => client.get<Me>('/auth/me'),
    logout: (refreshToken: string) =>
      client.post<{ success: boolean }>('/auth/logout', { refreshToken }, { anonymous: true }),
  };
}

export function authApi(role: ActorRole, client: ApiClient) {
  return {
    // `identifier` is a phone number or an email address — customers may use
    // either, which is what lets them sign in before SMS delivery exists.
    requestOtp: (identifier: string) =>
      client.post<OtpRequested>(`/auth/${rolePath[role]}/otp/request`, { identifier }, { anonymous: true }),
    verifyOtp: (identifier: string, code: string) =>
      client.post<AuthResult>(`/auth/${rolePath[role]}/otp/verify`, { identifier, code }, { anonymous: true }),
    register: (registrationToken: string, name: string) =>
      client.post<AuthSession>(`/auth/${rolePath[role]}/register`, { registrationToken, name }, { anonymous: true }),
    me: () => client.get<Me>('/auth/me'),
    logout: (refreshToken: string) =>
      client.post<{ success: boolean }>('/auth/logout', { refreshToken }, { anonymous: true }),
  };
}

// ── Feedback (shared by every tenant role) ──────────────────────────────

export type FeedbackCategory = 'BUG' | 'SUGGESTION' | 'PRAISE' | 'OTHER';

export interface FeedbackInput {
  category: FeedbackCategory;
  /** Optional 1–5 star rating. */
  rating?: number;
  message: string;
}

/** POST /feedback — the author is derived from the token, not the body. */
function submitFeedback(client: ApiClient) {
  return (input: FeedbackInput) => client.post<{ id: string }>('/feedback', input);
}

// ── Merchant portal ─────────────────────────────────────────────────────

export const merchantApi = {
  auth: {
    ...sessionApi(merchantClient),
    signup: (email: string, password: string, name: string) =>
      merchantClient.post<EmailVerificationRequested>(
        '/auth/merchant/signup',
        { email, password, name },
        { anonymous: true },
      ),
    verifyEmail: (email: string, code: string) =>
      merchantClient.post<AuthSession>(
        '/auth/merchant/verify-email',
        { email, code },
        { anonymous: true },
      ),
    resendEmailVerification: (email: string) =>
      merchantClient.post<OtpRequested>(
        '/auth/merchant/verify-email/resend',
        { email },
        { anonymous: true },
      ),
    login: (email: string, password: string) =>
      merchantClient.post<AuthSession>(
        '/auth/merchant/login',
        { email, password },
        { anonymous: true },
      ),
    // Bug #3 — password reset via emailed magic link (silent for unknown emails)
    forgotPassword: (email: string) =>
      merchantClient.post<OtpRequested>(
        '/auth/merchant/forgot-password',
        { email },
        { anonymous: true },
      ),
    resetPassword: (token: string, newPassword: string) =>
      merchantClient.post<AuthSession>(
        '/auth/merchant/reset-password',
        { token, newPassword },
        { anonymous: true },
      ),
    /**
     * Authenticated self-service password change. 204 on success; every OTHER
     * merchant refresh-token session is revoked server-side so this rotate is
     * a hard sign-out on every other device.
     */
    changePassword: (input: { currentPassword: string; newPassword: string }) =>
      merchantClient.post<void>('/auth/merchant/change-password', input),
    /** Owner display name — no re-auth needed. */
    updateName: (name: string) =>
      merchantClient.post<void>('/auth/merchant/update-name', { name }),
    /**
     * Login-email change, step 1: current password + new email → a 6-digit
     * code is sent to the NEW address. Nothing changes until it's confirmed.
     */
    changeEmailRequest: (input: { newEmail: string; currentPassword: string }) =>
      merchantClient.post<OtpRequested>('/auth/merchant/change-email/request', input),
    /** Step 2: confirm the code; the login email updates in place. */
    changeEmailConfirm: (input: { newEmail: string; code: string }) =>
      merchantClient.post<{ email: string }>('/auth/merchant/change-email/confirm', input),
  },

  createBusiness: (data: { name: string; address?: string; phone?: string }) =>
    merchantClient.post<Business>('/merchant/business', data),
  getBusiness: () => merchantClient.get<Business>('/merchant/business'),
  updateBusiness: (data: {
    name?: string;
    address?: string;
    phone?: string;
    googleReviewUrl?: string | null;
    brandName?: string | null;
    brandColor?: string;
    stampIcon?: string | null;
    rewardIcon?: string | null;
    cardImageTint?: boolean;
    category?: string;
    timezone?: string;
    consentText?: string;
    notifyDailySummary?: boolean;
    notifyWeeklyDigest?: boolean;
    notifyStaffInactive?: boolean;
  }) => merchantClient.patch<Business>('/merchant/business', data),
  uploadLogo: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return merchantClient.request<Business>('/merchant/business/logo', {
      method: 'POST',
      formData,
    });
  },
  removeLogo: () => merchantClient.delete<Business>('/merchant/business/logo'),
  uploadCardImage: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return merchantClient.request<Business>('/merchant/business/card-image', {
      method: 'POST',
      formData,
    });
  },
  removeCardImage: () => merchantClient.delete<Business>('/merchant/business/card-image'),

  // /b/<slug> "Menu & info page" fields.
  businessInfo: () => merchantClient.get<BusinessInfo>('/merchant/business/info'),
  updateBusinessInfo: (data: Partial<BusinessInfo>) =>
    merchantClient.patch<BusinessInfo>('/merchant/business/info', data),
  /** Turn 1..20 phone photos into a menu PDF and set it as menuUrl. */
  uploadMenuImages: (files: File[]) => {
    const formData = new FormData();
    files.forEach((file) => formData.append('images', file));
    return merchantClient.request<BusinessInfo>('/merchant/business/menu-pdf', {
      method: 'POST',
      formData,
    });
  },
  removeMenuPdf: () => merchantClient.delete<BusinessInfo>('/merchant/business/menu-pdf'),
  getQr: (size = 512) => merchantClient.get<QrInfo>(`/merchant/business/qr?size=${size}`),
  qrPngUrl: () => `/merchant/business/qr.png`,

  dashboard: () => merchantClient.get<Dashboard>('/merchant/dashboard'),

  subscription: () => merchantClient.get<SubscriptionState>('/merchant/subscription'),
  subscriptionCheckout: (data: {
    tier: 'STARTER' | 'GROWTH' | 'PRO';
    interval: 'MONTHLY' | 'YEARLY';
  }) =>
    merchantClient.post<{ checkoutUrl: string }>('/merchant/subscription/checkout', data),
  cancelSubscription: () => merchantClient.post<void>('/merchant/subscription/cancel'),
  redeemCode: (code: string) =>
    merchantClient.post<SubscriptionState>('/merchant/subscription/redeem', { code }),

  // Wallet push broadcasts.
  broadcastAudience: () =>
    merchantClient.get<BroadcastAudience>('/merchant/messaging/audience'),
  listBroadcasts: () => merchantClient.get<Broadcast[]>('/merchant/messaging/broadcasts'),
  sendBroadcast: (data: {
    title: string;
    body: string;
    /** Omit to reach every wallet-pass holder (default). */
    audience?: 'ALL_PASS_HOLDERS' | 'REWARD_HOLDERS';
  }) => merchantClient.post<Broadcast>('/merchant/messaging/broadcasts', data),

  createCampaign: (data: {
    name: string;
    description?: string;
    stampsRequired: number;
    reward: string;
    dailyStampCap?: number;
    // Bug #10 — required at creation.
    stampCooldownMinutes: number;
    /** Days a reward voucher stays valid. Omit for never-expires. */
    rewardExpiryDays?: number | null;
    terms?: string;
    cardColor?: string | null;
    stampIcon?: string | null;
    rewardIcon?: string | null;
    cardImageTint?: boolean;
  }) => merchantClient.post<Campaign>('/merchant/campaigns', data),
  listCampaigns: () => merchantClient.get<Campaign[]>('/merchant/campaigns'),
  updateCampaign: (
    id: string,
    data: Partial<{
      name: string;
      description: string;
      stampsRequired: number;
      reward: string;
      dailyStampCap: number | null;
      stampCooldownMinutes: number;
      rewardExpiryDays: number | null;
      terms: string;
      status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
      cardColor: string | null;
      stampIcon: string | null;
      rewardIcon: string | null;
      cardImageTint: boolean;
    }>,
  ) => merchantClient.patch<Campaign>(`/merchant/campaigns/${id}`, data),
  uploadCampaignCardImage: (id: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return merchantClient.request<Campaign>(`/merchant/campaigns/${id}/card-image`, {
      method: 'POST',
      formData,
    });
  },
  removeCampaignCardImage: (id: string) =>
    merchantClient.delete<Campaign>(`/merchant/campaigns/${id}/card-image`),

  listStaff: () => merchantClient.get<StaffMember[]>('/merchant/staff'),
  createStaff: (data: { name: string; email: string; password: string; role?: StaffRole }) =>
    merchantClient.post<StaffMember>('/merchant/staff', data),
  updateStaff: (id: string, data: { name?: string; password?: string; isActive?: boolean; role?: StaffRole }) =>
    merchantClient.patch<StaffMember>(`/merchant/staff/${id}`, data),

  listCustomers: (params: { search?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    q.set('page', String(params.page ?? 1));
    q.set('limit', String(params.limit ?? 20));
    return merchantClient.get<Paginated<MembershipListItem>>(`/merchant/customers?${q}`);
  },
  customerDetail: (membershipId: string) =>
    merchantClient.get<MembershipDetail>(`/merchant/customers/${membershipId}`),
  customerStamps: (membershipId: string, page = 1, limit = 20) =>
    merchantClient.get<Paginated<StampEntry>>(
      `/merchant/customers/${membershipId}/stamps?page=${page}&limit=${limit}`,
    ),
  addStampAsOwner: (membershipId: string) =>
    merchantClient.post<AddStampResult>(`/merchant/customers/${membershipId}/stamps`),
  addCustomer: (data: { identifier: string; name?: string; marketingConsent?: boolean }) =>
    merchantClient.post<EnrollResult>('/merchant/customers', data),

  listRedemptions: (params: {
    status?: RedemptionStatus;
    search?: string;
    page?: number;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params.status) q.set('status', params.status);
    if (params.search) q.set('search', params.search);
    q.set('page', String(params.page ?? 1));
    q.set('limit', String(params.limit ?? 20));
    return merchantClient.get<Paginated<RedemptionRow>>(`/merchant/redemptions?${q}`);
  },
  redeemAsOwner: (input: { redemptionId?: string; code?: string }) =>
    merchantClient.post<RedeemResult>('/merchant/redemptions/redeem', input),

  // ── CRM ───────────────────────────────────────────────────────────────
  updateCustomer: (membershipId: string, data: { notes?: string; tags?: string[] }) =>
    merchantClient.patch<MembershipDetail>(`/merchant/customers/${membershipId}`, data),
  adjustBalance: (membershipId: string, delta: number, reason: string) =>
    merchantClient.post<{ card: MembershipDetail; rewardEarned: boolean }>(
      `/merchant/customers/${membershipId}/adjust`,
      { delta, reason },
    ),
  setBlocked: (membershipId: string, blocked: boolean, reason?: string) =>
    merchantClient.post<MembershipDetail>(`/merchant/customers/${membershipId}/block`, {
      blocked,
      reason,
    }),
  customerConsents: (membershipId: string) =>
    merchantClient.get<ConsentRecord[]>(`/merchant/customers/${membershipId}/consents`),

  // ── Analytics ─────────────────────────────────────────────────────────
  analyticsSummary: (range: RangeKey) =>
    merchantClient.get<AnalyticsSummary>(`/merchant/analytics/summary?range=${range}`),
  analyticsSeries: (range: RangeKey) =>
    merchantClient.get<SeriesPoint[]>(`/merchant/analytics/series?range=${range}`),
  topCustomers: () => merchantClient.get<TopCustomer[]>('/merchant/analytics/top-customers'),
  staffPerformance: (range: RangeKey) =>
    merchantClient.get<StaffPerformance[]>(`/merchant/analytics/staff?range=${range}`),

  // ── Ledger ────────────────────────────────────────────────────────────
  transactions: (params: {
    search?: string;
    issuerType?: string;
    staffId?: string;
    page?: number;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.issuerType) q.set('issuerType', params.issuerType);
    if (params.staffId) q.set('staffId', params.staffId);
    q.set('page', String(params.page ?? 1));
    q.set('limit', String(params.limit ?? 25));
    return merchantClient.get<Paginated<TransactionRow>>(`/merchant/transactions?${q}`);
  },
  transactionTotals: () => merchantClient.get<TransactionTotals>('/merchant/transactions/totals'),

  /** Export paths — fetched with the auth header, then saved as a file. */
  exportPaths: {
    customers: '/merchant/export/customers.csv',
    transactions: '/merchant/export/transactions.csv',
    rewards: '/merchant/export/rewards.csv',
  },
  sendFeedback: submitFeedback(merchantClient),

  /**
   * Cross-device handoff — desktop asks the backend for a one-time token +
   * QR SVG, the phone POSTs the token to `publicApi.consumeHandoff` to sign
   * in as the same merchant without re-typing a password.
   */
  createHandoff: (goto?: string) =>
    merchantClient.post<HandoffCreated>('/merchant/handoff', goto ? { goto } : {}),
};

// ── Staff console ───────────────────────────────────────────────────────

export const staffApi = {
  auth: {
    ...sessionApi(staffClient),
    login: (email: string, password: string) =>
      staffClient.post<AuthSession>(
        '/auth/staff/login',
        { email, password },
        { anonymous: true },
      ),
    /**
     * Staff self-service password change (v0.15+ endpoint on the auth
     * controller). Legacy `staffApi.changePassword` still hits the equivalent
     * `/staff/password` route on the staff-console controller — leave that in
     * place for any older client until the next cleanup pass.
     */
    changePassword: (input: { currentPassword: string; newPassword: string }) =>
      staffClient.post<void>('/auth/staff/change-password', input),
    /** Staff forgot-password step 1 — silent for unknown / inactive emails. */
    forgotPassword: (email: string) =>
      staffClient.post<OtpRequested>(
        '/auth/staff/forgot-password',
        { email },
        { anonymous: true },
      ),
    /** Staff forgot-password step 2 — consumes the token + signs the staff in. */
    resetPassword: (token: string, newPassword: string) =>
      staffClient.post<AuthSession>(
        '/auth/staff/reset-password',
        { token, newPassword },
        { anonymous: true },
      ),
  },
  changePassword: (currentPassword: string, newPassword: string) =>
    staffClient.post<{ success: boolean }>('/staff/password', { currentPassword, newPassword }),
  context: () => staffClient.get<StaffContext>('/staff/context'),
  search: (q: string) =>
    staffClient.get<MembershipListItem[]>(`/staff/customers/search?q=${encodeURIComponent(q)}`),
  addStamp: (membershipId: string) =>
    staffClient.post<AddStampResult>('/staff/stamps', { membershipId }),
  undoStamp: (membershipId: string) =>
    staffClient.post<UndoStampResult>('/staff/stamps/undo', { membershipId }),
  enroll: (data: { identifier: string; name?: string; marketingConsent?: boolean }) =>
    staffClient.post<EnrollResult>('/staff/enroll', data),
  today: () => staffClient.get<TodaySummary>('/staff/today'),
  redeem: (input: { redemptionId?: string; code?: string }) =>
    staffClient.post<RedeemResult>('/staff/redemptions/redeem', input),
  sendFeedback: submitFeedback(staffClient),
};

// ── Customer portal ─────────────────────────────────────────────────────

export const customerApi = {
  auth: authApi('CUSTOMER', customerClient),
  join: (businessSlug: string, marketingConsent = false) =>
    customerClient.post<JoinResult>('/customer/memberships', {
      businessSlug,
      marketingConsent,
    }),
  cards: () => customerClient.get<Card[]>('/customer/cards'),
  card: (membershipId: string) =>
    customerClient.get<CardDetail>(`/customer/cards/${membershipId}`),
  cardQr: (membershipId: string) =>
    customerClient.get<CardQr>(`/customer/cards/${membershipId}/qr`),
  walletAvailability: (membershipId: string) =>
    customerClient.get<WalletAvailability>(`/customer/cards/${membershipId}/wallet`),
  googleWalletLink: (membershipId: string) =>
    customerClient.post<{ saveUrl: string }>(`/customer/cards/${membershipId}/wallet/google`),
  appleWalletPath: (membershipId: string) =>
    `/customer/cards/${membershipId}/wallet/apple.pkpass`,
  sendFeedback: submitFeedback(customerClient),
};

// ── Public ──────────────────────────────────────────────────────────────

export interface HandoffCreated {
  /** One-time hex token. Encoded in the QR — never render this on the page. */
  token: string;
  /** Fully-formed URL the QR encodes (`/merchant/handoff?token=…&goto=…`). */
  url: string;
  /** Pre-rendered inline SVG QR. Dangerously-set into a card element. */
  qrSvg: string;
  expiresAt: string;
  expiresInSec: number;
}

export const publicApi = {
  business: (slug: string) =>
    customerClient.get<PublicBusiness>(`/public/businesses/${slug}`, { anonymous: true }),
  businessInfo: (slug: string) =>
    customerClient.get<PublicBusinessInfo>(`/public/businesses/${slug}/info`, {
      anonymous: true,
    }),
  plans: () => customerClient.get<Plan[]>('/public/plans', { anonymous: true }),
  /** What a promo / lifetime-deal code unlocks, checked before sign-in. Doesn't claim it. */
  checkRedeemCode: (code: string) =>
    customerClient.post<RedeemPreview>('/public/redeem/check', { code }, { anonymous: true }),
  /**
   * Public — the phone has no session yet. Trades a one-time token from the
   * scanned QR for a fresh merchant session (same envelope shape as
   * `/auth/merchant/login`). Any authenticated portal client works here since
   * the endpoint runs anonymous.
   */
  consumeHandoff: (token: string) =>
    merchantClient.post<AuthSession>(
      '/merchant/handoff/consume',
      { token },
      { anonymous: true },
    ),
};
