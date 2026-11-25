'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Download, Gift, Layers, Ticket } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api/client';
import { adminApi } from '@/lib/api/admin-client';
import type {
  LifetimeBatch,
  LifetimeBatchCode,
  PromoBatch,
  PromoBatchCode,
  PromoCode,
} from '@/lib/api/admin-types';
import { cn, formatDate } from '@stamposa/ui/lib/utils';
import { Card, EmptyRow, Pill } from '@/components/admin/admin-ui';
import { Button } from '@stamposa/ui/components/button';
import { Modal } from '@/components/ui/modal';
import { Spinner } from '@/components/ui/surface';
import { LoadError } from '@/components/ui/load-error';

const inputCls =
  'h-10 w-full rounded-lg border border-zinc-300 px-3 text-sm focus:border-brand-500 focus:outline-2 focus:outline-brand-600/20';

type Tier = 'STARTER' | 'GROWTH' | 'PRO';
type Mode = 'single' | 'multiple' | 'appsumo';

interface FormState {
  mode: Mode;
  code: string;
  label: string;
  prefix: string;
  count: number;
  tier: Tier;
  freeMonths: number;
  /** Grant the plan for life instead of a number of months. */
  lifetime: boolean;
  maxRedemptions: number;
  expiresAt: string;
  /** AppSumo mode: how many lifetime codes, and an optional batch label. */
  sumoCount: number;
  sumoBatch: string;
}

const EMPTY_FORM: FormState = {
  mode: 'single',
  code: '',
  label: '',
  prefix: '',
  count: 50,
  tier: 'GROWTH',
  freeMonths: 6,
  lifetime: false,
  maxRedemptions: 30,
  expiresAt: '',
  sumoCount: 1000,
  sumoBatch: '',
};

const MAX_BATCH = 5000;
/** Longest timed grant; anything longer uses the lifetime option. */
const MAX_MONTHS = 120;
/** AppSumo accepts 1,000–10,000 codes per upload. */
const MAX_SUMO = 10000;

