import { OrderStatus } from '@prisma/client';
import { menuContext } from './dish-assistant.service';
import { OrderingService } from './ordering.service';
import {
  billTotals,
  canTransition,
  mergeCartLines,
  newTableToken,
  transitionTimestamps,
} from './ordering.util';

describe('ordering rules', () => {
  it('moves orders forward only, and never cancels food already served', () => {
    expect(canTransition('PLACED', 'ACCEPTED')).toBe(true);
    expect(canTransition('PLACED', 'READY')).toBe(true);
    expect(canTransition('READY', 'SERVED')).toBe(true);
    expect(canTransition('READY', 'CANCELLED')).toBe(true);
    expect(canTransition('PREPARING', 'ACCEPTED')).toBe(false);
    expect(canTransition('SERVED', 'CANCELLED')).toBe(false);
    expect(canTransition('CANCELLED', 'PLACED')).toBe(false);
  });

  it('back-fills the accepted and ready times when steps are skipped', () => {
    const now = new Date('2026-11-23T10:00:00Z');
    expect(transitionTimestamps({ acceptedAt: null, readyAt: null }, 'SERVED', now)).toEqual({
      acceptedAt: now,
      readyAt: now,
      servedAt: now,
    });
    const accepted = new Date('2026-11-23T09:50:00Z');
    expect(transitionTimestamps({ acceptedAt: accepted, readyAt: null }, 'PREPARING', now)).toEqual({});
    expect(transitionTimestamps({ acceptedAt: null, readyAt: null }, 'CANCELLED', now)).toEqual({
      cancelledAt: now,
    });
  });

  it('totals a bill in minor units, skipping cancelled orders and rounding tax once', () => {
    const orders = [
      { status: 'SERVED' as OrderStatus, items: [{ unitPriceMinor: 12_000, quantity: 2 }] },
      { status: 'CANCELLED' as OrderStatus, items: [{ unitPriceMinor: 99_900, quantity: 1 }] },
      { status: 'PREPARING' as OrderStatus, items: [{ unitPriceMinor: 4_550, quantity: 1 }] },
    ];
    // 24 000 + 4 550 = 28 550; 5% = 1 427.5 → 1 428
    expect(billTotals(orders, 500)).toEqual({ subtotalMinor: 28_550, taxMinor: 1_428, totalMinor: 29_978 });
    expect(billTotals([], 500)).toEqual({ subtotalMinor: 0, taxMinor: 0, totalMinor: 0 });
  });

  it('merges duplicate cart lines with the same dish and note', () => {
    const merged = mergeCartLines([
      { menuItemId: 'a', quantity: 1, note: ' less sugar ' },
      { menuItemId: 'a', quantity: 2, note: 'less sugar' },
      { menuItemId: 'a', quantity: 1 },
      { menuItemId: 'b', quantity: 1, note: '' },
    ]);
    expect(merged).toEqual([
      { menuItemId: 'a', quantity: 3, note: 'less sugar' },
      { menuItemId: 'a', quantity: 1, note: null },
      { menuItemId: 'b', quantity: 1, note: null },
    ]);
  });

  it('issues URL-safe, unique table tokens', () => {
    const tokens = new Set(Array.from({ length: 200 }, newTableToken));
    expect(tokens.size).toBe(200);
    for (const t of tokens) expect(t).toMatch(/^[A-Za-z0-9_-]{16}$/);
  });

  it('builds a stable menu block for the assistant with tags and best sellers', () => {
    const text = menuContext({
      businessName: 'Brew & Bean',
      currencyCode: 'INR',
      popular: ['Cold coffee'],
      menu: [
        {
          name: 'Paneer tikka',
          category: 'Starters',
          description: 'Char-grilled, medium spicy',
          priceMinor: 24_000,
          isVeg: true,
          isAvailable: true,
          isRecommended: true,
        },
        {
          name: 'Chicken wings',
          category: null,
          description: null,
          priceMinor: 28_000,
          isVeg: false,
          isAvailable: false,
          isRecommended: false,
        },
      ],
    });
    expect(text).toContain('Paneer tikka (₹240.00) [Starters] — veg, chef\'s pick: Char-grilled, medium spicy');
    expect(text).toContain('Chicken wings (₹280.00) — non-veg, sold out today');
    expect(text).toContain('Most ordered lately: Cold coffee.');
  });
});

