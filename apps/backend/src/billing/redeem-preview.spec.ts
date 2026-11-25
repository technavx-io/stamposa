import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { LifetimeCodeService } from './lifetime-code.service';
import { PromoService } from './promo.service';

const prismaWith = (model: 'promoCode' | 'lifetimeCode', row: unknown) =>
  ({ [model]: { findUnique: jest.fn(async () => row) } }) as never;

describe('PromoService.preview', () => {
  const promo = {
    id: 'p1',
    code: 'FOUNDERS',
    tier: 'GROWTH',
    freeMonths: 6,
    maxRedemptions: 30,
    redeemedCount: 3,
    active: true,
    expiresAt: null,
  };

  it('describes what a valid code grants, matching codes case-insensitively', async () => {
    const prisma = prismaWith('promoCode', promo);
    await expect(new PromoService(prisma).preview(' founders ')).resolves.toEqual({
      tier: 'GROWTH',
      freeMonths: 6,
    });
    expect((prisma as any).promoCode.findUnique).toHaveBeenCalledWith({ where: { code: 'FOUNDERS' } });
  });

  it('reports a lifetime promo as null free months', async () => {
    const service = new PromoService(prismaWith('promoCode', { ...promo, freeMonths: null }));
    await expect(service.preview('FOUNDERS')).resolves.toEqual({ tier: 'GROWTH', freeMonths: null });
  });

  it('rejects unknown, disabled, expired and used-up codes without claiming anything', async () => {
    await expect(new PromoService(prismaWith('promoCode', null)).preview('NOPE')).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      new PromoService(prismaWith('promoCode', { ...promo, active: false })).preview('FOUNDERS'),
    ).rejects.toThrow(NotFoundException);
    await expect(
      new PromoService(
        prismaWith('promoCode', { ...promo, expiresAt: new Date(Date.now() - 1000) }),
      ).preview('FOUNDERS'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      new PromoService(prismaWith('promoCode', { ...promo, redeemedCount: 30 })).preview('FOUNDERS'),
    ).rejects.toThrow('All spots for this code have been claimed.');
    await expect(
      new PromoService(
        prismaWith('promoCode', { ...promo, maxRedemptions: 1, redeemedCount: 1 }),
      ).preview('DIWALI-7KQ4-XM2P-9HTA'),
    ).rejects.toThrow('That code has already been redeemed.');
  });
});

describe('LifetimeCodeService.preview', () => {
  const row = { id: 'l1', code: 'SUMO-AAAA-BBBB-CCCC', businessId: null, revokedAt: null };

  it('shows the first-code plan for an unclaimed code', async () => {
    const service = new LifetimeCodeService(prismaWith('lifetimeCode', row));
    await expect(service.preview('sumo-aaaa-bbbb-cccc')).resolves.toEqual({ tier: 'STARTER' });
  });

  it('rejects revoked and already-claimed codes', async () => {
    await expect(
      new LifetimeCodeService(prismaWith('lifetimeCode', { ...row, revokedAt: new Date() })).preview(
        row.code,
      ),
    ).rejects.toThrow(NotFoundException);
    await expect(
      new LifetimeCodeService(prismaWith('lifetimeCode', { ...row, businessId: 'biz' })).preview(
        row.code,
      ),
    ).rejects.toThrow(ConflictException);
  });
});
