'use client';

import { useMemo, useState } from 'react';
import {
  FileText,
  Loader2,
  Plus,
  Send,
  Trash2,
  CheckCircle2,
  AlertCircle,
  MessageCircle,
  Copy,
} from 'lucide-react';
import { createQuoteAction } from '@/app/actions/quoteActions';
import type { RateBasis, QuoteLine } from '@/services/quoteService';
import { buildWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';
import { computeQuoteTotals } from '@/lib/quoteMath';
import { formatInr } from '@/lib/format';

/** Minimal RFQ shape the builder needs (all staff-readable). */
export interface BuilderRfq {
  referenceId: string;
  buyerName: string;
  companyName: string;
  productName: string | null;
  tons: number;
  pincode: string;
}

export interface BuilderSupplier {
  id: string;
  name: string;
  /** `mill` rows are catalogue mill references (also listed on /brands). */
  supplierType?: string;
}

/**
 * What the award step hands the builder.
 *
 * Note what is NOT here: a rate. The desk sets the price a buyer sees, so a
 * mill's own rate is never carried across automatically — quantity, validity and
 * lead time travel because they are facts about the requirement, but the money is
 * a decision the desk makes with the mill's offer in front of it.
 */
export interface BuilderPrefill {
  /** The requirement this quote answers. */
  rfqReference: string;
  /** Which confidential offer it was priced from — recorded, never rendered. */
  sourceSupplierQuoteId: string | null;
  /** The mill's lines WITH the rate stripped. */
  lines: Array<Pick<QuoteLine, 'productName' | 'quantityTons' | 'leadTimeDays'> & {
    sku?: string | null;
    grade?: string | null;
  }>;
  validUntil?: string | null;
}

const emptyLine = (): QuoteLine => ({
  productName: '',
  sku: '',
  grade: '',
  quantityTons: 1,
  ratePerTonInr: 0,
  leadTimeDays: null,
});

/**
 * Staff Quote Builder — issues a structured quote (`quotes` + `quote_items`)
 * against an RFQ, with locked line rates, stored totals and a private link.
 * Rendered only for a verified staff session (see /trade-desk).
 */
export default function QuoteBuilder({
  rfqs,
  suppliers,
  prefill = null,
}: {
  rfqs: BuilderRfq[];
  suppliers: BuilderSupplier[];
  /** Set when the desk arrived from a confidential offer (?award=<offerId>). */
  prefill?: BuilderPrefill | null;
}) {
  const [rfqReference, setRfqReference] = useState(prefill?.rfqReference ?? '');
  const [supplierId, setSupplierId] = useState('');
  const [rateBasis, setRateBasis] = useState<RateBasis>('ex_mill');
  const [gstPct, setGstPct] = useState(18);
  const [freightInr, setFreightInr] = useState(0);
  const [validUntil, setValidUntil] = useState(prefill?.validUntil ?? '');
  const [notes, setNotes] = useState('');
  // The provenance id never changes for the life of this form, so it is a plain
  // initial value rather than state the UI could edit.
  const [sourceSupplierQuoteId] = useState<string | null>(
    prefill?.sourceSupplierQuoteId ?? null
  );
  const [lines, setLines] = useState<QuoteLine[]>(
    prefill && prefill.lines.length > 0
      ? prefill.lines.map((l) => ({
          ...emptyLine(),
          productName: l.productName ?? '',
          sku: l.sku ?? '',
          grade: l.grade ?? '',
          quantityTons: Number(l.quantityTons) || 1,
          leadTimeDays: l.leadTimeDays ?? null,
          // ratePerTonInr is deliberately left at 0.
        }))
      : [emptyLine()]
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<{
    quoteRef: string;
    token: string;
    total: number;
  } | null>(null);

  const selectedRfq = rfqs.find((r) => r.referenceId === rfqReference) ?? null;

  // Mills are the catalogue's mill *references* (the same names are listed on
  // /brands), so they are grouped apart from the trade counterparties instead of
  // being mixed into one list — nothing is dropped, but the two kinds of row can
  // never read as duplicates of each other.
  const { intermediaries, mills } = useMemo(() => {
    const millRows: BuilderSupplier[] = [];
    const counterparties: BuilderSupplier[] = [];
    for (const s of suppliers) (s.supplierType === 'mill' ? millRows : counterparties).push(s);
    return { intermediaries: counterparties, mills: millRows };
  }, [suppliers]);

  // The same `lib/quoteMath` the mill's offer form and the comparison table use,
  // so the preview here cannot disagree with the number the desk just compared.
  const totals = useMemo(
    () => computeQuoteTotals({ lines, freightInr, gstPct }),
    [lines, freightInr, gstPct]
  );

  const quoteUrl = issued
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/quotes/${issued.token}`
    : '';

  function updateLine(index: number, patch: Partial<QuoteLine>) {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  function pickRfq(reference: string) {
    setRfqReference(reference);
    const rfq = rfqs.find((r) => r.referenceId === reference);
    if (rfq) {
      setLines((prev) => {
        const first = prev[0] ?? emptyLine();
        return [
          {
            ...first,
            productName: first.productName || rfq.productName || '',
            quantityTons: rfq.tons || first.quantityTons,
          },
          ...prev.slice(1),
        ];
      });
    }
  }

  async function submit() {
    setBusy(true);
    setError(null);
    const supplier = suppliers.find((s) => s.id === supplierId) ?? null;
    const res = await createQuoteAction({
      rfqId: null,
      rfqReference: selectedRfq?.referenceId ?? null,
      // The mill id is recorded for the desk; the buyer never receives a name.
      supplierId: supplier?.id ?? null,
      buyerName: selectedRfq?.buyerName ?? null,
      buyerCompany: selectedRfq?.companyName ?? null,
      rateBasis,
      freightInr,
      gstPct,
      validUntil: validUntil || null,
      notes,
      lines,
      sourceSupplierQuoteId,
    });
    setBusy(false);
    if (res.ok && res.quoteRef && res.token) {
      setIssued({ quoteRef: res.quoteRef, token: res.token, total: res.total ?? totals.total });
    } else {
      setError(res.error ?? 'Could not issue the quote.');
    }
  }

  if (issued) {
    const message = `Quote ${issued.quoteRef} issued for ${selectedRfq?.companyName ?? 'buyer'} — locked total ₹${issued.total.toLocaleString('en-IN')}. View/accept: ${quoteUrl}`;
    return (
      <section className="rounded-2xl border border-emerald-800/60 bg-emerald-950/20 p-6">
        <div className="flex items-center gap-2 text-emerald-300">
          <CheckCircle2 size={18} />
          <h2 className="text-sm font-bold">Quote issued</h2>
        </div>
        <p className="mt-3 inline-block rounded-full border border-emerald-800 bg-emerald-950/60 px-3 py-1 font-mono text-xs tracking-widest text-emerald-400">
          {issued.quoteRef}
        </p>
        <p className="mt-3 text-xs text-slate-400">
          Locked total <span className="font-mono text-white">{formatInr(issued.total)}</span> ({rateBasis === 'ex_mill' ? 'ex-mill' : 'delivered'} basis). Share the private link — the recipient can accept or ask for a revision.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <input
            readOnly
            value={quoteUrl}
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-[11px] text-slate-300"
          />
          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(quoteUrl)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500"
          >
            <Copy size={14} /> Copy
          </button>
          <a
            href={buildWhatsAppUrl(getWhatsAppNumber(), message)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500"
          >
            <MessageCircle size={14} /> Share on WhatsApp
          </a>
          <button
            type="button"
            onClick={() => {
              setIssued(null);
              setLines([emptyLine()]);
              setNotes('');
              setRfqReference('');
              setSupplierId('');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500"
          >
            <Plus size={14} /> New quote
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
      <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-blue-300">
        <FileText size={14} /> Quote Builder
      </div>
      <h2 className="mt-1 text-base font-bold text-white">Issue a structured quotation</h2>
      <p className="mt-1 text-xs text-slate-400">
        Staff-only. Line rates are locked at issue and totals are stored — a quotation never re-prices itself.
      </p>

      {sourceSupplierQuoteId && (
        <p className="mt-4 flex items-start gap-2 rounded-lg border border-amber-800 bg-amber-950/30 px-3 py-2.5 text-xs text-amber-200">
          <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            Prefilled from the confidential offer for <strong>{rfqReference}</strong>. Quantity,
            validity and lead time carried over;{' '}
            <strong>the mill&apos;s rate did not</strong> — set the price the buyer should see, then
            issue. Provenance is recorded against the offer.
          </span>
        </p>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wide text-slate-500">Against RFQ</span>
          <select
            value={rfqReference}
            onChange={(e) => pickRfq(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="">— select an RFQ —</option>
            {rfqs.map((r) => (
              // Kept short so the option never truncates on a phone; the full
              // detail still travels in `title` and into the line item on pick.
              <option
                key={r.referenceId}
                value={r.referenceId}
                title={`${r.referenceId} · ${r.companyName} · ${r.productName ?? 'item'} · ${r.tons} MT`}
              >
                {r.referenceId} · {r.companyName} · {r.tons} MT
              </option>
            ))}
          </select>
          {rfqs.length === 0 && (
            <span className="mt-1 block text-[10px] text-amber-400">No RFQs visible to this session.</span>
          )}
        </label>

        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wide text-slate-500">Supplier</span>
          <select
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="">— desk / unassigned —</option>
            {intermediaries.length > 0 && (
              <optgroup label="Trade desk / stockists">
                {intermediaries.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </optgroup>
            )}
            {mills.length > 0 && (
              <optgroup label={`Mills (brand references) — ${mills.length}`}>
                {mills.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </optgroup>
            )}
          </select>
          {mills.length > 0 && (
            <span className="mt-1 block text-[10px] leading-tight text-slate-500">
              Mills are the catalogue&apos;s mill references (they also appear on{' '}
              <a href="/brands" className="text-blue-400 hover:underline">/brands</a>) — the trade
              desk / stockist rows are the direct counterparties.
            </span>
          )}
        </label>

        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wide text-slate-500">Rate basis</span>
          <select
            value={rateBasis}
            onChange={(e) => setRateBasis(e.target.value as RateBasis)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="ex_mill">Ex-mill (freight separate)</option>
            <option value="delivered">Delivered (freight included)</option>
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wide text-slate-500">Valid until</span>
          <input
            type="date"
            value={validUntil}
            onChange={(e) => setValidUntil(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wide text-slate-500">Freight (₹)</span>
          <input
            type="number"
            min={0}
            value={freightInr}
            onChange={(e) => setFreightInr(Number(e.target.value) || 0)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wide text-slate-500">GST (%)</span>
          <input
            type="number"
            min={0}
            max={28}
            value={gstPct}
            onChange={(e) => setGstPct(Number(e.target.value) || 0)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
          />
        </label>
      </div>

      <div className="mt-5 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-300">Lines</h3>
          <button
            type="button"
            onClick={() => setLines((p) => [...p, emptyLine()])}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-slate-500"
          >
            <Plus size={12} /> Add line
          </button>
        </div>

        {lines.map((line, i) => (
          <div key={i} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="grid gap-2 sm:grid-cols-12">
              <input
                placeholder="Item name *"
                value={line.productName}
                onChange={(e) => updateLine(i, { productName: e.target.value })}
                className="sm:col-span-5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
              />
              <input
                placeholder="Grade"
                value={line.grade ?? ''}
                onChange={(e) => updateLine(i, { grade: e.target.value })}
                className="sm:col-span-3 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
              />
              <input
                type="number"
                min={0}
                step="0.5"
                placeholder="MT"
                value={line.quantityTons}
                onChange={(e) => updateLine(i, { quantityTons: Number(e.target.value) || 0 })}
                className="sm:col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
              />
              <input
                type="number"
                min={0}
                placeholder="₹/MT"
                value={line.ratePerTonInr}
                onChange={(e) => updateLine(i, { ratePerTonInr: Number(e.target.value) || 0 })}
                className="sm:col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="mt-2 flex items-center justify-between">
              <span className="font-mono text-[10px] text-slate-500">
                Line total ₹{((Number(line.quantityTons) || 0) * (Number(line.ratePerTonInr) || 0)).toLocaleString('en-IN')}
              </span>
              {lines.length > 1 && (
                <button
                  type="button"
                  onClick={() => setLines((p) => p.filter((_, idx) => idx !== i))}
                  className="text-slate-500 hover:text-rose-400"
                  aria-label="Remove line"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <label className="mt-4 block">
        <span className="mb-1 block text-[10px] uppercase tracking-wide text-slate-500">Notes to buyer</span>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
        />
      </label>

      <div className="mt-4 space-y-1 rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs">
        <Row label="Subtotal" value={formatInr(totals.subtotal)} />
        <Row label={`Freight`} value={formatInr(totals.freight)} />
        <Row label={`GST @ ${gstPct}%`} value={formatInr(totals.gstAmount)} />
        <div className="mt-1 flex items-center justify-between border-t border-slate-800 pt-1.5">
          <span className="text-slate-300">Locked total</span>
          <span className="font-bold text-white">{formatInr(totals.total)}</span>
        </div>
      </div>

      {error && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-800 bg-red-950/60 px-3 py-2 text-xs text-red-300">
          <AlertCircle size={14} /> <span>{error}</span>
        </div>
      )}

      <button
        type="button"
        onClick={submit}
        disabled={busy}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-500 disabled:opacity-60"
      >
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
        {busy ? 'Issuing…' : 'Issue quote & get private link'}
      </button>

      <p className="mt-2 text-[10px] text-slate-500">
        Rates are locked at issue. Quotations are indicative of the current market and are confirmed on order — the
        desk verifies before dispatch.
      </p>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-slate-500">{label}</span>
      <span className="text-slate-200">{value}</span>
    </div>
  );
}
