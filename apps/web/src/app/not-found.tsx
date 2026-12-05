import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import SiteFooter from '@/components/layout/SiteFooter';
import { ArrowLeft, Search } from 'lucide-react';

/**
 * Root 404.
 *
 * `instant = false` because the shared layout (and Navbar) reads runtime data —
 * without it this route is prerendered and the build fails on the dynamic read.
 */
export const instant = false;

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <Navbar />

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 py-20 text-center">
        <span className="font-mono text-5xl font-extrabold tracking-tight text-ss-orange">404</span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-white md:text-3xl">
          This page could not be found
        </h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-400">
          The link may be broken, or the page may have moved. Try the catalogue or search for a
          product by name, SKU or grade.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/products"
            className="inline-flex items-center gap-2 rounded-full bg-ss-orange px-5 py-2.5 text-sm font-semibold text-slate-950 transition-opacity hover:opacity-90"
          >
            <ArrowLeft className="h-4 w-4" />
            Browse the catalogue
          </Link>
          <Link
            href="/search"
            className="inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-500"
          >
            <Search className="h-4 w-4" />
            Search
          </Link>
        </div>

        <p className="mt-10 text-xs text-slate-500">
          Need a specific item? WhatsApp +91 98830 51500 and the trade desk will help.
        </p>
      </main>

      <SiteFooter tone="dark" />
    </div>
  );
}
