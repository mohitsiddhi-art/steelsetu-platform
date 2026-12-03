import type { SteelProduct } from '@/types/steel';
import { rankTrending } from '@/lib/storefront';
import FeaturedProducts from './FeaturedProducts';

/**
 * The **trending** strip.
 *
 * "Trending" here is a **deterministic ordering of data the catalogue already
 * has** — no view counters, no analytics, no schema change (see
 * `rankTrending` in `lib/storefront.ts`). The order is: in-stock → has a live
 * indicative rate → the desk marked it featured → verified supplier, with
 * recency of `stockUpdatedAt`, then depth of stock, as the tie-breakers and the
 * SKU as a final, total tie-break so the line-up is identical on every request.
 *
 * It reuses the featured card grid (with a rank chip) so the two strips cannot
 * drift apart, and it renders nothing when there is nothing to rank.
 */
export default function TrendingProducts({
  products,
  limit = 6,
}: {
  products: SteelProduct[];
  limit?: number;
}) {
  const ranked = rankTrending(products, limit);
  if (ranked.length === 0) return null;

  return (
    <FeaturedProducts
      products={ranked}
      headingId="trending-heading"
      eyebrow="Most dispatchable now"
      heading="Trending at the yard"
      blurb="Ranked on live signals only — in-stock allocation, an active indicative rate, desk verification, then how recently the stock was refreshed. The same catalogue data, ordered, never a bought position."
      showRank
      limit={limit}
    />
  );
}
