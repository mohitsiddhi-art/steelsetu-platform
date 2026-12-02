import { supabase } from '@/lib/supabase';
import { createSupabaseServerClient } from '@/lib/supabaseServer';
import { getStaffIdentity } from '@/services/authService';

/**
 * Order data access — Module 2, Part B.
 *
 * The lifecycle is a closed set of transitions, enforced in the database by
 * `validate_order_status_transition()` and mirrored here so a UI can only ever
 * offer a legal next state:
 *
 *   PLACED → UNDER_ADMIN_REVIEW → ASSIGNED_TO_SELLER → DISPATCHED → COMPLETED
 *   (CANCELLED is reachable from any non-terminal state and is terminal)
 *
 * Every change is written to `order_status_events` by trigger — that table is
 * the audit trail. Totals placed on an order are copied from the locked quote
 * and are never recomputed here.
 *
 * Server-only: placement goes through a SECURITY DEFINER RPC (token-authorised,
 * for a buyer with no staff JWT), and reads/writes use the session-bound client
 * so RLS is the authority. No payment custody is implied anywhere — the desk
 * settles offline.
 */

// Lifecycle constants and types live in a client-safe module (`lib/orderStatus`)
// so client components can use them without importing this server-only file.
import {
  LEGAL_TRANSITIONS,
  type AdvanceResult,
  type OrderEvent,
  type OrderStatus,
  type OrderSummary,
  type PlaceOrderResult,
} from '@/lib/orderStatus';

export * from '@/lib/orderStatus';

type OrderRow = {
  id: string;
  order_ref: string;
  status: string;
  buyer_name: string | null;
  buyer_company: string | null;
  supplier_name: string | null;
  quantity_tons: number | null;
  total_inr: number | null;
  placed_at: string;
  dispatched_at: string | null;
  completed_at: string | null;
  quote_id: string | null;
  rfq_id: string | null;
  notes: string | null;
};

function toOrder(row: OrderRow, events: OrderEvent[]): OrderSummary {
  return {
    id: row.id,
    orderRef: row.order_ref,
    status: row.status as OrderStatus,
    buyerName: row.buyer_name,
    buyerCompany: row.buyer_company,
    supplierName: row.supplier_name,
    quantityTons: row.quantity_tons,
    totalInr: row.total_inr,
    placedAt: row.placed_at,
    dispatchedAt: row.dispatched_at,
    completedAt: row.completed_at,
    quoteId: row.quote_id,
    rfqId: row.rfq_id,
    notes: row.notes,
    events,
  };
}

async function eventsFor(orderIds: string[]): Promise<Map<string, OrderEvent[]>> {
  const map = new Map<string, OrderEvent[]>();
  if (orderIds.length === 0) return map;

  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('order_status_events')
    .select('order_id, from_status, to_status, note, actor_role, created_at')
    .in('order_id', orderIds)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('[orderService] events read failed:', error.message);
    return map;
  }

  for (const row of data ?? []) {
    const list = map.get(row.order_id) ?? [];
    list.push({
      fromStatus: row.from_status,
      toStatus: row.to_status,
      note: row.note,
      actorRole: row.actor_role,
      createdAt: row.created_at,
    });
    map.set(row.order_id, list);
  }
  return map;
}

/**
 * Convert a private quote into an order. Token-authorised — works for a buyer
 * with no account — via `place_order_from_quote()`. Idempotent per quote and
 * copies the locked total verbatim.
 */
export async function placeOrderFromQuote(
  token: string,
  note?: string | null
): Promise<PlaceOrderResult> {
  if (!token) return { ok: false, error: 'Missing quote token.' };

  const { data, error } = await supabase.rpc('place_order_from_quote', {
    p_token: token,
    p_note: note?.trim() || null,
  });

  if (error) {
    console.error('[orderService] placeOrderFromQuote failed:', error.message);
    return { ok: false, error: 'unavailable' };
  }

  const payload = (data ?? {}) as {
    ok?: boolean;
    error?: string;
    order_ref?: string;
    status?: string;
    id?: string;
    already?: boolean;
  };

  if (!payload.ok) {
    return { ok: false, error: payload.error ?? 'failed', status: payload.status as OrderStatus };
  }

  return {
    ok: true,
    orderRef: payload.order_ref,
    status: payload.status as OrderStatus,
    id: payload.id,
    already: payload.already,
  };
}

/** The signed-in buyer's own orders, with their full status history. */
export async function getMyOrders(): Promise<OrderSummary[]> {
  const client = await createSupabaseServerClient();

  const { data: claims } = await client.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return [];

  const { data, error } = await client
    .from('orders')
    .select('*')
    .eq('buyer_user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    console.error('[orderService] getMyOrders failed:', error.message);
    return [];
  }

  const rows = (data ?? []) as OrderRow[];
  const events = await eventsFor(rows.map((r) => r.id));
  return rows.map((r) => toOrder(r, events.get(r.id) ?? []));
}

/** Every recent order — staff only (RLS enforces). */
export async function getStaffOrders(): Promise<OrderSummary[]> {
  const staff = await getStaffIdentity();
  if (!staff) return [];

  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    console.error('[orderService] getStaffOrders failed:', error.message);
    return [];
  }

  const rows = (data ?? []) as OrderRow[];
  const events = await eventsFor(rows.map((r) => r.id));
  return rows.map((r) => toOrder(r, events.get(r.id) ?? []));
}

/**
 * Advance an order to its next state. Staff only — the `orders` UPDATE policy
 * is staff-scoped, and `validate_order_status_transition()` refuses anything
 * that is not a legal transition, so an invalid request fails closed.
 *
 * The status change is audited by trigger; a staff note is appended to
 * `orders.notes` (a second update with no status change, so no duplicate
 * event is emitted).
 */
export async function advanceOrderStatus(
  orderId: string,
  next: OrderStatus,
  note?: string | null
): Promise<AdvanceResult> {
  const staff = await getStaffIdentity();
  if (!staff) return { ok: false, error: 'Not authorised. Staff sign-in required.' };

  const client = await createSupabaseServerClient();

  const { data: current, error: readError } = await client
    .from('orders')
    .select('status, notes')
    .eq('id', orderId)
    .maybeSingle();

  if (readError || !current) {
    return { ok: false, error: 'Order not found.' };
  }

  const from = current.status as OrderStatus;
  if (!LEGAL_TRANSITIONS[from]?.includes(next)) {
    return { ok: false, error: `Illegal transition ${from} → ${next}.` };
  }

  const { error: writeError } = await client
    .from('orders')
    .update({ status: next, updated_at: new Date().toISOString() })
    .eq('id', orderId);

  if (writeError) {
    console.error('[orderService] advanceOrderStatus failed:', writeError.message);
    return { ok: false, error: 'The database refused that transition.' };
  }

  const trimmed = note?.trim();
  if (trimmed) {
    const merged = current.notes ? `${current.notes}\nDesk: ${trimmed}` : `Desk: ${trimmed}`;
    const { error: noteError } = await client
      .from('orders')
      .update({ notes: merged, updated_at: new Date().toISOString() })
      .eq('id', orderId);
    if (noteError) {
      // The status change already landed; a failed note must not read as a
      // failed transition.
      console.error('[orderService] order note append failed:', noteError.message);
    }
  }

  return { ok: true, status: next };
}