describe('OrderingService guards', () => {
  const business = {
    id: 'biz_1',
    name: 'Brew & Bean',
    orderingEnabled: true,
    suspendedAt: null,
    orderTaxBps: 500,
    currencyCode: 'INR',
  };
  const table = { id: 'tbl_1', label: 'T1', isActive: true, token: 'tok', business };
  const actor = { businessId: 'biz_1', actorType: 'STAFF' as const, actorId: 'stf_1', name: 'Ravi' };

  function makeService(prisma: Record<string, unknown>) {
    const audit = { record: jest.fn() };
    const assistant = { enabled: false, answer: jest.fn() };
    const config = { webAppUrl: 'https://app.example', apiPublicUrl: 'https://api.example' };
    const service = new OrderingService(
      prisma as never,
      config as never,
      {} as never,
      assistant as never,
      audit as never,
    );
    return { service, audit };
  }

  it('refuses a table whose business switched ordering off', async () => {
    const { service } = makeService({
      diningTable: {
        findUnique: jest.fn(async () => ({ ...table, business: { ...business, orderingEnabled: false } })),
      },
    });
    await expect(service.guestTable('tok')).rejects.toMatchObject({
      response: { code: 'TABLE_NOT_FOUND' },
    });
  });

  it('rejects an order containing a sold-out dish before touching the bill', async () => {
    const transaction = jest.fn();
    const { service } = makeService({
      diningTable: { findUnique: jest.fn(async () => table) },
      menuItem: {
        findMany: jest.fn(async () => [
          { id: 'itm_tea_000001', name: 'Masala chai', isAvailable: true, priceMinor: 6_000 },
          { id: 'itm_cake_00001', name: 'Brownie', isAvailable: false, priceMinor: 15_000 },
        ]),
      },
      $transaction: transaction,
    });
    await expect(
      service.placeOrder('tok', {
        items: [
          { menuItemId: 'itm_tea_000001', quantity: 2 },
          { menuItemId: 'itm_cake_00001', quantity: 1 },
        ],
      }),
    ).rejects.toMatchObject({ response: { code: 'ITEM_UNAVAILABLE' } });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects an order for a dish from another business', async () => {
    const { service } = makeService({
      diningTable: { findUnique: jest.fn(async () => table) },
      menuItem: { findMany: jest.fn(async () => []) },
    });
    await expect(
      service.placeOrder('tok', { items: [{ menuItemId: 'itm_foreign_001', quantity: 1 }] }),
    ).rejects.toMatchObject({ response: { code: 'MENU_CHANGED' } });
  });

  it('blocks an illegal status move', async () => {
    const { service } = makeService({
      order: {
        findFirst: jest.fn(async () => ({ id: 'ord_1', status: 'SERVED', seq: 1, table: { label: 'T1' } })),
      },
    });
    await expect(service.updateOrderStatus(actor, 'ord_1', 'CANCELLED', 'oops')).rejects.toMatchObject({
      response: { code: 'INVALID_ORDER_STATUS' },
    });
  });

  it('needs a reason to cancel, and reports a lost race instead of double-applying', async () => {
    const updateMany = jest.fn(async () => ({ count: 0 }));
    const { service } = makeService({
      order: {
        findFirst: jest.fn(async () => ({
          id: 'ord_1',
          status: 'PLACED',
          seq: 1,
          acceptedAt: null,
          readyAt: null,
          table: { label: 'T1' },
        })),
        updateMany,
      },
    });
    await expect(service.updateOrderStatus(actor, 'ord_1', 'CANCELLED')).rejects.toMatchObject({
      response: { code: 'REASON_REQUIRED' },
    });
    await expect(service.updateOrderStatus(actor, 'ord_1', 'ACCEPTED')).rejects.toMatchObject({
      response: { code: 'ORDER_CHANGED' },
    });
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ord_1', status: 'PLACED' } }),
    );
  });

  it('will not settle a bill while orders are still being prepared', async () => {
    const updateMany = jest.fn();
    const { service, audit } = makeService({
      tableBill: {
        findFirst: jest.fn(async () => ({
          id: 'bill_1',
          status: 'OPEN',
          taxBps: 500,
          table: { label: 'T1' },
          orders: [
            { status: 'SERVED', items: [{ unitPriceMinor: 10_000, quantity: 1 }] },
            { status: 'PREPARING', items: [{ unitPriceMinor: 5_000, quantity: 1 }] },
          ],
        })),
        updateMany,
      },
    });
    await expect(service.settleBill(actor, 'bill_1', 'CASH')).rejects.toMatchObject({
      response: { code: 'ORDERS_IN_PROGRESS' },
    });
    expect(updateMany).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});
