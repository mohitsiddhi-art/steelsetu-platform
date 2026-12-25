import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';
import Navbar from '@/components/layout/Navbar';
import { getProductBySlugOrId, getProducts, getFamilySiblings, CATEGORY_LABELS } from '@/services/catalogService';
import { getBrands as getMasterBrands } from '@/services/platformService';
import { SteelProduct } from '@/types/steel';
import { formatDims, formatInr, formatMm, formatRate, formatSpecValue, formatTons, humanizeSpecKey } from '@/lib/format';
import { dispatchUnit, unitLabel } from '@/lib/productDisplay';
import ProductTile from '@/components/catalog/ProductTile';
import ProductDetailStickyActions from '@/components/catalog/ProductDetailStickyActions';
import { ArrowLeft, Factory, Package, Ruler, ScrollText, ShieldCheck } from 'lucide-react';

interface ProductDetailProps {
  params: Promise<{ id: string }>;
}

/**
 * Product pages read live rates and stock from Supabase, so they must not be
 * prerendered at build time — a baked-in snapshot of prices would be
 * misleading by the time the page is served.
 */
export const instant = false;
// NOTE: `export const dynamic = 'force-dynamic'` is NOT an option here — Next 16
// rejects it ("not compatible with nextConfig.cacheComponents"). See the Phase E
// notes in STATUS.md for how an unknown `/products/<x>` is handled instead.

export async function generateMetadata({ params }: ProductDetailProps): Promise<Metadata> {
  const { id } = await params;
  // `connection()` opts this out of the prerendered shell so `notFound()` can
  // still set the status: with `cacheComponents` on, a shell that is already
  // committed would otherwise answer an unknown id with 200 instead of 404.
  await connection();
  const product = await getProductBySlugOrId(id);
  // Raise the 404 here rather than just returning a title: with cacheComponents
  // the shell would otherwise already carry a 200 by the time the page body
  // calls notFound(), and the status could no longer be corrected.
  if (!product) notFound();

  return {
    title: product.name,
    description:
      product.description ??
      `${product.name} — ${product.brand ?? ''} ${product.grade ?? ''}`.trim(),
    alternates: { canonical: `/products/${product.slug ?? product.id}` },
  };
}

