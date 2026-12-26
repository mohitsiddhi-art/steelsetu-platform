import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import Link from 'next/link';
import { getCurrentProfile } from '@/services/userService';
import { getMyQuotes } from '@/services/quoteService';
import QuoteComparison from '@/components/quotes/QuoteComparison';
import { ClipboardList, ShoppingBag } from 'lucide-react';

/**
 * `/dashboard/[role]/quotes` — My Quotations.
 *
 * Reads only the buyer's own quotes (owner RLS), with their locked lines, and
 * renders the side-by-side comparison. Nothing is recomputed on read.
 */

export const instant = false;

export default async function QuotesPage({
  params,
}: {
  params: Promise<{ role: string }>;
}) {
  // Reads the session cookie and the RLS-scoped rows, so it is request-time.
  await connection();

  const { role: roleParam } = await params;
  const profile = await getCurrentProfile();
  if (!profile) redirect('/user-login?next=/dashboard');

  // The layout already validated the segment; using it keeps "My orders" in
  // this role's tree instead of always pointing at the buyer's.
  const role = roleParam === 'seller' ? 'seller' : 'buyer';

  const quotes = await getMyQuotes();

  return (
    <div className="ss-container py-8 sm:py-10">
      <header>
        <div className="inline-flex items-center gap-2 rounded-full border border-ss-line bg-white px-3 py-1 text-[11px] font-semibold text-ss-blue">
          <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" /> Module 2 · Quotations
        </div>
        <h1 className="ss-h2 mt-3 text-xl text-ss-text sm:text-2xl">My quotations</h1>
        <p className="mt-2 max-w-2xl text-[0.85rem] text-ss-muted">
          Every private quote the desk has issued to you, compared field by field. Rates are the locked figures from
          each quotation. Place an order on any valid quote — the desk then confirms stock and dispatch.
        </p>
      </header>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href={`/dashboard/${role}/orders`}
          className="ss-tap inline-flex items-center gap-2 rounded-xl border border-ss-line bg-white px-4 py-2.5 text-[0.8rem] font-bold text-ss-text hover:border-ss-blue hover:text-ss-blue"
        >
          <ShoppingBag className="h-4 w-4" aria-hidden="true" /> My orders
        </Link>
        <Link
          href="/rfq"
          className="ss-tap inline-flex items-center gap-2 rounded-xl border border-ss-line bg-white px-4 py-2.5 text-[0.8rem] font-bold text-ss-text hover:border-ss-blue hover:text-ss-blue"
        >
          Post a requirement
        </Link>
      </div>

      <section className="mt-8">
        <QuoteComparison quotes={quotes} />
      </section>
    </div>
  );
}
