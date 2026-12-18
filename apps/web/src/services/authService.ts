import { createSupabaseServerClient } from '@/lib/supabaseServer';

/**
 * Staff authentication for the trade desk.
 *
 * A user is "staff" when their Supabase `app_metadata` carries
 * `staff: true`. That flag is set by an admin in `auth.users.raw_app_meta_data`
 * and is copied verbatim into every access token the Auth server issues, so it
 * is signed by Supabase and cannot be forged by the client.
 *
 * The same flag is what the `rfq_inquiries` RLS policy reads
 * (`auth.jwt() -> 'app_metadata' ->> 'staff'`), so the app check and the
 * database check are driven by one source of truth.
 *
 * IMPORTANT: the check reads the **verified** JWT via `getClaims()`, never
 * `getSession().session.user.app_metadata`. A session read out of a cookie is
 * exactly the kind of untrusted input `getClaims()` exists to verify — the
 * auth-js source itself wraps the server-side session user in an
 * "insecure user warning proxy" for exactly this reason.
 */

export interface StaffIdentity {
  /** The user's id (the `sub` claim). */
  id: string;
  /** The user's email, when the token carries one. */
  email: string | null;
}

/**
 * Resolve the signed-in staff member, or `null` when the request is anonymous
 * or the account is not flagged as staff.
 *
 * Returns `null` rather than throwing on a bad token: an expired or tampered
 * session is an ordinary "not signed in" case for a guard, not a server error.
 */
export async function getStaffIdentity(): Promise<StaffIdentity | null> {
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims) return null;

  const claims = data.claims;
  const appMetadata = (claims as { app_metadata?: { staff?: unknown } })
    .app_metadata;

  if (appMetadata?.staff !== true) return null;

  return {
    id: claims.sub,
    email: typeof claims.email === 'string' ? claims.email : null,
  };
}

/** True when the request carries a valid staff session. */
export async function isStaff(): Promise<boolean> {
  return (await getStaffIdentity()) !== null;
}

/**
 * True when the request carries a valid Supabase session, of any kind
 * (buyer, seller or staff).
 *
 * Reads the *verified* claims only, so it has no side effects — unlike
 * `getCurrentProfile()`, which will seed a profile row when one is missing.
 * Used by the `/trade-desk` guard, which must not write on a read.
 */
export async function isSignedIn(): Promise<boolean> {
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.auth.getClaims();

  return !error && Boolean(data?.claims);
}

/**
 * True when the caller may read tenant-scoped financial data (the Phase A
 * register / ageing views): a verified **staff** member, or a signed-in user who
 * belongs to at least one **merchant tenant** (a `merchant_members` row of their
 * own, or a tenant they own).
 *
 * Strictly **read-only** — unlike `getCurrentProfile()` it never seeds a profile
 * and unlike `bootstrapMerchant()` it never mints a tenant, so it is safe to call
 * on a read path.
 *
 * This is a gate on *whether to attempt the read at all*, not an authorization
 * of which rows may be seen: RLS and the `security_invoker = true` views remain
 * the final authority, so a caller who passes still sees exactly the rows their
 * policies allow (a cross-tenant read stays SQLSTATE 42501 / empty).
 */
export async function isStaffOrMerchantMember(): Promise<boolean> {
  if (await getStaffIdentity()) return true;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const uid = error ? null : (data?.claims?.sub ?? null);
  if (!uid) return false;

  // RLS scopes `merchant_members` to the caller's own rows, so a user with no
  // membership gets an empty list here and is refused below.
  const { data: membership } = await supabase
    .from('merchant_members')
    .select('merchant_id')
    .eq('user_id', uid)
    .limit(1);
  if (membership && membership.length > 0) return true;

  // Owning a tenant without the membership row still counts.
  const { data: owned } = await supabase
    .from('merchants')
    .select('id')
    .eq('owner_user_id', uid)
    .limit(1);
  return Boolean(owned && owned.length > 0);
}