const errorText = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export default function PromoCodesPage() {
  const qc = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [minted, setMinted] = useState<{
    batch: PromoBatch;
    codes: string[];
  } | null>(null);
  const [sumoMinted, setSumoMinted] = useState<{
    batch: string;
    codes: string[];
  } | null>(null);

  const codes = useQuery({
    queryKey: ['admin', 'promo-codes'],
    queryFn: adminApi.promoCodes,
  });
  const batches = useQuery({
    queryKey: ['admin', 'promo-batches'],
    queryFn: adminApi.promoBatches,
  });
  const sumo = useQuery({
    queryKey: ['admin', 'lifetime-batches'],
    queryFn: adminApi.lifetimeBatches,
  });

  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['admin', 'promo-codes'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'promo-batches'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'lifetime-batches'] }),
    ]);

  const expiresAt = form.expiresAt ? new Date(form.expiresAt).toISOString() : undefined;
  const freeMonths = form.lifetime ? null : form.freeMonths;

  const createSingle = useMutation({
    mutationFn: () =>
      adminApi.createPromoCode({
        code: form.code.trim(),
        tier: form.tier,
        freeMonths,
        maxRedemptions: form.maxRedemptions,
        expiresAt,
      }),
    onSuccess: async () => {
      toast.success('Promo code created');
      setAddOpen(false);
      setForm(EMPTY_FORM);
      await invalidate();
    },
    onError: (e) => toast.error(errorText(e, 'Could not create the code.')),
  });

  const createBatch = useMutation({
    mutationFn: () =>
      adminApi.createPromoBatch({
        label: form.label.trim(),
        prefix: form.prefix.trim() || undefined,
        count: form.count,
        tier: form.tier,
        freeMonths,
        expiresAt,
      }),
    onSuccess: async (result) => {
      setAddOpen(false);
      setForm(EMPTY_FORM);
      setMinted(result);
      await invalidate();
    },
    onError: (e) => toast.error(errorText(e, 'Could not create the codes.')),
  });

  const createSumo = useMutation({
    mutationFn: () =>
      adminApi.generateLifetimeCodes({
        count: form.sumoCount,
        batch: form.sumoBatch.trim() || undefined,
      }),
    onSuccess: async (result) => {
      setAddOpen(false);
      setForm(EMPTY_FORM);
      setSumoMinted(result);
      await invalidate();
    },
    onError: (e) => toast.error(errorText(e, 'Could not create the lifetime codes.')),
  });

  const exportSumo = useMutation({
    mutationFn: async (b: LifetimeBatch) => ({
      batch: b.batch,
      rows: await adminApi.lifetimeBatchCodes(b.batch),
    }),
    onSuccess: ({ batch, rows }) => downloadSumoCsv(batch, rows),
    onError: (e) => toast.error(errorText(e, 'Could not download the codes.')),
  });

  const toggle = useMutation({
    mutationFn: (c: PromoCode) => adminApi.setPromoActive(c.id, !c.active),
    onSuccess: async () => await invalidate(),
    onError: (e) => toast.error(errorText(e, 'Could not update the code.')),
  });

  const toggleBatch = useMutation({
    mutationFn: (b: PromoBatch) => adminApi.setPromoBatchActive(b.id, b.activeCount === 0),
    onSuccess: async (b) => {
      toast.success(
        b.activeCount ? `“${b.label}” codes switched on` : `“${b.label}” codes switched off`,
      );
      await invalidate();
    },
    onError: (e) => toast.error(errorText(e, 'Could not update the batch.')),
  });

  const exportBatch = useMutation({
    mutationFn: (b: PromoBatch) => adminApi.promoBatchCodes(b.id),
    onSuccess: ({ batch, codes: rows }) => downloadCsv(batch, rows),
    onError: (e) => toast.error(errorText(e, 'Could not download the codes.')),
  });

  const submitting = createSingle.isPending || createBatch.isPending || createSumo.isPending;
  const monthsOk = form.lifetime || (form.freeMonths >= 1 && form.freeMonths <= MAX_MONTHS);
  const canSubmit =
    form.mode === 'appsumo'
      ? form.sumoCount >= 1 && form.sumoCount <= MAX_SUMO
      : form.mode === 'single'
        ? form.code.trim().length >= 3 && monthsOk
        : form.label.trim().length >= 2 && form.count >= 1 && form.count <= MAX_BATCH && monthsOk;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Promo codes</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Codes that grant a business a free run of a plan — one shared code, or a batch of unique
            one-use codes.
          </p>
        </div>
        <Button variant="brand" onClick={() => setAddOpen(true)}>
          <Ticket className="size-4" /> New promo code
        </Button>
      </div>

      <h2 className="mb-2 text-sm font-semibold text-slate-700">Single codes</h2>
      <Card>
        {codes.isPending ? (
          <div className="flex h-40 items-center justify-center">
            <Spinner className="size-6" />
          </div>
        ) : codes.isError ? (
          <LoadError
            className="border-0"
            error={codes.error}
            onRetry={() => void codes.refetch()}
          />
        ) : !codes.data || codes.data.length === 0 ? (
          <EmptyRow>No single codes yet.</EmptyRow>
        ) : (
          <ul className="divide-y divide-slate-50">
            {codes.data.map((c) => {
              const full = c.redeemedCount >= c.maxRedemptions;
              const expired = isExpired(c.expiresAt);
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold tracking-wide text-slate-900">
                        {c.code}
                      </span>
                      <Pill tone="indigo">{c.tier}</Pill>
                      <Pill tone="slate">{freeLabel(c.freeMonths)}</Pill>
                      {!c.active && <Pill tone="red">Disabled</Pill>}
                      {expired && <Pill tone="amber">Expired</Pill>}
                      {full && <Pill tone="amber">Full</Pill>}
                    </div>
                    <p className="mt-1 text-[12.5px] text-slate-500">
                      Created {formatDate(c.createdAt)}
                      {c.expiresAt ? ` · expires ${formatDate(c.expiresAt)}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-slate-900 tabular-nums">
                      {c.redeemedCount} / {c.maxRedemptions}
                    </p>
                    <p className="text-[12px] text-slate-500">redeemed</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => toggle.mutate(c)}
                    disabled={toggle.isPending}
                  >
                    {c.active ? 'Disable' : 'Enable'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <h2 className="mb-2 mt-8 text-sm font-semibold text-slate-700">Code batches</h2>
      <Card>
        {batches.isPending ? (
          <div className="flex h-32 items-center justify-center">
            <Spinner className="size-6" />
          </div>
        ) : batches.isError ? (
          <LoadError
            className="border-0"
            error={batches.error}
            onRetry={() => void batches.refetch()}
          />
        ) : !batches.data || batches.data.length === 0 ? (
          <EmptyRow>
            No batches yet. Choose “Multiple codes” to create unique one-use codes for partners or
            influencers.
          </EmptyRow>
        ) : (
          <ul className="divide-y divide-slate-50">
            {batches.data.map((b) => {
              const off = b.activeCount === 0;
              return (
                <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{b.label}</span>
                      <span className="font-mono text-[12px] text-slate-500">
                        {b.prefix}-XXXX-XXXX-XXXX
                      </span>
                      <Pill tone="indigo">{b.tier}</Pill>
                      <Pill tone="slate">{freeLabel(b.freeMonths)}</Pill>
                      {off && <Pill tone="red">Disabled</Pill>}
                      {!off && b.activeCount < b.codeCount && (
                        <Pill tone="amber">{b.codeCount - b.activeCount} disabled</Pill>
                      )}
                      {isExpired(b.expiresAt) && <Pill tone="amber">Expired</Pill>}
                    </div>
                    <p className="mt-1 text-[12.5px] text-slate-500">
                      {b.codeCount} one-use codes · created {formatDate(b.createdAt)}
                      {b.expiresAt ? ` · expires ${formatDate(b.expiresAt)}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-slate-900 tabular-nums">
                      {b.redeemedCount} / {b.codeCount}
                    </p>
                    <p className="text-[12px] text-slate-500">redeemed</p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => exportBatch.mutate(b)}
                      loading={exportBatch.isPending && exportBatch.variables?.id === b.id}
                    >
                      <Download className="size-4" /> CSV
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={toggleBatch.isPending}
                      onClick={() => {
                        const verb = off ? 'Switch on' : 'Switch off';
                        if (
                          window.confirm(
                            `${verb} all ${b.codeCount} codes in “${b.label}”? Businesses that already redeemed keep their free period.`,
                          )
                        ) {
                          toggleBatch.mutate(b);
                        }
                      }}
                    >
                      {off ? 'Enable all' : 'Disable all'}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <h2 className="mb-2 mt-8 text-sm font-semibold text-slate-700">AppSumo lifetime codes</h2>
      <Card>
        {sumo.isPending ? (
          <div className="flex h-24 items-center justify-center">
            <Spinner className="size-6" />
          </div>
        ) : sumo.isError ? (
          <LoadError className="border-0" error={sumo.error} onRetry={() => void sumo.refetch()} />
        ) : !sumo.data || sumo.data.length === 0 ? (
          <EmptyRow>
            No lifetime codes yet. Choose “AppSumo lifetime” to create codes for your AppSumo
            listing.
          </EmptyRow>
        ) : (
          <ul className="divide-y divide-slate-50">
            {sumo.data.map((b) => (
              <li key={b.batch} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{b.batch}</span>
                    <span className="font-mono text-[12px] text-slate-500">
                      SUMO-XXXX-XXXX-XXXX
                    </span>
                    <Pill tone="slate">Lifetime · stackable</Pill>
                    {b.revoked > 0 && <Pill tone="amber">{b.revoked} refunded</Pill>}
                  </div>
                  <p className="mt-1 text-[12.5px] text-slate-500">
                    {b.total.toLocaleString()} codes · created {formatDate(b.createdAt)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium text-slate-900 tabular-nums">
                    {b.redeemed.toLocaleString()} / {b.total.toLocaleString()}
                  </p>
                  <p className="text-[12px] text-slate-500">redeemed</p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => exportSumo.mutate(b)}
                  loading={exportSumo.isPending && exportSumo.variables?.batch === b.batch}
                >
                  <Download className="size-4" /> CSV
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="New promo code"
        description="Businesses enter the code on their Plan page to unlock the plan."
        className="sm:max-w-xl"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!canSubmit) return;
            if (form.mode === 'single') createSingle.mutate();
            else if (form.mode === 'multiple') createBatch.mutate();
            else createSumo.mutate();
          }}
        >
          <div
            className="grid grid-cols-1 gap-2 sm:grid-cols-3"
            role="radiogroup"
            aria-label="Code type"
          >
            <ModeOption
              active={form.mode === 'single'}
              onClick={() => setForm({ ...form, mode: 'single' })}
              icon={<Ticket className="size-4" />}
              title="Single code"
              hint="One shared code, used up to a limit"
            />
            <ModeOption
              active={form.mode === 'multiple'}
              onClick={() => setForm({ ...form, mode: 'multiple' })}
              icon={<Layers className="size-4" />}
              title="Multiple codes"
              hint="Unique codes, each works once"
            />
            <ModeOption
              active={form.mode === 'appsumo'}
              onClick={() => setForm({ ...form, mode: 'appsumo' })}
              icon={<Gift className="size-4" />}
              title="AppSumo lifetime"
              hint="Stackable codes, plan for life"
            />
          </div>

          {form.mode === 'appsumo' ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="sumo-batch" className="text-sm font-medium text-zinc-700">
                    Batch name <span className="font-normal text-zinc-400">(optional)</span>
                  </label>
                  <input
                    id="sumo-batch"
                    value={form.sumoBatch}
                    onChange={(e) => setForm({ ...form, sumoBatch: e.target.value })}
                    placeholder={`appsumo-${new Date().toISOString().slice(0, 10)}`}
                    maxLength={60}
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="sumo-count" className="text-sm font-medium text-zinc-700">
                    Number of codes
                  </label>
                  <input
                    id="sumo-count"
                    type="number"
                    min={1}
                    max={MAX_SUMO}
                    required
                    value={form.sumoCount}
                    onChange={(e) => setForm({ ...form, sumoCount: Number(e.target.value) })}
                    className={inputCls}
                  />
                </div>
              </div>
              <div className="space-y-1.5 rounded-lg bg-slate-50 px-3 py-2.5 text-[12.5px] text-slate-600">
                <p>
                  Codes look like{' '}
                  <span className="font-mono font-medium text-slate-900">SUMO-7KQ4-XM2P-9HTA</span>{' '}
                  and never expire. Each works once, and a business can stack them:
                </p>
                <p className="font-medium text-slate-900">
                  1 code = Starter · 2 codes = Growth · 3 codes = Pro
                </p>
                <p>AppSumo needs 1,000–10,000 codes. Download the CSV and upload it there.</p>
              </div>
            </>
          ) : form.mode === 'single' ? (
            <div className="space-y-1.5">
              <label htmlFor="promo-code" className="text-sm font-medium text-zinc-700">
                Code
              </label>
              <input
                id="promo-code"
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                placeholder="FOUNDERS"
                maxLength={40}
                className={`${inputCls} font-mono uppercase tracking-wide`}
              />
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <label htmlFor="promo-label" className="text-sm font-medium text-zinc-700">
                  Batch name
                </label>
                <input
                  id="promo-label"
                  required
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder="Diwali influencers"
                  maxLength={60}
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="promo-prefix" className="text-sm font-medium text-zinc-700">
                    Code prefix <span className="font-normal text-zinc-400">(optional)</span>
                  </label>
                  <input
                    id="promo-prefix"
                    value={form.prefix}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                      })
                    }
                    placeholder={previewPrefix(form)}
                    maxLength={12}
                    className={`${inputCls} font-mono uppercase tracking-wide`}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="promo-count" className="text-sm font-medium text-zinc-700">
                    Number of codes
                  </label>
                  <input
                    id="promo-count"
                    type="number"
                    min={1}
                    max={MAX_BATCH}
                    required
                    value={form.count}
                    onChange={(e) => setForm({ ...form, count: Number(e.target.value) })}
                    className={inputCls}
                  />
                </div>
              </div>
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-[12.5px] text-slate-600">
                Codes look like{' '}
                <span className="font-mono font-medium text-slate-900">
                  {previewPrefix(form)}-7KQ4-XM2P-9HTA
                </span>
                . Each one works for a single business — download them as a CSV after creating.
              </p>
            </>
          )}

          {form.mode !== 'appsumo' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="promo-tier" className="text-sm font-medium text-zinc-700">
                    Plan
                  </label>
                  <select
                    id="promo-tier"
                    value={form.tier}
                    onChange={(e) => setForm({ ...form, tier: e.target.value as Tier })}
                    className={`${inputCls} bg-white`}
                  >
                    <option value="STARTER">Starter</option>
                    <option value="GROWTH">Growth</option>
                    <option value="PRO">Pro</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="promo-months" className="text-sm font-medium text-zinc-700">
                    Free months
                  </label>
                  <input
                    id="promo-months"
                    type="number"
                    min={1}
                    max={MAX_MONTHS}
                    required={!form.lifetime}
                    disabled={form.lifetime}
                    value={form.lifetime ? '' : form.freeMonths}
                    placeholder={form.lifetime ? 'Lifetime' : undefined}
                    onChange={(e) => setForm({ ...form, freeMonths: Number(e.target.value) })}
                    className={cn(inputCls, form.lifetime && 'cursor-not-allowed bg-zinc-50')}
                  />
                  <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[13px] text-zinc-700">
                    <input
                      type="checkbox"
                      checked={form.lifetime}
                      onChange={(e) => setForm({ ...form, lifetime: e.target.checked })}
                      className="size-4 rounded border-zinc-300 accent-brand-600"
                    />
                    Lifetime (never expires)
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {form.mode === 'single' && (
                  <div className="space-y-1.5">
                    <label htmlFor="promo-max" className="text-sm font-medium text-zinc-700">
                      Max redemptions
                    </label>
                    <input
                      id="promo-max"
                      type="number"
                      min={1}
                      required
                      value={form.maxRedemptions}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          maxRedemptions: Number(e.target.value),
                        })
                      }
                      className={inputCls}
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="promo-expires" className="text-sm font-medium text-zinc-700">
                    Expires (optional)
                  </label>
                  <input
                    id="promo-expires"
                    type="date"
                    value={form.expiresAt}
                    onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
            </>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="brand" disabled={!canSubmit} loading={submitting}>
              {form.mode === 'single'
                ? 'Create code'
                : form.mode === 'multiple'
                  ? `Create ${form.count > 0 ? form.count.toLocaleString() : ''} codes`
                  : `Create ${form.sumoCount > 0 ? form.sumoCount.toLocaleString() : ''} lifetime codes`}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!minted}
        onClose={() => setMinted(null)}
        title={minted ? `${minted.codes.length.toLocaleString()} codes created` : 'Codes created'}
        description={
          minted
            ? `“${minted.batch.label}” · ${minted.batch.tier} ${minted.batch.freeMonths === null ? 'free for life' : `free for ${minted.batch.freeMonths} months`}. Each code works once.`
            : undefined
        }
      >
        {minted && (
          <div className="space-y-4">
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg bg-slate-50 p-3 font-mono text-[13px] text-slate-800">
              {minted.codes.slice(0, 8).map((c) => (
                <li key={c}>{c}</li>
              ))}
              {minted.codes.length > 8 && (
                <li className="font-sans text-slate-500">
                  …and {minted.codes.length - 8} more in the CSV
                </li>
              )}
            </ul>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  void navigator.clipboard.writeText(minted.codes.join('\n'));
                  toast.success('Codes copied');
                }}
              >
                <Copy className="size-4" /> Copy all
              </Button>
              <Button
                variant="brand"
                onClick={() =>
                  downloadCsv(
                    minted.batch,
                    minted.codes.map((code) => ({
                      code,
                      active: true,
                      redeemedAt: null,
                      businessName: null,
                    })),
                  )
                }
              >
                <Download className="size-4" /> Download CSV
              </Button>
            </div>
            <p className="text-[12.5px] text-slate-500">
              You can download this list again any time from Code batches.
            </p>
          </div>
        )}
      </Modal>

      <Modal
        open={!!sumoMinted}
        onClose={() => setSumoMinted(null)}
        title={
          sumoMinted
            ? `${sumoMinted.codes.length.toLocaleString()} lifetime codes created`
            : 'Lifetime codes created'
        }
        description={
          sumoMinted
            ? `“${sumoMinted.batch}” · stackable, never expire. Upload the CSV to AppSumo.`
            : undefined
        }
      >
        {sumoMinted && (
          <div className="space-y-4">
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg bg-slate-50 p-3 font-mono text-[13px] text-slate-800">
              {sumoMinted.codes.slice(0, 8).map((c) => (
                <li key={c}>{c}</li>
              ))}
              {sumoMinted.codes.length > 8 && (
                <li className="font-sans text-slate-500">
                  …and {(sumoMinted.codes.length - 8).toLocaleString()} more in the CSV
                </li>
              )}
            </ul>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="brand"
                onClick={() =>
                  downloadSumoCsv(
                    sumoMinted.batch,
                    sumoMinted.codes.map((code) => ({
                      code,
                      redeemedAt: null,
                      revokedAt: null,
                      businessName: null,
                    })),
                  )
                }
              >
                <Download className="size-4" /> Download AppSumo CSV
              </Button>
            </div>
            <p className="text-[12.5px] text-slate-500">
              You can download this list again any time from AppSumo lifetime codes.
            </p>
          </div>
        )}
      </Modal>
    </>
  );
}

