import { PrismaClient } from '@prisma/client';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PromoService, batchPrefix } from './promo.service';

describe('batchPrefix', () => {
  it('uses the admin’s prefix, cleaned and uppercased', () => {
    expect(batchPrefix(' diwali-26 ', 'ignored')).toBe('DIWALI26');
  });

  it('derives a prefix from the batch name when none is given', () => {
    expect(batchPrefix(undefined, 'Diwali influencers')).toBe('DIWALIINFL');
    expect(batchPrefix('', 'Café Mumbai 2026')).toBe('CAFMUMBAI2');
  });

  it('falls back to PROMO when the name has too few usable characters', () => {
    expect(batchPrefix(null, 'A')).toBe('PROMO');
    expect(batchPrefix(null, '!!')).toBe('PROMO');
  });

  it('rejects prefixes that are too short or reserved for lifetime codes', () => {
    expect(() => batchPrefix('X', 'Batch')).toThrow(BadRequestException);
    expect(() => batchPrefix('sumo', 'Batch')).toThrow(/reserved/);
  });
});

describe('PromoService batches', () => {
  function makeService() {
    const created: Array<Record<string, unknown>> = [];
    const tx = {
      promoBatch: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'batch_1',
          createdAt: new Date(),
          ...data,
        })),
      },
      promoCode: {
        createMany: jest.fn(async ({ data }: { data: Array<Record<string, unknown>> }) => {
          created.push(...data);
          return { count: data.length };
        }),
        findMany: jest.fn(async ({ where }: { where: { code: { in: string[] } } }) =>
          where.code.in.map((code) => ({ code })),
        ),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
      promoBatch: { findUnique: jest.fn(async () => null) },
      promoCode: { findMany: jest.fn(async () => []), updateMany: jest.fn() },
    };
    return { service: new PromoService(prisma as never), prisma, tx, created };
  }

  it('mints unique one-use codes that share the batch’s plan and expiry', async () => {
    const { service, created } = makeService();
    const expiresAt = new Date('2027-01-31T00:00:00Z');

    const { batch, codes } = await service.createBatch({
      label: 'Diwali influencers',
      prefix: 'DIWALI',
      count: 25,
      tier: 'GROWTH',
      freeMonths: 3,
      expiresAt,
    });

    expect(batch).toMatchObject({ prefix: 'DIWALI', codeCount: 25, tier: 'GROWTH', freeMonths: 3 });
    expect(codes).toHaveLength(25);
    expect(new Set(codes).size).toBe(25);
    for (const code of codes) expect(code).toMatch(/^DIWALI-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(created).toHaveLength(25);
    for (const row of created) {
      expect(row).toMatchObject({
        maxRedemptions: 1,
        batchId: 'batch_1',
        tier: 'GROWTH',
        freeMonths: 3,
        expiresAt,
      });
    }
  });

  it('tops up when a generated code already existed, so the count stays exact', async () => {
    const { service, tx } = makeService();
    // First insert "loses" one code to a clash; the loop must mint one more.
    tx.promoCode.findMany
      .mockImplementationOnce(async ({ where }) => where.code.in.slice(1).map((code) => ({ code })))
      .mockImplementation(async ({ where }) => where.code.in.map((code) => ({ code })));

    const { codes } = await service.createBatch({ label: 'Partners', count: 10, tier: 'PRO', freeMonths: 1 });

    expect(codes).toHaveLength(10);
    expect(tx.promoCode.createMany).toHaveBeenCalledTimes(2);
  });

  it('refuses an empty or oversized batch', async () => {
    const { service } = makeService();
    const base = { label: 'Batch', tier: 'GROWTH' as const, freeMonths: 3 };
    await expect(service.createBatch({ ...base, count: 0 })).rejects.toThrow(BadRequestException);
    await expect(service.createBatch({ ...base, count: 5001 })).rejects.toThrow(BadRequestException);
  });

  it('lists only single codes in the main list', async () => {
    const { service, prisma } = makeService();
    await service.list();
    expect(prisma.promoCode.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { batchId: null } }),
    );
  });

  it('switching a batch off needs an existing batch', async () => {
    const { service, prisma } = makeService();
    await expect(service.setBatchActive('missing', false)).rejects.toThrow(NotFoundException);
    expect(prisma.promoCode.updateMany).not.toHaveBeenCalled();
  });
});

