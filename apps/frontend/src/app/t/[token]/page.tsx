'use client';

import { use, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellRing,
  Bot,
  CheckCircle2,
  ChefHat,
  Minus,
  Plus,
  Receipt,
  Send,
  ShoppingBag,
  Sparkles,
  UserRound,
  UtensilsCrossed,
} from 'lucide-react';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api/client';
import {
  ORDER_STATUS_LABEL,
  allMenuItems,
  formatMoney,
  guestOrderingApi,
  type DishQuestion,
  type GuestStatus,
  type GuestTable,
  type MenuItem,
  type Order,
} from '@/lib/api/ordering';
import { cn, timeAgo } from '@stamposa/ui/lib/utils';
import { Button } from '@stamposa/ui/components/button';
import { Textarea } from '@/components/ui/field';
import { LogoAvatar } from '@/components/ui/logo-avatar';
import { Modal } from '@/components/ui/modal';
import { Badge, EmptyState, PageLoader, Spinner } from '@/components/ui/surface';

type Tab = 'menu' | 'order' | 'ask';
type Cart = Record<string, number>;

const STATUS_POLL_MS = 6_000;
const DEFAULT_ACCENT = '#4F46E5';

export default function TableOrderingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('menu');
  const [cart, setCart] = useCart(token);
  const [cartOpen, setCartOpen] = useState(false);
  const [askAbout, setAskAbout] = useState<MenuItem | null>(null);

  const table = useQuery({
    queryKey: ['guest-table', token],
    queryFn: () => guestOrderingApi.table(token),
    staleTime: 60_000,
  });
  const status = useQuery({
    queryKey: ['guest-table', token, 'status'],
    queryFn: () => guestOrderingApi.status(token),
    enabled: table.isSuccess,
    refetchInterval: STATUS_POLL_MS,
  });

  if (table.isPending) return <PageLoader label="Opening the menu…" />;
  if (table.isError || !table.data) {
    const missing = table.error instanceof ApiError && table.error.status === 404;
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
        <EmptyState
          icon={<UtensilsCrossed className="size-5" />}
          title={missing ? 'Ordering isn’t available here' : 'Couldn’t load the menu'}
          description={
            missing
              ? 'This table link is no longer active. Please ask the staff for help.'
              : 'Check your connection and try again.'
          }
          action={
            missing ? undefined : (
              <Button variant="secondary" onClick={() => void table.refetch()}>
                Try again
              </Button>
            )
          }
        />
      </div>
    );
  }

  const data = table.data;
  const accent =
    data.business.brandColor && /^#[0-9a-f]{6}$/i.test(data.business.brandColor)
      ? data.business.brandColor
      : DEFAULT_ACCENT;
  const money = (minor: number) => formatMoney(minor, data.business.currencyCode);
  const items = allMenuItems(data.menu);
  const itemsById = new Map(items.map((i) => [i.id, i]));
  const cartLines = Object.entries(cart)
    .map(([id, quantity]) => ({ item: itemsById.get(id), quantity }))
    .filter((l): l is { item: MenuItem; quantity: number } => !!l.item && l.item.isAvailable);
  const cartCount = cartLines.reduce((n, l) => n + l.quantity, 0);
  const cartTotal = cartLines.reduce((n, l) => n + l.quantity * l.item.priceMinor, 0);
  const bill = status.data?.bill ?? null;
  const liveOrders =
    bill?.orders.filter((o) => o.status !== 'SERVED' && o.status !== 'CANCELLED').length ?? 0;
  const waitingAnswers =
    status.data?.questions.filter((q) => !q.aiAnswer && !q.staffAnswer).length ?? 0;

  const setQty = (id: string, quantity: number) =>
    setCart((c) => {
      const next = { ...c };
      if (quantity <= 0) delete next[id];
      else next[id] = Math.min(quantity, 50);
      return next;
    });

  const refreshStatus = () =>
    queryClient.invalidateQueries({
      queryKey: ['guest-table', token, 'status'],
    });

  return (
    <div className="min-h-dvh bg-canvas pb-28">
      <header className="relative overflow-hidden bg-surface">
        <div className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: accent }} />
        <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 pb-3 pt-5">
          <LogoAvatar name={data.business.name} logoUrl={data.business.logoUrl} size="md" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold text-strong">{data.business.name}</h1>
            <p className="text-sm text-muted">Order from your table — no app needed</p>
          </div>
          <span
            className="shrink-0 rounded-full px-3 py-1 text-sm font-semibold text-white"
            style={{ backgroundColor: accent }}
          >
            Table {data.table.label}
          </span>
        </div>
      </header>

      <nav className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto grid w-full max-w-2xl grid-cols-3 px-2">
          <TabButton active={tab === 'menu'} onClick={() => setTab('menu')} accent={accent}>
            Menu
          </TabButton>
          <TabButton
            active={tab === 'order'}
            onClick={() => setTab('order')}
            accent={accent}
            count={liveOrders}
          >
            Your order
          </TabButton>
          <TabButton
            active={tab === 'ask'}
            onClick={() => setTab('ask')}
            accent={accent}
            count={waitingAnswers}
          >
            Ask
          </TabButton>
        </div>
      </nav>

      <main className="mx-auto w-full max-w-2xl px-4 py-4">
        {tab === 'menu' && (
          <MenuTab
            data={data}
            cart={cart}
            money={money}
            accent={accent}
            onQty={setQty}
            onAsk={(item) => {
              setAskAbout(item);
              setTab('ask');
            }}
          />
        )}
        {tab === 'order' && (
          <OrderTab
            token={token}
            status={status.data}
            loading={status.isPending}
            money={money}
            accent={accent}
            onBrowse={() => setTab('menu')}
            onChanged={refreshStatus}
          />
        )}
        {tab === 'ask' && (
          <AskTab
            token={token}
            data={data}
            questions={status.data?.questions ?? []}
            about={askAbout}
            onClearAbout={() => setAskAbout(null)}
            accent={accent}
            onChanged={refreshStatus}
          />
        )}
      </main>

      {tab === 'menu' && cartCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 p-3 backdrop-blur">
          <button
            onClick={() => setCartOpen(true)}
            className="mx-auto flex h-12 w-full max-w-2xl items-center justify-between rounded-xl px-4 text-white shadow-lg"
            style={{ backgroundColor: accent }}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <ShoppingBag className="size-4" />
              {cartCount} item{cartCount === 1 ? '' : 's'}
            </span>
            <span className="text-sm font-semibold">View order · {money(cartTotal)}</span>
          </button>
        </div>
      )}

      <CartModal
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        token={token}
        lines={cartLines}
        total={cartTotal}
        taxBps={data.business.orderTaxBps}
        money={money}
        accent={accent}
        onQty={setQty}
        onPlaced={() => {
          setCart({});
          setCartOpen(false);
          setTab('order');
          void refreshStatus();
        }}
        onMenuChanged={() => void table.refetch()}
      />
    </div>
  );
}

