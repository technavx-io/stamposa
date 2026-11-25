import { ApiClient, customerClient, merchantClient, staffClient } from './client';

// ── Types (mirror apps/backend/src/ordering/ordering.service.ts) ─────────

export type OrderStatus = 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'SERVED' | 'CANCELLED';
export type PaymentMethod = 'CASH' | 'CARD' | 'UPI' | 'OTHER';

export interface MenuItem {
  id: string;
  categoryId: string | null;
  name: string;
  description: string | null;
  priceMinor: number;
  isVeg: boolean | null;
  isAvailable: boolean;
  isRecommended: boolean;
  sortOrder: number;
}

export interface MenuCategory {
  id: string;
  name: string;
  sortOrder: number;
  items: MenuItem[];
}

export interface Menu {
  categories: MenuCategory[];
  uncategorized: MenuItem[];
}

export interface DiningTable {
  id: string;
  label: string;
  isActive: boolean;
  orderUrl: string;
  hasOpenBill: boolean;
}

export interface OrderingSettings {
  orderingEnabled: boolean;
  currencyCode: string;
  orderTaxBps: number;
  assistantAvailable: boolean;
}

export interface MerchantOrdering extends OrderingSettings {
  menu: Menu;
  tables: DiningTable[];
}

export interface OrderLine {
  name: string;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  note: string | null;
}

export interface Order {
  id: string;
  seq: number;
  status: OrderStatus;
  note: string | null;
  cancelReason: string | null;
  handledByName: string | null;
  placedAt: string;
  acceptedAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  cancelledAt: string | null;
  totalMinor: number;
  items: OrderLine[];
}

export interface Bill {
  id: string;
  status: 'OPEN' | 'PAID';
  taxBps: number;
  openedAt: string;
  billRequestedAt: string | null;
  paidAt: string | null;
  paymentMethod: string | null;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  orders: Order[];
}

export interface DishQuestion {
  id: string;
  question: string;
  dishName: string | null;
  wantsStaff: boolean;
  aiAnswer: string | null;
  staffAnswer: string | null;
  staffName: string | null;
  createdAt: string;
  answeredAt: string | null;
}

export interface GuestTable {
  business: {
    name: string;
    logoUrl: string | null;
    brandColor: string | null;
    currencyCode: string;
    orderTaxBps: number;
  };
  table: { label: string };
  assistantEnabled: boolean;
  menu: Menu;
}

export interface GuestStatus {
  bill: Bill | null;
  questions: DishQuestion[];
  recentlyPaid: { paidAt: string; totalMinor: number } | null;
}

export interface Board {
  currencyCode: string;
  orderingEnabled: boolean;
  orders: Array<Order & { tableLabel: string; billId: string }>;
  bills: Array<Bill & { tableLabel: string; activeOrderCount: number }>;
  questions: Array<DishQuestion & { tableLabel: string }>;
}

export interface CartLine {
  menuItemId: string;
  quantity: number;
  note?: string;
}

export type MenuItemInput = {
  name: string;
  description?: string | null;
  priceMinor: number;
  categoryId?: string | null;
  isVeg?: boolean | null;
  isAvailable?: boolean;
  isRecommended?: boolean;
};

// ── Guest (anonymous — the table token is the credential) ─────────────────

const guestPath = (token: string) => `/public/tables/${encodeURIComponent(token)}`;

export const guestOrderingApi = {
  table: (token: string) => customerClient.get<GuestTable>(guestPath(token), { anonymous: true }),
  status: (token: string) =>
    customerClient.get<GuestStatus>(`${guestPath(token)}/status`, {
      anonymous: true,
    }),
  /** Reuse `idempotencyKey` when retrying the same cart so it can't be ordered twice. */
  placeOrder: (
    token: string,
    items: CartLine[],
    note: string | undefined,
    idempotencyKey: string,
  ) =>
    customerClient.post<Order>(
      `${guestPath(token)}/orders`,
      { items, note },
      { anonymous: true, idempotencyKey },
    ),
  requestBill: (token: string) =>
    customerClient.post<GuestStatus>(`${guestPath(token)}/bill-request`, undefined, {
      anonymous: true,
    }),
  ask: (token: string, input: { question: string; menuItemId?: string; wantsStaff?: boolean }) =>
    customerClient.post<DishQuestion>(`${guestPath(token)}/questions`, input, {
      anonymous: true,
    }),
  escalate: (token: string, questionId: string) =>
    customerClient.post<DishQuestion>(
      `${guestPath(token)}/questions/${questionId}/escalate`,
      undefined,
      { anonymous: true },
    ),
};

