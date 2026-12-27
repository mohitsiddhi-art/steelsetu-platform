'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { CheckCheck, Eye, Target } from 'lucide-react';
import { markRequirementViewedAction } from '@/app/actions/sellerOfferActions';
import { usePortalLang } from '@/components/portal/PortalLangProvider';
import PortalStatusBadge from '@/components/portal/PortalStatusBadge';
import { MATCHED_COPY, DASHBOARD_COPY } from '@/lib/portalCopy';
import { formatDateTime, formatTons, ABSENT } from '@/lib/format';
import type { MatchedRequirement } from '@/services/sourcingService';

/**
 * The seller's requirement inbox.
 *
 * Everything rendered here comes from `supplier_matched_requirements()` — the
 * projection that cannot return a buyer's name, company, GSTIN or contact. The
 * `MatchedRequirement` type has no such fields either, so a future edit cannot
 * render one by accident.
 *
 * Two views: the default is what still needs quoting (routed but unanswered),
 * and the second shows everything that was ever routed, including the ones this
 * mill already answered or stepped away from.
 */
export default function PortalMatchedRfqList({
  requirements,
  hasMembership,
}: {
  requirements: MatchedRequirement[];
  hasMembership: boolean;
}) {
  const { t } = usePortalLang();
  const [showAll, setShowAll] = useState(false);
  const [pending, startTransition] = useTransition();
  const [seen, setSeen] = useState<Record<string, boolean>>({});

  const openStatus = (r: MatchedRequirement) =>
    r.distributionStatus === 'sent' || r.distributionStatus === 'viewed';

  const visible = showAll ? requirements : requirements.filter(openStatus);
  const openCount = requirements.filter(openStatus).length;

  function markSeen(distributionId: string) {
    setSeen((prev) => ({ ...prev, [distributionId]: true }));
    startTransition(async () => {
      await markRequirementViewedAction(distributionId);
    });
  }

  return (
    <div>
      {/* The filter is a view switch, not a submit — and it says how many are
          actually waiting, so the default tab is never a mystery. */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setShowAll(false)}
          aria-pressed={!showAll}
          className={`ss-tap rounded-full px-3.5 py-2 text-[0.78rem] font-bold transition-colors ${
            !showAll
              ? 'bg-ss-blue text-white'
              : 'border border-ss-line bg-white text-ss-muted hover:text-ss-text'
          }`}
        >
          {t(MATCHED_COPY.filterOpen.en, MATCHED_COPY.filterOpen.hi)}
          {openCount > 0 && <span className="ss-tabular ml-1.5">({openCount})</span>}
        </button>
        <button
          type="button"
          onClick={() => setShowAll(true)}
          aria-pressed={showAll}
          className={`ss-tap rounded-full px-3.5 py-2 text-[0.78rem] font-bold transition-colors ${
            showAll
              ? 'bg-ss-blue text-white'
              : 'border border-ss-line bg-white text-ss-muted hover:text-ss-text'
          }`}
        >
          {t(MATCHED_COPY.filterAll.en, MATCHED_COPY.filterAll.hi)}
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-ss-line bg-white px-6 py-12 text-center">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-ss-light text-ss-muted">
            <Target className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-4 text-[0.95rem] font-bold text-ss-text">
            {t(
              hasMembership ? MATCHED_COPY.empty.en : MATCHED_COPY.notLinked.en,
              hasMembership ? MATCHED_COPY.empty.hi : MATCHED_COPY.notLinked.hi
            )}
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-[0.85rem] leading-relaxed text-ss-muted">
            {t(
              hasMembership ? MATCHED_COPY.emptyHint.en : MATCHED_COPY.notLinkedHint.en,
              hasMembership ? MATCHED_COPY.emptyHint.hi : MATCHED_COPY.notLinkedHint.hi
            )}
          </p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {visible.map((r) => {
            const wasSeen = seen[r.distributionId];
            const status = wasSeen && r.distributionStatus === 'sent' ? 'viewed' : r.distributionStatus;

            return (
              <li
                key={r.distributionId}
                className="rounded-2xl border border-ss-line bg-white p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ss-graphite text-white"
                      aria-hidden="true"
                    >
                      <Target className="h-4.5 w-4.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[0.92rem] font-bold leading-snug text-ss-text">
                        {r.productName || t(MATCHED_COPY.category.en, MATCHED_COPY.category.hi)}
                      </p>
                      <p className="ss-tabular mt-1 text-[0.78rem] text-ss-muted">
                        {t(DASHBOARD_COPY.reference.en, DASHBOARD_COPY.reference.hi)}:{' '}
                        <strong className="text-ss-text">{r.rfqReference}</strong>
                      </p>
                    </div>
                  </div>

                  <PortalStatusBadge status={status} />
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-ss-line pt-3.5 sm:grid-cols-4">
                  <Readout label={MATCHED_COPY.quantity} value={r.quantityTons !== null ? `${formatTons(r.quantityTons)} MT` : ABSENT} />
                  <Readout label={MATCHED_COPY.grade} value={r.grade ?? ABSENT} />
                  <Readout label={MATCHED_COPY.size} value={r.sizeMm !== null ? `${r.sizeMm} mm` : ABSENT} />
                  <Readout label={MATCHED_COPY.deliveringTo} value={r.deliveryPincode ?? ABSENT} />
                  <Readout label={MATCHED_COPY.spec} value={r.spec ?? ABSENT} />
                  <Readout label={MATCHED_COPY.category} value={r.category ?? ABSENT} />
                  <Readout label={MATCHED_COPY.deliveryWindow} value={r.deliveryWindow ?? ABSENT} />
                  <Readout label={MATCHED_COPY.raisedOn} value={r.raisedOn ? formatDateTime(r.raisedOn) : ABSENT} />
                </dl>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Link
                    href={`/dashboard/seller/offers?distribution=${encodeURIComponent(r.distributionId)}`}
                    className="ss-tap inline-flex items-center gap-1.5 rounded-full bg-ss-orange px-4 py-2 text-[0.8rem] font-bold text-white transition-colors hover:bg-ss-orange-2"
                  >
                    {t(MATCHED_COPY.answer.en, MATCHED_COPY.answer.hi)}
                  </Link>

                  {r.distributionStatus === 'sent' && !wasSeen && (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => markSeen(r.distributionId)}
                      className="ss-tap inline-flex items-center gap-1.5 rounded-full border border-ss-line bg-white px-4 py-2 text-[0.8rem] font-bold text-ss-muted transition-colors hover:border-ss-blue hover:text-ss-blue disabled:opacity-60"
                    >
                      {pending ? (
                        <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {t(MATCHED_COPY.markSeen.en, MATCHED_COPY.markSeen.hi)}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Saying why a field is absent stops it reading as a broken card. */}
      <p className="mt-4 rounded-lg bg-ss-light px-3.5 py-3 text-[0.76rem] leading-relaxed text-ss-muted">
        {t(MATCHED_COPY.anonymity.en, MATCHED_COPY.anonymity.hi)}
      </p>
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
