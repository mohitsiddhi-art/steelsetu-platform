'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck, Info, MessageCircle, Award, Loader2, MapPin } from 'lucide-react';
import { getTrustScoreboard, type TrustScoreboardRow } from '@/services/trustService';

const TIER_STYLES: Record<string, string> = {
  platinum: 'bg-violet-950/60 text-violet-300 border-violet-800/60',
  gold: 'bg-amber-950/60 text-amber-300 border-amber-800/60',
  silver: 'bg-slate-800/60 text-slate-200 border-slate-500/60',
  bronze: 'bg-orange-950/50 text-orange-300 border-orange-900/60',
};

const ROLE_LABELS: Record<string, string> = {
  mill: 'Mill',
  stockist: 'Stockist',
  distributor: 'Distributor',
  trader: 'Trader',
};

const STATUS_STYLES: Record<string, string> = {
  verified: 'text-emerald-300 border-emerald-800/60 bg-emerald-950/40',
  pending: 'text-amber-300 border-amber-800/60 bg-amber-950/30',
  unverified: 'text-slate-300 border-slate-600/60 bg-slate-800/40',
  suspended: 'text-rose-300 border-rose-800/60 bg-rose-950/40',
};

/**
 * Supplier Trust Scoreboard — reads the live `supplier_trust_scores` +
 * `supplier_badges` data and renders it with full context.
 *
 * Deliberately shows only what the database holds. There is no invented
 * metric, no filler row and no placeholder score: if the scoreboard is empty
 * the component says so.
 */
export default function TrustScoreboard() {
  const [rows, setRows] = useState<TrustScoreboardRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getTrustScoreboard(12)
      .then((data) => {
        if (active) {
          setRows(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const lastComputed = rows
    .map((row) => row.lastComputedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .pop();

  return (
    <section className="mt-12">
      <div className="flex items-center gap-2">
        <span className="p-2 rounded-xl bg-amber-950/60 border border-amber-800/60 text-amber-300">
          <Award className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-xl font-bold text-white">Supplier Trust Scoreboard</h2>
          <p className="text-xs text-slate-400">
            Platform-computed trust signals for verified suppliers in the Steelsetu network.
          </p>
        </div>
      </div>

      {/* Verification-scope disclaimer — what the score is, and is not. */}
      <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-slate-700/60 bg-slate-900/70 p-4">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-ss-blue" aria-hidden="true" />
        <p className="text-[0.82rem] leading-relaxed text-slate-300">
          <span className="font-semibold text-white">Verification scope:</span> scores are computed
          from catalogue signals — buyer ratings, review volume, and GST/mill verification status —
          as of the time shown below. They are{' '}
          <span className="font-semibold text-slate-100">indicative signals to aid discovery</span>,
          not an audit, a credit rating, or a guarantee of product quality or performance. Always
          verify MTC, GSTIN and weighbridge documents before dispatch.
        </p>
      </div>

      {loading ? (
        <div className="mt-6 flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading scores…
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
          No supplier trust scores are published yet.
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {rows.map((row) => (
              <div
                key={row.supplierId}
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-white">{row.name}</h3>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                      <MapPin size={11} className="shrink-0" /> {row.city}
                      <span className="text-slate-600">·</span>
                      <span className="font-mono">
                        {ROLE_LABELS[row.supplierType] ?? row.supplierType}
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-extrabold text-white font-mono leading-none">
                      {Math.round(row.trustScore)}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">/ 100</div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      TIER_STYLES[row.tier] ?? TIER_STYLES.bronze
                    }`}
                  >
                    {row.tier}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      STATUS_STYLES[row.verificationStatus] ?? STATUS_STYLES.unverified
                    }`}
                  >
                    <ShieldCheck size={10} /> {row.verificationStatus}
                  </span>
                </div>

                {row.badges.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/5 pt-3">
                    {row.badges.map((badge) => (
                      <span
                        key={badge.code}
                        title={badge.description ?? badge.label}
                        className="rounded-md border px-2 py-0.5 text-[10px] font-medium"
                        style={{
                          borderColor: `${badge.accentColor}66`,
                          color: badge.accentColor,
                          backgroundColor: `${badge.accentColor}1a`,
                        }}
                      >
                        {badge.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {lastComputed && (
            <p className="mt-3 text-[11px] font-mono text-slate-500">
              Scores last computed:{' '}
              {new Date(lastComputed).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </p>
          )}
        </>
      )}

      {/* Right-of-Reply context — no supplier is scored without a way to respond. */}
      <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-blue-900/60 bg-blue-950/30 p-4">
        <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-ss-blue" aria-hidden="true" />
        <p className="text-[0.82rem] leading-relaxed text-slate-300">
          <span className="font-semibold text-white">Right of reply:</span> every listed supplier may
          respond to its score, badges, or any published complaint. Suppliers can submit evidence and
          responses through the Trust Desk; verified responses and settlement outcomes are recorded in
          the quality-claim ledger. If you are a supplier and believe a score is inaccurate, use the
          complaint &amp; redressal desk below to raise it.
        </p>
      </div>
    </section>
  );
}