// ── Counter board (staff or owner session) ────────────────────────────────

export function boardApi(client: ApiClient) {
  return {
    board: () => client.get<Board>('/ordering/board'),
    setStatus: (orderId: string, status: OrderStatus, reason?: string) =>
      client.post<Order>(`/ordering/orders/${orderId}/status`, {
        status,
        reason,
      }),
    settle: (billId: string, paymentMethod: PaymentMethod) =>
      client.post<Bill>(`/ordering/bills/${billId}/settle`, { paymentMethod }),
    answer: (questionId: string, answer: string) =>
      client.post<DishQuestion>(`/ordering/questions/${questionId}/answer`, {
        answer,
      }),
  };
}

export type BoardApi = ReturnType<typeof boardApi>;
export const staffBoardApi = boardApi(staffClient);
export const merchantBoardApi = boardApi(merchantClient);

// ── Owner: settings, menu, tables ─────────────────────────────────────────

export const merchantOrderingApi = {
  overview: () => merchantClient.get<MerchantOrdering>('/merchant/ordering'),
  updateSettings: (data: Partial<Omit<OrderingSettings, 'assistantAvailable'>>) =>
    merchantClient.patch<OrderingSettings>('/merchant/ordering/settings', data),
  createCategory: (name: string) =>
    merchantClient.post<MenuCategory>('/merchant/ordering/categories', {
      name,
    }),
  updateCategory: (id: string, data: { name?: string; sortOrder?: number }) =>
    merchantClient.patch<void>(`/merchant/ordering/categories/${id}`, data),
  deleteCategory: (id: string) =>
    merchantClient.delete<void>(`/merchant/ordering/categories/${id}`),
  createItem: (data: MenuItemInput) =>
    merchantClient.post<MenuItem>('/merchant/ordering/items', data),
  updateItem: (id: string, data: Partial<MenuItemInput> & { sortOrder?: number }) =>
    merchantClient.patch<MenuItem>(`/merchant/ordering/items/${id}`, data),
  deleteItem: (id: string) => merchantClient.delete<void>(`/merchant/ordering/items/${id}`),
  createTable: (label: string) =>
    merchantClient.post<DiningTable>('/merchant/ordering/tables', { label }),
  updateTable: (id: string, data: { label?: string; isActive?: boolean }) =>
    merchantClient.patch<void>(`/merchant/ordering/tables/${id}`, data),
  rotateTable: (id: string) =>
    merchantClient.post<DiningTable>(`/merchant/ordering/tables/${id}/rotate`),
  deleteTable: (id: string) => merchantClient.delete<void>(`/merchant/ordering/tables/${id}`),
  tableQr: (id: string) =>
    merchantClient.get<{ label: string; orderUrl: string; qrDataUrl: string }>(
      `/merchant/ordering/tables/${id}/qr?size=512`,
    ),
  tableQrPngPath: (id: string) => `/merchant/ordering/tables/${id}/qr.png`,
};

// ── Formatting ────────────────────────────────────────────────────────────

export function formatMoney(minor: number, currencyCode: string): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currencyCode,
      minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(minor / 100);
  } catch {
    return `${currencyCode} ${(minor / 100).toFixed(2)}`;
  }
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PLACED: 'Sent to counter',
  ACCEPTED: 'Accepted',
  PREPARING: 'Being prepared',
  READY: 'Ready — on its way',
  SERVED: 'Served',
  CANCELLED: 'Cancelled',
};

/** Every menu item in display order, sections first. */
export function allMenuItems(menu: Menu): MenuItem[] {
  return [...menu.categories.flatMap((c) => c.items), ...menu.uncategorized];
}
