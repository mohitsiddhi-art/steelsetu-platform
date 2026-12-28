import { createSupabaseServerClient } from '@/lib/supabaseServer';
import type { AppNotification, NotificationKind } from '@/types/notification';

/**
 * Notification data access — server-only.
 *
 * Reads go through the caller's session-bound client, so the RLS policies on
 * `public.notifications` are the authority: a member reads only rows addressed
 * to their own auth uid (`Owner read on notifications`), and staff with
 * `app_metadata.staff = true` may also read (`Staff read on notifications`).
 *
 * Writes are deliberately narrow:
 *   * marking read — a column-level UPDATE(read_at) grant plus the
 *     `notifications_guard` trigger (only null -> timestamp, nothing else moves);
 *   * creating rows — impossible for a client (no INSERT policy and no INSERT
 *     grant), so the only path is the SECURITY DEFINER `notify_tenant()` RPC,
 *     which re-checks tenant membership server-side.
 */

type NotificationRow = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  amount_inr: number | string | null;
  voucher_ref: string | null;
  party_name: string | null;
  read_at: string | null;
  created_at: string;
};

function toNumber(value: number | string | null): number | null {
  if (value === null) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function toNotification(row: NotificationRow): AppNotification {
  return {
    id: row.id,
    kind: row.kind as NotificationKind,
    title: row.title,
    body: row.body,
    href: row.href,
    amountInr: toNumber(row.amount_inr),
    voucherRef: row.voucher_ref,
    partyName: row.party_name,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

const SELECT_COLUMNS =
  'id, kind, title, body, href, amount_inr, voucher_ref, party_name, read_at, created_at';

/**
 * The caller's own auth uid, or `null` when the request is anonymous.
 *
 * Reads the *verified* claims, like `authService.isSignedIn()`. This exists so
 * the two mark-read writes below can name the owner in the query itself instead
 * of relying on the RLS policy to be the only thing standing between a caller
 * and somebody else's row.
 */
async function currentUserId(client: Awaited<ReturnType<typeof createSupabaseServerClient>>): Promise<string | null> {
  const { data, error } = await client.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  return String(data.claims.sub);
}

/** The caller's own feed, newest first. Never throws — returns [] instead. */
export async function getMyNotifications(limit = 20): Promise<AppNotification[]> {
  try {
    const client = await createSupabaseServerClient();
    const { data, error } = await client
      .from('notifications')
      .select(SELECT_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(Math.max(1, Math.min(limit, 50)));
    if (error) return [];
    return ((data ?? []) as NotificationRow[]).map(toNotification);
  } catch {
    return [];
  }
}

/** Unread badge count for the caller. Never throws — returns 0 instead. */
export async function getUnreadNotificationCount(): Promise<number> {
  try {
    const client = await createSupabaseServerClient();
    const { count, error } = await client
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .is('read_at', null);
    if (error) return 0;
    return count ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Mark one row read — the caller's own row, and nothing else.
 *
 * RLS (`Owner mark read on notifications`, `user_id = auth.uid()`) and the
 * column grant (`UPDATE (read_at)` only) already make another row unreachable.
 * The `.eq('user_id', …)` is here so the *query* says who owns the row too: a
 * future policy change, a different client, or a caller passing somebody else's
 * id should not be the moment this becomes a cross-account write.
 */
export async function markNotificationRead(id: string): Promise<boolean> {
  if (!id) return false;
  try {
    const client = await createSupabaseServerClient();
    const userId = await currentUserId(client);
    if (!userId) return false;
    const { error } = await client
      .from('notifications')
      .update({ read_at: new Date().toISOString() } as never)
      .eq('user_id', userId)
      .eq('id', id)
      .is('read_at', null);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Mark everything unread as read — for the caller only. Returns how many rows
 * moved.
 *
 * Same reasoning as above: the owner is named in the query, so this can never
 * sweep another account's feed even if the policy were loosened.
 */
export async function markAllNotificationsRead(): Promise<number> {
  try {
    const client = await createSupabaseServerClient();
    const userId = await currentUserId(client);
    if (!userId) return 0;
    const { data, error } = await client
      .from('notifications')
      .update({ read_at: new Date().toISOString() } as never)
      .eq('user_id', userId)
      .is('read_at', null)
      .select('id');
    if (error) return 0;
    return (data ?? []).length;
  } catch {
    return 0;
  }
}

export interface EmitTenantNotificationInput {
  merchantId: string;
  kind: NotificationKind;
  title: string;
  body?: string | null;
  href?: string | null;
  amountInr?: number | null;
  voucherRef?: string | null;
  partyName?: string | null;
}

/**
 * Fan a notification out to every member of the tenant via `notify_tenant()`.
 *
 * Best-effort by design: a notification that fails must never turn a posted
 * voucher (money already in the append-only ledger) into a failure, so every
 * error is swallowed and reported as 0. Returns the number of rows the RPC
 * created.
 */
export async function emitTenantNotification(
  input: EmitTenantNotificationInput
): Promise<number> {
  try {
    if (!input.merchantId || !input.title) return 0;
    const client = await createSupabaseServerClient();
    // `notify_tenant` was added in migration 029 and is not in the generated
    // Database types yet, so the RPC name/args are cast at this boundary.
    const { data, error } = await client.rpc(
      'notify_tenant' as never,
      {
        p_merchant_id: input.merchantId,
        p_kind: input.kind,
        p_title: input.title,
        p_body: input.body ?? null,
        p_href: input.href ?? null,
        p_amount_inr: input.amountInr ?? null,
        p_voucher_ref: input.voucherRef ?? null,
        p_party_name: input.partyName ?? null,
      } as never
    );
    if (error) return 0;
    return typeof data === 'number' ? data : 0;
  } catch {
    return 0;
  }
}
