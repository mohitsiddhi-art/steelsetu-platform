import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import MarketingHeader from '@/components/layout/MarketingHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import Reveal from '@/components/marketing/Reveal';
import { getSuppliers } from '@/services/platformService';
import { Building2, Store, ShieldCheck } from 'lucide-react';
import SuppliersDirectoryClient from '@/components/crm/SuppliersDirectoryClient';

export const metadata: Metadata = {
  title: 'Verified Burrabazar Stockists, Wholesalers & Dealers Directory',
  description: 'Steel trade directory: stockists, wholesale traders, dealers and Burrabazar mandi brokers, with the verification scope stated on every listing. Grievances go to the trust desk.',
  alternates: { canonical: '/suppliers' },
};

/**
 * The directory is live data read from Supabase, so this route must render at
 * request time.
 *
 * It previously did not, and the consequence was silent: during static
 * prerender Next aborts a `fetch()` once the prerender completes, so
 * `getSuppliers()` caught that abort, returned `[]`, and the build shipped a
 * page with **no suppliers at all** — a broken directory rather than a slow one.
 * `instant = false` opts the route out of prerendering, and `connection()` in
 * the loader (the component that actually fetches) keeps that fetch in the
 * request phase, which is the same pattern `/products` uses for live rates.
 */
export const instant = false;

async function SuppliersDirectoryLoader() {
  await connection();
  const suppliers = await getSuppliers();
  return <SuppliersDirectoryClient initialSuppliers={suppliers} />;
}

export default async function SuppliersPage() {
  return (
    <div data-layer="marketing" className="relative min-h-screen ss-industrial-grid text-slate-100">
      <MarketingHeader />

      <main className="ss-aurora pt-32 pb-24">
        <div className="ss-container max-w-7xl">
          <Reveal className="max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-950/80 border border-blue-800/85 text-blue-300 text-xs font-mono mb-4">
              <Store className="w-3.5 h-3.5 text-blue-400" /> Trade Intermediaries &amp; Stockists Directory
            </div>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white font-display">
              Verified Burrabazar Stockists &amp; Wholesalers
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-300">
              Every listing is a trade intermediary Steelsetu works with. Verification here means the
              entity&apos;s details, including its GSTIN, are on record with the desk — it is not an
              audit of their commercial conduct. Filter by trade type below; grievances go to the
              trust desk at the foot of this page.
            </p>
          </Reveal>

          <div className="mt-12">
            <Suspense fallback={<div className="p-8 text-center text-slate-400 font-mono">Loading trade intermediaries directory...</div>}>
              <SuppliersDirectoryLoader />
            </Suspense>
          </div>
        </div>
      </main>

      <SiteFooter tone="dark" />
    </div>
  );
}
