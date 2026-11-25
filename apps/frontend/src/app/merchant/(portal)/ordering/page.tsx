'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  ChefHat,
  Copy,
  Download,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Star,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api/client';
import { downloadAuthenticated } from '@/lib/download';
import {
  formatMoney,
  merchantBoardApi,
  merchantOrderingApi,
  type DiningTable,
  type MenuCategory,
  type MenuItem,
  type MenuItemInput,
  type MerchantOrdering,
} from '@/lib/api/ordering';
import { cn } from '@stamposa/ui/lib/utils';
import { Button } from '@stamposa/ui/components/button';
import { OrderBoard } from '@/components/ordering/order-board';
import { PageHeader } from '@/components/layout/page-header';
import { Field, Input, Textarea } from '@/components/ui/field';
import { LoadError } from '@/components/ui/load-error';
import { Modal } from '@/components/ui/modal';
import { Badge, EmptyState, Panel, PanelHeader, Spinner } from '@/components/ui/surface';
import { Switch } from '@/components/ui/switch';

type Tab = 'live' | 'menu' | 'tables' | 'settings';
const QUERY_KEY = ['merchant', 'ordering'];

const errorText = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export default function OrderingPage() {
  const [tab, setTab] = useState<Tab>('menu');
  const overview = useQuery({
    queryKey: QUERY_KEY,
    queryFn: merchantOrderingApi.overview,
  });

  // Once set up, the live board is what the owner comes here for.
  const [initialised, setInitialised] = useState(false);
  useEffect(() => {
    if (overview.data && !initialised) {
      setInitialised(true);
      if (overview.data.orderingEnabled && overview.data.tables.length > 0) setTab('live');
    }
  }, [overview.data, initialised]);

  return (
    <>
      <PageHeader
        title="Table orders"
        description="Guests scan the QR on their table, order from your menu, follow their order and see their bill — and ask about any dish."
      />

      <div className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
        {(
          [
            ['live', 'Live orders'],
            ['menu', 'Menu'],
            ['tables', 'Tables & QR codes'],
            ['settings', 'Settings'],
          ] as Array<[Tab, string]>
        ).map(([value, label]) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              tab === value
                ? 'border-brand-600 text-strong'
                : 'border-transparent text-muted hover:text-strong',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {overview.isPending ? (
        <div className="flex justify-center py-20">
          <Spinner className="size-6" />
        </div>
      ) : overview.isError || !overview.data ? (
        <LoadError
          title="Couldn't load table ordering"
          error={overview.error}
          onRetry={() => void overview.refetch()}
        />
      ) : (
        <>
          {tab === 'live' && <OrderBoard api={merchantBoardApi} queryKey="merchant" />}
          {tab === 'menu' && <MenuEditor data={overview.data} />}
          {tab === 'tables' && <TablesEditor data={overview.data} />}
          {tab === 'settings' && (
            <SettingsPanel data={overview.data} onSetupMenu={() => setTab('menu')} />
          )}
        </>
      )}
    </>
  );
}

// ── Settings ──────────────────────────────────────────────────────────────

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'];

function SettingsPanel({ data, onSetupMenu }: { data: MerchantOrdering; onSetupMenu: () => void }) {
  const queryClient = useQueryClient();
  const [taxPercent, setTaxPercent] = useState(String(data.orderTaxBps / 100));
  const dishCount =
    data.menu.uncategorized.length + data.menu.categories.reduce((n, c) => n + c.items.length, 0);

  const save = useMutation({
    mutationFn: merchantOrderingApi.updateSettings,
    onSuccess: (settings) => {
      queryClient.setQueryData<MerchantOrdering>(QUERY_KEY, (old) =>
        old ? { ...old, ...settings } : old,
      );
      toast.success('Saved');
    },
    onError: (e) => toast.error(errorText(e, 'Could not save.')),
  });

  const saveTax = () => {
    const pct = Number(taxPercent);
    if (!Number.isFinite(pct) || pct < 0 || pct > 50) {
      toast.error('Enter a tax rate between 0 and 50%.');
      return;
    }
    save.mutate({ orderTaxBps: Math.round(pct * 100) });
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Panel>
        <PanelHeader title="Ordering" />
        <div className="space-y-5 p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-strong">Accept orders from tables</p>
              <p className="mt-0.5 text-[13px] text-muted">
                When off, the table QR codes show “ordering isn’t available”.
              </p>
            </div>
            <Switch
              checked={data.orderingEnabled}
              disabled={save.isPending}
              onCheckedChange={(checked) => {
                if (checked && dishCount === 0) {
                  toast.error('Add at least one dish to your menu first.');
                  onSetupMenu();
                  return;
                }
                save.mutate({ orderingEnabled: checked });
              }}
              aria-label="Accept orders from tables"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Currency">
              {(p) => (
                <select
                  {...p}
                  value={data.currencyCode}
                  onChange={(e) => save.mutate({ currencyCode: e.target.value })}
                  className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-strong"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Tax on the bill (%)" hint="e.g. 5 for GST at 5%">
              {(p) => (
                <Input
                  {...p}
                  inputMode="decimal"
                  value={taxPercent}
                  onChange={(e) => setTaxPercent(e.target.value)}
                  onBlur={() => {
                    if (Number(taxPercent) * 100 !== data.orderTaxBps) saveTax();
                  }}
                />
              )}
            </Field>
          </div>
          <p className="text-[13px] text-muted">
            A tax change applies to tables that open after it — bills already running keep their
            rate.
          </p>
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Dish questions" />
        <div className="space-y-3 p-5 text-sm text-body">
          <p className="flex items-start gap-2">
            <Bot className="mt-0.5 size-4 shrink-0 text-brand-600" />
            {data.assistantAvailable ? (
              <span>
                The <strong>menu assistant</strong> is on. It answers guests instantly using only
                your menu — names, descriptions, veg tags, chef’s picks and what sells best — and
                sends anything it can’t answer (like allergens it can’t confirm) to your staff.
              </span>
            ) : (
              <span>
                The AI menu assistant isn’t set up on this server yet, so your staff answer every
                question from the order board.
              </span>
            )}
          </p>
          <p className="text-[13px] text-muted">
            Tip: good descriptions (“medium spicy, contains peanuts”) and chef’s picks make the
            assistant’s answers much better.
          </p>
        </div>
      </Panel>
    </div>
  );
}

// ── Menu ──────────────────────────────────────────────────────────────────

function MenuEditor({ data }: { data: MerchantOrdering }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  const [editing, setEditing] = useState<{
    item: MenuItem | null;
    categoryId: string | null;
  } | null>(null);
  const [sectionModal, setSectionModal] = useState<{
    category: MenuCategory | null;
  } | null>(null);
  const money = (m: number) => formatMoney(m, data.currencyCode);

  const patchItem = useMutation({
    mutationFn: (v: { id: string; data: Partial<MenuItemInput> }) =>
      merchantOrderingApi.updateItem(v.id, v.data),
    onSuccess: () => void refresh(),
    onError: (e) => toast.error(errorText(e, 'Could not update the dish.')),
  });
  const deleteItem = useMutation({
    mutationFn: merchantOrderingApi.deleteItem,
    onSuccess: () => {
      toast.success('Dish removed');
      void refresh();
    },
    onError: (e) => toast.error(errorText(e, 'Could not remove the dish.')),
  });
  const deleteCategory = useMutation({
    mutationFn: merchantOrderingApi.deleteCategory,
    onSuccess: () => {
      toast.success('Section removed — its dishes moved to “Other dishes”.');
      void refresh();
    },
    onError: (e) => toast.error(errorText(e, 'Could not remove the section.')),
  });

  const groups: Array<{ category: MenuCategory | null; items: MenuItem[] }> = [
    ...data.menu.categories.map((c) => ({ category: c, items: c.items })),
    ...(data.menu.uncategorized.length ? [{ category: null, items: data.menu.uncategorized }] : []),
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="brand"
          onClick={() =>
            setEditing({
              item: null,
              categoryId: data.menu.categories[0]?.id ?? null,
            })
          }
        >
          <Plus className="size-4" /> Add dish
        </Button>
        <Button variant="secondary" onClick={() => setSectionModal({ category: null })}>
          <Plus className="size-4" /> Add section
        </Button>
      </div>

      {groups.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<UtensilsCrossed className="size-5" />}
            title="Your menu is empty"
            description="Add sections like “Coffee” or “Starters”, then the dishes guests can order."
          />
        </Panel>
      ) : (
        groups.map(({ category, items }) => (
          <Panel key={category?.id ?? 'uncategorized'}>
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
              <h2 className="text-[15px] font-semibold text-strong">
                {category?.name ?? 'Other dishes'}
              </h2>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditing({ item: null, categoryId: category?.id ?? null })}
                >
                  <Plus className="size-4" /> Dish
                </Button>
                {category && (
                  <>
                    <button
                      onClick={() => setSectionModal({ category })}
                      className="rounded-md p-2 text-muted hover:bg-surface-2 hover:text-strong"
                      aria-label={`Rename ${category.name}`}
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button
                      onClick={() => {
                        if (
                          window.confirm(
                            `Remove the “${category.name}” section? Its dishes stay on the menu.`,
                          )
                        ) {
                          deleteCategory.mutate(category.id);
                        }
                      }}
                      className="rounded-md p-2 text-muted hover:bg-surface-2 hover:text-red-600"
                      aria-label={`Remove ${category.name}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
            {items.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted">No dishes in this section yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-strong">
                        {item.isVeg !== null && (
                          <span
                            className={cn(
                              'size-2.5 rounded-full',
                              item.isVeg ? 'bg-emerald-600' : 'bg-red-600',
                            )}
                            title={item.isVeg ? 'Veg' : 'Non-veg'}
                          />
                        )}
                        {item.name}
                        {!item.isAvailable && <Badge tone="zinc">Sold out</Badge>}
                      </p>
                      <p className="truncate text-[13px] text-muted">
                        {money(item.priceMinor)}
                        {item.description ? ` · ${item.description}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() =>
                          patchItem.mutate({
                            id: item.id,
                            data: { isRecommended: !item.isRecommended },
                          })
                        }
                        className={cn(
                          'flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium',
                          item.isRecommended
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                            : 'text-muted hover:bg-surface-2',
                        )}
                        title="Chef’s pick — highlighted to guests and favoured by the assistant"
                      >
                        <Star className={cn('size-3.5', item.isRecommended && 'fill-current')} />{' '}
                        Chef’s pick
                      </button>
                      <label className="flex items-center gap-2 text-xs text-muted">
                        Available
                        <Switch
                          checked={item.isAvailable}
                          onCheckedChange={(checked) =>
                            patchItem.mutate({
                              id: item.id,
                              data: { isAvailable: checked },
                            })
                          }
                          aria-label={`${item.name} available`}
                        />
                      </label>
                      <button
                        onClick={() => setEditing({ item, categoryId: item.categoryId })}
                        className="rounded-md p-2 text-muted hover:bg-surface-2 hover:text-strong"
                        aria-label={`Edit ${item.name}`}
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button
                        onClick={() => {
                          if (
                            window.confirm(
                              `Remove “${item.name}” from the menu? Past bills keep it.`,
                            )
                          ) {
                            deleteItem.mutate(item.id);
                          }
                        }}
                        className="rounded-md p-2 text-muted hover:bg-surface-2 hover:text-red-600"
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        ))
      )}

      <DishModal
        state={editing}
        categories={data.menu.categories}
        currencyCode={data.currencyCode}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          void refresh();
        }}
      />
      <SectionModal
        state={sectionModal}
        onClose={() => setSectionModal(null)}
        onSaved={() => {
          setSectionModal(null);
          void refresh();
        }}
      />
    </div>
  );
}

function DishModal({
  state,
  categories,
  currencyCode,
  onClose,
  onSaved,
}: {
  state: { item: MenuItem | null; categoryId: string | null } | null;
  categories: MenuCategory[];
  currencyCode: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const item = state?.item ?? null;
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [veg, setVeg] = useState<'veg' | 'nonveg' | 'none'>('none');
  const [pick, setPick] = useState(false);

  useEffect(() => {
    if (!state) return;
    setName(item?.name ?? '');
    setPrice(item ? String(item.priceMinor / 100) : '');
    setDescription(item?.description ?? '');
    setCategoryId(state.categoryId ?? '');
    setVeg(item?.isVeg === true ? 'veg' : item?.isVeg === false ? 'nonveg' : 'none');
    setPick(item?.isRecommended ?? false);
  }, [state, item]);

  const save = useMutation({
    mutationFn: () => {
      const priceMinor = Math.round(Number(price) * 100);
      const data: MenuItemInput = {
        name: name.trim(),
        priceMinor,
        description: description.trim() || null,
        categoryId: categoryId || null,
        isVeg: veg === 'none' ? null : veg === 'veg',
        isRecommended: pick,
      };
      return item
        ? merchantOrderingApi.updateItem(item.id, data)
        : merchantOrderingApi.createItem(data);
    },
    onSuccess: () => {
      toast.success(item ? 'Dish updated' : 'Dish added');
      onSaved();
    },
    onError: (e) => toast.error(errorText(e, 'Could not save the dish.')),
  });

  const priceValid = price.trim() !== '' && Number.isFinite(Number(price)) && Number(price) >= 0;
  const valid = name.trim().length > 0 && priceValid;

  return (
    <Modal open={!!state} onClose={onClose} title={item ? `Edit ${item.name}` : 'Add a dish'}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) save.mutate();
        }}
      >
        <Field label="Name">
          {(p) => (
            <Input
              {...p}
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 80))}
              placeholder="Masala chai"
              autoFocus
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Price (${currencyCode})`}>
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="120"
              />
            )}
          </Field>
          <Field label="Section">
            {(p) => (
              <select
                {...p}
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-strong"
              >
                <option value="">Other dishes</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field
          label="Description"
          optional
          hint="Ingredients, spice level, allergens — guests and the assistant read this."
        >
          {(p) => (
            <Textarea
              {...p}
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 500))}
              rows={3}
            />
          )}
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['veg', 'Veg'],
              ['nonveg', 'Non-veg'],
              ['none', 'Not tagged'],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              onClick={() => setVeg(value)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-[13px]',
                veg === value
                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                  : 'border-line text-body hover:bg-surface-2',
              )}
            >
              {label}
            </button>
          ))}
          <label className="ml-auto flex items-center gap-2 text-[13px] text-body">
            <input
              type="checkbox"
              checked={pick}
              onChange={(e) => setPick(e.target.checked)}
              className="size-4"
            />
            <ChefHat className="size-4 text-amber-600" /> Chef’s pick
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="brand" disabled={!valid} loading={save.isPending}>
            {item ? 'Save' : 'Add dish'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function SectionModal({
  state,
  onClose,
  onSaved,
}: {
  state: { category: MenuCategory | null } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  useEffect(() => setName(state?.category?.name ?? ''), [state]);
  const save = useMutation({
    mutationFn: async () => {
      if (state?.category) {
        await merchantOrderingApi.updateCategory(state.category.id, {
          name: name.trim(),
        });
      } else {
        await merchantOrderingApi.createCategory(name.trim());
      }
    },
    onSuccess: () => onSaved(),
    onError: (e) => toast.error(errorText(e, 'Could not save the section.')),
  });
  return (
    <Modal
      open={!!state}
      onClose={onClose}
      title={state?.category ? 'Rename section' : 'Add a section'}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) save.mutate();
        }}
      >
        <Field label="Section name">
          {(p) => (
            <Input
              {...p}
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 60))}
              placeholder="Starters"
              autoFocus
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="brand" disabled={!name.trim()} loading={save.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ── Tables ────────────────────────────────────────────────────────────────

function TablesEditor({ data }: { data: MerchantOrdering }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  const [label, setLabel] = useState('');
  const [qrFor, setQrFor] = useState<DiningTable | null>(null);

  const create = useMutation({
    mutationFn: () => merchantOrderingApi.createTable(label.trim()),
    onSuccess: (t) => {
      toast.success(`Table ${t.label} added`);
      setLabel('');
      void refresh();
    },
    onError: (e) => toast.error(errorText(e, 'Could not add the table.')),
  });
  const update = useMutation({
    mutationFn: (v: { id: string; isActive: boolean }) =>
      merchantOrderingApi.updateTable(v.id, { isActive: v.isActive }),
    onSuccess: () => void refresh(),
    onError: (e) => toast.error(errorText(e, 'Could not update the table.')),
  });
  const remove = useMutation({
    mutationFn: merchantOrderingApi.deleteTable,
    onSuccess: () => {
      toast.success('Table removed');
      void refresh();
    },
    onError: (e) => toast.error(errorText(e, 'Could not remove the table.')),
  });

  return (
    <div className="space-y-5">
      <Panel className="p-5">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (label.trim()) create.mutate();
          }}
        >
          <div className="w-48">
            <Field label="New table">
              {(p) => (
                <Input
                  {...p}
                  value={label}
                  onChange={(e) => setLabel(e.target.value.slice(0, 30))}
                  placeholder="T4 or Patio 2"
                />
              )}
            </Field>
          </div>
          <Button type="submit" variant="brand" disabled={!label.trim()} loading={create.isPending}>
            <Plus className="size-4" /> Add table
          </Button>
        </form>
        <p className="mt-3 text-[13px] text-muted">
          Each table gets its own QR code. Print it and place it on that table — orders arrive on
          your board labelled with the table.
        </p>
      </Panel>

      {data.tables.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<QrCode className="size-5" />}
            title="No tables yet"
            description="Add your first table above."
          />
        </Panel>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {data.tables.map((t) => (
            <Panel key={t.id} className={cn('p-4', !t.isActive && 'opacity-70')}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-base font-bold text-strong">Table {t.label}</p>
                  <p className="text-xs text-muted">
                    {!t.isActive ? 'Switched off' : t.hasOpenBill ? 'Guests seated' : 'Free'}
                  </p>
                </div>
                <Switch
                  checked={t.isActive}
                  onCheckedChange={(checked) => update.mutate({ id: t.id, isActive: checked })}
                  aria-label={`Table ${t.label} active`}
                />
              </div>
              <div className="mt-4 flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  className="flex-1"
                  onClick={() => setQrFor(t)}
                >
                  <QrCode className="size-4" /> QR code
                </Button>
                <button
                  onClick={() => {
                    if (window.confirm(`Remove table ${t.label}?`)) remove.mutate(t.id);
                  }}
                  className="rounded-md p-2 text-muted hover:bg-surface-2 hover:text-red-600"
                  aria-label={`Remove table ${t.label}`}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </Panel>
          ))}
        </div>
      )}

      <TableQrModal table={qrFor} onClose={() => setQrFor(null)} onRotated={() => void refresh()} />
    </div>
  );
}

function TableQrModal({
  table,
  onClose,
  onRotated,
}: {
  table: DiningTable | null;
  onClose: () => void;
  onRotated: () => void;
}) {
  const qr = useQuery({
    queryKey: ['merchant', 'ordering', 'qr', table?.id, table?.orderUrl],
    queryFn: () => merchantOrderingApi.tableQr(table!.id),
    enabled: !!table,
  });
  const rotate = useMutation({
    mutationFn: () => merchantOrderingApi.rotateTable(table!.id),
    onSuccess: () => {
      toast.success('New QR link created — print it again; the old one no longer works.');
      onRotated();
      void qr.refetch();
    },
    onError: (e) => toast.error(errorText(e, 'Could not reset the QR link.')),
  });

  return (
    <Modal
      open={!!table}
      onClose={onClose}
      title={table ? `Table ${table.label} QR code` : 'QR code'}
    >
      <div className="flex flex-col items-center gap-4">
        {qr.isPending || !qr.data ? (
          <div className="flex size-56 items-center justify-center">
            <Spinner className="size-6" />
          </div>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL from our API */}
            <img
              src={qr.data.qrDataUrl}
              alt={`QR code for table ${qr.data.label}`}
              className="size-56 rounded-xl border border-line p-2"
            />
            <div className="flex w-full items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-body">
                {qr.data.orderUrl}
              </span>
              <button
                onClick={() => {
                  void navigator.clipboard.writeText(qr.data!.orderUrl);
                  toast.success('Link copied');
                }}
                className="rounded-md p-1.5 text-muted hover:bg-surface-2"
                aria-label="Copy table link"
              >
                <Copy className="size-4" />
              </button>
            </div>
            <div className="flex w-full flex-wrap gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() =>
                  void downloadAuthenticated(
                    merchantOrderingApi.tableQrPngPath(table!.id),
                    `table-${table!.label}-qr.png`,
                  ).catch(() => toast.error('Could not download the QR code.'))
                }
              >
                <Download className="size-4" /> Download PNG
              </Button>
              <Button
                variant="ghost"
                loading={rotate.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      'Create a new link for this table? The printed QR will stop working.',
                    )
                  ) {
                    rotate.mutate();
                  }
                }}
              >
                <RefreshCw className="size-4" /> Reset link
              </Button>
            </div>
            <p className="text-center text-xs text-muted">
              Open the link on your phone to see exactly what guests see.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
