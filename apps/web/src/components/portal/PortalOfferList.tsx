'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, FileText, Lock, Pencil, RefreshCw, Undo2 } from 'lucide-react';
import { reviseOfferAction, withdrawOfferAction } from '@/app/actions/sellerOfferActions';
import { usePortalLang } from '@/components/portal/PortalLangProvider';
import PortalStatusBadge from '@/components/portal/PortalStatusBadge';
import { OFFER_COPY, DASHBOARD_COPY } from '@/lib/portalCopy';
import { formatInr, formatDateTime, ABSENT } from '@/lib/format';
import type { SupplierOffer } from '@/services/sourcingService';

/**
 * The mill's own offers, and the lifecycle actions on them.
 *
 * The rule this list enforces is the same one the service enforces, so the two
 * cannot disagree: **edit a draft, or revise a submitted offer — never rewrite
 * one the desk has already seen.** A reviewed offer (selected / rejected) has no
 * actions at all; it is a verdict, not a draft.
 */
export default function PortalOfferList({ offers }: { offers: SupplierOffer[] }) {
  const { t } = usePortalLang();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function run(offerId: string, fn: () => Promise<{ ok: boolean; error?: string }>) {
    if (pending) return;
    setError(null);
    setBusyId(offerId);
    startTransition(async () => {
      const result = await fn();
      setBusyId(null);
      if (!result.ok) {
        const map: Record<string, { en: string; hi: string }> = {
          frozen_by_desk: OFFER_COPY.frozenByDesk,
          not_found: OFFER_COPY.failed,
          forbidden: OFFER_COPY.failed,
        };
        const copy = result.error ? map[result.error] : undefined;
        setError(copy ? t(copy.en, copy.hi) : result.error || t(OFFER_COPY.failed.en, OFFER_COPY.failed.hi));
        return;
      }
      router.refresh();
    });
  }

  if (offers.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-ss-line bg-white px-6 py-12 text-center">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-ss-light text-ss-muted">
          <FileText className="h-5 w-5" aria-hidden="true" />
        </span>
        <p className="mt-4 text-[0.95rem] font-bold text-ss-text">
          {t(OFFER_COPY.empty.en, OFFER_COPY.empty.hi)}
        </p>
        <p className="mx-auto mt-1.5 max-w-md text-[0.85rem] leading-relaxed text-ss-muted">
          {t(OFFER_COPY.emptyHint.en, OFFER_COPY.emptyHint.hi)}
        </p>
        <Link
          href="/dashboard/seller/matched"
          className="ss-tap mt-5 inline-flex items-center rounded-full bg-ss-orange px-5 py-2.5 text-[0.82rem] font-bold text-white transition-colors hover:bg-ss-orange-2"
        >
          {t(OFFER_COPY.requirement.en, OFFER_COPY.requirement.hi)}
        </Link>
      </div>
    );
  }

  return (
    <div>
      {error && (
        <p
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-[0.84rem] text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      <ul className="grid gap-3">
        {offers.map((offer) => {
          const isDraft = offer.status === 'draft';
          const isReviewed = offer.status === 'selected' || offer.status === 'rejected';
          const isWithdrawn = offer.status === 'withdrawn';
          const busy = busyId === offer.id;

          return (
            <li key={offer.id} className="rounded-2xl border border-ss-line bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ss-graphite text-white"
                    aria-hidden="true"
                  >
                    <FileText className="h-4.5 w-4.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="ss-tabular text-[0.92rem] font-bold leading-snug text-ss-text">
                      {offer.quoteRef}
                    </p>
                    <p className="ss-tabular mt-1 text-[0.78rem] text-ss-muted">
                      {offer.rfqReference ?? ABSENT}
                      {offer.items[0]?.productName ? <> · {offer.items[0].productName}</> : null}
                    </p>
                  </div>
                </div>

                <PortalStatusBadge status={offer.status} />
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-ss-line pt-3.5 sm:grid-cols-4">
                <Readout label={OFFER_COPY.quantity} value={`${offer.items.reduce((s, i) => s + i.quantityTons, 0)} MT`} />
                <Readout label={OFFER_COPY.subtotal} value={formatInr(offer.subtotalInr)} />
                <Readout label={OFFER_COPY.gstAmount} value={formatInr((offer.totalInr ?? 0) - (offer.subtotalInr ?? 0) - offer.freightInr)} />
                <Readout label={OFFER_COPY.landed} value={formatInr(offer.totalInr)} />
                <Readout label={OFFER_COPY.validity} value={offer.validUntil ?? ABSENT} />
                <Readout
                  label={OFFER_COPY.sentOn}
                  value={offer.submittedAt ? formatDateTime(offer.submittedAt) : ABSENT}
                />
                <Readout label={OFFER_COPY.rateBasis} value={offer.rateBasis === 'unit' ? t(OFFER_COPY.perUnit.en, OFFER_COPY.perUnit.hi) : t(OFFER_COPY.perMt.en, OFFER_COPY.perMt.hi)} />
              </dl>

              {/* The lifecycle rules, stated where the actions are. */}
              {isDraft && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Link
                    href={`/dashboard/seller/offers?edit=${encodeURIComponent(offer.id)}`}
                    className="ss-tap inline-flex items-center gap-1.5 rounded-full bg-ss-orange px-4 py-2 text-[0.8rem] font-bold text-white transition-colors hover:bg-ss-orange-2"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    {t(OFFER_COPY.editDraft.en, OFFER_COPY.editDraft.hi)}
                  </Link>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => run(offer.id, () => withdrawOfferAction(offer.id))}
                    className="ss-tap inline-flex items-center gap-1.5 rounded-full border border-ss-line bg-white px-4 py-2 text-[0.8rem] font-bold text-ss-muted transition-colors hover:border-rose-300 hover:text-rose-600 disabled:opacity-60"
                  >
                    <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {t(OFFER_COPY.withdraw.en, OFFER_COPY.withdraw.hi)}
                  </button>
                </div>
              )}

              {offer.status === 'submitted' && (
                <div className="mt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => run(offer.id, () => reviseOfferAction(offer.id))}
                      className="ss-tap inline-flex items-center gap-1.5 rounded-full bg-ss-orange px-4 py-2 text-[0.8rem] font-bold text-white transition-colors hover:bg-ss-orange-2 disabled:opacity-60"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      {t(OFFER_COPY.revise.en, OFFER_COPY.revise.hi)}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => run(offer.id, () => withdrawOfferAction(offer.id))}
                      className="ss-tap inline-flex items-center gap-1.5 rounded-full border border-ss-line bg-white px-4 py-2 text-[0.8rem] font-bold text-ss-muted transition-colors hover:border-rose-300 hover:text-rose-600 disabled:opacity-60"
                    >
                      <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t(OFFER_COPY.withdraw.en, OFFER_COPY.withdraw.hi)}
                    </button>
                  </div>
                  <p className="mt-2 flex items-start gap-2 text-[0.74rem] leading-relaxed text-ss-muted">
                    <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    {t(OFFER_COPY.freezeNote.en, OFFER_COPY.freezeNote.hi)}
                  </p>
                  <p className="mt-1.5 flex items-start gap-2 text-[0.74rem] leading-relaxed text-ss-muted">
                    <RefreshCw className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    {t(OFFER_COPY.reviseHint.en, OFFER_COPY.reviseHint.hi)}
                  </p>
                </div>
              )}

              {isReviewed && (
                <p className="mt-4 flex items-start gap-2 text-[0.74rem] leading-relaxed text-ss-muted">
                  <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                  {t(OFFER_COPY.frozenByDesk.en, OFFER_COPY.frozenByDesk.hi)}
                </p>
              )}

              {isWithdrawn && (
                <p className="mt-4 text-[0.74rem] leading-relaxed text-ss-muted">
                  {t(OFFER_COPY.withdrawnNote.en, OFFER_COPY.withdrawnNote.hi)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Readout({
  label,
  value,
}: {
  label: { en: string; hi: string };
  value: string;
}) {
  const { t } = usePortalLang();
  return (
    <div>
      <dt className="text-[0.66rem] font-bold uppercase tracking-wider text-ss-muted">
        {t(label.en, label.hi)}
      </dt>
      <dd className="ss-tabular mt-0.5 text-[0.84rem] font-semibold text-ss-text">{value}</dd>
    </div>
  );
}
