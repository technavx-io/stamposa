'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Check, Mail, Send } from 'lucide-react';
import { Button } from '@stamposa/ui/components/button';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ?? 'http://localhost:4000';

// Simple RFC-5322-ish check — the server has the authoritative validator.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Form() {
  const params = useSearchParams();
  const ref = params.get('ref')?.trim();

  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = email.trim();
    if (!trimmed) {
      setError('Please enter your email.');
      return;
    }
    if (!EMAIL_RE.test(trimmed)) {
      setError('That doesn’t look like an email address.');
      return;
    }

    setStatus('sending');
    try {
      const res = await fetch(`${API_BASE}/v1/public/leads/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmed,
          source: 'website',
          tags: ref ? [`ref:${ref}`] : [],
        }),
      });
      if (!res.ok) {
        // Prefer the server-provided message when there is one; fall back to
        // a generic line so we never falsely say success.
        let msg = "Couldn't add you to the list. Try again in a minute.";
        try {
          const body = (await res.json()) as { message?: string };
          if (body?.message) msg = body.message;
        } catch {
          /* fall through with default message */
        }
        setError(msg);
        setStatus('error');
        return;
      }
      setStatus('done');
    } catch {
      setError('Network hiccup. Please try again.');
      setStatus('error');
    }
  };

  if (status === 'done') {
    return (
      <div
        aria-live="polite"
        className="flex items-center gap-3 rounded-xl bg-brand-50 px-5 py-4 text-[15px] text-brand-700 ring-1 ring-brand-200"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
          <Check className="size-4" />
        </span>
        <span>
          <span className="font-medium">You&rsquo;re in.</span> We&rsquo;ll email you when we
          ship.
        </span>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="stay-loop-email">
          Email
        </label>
        <div className="relative flex-1">
          <Mail
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            id="stay-loop-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@shop.com"
            className="h-11 w-full rounded-xl border border-line bg-surface pr-4 pl-10 text-[15px] text-strong placeholder:text-muted focus:border-brand-500 focus:outline-2 focus:outline-brand-500/25"
            aria-describedby={error ? 'stay-loop-error' : undefined}
            disabled={status === 'sending'}
          />
        </div>
        <Button
          type="submit"
          variant="brand"
          size="md"
          className="h-11 rounded-xl whitespace-nowrap"
          disabled={status === 'sending'}
        >
          <Send className="size-4" aria-hidden />
          {status === 'sending' ? 'Subscribing…' : 'Subscribe'}
        </Button>
      </div>
      {error && (
        <p
          id="stay-loop-error"
          role="alert"
          aria-live="polite"
          className="text-[13px] text-red-600"
        >
          {error}
        </p>
      )}
      <p className="text-[12.5px] text-muted">
        We&rsquo;ll only email about new features. Unsubscribe any time.
      </p>
    </form>
  );
}

/**
 * A small "join the newsletter" card above the site footer. Reads
 * `?ref=<tag>` from the URL so a printed QR that points at
 * `stamposa.com/?ref=dubai-oct-2026` tags every lead from that batch
 * automatically.
 */
export function StayInTheLoop() {
  return (
    <section
      aria-labelledby="stay-loop-title"
      className="mx-auto w-full max-w-6xl px-5 pt-10 pb-16 sm:pt-12"
    >
      <div className="relative overflow-hidden rounded-3xl border border-brand-200/70 bg-gradient-to-br from-brand-50 via-amber-50/60 to-brand-50 px-6 py-10 sm:px-10 sm:py-12">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-brand-200/40 blur-3xl"
        />
        <div className="relative grid gap-6 sm:grid-cols-[1fr_minmax(0,26rem)] sm:items-center">
          <div>
            <h2
              id="stay-loop-title"
              className="font-display text-2xl font-semibold tracking-tight text-strong sm:text-[28px]"
            >
              Stay in the loop
            </h2>
            <p className="mt-2 max-w-md text-[15px] leading-relaxed text-body">
              Get notified when we ship new features. No spam, one message every few weeks
              max.
            </p>
          </div>
          <Suspense fallback={<div className="h-11" />}>
            <Form />
          </Suspense>
        </div>
      </div>
    </section>
  );
}
