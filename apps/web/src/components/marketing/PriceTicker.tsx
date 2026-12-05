'use client';

import { useState } from 'react';
import { Activity, Send } from 'lucide-react';
import { MarketRate } from '@/types/platform';
import { formatInr } from '@/lib/format';

/**
 * Steel benchmark-rate ticker with mandi tabs and a WhatsApp rate-lock button.
 *
 * The figures are indicative benchmarks, not a live feed. Each card previously
 * printed a false delta ("+₹250 today", "Stable") over a hard-coded array, which
 * told the reader the market had moved today when nothing had. The per-card
 * indicator is now a plain "Benchmark" label; the "Indicative Mandi Rates"
 * header and the "*Benchmark rates only. Confirm live quote via Trade Desk."
 * disclaimer are unchanged, and both rate-lock CTAs still carry the number.
 */
export default function PriceTicker({ rates }: { rates: MarketRate[] }) {
  const [activeMandi, setActiveMandi] = useState<'BURRABAZAR' | 'DURGAPUR' | 'RAIPUR'>('BURRABAZAR');

  const mandiRates: Record<string, Array<{ name: string; spec: string; price: number }>> = {
    BURRABAZAR: [
      { name: 'TMT Rebar 12mm (Fe 500D)', spec: 'IS 1786', price: 54200 },
      { name: 'PPGL Roofing Sheet 0.50mm', spec: 'AZ150', price: 78500 },
      { name: 'MS Angle 50x50x6mm', spec: 'IS 2062', price: 54800 },
      { name: 'Mount SDS Screws 12x55', spec: 'EPDM Washer', price: 1420 },
      { name: 'GI Plain Sheet 0.45mm', spec: '120GSM', price: 68200 },
    ],
    DURGAPUR: [
      { name: 'TMT Rebar 12mm (Secondary)', spec: 'IS 1786', price: 51800 },
      { name: 'MS Billets (100x100mm)', spec: 'IS 2830', price: 44500 },
      { name: 'Structural Channel 100x50', spec: 'IS 2062', price: 53200 },
    ],
    RAIPUR: [
      { name: 'TMT Rebar 12mm (Primary)', spec: 'IS 1786', price: 52500 },
      { name: 'MS Wire Rod 5.5mm', spec: 'HC Grade', price: 50900 },
      { name: 'GI Wire 8G', spec: 'Galvanized', price: 56400 },
    ],
  };

  const currentRates = mandiRates[activeMandi];

  return (
    <section
      data-layer="marketing"
      className="relative z-10 border-y border-white/10 bg-ss-graphite/80 backdrop-blur-xl"
      aria-label="Indicative steel benchmark rates"
    >
      <div className="ss-container py-4 space-y-3">
        {/* Mandi Selector Tabs & Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[0.7rem] font-bold uppercase tracking-wider text-emerald-300">
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              Indicative Mandi Rates
            </span>

            <div className="inline-flex rounded-xl border border-white/10 bg-black/40 p-1 text-xs">
              {(['BURRABAZAR', 'DURGAPUR', 'RAIPUR'] as const).map((mandi) => (
                <button
                  key={mandi}
                  onClick={() => setActiveMandi(mandi)}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-all ${
                    activeMandi === mandi
                      ? 'bg-blue-600 text-white shadow-lg'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {mandi.charAt(0) + mandi.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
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

        {/* Ticker Cards / Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {currentRates.map((item, idx) => {
            return (
              <div
                key={idx}
                className="rounded-xl border border-white/10 bg-white/5 p-3 flex flex-col justify-between hover:border-blue-500/50 transition-all"
              >
                <div>
                  <div className="flex justify-between items-start">
                    <span className="text-[11px] font-bold text-white line-clamp-1">{item.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono">{item.spec}</span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="text-sm font-bold font-mono text-emerald-400">
                      {formatInr(item.price)}
                    </span>
                    <span className="inline-flex shrink-0 items-center rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                      Benchmark
                    </span>
                  </div>
                </div>

                <div className="mt-3 pt-2 border-t border-white/5 flex justify-between items-center text-[10px]">
                  <span className="text-slate-400 font-mono">Spot Despatch</span>
                  <a
                    href={`https://wa.me/919883051500?text=${encodeURIComponent(`Hello Singhi Trade Desk, I want to lock rate for ${item.name} at ₹${item.price}.`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-ss-orange font-bold hover:underline inline-flex items-center gap-1"
                  >
                    Lock Rate &rarr;
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
