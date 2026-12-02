'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageCircle,
  ShoppingCart,
} from 'lucide-react';
import type { MyQuote } from '@/services/quoteService';
import { placeOrderAction } from '@/app/actions/orderActions';
import { buildWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';
import { formatInr } from '@/lib/format';

/**
 * Side-by-side quotation comparison for the buyer.
 *
 * Compares the buyer's own quotes (owner RLS) field by field, marking any
 * field the desk did not fill in rather than inventing a value, and lets them
 * convert a valid quote into an order in one step. The locked quote totals are
 * copied to the order verbatim.
 */

const STATUS_LABEL: Record<string, string> = {
  issued: 'Awaiting decision',
  viewed: 'Awaiting decision',
  accepted: 'Accepted',
  rejected: 'Revision requested',
  expired: 'Expired',
  withdrawn: 'Withdrawn',
};

const PLACEABLE = new Set(['issued', 'viewed', 'accepted']);

function Missing() {
  return (
    <span className="rounded-md border border-amber-800/60 bg-amber-950/40 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-400">
      Not provided
    </span>
  );
}

/** Cheapest / most-representative per-ton rate across a quote's lines. */
function ratePerTon(q: MyQuote): { low: number | null; high: number | null } {
  const rates = q.items
    .map((i) => i.ratePerTonInr)
    .filter((r): r is number => typeof r === 'number');
  if (rates.length === 0) return { low: null, high: null };
  return { low: Math.min(...rates), high: Math.max(...rates) };
}

function leadTime(q: MyQuote): number | null {
  const leads = q.items
    .map((i) => i.leadTimeDays)
    .filter((d): d is number => typeof d === 'number');
  return leads.length ? Math.min(...leads) : null;
}

export default function QuoteComparison({ quotes }: { quotes: MyQuote[] }) {
  const [busyToken, setBusyToken] = useState<string | null>(null);
  const [placed, setPlaced] = useState<{ orderRef: string; quoteRef: string; already?: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function place(q: MyQuote) {
    setBusyToken(q.token);
    setError(null);
    const res = await placeOrderAction(q.token, '');
    setBusyToken(null);
    if (res.ok && res.orderRef) {
      setPlaced({ orderRef: res.orderRef, quoteRef: q.quoteRef, already: res.already });
    } else if (res.error === 'unavailable') {
      setError('Order placement is not enabled on the server yet — please confirm on WhatsApp.');
    } else if (res.error === 'not_placeable') {
      setError(`${q.quoteRef} cannot be ordered (status: ${res.status ?? 'unknown'}).`);
    } else {
      setError(res.error ?? 'Could not place the order.');
    }
  }

  if (quotes.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-12 text-center">
        <ShoppingCart className="mx-auto h-8 w-8 text-slate-700" />
        <h2 className="mt-3 text-sm font-semibold text-slate-300">No quotations yet</h2>
        <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
          Post a requirement and the desk will send private quote links you can compare here.
        </p>
        <Link href="/rfq" className="mt-4 inline-block text-xs font-semibold text-blue-400 hover:underline">
          Post a requirement →
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {placed && (
        <div className="rounded-2xl border border-emerald-800/60 bg-emerald-950/20 p-5">
          <div className="flex items-center gap-2 text-emerald-300">
            <CheckCircle2 size={16} />
            <span className="text-sm font-bold">
              {placed.already ? 'Order already exists for this quote' : 'Order placed'}
            </span>
          </div>
          <p className="mt-2 font-mono text-xs tracking-widest text-emerald-400">{placed.orderRef}</p>
          <p className="mt-2 text-xs text-slate-400">
            Raised against <span className="font-mono">{placed.quoteRef}</span> with the locked quote total. The desk
            confirms seller assignment and dispatch — track it in your orders.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/dashboard/buyer/orders"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500"
            >
              <ExternalLink size={13} /> Track order
            </Link>
            <a
              href={buildWhatsAppUrl(
                getWhatsAppNumber(),
                `Hi Singhi Trade Desk, order ${placed.orderRef} placed against quote ${placed.quoteRef}. Please confirm dispatch.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500"
            >
              <MessageCircle size={13} /> WhatsApp the desk
            </a>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-800 bg-red-950/60 px-3 py-2 text-xs text-red-300">
          <AlertCircle size={14} /> <span>{error}</span>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-800">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead>
            <tr className="bg-slate-900/80">
              <th className="px-4 py-3 text-[10px] uppercase tracking-wide text-slate-500">Compare</th>
              {quotes.map((q) => (
                <th key={q.id} className="min-w-[190px] px-4 py-3 align-top">
                  <span className="block font-mono text-[11px] text-white">{q.quoteRef}</span>
                  <span className="mt-0.5 block text-[10px] font-normal text-slate-400">
                    {q.supplierName ?? 'Desk quote'}
                  </span>
                  <span className="mt-1 inline-block rounded-full border border-slate-700 px-2 py-0.5 text-[9px] font-semibold text-slate-300">
                    {STATUS_LABEL[q.status] ?? q.status}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Row label="Rate / MT">
              {quotes.map((q) => {
                const { low, high } = ratePerTon(q);
                if (low === null) return <Cell key={q.id}><Missing /></Cell>;
                const top = high ?? low;
                return (
                  <Cell key={q.id}>
                    <span className="font-mono text-white">
                      {low === top ? formatInr(low) : `${formatInr(low)} – ${formatInr(top)}`}
                    </span>
                  </Cell>
                );
              })}
            </Row>

            <Row label="Rate basis">
              {quotes.map((q) => (
                <Cell key={q.id}>
                  {q.rateBasis === 'ex_mill' ? 'Ex-mill' : 'Delivered'}
                </Cell>
              ))}
            </Row>

            <Row label="Freight">
              {quotes.map((q) => (
                <Cell key={q.id}>
                  {q.freightInr != null ? (
                    <span className="font-mono text-slate-300">{formatInr(q.freightInr)}</span>
                  ) : (
                    <Missing />
                  )}
                </Cell>
              ))}
            </Row>

            <Row label="GST">
              {quotes.map((q) => (
                <Cell key={q.id}>
                  {q.gstPct != null ? (
                    <span className="font-mono text-slate-300">{q.gstPct}%</span>
                  ) : (
                    <Missing />
                  )}
                </Cell>
              ))}
            </Row>

            <Row label="Lead time">
              {quotes.map((q) => {
                const d = leadTime(q);
                return <Cell key={q.id}>{d != null ? `${d} days` : <Missing />}</Cell>;
              })}
            </Row>

            <Row label="Quantity">
              {quotes.map((q) => {
                const qtys = q.items
                  .map((i) => i.quantityTons)
                  .filter((n): n is number => typeof n === 'number');
                if (qtys.length === 0) return <Cell key={q.id}><Missing /></Cell>;
                return (
                  <Cell key={q.id}>
                    <span className="font-mono text-slate-300">
                      {qtys.reduce((a, b) => a + b, 0).toLocaleString('en-IN')} MT
                    </span>
                  </Cell>
                );
              })}
            </Row>

            <Row label="Validity">
              {quotes.map((q) => (
                <Cell key={q.id}>
                  {q.validUntil ? new Date(q.validUntil).toLocaleDateString('en-IN') : <Missing />}
                </Cell>
              ))}
            </Row>

            <Row label="Locked total" emphasise>
              {quotes.map((q) => (
                <Cell key={q.id}>
                  {q.totalInr != null ? (
                    <span className="font-mono text-base font-bold text-white">{formatInr(q.totalInr)}</span>
                  ) : (
                    <Missing />
                  )}
                </Cell>
              ))}
            </Row>

            <Row label="Action">
              {quotes.map((q) => (
                <Cell key={q.id}>
                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => place(q)}
                      disabled={!PLACEABLE.has(q.status) || busyToken !== null}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-[11px] font-bold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                    >
                      {busyToken === q.token ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <ShoppingCart size={13} />
                      )}
                      {PLACEABLE.has(q.status) ? 'Place order' : 'Not orderable'}
                    </button>
                    <Link
                      href={`/quotes/${q.token}`}
                      className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold text-blue-400 hover:underline"
                    >
                      <ExternalLink size={11} /> Open quote
                    </Link>
                  </div>
                </Cell>
              ))}
            </Row>
          </tbody>
        </table>
      </div>

      <p className="text-[10px] leading-relaxed text-slate-500">
        Rates shown are the locked figures from each quotation and are not recalculated. Placing an order copies those
        locked totals into the order record; the desk confirms stock, rate and dispatch before billing — no payment is
        taken here.
      </p>
    </div>
  );
}

function Row({
  label,
  emphasise,
  children,
}: {
  label: string;
  emphasise?: boolean;
  children: React.ReactNode;
}) {
  return (
    <tr className="border-t border-slate-800">
      <th
        scope="row"
        className={`px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wide ${
          emphasise ? 'text-slate-300' : 'text-slate-500'
        }`}
      >
        {label}
      </th>
      {children}
    </tr>
  );
}

function Cell({ children }: { children: React.ReactNode }) {
  return <td className="px-4 py-3 align-top text-slate-200">{children}</td>;
}
