import { Injectable } from '@nestjs/common';
import {
  Business,
  DishQuestion,
  MenuCategory,
  MenuItem,
  Order,
  OrderItem,
  OrderStatus,
  Prisma,
  TableBill,
  TableBillStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { badRequest, conflict, notFound } from '../common/exceptions';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../prisma/prisma.service';
import { QrService } from '../qr/qr.service';
import { DishAssistantService } from './dish-assistant.service';
import {
  AskQuestionDto,
  CategoryDto,
  MenuItemDto,
  PaymentMethod,
  PlaceOrderDto,
  UpdateCategoryDto,
  UpdateMenuItemDto,
  UpdateOrderingSettingsDto,
  UpdateTableDto,
} from './dto/ordering.dto';
import {
  ACTIVE_ORDER_STATUSES,
  billTotals,
  canTransition,
  mergeCartLines,
  newTableToken,
  orderSubtotal,
  transitionTimestamps,
} from './ordering.util';

/** Who is working the board — staff member or the owner. */
export interface BoardActor {
  businessId: string;
  actorType: 'STAFF' | 'MERCHANT';
  actorId: string;
  name: string;
}

// ── Response shapes ────────────────────────────────────────────────────────

export interface MenuItemView {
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

export interface MenuCategoryView {
  id: string;
  name: string;
  sortOrder: number;
  items: MenuItemView[];
}

export interface MenuView {
  categories: MenuCategoryView[];
  /** Items not filed under any category. */
  uncategorized: MenuItemView[];
}

export interface TableView {
  id: string;
  label: string;
  isActive: boolean;
  orderUrl: string;
  hasOpenBill: boolean;
}

export interface OrderingSettingsView {
  orderingEnabled: boolean;
  currencyCode: string;
  orderTaxBps: number;
  assistantAvailable: boolean;
}

export interface MerchantOrderingView extends OrderingSettingsView {
  menu: MenuView;
  tables: TableView[];
}

export interface OrderLineView {
  name: string;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  note: string | null;
}

export interface OrderView {
  id: string;
  seq: number;
  status: OrderStatus;
  note: string | null;
  cancelReason: string | null;
  handledByName: string | null;
  placedAt: Date;
  acceptedAt: Date | null;
  readyAt: Date | null;
  servedAt: Date | null;
  cancelledAt: Date | null;
  totalMinor: number;
  items: OrderLineView[];
}

export interface BillView {
  id: string;
  status: TableBillStatus;
  taxBps: number;
  openedAt: Date;
  billRequestedAt: Date | null;
  paidAt: Date | null;
  paymentMethod: string | null;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  orders: OrderView[];
}

export interface QuestionView {
  id: string;
  question: string;
  dishName: string | null;
  wantsStaff: boolean;
  aiAnswer: string | null;
  staffAnswer: string | null;
  staffName: string | null;
  createdAt: Date;
  answeredAt: Date | null;
}

export interface GuestTableView {
  business: {
    name: string;
    logoUrl: string | null;
    brandColor: string | null;
    currencyCode: string;
    orderTaxBps: number;
  };
  table: { label: string };
  assistantEnabled: boolean;
  menu: MenuView;
}

export interface GuestStatusView {
  bill: BillView | null;
  questions: QuestionView[];
  /** The last sitting, briefly, so the guests who just paid see it closed. */
  recentlyPaid: { paidAt: Date; totalMinor: number } | null;
}

export interface BoardBillView extends BillView {
  tableLabel: string;
  activeOrderCount: number;
}

export interface BoardView {
  currencyCode: string;
  orderingEnabled: boolean;
  orders: Array<OrderView & { tableLabel: string; billId: string }>;
  bills: BoardBillView[];
  questions: Array<QuestionView & { tableLabel: string }>;
}

// ── Limits ─────────────────────────────────────────────────────────────────

const MAX_MENU_ITEMS = 300;
const MAX_TABLES = 200;
/** AI answers per sitting; beyond this, questions go to staff. */
const MAX_AI_ANSWERS_PER_BILL = 25;
const MAX_QUESTIONS_PER_BILL = 60;
const RECENTLY_PAID_MS = 10 * 60 * 1000;

type OrderWithItems = Order & { items: OrderItem[] };
type BillWithOrders = TableBill & { orders: OrderWithItems[] };
type QuestionWithDish = DishQuestion & { menuItem: { name: string } | null };

const ordersInclude = {
  orders: { include: { items: true }, orderBy: { seq: 'asc' } },
} satisfies Prisma.TableBillInclude;

@Injectable()
export class OrderingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly qr: QrService,
    private readonly assistant: DishAssistantService,
    private readonly audit: AuditService,
  ) {}

  // ── Merchant: overview & settings ────────────────────────────────────────

  async merchantView(business: Business): Promise<MerchantOrderingView> {
    const [menu, tables] = await Promise.all([this.menu(business.id), this.listTables(business.id)]);
    return { ...this.settings(business), menu, tables };
  }

  async updateSettings(
    business: Business,
    dto: UpdateOrderingSettingsDto,
  ): Promise<OrderingSettingsView> {
    const updated = await this.prisma.business.update({
      where: { id: business.id },
      data: {
        ...(dto.orderingEnabled !== undefined ? { orderingEnabled: dto.orderingEnabled } : {}),
        ...(dto.currencyCode !== undefined ? { currencyCode: dto.currencyCode } : {}),
        ...(dto.orderTaxBps !== undefined ? { orderTaxBps: dto.orderTaxBps } : {}),
      },
    });
    return this.settings(updated);
  }

  private settings(business: Business): OrderingSettingsView {
    return {
      orderingEnabled: business.orderingEnabled,
      currencyCode: business.currencyCode,
      orderTaxBps: business.orderTaxBps,
      assistantAvailable: this.assistant.enabled,
    };
  }

  // ── Merchant: menu ───────────────────────────────────────────────────────

  async menu(businessId: string, opts: { availableOnly?: boolean } = {}): Promise<MenuView> {
    const [categories, items] = await Promise.all([
      this.prisma.menuCategory.findMany({
        where: { businessId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.menuItem.findMany({
        where: { businessId, ...(opts.availableOnly ? { isAvailable: true } : {}) },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);
    return groupMenu(categories, items);
  }

  async createCategory(businessId: string, dto: CategoryDto): Promise<MenuCategoryView> {
    const sortOrder = dto.sortOrder ?? (await this.prisma.menuCategory.count({ where: { businessId } }));
    const category = await this.prisma.menuCategory.create({
      data: { businessId, name: dto.name, sortOrder },
    });
    return { id: category.id, name: category.name, sortOrder: category.sortOrder, items: [] };
  }

  async updateCategory(businessId: string, id: string, dto: UpdateCategoryDto): Promise<void> {
    await this.requireCategory(businessId, id);
    await this.prisma.menuCategory.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });
  }

  /** Dishes in a deleted category stay on the menu, uncategorised. */
  async deleteCategory(businessId: string, id: string): Promise<void> {
    await this.requireCategory(businessId, id);
    await this.prisma.menuCategory.delete({ where: { id } });
  }

  async createItem(businessId: string, dto: MenuItemDto): Promise<MenuItemView> {
    const count = await this.prisma.menuItem.count({ where: { businessId } });
    if (count >= MAX_MENU_ITEMS) {
      throw badRequest('MENU_FULL', `A menu can hold up to ${MAX_MENU_ITEMS} dishes.`);
    }
    if (dto.categoryId) await this.requireCategory(businessId, dto.categoryId);
    const item = await this.prisma.menuItem.create({
      data: {
        businessId,
        categoryId: dto.categoryId ?? null,
        name: dto.name,
        description: dto.description || null,
        priceMinor: dto.priceMinor,
        isVeg: dto.isVeg ?? null,
        isAvailable: dto.isAvailable ?? true,
        isRecommended: dto.isRecommended ?? false,
        sortOrder: dto.sortOrder ?? count,
      },
    });
    return itemView(item);
  }

  async updateItem(businessId: string, id: string, dto: UpdateMenuItemDto): Promise<MenuItemView> {
    await this.requireItem(businessId, id);
    if (dto.categoryId) await this.requireCategory(businessId, dto.categoryId);
    const item = await this.prisma.menuItem.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined ? { description: dto.description || null } : {}),
        ...(dto.priceMinor !== undefined ? { priceMinor: dto.priceMinor } : {}),
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId || null } : {}),
        ...(dto.isVeg !== undefined ? { isVeg: dto.isVeg } : {}),
        ...(dto.isAvailable !== undefined ? { isAvailable: dto.isAvailable } : {}),
        ...(dto.isRecommended !== undefined ? { isRecommended: dto.isRecommended } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });
    return itemView(item);
  }

  /** Past bills keep the dish name and price they were ordered at. */
  async deleteItem(businessId: string, id: string): Promise<void> {
    await this.requireItem(businessId, id);
    await this.prisma.menuItem.delete({ where: { id } });
  }

  // ── Merchant: tables ─────────────────────────────────────────────────────

  async listTables(businessId: string): Promise<TableView[]> {
    const tables = await this.prisma.diningTable.findMany({
      where: { businessId },
      include: { bills: { where: { status: TableBillStatus.OPEN }, select: { id: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return tables
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
      .map((t) => ({
        id: t.id,
        label: t.label,
        isActive: t.isActive,
        orderUrl: this.orderUrl(t.token),
        hasOpenBill: t.bills.length > 0,
      }));
  }

  async createTable(businessId: string, label: string): Promise<TableView> {
    const count = await this.prisma.diningTable.count({ where: { businessId } });
    if (count >= MAX_TABLES) {
      throw badRequest('TOO_MANY_TABLES', `You can add up to ${MAX_TABLES} tables.`);
    }
    try {
      const table = await this.prisma.diningTable.create({
        data: { businessId, label, token: newTableToken() },
      });
      return { id: table.id, label: table.label, isActive: true, orderUrl: this.orderUrl(table.token), hasOpenBill: false };
    } catch (e) {
      throw duplicateLabel(e) ?? e;
    }
  }

  async updateTable(businessId: string, id: string, dto: UpdateTableDto): Promise<void> {
    await this.requireTable(businessId, id);
    try {
      await this.prisma.diningTable.update({
        where: { id },
        data: {
          ...(dto.label !== undefined ? { label: dto.label } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
    } catch (e) {
      throw duplicateLabel(e) ?? e;
    }
  }

  /** Invalidates the printed QR — for when a link has leaked. */
  async rotateTableToken(businessId: string, id: string): Promise<TableView> {
    await this.requireTable(businessId, id);
    await this.prisma.diningTable.update({ where: { id }, data: { token: newTableToken() } });
    const tables = await this.listTables(businessId);
    return tables.find((t) => t.id === id)!;
  }

  /** Deleting would erase sales history, so tables that ever billed can only be switched off. */
  async deleteTable(businessId: string, id: string): Promise<void> {
    await this.requireTable(businessId, id);
    const bills = await this.prisma.tableBill.count({ where: { tableId: id } });
    if (bills > 0) {
      throw conflict(
        'TABLE_HAS_HISTORY',
        'This table has past bills. Switch it off instead so its history is kept.',
      );
    }
    await this.prisma.diningTable.delete({ where: { id } });
  }

  async tableQr(
    businessId: string,
    id: string,
    size: number,
  ): Promise<{ label: string; orderUrl: string; qrDataUrl: string }> {
    const table = await this.requireTable(businessId, id);
    const orderUrl = this.orderUrl(table.token);
    return { label: table.label, orderUrl, qrDataUrl: await this.qr.toDataUrl(orderUrl, clampQr(size)) };
  }

  async tableQrPng(businessId: string, id: string, size: number): Promise<{ label: string; png: Buffer }> {
    const table = await this.requireTable(businessId, id);
    return { label: table.label, png: await this.qr.toPngBuffer(this.orderUrl(table.token), clampQr(size)) };
  }

  private orderUrl(token: string): string {
    return `${this.config.webAppUrl}/t/${token}`;
  }

  // ── Guest (by table token) ───────────────────────────────────────────────

  async guestTable(token: string): Promise<GuestTableView> {
    const { table, business } = await this.resolveGuestTable(token);
    const menu = await this.menu(business.id);
    return {
      business: {
        name: business.name,
        logoUrl: business.logoPath ? `${this.config.apiPublicUrl}${business.logoPath}` : null,
        brandColor: business.brandColor,
        currencyCode: business.currencyCode,
        orderTaxBps: business.orderTaxBps,
      },
      table: { label: table.label },
      assistantEnabled: this.assistant.enabled,
      menu,
    };
  }

  async guestStatus(token: string): Promise<GuestStatusView> {
    const { table } = await this.resolveGuestTable(token);
    const bill = await this.prisma.tableBill.findUnique({
      where: { openKey: table.id },
      include: ordersInclude,
    });
    if (bill) {
      const questions = await this.prisma.dishQuestion.findMany({
        where: { billId: bill.id },
        include: { menuItem: { select: { name: true } } },
        orderBy: { createdAt: 'asc' },
      });
      return { bill: billView(bill), questions: questions.map(questionView), recentlyPaid: null };
    }

    const lastPaid = await this.prisma.tableBill.findFirst({
      where: {
        tableId: table.id,
        status: TableBillStatus.PAID,
        paidAt: { gte: new Date(Date.now() - RECENTLY_PAID_MS) },
      },
      include: ordersInclude,
      orderBy: { paidAt: 'desc' },
    });
    return {
      bill: null,
      questions: [],
      recentlyPaid: lastPaid
        ? { paidAt: lastPaid.paidAt!, totalMinor: billView(lastPaid).totalMinor }
        : null,
    };
  }

  async placeOrder(token: string, dto: PlaceOrderDto): Promise<OrderView> {
    const { table, business } = await this.resolveGuestTable(token);
    const lines = mergeCartLines(dto.items.map((i) => ({ ...i })));

    const menuItems = await this.prisma.menuItem.findMany({
      where: { businessId: business.id, id: { in: lines.map((l) => l.menuItemId) } },
    });
    const byId = new Map(menuItems.map((m) => [m.id, m]));
    if (lines.some((l) => !byId.has(l.menuItemId))) {
      throw badRequest('MENU_CHANGED', 'The menu changed — please review your order.');
    }
    const unavailable = menuItems.filter((m) => !m.isAvailable);
    if (unavailable.length > 0) {
      throw badRequest(
        'ITEM_UNAVAILABLE',
        `Sorry, ${unavailable.map((m) => m.name).join(', ')} just sold out.`,
        { menuItemIds: unavailable.map((m) => m.id) },
      );
    }

    // Two phones at one table can order at the same moment; the unique
    // indexes on the open bill and (bill, seq) turn that race into a retry.
    for (let attempt = 0; ; attempt++) {
      try {
        const order = await this.prisma.$transaction(async (tx) => {
          const bill =
            (await tx.tableBill.findUnique({ where: { openKey: table.id } })) ??
            (await tx.tableBill.create({
              data: {
                businessId: business.id,
                tableId: table.id,
                openKey: table.id,
                taxBps: business.orderTaxBps,
              },
            }));
          const seq = (await tx.order.count({ where: { billId: bill.id } })) + 1;
          return tx.order.create({
            data: {
              businessId: business.id,
              billId: bill.id,
              tableId: table.id,
              seq,
              note: dto.note || null,
              items: {
                create: lines.map((l) => {
                  const item = byId.get(l.menuItemId)!;
                  return {
                    menuItemId: item.id,
                    name: item.name,
                    unitPriceMinor: item.priceMinor,
                    quantity: l.quantity,
                    note: l.note ?? null,
                  };
                }),
              },
            },
            include: { items: true },
          });
        });
        return orderView(order);
      } catch (e) {
        if (attempt < 3 && isUniqueViolation(e)) continue;
        throw e;
      }
    }
  }

  async requestBill(token: string): Promise<GuestStatusView> {
    const { table } = await this.resolveGuestTable(token);
    const bill = await this.prisma.tableBill.findUnique({ where: { openKey: table.id } });
    if (!bill) throw badRequest('NO_OPEN_BILL', 'There is nothing to bill yet.');
    if (!bill.billRequestedAt) {
      await this.prisma.tableBill.update({
        where: { id: bill.id },
        data: { billRequestedAt: new Date() },
      });
    }
    return this.guestStatus(token);
  }

  async askQuestion(token: string, dto: AskQuestionDto): Promise<QuestionView> {
    const { table, business } = await this.resolveGuestTable(token);

    let dish: MenuItem | null = null;
    if (dto.menuItemId) {
      dish = await this.prisma.menuItem.findFirst({
        where: { id: dto.menuItemId, businessId: business.id },
      });
    }

    // Questions belong to the sitting, so a guest can ask before ordering.
    const bill = await this.openBill(table.id, business);
    const asked = await this.prisma.dishQuestion.count({ where: { billId: bill.id } });
    if (asked >= MAX_QUESTIONS_PER_BILL) {
      throw badRequest('TOO_MANY_QUESTIONS', 'Please ask the staff at the counter.');
    }
    const aiUsed = await this.prisma.dishQuestion.count({
      where: { billId: bill.id, aiAnswer: { not: null } },
    });
    const useAi = !dto.wantsStaff && this.assistant.enabled && aiUsed < MAX_AI_ANSWERS_PER_BILL;

    let aiAnswer: string | null = null;
    if (useAi) {
      aiAnswer = await this.assistant.answer({
        businessName: business.name,
        currencyCode: business.currencyCode,
        menu: await this.assistantMenu(business.id),
        popular: await this.popularDishes(business.id),
        dishName: dish?.name ?? null,
        question: dto.question,
      });
    }

    const question = await this.prisma.dishQuestion.create({
      data: {
        businessId: business.id,
        tableId: table.id,
        billId: bill.id,
        menuItemId: dish?.id ?? null,
        question: dto.question,
        // No AI answer (off, capped, failed or declined) → a person answers.
        wantsStaff: aiAnswer === null,
        aiAnswer,
        aiAnsweredAt: aiAnswer ? new Date() : null,
      },
      include: { menuItem: { select: { name: true } } },
    });
    return questionView(question);
  }

  /** Guest wasn't satisfied with the assistant and wants a person. */
  async escalateQuestion(token: string, questionId: string): Promise<QuestionView> {
    const { table } = await this.resolveGuestTable(token);
    const bill = await this.prisma.tableBill.findUnique({ where: { openKey: table.id } });
    const question = bill
      ? await this.prisma.dishQuestion.findFirst({ where: { id: questionId, billId: bill.id } })
      : null;
    if (!question) throw notFound('QUESTION_NOT_FOUND', 'That question is no longer open.');
    const updated = await this.prisma.dishQuestion.update({
      where: { id: question.id },
      data: { wantsStaff: true },
      include: { menuItem: { select: { name: true } } },
    });
    return questionView(updated);
  }

  private async resolveGuestTable(token: string) {
    const table = await this.prisma.diningTable.findUnique({
      where: { token },
      include: { business: true },
    });
    const business = table?.business;
    if (!table || !business || !table.isActive || !business.orderingEnabled || business.suspendedAt) {
      throw notFound('TABLE_NOT_FOUND', 'Ordering is not available at this table right now.');
    }
    return { table, business };
  }

  private async openBill(tableId: string, business: Business): Promise<TableBill> {
    const existing = await this.prisma.tableBill.findUnique({ where: { openKey: tableId } });
    if (existing) return existing;
    try {
      return await this.prisma.tableBill.create({
        data: { businessId: business.id, tableId, openKey: tableId, taxBps: business.orderTaxBps },
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      return (await this.prisma.tableBill.findUnique({ where: { openKey: tableId } }))!;
    }
  }

  private async assistantMenu(businessId: string) {
    const menu = await this.menu(businessId);
    return [
      ...menu.categories.flatMap((c) => c.items.map((i) => ({ ...i, category: c.name }))),
      ...menu.uncategorized.map((i) => ({ ...i, category: null })),
    ];
  }

  private async popularDishes(businessId: string): Promise<string[]> {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const rows = await this.prisma.orderItem.groupBy({
      by: ['name'],
      where: {
        order: { businessId, placedAt: { gte: since }, status: { not: OrderStatus.CANCELLED } },
      },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 5,
    });
    return rows.map((r) => r.name);
  }

  // ── Counter board ────────────────────────────────────────────────────────

  async board(actor: BoardActor): Promise<BoardView> {
    const business = await this.prisma.business.findUniqueOrThrow({ where: { id: actor.businessId } });
    const bills = await this.prisma.tableBill.findMany({
      where: { businessId: actor.businessId, status: TableBillStatus.OPEN },
      include: { ...ordersInclude, table: { select: { label: true } } },
      orderBy: { openedAt: 'asc' },
    });
    const questions = await this.prisma.dishQuestion.findMany({
      where: {
        businessId: actor.businessId,
        wantsStaff: true,
        staffAnswer: null,
        bill: { status: TableBillStatus.OPEN },
      },
      include: { menuItem: { select: { name: true } }, table: { select: { label: true } } },
      orderBy: { createdAt: 'asc' },
    });

    const orders = bills
      .flatMap((b) =>
        b.orders
          .filter((o) => ACTIVE_ORDER_STATUSES.includes(o.status))
          .map((o) => ({ ...orderView(o), tableLabel: b.table.label, billId: b.id })),
      )
      .sort((a, b) => a.placedAt.getTime() - b.placedAt.getTime());

    return {
      currencyCode: business.currencyCode,
      orderingEnabled: business.orderingEnabled,
      orders,
      // Includes sittings opened only by a question, so staff can clear the
      // table and the next party doesn't inherit the conversation.
      bills: bills.map((b) => ({
        ...billView(b),
        tableLabel: b.table.label,
        activeOrderCount: b.orders.filter((o) => ACTIVE_ORDER_STATUSES.includes(o.status)).length,
      })),
      questions: questions.map((q) => ({ ...questionView(q), tableLabel: q.table.label })),
    };
  }

  async updateOrderStatus(
    actor: BoardActor,
    orderId: string,
    to: OrderStatus,
    reason?: string,
  ): Promise<OrderView> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, businessId: actor.businessId },
      include: { table: { select: { label: true } } },
    });
    if (!order) throw notFound('ORDER_NOT_FOUND', 'Order not found.');
    if (!canTransition(order.status, to)) {
      throw conflict(
        'INVALID_ORDER_STATUS',
        `This order is already ${order.status.toLowerCase()} and can't be marked ${to.toLowerCase()}.`,
      );
    }
    if (to === OrderStatus.CANCELLED && !reason) {
      throw badRequest('REASON_REQUIRED', 'Tell the guest why the order was cancelled.');
    }

    // Conditional on the status we read, so two staff tapping at once can't
    // both win (e.g. one serves while the other cancels).
    const { count } = await this.prisma.order.updateMany({
      where: { id: order.id, status: order.status },
      data: {
        status: to,
        handledByName: actor.name,
        ...(to === OrderStatus.CANCELLED ? { cancelReason: reason } : {}),
        ...transitionTimestamps(order, to, new Date()),
      },
    });
    if (count === 0) {
      throw conflict('ORDER_CHANGED', 'Someone else just updated this order — refresh and try again.');
    }

    if (to === OrderStatus.CANCELLED) {
      await this.audit.record({
        actorType: actor.actorType,
        actorId: actor.actorId,
        actorLabel: actor.name,
        action: 'ordering.order.cancel',
        targetType: 'order',
        targetId: order.id,
        targetLabel: `Table ${order.table.label} · order ${order.seq}`,
        businessId: actor.businessId,
        reason: reason ?? null,
      });
    }

    const fresh = await this.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { items: true },
    });
    return orderView(fresh);
  }

  async settleBill(actor: BoardActor, billId: string, paymentMethod: PaymentMethod): Promise<BillView> {
    const bill = await this.prisma.tableBill.findFirst({
      where: { id: billId, businessId: actor.businessId },
      include: { ...ordersInclude, table: { select: { label: true } } },
    });
    if (!bill) throw notFound('BILL_NOT_FOUND', 'Bill not found.');
    if (bill.status !== TableBillStatus.OPEN) {
      throw conflict('BILL_ALREADY_PAID', 'This bill is already settled.');
    }
    const pending = bill.orders.filter((o) => ACTIVE_ORDER_STATUSES.includes(o.status));
    if (pending.length > 0) {
      throw conflict(
        'ORDERS_IN_PROGRESS',
        'Serve or cancel every order on this table before settling the bill.',
      );
    }

    const totals = billView(bill);
    const { count } = await this.prisma.tableBill.updateMany({
      where: { id: bill.id, status: TableBillStatus.OPEN },
      data: {
        status: TableBillStatus.PAID,
        openKey: null,
        paidAt: new Date(),
        paymentMethod,
        closedByName: actor.name,
      },
    });
    if (count === 0) throw conflict('BILL_ALREADY_PAID', 'This bill is already settled.');

    await this.audit.record({
      actorType: actor.actorType,
      actorId: actor.actorId,
      actorLabel: actor.name,
      action: 'ordering.bill.settle',
      targetType: 'table_bill',
      targetId: bill.id,
      targetLabel: `Table ${bill.table.label}`,
      businessId: actor.businessId,
      metadata: {
        paymentMethod,
        subtotalMinor: totals.subtotalMinor,
        taxMinor: totals.taxMinor,
        totalMinor: totals.totalMinor,
      },
    });

    const fresh = await this.prisma.tableBill.findUniqueOrThrow({
      where: { id: bill.id },
      include: ordersInclude,
    });
    return billView(fresh);
  }

  async answerQuestion(actor: BoardActor, questionId: string, answer: string): Promise<QuestionView> {
    const question = await this.prisma.dishQuestion.findFirst({
      where: { id: questionId, businessId: actor.businessId },
    });
    if (!question) throw notFound('QUESTION_NOT_FOUND', 'Question not found.');
    const updated = await this.prisma.dishQuestion.update({
      where: { id: question.id },
      data: { staffAnswer: answer, staffAnsweredAt: new Date(), staffName: actor.name },
      include: { menuItem: { select: { name: true } } },
    });
    return questionView(updated);
  }

  // ── Lookups ──────────────────────────────────────────────────────────────

  private async requireCategory(businessId: string, id: string): Promise<MenuCategory> {
    const category = await this.prisma.menuCategory.findFirst({ where: { id, businessId } });
    if (!category) throw notFound('CATEGORY_NOT_FOUND', 'Menu section not found.');
    return category;
  }

  private async requireItem(businessId: string, id: string): Promise<MenuItem> {
    const item = await this.prisma.menuItem.findFirst({ where: { id, businessId } });
    if (!item) throw notFound('MENU_ITEM_NOT_FOUND', 'Dish not found.');
    return item;
  }

  private async requireTable(businessId: string, id: string) {
    const table = await this.prisma.diningTable.findFirst({ where: { id, businessId } });
    if (!table) throw notFound('TABLE_NOT_FOUND', 'Table not found.');
    return table;
  }
}

// ── Mapping helpers ────────────────────────────────────────────────────────

function itemView(item: MenuItem): MenuItemView {
  return {
    id: item.id,
    categoryId: item.categoryId,
    name: item.name,
    description: item.description,
    priceMinor: item.priceMinor,
    isVeg: item.isVeg,
    isAvailable: item.isAvailable,
    isRecommended: item.isRecommended,
    sortOrder: item.sortOrder,
  };
}

export function groupMenu(categories: MenuCategory[], items: MenuItem[]): MenuView {
  const known = new Set(categories.map((c) => c.id));
  return {
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      sortOrder: c.sortOrder,
      items: items.filter((i) => i.categoryId === c.id).map(itemView),
    })),
    uncategorized: items.filter((i) => !i.categoryId || !known.has(i.categoryId)).map(itemView),
  };
}

function orderView(order: OrderWithItems): OrderView {
  return {
    id: order.id,
    seq: order.seq,
    status: order.status,
    note: order.note,
    cancelReason: order.cancelReason,
    handledByName: order.handledByName,
    placedAt: order.placedAt,
    acceptedAt: order.acceptedAt,
    readyAt: order.readyAt,
    servedAt: order.servedAt,
    cancelledAt: order.cancelledAt,
    totalMinor: orderSubtotal(order.items),
    items: order.items.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unitPriceMinor: i.unitPriceMinor,
      lineTotalMinor: i.unitPriceMinor * i.quantity,
      note: i.note,
    })),
  };
}

function billView(bill: BillWithOrders): BillView {
  return {
    id: bill.id,
    status: bill.status,
    taxBps: bill.taxBps,
    openedAt: bill.openedAt,
    billRequestedAt: bill.billRequestedAt,
    paidAt: bill.paidAt,
    paymentMethod: bill.paymentMethod,
    ...billTotals(bill.orders, bill.taxBps),
    orders: bill.orders.map(orderView),
  };
}

function questionView(q: QuestionWithDish): QuestionView {
  return {
    id: q.id,
    question: q.question,
    dishName: q.menuItem?.name ?? null,
    wantsStaff: q.wantsStaff,
    aiAnswer: q.aiAnswer,
    staffAnswer: q.staffAnswer,
    staffName: q.staffName,
    createdAt: q.createdAt,
    answeredAt: q.staffAnsweredAt ?? q.aiAnsweredAt,
  };
}

function clampQr(size: number): number {
  return Math.min(2048, Math.max(128, Number.isFinite(size) ? size : 512));
}

function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
}

function duplicateLabel(e: unknown) {
  return isUniqueViolation(e)
    ? conflict('TABLE_LABEL_TAKEN', 'Another table already has that name.')
    : null;
}
