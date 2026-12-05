import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { Database } from '@/types/supabase';
import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
  supabaseAnonKey,
  supabaseUrl,
} from '@/lib/supabaseConfig';
import {
  ADMIN_SESSION_COOKIE,
  verifyAdminSession,
} from '@/lib/adminSession';
import {
  BRAND_SLUGS,
  PRODUCT_IDS,
  PRODUCT_SKUS,
  PRODUCT_SLUGS,
} from '@/generated/slugManifest';

/**
 * Is this a single-segment `/products/<x>` or `/brands/<x>` path whose segment
 * matches no catalogue row?
 *
 * This guard has to live in the proxy rather than in the page: `cacheComponents`
 * commits the route's partially-prerendered shell — already carrying a 200 —
 * before the page's `notFound()` can run, so an unknown slug would otherwise
 * answer 200 with an empty shell. `generateMetadata` and `dynamic` were both
 * tried and do not work here (see STATUS.md).
 *
 * Every set is checked for emptiness first: the manifest is written fail-open, so
 * a build that could not read the catalogue must disable the guard entirely
 * instead of rejecting everything.
 */
function isUnknownSlugPath(pathname: string): boolean {
  const match = /^\/(products|brands)\/([^/]+)\/?$/.exec(pathname);
  if (!match) return false;

  const [, section, segment] = match;

  if (section === 'brands') {
    if (BRAND_SLUGS.size === 0) return false;
    return !BRAND_SLUGS.has(segment.toLowerCase());
  }

  if (PRODUCT_IDS.size === 0 && PRODUCT_SLUGS.size === 0 && PRODUCT_SKUS.size === 0) {
    return false;
  }
  // A product resolves by exact id (UUIDs and `prd-*`), by slug (lowercase) or by
  // SKU (the catalogue spells those in uppercase).
  return !(
    PRODUCT_IDS.has(segment) ||
    PRODUCT_SLUGS.has(segment.toLowerCase()) ||
    PRODUCT_SKUS.has(segment.toUpperCase())
  );
}

/**
 * Does this private quote token resolve to a live quotation?
 *
 * Same reason the catalogue guard lives here: the page's `notFound()` renders the
 * 404 *body* but `cacheComponents` has already committed the route's
 * partially-prerendered shell with a 200 status. Only the proxy can set the
 * status, so a bogus (or withdrawn) token is settled here.
 *
 * **Fails open** — unlike the slug manifest, this needs a network call, so a
 * Supabase hiccup or a non-2xx answer must let the request through rather than
 * 404 a buyer's real link. Only a well-formed `null` from the RPC is treated as
 * "no such quotation".
 */
