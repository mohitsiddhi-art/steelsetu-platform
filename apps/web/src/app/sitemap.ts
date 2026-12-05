import type { MetadataRoute } from 'next';
import { getBlogPosts, getBrands } from '@/services/platformService';
import { getProducts } from '@/services/catalogService';

/**
 * The sitemap.
 *
 * Static routes plus the three dynamic families (catalogue products, blog
 * posts and brands). Every service call is guarded: a data hiccup must never
 * take the sitemap — or the build — down with it, because the static routes are
 * valid on their own.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const SITE_URL = 'https://www.steelsetu.com';

  const staticRoutes = [
    '',
    '/products',
    '/suppliers',
    '/brands',
    '/prices',
    '/calculators',
    '/tools',
    '/tools/bill-generator',
    '/compare',
    '/rfq',
    '/blog',
    '/community',
    '/about',
    '/contact',
    '/grievance',
    '/terms',
    '/privacy',
    '/disclaimer',
  ].map((path) => ({
    url: `${SITE_URL}${path}`,
    lastModified: new Date(),
  }));

  const [products, posts, brands] = await Promise.all([
    getProducts({}).catch(() => []),
    getBlogPosts().catch(() => []),
    getBrands().catch(() => []),
  ]);

  const productRoutes = products.map((p) => ({
    url: `${SITE_URL}/products/${p.slug ?? p.id}`,
    lastModified: p.stockUpdatedAt ? new Date(p.stockUpdatedAt) : new Date(),
  }));

  const blogRoutes = posts
    .filter((post) => post?.slug)
    .map((post) => ({
      url: `${SITE_URL}/blog/${post.slug}`,
      lastModified: new Date(),
    }));

  const brandRoutes = brands
    .filter((brand) => brand?.slug)
    .map((brand) => ({
      url: `${SITE_URL}/brands/${brand.slug}`,
      lastModified: new Date(),
    }));

  return [...staticRoutes, ...productRoutes, ...blogRoutes, ...brandRoutes];
}
