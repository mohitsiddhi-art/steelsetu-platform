'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Info, Plus } from 'lucide-react';
import { saveOfferAction } from '@/app/actions/sellerOfferActions';
import { usePortalLang } from '@/components/portal/PortalLangProvider';
import { PortalInput, PortalSelect, PortalSubmit, PortalTextarea } from '@/components/portal/PortalField';
import { OFFER_COPY } from '@/lib/portalCopy';
import { computeQuoteTotals } from '@/lib/quoteMath';
import { formatInr } from '@/lib/format';
import type { MatchedRequirement, OfferRateBasis, SupplierOffer } from '@/services/sourcingService';

/**
 * The mill's offer form.
 *
 * It renders either a **new** offer (against a routed requirement) or an
 * **edit** of an existing draft. A submitted offer never reaches this component:
 * the list only links here for a draft, and if one is opened by URL the service
 * refuses the write and the form reports it.
 *
 * The landed total is computed with the same function the desk's buyer-facing
 * quote uses (`lib/quoteMath`), so the number a mill sees here is the number the
 * desk's arithmetic produces — not a second implementation that drifts.
 */

interface LineDraft {
  productName: string;
  grade: string;
  sizeMm: string;
  quantityTons: string;
  ratePerTonInr: string;
  leadTimeDays: string;
}

function blankLine(from?: MatchedRequirement | null): LineDraft {
  return {
    productName: from?.productName ?? '',
    grade: from?.grade ?? '',
    sizeMm: from?.sizeMm !== null && from?.sizeMm !== undefined ? String(from.sizeMm) : '',
    quantityTons: from?.quantityTons !== null && from?.quantityTons !== undefined ? String(from.quantityTons) : '',
    ratePerTonInr: '',
    leadTimeDays: '',
  };
}

function lineFromOffer(offer: SupplierOffer): LineDraft[] {
  return offer.items.map((i) => ({
    productName: i.productName,
    grade: i.grade ?? '',
    sizeMm: i.sizeMm !== null ? String(i.sizeMm) : '',
    quantityTons: String(i.quantityTons),
    ratePerTonInr: String(i.ratePerTonInr),
    leadTimeDays: i.leadTimeDays !== null ? String(i.leadTimeDays) : '',
  }));
}

