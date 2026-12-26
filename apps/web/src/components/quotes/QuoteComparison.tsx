'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageCircle,
  ShoppingCart,
} from 'lucide-react';
import type { MyQuote, QuoteStatus } from '@/services/quoteService';
import { isPlaceableByBuyer, stageLabel } from '@/lib/quoteStage';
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

const isPlaceable = (status: string) => isPlaceableByBuyer(status as QuoteStatus);

function Missing() {
  return (
    <span className="rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-700">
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
  const pathname = usePathname();
  // `/dashboard/[role]/quotes`; the role layout already refuses a segment that
  // disagrees with the account, so the URL is safe here — and it keeps the
  // "track order" link inside this role's tree instead of hopping to the buyer's.
  const role = pathname?.startsWith('/dashboard/seller') ? 'seller' : 'buyer';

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
      <div className="rounded-2xl border border-dashed border-ss-line bg-white px-6 py-12 text-center">
        <ShoppingCart className="mx-auto h-8 w-8 text-ss-muted" />
        <h2 className="mt-3 text-sm font-semibold text-ss-text">No quotations yet</h2>
        <p className="mx-auto mt-1 max-w-sm text-xs text-ss-muted">
          Post a requirement and the desk will send private quote links you can compare here.
        </p>
        <Link href="/rfq" className="mt-4 inline-block text-xs font-semibold text-ss-blue hover:underline">
          Post a requirement →
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {placed && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <div className="flex items-center gap-2 text-emerald-700">
            <CheckCircle2 size={16} />
            <span className="text-sm font-bold">
              {placed.already ? 'Order already exists for this quote' : 'Order placed'}
            </span>
          </div>
          <p className="mt-2 font-mono text-xs tracking-widest text-emerald-700">{placed.orderRef}</p>
          <p className="mt-2 text-xs text-ss-muted">
            Raised against <span className="font-mono">{placed.quoteRef}</span> with the locked quote total. The desk
            confirms seller assignment and dispatch — track it in your orders.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href={`/dashboard/${role}/orders`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-ss-line px-3 py-2 text-xs font-semibold text-ss-text hover:border-ss-blue"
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
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <AlertCircle size={14} /> <span>{error}</span>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-ss-line bg-white">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead>
            <tr className="bg-ss-light">
              <th className="px-4 py-3 text-[10px] uppercase tracking-wide text-ss-muted">Compare</th>
              {quotes.map((q) => (
                <th key={q.id} className="min-w-[190px] px-4 py-3 align-top">
                  <span className="block font-mono text-[11px] text-ss-text">{q.quoteRef}</span>
                  <span className="mt-0.5 block text-[10px] font-normal text-ss-muted">
                    {/* The desk issues every quote; the mill is never named to a
                        buyer (see the Phase C compliance note). */}
                    Singhi Enterprises — Trade Desk
                  </span>
                  <span className="mt-1 inline-block rounded-full border border-ss-line px-2 py-0.5 text-[9px] font-semibold text-ss-muted">
                    {stageLabel(q.status)}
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
                    <span className="font-mono text-ss-text">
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
                    <span className="font-mono text-ss-text">{formatInr(q.freightInr)}</span>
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
                    <span className="font-mono text-ss-text">{q.gstPct}%</span>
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
                    <span className="font-mono text-ss-text">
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
                    <span className="font-mono text-base font-bold text-ss-text">{formatInr(q.totalInr)}</span>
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
                      disabled={!isPlaceable(q.status) || busyToken !== null}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-ss-blue px-3 py-2 text-[11px] font-bold text-white hover:bg-ss-blue-deep disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                    >
                      {busyToken === q.token ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <ShoppingCart size={13} />
                      )}
                      {isPlaceable(q.status) ? 'Place order' : 'Not orderable'}
                    </button>
                    <Link
                      href={`/quotes/${q.token}`}
                      className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold text-ss-blue hover:underline"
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

      <p className="text-[10px] leading-relaxed text-ss-muted">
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
    <tr className="border-t border-ss-line">
      <th
        scope="row"
        className={`px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wide ${
          emphasise ? 'text-ss-text' : 'text-ss-muted'
        }`}
      >
        {label}
      </th>
      {children}
    </tr>
  );
}

function Cell({ children }: { children: React.ReactNode }) {
  return <td className="px-4 py-3 align-top text-ss-text">{children}</td>;
}
