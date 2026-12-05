import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import SiteFooter from '@/components/layout/SiteFooter';
import { ArrowLeft, MessageCircle, Search } from 'lucide-react';

/** `instant = false` — the shared layout reads runtime data (see app/not-found.tsx). */
export const instant = false;

/**
 * 404 for `/products/[id]`.
 *
 * Reached when the term is neither a known slug, SKU, nor row id. The copy
 * names all three forms the route accepts so a mistyped link is easy to spot.
 */
export default function ProductNotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <Navbar />

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 py-20 text-center">
        <span className="font-mono text-5xl font-extrabold tracking-tight text-ss-orange">404</span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-white md:text-3xl">
          Product not found
        </h1>
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-400">
          No catalogue item matches that link. Product pages open from a slug
          (<span className="font-mono text-slate-300">/products/gc-sheet</span>), a SKU
          (<span className="font-mono text-slate-300">/products/PRD-001</span>) or an item id — check
          the address, or find the item in the catalogue.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/products"
            className="inline-flex items-center gap-2 rounded-full bg-ss-orange px-5 py-2.5 text-sm font-semibold text-slate-950 transition-opacity hover:opacity-90"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to catalogue
          </Link>
          <Link
            href="/search"
            className="inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-500"
          >
            <Search className="h-4 w-4" />
            Search the catalogue
          </Link>
        </div>

        <a
          href="https://wa.me/919883051500"
          className="mt-8 inline-flex items-center gap-2 rounded-full border border-emerald-700/50 bg-emerald-950/40 px-5 py-2.5 text-sm font-semibold text-emerald-300 transition-colors hover:border-emerald-600"
        >
          <MessageCircle className="h-4 w-4" />
          Ask the trade desk on WhatsApp
        </a>

        <p className="mt-8 text-xs leading-relaxed text-slate-500">
          Rates shown anywhere on Steelsetu are indicative and exclude GST and freight.
        </p>
      </main>

      <SiteFooter tone="dark" />
    </div>
  );
}
