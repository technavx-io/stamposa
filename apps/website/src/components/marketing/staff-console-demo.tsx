import { Check, Gift, LogOut, QrCode, Search, Stamp, UserPlus } from 'lucide-react';

/**
 * A static mock of the staff console, standing in for the earlier
 * /screens/staff-console.png that had been screenshotted from a dev DB
 * seeded with region-specific names. Rendered in HTML so the names and
 * numbers are edit-time content, not baked pixels.
 *
 * Sits inside a phone-shaped frame on the marketing "For the counter"
 * feature block. Non-interactive — no state, no motion — so it prints
 * cleanly in previews and won't compete with the copy beside it.
 */
export function StaffConsoleDemo() {
  const recent = [
    {
      name: 'Alex Miller',
      phone: '+971 5 4218 33••',
      code: 'Y9JW-Y463',
      filled: 8,
      total: 10,
      rewards: 1,
      justNow: true,
    },
    {
      name: 'Casey Wong',
      phone: '+971 5 5107 92••',
      code: 'Q5K3-VB55',
      filled: 1,
      total: 10,
      rewards: 0,
      justNow: false,
    },
    {
      name: 'Sam Torres',
      phone: '+971 5 8462 04••',
      code: 'ABZ9-P2W7',
      filled: 4,
      total: 10,
      rewards: 0,
      justNow: false,
    },
  ] as const;

  return (
    <div className="mx-auto w-[248px] max-w-full overflow-hidden rounded-[2rem] border-[7px] border-ink bg-ink shadow-2xl shadow-ink/25">
      <div className="flex h-full flex-col rounded-[1.5rem] bg-[#0f0f1a] text-white">
        {/* Header — business row + exit */}
        <div className="flex items-center gap-2 border-b border-white/10 px-3 pt-4 pb-2.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand-500 font-display text-[11px] font-semibold text-white">
            BB
          </div>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[11px] font-semibold text-white">Brew &amp; Bean Coffee</p>
            <p className="truncate text-[8.5px] text-white/55">
              Staff console · Mia Torres
              <span className="ml-1 rounded bg-brand-500/25 px-1 py-px text-[7.5px] font-semibold text-brand-200">
                Manager
              </span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-0.5 text-[8.5px] text-white/60">
            <LogOut className="size-2.5" strokeWidth={2.2} />
            Exit
          </div>
        </div>

        {/* Metrics strip */}
        <div className="border-b border-white/10 px-3 py-2">
          <p className="text-[9px] text-white/85">
            <span className="font-semibold text-white">You today: 5 stamps</span>
            <span className="ml-1 text-white/50">0 rewards handed over</span>
          </p>
          <p className="mt-0.5 text-center text-[8px] text-white/40">
            Counter: 7 stamps · 0 new · 0 redeemed
          </p>
          <div className="mt-1 flex justify-center gap-1">
            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[7.5px] text-white/70">
              Ryan · 2
            </span>
            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[7.5px] text-white/70">
              Mia · 5
            </span>
          </div>
        </div>

        {/* Search bar */}
        <div className="px-3 pt-2.5 pb-1.5">
          <div className="flex h-7 items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2 text-[9.5px] text-white/45">
            <Search className="size-3" aria-hidden strokeWidth={2.2} />
            <span>Phone, code or name…</span>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <div className="flex items-center justify-center gap-1 rounded-md border border-white/10 bg-white/[0.04] py-1 text-[8.5px] text-white/85">
              <QrCode className="size-2.5" aria-hidden strokeWidth={2.2} /> Scan card QR
            </div>
            <div className="flex items-center justify-center gap-1 rounded-md border border-white/10 bg-white/[0.04] py-1 text-[8.5px] text-white/85">
              <UserPlus className="size-2.5" aria-hidden strokeWidth={2.2} /> New customer
            </div>
          </div>
        </div>

        {/* Recently stamped */}
        <div className="px-3 pt-1 pb-3">
          <p className="mb-1 text-[7.5px] font-semibold tracking-[0.14em] text-white/40 uppercase">
            Recently stamped
          </p>
          <div className="flex flex-col gap-1.5">
            {recent.map((r) => (
              <div
                key={r.code}
                className="rounded-lg border border-white/10 bg-white/[0.03] p-2"
              >
                {/* Row 1 */}
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-[9.5px] font-semibold text-white">
                      <span className="truncate">{r.name}</span>
                      {r.rewards > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1 py-px text-[7.5px] font-semibold text-amber-200">
                          <Gift className="size-2" strokeWidth={2.5} /> {r.rewards}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 truncate text-[8px] text-white/50">
                      {r.phone} · {r.code} · last…
                    </p>
                  </div>
                  <button
                    type="button"
                    className="inline-flex shrink-0 items-center gap-0.5 rounded bg-brand-500 px-1.5 py-0.5 text-[8.5px] font-semibold text-white shadow-sm shadow-brand-500/30"
                  >
                    <Stamp className="size-2" strokeWidth={2.5} /> Add stamp
                  </button>
                </div>

                {/* Row 2: stamps + undo */}
                <div className="mt-1.5 flex items-center justify-between gap-1.5">
                  <div className="flex gap-0.5">
                    {Array.from({ length: r.total }).map((_, i) => {
                      const on = i < r.filled;
                      const isReward = i === r.total - 1;
                      if (isReward) {
                        return (
                          <span
                            key={i}
                            className={`flex size-3 items-center justify-center rounded-full border ${
                              on
                                ? 'border-amber-300 bg-amber-400 text-[#3b2607]'
                                : 'border-dashed border-amber-300/60 text-amber-300/70'
                            }`}
                          >
                            <Gift className="size-1.5" strokeWidth={2.5} />
                          </span>
                        );
                      }
                      return (
                        <span
                          key={i}
                          className={`flex size-3 items-center justify-center rounded-full text-[6.5px] font-semibold ${
                            on
                              ? 'bg-brand-500 text-white'
                              : 'border border-dashed border-white/15 text-white/25'
                          }`}
                        >
                          {on ? <Check className="size-1.5" strokeWidth={3} /> : i + 1}
                        </span>
                      );
                    })}
                  </div>
                  <span className="text-[7.5px] whitespace-nowrap text-white/40">
                    Undo · 15:00
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
