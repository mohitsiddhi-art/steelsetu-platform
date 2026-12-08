import type { Metadata } from 'next';
import { connection } from 'next/server';
import MarketingHeader from '@/components/layout/MarketingHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import MegaSearch from '@/components/marketing/MegaSearch';
import TrustShieldBar from '@/components/marketing/TrustShieldBar';
import PriceTicker from '@/components/marketing/PriceTicker';
import FeaturedProducts from '@/components/marketing/FeaturedProducts';
import TrendingProducts from '@/components/marketing/TrendingProducts';
import SplitMarketplace from '@/components/marketing/SplitMarketplace';
import CalculatorPreview from '@/components/marketing/CalculatorPreview';
import MandiBulletin from '@/components/marketing/MandiBulletin';
import MetricsSection from '@/components/marketing/MetricsSection';
import PlatformPillars from '@/components/marketing/PlatformPillars';
import TestimonialsCarousel from '@/components/marketing/TestimonialsCarousel';
import FinalCta from '@/components/marketing/FinalCta';
import { getFeaturedProducts, getProducts } from '@/services/catalogService';
import { getBrands, getFeaturedBrands, getMarketRates, getSuppliers } from '@/services/platformService';
import RequirementMatcher from '@/components/marketplace/RequirementMatcher';
import ShortlistDrawer from '@/components/marketplace/ShortlistDrawer';

export const instant = false;

export const metadata: Metadata = {
  // NOTE: the root layout's `title.template` does NOT apply to this file — it
  // shares the root segment — so the homepage title is intentionally written
  // out in full and renders exactly as below (verified in the served HTML).
  title: 'Steelsetu | Pan-India B2B Industrial Steel Trading & Supply Platform',
  description:
    'Build the Right Connection. Source the Right Steel. Post one requirement and get quotes for TMT bars, MS pipes, GI/PPGL roofing sheets, plates and coils, with the mill and stockist lanes of Burrabazar and eastern India behind the desk.',
  alternates: { canonical: '/' },
};

export default async function HomePage() {
  // The homepage shows live mandi rates, featured stock and the requirement
  // matcher's catalogue — a baked-in snapshot would be misleading, and the
  // data fetches must not be aborted by a prerender that finishes first.
  await connection();

  const [products, brands, rates, allProducts, suppliers, allBrands] = await Promise.all([
    getFeaturedProducts(),
    getFeaturedBrands(),
    getMarketRates(),
    getProducts({}),
    getSuppliers(),
    // The full brand list, so the Directory section's "mill & brand
    // references" figure is counted here rather than hard-coded.
    getBrands(),
  ]);

  const matcherSuppliers = suppliers.map((s) => ({
    slug: s.slug,
    name: s.name,
    supplierType: s.supplierType,
    city: s.city,
  }));

  const showcaseBrands = brands.length > 0 ? brands : [];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': 'https://steelsetu.com/#organization',
        name: 'Steelsetu',
        legalName: 'Singhi Enterprises',
        url: 'https://steelsetu.com',
        logo: 'https://steelsetu.com/icon.png',
        description:
          'B2B industrial steel trading and supply platform operated by Singhi Enterprises, Burrabazar, Kolkata.',
        email: 'hello@steelsetu.com',
        telephone: '+91-98830-51500',
        address: {
          '@type': 'PostalAddress',
          streetAddress: 'Maharshi Debendra Road, Burrabazar',
          addressLocality: 'Kolkata',
          addressRegion: 'West Bengal',
          postalCode: '700007',
          addressCountry: 'IN',
        },
        areaServed: { '@type': 'Country', name: 'India' },
      },
    ],
  };

  return (
    <div data-layer="marketing" className="relative min-h-screen ss-industrial-grid text-slate-100">
      <script
        type="application/ld+json"
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <MarketingHeader />

      <main className="pt-20">
        <MegaSearch />

        {/* What the platform is — the 3-step journey, the four pillars and what
            each audience gets after signing in. Sits directly under the search
            box so a first-time visitor reads it before any product strip. */}
        <PlatformPillars />

        <section className="ss-container pb-10" aria-label="Requirement Matcher">
          <RequirementMatcher
            products={allProducts}
            suppliers={matcherSuppliers}
            heading="Tell us the steel you need — we rank the closest stock"
            subheading="Natural language in, ranked catalogue matches out — with the reasoning and a theoretical weight shown. Indicative rates only."
          />
        </section>

        <TrustShieldBar />
        <PriceTicker rates={rates} />
        {/* Both strips reuse the already-fetched catalogue — no extra queries. */}
        <FeaturedProducts products={products} />
        <TrendingProducts products={allProducts} />
        <SplitMarketplace products={products} />
        <CalculatorPreview />
        <MandiBulletin />
        <MetricsSection
          catalogueItems={allProducts.length}
          brandReferences={allBrands.length}
          stockistListings={suppliers.length}
        />
        <TestimonialsCarousel />
        <FinalCta />
      </main>

      <ShortlistDrawer />
      <SiteFooter tone="dark" />
    </div>
  );
}
