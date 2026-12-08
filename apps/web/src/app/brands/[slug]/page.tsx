import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';
import Navbar from '@/components/layout/Navbar';
import SiteFooter from '@/components/layout/SiteFooter';
import WhatsAppButton from '@/components/catalog/WhatsAppButton';
import { getBrandBySlug } from '@/services/platformService';
import { getProducts, CATEGORY_LABELS } from '@/services/catalogService';
import { formatRate } from '@/lib/format';
import { ArrowLeft, Factory, Layers, MapPin, Ruler, ScrollText } from 'lucide-react';

interface BrandDetailProps {
  params: Promise<{ slug: string }>;
}

/**
 * Brand pages read the directory rows live from Supabase, so they must not be
 * prerendered at build time — a baked-in snapshot would drift from the table.
 */
export const instant = false;
// `export const dynamic` is rejected alongside `cacheComponents` — see app/products/[id]/page.tsx.

export async function generateMetadata({ params }: BrandDetailProps): Promise<Metadata> {
  const { slug } = await params;
  // Same reason as the product page: a committed PPR shell would answer an
  // unknown slug with 200, so force the render to resolve before replying.
  await connection();
  const brand = await getBrandBySlug(slug);
  // See the product page: raise the 404 during metadata so the status is still
  // settable under cacheComponents.
  if (!brand) notFound();

  const research = brand.research;
  const segments = research?.segments ?? brand.productLines;

  return {
    title: brand.name,
    description:
      research?.parent_company || segments?.length
        ? `${brand.name} — mill reference: ${segments?.slice(0, 4).join(', ') ?? ''}`.trim()
        : `Mill reference for ${brand.name}: product segments, standards and catalogue items.`,
    alternates: { canonical: `/brands/${brand.slug}` },
  };
}

/**
 * One template renders every brand from the database row.
 *
 * Nothing on this page asserts a commercial relationship: the copy says "mill
 * reference" and cites only the standards and segments the directory carries.
 * Rates are labelled indicative, and the brand mark is a colour chip rather
 * than a third-party logo.
 */
