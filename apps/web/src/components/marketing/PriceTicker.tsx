'use client';

import { Activity, Send } from 'lucide-react';
import { MarketRate } from '@/types/platform';
import { formatInr } from '@/lib/format';

/**
 * Steel benchmark-rate ticker with a WhatsApp rate-lock button.
 *
 * The figures are read straight from the `rates` prop, which the home page loads
 * from `market_rates` — the same table the `/prices` page reads — so the home
 * ticker and the rates page can never print different numbers for the same
 * commodity.
 *
 * There is deliberately **no per-mandi split**: `market_rates` carries a single
 * `city` per row (every seeded row is Kolkata), so the previous Burrabazar /
 * Durgapur / Raipur tabs were backed by a hard-coded array that printed figures
 * the desk does not publish (₹54,200 for TMT Fe 500D where the stored rate is
 * ₹58,500) and never read the prop at all. The tabs and that array are gone.
 *
 * The "Indicative Mandi Rates" header, the per-card "Benchmark" label, the
 * per-card WhatsApp rate-lock CTA and the "*Benchmark rates only. Confirm live
 * quote via Trade Desk." disclaimer are unchanged — the figures are indicative
 * benchmarks, not a live feed.
 */
export default function PriceTicker({ rates }: { rates: MarketRate[] }) {
  // Never print a zero or a blank where no rate is published.
  const priced = rates.filter((r) => Number.isFinite(r.price) && r.price > 0);

  if (priced.length === 0) {
    return null;
  }

  return (
    <section
      data-layer="marketing"
      className="relative z-10 border-y border-white/10 bg-ss-graphite/80 backdrop-blur-xl"
      aria-label="Indicative steel benchmark rates"
    >
      <div className="ss-container py-4 space-y-3">
        {/* Header & action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[0.7rem] font-bold uppercase tracking-wider text-emerald-300">
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              Indicative Mandi Rates
            </span>
            <span className="hidden lg:inline-block text-[10px] text-slate-500 italic">
              *Benchmark rates only. Confirm live quote via Trade Desk.
            </span>
          </div>

          <a
            href="https://wa.me/919883051500?text=Hello%20Singhi%20Trade%20Desk,%20I%20would%20like%20to%20lock%20live%20rates%20for%20today."
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-600/20 px-4 py-2 text-xs font-bold text-emerald-300 transition-colors hover:bg-emerald-600/30 shadow-md"
          >
            <Send className="h-3.5 w-3.5" />
            Lock Rate via WhatsApp (+91 98830 51500)
          </a>
        </div>

        {/* Ticker Cards / Strip — one card per stored rate row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {priced.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-white/10 bg-white/5 p-3 flex flex-col justify-between hover:border-blue-500/50 transition-all"
            >
              <div>
                <div className="flex justify-between items-start">
                  <span className="text-[11px] font-bold text-white line-clamp-1">{item.commodity}</span>
                  <span className="text-[10px] text-slate-400 font-mono">{item.spec}</span>
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="text-sm font-bold font-mono text-emerald-400">
                    {formatInr(item.price)}
                    <span className="text-[10px] font-normal text-slate-400"> / {item.unit}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                    Benchmark
                  </span>
                </div>
              </div>

              <div className="mt-3 pt-2 border-t border-white/5 flex justify-between items-center text-[10px]">
                <span className="text-slate-400 font-mono">
                  {item.city ? `${item.city} desk` : 'Trade desk'}
                </span>
                <a
                  href={`https://wa.me/919883051500?text=${encodeURIComponent(
                    `Hello Singhi Trade Desk, I want to lock rate for ${item.commodity}${item.spec ? ` ${item.spec}` : ''} at ₹${item.price}.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-ss-orange font-bold hover:underline inline-flex items-center gap-1"
                >
                  Lock Rate &rarr;
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
