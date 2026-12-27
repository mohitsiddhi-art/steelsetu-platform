'use client';

import Link from 'next/link';
import { Lock, Store } from 'lucide-react';
import { usePortalLang } from '@/components/portal/PortalLangProvider';
import { SELLER_ONLY_COPY } from '@/lib/portalCopy';

/**
 * What a buyer sees on a seller-only page.
 *
 * A buyer has no mill, so there is no requirement routed to them and no offer
 * to make. The two failure modes to avoid are a redirect loop (bouncing between
 * role trees) and an empty table that looks like a bug — this is neither: it
 * says what the page is, and offers the two places a buyer actually wants.
 */
export default function PortalSellerOnlyNotice({ role }: { role: 'buyer' | 'seller' }) {
  const { t } = usePortalLang();

  return (
    <div className="ss-container py-8 sm:py-10">
      <div className="mx-auto max-w-2xl rounded-2xl border border-ss-line bg-white p-6 text-center sm:p-8">
        <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-ss-light text-ss-muted">
          <Store className="h-5 w-5" aria-hidden="true" />
        </span>

        <h1 className="ss-h2 mt-4 text-xl text-ss-text sm:text-2xl">
          {t(SELLER_ONLY_COPY.title.en, SELLER_ONLY_COPY.title.hi)}
        </h1>

        <p className="mx-auto mt-3 max-w-xl text-[0.88rem] leading-relaxed text-ss-muted">
          {t(SELLER_ONLY_COPY.body.en, SELLER_ONLY_COPY.body.hi)}
        </p>

        <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-ss-light px-3 py-1.5 text-[0.72rem] font-bold uppercase tracking-wide text-ss-muted">
          <Lock className="h-3 w-3" aria-hidden="true" />
          {role === 'buyer' ? 'Buyer account' : 'Seller account'}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Link
            href="/dashboard/buyer/quotes"
            className="ss-tap inline-flex items-center rounded-full bg-ss-orange px-5 py-2.5 text-[0.82rem] font-bold text-white transition-colors hover:bg-ss-orange-2"
          >
            {t(SELLER_ONLY_COPY.toQuotes.en, SELLER_ONLY_COPY.toQuotes.hi)}
          </Link>
          <Link
            href="/dashboard/buyer"
            className="ss-tap inline-flex items-center rounded-full border border-ss-line bg-white px-5 py-2.5 text-[0.82rem] font-bold text-ss-text transition-colors hover:border-ss-blue hover:text-ss-blue"
          >
            {t(SELLER_ONLY_COPY.toDashboard.en, SELLER_ONLY_COPY.toDashboard.hi)}
          </Link>
        </div>
      </div>
    </div>
  );
}
