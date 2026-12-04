import type { MetadataRoute } from 'next';
import { getBlogPosts } from '@/services/platformService';
import { getProducts } from '@/services/catalogService';

/**
 * The sitemap.
 *
 * Static routes plus the two dynamic families (catalogue products and blog
 * posts). Both service calls are guarded: a data hiccup must never take the
 * sitemap — or the build — down with it, because the static routes are valid on
 * their own. There is no per-brand route yet, so brands are represented by the
 * single `/brands` index.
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
    '/search',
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

  const [products, posts] = await Promise.all([
    getProducts({}).catch(() => []),
    getBlogPosts().catch(() => []),
  ]);

  const productRoutes = products.map((p) => ({
    url: `${SITE_URL}/products/${p.id}`,
    lastModified: p.stockUpdatedAt ? new Date(p.stockUpdatedAt) : new Date(),
  }));

  const blogRoutes = posts
    .filter((post) => post?.slug)
    .map((post) => ({
      url: `${SITE_URL}/blog/${post.slug}`,
      lastModified: new Date(),
    }));

  return [...staticRoutes, ...productRoutes, ...blogRoutes];
}