async function quoteTokenExists(token: string): Promise<boolean> {
  if (!token || token.length < 8) return false;

  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/get_quote_by_token`, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        'Content-Type': 'application/json',
        'cache-control': 'no-store',
      },
      body: JSON.stringify({ p_token: token }),
      cache: 'no-store',
    });

    if (!res.ok) return true;

    const data: unknown = await res.json();
    return data !== null && data !== undefined;
  } catch (error) {
    console.error('[proxy] quote token check failed:', error);
    return true;
  }
}

/** `/quotes/<token>` — the desk's private link. `/quotes` alone has no page. */
function quoteTokenFromPath(pathname: string): string | null {
  const match = /^\/quotes\/([^/]+)\/?$/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

/** Where an unauthenticated admin/staff visitor is sent. */
const ADMIN_LOGIN_PATH = '/admin/login';

/**
 * Auth guard for the staff-only surfaces.
 *
 * This is Next.js 16's `proxy` file (the successor to `middleware.ts`).
 * Next.js 16 runs it on the Node.js runtime, and route segment config is not
 * allowed inside it.
 *
 * The guard covers two things:
 *   - `/trade-desk` — **staff or any signed-in merchant**. A merchant is not
 *     staff: this is their own ERP, and the first visit bootstraps their tenant
 *     (the `merchants` + `merchant_members` INSERT policies permit exactly
 *     that). What they can see is decided by RLS, never by this file.
 *   - `GET /api/rfq` — the JSON feed of buyer inquiries. Still **staff only**:
 *     a merchant has no business reading every buyer's inquiry, and the
 *     `rfq_inquiries` SELECT policy requires `app_metadata.staff`.
 *
 * `POST /api/rfq` is deliberately NOT guarded: that is the public path
 * anonymous buyers use to submit an inquiry, and the RLS policy for it
 * allows exactly that.
 *
 * The check is deliberately duplicated inside the `/trade-desk` page and the
 * `GET /api/rfq` handler. A matcher typo or a future edit to this file would
 * otherwise be enough to expose buyer data, and the page/handler checks fail
 * closed if this guard is ever bypassed.
 */

/** Where an unauthenticated portal visitor is sent. */
const PORTAL_LOGIN_PATH = '/user-login';

/** A cookie the Auth client wants to write back to the browser. */
interface PendingCookie {
  name: string;
  value: string;
  options?: Record<string, unknown>;
}

/**
 * Build a Supabase client bound to *this* request's cookies.
 *
 * The proxy cannot use the `next/headers` `cookies()` API: the proxy runs
 * outside a request work store, so `cookies()` throws there. The request
 * object carries its own cookie jar instead, and that is what the client is
 * bound to.
 *
 * Any refreshed token the Auth client produces is captured in `pending` and
 * written onto the outgoing response, so a session that rolls over during a
 * guarded request stays signed in.
 */
function createRequestScopedClient(
  request: NextRequest,
  pending: PendingCookie[]
) {
  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const cookie of cookiesToSet) {
          pending.push(cookie as PendingCookie);
        }
      },
    },
    cookieOptions: {
      ...SESSION_COOKIE_OPTIONS,
      name: SESSION_COOKIE_NAME,
    },
    global: {
      fetch: (input, init = {}) => {
        const headers = new Headers(init.headers);
        headers.set('cache-control', 'no-store');
        return fetch(input, { ...init, headers, cache: 'no-store' });
      },
    },
  });
}

/**
 * Verify the session and report who is signed in.
 *
 * `getClaims()` validates the access token's signature against the Auth
 * server's signing key and returns the *verified* claims. The staff flag is
 * read from those claims, so it cannot be forged by editing the cookie.
 */
async function readSession(
  request: NextRequest,
  pending: PendingCookie[]
): Promise<{ signedIn: boolean; staff: boolean }> {
  const supabase = createRequestScopedClient(request, pending);

  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims) return { signedIn: false, staff: false };

  const appMetadata = (data.claims as { app_metadata?: { staff?: unknown } })
    .app_metadata;

  return { signedIn: true, staff: appMetadata?.staff === true };
}

/**
 * Translate the Auth client's cookie options into the shape
 * `ResponseCookies.set` expects, dropping anything it does not understand.
 */
function toResponseCookieOptions(
  options?: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  if (!options) return result;

  if (typeof options.path === 'string') result.path = options.path;
  if (typeof options.domain === 'string') result.domain = options.domain;
  if (typeof options.maxAge === 'number') result.maxAge = options.maxAge;
  if (typeof options.httpOnly === 'boolean') result.httpOnly = options.httpOnly;
  if (typeof options.secure === 'boolean') result.secure = options.secure;
  if (typeof options.sameSite === 'string') result.sameSite = options.sameSite;

  if (options.expires !== undefined) {
    const expires =
      options.expires instanceof Date
        ? options.expires
        : new Date(String(options.expires));
    if (!Number.isNaN(expires.getTime())) {
      result.expires = expires;
    }
  }

  return result;
}

/** Write any refreshed cookies onto the outgoing response. */
function applyPendingCookies(
  response: NextResponse,
  pending: PendingCookie[]
): NextResponse {
  for (const { name, value, options } of pending) {
    response.cookies.set(name, value, toResponseCookieOptions(options));
  }
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Unknown catalogue slugs are settled before anything else, so the guard also
  // applies to paths that would otherwise fall through to `NextResponse.next()`.
  if (isUnknownSlugPath(pathname)) {
    return NextResponse.rewrite(new URL('/_not-found', request.url));
  }

  // A private quote link with no live quotation behind it is a 404, not a 200
  // shell with a "not available" body — a bogus token must not read as a real
  // quotation to anything that only looks at the status line.
  if (pathname === '/quotes' || pathname.startsWith('/quotes/')) {
    const token = quoteTokenFromPath(pathname);

    if (!token || !(await quoteTokenExists(token))) {
      return NextResponse.rewrite(new URL('/_not-found', request.url));
    }

    return NextResponse.next();
  }

  const isRfqApi = pathname === '/api/rfq';
  // `/api/rfq` accepts POST from the public RFQ form — only guard the read.
  const isRfqApiRead =
    isRfqApi && (request.method === 'GET' || request.method === 'HEAD');
  const isTradeDesk =
    pathname === '/trade-desk' || pathname.startsWith('/trade-desk/');
  // The portal dashboard is for any signed-in user, buyer or seller.
  const isDashboard =
    pathname === '/dashboard' || pathname.startsWith('/dashboard/');

  // The admin ERP portals: `/admin` (including `/admin/login` and
  // `/admin/logout`), and the `/staff` permission screen.
  const isAdminLoginPath = pathname === '/admin/login';
  const isAdmin =
    (pathname === '/admin' || pathname.startsWith('/admin/')) &&
    !isAdminLoginPath;
  const isStaff =
    pathname === '/staff' || pathname.startsWith('/staff/');

  if (!isRfqApiRead && !isTradeDesk && !isDashboard && !isAdmin && !isStaff) {
    return NextResponse.next();
  }

  // The admin/staff portals authenticate with their own env-credential cookie,
  // so they never need a Supabase call. Handle them up front and short-circuit.
  if (isAdmin || isStaff) {
    const cookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const role = verifyAdminSession(cookie);

    // `admin` may enter both; `staff` may enter `/staff` only.
    const allowed =
      (isAdmin && role === 'admin') ||
      (isStaff && (role === 'admin' || role === 'staff'));

    if (allowed) {
      return NextResponse.next();
    }

    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = ADMIN_LOGIN_PATH;
    loginUrl.search = '';
    // Remember where they were headed so sign-in can bounce them back.
    loginUrl.searchParams.set('next', `${pathname}${search}`);

    return NextResponse.redirect(loginUrl);
  }

  const pending: PendingCookie[] = [];

  let session = { signedIn: false, staff: false };
  try {
    session = await readSession(request, pending);
  } catch (error) {
    // Fail closed: an unexpected error must not unlock anything.
    console.error('[proxy] session check failed:', error);
    session = { signedIn: false, staff: false };
  }

  /** Send an anonymous visitor to the portal login, remembering the target. */
  const toPortalLogin = () => {
    const url = request.nextUrl.clone();
    url.pathname = PORTAL_LOGIN_PATH;
    url.search = '';
    url.searchParams.set('next', `${pathname}${search}`);
    return applyPendingCookies(NextResponse.redirect(url), pending);
  };

  // --- The portal dashboard: any signed-in user -----------------------------
  if (isDashboard) {
    return session.signedIn
      ? applyPendingCookies(NextResponse.next(), pending)
      : toPortalLogin();
  }

  // --- The trade desk: staff OR any signed-in merchant ----------------------
  //
  // A merchant is not staff: `/trade-desk` is *their* ERP. Any authenticated
  // Supabase user is allowed here because the first visit bootstraps their own
  // tenant — `bootstrapMerchant()` inserts into `merchants` and
  // `merchant_members`, and both INSERT policies are written to permit exactly
  // that (`owner_user_id = auth.uid()`).
  //
  // Access is the only thing this file grants. What they can *see* is decided
  // by RLS: `is_merchant_member()` scopes every ERP table to their own
  // merchant, the buyer-inquiry ledger additionally requires
  // `app_metadata.staff`, and a cross-tenant read or write is rejected by the
  // database (SQLSTATE 42501) — not merely hidden by the UI.
  if (isTradeDesk) {
    return session.signedIn
      ? applyPendingCookies(NextResponse.next(), pending)
      : toPortalLogin();
  }

  // --- The inquiry feed: staff only -----------------------------------------
  if (!session.staff) {
    // An API client gets a 401, not a redirect to a login page.
    return applyPendingCookies(
      NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
      pending
    );
  }

  return applyPendingCookies(NextResponse.next(), pending);
}

export const config = {
  matcher: [
    '/trade-desk/:path*',
    '/dashboard/:path*',
    '/api/rfq',
    // The env-credential ERP portals. `/admin/login` is intentionally left
    // reachable (the proxy excludes it) so unauthenticated visitors can sign in.
    '/admin/:path*',
    '/staff/:path*',
    // The catalogue's dynamic-param routes. The proxy answers an unknown slug
    // with a 404 before the route renders (see `isUnknownSlugPath`); known
    // slugs fall through untouched.
    '/products/:path*',
    '/brands/:path*',
    // The desk's private quote links. The proxy settles an unknown token with a
    // real 404 (see `quoteTokenExists`); a live token falls through untouched.
    '/quotes/:path*',
  ],
};
