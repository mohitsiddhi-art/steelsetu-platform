import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import {
  ArrowRight,
  Building2,
  Calculator,
  Factory,
  Package,
  Search,
  Users,
  Wrench,
} from 'lucide-react';
import MarketingHeader from '@/components/layout/MarketingHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import Reveal from '@/components/marketing/Reveal';
import { getProducts, CATEGORY_LABELS } from '@/services/catalogService';
import { getBrands, getSuppliers, getCommunityGroups } from '@/services/platformService';
import {
  buildSearchIndex,
  countByType,
  groupResults,
  searchEntries,
  SEARCH_TYPE_LABELS,
  type SearchEntryType,
} from '@/lib/searchIndex';

export const metadata: Metadata = {
  title: 'Search — products, tools, suppliers, brands & community',
  description:
    'One search across the Steelsetu catalogue, roofing accessories, the calculator suite, the supplier and brand directory, and the community hubs.',
  alternates: { canonical: '/search' },
  // A search-results URL is a thin, infinitely-permutable duplicate of the
  // catalogue, so it is deliberately kept out of the index (and out of the
  // sitemap) while still being crawlable and followable.
  robots: { index: false, follow: true },
};

/**
 * Search reads live catalogue and directory rows, so the page must be rendered
 * per request: a prerendered result list would be a stale snapshot and the
 * `connection()` marker keeps the App Router from ever trying.
 */
export const instant = false;

/** A query is user input; keep it short enough to be harmless. */
const MAX_QUERY_LENGTH = 120;

const GROUP_ICONS: Record<SearchEntryType, typeof Package> = {
  product: Package,
  accessory: Wrench,
  tool: Calculator,
  supplier: Building2,
  brand: Factory,
  community: Users,
};

interface SearchPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Somewhere to go when there is nothing to show yet. */
const BROWSE_LINKS = [
  { href: '/products', label: 'Catalogue' },
  { href: '/suppliers', label: 'Suppliers' },
  { href: '/brands', label: 'Brands' },
  { href: '/calculators', label: 'Calculators' },
  { href: '/tools/bill-generator', label: 'Bill Generator' },
  { href: '/community', label: 'Community' },
];

const EXAMPLE_QUERIES = ['GI sheet', 'TMT Fe 500D', 'PPGL coil', 'SDS screws', 'weight calculator'];

