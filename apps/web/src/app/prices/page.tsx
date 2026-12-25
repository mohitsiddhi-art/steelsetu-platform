import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import MarketingHeader from '@/components/layout/MarketingHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import Reveal from '@/components/marketing/Reveal';
import { getMarketRates } from '@/services/platformService';
import { formatInr } from '@/lib/format';
import { Activity, AlertTriangle } from 'lucide-react';
import Link from 'next/link';

/**
 * The stored rate rows carry a `change_pct`, but nothing in the schema derives
 * it — there is no price-history table, so no real period-on-period move can be
 * computed, and the stored figure is only as fresh as its `updated_at`. The
 * cards therefore show a neutral "Benchmark" label instead of a percentage with
 * an up/down arrow, which used to read as a live movement. The heading, the
 * indicative-reference copy and the Trade Desk / WhatsApp rate-lock paths are
 * unchanged.
 */
/** The staleness banner reads the clock, so the render must be request-time. */
export const instant = false;

export const metadata: Metadata = {
  title: 'Indicative Steel Market Rates & Burrabazar Benchmarks',
  description:
    'Indicative ex-mill and Burrabazar stockist benchmark rates for TMT rebars, coils and structural sections. Benchmarks only — confirm a live quote via the Trade Desk.',
  alternates: { canonical: '/prices' },
};

async function RatesMonitor() {
  const rates = await getMarketRates();

  // Derived from the rows themselves, so the sentence can never drift from the
  // table again — it previously advertised "structural channels, beams" that no
  // row carries. The date is the newest `updated_at`, formatted deterministically
  // (fixed timezone) so it is stable across renders.
  const commodities = Array.from(new Set(rates.map((r) => r.commodity)));
  const latest = rates.reduce<string | undefined>(
    (newest, r) => (r.updatedAt && (!newest || r.updatedAt > newest) ? r.updatedAt : newest),
    undefined
  );
  const updatedLabel = latest
    ? new Date(latest).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      })
    : undefined;
  // How stale the newest stored rate is. Shown only past a week — inside a week
  // the "Benchmark" disclaimer already covers it, and a banner on every visit
  // would just be noise.
  const staleDays =
    latest === undefined
      ? null
      : Math.floor((Date.now() - new Date(latest).getTime()) / 86_400_000);

  return (
    <div className="space-y-6">
      {commodities.length > 0 && (
        <p className="text-[11px] leading-relaxed text-slate-500">
          {rates.length} benchmark {rates.length === 1 ? 'rate' : 'rates'} covering{' '}
          {commodities.join(' · ')}
          {updatedLabel && (
            <>
              {' · '}
              <span className="text-slate-400">Last updated {updatedLabel}</span>
            </>
          )}
        </p>
      )}
      {staleDays !== null && staleDays > 7 && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-800/60 bg-amber-950/40 p-3 text-[11px] leading-relaxed text-amber-200 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
            <span>
              These benchmarks were last updated{' '}
              <span className="font-semibold text-amber-100">{updatedLabel}</span> — {staleDays} days ago.
              Steel rates move, so treat them as a starting point and confirm the current rate before you
              quote.
            </span>
          </span>
          <a
            href="https://wa.me/919883051500?text=Hello%20Singhi%20Trade%20Desk,%20please%20confirm%20today's%20rate%20from%20the%20prices%20page."
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-600/90 px-3 py-1.5 font-semibold text-white transition-colors hover:bg-amber-500"
          >
            Confirm today&apos;s rate
          </a>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {rates.map((rate, idx) => {
          return (
            <Reveal key={rate.id} delay={idx * 50}>
              <div className="rounded-2xl border border-slate-800 bg-gradient-to-b from-slate-900/90 to-slate-950/90 p-6 shadow-xl relative overflow-hidden group hover:border-blue-500/50 transition-all">
                <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/5 rounded-full blur-2xl group-hover:bg-orange-500/10 transition-colors" />

                <div className="flex items-start justify-between">
                  <div>
                    <span className="inline-block rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider text-slate-300">
                      {rate.spec || 'Standard Grade'}
                    </span>
                    <h3 className="mt-2 text-lg font-bold text-white group-hover:text-blue-400 transition-colors">
                      {rate.commodity}
                    </h3>
                  </div>
                  <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-wide text-slate-300">
                    Benchmark
                  </span>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-800/80 flex items-baseline justify-between">
                  <div>
                    <span className="text-2xl sm:text-3xl font-extrabold font-mono text-white">
                      {formatInr(rate.price)}
                    </span>
                    <span className="text-xs text-slate-400 font-mono ml-1">/ {rate.unit}</span>
                  </div>
                </div>

                {/* No price history is stored, so no trend can be computed — the
                    card shows a neutral benchmark label rather than a fabricated
                    "7-day trend". */}
                <div className="mt-4 pt-3 border-t border-slate-800/40 flex items-center justify-between text-xs text-slate-400 font-mono">
                  <span>Benchmark rate · confirm live quote</span>
                  <Link
                    href="/user-login?intent=post"
                    className="inline-flex items-center gap-1 rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 font-semibold transition-colors shadow-md"
                  >
                    Lock Rate
                  </Link>
                </div>
              </div>
            </Reveal>
          );
        })}
      </div>
    </div>
  );
}

export default async function PricesPage() {
  return (
    <div data-layer="marketing" className="relative min-h-screen bg-ss-ink text-slate-100">
      <MarketingHeader />

      <main className="ss-aurora pt-32 pb-24">
        <div className="ss-container max-w-7xl">
          <Reveal className="max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-950/80 border border-blue-800/85 text-blue-300 text-xs font-mono mb-4">
              <Activity className="w-3.5 h-3.5 text-blue-400" /> Burrabazar Mandi Institutional Monitor
            </div>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white font-display">
              Steel Market Rates Monitor
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-300">
              Institutional ex-mill and Burrabazar stockist benchmarks. Rates are indicative market references — each card below names the commodity and specification it belongs to.
            </p>
            <p className="mt-2 text-xs text-ss-orange font-medium italic">
              *Prices shown are market benchmarks excluding GST & freight. Verified live quotes available via Trade Desk.
            </p>
          </Reveal>

          <div className="mt-12">
            <Suspense fallback={<div className="p-8 text-center text-slate-400 font-mono">Loading Burrabazar rate monitor...</div>}>
              <RatesMonitor />
            </Suspense>
          </div>
        </div>
      </main>

      <SiteFooter tone="dark" />
    </div>
  );
}