function ModeOption({
  active,
  onClick,
  icon,
  title,
  hint,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        'rounded-xl border p-3 text-left transition-colors',
        active
          ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600'
          : 'border-zinc-200 hover:bg-zinc-50',
      )}
    >
      <span
        className={cn(
          'flex items-center gap-1.5 text-sm font-semibold',
          active ? 'text-brand-700' : 'text-slate-900',
        )}
      >
        {icon}
        {title}
      </span>
      <span className="mt-0.5 block text-[12px] text-slate-500">{hint}</span>
    </button>
  );
}

function freeLabel(months: number | null): string {
  return months === null ? 'Lifetime' : `${months} mo free`;
}

function isExpired(iso: string | null): boolean {
  return iso ? new Date(iso).getTime() <= Date.now() : false;
}

/** Mirrors the API's prefix rule so the preview matches the real codes. */
function previewPrefix(form: FormState): string {
  if (form.prefix) return form.prefix;
  const derived = form.label
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);
  return derived.length >= 2 ? derived : 'PROMO';
}

function downloadCsv(batch: PromoBatch, rows: PromoBatchCode[]) {
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [
    ['code', 'plan', 'free_months', 'expires', 'status', 'redeemed_by', 'redeemed_at'].join(','),
    ...rows.map((r) =>
      [
        r.code,
        batch.tier,
        batch.freeMonths === null ? 'lifetime' : String(batch.freeMonths),
        batch.expiresAt ? batch.expiresAt.slice(0, 10) : '',
        r.redeemedAt ? 'redeemed' : r.active ? 'unused' : 'disabled',
        r.businessName ?? '',
        r.redeemedAt ?? '',
      ]
        .map(cell)
        .join(','),
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `promo-codes-${batch.prefix.toLowerCase()}-${batch.createdAt.slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** AppSumo's upload format: a header row, then one code per line. */
function downloadSumoCsv(batch: string, rows: LifetimeBatchCode[]) {
  const lines = ['code', ...rows.map((r) => r.code)];
  const blob = new Blob([lines.join('\n') + '\n'], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${batch.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}-codes.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
