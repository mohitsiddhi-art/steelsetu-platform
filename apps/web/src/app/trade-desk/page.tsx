import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import Navbar from '@/components/layout/Navbar';
import TradeDeskCrmClient from '@/components/crm/TradeDeskCrmClient';
import QuoteBuilder, { type BuilderPrefill } from '@/components/crm/QuoteBuilder';
import SupplierOffersDesk from '@/components/crm/SupplierOffersDesk';
import QuotePipeline from '@/components/crm/QuotePipeline';
import QuoteFollowUps, { type FollowUpQuoteOption } from '@/components/crm/QuoteFollowUps';
import OrderControl from '@/components/crm/OrderControl';
import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import { getAllRfqs } from '@/services/rfqService';
import { getStaffIdentity, isSignedIn } from '@/services/authService';
import { getCurrentProfile } from '@/services/userService';
import { getSuppliers } from '@/services/platformService';
import { getStaffOrders } from '@/services/orderService';
import { getStaffQuotes } from '@/services/quoteService';
import { getDeskOffers, getDeskRfqs, getOfferForAward } from '@/services/deskSourcingService';
import { getDeskFollowUps, getQuoteTimelines } from '@/services/deskFollowUpService';

export const instant = false;

export default async function TradeDeskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Reads the session cookie (profile + staff claim), so it is request-time.
  await connection();

  const query = await searchParams;

  const staff = await getStaffIdentity();

  // Duplicated guard — the proxy already checks this, and this copy fails
  // closed if the matcher is ever edited or bypassed. Two audiences:
  //   * staff — the inquiry ledger, quote builder and order control;
  //   * any signed-in merchant — their own tenant's ERP (the first visit
  //     bootstraps it). The database, not this page, decides what they see:
  //     `is_merchant_member()` scopes every ERP table to their own merchant.
  if (!staff && !(await isSignedIn())) {
    redirect('/user-login?next=/trade-desk');
  }

  // The dashboard this page belongs to depends on who is signed in: a seller's
  // marketplace half is the Seller Centre, a buyer's is the Buyer Centre. The
  // back-link used to say "Seller Centre" to everyone.
  const profile = staff ? null : await getCurrentProfile();
  const homeRole: 'buyer' | 'seller' = profile?.role === 'seller' ? 'seller' : 'buyer';

  let initialRfqs: any[] = [];
  try {
    initialRfqs = await getAllRfqs();
  } catch (err) {
    console.error('Failed to load RFQs in TradeDesk server component:', err);
    initialRfqs = [];
  }

  // The supplier picker is only needed for the staff quote builder, and
  // `suppliers` is a public-read directory.
  const suppliers = staff
    ? (await getSuppliers()).map((s) => ({
        id: s.id,
        name: s.name,
        // Carried so the desk can group mills apart from trade intermediaries
        // instead of showing one undifferentiated list.
        supplierType: s.supplierType,
      }))
    : [];

  const orders = staff ? await getStaffOrders() : [];

  // The quotation pipeline (Phase B): staff-only, and empty for anyone else.
  const staffQuotes = staff ? await getStaffQuotes() : [];

  // Phase C Batch 3: the marketplace half of the desk — requirements, routing and
  // the confidential offers comparison. Staff-only, and the database agrees.
  const deskRfqs = staff ? await getDeskRfqs() : [];
  const deskOffers = staff ? await getDeskOffers() : [];

  // The CRM tracker. The trail is appended by a trigger rather than by this page,
  // so these two reads are the only work: follow-ups to chase, and the round trip
  // per quotation for the pipeline's expandable history.
  const followUps = staff ? await getDeskFollowUps() : [];
  const timelines = staff
    ? await getQuoteTimelines(staffQuotes.map((q) => q.id))
    : {};

  // The quotations a follow-up may be logged against, and the ones the panel
  // checks for the "needs action but nobody owns it" gap.
  const followUpQuotes: FollowUpQuoteOption[] = staffQuotes.map((q) => ({
    id: q.id,
    quoteRef: q.quoteRef,
    buyerLabel: q.buyerCompany || q.buyerName || 'Buyer',
    status: q.status,
    issuedAt: q.issuedAt,
    updatedAt: q.updatedAt,
    validUntil: q.validUntil,
  }));

  /**
   * The award handoff. `?award=<offerId>` opens the builder prefilled from that
   * confidential offer — with the mill's **rate left out**, because the desk
   * reprices before a buyer sees anything.
   *
   * The id is resolved server-side through `getOfferForAward`, so an id that
   * names nothing (or that the caller cannot read) simply yields no prefill
   * rather than a forged one.
   */
  const awardId = typeof query.award === 'string' && query.award.trim() ? query.award.trim() : null;
  let prefill: BuilderPrefill | null = null;

  if (staff && awardId) {
    const offer = await getOfferForAward(awardId);
    if (offer && offer.status !== 'rejected' && offer.status !== 'withdrawn') {
      const refFromRfq = deskRfqs.find((r) => r.id === offer.rfqId);
      prefill = {
        rfqReference: offer.rfqReference ?? refFromRfq?.referenceId ?? '',
        sourceSupplierQuoteId: offer.id,
        validUntil: offer.validUntil,
        // No rate: `ratePerTonInr` is not carried at all.
        lines: offer.items.map((i) => ({
          productName: i.productName ?? '',
          sku: i.sku,
          grade: i.grade,
          quantityTons: i.quantityTons ?? 1,
          leadTimeDays: i.leadTimeDays,
        })),
      };
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <Navbar />

      <div className="mx-auto w-full max-w-7xl space-y-8 px-6 pt-8">
        {staff ? (
          <>
            <QuoteBuilder rfqs={initialRfqs} suppliers={suppliers} prefill={prefill} />
            <SupplierOffersDesk rfqs={deskRfqs} offers={deskOffers} suppliers={suppliers} />
            {/* `nowIso` comes from the server so age/expiry are computed once and
                agree on both sides of hydration. */}
            <QuotePipeline
              quotes={staffQuotes}
              nowIso={new Date().toISOString()}
              timelines={timelines}
            />
            {/* Placed straight after the pipeline: the pipeline says where a
                quotation is, this says who is going to do something about it. */}
            <QuoteFollowUps
              followUps={followUps}
              quotes={followUpQuotes}
              nowIso={new Date().toISOString()}
              currentUserId={staff?.id ?? null}
            />
            <OrderControl orders={orders} />
          </>
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
            <h2 className="text-sm font-bold text-white">RFQ quote builder — staff only</h2>
            <p className="mt-1 text-xs text-slate-400">
              Building and sending private quote links requires a staff session
              (<span className="font-mono">app_metadata.staff = true</span>), and the database refuses the write for
              anyone else. Your own merchant ERP — pipeline, khata, documents, stock and settings — is below and is
              scoped to your account alone.
            </p>
            {/* The other half of the dual-layer clarity: this page is the PRIVATE
                workspace, so it links back to the marketplace half. */}
            <Link
              href={`/dashboard/${homeRole}`}
              className="ss-tap mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {homeRole === 'seller' ? 'Back to your Seller Centre' : 'Back to your dashboard'}
            </Link>
          </div>
        )}
      </div>

      <TradeDeskCrmClient initialRfqs={initialRfqs} isStaff={staff !== null} />
    </div>
  );
}
