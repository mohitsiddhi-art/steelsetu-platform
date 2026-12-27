'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronDown, Trophy, XCircle } from 'lucide-react';
import { rejectOfferAction, selectOfferAction } from '@/app/actions/deskOfferActions';
import { formatInr, formatDateTime, ABSENT } from '@/lib/format';
import type { DeskOffer, DeskRfq } from '@/services/deskSourcingService';

/**
 * The desk's money view: every live confidential offer, **cheapest landed total
 * first**.
 *
 * Two deliberate properties:
 *   * the ordering is by landed total, and the number is recomputed from the
 *     offer's own lines with the same `lib/quoteMath` the mill's form and the
 *     buyer's quote use — so a stored `total_inr` that drifted is flagged rather
 *     than silently trusted;
 *   * the mill is named here and ONLY here. This component is inside
 *     `components/crm/`, rendered by the staff branch of `/trade-desk`, and
 *     reaches no buyer surface. The buyer's quote carries no mill name (batch 1)
 *     and the token payload has no `supplier_name` key (040).
 */
export default function SupplierOfferComparison({
  offers,
  rfqs,
  selectedRfqId,
  onSelectRfq,
}: {
  offers: DeskOffer[];
  rfqs: DeskRfq[];
  selectedRfqId: string | null;
  onSelectRfq: (rfqId: string | null) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const visible = useMemo(
    () => (selectedRfqId ? offers.filter((o) => o.rfqId === selectedRfqId) : offers),
    [offers, selectedRfqId]
  );

  const rfqsWithOffers = useMemo(() => {
    const ids = new Set(offers.map((o) => o.rfqId));
    return rfqs.filter((r) => ids.has(r.id));
  }, [offers, rfqs]);

  function run(offerId: string, fn: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    if (pending) return;
    setError(null);
    setNote(null);
    setBusyId(offerId);
    startTransition(async () => {
      const result = await fn();
      setBusyId(null);
      if (!result.ok) {
        setError(result.error ?? 'Could not record that.');
        return;
      }
      setNote(done);
      router.refresh();
    });
  }

  if (offers.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
        <h2 className="text-sm font-bold text-white">Confidential supplier offers</h2>
        <p className="mt-1 text-xs text-slate-400">
          No mill has quoted yet. Route a requirement to a mill below, and offers will appear here
          ordered by landed total — cheapest first.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-white">Confidential supplier offers</h2>
          <p className="mt-1 text-xs text-slate-400">
            Sorted by landed total, cheapest first. Mill identity stays on this desk — a buyer never
            sees it.
          </p>
        </div>

        <label className="flex w-full flex-wrap items-center gap-2 text-xs text-slate-400 sm:w-auto">
          Requirement
          <span className="relative min-w-0 flex-1 sm:flex-none">
            <select
              value={selectedRfqId ?? ''}
              onChange={(e) => onSelectRfq(e.target.value || null)}
              className="w-full appearance-none truncate rounded-lg border border-slate-700 bg-slate-950 py-2 pl-3 pr-8 text-xs font-semibold text-slate-100 focus:border-blue-500 focus:outline-none sm:w-auto sm:max-w-[22rem]"
            >
              <option value="">All requirements ({offers.length})</option>
              {rfqsWithOffers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.referenceId} · {offers.filter((o) => o.rfqId === r.id).length} offer(s)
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

      {error && (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-rose-800 bg-rose-950/50 px-3 py-2.5 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
      {note && (
        <p role="status" className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-800 bg-emerald-950/40 px-3 py-2.5 text-xs text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {note}
        </p>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[62rem] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[0.68rem] uppercase tracking-wider text-slate-500">
              <th className="py-2 pr-3 font-bold">#</th>
              <th className="py-2 pr-3 font-bold">Mill</th>
              <th className="py-2 pr-3 font-bold">Offer</th>
              <th className="py-2 pr-3 font-bold">Status</th>
              <th className="py-2 pr-3 text-right font-bold">Qty (MT)</th>
              <th className="py-2 pr-3 text-right font-bold">Subtotal</th>
              <th className="py-2 pr-3 text-right font-bold">Freight</th>
              <th className="py-2 pr-3 text-right font-bold">GST</th>
              <th className="py-2 pr-3 text-right font-bold">Landed</th>
              <th className="py-2 pr-3 text-right font-bold">Lead</th>
              <th className="py-2 pr-3 font-bold">Valid till</th>
              <th className="py-2 pr-3 font-bold">Submitted</th>
              <th className="py-2 font-bold">Award</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((offer, index) => {
              const qty = offer.items.reduce((s, i) => s + (i.quantityTons ?? 0), 0);
              const busy = busyId === offer.id;
              const reviewed = offer.status === 'selected' || offer.status === 'rejected';

              return (
                <tr
                  key={offer.id}
                  className={`border-b border-slate-800/60 align-top ${
                    offer.status === 'selected' ? 'bg-emerald-950/25' : ''
                  }`}
                >
                  <td className="ss-tabular py-3 pr-3 font-bold text-slate-500">
                    {index === 0 && !selectedRfqId ? (
                      <span className="inline-flex items-center gap-1 text-amber-400">
                        <Trophy className="h-3 w-3" aria-hidden="true" />
                        {index + 1}
                      </span>
                    ) : (
                      index + 1
                    )}
                  </td>
                  <td className="py-3 pr-3 font-semibold text-slate-100">
                    {offer.supplierName ?? offer.supplierId}
                  </td>
                  <td className="ss-tabular py-3 pr-3 text-slate-300">
                    {offer.quoteRef}
                    {offer.rfqReference && (
                      <span className="block text-[0.68rem] text-slate-500">{offer.rfqReference}</span>
                    )}
                    {offer.items[0]?.productName && (
                      <span className="block text-[0.68rem] text-slate-500">
                        {offer.items[0].productName}
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[0.65rem] font-bold uppercase ${
                        offer.status === 'selected'
                          ? 'bg-emerald-900/60 text-emerald-200'
                          : offer.status === 'rejected'
                            ? 'bg-slate-800 text-slate-400'
                            : offer.status === 'submitted'
                              ? 'bg-blue-900/50 text-blue-200'
                              : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {offer.status}
                    </span>
                  </td>
                  <td className="ss-tabular py-3 pr-3 text-right text-slate-200">{qty}</td>
                  <td className="ss-tabular py-3 pr-3 text-right text-slate-300">
                    {formatInr(offer.subtotalInr)}
                  </td>
                  <td className="ss-tabular py-3 pr-3 text-right text-slate-300">
                    {formatInr(offer.freightInr)}
                  </td>
                  <td className="ss-tabular py-3 pr-3 text-right text-slate-300">{offer.gstPct}%</td>
                  <td className="ss-tabular py-3 pr-3 text-right font-bold text-white">
                    {formatInr(offer.landedTotalInr)}
                    {offer.totalMismatch && (
                      <span
                        title={`The stored total (${formatInr(offer.totalInr)}) disagrees with the recomputed landed total — check the lines.`}
                        className="ml-1 inline-flex items-center text-amber-400"
                      >
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      </span>
                    )}
                  </td>
                  <td className="ss-tabular py-3 pr-3 text-right text-slate-300">
                    {offer.leadTimeDays ?? ABSENT}d
                  </td>
                  <td className="ss-tabular py-3 pr-3 text-slate-400">{offer.validUntil ?? ABSENT}</td>
                  <td className="ss-tabular py-3 pr-3 text-slate-400">
                    {offer.submittedAt ? formatDateTime(offer.submittedAt) : ABSENT}
                  </td>
                  <td className="py-3">
                    {reviewed ? (
                      <span className="text-[0.68rem] font-bold uppercase text-slate-500">
                        {offer.status === 'selected' ? 'Awarded' : 'Rejected'}
                      </span>
                    ) : (
                      <span className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/trade-desk?award=${encodeURIComponent(offer.id)}`}
                          className="rounded-md bg-blue-600 px-2.5 py-1.5 text-[0.7rem] font-bold text-white transition-colors hover:bg-blue-500"
                        >
                          Prepare buyer quote
                        </Link>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            run(
                              offer.id,
                              () => selectOfferAction(offer.id),
                              `Awarded ${offer.quoteRef}. Reprice it in the quote builder above.`
                            )
                          }
                          className="rounded-md border border-emerald-700 px-2.5 py-1.5 text-[0.7rem] font-bold text-emerald-300 transition-colors hover:border-emerald-500 hover:text-emerald-200 disabled:opacity-50"
                        >
                          Mark selected
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            run(offer.id, () => rejectOfferAction(offer.id), `Rejected ${offer.quoteRef}.`)
                          }
                          className="rounded-md border border-slate-700 px-2.5 py-1.5 text-[0.7rem] font-bold text-slate-400 transition-colors hover:border-rose-700 hover:text-rose-300 disabled:opacity-50"
                        >
                          <XCircle className="inline h-3 w-3" aria-hidden="true" /> Reject
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-[0.7rem] text-slate-500">
        “Prepare buyer quote” opens the builder prefilled with the offer’s quantity, validity and
        lead time — <strong className="text-slate-400">the rate is yours to set</strong>, so a mill’s
        margin never crosses to a buyer unexamined.
      </p>
    </div>
  );
}
