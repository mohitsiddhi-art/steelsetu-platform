import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import SiteFooter from '@/components/layout/SiteFooter';
import { ArrowLeft, Search } from 'lucide-react';

/** `instant = false` — the shared layout reads runtime data (see app/not-found.tsx). */
export const instant = false;

/**
 * 404 for `/brands/[slug]`.
 *
 * Reached when the slug is not in the mill directory. Points back at the index
 * rather than leaving the visitor with a dead end.
 */
export default function BrandNotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <Navbar />

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 py-20 text-center">
        <span className="font-mono text-5xl font-extrabold tracking-tight text-ss-orange">404</span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-white md:text-3xl">
          Brand not found
        </h1>
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-400">
          No mill or brand in the directory matches that link. The brand pages are a mill
          reference — browse the full directory to find the one you were after.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/brands"
            className="inline-flex items-center gap-2 rounded-full bg-ss-orange px-5 py-2.5 text-sm font-semibold text-slate-950 transition-opacity hover:opacity-90"
          >
            <ArrowLeft className="h-4 w-4" />
            All brands
          </Link>
          <Link
            href="/search"
            className="inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-500"
          >
            <Search className="h-4 w-4" />
            Search
          </Link>
        </div>

        <p className="mt-10 text-xs leading-relaxed text-slate-500">
          Steelsetu is an independent marketplace — brand names are shown as a mill reference, with
          no dealership or channel-partner claim.
        </p>
      </main>

      <SiteFooter tone="dark" />
    </div>
  );
}
