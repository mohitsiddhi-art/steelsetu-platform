import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import Navbar from '@/components/layout/Navbar';
import SiteFooter from '@/components/layout/SiteFooter';
import RecipientActions from '@/components/quotes/RecipientActions';
import { getQuoteByToken } from '@/services/quoteService';
import { formatInr } from '@/lib/format';
import { FileText, Lock, MessageCircle, ShieldCheck } from 'lucide-react';

/**
 * Private quote link — `/quotes/[token]`.
 *
 * Reads strictly through `get_quote_by_token()` (SECURITY DEFINER, buyer-facing
 * fields only). There is no `quotes`/`quote_items` table read anywhere on this
 * page, so the ledger keeps its no-public-SELECT posture. The token is the
 * authorisation, and the page is marked noindex.
 */

export const instant = false;

export const metadata: Metadata = {
  title: 'Your Quotation | Steelsetu',
  description: 'Private quotation issued by the Steelsetu trade desk.',
  robots: { index: false, follow: false },
};

const STATUS_LABEL: Record<string, string> = {
  issued: 'Awaiting your decision',
  viewed: 'Awaiting your decision',
  accepted: 'Accepted',
  rejected: 'Revision requested',
  expired: 'Expired',
  withdrawn: 'Withdrawn',
};

function statusTone(status: string): string {
  if (status === 'accepted') return 'border-emerald-800 bg-emerald-950/60 text-emerald-300';
  if (status === 'rejected') return 'border-amber-800 bg-amber-950/60 text-amber-300';
  if (status === 'expired' || status === 'withdrawn') return 'border-slate-700 bg-slate-900 text-slate-400';
  return 'border-blue-800 bg-blue-950/60 text-blue-300';
}

export default async function QuoteTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();

  const { token } = await params;
  const quote = await getQuoteByToken(token);

  const whatsappHref = `https://wa.me/919883051500?text=${encodeURIComponent(
    `Hi Singhi Trade Desk, I opened a quote link${quote ? ` (${quote.quote_ref})` : ''} and need help.`
  )}`;

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <Navbar />

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
        {!quote ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center">
            <Lock className="mx-auto h-8 w-8 text-slate-600" />
            <h1 className="mt-4 text-lg font-bold text-white">This quotation link is not available</h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
              The link may be mistyped, already withdrawn, or no longer active. Ask the trade desk to re-send it.
            </p>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-500"
            >
              <MessageCircle size={15} /> Ask the desk on WhatsApp
            </a>
            <div className="mt-4">
              <Link href="/rfq" className="text-xs font-semibold text-blue-400 hover:underline">
                Or post a fresh requirement →
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <header className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-blue-300">
                  <FileText size={14} /> Private quotation
                </div>
                <span className={`rounded-full border px-3 py-1 text-[11px] font-bold ${statusTone(quote.status)}`}>
                  {STATUS_LABEL[quote.status] ?? quote.status}
                </span>
              </div>

              <h1 className="mt-3 font-mono text-xl font-bold text-white">{quote.quote_ref}</h1>

              <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
                <Field label="Issued by" value={quote.supplier_name ?? 'Singhi Enterprises — Trade Desk'} />
                <Field label="Prepared for" value={quote.buyer_company || quote.buyer_name || '—'} />
                <Field label="Rate basis" value={quote.rate_basis === 'ex_mill' ? 'Ex-mill (freight separate)' : 'Delivered'} />
                {quote.rfq_reference && <Field label="Against RFQ" value={quote.rfq_reference} />}
                {quote.issued_at && <Field label="Issued" value={new Date(quote.issued_at).toLocaleDateString('en-IN')} />}
                {quote.valid_until && (
                  <Field label="Valid until" value={new Date(quote.valid_until).toLocaleDateString('en-IN')} />
                )}
              </dl>
            </header>

            {/* Locked lines */}
            <section className="overflow-hidden rounded-2xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900/80 text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3 text-right">Qty (MT)</th>
                    <th className="px-4 py-3 text-right">Rate / MT</th>
                    <th className="px-4 py-3 text-right">Line total</th>
                  </tr>
                </thead>
                <tbody>
                  {quote.items.map((item) => (
                    <tr key={item.position} className="border-t border-slate-800">
                      <td className="px-4 py-3">
                        <span className="font-semibold text-white">{item.product_name}</span>
                        <span className="mt-0.5 block font-mono text-[10px] text-slate-500">
                          {[item.sku, item.grade, item.size_mm ? `${item.size_mm} mm` : null]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                          {item.lead_time_days ? ` · lead ${item.lead_time_days}d` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300">{item.quantity_tons ?? '—'}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300">
                        {item.rate_per_ton_inr != null ? formatInr(item.rate_per_ton_inr) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-white">
                        {item.line_total_inr != null ? formatInr(item.line_total_inr) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {/* Stored totals — never recomputed on read */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
              <div className="space-y-1.5 font-mono text-xs">
                <TotalRow label="Subtotal" value={quote.subtotal_inr} />
                <TotalRow label="Freight" value={quote.freight_inr} />
                <TotalRow label={`GST @ ${quote.gst_pct ?? 0}%`} value={gstAmount(quote.subtotal_inr, quote.freight_inr, quote.gst_pct)} />
                <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-2">
                  <span className="text-slate-300">Locked total</span>
                  <span className="text-base font-bold text-white">
                    {quote.total_inr != null ? formatInr(quote.total_inr) : '—'}
                  </span>
                </div>
              </div>
              <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500">
                <Lock size={11} className="mt-0.5 shrink-0" />
                These rates were locked when the quote was issued and are not recalculated on view.
              </p>
            </section>

            {quote.notes && (
              <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5">
                <h2 className="text-xs font-bold uppercase tracking-wide text-slate-300">Desk notes</h2>
                <p className="mt-2 whitespace-pre-line text-xs text-slate-400">{quote.notes}</p>
              </section>
            )}

            <RecipientActions
              token={token}
              quoteRef={quote.quote_ref}
              status={quote.status}
              alreadyDecided={['accepted', 'rejected', 'expired', 'withdrawn'].includes(quote.status)}
            />

            <div className="flex items-start gap-2 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-[10px] leading-relaxed text-slate-500">
              <ShieldCheck size={12} className="mt-0.5 shrink-0 text-slate-600" />
              <span>
                Quotations are indicative of the prevailing market and are confirmed on order — the desk re-verifies
                stock, gauge and dispatch before billing. Prices are exclusive of any charges not itemised above.
                {quote.valid_until
                  ? ` This quotation is valid until ${new Date(quote.valid_until).toLocaleDateString('en-IN')}.`
                  : ''}
              </span>
            </div>
          </div>
        )}
      </main>

      <SiteFooter tone="dark" />
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-slate-200">{value}</dd>
    </div>
  );
}

function TotalRow({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-slate-500">{label}</span>
      <span className="text-slate-200">{value != null ? formatInr(value) : '—'}</span>
    </div>
  );
}

/** Derived only for display; the stored total_inr is the source of truth. */
function gstAmount(
  subtotal: number | null,
  freight: number | null,
  pct: number | null
): number | null {
  if (subtotal == null || pct == null) return null;
  return Math.round((subtotal + (freight ?? 0)) * pct) / 100;
}
