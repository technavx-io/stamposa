import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PlanTier, Prisma, PromoBatch, PromoCode } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionStateDto } from './dto/subscription.dto';
import { generateCode, lifetimeTier, tierRank } from './lifetime-code.service';
import { toStateDto } from './subscription.service';

/** Most codes one batch can hold. */
export const MAX_BATCH_CODES = 5000;

/** Prefixes that would be mistaken for another kind of code. */
const RESERVED_PREFIXES = ['SUMO'];

export interface PromoBatchSummary {
  batch: PromoBatch;
  redeemedCount: number;
  activeCount: number;
}

export interface PromoBatchCode {
  code: string;
  active: boolean;
  redeemedAt: Date | null;
  businessName: string | null;
}

/**
 * Redeemable promo codes that grant a business a free run of a plan (e.g. a
 * founding-member offer: the first N businesses get Growth free for 6 months).
 *
 * A timed grant reuses the trial mechanism — status TRIALING with trialEndsAt
 * set to the end of the free period — so entitlements expire on their own and
 * drop the tenant to Free with no extra scheduling. A lifetime grant
 * (freeMonths null) is status ACTIVE + interval LIFETIME with no end date,
 * the same shape AppSumo lifetime codes use. The redemption cap is enforced
 * by an atomic conditional increment, so exactly maxRedemptions can ever claim.
 */
