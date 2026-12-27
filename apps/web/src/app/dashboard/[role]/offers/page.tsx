import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getCurrentProfile } from '@/services/userService';
import { getMatchedRequirements, getMyOffers } from '@/services/sourcingService';
import PortalSectionHeader from '@/components/portal/PortalSectionHeader';
import PortalOfferForm from '@/components/portal/PortalOfferForm';
import PortalOfferList from '@/components/portal/PortalOfferList';
import PortalSellerOnlyNotice from '@/components/portal/PortalSellerOnlyNotice';

/**
 * `/dashboard/[role]/offers` — the mill's own offers (Phase C).
 *
 * Two query params drive the form, and both are resolved **server-side**:
 *   * `?distribution=<id>` — prepare an offer against a routed requirement;
 *     the id must appear in this mill's own anonymised inbox, so an id that is
 *     not routed to the caller simply yields no form;
 *   * `?edit=<offerId>` — edit a **draft**; a non-draft id yields no form, and
 *     the list explains the freeze.
 *
 * Neither param is trusted for anything: the service re-derives the mill from
 * the session and re-checks the requirement before any write.
 */
export const instant = false;

export default async function OffersPage({
  params,
  searchParams,
}: {
  params: Promise<{ role: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();

  const { role: roleParam } = await params;
  const query = await searchParams;

  const profile = await getCurrentProfile();
  if (!profile) {
    redirect('/user-login?next=/dashboard');
  }

  const role = profile.role === 'seller' ? 'seller' : 'buyer';
  if (roleParam !== 'seller' || role !== 'seller') {
    return <PortalSellerOnlyNotice role={role} />;
  }

  const [requirements, offers] = await Promise.all([getMatchedRequirements(), getMyOffers()]);

  const first = (v: string | string[] | undefined) =>
    typeof v === 'string' && v.trim() ? v.trim() : null;

  const distributionParam = first(query.distribution);
  const editParam = first(query.edit);

  const editing = editParam ? offers.find((o) => o.id === editParam && o.status === 'draft') ?? null : null;

  const requirementId = distributionParam ?? editing?.distributionId ?? null;
  const requirement = requirementId
    ? requirements.find((r) => r.distributionId === requirementId) ?? null
    : null;

  // The form appears only for something the mill may actually act on: a routed
  // requirement, or its own draft.
  const showForm = Boolean(requirement) || Boolean(editing);

  return (
    <div className="ss-container py-8 sm:py-10">
      <PortalSectionHeader section="offers" role="seller" />

      {showForm && (
        <section className="mt-6">
          <PortalOfferForm requirement={editing ? null : requirement} offer={editing} />
        </section>
      )}

      <section className="mt-8">
        <h2 className="ss-h2 mb-4 text-lg text-ss-text">Your offers</h2>
        <PortalOfferList offers={offers} />
      </section>
    </div>
  );
}
