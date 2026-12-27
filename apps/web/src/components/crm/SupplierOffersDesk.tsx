'use client';

import { useState } from 'react';
import RfqRoutingPanel from '@/components/crm/RfqRoutingPanel';
import SupplierOfferComparison from '@/components/crm/SupplierOfferComparison';
import type { DeskOffer, DeskRfq } from '@/services/deskSourcingService';

interface PickableSupplier {
  id: string;
  name: string;
  supplierType?: string;
}

/**
 * The staff marketplace surface (Phase C Batch 3), rendered inside `/trade-desk`
 * for a verified staff session only.
 *
 * Three jobs, in the order the desk does them:
 *   1. **route** a buyer requirement to one or more mills;
 *   2. **compare** the confidential offers that come back, cheapest landed first;
 *   3. **award** one, then reprice it into the existing buyer-facing quote flow.
 *
 * The two panels share the requirement filter, so choosing a requirement up top
 * scopes the comparison below — the desk works one requirement at a time.
 */
export default function SupplierOffersDesk({
  rfqs,
  offers,
  suppliers,
}: {
  rfqs: DeskRfq[];
  offers: DeskOffer[];
  suppliers: PickableSupplier[];
}) {
  const [selectedRfqId, setSelectedRfqId] = useState<string | null>(null);

  return (
    <section aria-labelledby="ss-desk-marketplace" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="ss-desk-marketplace" className="text-base font-bold text-white">
            Marketplace — requirements and confidential offers
          </h2>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-400">
            The desk mediates every marketplace RFQ: a buyer&apos;s requirement is routed to mills,
            their offers stay confidential here, and the buyer only ever receives a repriced quote
            with no mill named. A mill&apos;s identity is visible on this page and nowhere a buyer can
            reach.
          </p>
        </div>
      </div>

      <RfqRoutingPanel rfqs={rfqs} suppliers={suppliers} />

      <SupplierOfferComparison
        offers={offers}
        rfqs={rfqs}
        selectedRfqId={selectedRfqId}
        onSelectRfq={setSelectedRfqId}
      />
    </section>
  );
}
