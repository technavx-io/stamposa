'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Check, Mail, Send } from 'lucide-react';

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
        className="flex items-center gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-5 py-4 text-[15px] text-emerald-100 backdrop-blur-sm"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
          <Check className="size-4" strokeWidth={3} />
        </span>
        <span>
          <span className="font-semibold text-white">You&rsquo;re in.</span>{' '}
          <span className="text-white/75">We&rsquo;ll email you when we ship.</span>
        </span>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-2.5">
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <label className="sr-only" htmlFor="stay-loop-email">
          Email
        </label>
        <div className="relative flex-1">
          <Mail
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-white/45"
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
            className="h-11 w-full rounded-xl border border-white/10 bg-white/[0.06] pr-4 pl-10 text-[15px] text-white placeholder:text-white/40 backdrop-blur-sm transition focus:border-amber-300/60 focus:bg-white/[0.09] focus:outline-2 focus:outline-amber-300/30"
            aria-describedby={error ? 'stay-loop-error' : undefined}
            disabled={status === 'sending'}
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 px-5 text-[15px] font-semibold text-[#3b2607] shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_10px_30px_-10px_rgba(217,119,6,0.55)] transition hover:from-amber-300 hover:to-amber-400 hover:-translate-y-px disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:transform-none"
          disabled={status === 'sending'}
        >
          <Send className="size-4" aria-hidden strokeWidth={2.4} />
          {status === 'sending' ? 'Subscribing…' : 'Subscribe'}
        </button>
      </div>
      {error && (
        <p
          id="stay-loop-error"
          role="alert"
          aria-live="polite"
          className="text-[13px] text-red-300"
        >
          {error}
        </p>
      )}
      <p className="text-[12.5px] text-white/50">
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
 *
 * Marketing site runs on a dark aurora ground (indigo-midnight); this card
 * is a proper dark glass panel with soft brand + amber glow — matching the
 * auth-screen visual language, not the light-mode brand-50 tokens which
 * paint as chrome on the dark canvas.
 */
export function StayInTheLoop() {
  return (
    <section
      aria-labelledby="stay-loop-title"
      className="mx-auto w-full max-w-6xl px-5 pt-10 pb-16 sm:pt-14"
    >
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#1c1c2a] px-6 py-10 shadow-[0_1px_0_rgba(255,255,255,0.05)_inset,0_30px_80px_-30px_rgba(0,0,0,0.6)] sm:px-10 sm:py-12">
        {/* Aurora glows — soft, static, print-safe. */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-32 -right-32 size-96 rounded-full bg-brand-500/25 blur-[120px]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-32 -left-24 size-80 rounded-full bg-amber-500/20 blur-[120px]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.35) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.35) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        <div className="relative grid gap-8 sm:grid-cols-[1fr_minmax(0,28rem)] sm:items-center sm:gap-10">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-amber-300 uppercase">
              Newsletter
            </p>
            <h2
              id="stay-loop-title"
              className="mt-2 font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]"
            >
              Stay in the loop
            </h2>
            <p className="mt-2.5 max-w-md text-[15px] leading-relaxed text-white/70">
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