export default function PortalOfferForm({
  requirement,
  offer,
}: {
  /** Present when preparing a new offer against a routed requirement. */
  requirement: MatchedRequirement | null;
  /** Present when editing a draft. */
  offer: SupplierOffer | null;
}) {
  const { t } = usePortalLang();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const distributionId = offer?.distributionId ?? requirement?.distributionId ?? '';

  const [lines, setLines] = useState<LineDraft[]>(
    offer ? lineFromOffer(offer) : [blankLine(requirement)]
  );
  const [rateBasis, setRateBasis] = useState<OfferRateBasis>(offer?.rateBasis ?? 'MT');
  const [freight, setFreight] = useState(offer ? String(offer.freightInr || '') : '');
  const [gst, setGst] = useState(offer ? String(offer.gstPct ?? 18) : '18');
  const [leadTime, setLeadTime] = useState(
    offer?.leadTimeDays !== null && offer?.leadTimeDays !== undefined ? String(offer.leadTimeDays) : ''
  );
  const [validUntil, setValidUntil] = useState(offer?.validUntil ?? '');
  const [notes, setNotes] = useState(offer?.notes ?? '');

  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // Live preview of the desk's own arithmetic.
  const totals = useMemo(
    () =>
      computeQuoteTotals({
        lines: lines.map((l) => ({
          quantityTons: Number(l.quantityTons) || 0,
          ratePerTonInr: Number(l.ratePerTonInr) || 0,
        })),
        freightInr: Number(freight) || 0,
        gstPct: Number(gst) || 0,
      }),
    [lines, freight, gst]
  );

  function updateLine(index: number, key: keyof LineDraft, value: string) {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, [key]: value } : l)));
  }

  function submit(mode: 'draft' | 'submit') {
    if (pending) return;
    setError(null);
    setDone(null);

    startTransition(async () => {
      const result = await saveOfferAction(
        {
          distributionId,
          rateBasis,
          freightInr: Number(freight) || 0,
          gstPct: Number(gst) || 0,
          validUntil: validUntil || null,
          leadTimeDays: leadTime ? Number(leadTime) : null,
          notes: notes || null,
          lines: lines.map((l) => ({
            productName: l.productName,
            grade: l.grade || null,
            sizeMm: l.sizeMm ? Number(l.sizeMm) : null,
            quantityTons: Number(l.quantityTons) || 0,
            ratePerTonInr: Number(l.ratePerTonInr) || 0,
            leadTimeDays: l.leadTimeDays ? Number(l.leadTimeDays) : null,
          })),
        },
        { submit: mode === 'submit', offerId: offer?.id }
      );

      if (!result.ok) {
        // Map the service's own refusals to something a mill can act on.
        const map: Record<string, { en: string; hi: string }> = {
          frozen: OFFER_COPY.freezeNote,
          lines_cannot_shrink: OFFER_COPY.lineShrinkNote,
          frozen_by_desk: OFFER_COPY.frozenByDesk,
          not_found: OFFER_COPY.failed,
          forbidden: OFFER_COPY.failed,
        };
        const copy = result.error ? map[result.error] : undefined;
        setError(copy ? t(copy.en, copy.hi) : result.error || t(OFFER_COPY.failed.en, OFFER_COPY.failed.hi));
        return;
      }

      setDone(
        t(
          mode === 'submit' ? OFFER_COPY.submittedOk.en : OFFER_COPY.saved.en,
          mode === 'submit' ? OFFER_COPY.submittedOk.hi : OFFER_COPY.saved.hi
        )
      );
      if (result.distributionWarning) setError(result.distributionWarning);
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit('submit');
      }}
      noValidate
      className="rounded-2xl border border-ss-line bg-white p-5 sm:p-6"
    >
      {requirement && (
        <p className="ss-tabular mb-4 rounded-lg bg-ss-light px-3.5 py-2.5 text-[0.78rem] text-ss-muted">
          {t(OFFER_COPY.requirement.en, OFFER_COPY.requirement.hi)}:{' '}
          <strong className="text-ss-text">{requirement.rfqReference}</strong>
          {requirement.quantityTons !== null && <> · {requirement.quantityTons} MT</>}
          {requirement.deliveryPincode && <> · {requirement.deliveryPincode}</>}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <PortalSelect
          label={t(OFFER_COPY.rateBasis.en, OFFER_COPY.rateBasis.hi)}
          value={rateBasis}
          onChange={(v) => setRateBasis(v === 'unit' ? 'unit' : 'MT')}
          options={[
            { value: 'MT', label: t(OFFER_COPY.perMt.en, OFFER_COPY.perMt.hi) },
            { value: 'unit', label: t(OFFER_COPY.perUnit.en, OFFER_COPY.perUnit.hi) },
          ]}
          name="rateBasis"
        />
        <PortalInput
          label={t(OFFER_COPY.freight.en, OFFER_COPY.freight.hi)}
          value={freight}
          onChange={setFreight}
          type="number"
          inputMode="decimal"
          name="freight"
        />
        <PortalInput
          label={t(OFFER_COPY.gst.en, OFFER_COPY.gst.hi)}
          value={gst}
          onChange={setGst}
          type="number"
          inputMode="decimal"
          name="gst"
        />
        <PortalInput
          label={t(OFFER_COPY.leadTime.en, OFFER_COPY.leadTime.hi)}
          value={leadTime}
          onChange={setLeadTime}
          type="number"
          inputMode="numeric"
          name="leadTime"
        />
        <PortalInput
          label={t(OFFER_COPY.validity.en, OFFER_COPY.validity.hi)}
          value={validUntil}
          onChange={setValidUntil}
          type="date"
          name="validUntil"
        />
      </div>

      <div className="mt-5 space-y-3">
        {lines.map((line, index) => (
          <fieldset key={index} className="rounded-xl border border-ss-line p-4">
            <legend className="px-1 text-[0.7rem] font-bold uppercase tracking-wider text-ss-muted">
              {t(OFFER_COPY.product.en, OFFER_COPY.product.hi)} {index + 1}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-3">
                <PortalInput
                  label={t(OFFER_COPY.product.en, OFFER_COPY.product.hi)}
                  value={line.productName}
                  onChange={(v) => updateLine(index, 'productName', v)}
                  required
                  name={`product-${index}`}
                />
              </div>
              <PortalInput
                label={t(OFFER_COPY.quantity.en, OFFER_COPY.quantity.hi)}
                value={line.quantityTons}
                onChange={(v) => updateLine(index, 'quantityTons', v)}
                type="number"
                inputMode="decimal"
                required
                name={`qty-${index}`}
              />
              <PortalInput
                label={t(OFFER_COPY.rate.en, OFFER_COPY.rate.hi)}
                value={line.ratePerTonInr}
                onChange={(v) => updateLine(index, 'ratePerTonInr', v)}
                type="number"
                inputMode="decimal"
                required
                name={`rate-${index}`}
              />
              <PortalInput
                label={t(OFFER_COPY.leadTime.en, OFFER_COPY.leadTime.hi)}
                value={line.leadTimeDays}
                onChange={(v) => updateLine(index, 'leadTimeDays', v)}
                type="number"
                inputMode="numeric"
                name={`lead-${index}`}
              />
            </div>
          </fieldset>
        ))}

        {/* No "remove": the schema grants no DELETE and keeps withdrawn rows on
            purpose, so the honest affordance is to add. */}
        <button
          type="button"
          onClick={() => setLines((prev) => [...prev, blankLine(requirement)])}
          className="ss-tap inline-flex items-center gap-1.5 rounded-full border border-ss-line bg-white px-4 py-2 text-[0.8rem] font-bold text-ss-muted transition-colors hover:border-ss-blue hover:text-ss-blue"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {t(OFFER_COPY.addLine.en, OFFER_COPY.addLine.hi)}
        </button>
        {offer && (
          <p className="flex items-start gap-2 rounded-lg bg-ss-light px-3.5 py-3 text-[0.76rem] leading-relaxed text-ss-muted">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t(OFFER_COPY.lineShrinkNote.en, OFFER_COPY.lineShrinkNote.hi)}
          </p>
        )}
      </div>

      <div className="mt-5">
        <PortalTextarea
          label={t(OFFER_COPY.notes.en, OFFER_COPY.notes.hi)}
          value={notes}
          onChange={setNotes}
          rows={3}
          name="notes"
        />
      </div>

      {/* The arithmetic the desk will use, shown before the mill commits. */}
      <dl className="ss-tabular mt-5 grid grid-cols-2 gap-3 rounded-lg border border-ss-line bg-ss-light px-4 py-3.5 text-[0.8rem] sm:grid-cols-4">
        <div>
          <dt className="text-[0.66rem] font-bold uppercase tracking-wider text-ss-muted">
            {t(OFFER_COPY.subtotal.en, OFFER_COPY.subtotal.hi)}
          </dt>
          <dd className="mt-0.5 font-semibold text-ss-text">{formatInr(totals.subtotal)}</dd>
        </div>
        <div>
          <dt className="text-[0.66rem] font-bold uppercase tracking-wider text-ss-muted">
            {t(OFFER_COPY.freight.en, OFFER_COPY.freight.hi)}
          </dt>
          <dd className="mt-0.5 font-semibold text-ss-text">{formatInr(totals.freight)}</dd>
        </div>
        <div>
          <dt className="text-[0.66rem] font-bold uppercase tracking-wider text-ss-muted">
            {t(OFFER_COPY.gstAmount.en, OFFER_COPY.gstAmount.hi)} ({totals.gstPct}%)
          </dt>
          <dd className="mt-0.5 font-semibold text-ss-text">{formatInr(totals.gstAmount)}</dd>
        </div>
        <div>
          <dt className="text-[0.66rem] font-bold uppercase tracking-wider text-ss-muted">
            {t(OFFER_COPY.landed.en, OFFER_COPY.landed.hi)}
          </dt>
          <dd className="mt-0.5 font-bold text-ss-text">{formatInr(totals.total)}</dd>
        </div>
      </dl>

      {error && (
        <p
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-[0.84rem] text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {done && (
        <p
          role="status"
          className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-[0.84rem] text-emerald-800"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {done}
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <PortalSubmit
          label={offer ? OFFER_COPY.submit : OFFER_COPY.submit}
          busyLabel={OFFER_COPY.submitting}
          busy={pending}
        />
        {!offer && (
          <button
            type="button"
            disabled={pending}
            onClick={() => submit('draft')}
            className="ss-tap inline-flex items-center justify-center rounded-full border border-ss-line bg-white px-6 py-2.5 text-[0.85rem] font-bold text-ss-text transition-colors hover:border-ss-blue hover:text-ss-blue disabled:opacity-60"
          >
            {t(OFFER_COPY.saveDraft.en, OFFER_COPY.saveDraft.hi)}
          </button>
        )}
      </div>
    </form>
  );
}