export default async function ProductDetailPage({ params }: ProductDetailProps) {
  const { id } = await params;
  await connection();
  const product = await getProductBySlugOrId(id);

  if (!product) notFound();

  const categoryLabel = CATEGORY_LABELS[product.category] ?? product.category;
  const related = (await getProducts({ category: product.category, sort: 'name_asc' }))
    .filter((p) => p.id !== product.id)
    .slice(0, 3);
  // The SKUs merged into this page by the Phase 2 consolidation. They have no
  // page of their own (each 301s here), so this block is what keeps their rates
  // visible — 17 of the 62 merged rows carry a live rate.
  const family = await getFamilySiblings(product.sku);
  // The 78 master brands for the configurator's brand picker (the free-text
  // "Custom / Any Mill" option is added by the configurator itself).
  const brandOptions = (await getMasterBrands()).map((b) => b.name);

  const specs = Object.entries(product.specifications ?? {});

  // `length_mm` is NULL on most catalogue rows, so the old code printed "Coil"
  // on every pipe/premium page. Derive the label from the row instead.
  const lengthLabel = lengthCell(product);
  // 65 of 87 rows carry the placeholder coating `'NONE'` — reading it raw put a
  // literal "NONE" on screen, so it collapses to a muted dash.
  const coatingLabel = coatingCell(product);

  // The dispatch unit (`PCS`) is shown as its own spec cell — the rate, stock and
  // MOQ beside it are quoted in tonnes, so `unitLabel` drives those.
  const dispatch = dispatchUnit(product);
  // The master-catalogue rows carry no published rate; a null price must read as
  // "on request" rather than as ₹0.
  const rateOnRequest = product.rateOnRequest || !product.pricePerTonInr;
  const research = product.research;

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-8 px-6 py-10 pb-24 lg:pb-0">
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to catalogue
        </Link>

        <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
          {/* Main */}
          <div className="space-y-8">
            <header className="border-b border-slate-800 pb-6">
              <span className="inline-block rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {categoryLabel}
              </span>
              <h1 className="mt-3 text-2xl font-bold tracking-tight text-white md:text-3xl">
                {product.name}
              </h1>
              <p className="mt-1.5 font-mono text-xs text-slate-500">{product.sku}</p>

              {product.description && (
                <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-400">
                  {product.description}
                </p>
              )}

              <div className="mt-5 flex flex-wrap gap-2">
                {product.brand && (
                  <Badge icon={<Factory className="h-3 w-3" />}>{product.brand}</Badge>
                )}
                {product.grade && (
                  <Badge icon={<ShieldCheck className="h-3 w-3" />}>{product.grade}</Badge>
                )}
                {product.hsnCode && (
                  <Badge icon={<ScrollText className="h-3 w-3" />}>HSN {product.hsnCode}</Badge>
                )}
                {product.millName && (
                  <Badge icon={<Factory className="h-3 w-3" />}>{product.millName}</Badge>
                )}
              </div>
            </header>

            {/* The same deterministic SKU-keyed visual the catalogue uses. */}
            <ProductTile product={product} variant="hero" />

            {/* Dimensional spec */}
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
                <Ruler className="h-4 w-4 text-blue-400" />
                Dimensions
              </h2>
              <div className={`grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-800 bg-slate-800 ${dispatch ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}>
                <SpecCell label="Thickness" value={formatMm(product.thicknessMm)} />
                <SpecCell label="Width" value={formatMm(product.widthMm)} />
                <SpecCell label="Length" value={lengthLabel} />
                <SpecCell
                  label="Coating"
                  value={coatingLabel}
                  accent={coatingLabel !== '—'}
                  muted={coatingLabel === '—'}
                />
                {dispatch && <SpecCell label="Unit" value={dispatch} />}
              </div>
            </section>

            {/* Full specifications */}
            {specs.length > 0 && (
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
                  <ScrollText className="h-4 w-4 text-blue-400" />
                  Technical Specifications
                </h2>
                <div className="overflow-hidden rounded-lg border border-slate-800">
                  <table className="w-full text-left text-sm">
                    <tbody className="divide-y divide-slate-800/60">
                      {specs.map(([key, value]) => (
                        <tr key={key} className="bg-slate-900/40">
                          <th
                            scope="row"
                            className="w-2/5 px-5 py-3 text-xs font-medium text-slate-400"
                          >
                            {humanizeSpecKey(key)}
                          </th>
                          <td className="px-5 py-3 font-mono text-xs text-slate-200">
                            {formatSpecValue(key, value)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Master-catalogue research & analysis — only the rows seeded in 027 carry it. */}
            {research && (
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
                  <ScrollText className="h-4 w-4 text-blue-400" />
                  Catalogue research &amp; analysis
                </h2>
                <div className="overflow-hidden rounded-lg border border-slate-800">
                  <table className="w-full text-left text-sm">
                    <tbody className="divide-y divide-slate-800/60">
                      <ResearchRow
                        label="Category"
                        value={research.pdf_category ?? categoryLabel}
                      />
                      <ResearchRow
                        label="Origin &amp; demand"
                        value={[research.origin_source, research.demand]
                          .filter(Boolean)
                          .join(' · ')}
                      />
                      <ResearchRow
                        label="Key specs / grades"
                        value={research.specs_text ?? ''}
                      />
                      <ResearchRow
                        label="IS / grade reference"
                        value={product.grade ?? ''}
                      />
                      <ResearchRow
                        label="HSN code"
                        value={
                          product.hsnCode
                            ? `HSN ${product.hsnCode}`
                            : 'Not stated in the master catalogue'
                        }
                      />
                      <ResearchRow
                        label="Trading unit"
                        value={[product.uom, research.uom_source].filter(Boolean).join(' — ')}
                      />
                      <ResearchRow
                        label="Rate"
                        value={
                          rateOnRequest
                            ? 'On request — indicative, excludes GST and freight'
                            : 'Indicative, excludes GST and freight'
                        }
                      />
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                  Reference data reproduced from the master product catalogue
                  {research.source ? ` (${research.source})` : ''}. Steelsetu is an independent
                  marketplace — this is a mill-reference note, not a certification, and not an
                  authorisation or channel-partner claim. Specifications are confirmed against the
                  mill test certificate before dispatch.
                </p>
              </section>
            )}

            {/* Phase 2 — the merged family. Deliberately NOT links: every one of
                these URLs 301s to this same page, so they are presented as data
                (with their SKU, so a buyer can quote them) rather than as
                navigable cards. */}
            {family.length > 0 && (
              <section>
                <h2 className="mb-1 text-sm font-semibold text-slate-200">
                  Also available in this family
                </h2>
                <p className="mb-3 text-[11px] leading-relaxed text-slate-500">
                  {family.length} related specification{family.length === 1 ? '' : 's'} merged into this
                  page. Rates are each row&apos;s own — indicative, exclusive of GST and freight.
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {family.map((f) => (
                    <div key={f.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                      {/* A merged row keeps its own uploaded photo — show it here so
                          pictures already on file stay visible even though the row's
                          own page now 301s to this hub. Siblings without a photo
                          stay text-only (no generated tile inside this block). */}
                      {f.imageUrl && (
                        <ProductTile product={f} variant="strip" className="mb-3 overflow-hidden rounded-lg" />
                      )}
                      <div className="text-[13px] font-semibold leading-snug text-slate-100">
                        {f.name}
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-500">SKU: {f.sku}</div>
                      <div className="mt-2 flex items-baseline gap-1">
                        <span className="font-mono text-base font-bold text-white">
                          {formatRate(f.pricePerTonInr, f.rateOnRequest)}
                        </span>
                        {!f.rateOnRequest && f.pricePerTonInr > 0 && (
                          <span className="font-mono text-[11px] text-slate-400">/{unitLabel(f)}</span>
                        )}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-400">
                        {formatDims(f.thicknessMm, f.widthMm)} ·{' '}
                        {f.inventoryTons > 0
                          ? `${formatTons(f.inventoryTons)} ${unitLabel(f)} in stock`
                          : 'Allocation required'}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Related */}
            {related.length > 0 && (
              <section>
                <h2 className="mb-3 text-sm font-semibold text-slate-200">
                  More in {categoryLabel}
                </h2>
                <div className="grid gap-3 sm:grid-cols-3">
                  {related.map((r) => (
                    <RelatedCard key={r.id} product={r} />
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Sidebar */}
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-6">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Ex-mill rate
                </div>
                {rateOnRequest ? (
                  <>
                    <div className="mt-1 font-mono text-2xl font-bold text-white">
                      Rate on request
                    </div>
                    <p className="mt-1 text-[10px] leading-tight text-slate-500">
                      Indicative, excludes GST and freight — no rate is published for this item yet.
                      Post your specification and the desk will quote.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="font-mono text-3xl font-bold text-white">
                        {formatInr(product.pricePerTonInr)}
                      </span>
                      <span className="text-xs text-slate-500">/{unitLabel(product)}</span>
                    </div>
                    <p className="mt-1 text-[10px] leading-tight text-slate-500">
                      * Approx. / Indicative ex-mill rates (exclusive of GST, freight, loading) —
                      confirm before order.
                    </p>
                  </>
                )}
              </div>

              <div className="space-y-3 border-y border-slate-800 py-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-slate-400">
                    <Package className="h-3.5 w-3.5 text-emerald-400" />
                    Available stock
                  </span>
                  <span className="font-mono font-semibold text-emerald-400">
                    {product.stockOnRequest
                      ? 'On request'
                      : `${product.inventoryTons} ${unitLabel(product)}`}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Minimum order</span>
                  <span className="font-mono font-semibold text-slate-200">
                    {product.rateOnRequest || product.minimumOrderTons === undefined
                      ? 'On request'
                      : `${product.minimumOrderTons} ${unitLabel(product)}`}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Delivery</span>
                  <span className="text-slate-200">Burrabazar, Kolkata</span>
                </div>
              </div>

              {/* Desktop keeps the sidebar panel; below `lg` the same variant is
                  driven by a sticky bottom bar instead (see the component). */}
              <ProductDetailStickyActions product={product} brandOptions={brandOptions} />

              <p className="text-center text-[10px] text-slate-600">
                Formal quotation issued within 1 working day
              </p>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

function Badge({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300">
      {icon}
      {children}
    </span>
  );
}

function ResearchRow({ label, value }: { label: string; value: string }) {
  return (
    <tr className="bg-slate-900/40">
      <th scope="row" className="w-2/5 px-5 py-3 text-xs font-medium text-slate-400">
        {label}
      </th>
      <td className="px-5 py-3 text-xs text-slate-200">{value || '—'}</td>
    </tr>
  );
}

function SpecCell({
  label,
  value,
  accent,
  muted,
}: {
  label: string;
  value: string;
  accent?: boolean;
  /** Render the value as a dimmed placeholder (used for the "—" coating). */
  muted?: boolean;
}) {
  return (
    <div className="bg-slate-900/60 p-4">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div
        className={`mt-1 font-mono text-sm font-semibold ${
          muted ? 'text-slate-600' : accent ? 'text-blue-400' : 'text-white'
        }`}
      >
        {value}
      </div>
    </div>
  );
}

/**
 * The `Length` spec cell.
 *
 * Most catalogue rows leave `length_mm` NULL, and the previous fallback printed
 * a flat "Coil" on every one of them — wrong for pipes (sold cut to length) and
 * for every non-coil category. Derive it: a real length if set, otherwise a
 * wording that matches how the item is actually supplied.
 */
function lengthCell(product: SteelProduct): string {
  if (product.lengthMm !== undefined && product.lengthMm !== null) {
    return formatMm(product.lengthMm);
  }
  if ((product.uom ?? '').trim().toUpperCase() === 'MTR') return 'Cut to length';
  const category = (product.category ?? '').toUpperCase();
  if (category.includes('COIL') || category.includes('SHEET')) return 'Coil';
  return '—';
}

/**
 * The `Coating` spec cell. `'NONE'` is the catalogue's placeholder for "no
 * coating", not a coating — showing it verbatim read as a spec value, so it
 * collapses to a muted dash like any other unknown field.
 */
function coatingCell(product: SteelProduct): string {
  const coating = (product.coating ?? '').trim();
  if (!coating || coating.toUpperCase() === 'NONE') return '—';
  return coating;
}

function RelatedCard({ product }: { product: SteelProduct }) {
  return (
    <Link
      href={`/products/${product.slug ?? product.id}`}
      className="group rounded-lg border border-slate-800 bg-slate-900/40 p-4 transition-colors hover:border-blue-700/60"
    >
      <div className="truncate text-xs font-medium text-slate-200 group-hover:text-blue-300">
        {product.name}
      </div>
      <div className="mt-1 font-mono text-[10px] text-slate-500">{product.sku}</div>
      <div className="mt-2 font-mono text-sm font-bold text-white">
        {formatRate(product.pricePerTonInr, product.rateOnRequest)}
        {!product.rateOnRequest && product.pricePerTonInr > 0 && (
          <span className="ml-1 text-[10px] font-normal text-slate-500">/ {unitLabel(product)}</span>
        )}
      </div>
    </Link>
  );
}