export default async function BrandDetailPage({ params }: BrandDetailProps) {
  const { slug } = await params;
  await connection();
  const brand = await getBrandBySlug(slug);
  if (!brand) notFound();

  const research = brand.research;
  const all = await getProducts({});
  const catalogItems = all.filter((p) => p.brandId && p.brandId === brand.id).slice(0, 6);

  const segments = research?.segments?.length ? research.segments : brand.productLines;
  const specs = research?.specs ?? [];
  const standards = specs.filter((s) => /^(IS|API|BIS|EN|AS)\b/i.test(s));
  const grades = specs.filter((s) => !/^(IS|API|BIS|EN|AS)\b/i.test(s));
  const certifications = brand.certifications ?? [];
  const locations = brand.millLocations ?? [];

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <Navbar />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-6 py-10">
        <Link
          href="/brands"
          className="inline-flex items-center gap-2 text-sm text-slate-400 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          All brands
        </Link>

        <header className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className="h-8 w-8 rounded-full"
              style={{ background: brand.brandColor }}
              aria-hidden="true"
            />
            <h1 className="text-3xl font-extrabold tracking-tight text-white font-display">
              {brand.name}
            </h1>
            {brand.shortName && (
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[0.7rem] font-medium text-slate-300">
                {brand.shortName}
              </span>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2 text-[0.7rem]">
            {brand.categoryGroup && (
              <span className="rounded-full border border-ss-orange/40 bg-ss-orange/10 px-3 py-1 font-semibold text-ss-orange">
                {brand.categoryGroup}
              </span>
            )}
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-slate-300">
              {brand.origin === 'national' ? 'Pan-India origin' : 'Regional mill'}
            </span>
            {research?.brand_type && (
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-slate-300">
                {research.brand_type}
              </span>
            )}
          </div>

          {brand.tagline && (
            <p className="mt-4 text-[0.95rem] font-medium text-ss-orange">{brand.tagline}</p>
          )}
          {brand.description && (
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{brand.description}</p>
          )}
        </header>

        <section className="grid gap-6 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Factory className="h-5 w-5 text-ss-orange" />
              Parent &amp; origin
            </h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-slate-500">Parent company / origin</dt>
                <dd className="text-slate-200">
                  {research?.parent_company ?? brand.headquarters ?? 'Not stated in the directory'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Brand type</dt>
                <dd className="text-slate-200">{research?.brand_type ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Origin</dt>
                <dd className="text-slate-200">
                  {brand.origin === 'national' ? 'Pan-India' : 'Regional (eastern India focus)'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Layers className="h-5 w-5 text-ss-orange" />
              Tier / category group
            </h2>
            <p className="mt-4 text-sm text-slate-200">
              {brand.categoryGroup ?? 'Not classified'}
            </p>
            {locations.length > 0 && (
              <>
                <h3 className="mt-5 flex items-center gap-2 text-sm font-semibold text-white">
                  <MapPin className="h-4 w-4 text-slate-400" />
                  Mill locations on record
                </h3>
                <ul className="mt-2 space-y-1 text-sm text-slate-300">
                  {locations.map((loc) => (
                    <li key={loc}>{loc}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <ScrollText className="h-5 w-5 text-ss-orange" />
            Primary product segments
          </h2>
          {segments.length > 0 ? (
            <ul className="mt-4 flex flex-wrap gap-2">
              {segments.map((seg) => (
                <li
                  key={seg}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[0.8rem] text-slate-200"
                >
                  {seg}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-400">No segments listed for this brand yet.</p>
          )}
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <Ruler className="h-5 w-5 text-ss-orange" />
            Key standards &amp; specs
          </h2>
          {standards.length > 0 ? (
            <>
              <p className="mt-4 text-xs uppercase tracking-wider text-slate-500">
                IS / API standards cited
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {standards.map((s) => (
                  <li
                    key={s}
                    className="rounded-full border border-ss-orange/30 bg-ss-orange/10 px-3 py-1.5 text-[0.8rem] font-medium text-ss-orange"
                  >
                    {s}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-3 text-sm text-slate-400">
              No IS/API standard codes are recorded in the directory for this brand.
            </p>
          )}
          {grades.length > 0 && (
            <>
              <p className="mt-5 text-xs uppercase tracking-wider text-slate-500">
                Grades / finishes cited
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {grades.map((g) => (
                  <li
                    key={g}
                    className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[0.8rem] text-slate-200"
                  >
                    {g}
                  </li>
                ))}
              </ul>
            </>
          )}
          {certifications.length > 0 && (
            <>
              <p className="mt-5 text-xs uppercase tracking-wider text-slate-500">
                Standards named in the directory
              </p>
              <p className="mt-2 text-sm text-slate-300">{certifications.join(' · ')}</p>
            </>
          )}
          <p className="mt-5 text-xs leading-relaxed text-slate-500">
            These codes are reproduced from the master brand directory as a mill reference.
            They are not a Steelsetu certification, and the mill&apos;s own test certificate
            governs every dispatch.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6">
          <h2 className="text-lg font-bold text-white">Catalogue items for this brand</h2>
          {catalogItems.length > 0 ? (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {catalogItems.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/products/${p.slug ?? p.id}`}
                    className="block rounded-xl border border-slate-800 bg-slate-950/60 p-4 transition-colors hover:border-ss-orange/40"
                  >
                    <p className="text-sm font-semibold text-white">{p.name}</p>
                    <p className="mt-1 text-xs text-slate-400">
                      {CATEGORY_LABELS[p.category] ?? p.category}
                      {p.grade ? ` · ${p.grade}` : ''}
                    </p>
                    <p className="mt-2 text-sm font-semibold text-ss-orange">
                      {/* Never ₹0 for a row with no published rate. */}
                      {formatRate(p.pricePerTonInr, p.rateOnRequest)}
                      {!p.rateOnRequest && p.pricePerTonInr > 0 && ' / MT'}
                    </p>
                    <p className="mt-1 text-[0.7rem] text-slate-500">
                      Indicative — excludes GST and freight
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-400">
              No catalogue items are listed against this brand yet. Post a requirement and the
              trade desk will quote against it.
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-ss-orange/30 bg-ss-orange/5 p-6">
          <h2 className="text-lg font-bold text-white">Enquire about {brand.name}</h2>
          <p className="mt-2 text-sm text-slate-300">
            Send your specification — size, grade, quantity and delivery city — and the trade desk
            will revert with availability and an indicative rate. Rates shown anywhere on Steelsetu
            are indicative and exclude GST and freight.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link
              href={`/rfq?brand=${encodeURIComponent(brand.name)}`}
              className="rounded-full bg-ss-orange px-4 py-2 text-sm font-semibold text-slate-950 transition-opacity hover:opacity-90"
            >
              Post a requirement
            </Link>
            {catalogItems[0] && <WhatsAppButton product={catalogItems[0]} label="Ask on WhatsApp" />}
          </div>
        </section>

        <p className="text-xs leading-relaxed text-slate-500">
          {research?.note ??
            'Steelsetu is an independent marketplace. Brand names are shown as a mill reference; this page makes no dealership, authorisation or channel-partner claim.'}
          {research?.source ? ` Source: ${research.source}.` : ''}
        </p>
      </main>

      <SiteFooter tone="dark" />
    </div>
  );
}
