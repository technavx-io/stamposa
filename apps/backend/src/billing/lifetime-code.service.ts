import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PlanTier, Prisma } from '@prisma/client';
import { randomInt } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionStateDto } from './dto/subscription.dto';
import { normalizeCode } from './promo.service';
import { toStateDto } from './subscription.service';

/** Codes a single business can stack; more would not raise the plan further. */
export const MAX_STACKED_CODES = 3;

const RANK: Record<PlanTier, number> = { FREE: 0, STARTER: 1, GROWTH: 2, PRO: 3 };
export const tierRank = (t: PlanTier): number => RANK[t];

/** Plan granted by the number of active (unrevoked) codes a business holds. */
export function tierForCodeCount(count: number): PlanTier {
  if (count <= 0) return 'FREE';
  if (count === 1) return 'STARTER';
  if (count === 2) return 'GROWTH';
  return 'PRO';
}

// Crockford-style alphabet: no 0/O, 1/I/L, so codes survive being read aloud.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** e.g. "SUMO-7KQ4-XM2P-9HTA" — 60 bits of randomness. */
export function generateCode(prefix = 'SUMO'): string {
  const group = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `${prefix}-${group()}-${group()}-${group()}`;
}

type Tx = Prisma.TransactionClient;

/**
 * Single-use lifetime-deal codes (AppSumo). Unlike PromoCode (one shared code,
 * a timed free run), every LifetimeCode is claimed once, and the business keeps
 * the plan forever: status ACTIVE, interval LIFETIME, no gateway subscription,
 * no period end. Stacking codes raises the tier; revoking one (a marketplace
 * refund) lowers it again, down to FREE when none remain.
 */
@Injectable()
export class LifetimeCodeService {
  constructor(private readonly prisma: PrismaService) {}

  /** Whether the text is a lifetime code (redeemed or not), so the redeem route can dispatch. */
  async exists(rawCode: string): Promise<boolean> {
    const found = await this.prisma.lifetimeCode.findUnique({
      where: { code: normalizeCode(rawCode) },
      select: { id: true },
    });
    return !!found;
  }

  /**
   * What an unclaimed code would unlock, without claiming it — for the public
   * redeem page. Same validity rules as redeem(); the plan shown is for a
   * first code (stacking raises it after sign-in).
   */
  async preview(rawCode: string): Promise<{ tier: PlanTier }> {
    const row = await this.prisma.lifetimeCode.findUnique({ where: { code: normalizeCode(rawCode) } });
    if (!row || row.revokedAt) throw new NotFoundException("That code isn't valid.");
    if (row.businessId) throw new ConflictException('That code has already been redeemed.');
    return { tier: tierForCodeCount(1) };
  }

  // ── Merchant ───────────────────────────────────────────────────────────────

  async redeem(
    businessId: string,
    rawCode: string,
    billingEnabled: boolean,
  ): Promise<SubscriptionStateDto> {
    const code = normalizeCode(rawCode);
    const row = await this.prisma.lifetimeCode.findUnique({ where: { code } });
    if (!row || row.revokedAt) throw new NotFoundException("That code isn't valid.");
    if (row.businessId === businessId) {
      throw new ConflictException('You have already redeemed this code.');
    }
    if (row.businessId) throw new ConflictException('That code has already been redeemed.');

    // Don't stack a lifetime plan on a gateway subscription that hasn't ended:
    // the merchant could keep being charged, and the gateway's later expiry
    // event is what finally closes that subscription out.
    const current = await this.prisma.subscription.findUnique({ where: { businessId } });
    if (
      current?.gatewaySubscriptionId &&
      current.interval !== 'LIFETIME' &&
      current.status !== 'EXPIRED'
    ) {
      throw new ConflictException(
        'You have a paid subscription. Cancel it and wait for it to end before redeeming a lifetime code.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const held = await activeCount(tx, businessId);
      if (held >= MAX_STACKED_CODES) {
        throw new BadRequestException(
          `You already have the highest plan. Up to ${MAX_STACKED_CODES} codes can be stacked.`,
        );
      }

      // Claim atomically: only matches while the code is still unclaimed, so
      // two businesses racing for one code can't both win.
      const claimed = await tx.lifetimeCode.updateMany({
        where: { id: row.id, businessId: null, revokedAt: null },
        data: { businessId, redeemedAt: new Date() },
      });
      if (claimed.count === 0) throw new ConflictException('That code has already been redeemed.');

      await applyLifetimeTier(tx, businessId);
    });

    const sub = await this.prisma.subscription.findUnique({ where: { businessId } });
    return toStateDto(sub, billingEnabled);
  }

  // ── Admin ────────────────────────────────────────────────────────────────

  /** Mint `count` fresh codes, store them, and return them for the marketplace CSV. */
  async generate(count: number, batch: string | null, source = 'APPSUMO'): Promise<string[]> {
    const codes = new Set<string>();
    while (codes.size < count) codes.add(generateCode());
    const data = [...codes].map((code) => ({ code, batch, source }));
    // skipDuplicates guards the astronomically unlikely clash with an older
    // batch; the caller gets back only the codes that were actually stored.
    await this.prisma.lifetimeCode.createMany({ data, skipDuplicates: true });
    const stored = await this.prisma.lifetimeCode.findMany({
      where: { code: { in: [...codes] } },
      select: { code: true },
    });
    return stored.map((s) => s.code);
  }

