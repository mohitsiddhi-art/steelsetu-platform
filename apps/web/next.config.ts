import type { NextConfig } from "next";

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

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    agentUpgrade: 'security',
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
