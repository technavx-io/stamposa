import { PrismaClient } from '@prisma/client';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { effectiveTier } from './entitlements.service';
import {
  generateCode,
  LifetimeCodeService,
  MAX_STACKED_CODES,
  tierForCodeCount,
} from './lifetime-code.service';
import { PrismaService } from '../prisma/prisma.service';

describe('tierForCodeCount', () => {
  it('maps stacked codes to plans: 0 Free, 1 Starter, 2 Growth, 3 Pro', () => {
    expect(tierForCodeCount(0)).toBe('FREE');
    expect(tierForCodeCount(1)).toBe('STARTER');
    expect(tierForCodeCount(2)).toBe('GROWTH');
    expect(tierForCodeCount(3)).toBe('PRO');
  });

  it('never goes above Pro, even if a race let a business hold more codes', () => {
    expect(tierForCodeCount(MAX_STACKED_CODES + 2)).toBe('PRO');
  });
});

describe('generateCode', () => {
  it('produces SUMO-XXXX-XXXX-XXXX with no look-alike characters', () => {
    for (let i = 0; i < 500; i++) {
      const code = generateCode();
      expect(code).toMatch(/^SUMO-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    }
  });

  it('fits the redeem DTO limit (40 chars)', () => {
    expect(generateCode().length).toBeLessThanOrEqual(40);
  });
});

/**
 * Real-database checks for redeem/stack/revoke. Opt-in, because they need a
 * migrated local Postgres: LIFETIME_DB_TEST=1 npx jest lifetime-code
 * Every row they create is removed afterwards.
 */
const dbDescribe = process.env.LIFETIME_DB_TEST === '1' ? describe : describe.skip;

dbDescribe('LifetimeCodeService (database)', () => {
  const prisma = new PrismaClient();
  const service = new LifetimeCodeService(prisma as unknown as PrismaService);
  const tag = `lt-test-${Date.now()}`;
  let bizA: string;
  let bizB: string;
  let codes: string[];

  async function makeBusiness(suffix: string): Promise<string> {
    const merchant = await prisma.merchant.create({
      data: {
        name: `${tag} ${suffix}`,
        email: `${tag}-${suffix}@example.test`,
        business: { create: { name: `${tag} ${suffix}`, slug: `${tag}-${suffix}` } },
      },
      include: { business: true },
    });
    const businessId = merchant.business!.id;
    // Start like a real signup: on the Growth trial.
    await prisma.subscription.create({
      data: {
        businessId,
        plan: 'GROWTH',
        status: 'TRIALING',
        trialEndsAt: new Date(Date.now() + 30 * 86400_000),
      },
    });
    return businessId;
  }

  beforeAll(async () => {
    bizA = await makeBusiness('a');
    bizB = await makeBusiness('b');
    codes = await service.generate(5, tag);
  });

  afterAll(async () => {
    await prisma.lifetimeCode.deleteMany({ where: { batch: tag } });
    await prisma.merchant.deleteMany({ where: { email: { startsWith: tag } } });
    await prisma.$disconnect();
  });

  const tierOf = async (businessId: string) =>
    effectiveTier(await prisma.subscription.findUnique({ where: { businessId } }));

  it('generates the requested number of unique codes', () => {
    expect(codes).toHaveLength(5);
    expect(new Set(codes).size).toBe(5);
  });

  it('one code replaces the trial with a lifetime Starter plan', async () => {
    const state = await service.redeem(bizA, codes[0].toLowerCase(), false);
    expect(state.effectiveTier).toBe('STARTER');
    expect(state.interval).toBe('LIFETIME');
    expect(state.status).toBe('ACTIVE');
    expect(state.trialEndsAt).toBeNull();
    expect(state.currentPeriodEnd).toBeNull();
  });

  it('rejects reusing a code, by the same or another business', async () => {
    await expect(service.redeem(bizA, codes[0], false)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.redeem(bizB, codes[0], false)).rejects.toBeInstanceOf(ConflictException);
  });

  it('stacks to Growth then Pro, and refuses a fourth code', async () => {
    expect((await service.redeem(bizA, codes[1], false)).effectiveTier).toBe('GROWTH');
    expect((await service.redeem(bizA, codes[2], false)).effectiveTier).toBe('PRO');
    await expect(service.redeem(bizA, codes[3], false)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    // The refused code stays unclaimed.
    const unused = await prisma.lifetimeCode.findUnique({ where: { code: codes[3] } });
    expect(unused?.businessId).toBeNull();
  });

  it('only lets one business win a race for the same code', async () => {
    const results = await Promise.allSettled([
      service.redeem(bizB, codes[4], false),
      service.redeem(bizA, codes[4], false), // bizA is full, but also races
      service.redeem(bizB, codes[4], false),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const row = await prisma.lifetimeCode.findUnique({ where: { code: codes[4] } });
    expect(row?.businessId).toBe(bizB);
  });

  it('revoking a refunded code drops the plan one tier, and to Free when none remain', async () => {
    const [first] = await service.revoke([codes[2]]);
    expect(first).toMatchObject({ status: 'revoked', businessId: bizA, newTier: 'GROWTH' });
    expect(await tierOf(bizA)).toBe('GROWTH');

    const rest = await service.revoke([codes[0], codes[1], codes[0], 'SUMO-NOPE-NOPE-NOPE']);
    expect(rest.map((r) => r.status)).toEqual([
      'revoked',
      'revoked',
      'already_revoked',
      'not_found',
    ]);
    expect(await tierOf(bizA)).toBe('FREE');
  });

  it('refuses a revoked code', async () => {
    await expect(service.redeem(bizA, codes[0], false)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lets a business that dropped to Free redeem a fresh code again', async () => {
    const [fresh] = await service.generate(1, tag);
    expect((await service.redeem(bizA, fresh, false)).effectiveTier).toBe('STARTER');
  });

  it('refuses while a paid gateway subscription is still live', async () => {
    await prisma.subscription.update({
      where: { businessId: bizB },
      data: { interval: 'MONTHLY', status: 'ACTIVE', gatewaySubscriptionId: `${tag}-gw` },
    });
    const [fresh] = await service.generate(1, tag);
    await expect(service.redeem(bizB, fresh, false)).rejects.toBeInstanceOf(ConflictException);
  });
});

dbDescribe('Lifetime promo codes with AppSumo codes (database)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PromoService } = require('./promo.service') as typeof import('./promo.service');
  const prisma = new PrismaClient();
  const db = prisma as unknown as PrismaService;
  const lifetime = new LifetimeCodeService(db);
  const promos = new PromoService(db);
  const tag = `ltp-test-${Date.now()}`;
  let biz: string;
  let other: string;

  async function makeBusiness(suffix: string): Promise<string> {
    const m = await prisma.merchant.create({
      data: {
        name: `${tag} ${suffix}`,
        email: `${tag}-${suffix}@example.test`,
        business: { create: { name: `${tag} ${suffix}`, slug: `${tag}-${suffix}` } },
      },
      include: { business: true },
    });
    return m.business!.id;
  }

  beforeAll(async () => {
    biz = await makeBusiness('a');
    other = await makeBusiness('b');
  });

  afterAll(async () => {
    await prisma.lifetimeCode.deleteMany({ where: { batch: tag } });
    await prisma.merchant.deleteMany({ where: { email: { startsWith: tag } } });
    await prisma.promoCode.deleteMany({ where: { code: { startsWith: tag.toUpperCase() } } });
    await prisma.$disconnect();
  });

  const sub = (businessId: string) => prisma.subscription.findUnique({ where: { businessId } });

  it('a lifetime promo grants its plan for good (no end date)', async () => {
    await promos.create({
      code: `${tag}-LIFE`, tier: 'GROWTH', freeMonths: null, maxRedemptions: 5,
    });
    const state = await promos.redeem(biz, `${tag}-life`, false);
    expect(state).toMatchObject({ effectiveTier: 'GROWTH', status: 'ACTIVE', interval: 'LIFETIME' });
    expect(state.trialEndsAt).toBeNull();
  });

  it('AppSumo codes never pull the plan below the lifetime promo, and stack above it', async () => {
    const codes = await lifetime.generate(3, tag);
    expect((await lifetime.redeem(biz, codes[0], false)).effectiveTier).toBe('GROWTH'); // 1 code = Starter < Growth
    expect((await lifetime.redeem(biz, codes[1], false)).effectiveTier).toBe('GROWTH'); // 2 codes = Growth
    expect((await lifetime.redeem(biz, codes[2], false)).effectiveTier).toBe('PRO'); // 3 codes = Pro
    await lifetime.revoke(codes);
    // Every AppSumo code refunded: the lifetime promo still holds.
    expect(await sub(biz)).toMatchObject({ plan: 'GROWTH', status: 'ACTIVE', interval: 'LIFETIME' });
  });

  it('a higher lifetime promo lifts an AppSumo lifetime plan; a lower one is refused', async () => {
    const [c] = await lifetime.generate(1, tag);
    await lifetime.redeem(other, c, false); // Starter for life
    await promos.create({ code: `${tag}-LOW`, tier: 'STARTER', freeMonths: null, maxRedemptions: 5 });
    await expect(promos.redeem(other, `${tag}-LOW`, false)).rejects.toThrow(/lifetime plan/);
    await promos.create({ code: `${tag}-HIGH`, tier: 'PRO', freeMonths: null, maxRedemptions: 5 });
    expect((await promos.redeem(other, `${tag}-HIGH`, false)).effectiveTier).toBe('PRO');
  });

  it('timed promos still expire, and may now run past 36 months', async () => {
    const third = await makeBusiness('c');
    await promos.create({ code: `${tag}-LONG`, tier: 'STARTER', freeMonths: 60, maxRedemptions: 5 });
    const state = await promos.redeem(third, `${tag}-LONG`, false);
    expect(state.status).toBe('TRIALING');
    const days = (new Date(state.trialEndsAt!).getTime() - Date.now()) / 86400_000;
    expect(days).toBeGreaterThan(59 * 30);
  });
});