/**
 * Opt-in: runs the real redeem path against a migrated local Postgres.
 *   PROMO_DB_TEST=1 npx jest promo-batch
 * Every row it creates is removed afterwards.
 */
const dbDescribe = process.env.PROMO_DB_TEST === '1' ? describe : describe.skip;

dbDescribe('PromoService batches (database)', () => {
  const prisma = new PrismaClient();
  const service = new PromoService(prisma as unknown as PrismaService);
  const tag = `pb-test-${Date.now()}`;
  let batchId: string;
  let codes: string[];
  let bizA: string;
  let bizB: string;

  async function makeBusiness(suffix: string): Promise<string> {
    const merchant = await prisma.merchant.create({
      data: {
        name: `${tag} ${suffix}`,
        email: `${tag}-${suffix}@example.test`,
        business: { create: { name: `${tag} ${suffix}`, slug: `${tag}-${suffix}` } },
      },
      include: { business: true },
    });
    return merchant.business!.id;
  }

  beforeAll(async () => {
    bizA = await makeBusiness('a');
    bizB = await makeBusiness('b');
    const created = await service.createBatch({
      label: tag,
      prefix: 'PBTEST',
      count: 3,
      tier: 'PRO',
      freeMonths: 2,
    });
    batchId = created.batch.id;
    codes = created.codes;
  });

  afterAll(async () => {
    await prisma.merchant.deleteMany({ where: { email: { startsWith: tag } } });
    await prisma.promoCode.deleteMany({ where: { batchId } });
    await prisma.promoBatch.deleteMany({ where: { id: batchId } });
    await prisma.$disconnect();
  });

  it('grants the batch’s plan, and each code works only once', async () => {
    const state = await service.redeem(bizA, codes[0].toLowerCase(), false);
    expect(state).toMatchObject({ plan: 'PRO', status: 'TRIALING' });

    await expect(service.redeem(bizB, codes[0], false)).rejects.toThrow(ConflictException);
  });

  it('a business still gets only one promo, even from a batch', async () => {
    await expect(service.redeem(bizA, codes[1], false)).rejects.toThrow(
      'You have already redeemed a promo code.',
    );
    // The failed attempt must not have used up the code.
    const row = await prisma.promoCode.findUnique({ where: { code: codes[1] } });
    expect(row?.redeemedCount).toBe(0);
  });

  it('switching the batch off stops its unused codes; switching on restores them', async () => {
    const off = await service.setBatchActive(batchId, false);
    expect(off.activeCount).toBe(0);
    await expect(service.redeem(bizB, codes[1], false)).rejects.toThrow(NotFoundException);

    await service.setBatchActive(batchId, true);
    await expect(service.redeem(bizB, codes[1], false)).resolves.toMatchObject({ plan: 'PRO' });
  });

  it('reports who redeemed which code, and keeps batch codes out of the single list', async () => {
    const { codes: rows } = await service.batchCodes(batchId);
    const byCode = new Map(rows.map((r) => [r.code, r]));
    expect(byCode.get(codes[0])?.businessName).toBe(`${tag} a`);
    expect(byCode.get(codes[1])?.businessName).toBe(`${tag} b`);
    expect(byCode.get(codes[2])?.redeemedAt).toBeNull();

    const summary = (await service.listBatches()).find((b) => b.batch.id === batchId);
    expect(summary).toMatchObject({ redeemedCount: 2, activeCount: 3 });
    const singles = await service.list();
    expect(singles.some((p) => p.batchId === batchId)).toBe(false);
  });
});
