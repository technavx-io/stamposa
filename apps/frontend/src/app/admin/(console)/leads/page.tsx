'use client';

import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Download, Search, Send, TestTube2 } from 'lucide-react';
import { adminApi } from '@/lib/api/admin-client';
import { ApiError } from '@/lib/api/client';
import { useDebounced } from '@/lib/use-debounced';
import { formatDateTime, cn } from '@stamposa/ui/lib/utils';
import { Card, EmptyRow, Pill } from '@/components/admin/admin-ui';
import { Button } from '@stamposa/ui/components/button';
import { Spinner } from '@/components/ui/surface';
import { LoadError } from '@/components/ui/load-error';

type SubscribedFilter = 'all' | 'active' | 'unsubscribed';

const SUBSCRIBED_TABS: { key: SubscribedFilter; label: string }[] = [
  { key: 'active', label: 'Subscribed' },
  { key: 'unsubscribed', label: 'Unsubscribed' },
  { key: 'all', label: 'All' },
];

function subscribedToBool(f: SubscribedFilter): boolean | undefined {
  return f === 'active' ? true : f === 'unsubscribed' ? false : undefined;
}

function last90Delta(points: { date: string; count: number }[]): number {
  return points.reduce((acc, p) => acc + p.count, 0);
}

export default function AdminLeadsPage() {
  const queryClient = useQueryClient();

  // ── list state ────────────────────────────────────────────────────────
  const [subscribed, setSubscribed] = useState<SubscribedFilter>('active');
  const [tag, setTag] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(q);
  const debouncedTag = useDebounced(tag);

  const list = useQuery({
    queryKey: ['admin', 'leads', subscribed, debouncedTag, debounced, page],
    queryFn: () =>
      adminApi.leads.list({
        subscribed: subscribedToBool(subscribed),
        tag: debouncedTag || undefined,
        q: debounced || undefined,
        page,
        limit: 25,
      }),
    placeholderData: keepPreviousData,
  });

  const summary = useQuery({
    queryKey: ['admin', 'leads', 'summary'],
    queryFn: adminApi.leads.summary,
  });

  const unsubscribe = useMutation({
    mutationFn: (id: string) => adminApi.leads.unsubscribe(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'leads'] });
    },
  });

  // ── broadcast composer ────────────────────────────────────────────────
  const [subject, setSubject] = useState('');
  const [textBody, setTextBody] = useState('');
  const [htmlBody, setHtmlBody] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [broadcastNotice, setBroadcastNotice] = useState<string | null>(null);
  const [broadcastError, setBroadcastError] = useState<string | null>(null);

  const testBroadcast = useMutation({
    mutationFn: () =>
      adminApi.leads.broadcastTest({ subject, textBody, htmlBody: htmlBody || undefined }),
    onMutate: () => {
      setBroadcastError(null);
      setBroadcastNotice(null);
    },
    onSuccess: (data) => setBroadcastNotice(`Test sent to ${data.sentTo}.`),
    onError: (err) => setBroadcastError(errText(err)),
  });

  const send = useMutation({
    mutationFn: () =>
      adminApi.leads.broadcast({
        subject,
        textBody,
        htmlBody: htmlBody || undefined,
        tagFilter: tagFilter || undefined,
      }),
    onMutate: () => {
      setBroadcastError(null);
      setBroadcastNotice(null);
    },
    onSuccess: (r) =>
      setBroadcastNotice(
        `Broadcast queued: ${r.sent}/${r.total} delivered${r.failed ? ` (${r.failed} failed)` : ''}.`,
      ),
    onError: (err) => setBroadcastError(errText(err)),
  });

  const [downloading, setDownloading] = useState(false);
  const download = async () => {
    setDownloading(true);
    try {
      await adminApi.leads.downloadCsv({
        subscribed: subscribedToBool(subscribed),
        tag: debouncedTag || undefined,
        q: debounced || undefined,
      });
    } finally {
      setDownloading(false);
    }
  };

  const composerReady = subject.trim().length > 0 && textBody.trim().length > 0;
  const canSubmitBroadcast = composerReady && !send.isPending;

  const confirmBroadcast = () => {
    if (!composerReady) return;
    const count = summary.data?.subscribers ?? 0;
    const msg = tagFilter
      ? `Send this broadcast to every subscriber tagged "${tagFilter}"?`
      : `Send this broadcast to ${count.toLocaleString('en-IN')} subscribers?`;
    if (window.confirm(msg)) send.mutate();
  };

  const data = list.data;
  const last90Total = summary.data ? last90Delta(summary.data.last90) : 0;

  return (
    <>
      {/* ── Header ────────────────────────────────────────────────────── */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Marketing list
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Subscribers to Stamposa product updates. Broadcasts go out from{' '}
            <span className="font-mono text-[12px]">no-reply@stamposa.com</span>.
          </p>
        </div>
        {summary.data && (
          <div className="flex items-center gap-4 rounded-lg border border-slate-200 bg-white px-4 py-2.5">
            <div>
              <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
                Subscribers
              </p>
              <p className="text-lg font-semibold tabular-nums text-slate-900">
                {summary.data.subscribers.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="h-8 w-px bg-slate-200" />
            <div>
              <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
                Last 90 days
              </p>
              <p className="text-lg font-semibold tabular-nums text-slate-900">
                +{last90Total.toLocaleString('en-IN')}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ── Toolbar ───────────────────────────────────────────────────── */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
          {SUBSCRIBED_TABS.map((t) => {
            const active = subscribed === t.key;
            return (
              <button
                key={t.key}
                onClick={() => {
                  setSubscribed(t.key);
                  setPage(1);
                }}
                className={cn(
                  'rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors',
                  active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <input
          className="h-9 w-40 rounded-lg border border-slate-200 bg-white px-3 text-sm placeholder:text-slate-400 focus:border-indigo-400 focus:outline-2 focus:outline-indigo-500/20"
          placeholder="Filter by tag…"
          value={tag}
          onChange={(e) => {
            setTag(e.target.value);
            setPage(1);
          }}
        />

        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" />
          <input
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm placeholder:text-slate-500 focus:border-indigo-400 focus:outline-2 focus:outline-indigo-500/20"
            placeholder="Search email or name…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => void download()}
          disabled={downloading}
        >
          <Download className="size-4" />
          {downloading ? 'Preparing…' : 'Export CSV'}
        </Button>

        {data && (
          <span className="font-mono text-[12px] text-slate-500 tabular-nums">
            {data.total.toLocaleString('en-IN')} total
          </span>
        )}
      </div>

      {/* ── Table ─────────────────────────────────────────────────────── */}
      <Card>
        {list.isPending ? (
          <div className="flex h-48 items-center justify-center">
            <Spinner className="size-6" />
          </div>
        ) : list.isError ? (
          <LoadError
            className="border-0"
            error={list.error}
            onRetry={() => void list.refetch()}
          />
        ) : !data || data.items.length === 0 ? (
          <EmptyRow>No leads yet. Share stamposa.com and watch the list fill up.</EmptyRow>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/50 text-left text-[11px] font-medium tracking-wide text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-2.5">Email</th>
                    <th className="px-5 py-2.5">Name</th>
                    <th className="px-5 py-2.5">Source</th>
                    <th className="px-5 py-2.5">Tags</th>
                    <th className="px-5 py-2.5">Subscribed</th>
                    <th className="px-5 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {data.items.map((l) => (
                    <tr key={l.id} className="text-slate-700">
                      <td className="px-5 py-3 font-medium text-slate-900">{l.email}</td>
                      <td className="px-5 py-3">{l.name ?? '—'}</td>
                      <td className="px-5 py-3">
                        <Pill tone="slate">{l.source}</Pill>
                      </td>
                      <td className="px-5 py-3">
                        {l.tags.length === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span className="flex flex-wrap gap-1">
                            {l.tags.map((t) => (
                              <Pill key={t} tone="indigo">
                                {t}
                              </Pill>
                            ))}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-[12.5px] text-slate-500">
                        {l.unsubscribedAt ? (
                          <span className="text-slate-400">
                            unsub&apos;d {formatDateTime(l.unsubscribedAt)}
                          </span>
                        ) : (
                          formatDateTime(l.subscribedAt)
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {!l.unsubscribedAt && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={unsubscribe.isPending}
                            onClick={() => {
                              if (window.confirm(`Unsubscribe ${l.email}?`)) {
                                unsubscribe.mutate(l.id);
                              }
                            }}
                          >
                            Unsubscribe
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {data.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-[13px] text-slate-500">
                <span>
                  Page {data.page} of {data.totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    <ChevronLeft className="size-4" /> Prev
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page >= data.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next <ChevronRight className="size-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      {/* ── Broadcast composer ───────────────────────────────────────── */}
      <div className="mt-8">
        <div className="mb-3">
          <h2 className="text-base font-semibold tracking-tight text-slate-900">
            New broadcast
          </h2>
          <p className="mt-0.5 text-[13px] text-slate-500">
            One email per recipient. Each carries a unique unsubscribe link.
          </p>
        </div>
        <Card>
          <div className="space-y-3 p-5">
            <label className="block">
              <span className="text-[12px] font-medium text-slate-600">Subject</span>
              <input
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-indigo-400 focus:outline-2 focus:outline-indigo-500/20"
                placeholder="What we shipped this week"
                maxLength={200}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </label>

            <label className="block">
              <span className="text-[12px] font-medium text-slate-600">
                Plain text (required)
              </span>
              <textarea
                className="mt-1 min-h-40 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-indigo-400 focus:outline-2 focus:outline-indigo-500/20"
                placeholder={`Hi,\n\nWe shipped …`}
                value={textBody}
                onChange={(e) => setTextBody(e.target.value)}
                maxLength={20_000}
              />
              <span className="mt-1 block text-right font-mono text-[11px] text-slate-400">
                {textBody.length.toLocaleString('en-IN')} / 20,000
              </span>
            </label>

            <label className="block">
              <span className="text-[12px] font-medium text-slate-600">
                HTML (optional — auto-generated if blank)
              </span>
              <textarea
                className="mt-1 min-h-32 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-[12px] focus:border-indigo-400 focus:outline-2 focus:outline-indigo-500/20"
                placeholder="<p>Custom HTML — leave blank to auto-convert from plain text.</p>"
                value={htmlBody}
                onChange={(e) => setHtmlBody(e.target.value)}
                maxLength={100_000}
              />
            </label>

            <label className="block max-w-xs">
              <span className="text-[12px] font-medium text-slate-600">
                Send only to leads with tag (optional)
              </span>
              <input
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-indigo-400 focus:outline-2 focus:outline-indigo-500/20"
                placeholder="ref:dubai-oct-2026"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
              />
            </label>

            {broadcastError && (
              <p
                aria-live="polite"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700"
              >
                {broadcastError}
              </p>
            )}
            {broadcastNotice && (
              <p
                aria-live="polite"
                className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800"
              >
                {broadcastNotice}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                disabled={!composerReady || testBroadcast.isPending}
                onClick={() => testBroadcast.mutate()}
              >
                <TestTube2 className="size-4" />
                {testBroadcast.isPending ? 'Sending…' : 'Send test to me'}
              </Button>
              <Button
                variant="brand"
                size="sm"
                disabled={!canSubmitBroadcast}
                onClick={confirmBroadcast}
              >
                <Send className="size-4" />
                {send.isPending ? 'Sending…' : 'Send broadcast'}
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}

function errText(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return err instanceof Error ? err.message : 'Something went wrong.';
}
