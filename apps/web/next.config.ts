import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Security headers.
 *
 * The Content-Security-Policy stays deliberately broad on `https:` because the
 * app genuinely needs it: fonts come from fonts.googleapis/gstatic, the contact
 * page embeds a Google Maps iframe, the CA-export panel reaches the Sheets API,
 * and Supabase is called over https/wss. Narrowing `script-src` to a nonce would
 * be the next step, but it requires threading a nonce through every route, and
 * `'unsafe-inline'`/`'unsafe-eval'` are still needed by Next.js's own inline
 * bootstrap. What *is* locked down here is everything that costs nothing:
 * plugin embedding, `<base>` hijacking, cross-origin form posts, and — most
 * importantly — being framed at all.
 *
 *   - `frame-ancestors 'none'` + `X-Frame-Options: DENY` stop clickjacking
 *     (the CSP directive is the modern control; XFO covers old browsers).
 *   - `object-src 'none'` — there is no `<object>`/`<embed>` anywhere in the app.
 *   - `base-uri 'self'` — no `<base>` tag exists, so pin it to this origin.
 *   - `form-action 'self'` — every form posts to a Server Action or a local
 *     route; none post to a third party.
 *   - `nosniff`, a referrer policy and a Permissions-Policy that disables the
 *     device APIs the app never requests.
 *
 * Note `frame-ancestors`/XFO govern who may frame *us*; they do not affect the
 * Google Maps iframe *we* embed on /contact, which is governed by `frame-src`
 * and falls back to `default-src 'self' https:`.
 */
const CSP = [
  "default-src 'self' https:",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https: wss:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  // Clickjacking. `DENY` also covers browsers that predate frame-ancestors.
  { key: "X-Frame-Options", value: "DENY" },
  // Never let a browser guess a content type — an uploaded file must not be
  // reinterpreted as script.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Send the origin (not the full path) to other sites, and the full URL only
  // on same-origin requests.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The app requests none of these; disabling them denies a compromised script
  // the device APIs as well.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()",
  },
  // Two years, subdomains, preload-eligible. Browsers ignore this over plain
  // HTTP, so it is inert in local development.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

/**
 * Product 301s, generated at build time from `products.merged_into_sku`
 * (see `scripts/generate-redirects.ts`). Phase 2 / Option B: 62 merged SKUs
 * redirect to their canonical hub page.
 *
 * Read from disk rather than imported: a missing or malformed artefact must
 * degrade to "no redirects" — the archived slugs then 404 via the proxy's slug
 * manifest — instead of breaking the build. `next.config.ts` loads before
 * everything else, so it is the one module that must never throw.
 *
 * `statusCode: 301` is pinned deliberately: Next sends **308** for
 * `permanent: true`.
 *
 * Ordering: Next matches `headers()` -> `redirects()` -> rewrites -> Proxy
 * (`src/proxy.ts`) -> filesystem. So these rules are resolved *before* the
 * proxy's slug guard, which is what lets an archived slug answer 301 rather
 * than the manifest's 404.
 */
function productRedirects(): { source: string; destination: string; statusCode: 301 }[] {
  try {
    const file = resolve(process.cwd(), "src/generated/productRedirects.json");
    const parsed = JSON.parse(readFileSync(file, "utf8")) as {
      rules?: { source?: unknown; destination?: unknown }[];
    };
    return (parsed.rules ?? [])
      .filter(
        (r): r is { source: string; destination: string } =>
          typeof r.source === "string" &&
          r.source.startsWith("/products/") &&
          typeof r.destination === "string" &&
          r.destination.startsWith("/products/")
      )
      .map((r) => ({ source: r.source, destination: r.destination, statusCode: 301 as const }));
  } catch {
    return [];
  }
}

/**
 * Where product photos live once a SKU has one.
 *
 * Migration 044 created the `product-images` bucket, and `productImagePath()`
 * still returns `/images/products/<sku>.webp` — unchanged, so `productImageSrc()`
 * in `lib/storefront.ts` needs no edit and the 17 photos already in
 * `public/images/products/` keep working exactly as before.
 *
 * This rewrite is what closes the gap between the two: a request for a photo
 * that is **not on disk** is served from Storage instead of 404ing.
 *
 * It is written in the **array form on purpose**. Per the Next.js docs, an array
 * return is treated as `afterFiles`, and the documented order is
 * headers -> redirects -> proxy -> beforeFiles -> `public/`+static -> afterFiles
 * -> dynamic routes -> fallback. So a real file in `public/` always wins, and
 * only a miss reaches Storage. Using `beforeFiles` here would have shadowed the
 * 17 existing local photos with objects that do not exist yet.
 *
 * If this rewrite is ever hoisted into `beforeFiles`, that property is lost and
 * the local photos go dark — which is why the file path above matters more than
 * it looks.
 */
const SUPABASE_ORIGIN = (
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://uhxdnvuagwxwedlbwavm.supabase.co'
).replace(/\/+$/, '');

const PRODUCT_IMAGE_REWRITE = {
  source: '/images/products/:file',
  destination: `${SUPABASE_ORIGIN}/storage/v1/object/public/product-images/products/:file`,
};

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    agentUpgrade: 'security',
  },
  async redirects() {
    return productRedirects();
  },
  async rewrites() {
    return [PRODUCT_IMAGE_REWRITE];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;
