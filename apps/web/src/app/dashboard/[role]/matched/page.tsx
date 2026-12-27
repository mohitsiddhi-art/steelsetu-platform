import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getCurrentProfile } from '@/services/userService';
import { getMatchedRequirements, getMySupplierIds } from '@/services/sourcingService';
import PortalSectionHeader from '@/components/portal/PortalSectionHeader';
import PortalMatchedRfqList from '@/components/portal/PortalMatchedRfqList';
import PortalSellerOnlyNotice from '@/components/portal/PortalSellerOnlyNotice';

/**
 * `/dashboard/[role]/matched` — the seller's requirement inbox (Phase C).
 *
 * The row set comes from `supplier_matched_requirements()`, which is scoped to
 * the caller's own `supplier_accounts` membership and cannot project the buyer's
 * identity. This page never reads `rfq_inquiries`.
 *
 * A buyer sees a notice rather than a redirect: the role layout above already
 * sends a mismatched URL to the account's own tree, so `buyer` reaching here
 * means it *is* their tree — and a section they have no rows for should explain
 * itself instead of bouncing them in a circle.
 */
export const instant = false;

export default async function MatchedRfqsPage({
  params,
}: {
  params: Promise<{ role: string }>;
}) {
  await connection();

  const { role: roleParam } = await params;
  const profile = await getCurrentProfile();
  if (!profile) {
    redirect('/user-login?next=/dashboard');
  }

  const role = profile.role === 'seller' ? 'seller' : 'buyer';
  if (roleParam !== 'seller' || role !== 'seller') {
    return <PortalSellerOnlyNotice role={role} />;
  }

  const [requirements, supplierIds] = await Promise.all([
    getMatchedRequirements(),
    getMySupplierIds(),
  ]);

  return (
    <div className="ss-container py-8 sm:py-10">
      <PortalSectionHeader section="matched" role="seller" />

      <section className="mt-6">
        <PortalMatchedRfqList
          requirements={requirements}
          hasMembership={supplierIds.length > 0}
        />
      </section>
    </div>
  );
}