export default async function SearchPage({ searchParams }: SearchPageProps) {
  await connection();

  const params = await searchParams;
  const raw = params.q;
  const query = (Array.isArray(raw) ? raw[0] : raw ?? '').slice(0, MAX_QUERY_LENGTH).trim();

  // Public, anon-readable families only — the same calls the storefront pages
  // make. Nothing staff-scoped is reachable from here.
  const [products, suppliers, brands, communityGroups] = await Promise.all([
    getProducts({}).catch(() => []),
    getSuppliers().catch(() => []),
    getBrands().catch(() => []),
    getCommunityGroups().catch(() => []),
  ]);

  const index = buildSearchIndex({
    products,
    suppliers,
    brands,
    communityGroups,
    categoryLabels: CATEGORY_LABELS,
  });

  const results = searchEntries(index, query);
  const groups = groupResults(results);
  const counts = countByType(results);
  const total = results.length;

  return (
    <div data-layer="marketing" className="relative min-h-screen ss-industrial-grid text-slate-100">
      <MarketingHeader />

      <main className="ss-aurora pt-36 pb-24 md:pt-40">
        <section className="ss-container">
          <Reveal className="mx-auto max-w-3xl text-center">
            <p className="ss-eyebrow text-ss-orange">Universal Search</p>
            <h1 className="ss-h1 mt-4 text-4xl leading-[1.05] text-white sm:text-5xl">
              Search <span className="ss-text-forge">Steelsetu</span>
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-[0.98rem] leading-relaxed text-slate-300">
              One box for the whole desk — catalogue products, roofing accessories, the ten
              calculators and the bill generator, plus the supplier, brand and community
              directories.
            </p>

            {/*
              A plain GET form on purpose: it works with JavaScript disabled or
              still loading. `/search` is the universal door —
              `/products?q=…` remains the catalogue-scoped one, and is offered
              again below every result list.
            */}
            <form action="/search" method="get" role="search" className="mt-9">
              <label htmlFor="ss-search-input" className="ss-sr-only">
                Search products, tools, suppliers, brands and community hubs
              </label>
              <div className="relative">
                <input
                  id="ss-search-input"
                  type="search"
                  name="q"
                  autoComplete="off"
                  defaultValue={query}
                  placeholder="GI sheet, TMT Fe 500D, PPGL coil, SDS screws, weight calculator…"
                  className="h-14 w-full rounded-2xl border border-white/15 bg-slate-900/90 pl-12 pr-32 text-[0.95rem] text-white placeholder-slate-400 backdrop-blur-xl focus:border-ss-orange focus:outline-none"
                />
                <Search
                  className="pointer-events-none absolute left-4 top-4 text-slate-400"
                  size={20}
                  aria-hidden="true"
                />
                <button
                  type="submit"
                  className="ss-molten absolute right-2 top-2 bottom-2 rounded-xl px-5 text-xs font-bold text-white"
                >
                  Search
                </button>
              </div>
            </form>

            {!query && (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                <span className="ss-eyebrow text-slate-500">Try</span>
                {EXAMPLE_QUERIES.map((example) => (
                  <Link
                    key={example}
                    href={`/search?q=${encodeURIComponent(example)}`}
                    className="rounded-lg border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-ss-orange/40 hover:text-white"
                  >
                    {example}
                  </Link>
                ))}
              </div>
            )}
          </Reveal>
        </section>

        {/* --- Results --- */}
        <section className="ss-container mt-14" aria-live="polite">
          {!query ? (
            <Reveal className="mx-auto max-w-2xl text-center">
              <p className="text-sm text-slate-400">
                {index.length} items are indexed — type a product, a grade, a city, a tool or a
                mill name above. Or browse straight in:
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {BROWSE_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-[0.82rem] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/10"
                  >
                    {link.label}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </Reveal>
          ) : total === 0 ? (
            <Reveal className="mx-auto max-w-2xl text-center">
              <h2 className="ss-h2 text-xl text-white">No matches for “{query}”</h2>
              <p className="mt-3 text-sm text-slate-400">
                Check the spelling, or try a broader term — a grade (<em>Fe 500D</em>), a coating
                (<em>AZ-150</em>) or a city (<em>Howrah</em>).
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Link
                  href={`/products?q=${encodeURIComponent(query)}`}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-white/15 bg-white/5 px-6 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  Search the catalogue only
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-white/15 bg-white/5 px-6 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  Ask the desk
                </Link>
              </div>
            </Reveal>
          ) : (
            <>
              <Reveal className="flex flex-wrap items-baseline justify-between gap-3 border-b border-white/10 pb-4">
                <h2 className="ss-h2 text-xl text-white sm:text-2xl">
                  {total} result{total === 1 ? '' : 's'} for “{query}”
                </h2>
                <p className="text-[0.78rem] text-slate-400">
                  {Object.entries(counts)
                    .filter(([, n]) => n > 0)
                    .map(([type, n]) => `${n} ${SEARCH_TYPE_LABELS[type as SearchEntryType].toLowerCase()}`)
                    .join(' · ')}
                </p>
              </Reveal>

              <div className="mt-10 space-y-12">
                {groups.map((group) => {
                  const Icon = GROUP_ICONS[group.type];
                  return (
                    <section key={group.type} aria-labelledby={`sr-${group.type}`}>
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-ss-orange">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <h3 id={`sr-${group.type}`} className="text-[1.05rem] font-semibold text-white">
                          {group.label}
                        </h3>
                        <span className="ss-tabular text-[0.78rem] text-slate-500">
                          {group.items.length}
                        </span>
                      </div>

                      <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {group.items.map((item) => (
                          <li key={item.id}>
                            <Link
                              href={item.href}
                              className="ss-glass group flex h-full flex-col rounded-2xl p-5 transition-colors hover:border-ss-orange/40"
                            >
                              <span className="flex items-start justify-between gap-3">
                                <span className="text-[0.95rem] font-semibold leading-snug text-white">
                                  {item.title}
                                </span>
                                <ArrowRight
                                  className="mt-1 h-4 w-4 shrink-0 text-slate-500 transition-transform duration-300 group-hover:translate-x-1 group-hover:text-ss-orange"
                                  aria-hidden="true"
                                />
                              </span>
                              {item.subtitle && (
                                <span className="mt-2 flex-1 text-[0.82rem] leading-relaxed text-slate-400">
                                  {item.subtitle}
                                </span>
                              )}
                              {item.note && (
                                <span className="mt-3 inline-flex w-fit rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                                  {item.note}
                                </span>
                              )}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>

              <Reveal className="mt-12 flex flex-wrap items-center gap-3 border-t border-white/10 pt-6">
                <span className="text-[0.8rem] text-slate-400">
                  Narrow to stock only?
                </span>
                <Link
                  href={`/products?q=${encodeURIComponent(query)}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-[0.82rem] font-semibold text-white transition-colors hover:bg-white/10"
                >
                  Search the catalogue for “{query}”
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Reveal>
            </>
          )}
        </section>

        {/* --- Honest labelling of what is indexed --- */}
        <section className="ss-container mt-16">
          <Reveal>
            <p className="mx-auto max-w-3xl text-center text-[0.78rem] leading-relaxed text-slate-500">
              Search covers public catalogue and directory data only. Community hubs are seeded
              platform content — their membership counts are indicative, not live registrations.
              Rates shown anywhere on the site are indicative and exclude GST and freight.
            </p>
          </Reveal>
        </section>
      </main>

      <SiteFooter tone="dark" />
    </div>
  );
}
