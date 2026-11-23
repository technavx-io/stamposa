import { randomBytes } from 'crypto';
import { OrderStatus } from '@prisma/client';

/** Orders the kitchen still has to deal with. */
export const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.PLACED,
  OrderStatus.ACCEPTED,
  OrderStatus.PREPARING,
  OrderStatus.READY,
];

/**
 * Allowed moves on the counter board. Steps may be skipped forward (a quick
 * drink can go straight from PLACED to READY) but never backwards, and once
 * food is on the table it can no longer be cancelled.
 */
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['ACCEPTED', 'PREPARING', 'READY', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'READY', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['SERVED', 'CANCELLED'],
  SERVED: [],
  CANCELLED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Timestamp columns to stamp when an order moves into `to`. */
export function transitionTimestamps(
  order: { acceptedAt: Date | null; readyAt: Date | null },
  to: OrderStatus,
  now: Date,
): Partial<Record<'acceptedAt' | 'readyAt' | 'servedAt' | 'cancelledAt', Date>> {
  if (to === 'CANCELLED') return { cancelledAt: now };
  const stamps: Partial<Record<'acceptedAt' | 'readyAt' | 'servedAt', Date>> = {};
  if (!order.acceptedAt) stamps.acceptedAt = now;
  if ((to === 'READY' || to === 'SERVED') && !order.readyAt) stamps.readyAt = now;
  if (to === 'SERVED') stamps.servedAt = now;
  return stamps;
}

export interface PricedLine {
  unitPriceMinor: number;
  quantity: number;
}

export interface BillTotals {
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
}

/**
 * Bill maths in integer minor units. Cancelled orders never count. Tax is
 * rounded half-up once on the subtotal (not per line) so the printed bill
 * always adds up.
 */
export function billTotals(
  orders: Array<{ status: OrderStatus; items: PricedLine[] }>,
  taxBps: number,
): BillTotals {
  const subtotalMinor = orders
    .filter((o) => o.status !== 'CANCELLED')
    .reduce((sum, o) => sum + orderSubtotal(o.items), 0);
  const taxMinor = Math.round((subtotalMinor * taxBps) / 10_000);
  return { subtotalMinor, taxMinor, totalMinor: subtotalMinor + taxMinor };
}

export function orderSubtotal(items: PricedLine[]): number {
  return items.reduce((sum, i) => sum + i.unitPriceMinor * i.quantity, 0);
}

/**
 * Collapses duplicate lines (same dish, same note) so a guest tapping "+"
 * on two cards for the same dish produces one line with quantity 2.
 */
export function mergeCartLines<T extends { menuItemId: string; quantity: number; note?: string | null }>(
  lines: T[],
): T[] {
  const merged = new Map<string, T>();
  for (const line of lines) {
    const note = line.note?.trim() || null;
    const key = `${line.menuItemId}\u0000${note ?? ''}`;
    const existing = merged.get(key);
    if (existing) existing.quantity += line.quantity;
    else merged.set(key, { ...line, note });
  }
  return [...merged.values()];
}

/** Unguessable part of the table QR link (16 URL-safe chars, 96 bits). */
export function newTableToken(): string {
  return randomBytes(12).toString('base64url');
}

/** Renders a minor-unit amount for prompts and logs ("₹180.00"). */
export function formatMoney(minor: number, currencyCode: string): string {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currencyCode }).format(
      minor / 100,
    );
  } catch {
    return `${currencyCode} ${(minor / 100).toFixed(2)}`;
  }
}