// ── Menu ──────────────────────────────────────────────────────────────────

function MenuTab({
  data,
  cart,
  money,
  accent,
  onQty,
  onAsk,
}: {
  data: GuestTable;
  cart: Cart;
  money: (m: number) => string;
  accent: string;
  onQty: (id: string, q: number) => void;
  onAsk: (item: MenuItem) => void;
}) {
  const sections = [
    ...data.menu.categories.filter((c) => c.items.length > 0),
    ...(data.menu.uncategorized.length
      ? [
          {
            id: 'more',
            name: data.menu.categories.length ? 'More' : 'Menu',
            items: data.menu.uncategorized,
          },
        ]
      : []),
  ];
  const picks = allMenuItems(data.menu).filter((i) => i.isRecommended && i.isAvailable);

  if (sections.length === 0) {
    return (
      <EmptyState
        icon={<UtensilsCrossed className="size-5" />}
        title="The menu is being prepared"
      />
    );
  }

  return (
    <div className="space-y-6">
      {sections.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {sections.map((s) => (
            <a
              key={s.id}
              href={`#section-${s.id}`}
              className="shrink-0 rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-body"
            >
              {s.name}
            </a>
          ))}
        </div>
      )}

      {picks.length > 0 && (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-strong">
            <ChefHat className="size-4" style={{ color: accent }} /> Chef’s picks
          </h2>
          <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
            {picks.map((p) => (
              <button
                key={p.id}
                onClick={() => onQty(p.id, (cart[p.id] ?? 0) + 1)}
                className="shrink-0 rounded-xl bg-surface-2 px-3 py-2 text-left"
              >
                <span className="block text-[13px] font-medium text-strong">{p.name}</span>
                <span className="text-xs text-muted">{money(p.priceMinor)} · tap to add</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {sections.map((section) => (
        <section key={section.id} id={`section-${section.id}`} className="scroll-mt-16">
          <h2 className="mb-2 text-[15px] font-semibold text-strong">{section.name}</h2>
          <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {section.items.map((item) => (
              <MenuItemRow
                key={item.id}
                item={item}
                quantity={cart[item.id] ?? 0}
                money={money}
                accent={accent}
                onQty={(q) => onQty(item.id, q)}
                onAsk={() => onAsk(item)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function MenuItemRow({
  item,
  quantity,
  money,
  accent,
  onQty,
  onAsk,
}: {
  item: MenuItem;
  quantity: number;
  money: (m: number) => string;
  accent: string;
  onQty: (q: number) => void;
  onAsk: () => void;
}) {
  return (
    <div className={cn('flex gap-3 p-4', !item.isAvailable && 'opacity-60')}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <VegMark isVeg={item.isVeg} />
          <h3 className="text-[15px] font-medium text-strong">{item.name}</h3>
          {item.isRecommended && <Badge tone="amber">Chef’s pick</Badge>}
        </div>
        <p className="mt-0.5 text-sm font-semibold text-body">{money(item.priceMinor)}</p>
        {item.description && (
          <p className="mt-1 text-[13px] leading-snug text-muted">{item.description}</p>
        )}
        <button
          onClick={onAsk}
          className="mt-1.5 text-[13px] font-medium"
          style={{ color: accent }}
        >
          Ask about this
        </button>
      </div>
      <div className="flex shrink-0 items-start pt-0.5">
        {!item.isAvailable ? (
          <span className="rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-muted">
            Sold out
          </span>
        ) : quantity === 0 ? (
          <button
            onClick={() => onQty(1)}
            className="h-9 rounded-lg border px-4 text-sm font-semibold"
            style={{ borderColor: accent, color: accent }}
          >
            Add
          </button>
        ) : (
          <Stepper quantity={quantity} onChange={onQty} accent={accent} label={item.name} />
        )}
      </div>
    </div>
  );
}

function Stepper({
  quantity,
  onChange,
  accent,
  label,
}: {
  quantity: number;
  onChange: (q: number) => void;
  accent: string;
  label: string;
}) {
  return (
    <div
      className="flex h-9 items-center rounded-lg text-white"
      style={{ backgroundColor: accent }}
    >
      <button
        onClick={() => onChange(quantity - 1)}
        className="flex h-9 w-9 items-center justify-center"
        aria-label={`One less ${label}`}
      >
        <Minus className="size-4" />
      </button>
      <span className="min-w-5 text-center text-sm font-semibold" aria-live="polite">
        {quantity}
      </span>
      <button
        onClick={() => onChange(quantity + 1)}
        className="flex h-9 w-9 items-center justify-center"
        aria-label={`One more ${label}`}
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
}

function VegMark({ isVeg }: { isVeg: boolean | null }) {
  if (isVeg === null) return null;
  return (
    <span
      className={cn(
        'flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border',
        isVeg ? 'border-emerald-600' : 'border-red-600',
      )}
      role="img"
      aria-label={isVeg ? 'Vegetarian' : 'Non-vegetarian'}
    >
      <span className={cn('size-1.5 rounded-full', isVeg ? 'bg-emerald-600' : 'bg-red-600')} />
    </span>
  );
}

// ── Cart ──────────────────────────────────────────────────────────────────

function CartModal({
  open,
  onClose,
  token,
  lines,
  total,
  taxBps,
  money,
  accent,
  onQty,
  onPlaced,
  onMenuChanged,
}: {
  open: boolean;
  onClose: () => void;
  token: string;
  lines: Array<{ item: MenuItem; quantity: number }>;
  total: number;
  taxBps: number;
  money: (m: number) => string;
  accent: string;
  onQty: (id: string, q: number) => void;
  onPlaced: () => void;
  onMenuChanged: () => void;
}) {
  const [note, setNote] = useState('');
  // One key per cart: a retry after a dropped connection can't order twice.
  const attemptKey = useRef<string | null>(null);
  const cartSignature = lines.map((l) => `${l.item.id}:${l.quantity}`).join(',') + `|${note}`;
  useEffect(() => {
    attemptKey.current = null;
  }, [cartSignature]);

  const place = useMutation({
    mutationFn: () => {
      attemptKey.current ??= newKey();
      return guestOrderingApi.placeOrder(
        token,
        lines.map((l) => ({ menuItemId: l.item.id, quantity: l.quantity })),
        note.trim() || undefined,
        attemptKey.current,
      );
    },
    onSuccess: (order) => {
      toast.success(`Order ${order.seq} sent to the counter`);
      setNote('');
      attemptKey.current = null;
      onPlaced();
    },
    onError: (e) => {
      if (e instanceof ApiError && (e.code === 'ITEM_UNAVAILABLE' || e.code === 'MENU_CHANGED')) {
        onMenuChanged();
      }
      toast.error(
        e instanceof ApiError ? e.message : 'Could not send your order. Please try again.',
      );
    },
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Your order"
      description="Check it, then send it to the counter."
    >
      {lines.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">Your order is empty.</p>
      ) : (
        <div className="space-y-4">
          <ul className="max-h-[45dvh] divide-y divide-line overflow-y-auto">
            {lines.map(({ item, quantity }) => (
              <li key={item.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-strong">{item.name}</p>
                  <p className="text-xs text-muted">{money(item.priceMinor * quantity)}</p>
                </div>
                <Stepper
                  quantity={quantity}
                  onChange={(q) => onQty(item.id, q)}
                  accent={accent}
                  label={item.name}
                />
              </li>
            ))}
          </ul>
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 200))}
            placeholder="Anything the kitchen should know? (less spicy, no onion…)"
            rows={2}
          />
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">
              Subtotal{taxBps > 0 ? ' (tax added on the bill)' : ''}
            </span>
            <span className="font-semibold text-strong">{money(total)}</span>
          </div>
          <Button
            className="w-full text-white"
            size="lg"
            style={{ backgroundColor: accent }}
            loading={place.isPending}
            onClick={() => place.mutate()}
          >
            <Send className="size-4" /> Send to counter
          </Button>
          <p className="text-center text-xs text-muted">
            You pay at the end — staff bring the bill to your table.
          </p>
        </div>
      )}
    </Modal>
  );
}

// ── Order & bill ──────────────────────────────────────────────────────────

const PROGRESS: Order['status'][] = ['PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'];

function OrderTab({
  token,
  status,
  loading,
  money,
  accent,
  onBrowse,
  onChanged,
}: {
  token: string;
  status: GuestStatus | undefined;
  loading: boolean;
  money: (m: number) => string;
  accent: string;
  onBrowse: () => void;
  onChanged: () => void;
}) {
  const requestBill = useMutation({
    mutationFn: () => guestOrderingApi.requestBill(token),
    onSuccess: () => {
      toast.success('Staff will bring your bill shortly.');
      onChanged();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not reach the counter.'),
  });

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="size-6" />
      </div>
    );
  }

  const bill = status?.bill;
  if (!bill || bill.orders.length === 0) {
    if (status?.recentlyPaid) {
      return (
        <EmptyState
          icon={<CheckCircle2 className="size-5 text-emerald-600" />}
          title="Bill settled — thank you!"
          description={`Paid ${money(status.recentlyPaid.totalMinor)}. We hope to see you again soon.`}
        />
      );
    }
    return (
      <EmptyState
        icon={<ShoppingBag className="size-5" />}
        title="Nothing ordered yet"
        description="Pick dishes from the menu and send them to the counter."
        action={
          <Button variant="secondary" onClick={onBrowse}>
            Browse the menu
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {[...bill.orders].reverse().map((order) => (
        <div key={order.id} className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-strong">Order {order.seq}</h3>
            <span className="text-xs text-muted">{timeAgo(order.placedAt)}</span>
          </div>
          <OrderProgress order={order} accent={accent} />
          <ul className="mt-3 space-y-1 text-sm">
            {order.items.map((line, i) => (
              <li
                key={i}
                className={cn(
                  'flex justify-between gap-3',
                  order.status === 'CANCELLED' && 'text-muted line-through',
                )}
              >
                <span className="text-body">
                  {line.quantity} × {line.name}
                </span>
                <span className="shrink-0 text-body">{money(line.lineTotalMinor)}</span>
              </li>
            ))}
          </ul>
          {order.note && <p className="mt-2 text-xs text-muted">Note: {order.note}</p>}
          {order.cancelReason && (
            <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:bg-red-950/40 dark:text-red-300">
              Cancelled: {order.cancelReason}
            </p>
          )}
        </div>
      ))}

      <div className="rounded-2xl border border-line bg-surface p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-strong">
          <Receipt className="size-4" /> Your bill
        </h3>
        <dl className="mt-3 space-y-1.5 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">Subtotal</dt>
            <dd className="text-body">{money(bill.subtotalMinor)}</dd>
          </div>
          {bill.taxBps > 0 && (
            <div className="flex justify-between">
              <dt className="text-muted">Tax ({bill.taxBps / 100}%)</dt>
              <dd className="text-body">{money(bill.taxMinor)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-line pt-2 text-base">
            <dt className="font-semibold text-strong">Total</dt>
            <dd className="font-semibold text-strong">{money(bill.totalMinor)}</dd>
          </div>
        </dl>
        {bill.billRequestedAt ? (
          <p className="mt-4 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-[13px] text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
            <BellRing className="size-4 shrink-0" /> Bill requested — staff are on their way.
          </p>
        ) : (
          <Button
            variant="secondary"
            className="mt-4 w-full"
            loading={requestBill.isPending}
            onClick={() => requestBill.mutate()}
          >
            <BellRing className="size-4" /> Ask for the bill
          </Button>
        )}
      </div>
    </div>
  );
}

function OrderProgress({ order, accent }: { order: Order; accent: string }) {
  if (order.status === 'CANCELLED') {
    return (
      <Badge tone="red" className="mt-2">
        Cancelled
      </Badge>
    );
  }
  const step = PROGRESS.indexOf(order.status);
  return (
    <div className="mt-2">
      <p
        className="text-[13px] font-medium"
        style={{ color: order.status === 'SERVED' ? undefined : accent }}
      >
        {ORDER_STATUS_LABEL[order.status]}
      </p>
      <div className="mt-1.5 flex gap-1" aria-hidden>
        {PROGRESS.map((s, i) => (
          <span
            key={s}
            className="h-1 flex-1 rounded-full bg-surface-2"
            style={i <= step ? { backgroundColor: accent } : undefined}
          />
        ))}
      </div>
    </div>
  );
}

// ── Ask ───────────────────────────────────────────────────────────────────

const SUGGESTIONS = [
  'What’s your best dish?',
  'What’s good for vegetarians?',
  'Something not too spicy?',
];

function AskTab({
  token,
  data,
  questions,
  about,
  onClearAbout,
  accent,
  onChanged,
}: {
  token: string;
  data: GuestTable;
  questions: DishQuestion[];
  about: MenuItem | null;
  onClearAbout: () => void;
  accent: string;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [toStaff, setToStaff] = useState(!data.assistantEnabled);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [questions.length]);

  const appendQuestion = (q: DishQuestion) =>
    queryClient.setQueryData<GuestStatus>(['guest-table', token, 'status'], (old) =>
      old
        ? {
            ...old,
            questions: [...old.questions.filter((x) => x.id !== q.id), q],
          }
        : old,
    );

  const ask = useMutation({
    mutationFn: (question: string) =>
      guestOrderingApi.ask(token, {
        question,
        menuItemId: about?.id,
        wantsStaff: toStaff,
      }),
    onSuccess: (q) => {
      setText('');
      onClearAbout();
      appendQuestion(q);
      onChanged();
    },
    onError: (e) =>
      toast.error(e instanceof ApiError ? e.message : 'Could not send your question.'),
  });

  const escalate = useMutation({
    mutationFn: (id: string) => guestOrderingApi.escalate(token, id),
    onSuccess: (q) => {
      appendQuestion(q);
      toast.success('A staff member will answer shortly.');
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not reach the staff.'),
  });

  const send = (question: string) => {
    const trimmed = question.trim();
    if (trimmed.length < 2 || ask.isPending) return;
    ask.mutate(trimmed);
  };

  return (
    <div className="space-y-4">
      {questions.length === 0 && (
        <div className="rounded-2xl border border-line bg-surface p-4 text-sm text-body">
          <p className="flex items-center gap-1.5 font-semibold text-strong">
            <Sparkles className="size-4" style={{ color: accent }} />
            {data.assistantEnabled ? 'Questions about the menu?' : 'Questions for the staff?'}
          </p>
          <p className="mt-1 text-muted">
            {data.assistantEnabled
              ? 'Our menu assistant answers instantly, or you can ask a staff member.'
              : 'Ask about any dish — a staff member will reply here.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => send(s)}
                disabled={ask.isPending}
                className="rounded-full border border-line px-3 py-1.5 text-[13px] text-body hover:bg-surface-2"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {questions.map((q) => (
        <QuestionThread
          key={q.id}
          q={q}
          accent={accent}
          canEscalate={!!q.aiAnswer && !q.wantsStaff}
          escalating={escalate.isPending && escalate.variables === q.id}
          onEscalate={() => escalate.mutate(q.id)}
        />
      ))}

      {ask.isPending && (
        <div className="flex items-center gap-2 px-1 text-sm text-muted">
          <Spinner className="size-4" />
          {toStaff ? 'Sending to the staff…' : 'Checking the menu…'}
        </div>
      )}
      <div ref={endRef} />

      <div className="sticky bottom-3 rounded-2xl border border-line bg-surface p-3 shadow-lg">
        {about && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-3 py-1.5 text-[13px]">
            <span className="truncate text-body">
              About <span className="font-medium text-strong">{about.name}</span>
            </span>
            <button onClick={onClearAbout} className="shrink-0 text-muted hover:text-strong">
              Clear
            </button>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
          className="flex items-end gap-2"
        >
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 300))}
            placeholder={about ? `Ask about ${about.name}…` : 'Ask anything about the menu…'}
            rows={1}
            className="min-h-10 flex-1 resize-none"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(text);
              }
            }}
          />
          <Button
            type="submit"
            className="h-10 shrink-0 text-white"
            style={{ backgroundColor: accent }}
            disabled={text.trim().length < 2}
            loading={ask.isPending}
            aria-label="Send question"
          >
            <Send className="size-4" />
          </Button>
        </form>
        {data.assistantEnabled && (
          <label className="mt-2 flex items-center gap-2 text-[13px] text-muted">
            <input
              type="checkbox"
              checked={toStaff}
              onChange={(e) => setToStaff(e.target.checked)}
              className="size-4 rounded border-line"
            />
            Ask a staff member instead
          </label>
        )}
      </div>
    </div>
  );
}

function QuestionThread({
  q,
  accent,
  canEscalate,
  escalating,
  onEscalate,
}: {
  q: DishQuestion;
  accent: string;
  canEscalate: boolean;
  escalating: boolean;
  onEscalate: () => void;
}) {
  return (
    <div className="space-y-2">
      <div
        className="ml-auto max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2.5 text-sm text-white"
        style={{ backgroundColor: accent }}
      >
        {q.dishName && <p className="mb-0.5 text-xs opacity-80">About {q.dishName}</p>}
        {q.question}
      </div>
      {q.aiAnswer && (
        <Reply icon={<Bot className="size-3.5" />} who="Menu assistant">
          <p className="whitespace-pre-line">{q.aiAnswer}</p>
          <p className="mt-1.5 text-[11px] text-muted">
            AI answer from the menu · check allergies with the staff
          </p>
          {canEscalate && (
            <button
              onClick={onEscalate}
              disabled={escalating}
              className="mt-1.5 text-[13px] font-medium"
              style={{ color: accent }}
            >
              {escalating ? 'Asking…' : 'Ask a person instead'}
            </button>
          )}
        </Reply>
      )}
      {q.staffAnswer ? (
        <Reply icon={<UserRound className="size-3.5" />} who={q.staffName ?? 'Staff'}>
          <p className="whitespace-pre-line">{q.staffAnswer}</p>
        </Reply>
      ) : (
        q.wantsStaff && (
          <div className="flex items-center gap-1.5 px-1 text-[13px] text-muted">
            <Spinner className="size-3.5" /> Waiting for a staff member to reply…
          </div>
        )
      )}
    </div>
  );
}

function Reply({
  icon,
  who,
  children,
}: {
  icon: React.ReactNode;
  who: string;
  children: React.ReactNode;
}) {
  return (
    <div className="max-w-[90%] rounded-2xl rounded-bl-md border border-line bg-surface px-3.5 py-2.5 text-sm text-body">
      <p className="mb-1 flex items-center gap-1 text-xs font-medium text-muted">
        {icon} {who}
      </p>
      {children}
    </div>
  );
}

// ── Bits ──────────────────────────────────────────────────────────────────

function TabButton({
  active,
  onClick,
  accent,
  count,
  children,
}: {
  active: boolean;
  onClick: () => void;
  accent: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'relative flex h-12 items-center justify-center gap-1.5 text-sm font-medium transition-colors',
        active ? 'text-strong' : 'text-muted',
      )}
    >
      {children}
      {!!count && (
        <span
          className="flex size-5 items-center justify-center rounded-full text-[11px] font-semibold text-white"
          style={{ backgroundColor: accent }}
        >
          {count}
        </span>
      )}
      {active && (
        <span
          className="absolute inset-x-6 bottom-0 h-0.5 rounded-full"
          style={{ backgroundColor: accent }}
        />
      )}
    </button>
  );
}

/** The cart survives a reload or an accidental back-swipe on the same table. */
function useCart(token: string): [Cart, React.Dispatch<React.SetStateAction<Cart>>] {
  const key = `stamposa.cart.${token}`;
  const [cart, setCart] = useState<Cart>({});
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setCart(JSON.parse(raw) as Cart);
    } catch {
      // Storage blocked (private mode): the cart just won't persist.
    }
    loaded.current = true;
  }, [key]);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      if (Object.keys(cart).length) localStorage.setItem(key, JSON.stringify(cart));
      else localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }, [cart, key]);

  return useMemo(() => [cart, setCart], [cart]);
}

function newKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
