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
 * Set the business's subscription from the lifetime codes it holds. With codes
 * it is a never-ending ACTIVE plan; with none left (all refunded) it drops to
 * FREE. A business that never held a lifetime code is never touched here.
 */
async function applyLifetimeTier(tx: Tx, businessId: string): Promise<PlanTier> {
  const count = await activeCount(tx, businessId);
  const tier = tierForCodeCount(count);
  const data: Prisma.SubscriptionUncheckedCreateInput =
    count > 0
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
