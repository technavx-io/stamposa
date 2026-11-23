'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellRing,
  Bot,
  CheckCheck,
  ChefHat,
  CircleCheck,
  MessageCircleQuestion,
  Receipt,
  Send,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api/client';
import {
  formatMoney,
  type Board,
  type BoardApi,
  type Order,
  type OrderStatus,
  type PaymentMethod,
} from '@/lib/api/ordering';
import { cn, timeAgo } from '@stamposa/ui/lib/utils';
import { Button } from '@stamposa/ui/components/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { LoadError } from '@/components/ui/load-error';
import { Modal } from '@/components/ui/modal';
import { Badge, EmptyState, Panel, Spinner } from '@/components/ui/surface';

const POLL_MS = 5_000;

type BoardOrder = Board['orders'][number];
type BoardBill = Board['bills'][number];
type BoardQuestion = Board['questions'][number];

const NEXT_STEP: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  PLACED: { to: 'ACCEPTED', label: 'Accept' },
  ACCEPTED: { to: 'PREPARING', label: 'Start preparing' },
  PREPARING: { to: 'READY', label: 'Mark ready' },
  READY: { to: 'SERVED', label: 'Mark served' },
};

const COLUMNS: Array<{
  title: string;
  statuses: OrderStatus[];
  empty: string;
}> = [
  { title: 'New', statuses: ['PLACED'], empty: 'No new orders' },
  {
    title: 'In the kitchen',
    statuses: ['ACCEPTED', 'PREPARING'],
    empty: 'Nothing cooking',
  },
  { title: 'Ready to serve', statuses: ['READY'], empty: 'Nothing waiting' },
];

/**
 * The live counter board: new orders arrive here, move through the kitchen,
 * get served, and each table's running bill is settled from here. Polls
 * every few seconds and chimes when a new order or question comes in.
 */
