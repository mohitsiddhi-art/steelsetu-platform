'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, ChevronDown, Send } from 'lucide-react';
import { routeRfqAction, setDistributionStatusAction } from '@/app/actions/deskOfferActions';
import { formatDateTime } from '@/lib/format';
import type { DeskRfq } from '@/services/deskSourcingService';

interface PickableSupplier {
  id: string;
  name: string;
  supplierType?: string;
}

/**
 * RFQ → mill routing.
 *
 * The `supplier_id` on a distribution is chosen **here**, by the desk. That is
 * legitimate and specific to this surface: the desk is deciding who to ask. On
 * the mill's side the same column is never accepted from a client — it is
 * derived from membership.
 *
 * Routing is inserted one mill at a time so that a mill already routed to —
 * refused by the `(rfq_id, supplier_id)` unique index — reports against that mill
 * only, inline, instead of failing the batch.
 */
export default function RfqRoutingPanel({
  rfqs,
  suppliers,
}: {
  rfqs: DeskRfq[];
  suppliers: PickableSupplier[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [rfqId, setRfqId] = useState(rfqs[0]?.id ?? '');
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<{ supplierId: string; supplierName: string | null; ok: boolean; reason?: string }[] | null>(null);

  const rfq = rfqs.find((r) => r.id === rfqId) ?? null;

  // Mills are the catalogue's mill references; the rest are trade counterparties.
  // Grouping keeps the two kinds of row from reading as duplicates of each other.
  const { mills, counterparties } = useMemo(() => {
    const m: PickableSupplier[] = [];
    const c: PickableSupplier[] = [];
    for (const s of suppliers) (s.supplierType === 'mill' ? m : c).push(s);
    return { mills: m, counterparties: c };
  }, [suppliers]);

  function toggle(id: string) {
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function route() {
    if (pending || !rfq) return;
    setError(null);
    setResults(null);
    startTransition(async () => {
      const res = await routeRfqAction(rfq.id, picked);
      setResults(res.routed ?? null);
      if (!res.ok && !res.routed?.some((r) => r.ok)) {
        setError(res.error ?? 'Could not route this requirement.');
        return;
      }
      setPicked([]);
      router.refresh();
    });
  }

  if (rfqs.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
        <h2 className="text-sm font-bold text-white">Route a requirement to mills</h2>
        <p className="mt-1 text-xs text-slate-400">
          There are no buyer requirements yet. When one arrives it appears here and can be sent to a
          mill.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-white">Route a requirement to mills</h2>
          <p className="mt-1 text-xs text-slate-400">
            A mill is asked only what it needs to quote: grade, spec, quantity, PIN and delivery
            window — never who is buying.
          </p>
        </div>

        {/* `flex-wrap` + `min-w-0` so the picker yields on a phone: the <option>
            text has a large intrinsic minimum, and without this the whole page
            grew to 463px on a 390px screen. */}
        <label className="flex w-full flex-wrap items-center gap-2 text-xs text-slate-400 sm:w-auto">
          Requirement
          <span className="relative min-w-0 flex-1 sm:flex-none">
            <select
              value={rfqId}
              onChange={(e) => {
                setRfqId(e.target.value);
                setResults(null);
                setError(null);
              }}
              className="w-full appearance-none truncate rounded-lg border border-slate-700 bg-slate-950 py-2 pl-3 pr-8 text-xs font-semibold text-slate-100 focus:border-blue-500 focus:outline-none sm:max-w-[22rem]"
            >
              {rfqs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.referenceId} · {r.productName ?? 'requirement'} · {r.tons ?? '?'} MT ·{' '}
                  {r.distributions.length} routed
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
          </span>
        </label>
      </div>

      {rfq && (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {/* what has already been sent */}
          <div>
            <h3 className="text-[0.68rem] font-bold uppercase tracking-wider text-slate-500">
              Routed so far ({rfq.distributions.length})
            </h3>
            {rfq.distributions.length === 0 ? (
              <p className="mt-2 rounded-lg border border-dashed border-slate-800 px-3 py-3 text-xs text-slate-500">
                Nobody yet. This requirement has not been sent to a mill.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {rfq.distributions.map((d) => (
                  <li
                    key={d.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2"
                  >
                    <span className="text-xs font-semibold text-slate-200">
                      {d.supplierName ?? d.supplierId}
                      <span className="ml-2 rounded-full bg-slate-800 px-2 py-0.5 text-[0.62rem] font-bold uppercase text-slate-300">
                        {d.status}
                      </span>
                    </span>
                    <span className="ss-tabular text-[0.68rem] text-slate-500">
                      {d.sentAt ? formatDateTime(d.sentAt) : ''}
                    </span>
                    <span className="flex gap-1.5">
                      {d.status !== 'no_response' && (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() =>
                            startTransition(async () => {
                              await setDistributionStatusAction(d.id, 'no_response');
                              router.refresh();
                            })
                          }
                          className="rounded-md border border-slate-700 px-2 py-1 text-[0.65rem] font-bold text-slate-400 transition-colors hover:border-slate-500 hover:text-slate-200 disabled:opacity-50"
                        >
                          Mark no response
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* who to ask */}
          <div>
            <h3 className="text-[0.68rem] font-bold uppercase tracking-wider text-slate-500">
              Send to
            </h3>
            {[
              ['Mills', mills],
              ['Trade counterparties', counterparties],
            ].map(([label, list]) =>
              (list as PickableSupplier[]).length === 0 ? null : (
                <div key={label as string} className="mt-2">
                  <p className="text-[0.65rem] font-bold uppercase tracking-wide text-slate-600">
                    {label as string}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {(list as PickableSupplier[]).map((s) => {
                      const on = picked.includes(s.id);
                      const already = rfq.distributions.some((d) => d.supplierId === s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => toggle(s.id)}
                          aria-pressed={on}
                          className={`rounded-full border px-2.5 py-1 text-[0.7rem] font-semibold transition-colors ${
                            on
                              ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                              : already
                                ? 'border-slate-800 text-slate-600'
                                : 'border-slate-700 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          {s.name}
                          {already && <span className="ml-1 text-[0.6rem] uppercase">routed</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )
            )}

            <button
              type="button"
              disabled={pending || picked.length === 0}
              onClick={route}
              className="ss-tap mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {pending ? 'Routing…' : `Route to ${picked.length || 0} mill${picked.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-rose-800 bg-rose-950/50 px-3 py-2.5 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {/* Per-mill outcome: a duplicate is one line, not a failed batch. */}
      {results && results.length > 0 && (
        <ul className="mt-4 space-y-1">
          {results.map((r) => (
            <li
              key={r.supplierId}
              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                r.ok
                  ? 'border-emerald-800 bg-emerald-950/40 text-emerald-200'
                  : 'border-amber-800 bg-amber-950/30 text-amber-200'
              }`}
            >
              {r.ok ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                <strong>{r.supplierName ?? r.supplierId}</strong>
                {r.ok ? ' — routed.' : ` — ${r.reason}.`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