  /**
   * Revoke codes refunded on the marketplace. Each affected business has its
   * tier recomputed from the codes it still holds. Returns what happened to
   * every input so the operator can reconcile against AppSumo's list.
   */
  async revoke(rawCodes: string[]): Promise<RevokeResult[]> {
    const results: RevokeResult[] = [];
    for (const raw of rawCodes) {
      const code = normalizeCode(raw);
      const result = await this.prisma.$transaction(async (tx): Promise<RevokeResult> => {
        const row = await tx.lifetimeCode.findUnique({ where: { code } });
        if (!row) return { code, status: 'not_found', businessId: null, newTier: null };
        if (row.revokedAt) {
          return { code, status: 'already_revoked', businessId: row.businessId, newTier: null };
        }
        await tx.lifetimeCode.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
        if (!row.businessId) return { code, status: 'revoked', businessId: null, newTier: null };
        const newTier = await applyLifetimeTier(tx, row.businessId);
        return { code, status: 'revoked', businessId: row.businessId, newTier };
      });
      results.push(result);
    }
    return results;
  }

  /** One row per generated batch, newest first, with redemption counts. */
  async listBatches(): Promise<LifetimeBatchSummary[]> {
    const rows = await this.prisma.lifetimeCode.groupBy({
      by: ['batch'],
      _count: { _all: true },
      _min: { createdAt: true },
    });
    const [redeemed, revoked] = await Promise.all([
      this.prisma.lifetimeCode.groupBy({
        by: ['batch'],
        where: { businessId: { not: null }, revokedAt: null },
        _count: { _all: true },
      }),
      this.prisma.lifetimeCode.groupBy({
        by: ['batch'],
        where: { revokedAt: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const n = (list: typeof redeemed, b: string | null) =>
      list.find((r) => r.batch === b)?._count._all ?? 0;
    return rows
      .map((r) => ({
        batch: r.batch ?? '(no batch)',
        total: r._count._all,
        redeemed: n(redeemed, r.batch),
        revoked: n(revoked, r.batch),
        createdAt: r._min.createdAt ?? new Date(0),
      }))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /** Every code in a batch with its state, for the AppSumo CSV and reconciliation. */
  async batchCodes(batch: string): Promise<LifetimeBatchCode[]> {
    const codes = await this.prisma.lifetimeCode.findMany({
      where: { batch: batch === '(no batch)' ? null : batch },
      orderBy: { createdAt: 'asc' },
      select: {
        code: true,
        redeemedAt: true,
        revokedAt: true,
        business: { select: { name: true } },
      },
    });
    if (codes.length === 0) throw new NotFoundException('Batch not found.');
    return codes.map((c) => ({
      code: c.code,
      redeemedAt: c.redeemedAt,
      revokedAt: c.revokedAt,
      businessName: c.business?.name ?? null,
    }));
  }

  async summary(): Promise<{ total: number; redeemed: number; revoked: number; available: number }> {
    const [total, redeemed, revoked] = await Promise.all([
      this.prisma.lifetimeCode.count(),
      this.prisma.lifetimeCode.count({ where: { businessId: { not: null }, revokedAt: null } }),
      this.prisma.lifetimeCode.count({ where: { revokedAt: { not: null } } }),
    ]);
    const available = await this.prisma.lifetimeCode.count({
      where: { businessId: null, revokedAt: null },
    });
    return { total, redeemed, revoked, available };
  }
}

export interface LifetimeBatchSummary {
  batch: string;
  total: number;
  redeemed: number;
  revoked: number;
  createdAt: Date;
}

export interface LifetimeBatchCode {
  code: string;
  redeemedAt: Date | null;
  revokedAt: Date | null;
  businessName: string | null;
}

export interface RevokeResult {
  code: string;
  status: 'revoked' | 'already_revoked' | 'not_found';
  businessId: string | null;
  /** The business's plan after the revoke, when a business held the code. */
  newTier: PlanTier | null;
}

function activeCount(tx: Tx, businessId: string): Promise<number> {
  return tx.lifetimeCode.count({ where: { businessId, revokedAt: null } });
}

/**
 * The lifetime plan a business is owed: the higher of what its AppSumo codes
 * stack to and any lifetime promo code it redeemed. FREE when it has neither.
 */
export async function lifetimeTier(tx: Tx, businessId: string): Promise<PlanTier> {
  const fromCodes = tierForCodeCount(await activeCount(tx, businessId));
  const promo = await tx.promoRedemption.findUnique({
    where: { businessId },
    select: { promoCode: { select: { tier: true, freeMonths: true } } },
  });
  const fromPromo: PlanTier =
    promo && promo.promoCode.freeMonths === null ? promo.promoCode.tier : 'FREE';
  return tierRank(fromPromo) > tierRank(fromCodes) ? fromPromo : fromCodes;
}

/**
 * Set the business's subscription from the lifetime grants it holds (AppSumo
 * codes and a lifetime promo). With any grant it is a never-ending ACTIVE
 * plan; with none left (all codes refunded, no lifetime promo) it drops to
 * FREE. A business that never held a lifetime code is never touched here.
 */
async function applyLifetimeTier(tx: Tx, businessId: string): Promise<PlanTier> {
  const tier = await lifetimeTier(tx, businessId);
  const data: Prisma.SubscriptionUncheckedCreateInput =
    tier !== 'FREE'
      ? {
          businessId,
          plan: tier,
          interval: 'LIFETIME',
          status: 'ACTIVE',
          trialEndsAt: null,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
        }
      : {
          businessId,
          plan: 'FREE',
          interval: 'MONTHLY',
          status: 'EXPIRED',
          trialEndsAt: null,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
        };
  const { businessId: _id, ...update } = data;
  await tx.subscription.upsert({ where: { businessId }, create: data, update });
  return tier;
}