export function OrderBoard({ api, queryKey }: { api: BoardApi; queryKey: string }) {
  const queryClient = useQueryClient();
  const [sound, setSound] = useState(true);
  const [cancelling, setCancelling] = useState<BoardOrder | null>(null);
  const [settling, setSettling] = useState<BoardBill | null>(null);

  const board = useQuery({
    queryKey: ['ordering-board', queryKey],
    queryFn: api.board,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
  });

  useArrivalAlerts(board.data, sound);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['ordering-board', queryKey] });

  const setStatus = useMutation({
    mutationFn: (v: { id: string; status: OrderStatus; reason?: string }) =>
      api.setStatus(v.id, v.status, v.reason),
    onSuccess: (order) => {
      if (order.status === 'CANCELLED') toast.success(`Order ${order.seq} cancelled`);
      setCancelling(null);
      void refresh();
    },
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : 'Could not update the order.');
      void refresh();
    },
  });

  if (board.isPending) {
    return (
      <div className="flex justify-center py-20">
        <Spinner className="size-6" />
      </div>
    );
  }
  if (board.isError || !board.data) {
    return (
      <LoadError
        title="Couldn't load orders"
        error={board.error}
        onRetry={() => void board.refetch()}
      />
    );
  }

  const data = board.data;
  const money = (m: number) => formatMoney(m, data.currencyCode);

  return (
    <div className="space-y-6">
      {!data.orderingEnabled && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          Table ordering is switched off, so guests can’t send new orders. The owner can switch it
          on under Table orders → Settings.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <Badge tone={data.orders.some((o) => o.status === 'PLACED') ? 'amber' : 'zinc'}>
          {data.orders.filter((o) => o.status === 'PLACED').length} new
        </Badge>
        <Badge tone="zinc">{data.bills.length} tables open</Badge>
        {data.questions.length > 0 && <Badge tone="brand">{data.questions.length} questions</Badge>}
        <button
          onClick={() => setSound((s) => !s)}
          className="ml-auto flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-muted hover:bg-surface-2 hover:text-strong"
        >
          {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
          {sound ? 'Sound on' : 'Sound off'}
        </button>
      </div>

      {data.questions.length > 0 && (
        <section>
          <SectionTitle icon={<MessageCircleQuestion className="size-4" />}>
            Guests asking
          </SectionTitle>
          <div className="grid gap-3 md:grid-cols-2">
            {data.questions.map((q) => (
              <QuestionCard key={q.id} q={q} api={api} onAnswered={() => void refresh()} />
            ))}
          </div>
        </section>
      )}

      <section>
        <SectionTitle icon={<ChefHat className="size-4" />}>Orders</SectionTitle>
        <div className="grid gap-3 lg:grid-cols-3">
          {COLUMNS.map((col) => {
            const orders = data.orders.filter((o) => col.statuses.includes(o.status));
            return (
              <div key={col.title} className="rounded-2xl bg-surface-2/60 p-2.5">
                <h3 className="mb-2 flex items-center justify-between px-1.5 text-[13px] font-semibold text-strong">
                  {col.title}
                  <span className="text-muted">{orders.length}</span>
                </h3>
                <div className="space-y-2.5">
                  {orders.length === 0 ? (
                    <p className="px-1.5 py-6 text-center text-[13px] text-muted">{col.empty}</p>
                  ) : (
                    orders.map((o) => (
                      <OrderCard
                        key={o.id}
                        order={o}
                        busy={setStatus.isPending && setStatus.variables?.id === o.id}
                        onAdvance={(to) => setStatus.mutate({ id: o.id, status: to })}
                        onCancel={() => setCancelling(o)}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <SectionTitle icon={<Receipt className="size-4" />}>Open tables</SectionTitle>
        {data.bills.length === 0 ? (
          <Panel>
            <EmptyState
              icon={<UtensilsCrossed className="size-5" />}
              title="No tables open"
              description="When guests scan a table QR and order, their running bill shows up here."
            />
          </Panel>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.bills.map((b) => (
              <BillCard key={b.id} bill={b} money={money} onSettle={() => setSettling(b)} />
            ))}
          </div>
        )}
      </section>

      <CancelModal
        order={cancelling}
        busy={setStatus.isPending}
        onClose={() => setCancelling(null)}
        onConfirm={(reason) =>
          cancelling && setStatus.mutate({ id: cancelling.id, status: 'CANCELLED', reason })
        }
      />
      <SettleModal
        bill={settling}
        api={api}
        money={money}
        onClose={() => setSettling(null)}
        onSettled={() => {
          setSettling(null);
          void refresh();
        }}
      />
    </div>
  );
}

function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h2 className="mb-2.5 flex items-center gap-1.5 text-[15px] font-semibold text-strong">
      {icon}
      {children}
    </h2>
  );
}

function OrderCard({
  order,
  busy,
  onAdvance,
  onCancel,
}: {
  order: BoardOrder;
  busy: boolean;
  onAdvance: (to: OrderStatus) => void;
  onCancel: () => void;
}) {
  const next = NEXT_STEP[order.status];
  const isNew = order.status === 'PLACED';
  return (
    <div
      className={cn(
        'rounded-xl border bg-surface p-3 shadow-sm',
        isNew ? 'border-amber-300 dark:border-amber-700' : 'border-line',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-base font-bold text-strong">Table {order.tableLabel}</p>
          <p className="text-xs text-muted">
            Order {order.seq} · {timeAgo(order.placedAt)}
            {order.status === 'PREPARING' && ' · preparing'}
          </p>
        </div>
        {order.status !== 'READY' && (
          <button
            onClick={onCancel}
            className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-red-600"
            aria-label={`Cancel order ${order.seq} for table ${order.tableLabel}`}
            title="Cancel order"
          >
            <X className="size-4" />
          </button>
        )}
      </div>
      <ul className="mt-2 space-y-1 text-sm">
        {order.items.map((line, i) => (
          <li key={i}>
            <span className="font-semibold text-strong">{line.quantity} ×</span>{' '}
            <span className="text-body">{line.name}</span>
            {line.note && (
              <span className="block pl-5 text-xs text-amber-700 dark:text-amber-400">
                ↳ {line.note}
              </span>
            )}
          </li>
        ))}
      </ul>
      {order.note && (
        <p className="mt-2 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          {order.note}
        </p>
      )}
      {next && (
        <Button
          size="sm"
          variant={isNew ? 'brand' : 'secondary'}
          className="mt-3 w-full"
          loading={busy}
          onClick={() => onAdvance(next.to)}
        >
          {order.status === 'READY' ? (
            <CheckCheck className="size-4" />
          ) : (
            <CircleCheck className="size-4" />
          )}
          {next.label}
        </Button>
      )}
    </div>
  );
}

function BillCard({
  bill,
  money,
  onSettle,
}: {
  bill: BoardBill;
  money: (m: number) => string;
  onSettle: () => void;
}) {
  const served = bill.orders.filter((o) => o.status !== 'CANCELLED');
  const empty = served.length === 0;
  return (
    <Panel className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-base font-bold text-strong">Table {bill.tableLabel}</p>
          <p className="text-xs text-muted">
            Open {timeAgo(bill.openedAt)} · {served.length} order
            {served.length === 1 ? '' : 's'}
          </p>
        </div>
        {bill.billRequestedAt && (
          <Badge tone="amber" className="shrink-0">
            <BellRing className="mr-1 size-3" /> Wants the bill
          </Badge>
        )}
      </div>
      {empty ? (
        <p className="mt-3 text-[13px] text-muted">
          {bill.orders.length ? 'Every order was cancelled.' : 'No orders yet — only questions.'}
        </p>
      ) : (
        <p className="mt-3 text-xl font-semibold text-strong">{money(bill.totalMinor)}</p>
      )}
      {bill.activeOrderCount > 0 && (
        <p className="mt-1 text-xs text-muted">
          {bill.activeOrderCount} order{bill.activeOrderCount === 1 ? '' : 's'} still in progress
        </p>
      )}
      <Button
        size="sm"
        variant={bill.billRequestedAt ? 'brand' : 'secondary'}
        className="mt-3 w-full"
        onClick={onSettle}
      >
        <Receipt className="size-4" /> {empty ? 'Clear table' : 'View bill & settle'}
      </Button>
    </Panel>
  );
}

function QuestionCard({
  q,
  api,
  onAnswered,
}: {
  q: BoardQuestion;
  api: BoardApi;
  onAnswered: () => void;
}) {
  const [answer, setAnswer] = useState('');
  const send = useMutation({
    mutationFn: () => api.answer(q.id, answer.trim()),
    onSuccess: () => {
      toast.success(`Reply sent to table ${q.tableLabel}`);
      setAnswer('');
      onAnswered();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not send the reply.'),
  });
  return (
    <Panel className="p-4">
      <p className="text-xs font-semibold text-muted">
        Table {q.tableLabel} · {timeAgo(q.createdAt)}
        {q.dishName && <> · about {q.dishName}</>}
      </p>
      <p className="mt-1 text-sm font-medium text-strong">“{q.question}”</p>
      {q.aiAnswer && (
        <p className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">
          <Bot className="mr-1 inline size-3.5" />
          Assistant said: {q.aiAnswer}
        </p>
      )}
      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (answer.trim()) send.mutate();
        }}
      >
        <Textarea
          value={answer}
          onChange={(e) => setAnswer(e.target.value.slice(0, 1000))}
          placeholder="Type a reply for the guest…"
          rows={1}
          className="min-h-9 flex-1 resize-none text-sm"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (answer.trim() && !send.isPending) send.mutate();
            }
          }}
        />
        <Button
          type="submit"
          size="sm"
          variant="brand"
          disabled={!answer.trim()}
          loading={send.isPending}
          aria-label="Send reply"
        >
          <Send className="size-4" />
        </Button>
      </form>
    </Panel>
  );
}

const CANCEL_REASONS = [
  'Item ran out',
  'Kitchen is closing',
  'Guest changed their mind',
  'Duplicate order',
];

function CancelModal({
  order,
  busy,
  onClose,
  onConfirm,
}: {
  order: (Order & { tableLabel: string }) | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  useEffect(() => setReason(''), [order?.id]);
  return (
    <Modal
      open={!!order}
      onClose={onClose}
      title={order ? `Cancel order ${order.seq} · table ${order.tableLabel}?` : 'Cancel order?'}
      description="The guest sees this reason on their phone, and the order is taken off their bill."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {CANCEL_REASONS.map((r) => (
            <button
              key={r}
              onClick={() => setReason(r)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-[13px]',
                reason === r
                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                  : 'border-line text-body hover:bg-surface-2',
              )}
            >
              {r}
            </button>
          ))}
        </div>
        <Field label="Reason">
          {(p) => (
            <Input
              {...p}
              value={reason}
              onChange={(e) => setReason(e.target.value.slice(0, 200))}
              placeholder="Why is it cancelled?"
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Keep order
          </Button>
          <Button
            variant="danger"
            disabled={!reason.trim()}
            loading={busy}
            onClick={() => onConfirm(reason.trim())}
          >
            Cancel order
          </Button>
        </div>
      </div>
    </Modal>
  );
}

const PAYMENT_METHODS: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'CARD', label: 'Card' },
  { value: 'OTHER', label: 'Other' },
];

function SettleModal({
  bill,
  api,
  money,
  onClose,
  onSettled,
}: {
  bill: BoardBill | null;
  api: BoardApi;
  money: (m: number) => string;
  onClose: () => void;
  onSettled: () => void;
}) {
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  useEffect(() => setMethod(null), [bill?.id]);
  const settle = useMutation({
    mutationFn: (m: PaymentMethod) => api.settle(bill!.id, m),
    onSuccess: (settled) => {
      toast.success(
        settled.totalMinor > 0
          ? `Table ${bill?.tableLabel} paid and cleared`
          : `Table ${bill?.tableLabel} cleared`,
      );
      onSettled();
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not settle the bill.'),
  });

  if (!bill)
    return (
      <Modal open={false} onClose={onClose} title="">
        {null}
      </Modal>
    );
  const empty = bill.orders.every((o) => o.status === 'CANCELLED');
  const lines = aggregateLines(bill.orders);
  const blocked = bill.activeOrderCount > 0;

  return (
    <Modal
      open
      onClose={onClose}
      title={`Table ${bill.tableLabel}`}
      description={empty ? 'No orders on this table.' : 'Running bill'}
    >
      <div className="space-y-4">
        {!empty && (
          <>
            <ul className="max-h-[40dvh] space-y-1.5 overflow-y-auto text-sm">
              {lines.map((l) => (
                <li key={`${l.name}-${l.unitPriceMinor}`} className="flex justify-between gap-3">
                  <span className="text-body">
                    {l.quantity} × {l.name}
                  </span>
                  <span className="shrink-0 text-body">{money(l.quantity * l.unitPriceMinor)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Subtotal</dt>
                <dd>{money(bill.subtotalMinor)}</dd>
              </div>
              {bill.taxBps > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted">Tax ({bill.taxBps / 100}%)</dt>
                  <dd>{money(bill.taxMinor)}</dd>
                </div>
              )}
              <div className="flex justify-between text-base font-semibold text-strong">
                <dt>Total</dt>
                <dd>{money(bill.totalMinor)}</dd>
              </div>
            </dl>
          </>
        )}
        {blocked ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            Serve or cancel the {bill.activeOrderCount} order
            {bill.activeOrderCount === 1 ? '' : 's'} still in progress before settling.
          </p>
        ) : empty ? (
          <Button
            className="w-full"
            loading={settle.isPending}
            onClick={() => settle.mutate('OTHER')}
          >
            Clear table
          </Button>
        ) : (
          <>
            <div>
              <p className="mb-2 text-[13px] font-medium text-strong">Paid by</p>
              <div className="grid grid-cols-4 gap-2">
                {PAYMENT_METHODS.map((m) => (
                  <button
                    key={m.value}
                    onClick={() => setMethod(m.value)}
                    className={cn(
                      'h-10 rounded-lg border text-sm font-medium',
                      method === m.value
                        ? 'border-brand-600 bg-brand-50 text-brand-700'
                        : 'border-line text-body hover:bg-surface-2',
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <Button
              variant="brand"
              className="w-full"
              disabled={!method}
              loading={settle.isPending}
              onClick={() => method && settle.mutate(method)}
            >
              Mark {money(bill.totalMinor)} paid
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}

function aggregateLines(orders: Order[]) {
  const map = new Map<string, { name: string; unitPriceMinor: number; quantity: number }>();
  for (const order of orders) {
    if (order.status === 'CANCELLED') continue;
    for (const line of order.items) {
      const key = `${line.name}\u0000${line.unitPriceMinor}`;
      const existing = map.get(key);
      if (existing) existing.quantity += line.quantity;
      else
        map.set(key, {
          name: line.name,
          unitPriceMinor: line.unitPriceMinor,
          quantity: line.quantity,
        });
    }
  }
  return [...map.values()];
}

/** Toast + chime when an order or question arrives after the first load. */
function useArrivalAlerts(board: Board | undefined, sound: boolean) {
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!board) return;
    const ids = [
      ...board.orders.filter((o) => o.status === 'PLACED').map((o) => `o:${o.id}`),
      ...board.questions.map((q) => `q:${q.id}`),
    ];
    if (seen.current === null) {
      seen.current = new Set(ids);
      return;
    }
    const fresh = ids.filter((id) => !seen.current!.has(id));
    fresh.forEach((id) => seen.current!.add(id));
    if (fresh.length === 0) return;

    const newOrders = board.orders.filter((o) => fresh.includes(`o:${o.id}`));
    const newQuestions = board.questions.filter((q) => fresh.includes(`q:${q.id}`));
    for (const o of newOrders)
      toast.info(`New order from table ${o.tableLabel}`, { duration: 8000 });
    for (const q of newQuestions)
      toast.info(`Table ${q.tableLabel} has a question`, { duration: 8000 });
    if (sound) chime();
  }, [board, sound]);
}

function chime() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.32);
    });
    setTimeout(() => void ctx.close(), 1000);
  } catch {
    // Audio blocked until the user interacts — the toast still shows.
  }
}