@Injectable()
export class PromoService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Admin ────────────────────────────────────────────────────────────────

  async create(input: {
    code: string;
    tier: PlanTier;
    /** null = lifetime. */
    freeMonths: number | null;
    maxRedemptions: number;
    expiresAt?: Date | null;
  }): Promise<PromoCode> {
    const code = normalizeCode(input.code);
    const existing = await this.prisma.promoCode.findUnique({ where: { code } });
    if (existing) throw new ConflictException('A promo code with that text already exists.');
    return this.prisma.promoCode.create({
      data: {
        code,
        tier: input.tier,
        freeMonths: input.freeMonths,
        maxRedemptions: input.maxRedemptions,
        expiresAt: input.expiresAt ?? null,
      },
    });
  }

  /** Single (shared) codes only; batch codes are listed per batch. */
  list(): Promise<PromoCode[]> {
    return this.prisma.promoCode.findMany({
      where: { batchId: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * "Multiple codes": mint `count` unique one-use codes that share a plan,
   * free period and expiry. Each is an ordinary PromoCode capped at one
   * redemption, so redeeming one goes through exactly the same path as a
   * single code.
   */
  async createBatch(input: {
    label: string;
    prefix?: string | null;
    count: number;
    tier: PlanTier;
    /** null = lifetime. */
    freeMonths: number | null;
    expiresAt?: Date | null;
  }): Promise<{ batch: PromoBatch; codes: string[] }> {
    if (input.count < 1 || input.count > MAX_BATCH_CODES) {
      throw new BadRequestException(`A batch can hold between 1 and ${MAX_BATCH_CODES} codes.`);
    }
    const prefix = batchPrefix(input.prefix, input.label);

    return this.prisma.$transaction(
      async (tx) => {
        const batch = await tx.promoBatch.create({
          data: {
            label: input.label.trim(),
            prefix,
            tier: input.tier,
            freeMonths: input.freeMonths,
            codeCount: input.count,
            expiresAt: input.expiresAt ?? null,
          },
        });

        // 60 random bits per code make a clash practically impossible, but
        // skipDuplicates plus a top-up keeps the count exact if one happens.
        const codes: string[] = [];
        while (codes.length < input.count) {
          const fresh = new Set<string>();
          while (fresh.size < input.count - codes.length) fresh.add(generateCode(prefix));
          await tx.promoCode.createMany({
            data: [...fresh].map((code) => ({
              code,
              tier: input.tier,
              freeMonths: input.freeMonths,
              maxRedemptions: 1,
              expiresAt: input.expiresAt ?? null,
              batchId: batch.id,
            })),
            skipDuplicates: true,
          });
          const stored = await tx.promoCode.findMany({
            where: { batchId: batch.id, code: { in: [...fresh] } },
            select: { code: true },
          });
          codes.push(...stored.map((c) => c.code));
        }
        return { batch, codes };
      },
      { timeout: 30_000 },
    );
  }

  async listBatches(): Promise<PromoBatchSummary[]> {
    const batches = await this.prisma.promoBatch.findMany({ orderBy: { createdAt: 'desc' } });
    if (batches.length === 0) return [];
    const ids = batches.map((b) => b.id);
    const [redeemed, active] = await Promise.all([
      this.prisma.promoCode.groupBy({
        by: ['batchId'],
        where: { batchId: { in: ids }, redeemedCount: { gt: 0 } },
        _count: { _all: true },
      }),
      this.prisma.promoCode.groupBy({
        by: ['batchId'],
        where: { batchId: { in: ids }, active: true },
        _count: { _all: true },
      }),
    ]);
    const count = (rows: typeof redeemed, id: string) =>
      rows.find((r) => r.batchId === id)?._count._all ?? 0;
    return batches.map((batch) => ({
      batch,
      redeemedCount: count(redeemed, batch.id),
      activeCount: count(active, batch.id),
    }));
  }

  /** Every code in a batch with who redeemed it — for the CSV download. */
  async batchCodes(batchId: string): Promise<{ batch: PromoBatch; codes: PromoBatchCode[] }> {
    const batch = await this.prisma.promoBatch.findUnique({ where: { id: batchId } });
    if (!batch) throw new NotFoundException('Batch not found.');
    const codes = await this.prisma.promoCode.findMany({
      where: { batchId },
      orderBy: { code: 'asc' },
      select: {
        code: true,
        active: true,
        redemptions: {
          select: { redeemedAt: true, business: { select: { name: true } } },
          take: 1,
        },
      },
    });
    return {
      batch,
      codes: codes.map((c) => ({
        code: c.code,
        active: c.active,
        redeemedAt: c.redemptions[0]?.redeemedAt ?? null,
        businessName: c.redemptions[0]?.business.name ?? null,
      })),
    };
  }

  /** Switch every code in a batch on or off. Already-redeemed grants are unaffected. */
  async setBatchActive(batchId: string, active: boolean): Promise<PromoBatchSummary> {
    const batch = await this.prisma.promoBatch.findUnique({ where: { id: batchId } });
    if (!batch) throw new NotFoundException('Batch not found.');
    await this.prisma.promoCode.updateMany({ where: { batchId }, data: { active } });
    const summary = (await this.listBatches()).find((b) => b.batch.id === batchId);
    return summary!;
  }

  async setActive(id: string, active: boolean): Promise<PromoCode> {
    try {
      return await this.prisma.promoCode.update({ where: { id }, data: { active } });
    } catch {
      throw new NotFoundException('Promo code not found.');
    }
  }

  /** What a promo code would grant, without claiming it — for the public redeem page. */
  async preview(rawCode: string): Promise<{ tier: PlanTier; freeMonths: number | null }> {
    const promo = await this.prisma.promoCode.findUnique({ where: { code: normalizeCode(rawCode) } });
    if (!promo || !promo.active) throw new NotFoundException("That code isn't valid.");
    if (promo.expiresAt && promo.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('That code has expired.');
    }
    if (promo.redeemedCount >= promo.maxRedemptions) {
      throw new ConflictException(
        promo.maxRedemptions === 1
          ? 'That code has already been redeemed.'
          : 'All spots for this code have been claimed.',
      );
    }
    return { tier: promo.tier, freeMonths: promo.freeMonths };
  }

  // ── Merchant ───────────────────────────────────────────────────────────────

  async redeem(
    businessId: string,
    rawCode: string,
    billingEnabled: boolean,
  ): Promise<SubscriptionStateDto> {
    const code = normalizeCode(rawCode);
    const promo = await this.prisma.promoCode.findUnique({ where: { code } });
    if (!promo || !promo.active) throw new NotFoundException("That code isn't valid.");
    if (promo.expiresAt && promo.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('That code has expired.');
    }

    const lifetime = promo.freeMonths === null;

    // Don't clobber a live paid subscription with a free grant.
    const current = await this.prisma.subscription.findUnique({ where: { businessId } });
    // A timed promo would overwrite a lifetime plan and expire it to Free; a
    // lifetime promo only helps if it lifts the plan.
    if (current?.interval === 'LIFETIME' && current.status === 'ACTIVE') {
      if (!lifetime || tierRank(promo.tier) <= tierRank(current.plan)) {
        throw new ConflictException('You already have a lifetime plan, so this code isn’t needed.');
      }
    }
    if (current?.gatewaySubscriptionId) {
      throw new ConflictException(
        'You already have a paid subscription — cancel it before redeeming a code.',
      );
    }

    const trialEndsAt = lifetime ? null : addMonths(new Date(), promo.freeMonths!);

    try {
      await this.prisma.$transaction(async (tx) => {
        // Claim a slot atomically: the update only matches while under the cap,
        // so concurrent redemptions can never exceed maxRedemptions.
        const claimed = await tx.promoCode.updateMany({
          where: { id: promo.id, redeemedCount: { lt: promo.maxRedemptions } },
          data: { redeemedCount: { increment: 1 } },
        });
        if (claimed.count === 0) {
          throw new ConflictException('All spots for this code have been claimed.');
        }

        // One promo per business (businessId is unique) — a duplicate throws
        // P2002 and rolls back the increment above.
        await tx.promoRedemption.create({ data: { promoCodeId: promo.id, businessId } });

        if (lifetime) {
          // Highest of this grant and any AppSumo codes the business holds.
          const plan = await lifetimeTier(tx, businessId);
          const data = {
            plan,
            interval: 'LIFETIME' as const,
            status: 'ACTIVE' as const,
            trialEndsAt: null,
            cancelAtPeriodEnd: false,
            currentPeriodEnd: null,
          };
          await tx.subscription.upsert({
            where: { businessId },
            create: { businessId, ...data },
            update: data,
          });
        } else {
          await tx.subscription.upsert({
            where: { businessId },
            create: { businessId, plan: promo.tier, status: 'TRIALING', trialEndsAt },
            update: {
              plan: promo.tier,
              status: 'TRIALING',
              trialEndsAt,
              cancelAtPeriodEnd: false,
              currentPeriodEnd: null,
            },
          });
        }
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002' // unique violation on businessId
      ) {
        throw new ConflictException('You have already redeemed a promo code.');
      }
      throw err;
    }

    const sub = await this.prisma.subscription.findUnique({ where: { businessId } });
    return toStateDto(sub, billingEnabled);
  }
}

/**
 * The first block of every code in a batch: the admin's choice, or derived
 * from the batch name ("Diwali influencers" → "DIWALIINFLU").
 */
export function batchPrefix(prefix: string | null | undefined, label: string): string {
  const clean = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const derived = clean(label).slice(0, 10);
  const result = prefix?.trim() ? clean(prefix) : derived.length >= 2 ? derived : 'PROMO';
  if (result.length < 2 || result.length > 12) {
    throw new BadRequestException('The code prefix must be 2–12 letters or numbers.');
  }
  if (RESERVED_PREFIXES.includes(result)) {
    throw new BadRequestException(`"${result}" is reserved for lifetime codes — pick another prefix.`);
  }
  return result;
}

/** Codes are stored and compared uppercase, trimmed. */
export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  d.setMonth(d.getMonth() + months);
  return d;
}
