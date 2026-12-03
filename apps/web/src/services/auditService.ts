import { createSupabaseServerClient } from '@/lib/supabaseServer';
import { getStaffIdentity } from './authService';
import {
  auditTotals,
  buildAuditEvents,
  checkIntegrity,
  issueKeysForAudit,
  recomputeRunTotals,
  tenantRollup,
  tenantRollupTotals,
  voucherKey,
  type AuditEvent,
  type DocumentStatusEventRow,
  type ErpDocumentLite,
  type IntegrityReport,
  type LedgerEntryRow,
  type MerchantLite,
  type ModerationActionRow,
  type OrderLite,
  type OrderStatusEventRow,
  type RecomputeRunRow,
  type StockItemLite,
  type StockMovementLite,
  type TenantRollup,
} from '@/lib/auditMath';

/**
 * Staff audit desk data access — READ ONLY, staff only.
 *
 * Access is enforced twice, exactly like the moderation desk:
 *
 *   1. `getStaffIdentity()` re-verifies the **Supabase** session and reads
 *      `app_metadata.staff` from the *verified* JWT. Without it this module
 *      returns `null` and never touches the database.
 *   2. Every read runs on the **session-bound** client, so PostgREST evaluates
 *      it as the signed-in `authenticated` role and RLS is the final authority.
 *
 * On (2): the ERP tenant tables (`ledger_entries`, `stock_movements`,
 * `erp_document_status_events`, `erp_documents`) are scoped by
 * `is_merchant_member(merchant_id)`, which a staff account is not — so a
 * cross-tenant read returns **zero rows** until the additive staff-read
 * policies in migration `021` are applied. This module does not pretend
 * otherwise: it reports what it actually read (`counts`) and flags when the ERP
 * trail is empty, so the desk can say "no activity yet, or 021 is not applied"
 * instead of inventing a clean bill of health.
 *
 * The public trails (`orders`, `order_status_events`) already carry staff-read
 * policies, so that half of the audit works today.
 */

/** Rows read per trail. Enough for a real investigation, bounded for a page. */
export const AUDIT_WINDOW = 300;

/** Vouchers re-fetched when the window may have cut them. Bounded on purpose. */
const MAX_BOUNDARY_VOUCHERS = 8;

export interface StaffAuditSnapshot {
  staff: { id: string; email: string | null };
  window: number;
  /** True when a trail hit the window, so older rows are not in view. */
  truncated: {
    ledger: boolean;
    movements: boolean;
    documentEvents: boolean;
    orderEvents: boolean;
  };
  /** The whole trail in view, newest first. The client filters/searches it. */
  events: AuditEvent[];
  integrity: IntegrityReport;
  totals: ReturnType<typeof auditTotals>;
  /** Audit keys that an integrity fault points at (for the "only issues" view). */
  issueKeys: string[];
  /** One row per tenant (M4-A) — the roll-up view over the rows above. */
  tenants: TenantRollup[];
  /** Desk-level totals across `tenants`. */
  tenantTotals: ReturnType<typeof tenantRollupTotals>;
  /** Tenants seen in the trail, for the filter picker. */
  merchants: { id: string; name: string }[];
  counts: {
    ledgerEntries: number;
    stockMovements: number;
    documentEvents: number;
    orderEvents: number;
    orders: number;
    stockItems: number;
    moderationActions: number;
    /** Recompute runs in view (`trust_recompute_runs`). */
    recomputeRuns: number;
  };
  /**
   * False when `moderation_actions` could not be read. Migration 023 may simply
   * not be applied yet, which is not an error worth alarming the desk about —
   * it is reported as its own flag so the trail can say so plainly.
   */
  moderationLogAvailable: boolean;
  /**
   * The recompute's own run history (`trust_recompute_runs`, migration 024),
   * newest first. Read-only here: the desk displays it and never writes it.
   */
  recomputeRuns: RecomputeRunRow[];
  recomputeRunTotals: ReturnType<typeof recomputeRunTotals>;
  /** False when migration 024 is not applied yet — reported, never alarmed. */
  recomputeLogAvailable: boolean;
  /** True when a read failed — reported separately from "no rows". */
  readError: boolean;
  /**
   * Where this window sits in time. `oldest` is the oldest row in view, so
   * "load older" asks for rows before it; `hasMore` says whether any trail hit
   * the window, i.e. whether an older slice exists to ask for.
   */
  cursor: {
    /** The `before` this window was opened with, if any. */
    before: string | null;
    /** The oldest timestamp in view (null when nothing was read). */
    oldest: string | null;
    hasMore: boolean;
  };
  /**
   * True when every ERP tenant table came back empty. With a staff session that
   * means either the platform genuinely has no ERP activity yet, or migration
   * `021` (staff cross-tenant read) is not applied — the two are
   * indistinguishable from PostgREST, so the UI says both rather than guess.
   */
  erpTrailEmpty: boolean;
}

interface Result<T> {
  rows: T[];
  truncated: boolean;
  error: boolean;
}

/**
 * Await one bounded read. A failure is reported as an error rather than an
 * empty trail, so "we could not look" never masquerades as "nothing to see".
 */
async function readWindow<T>(
  query: PromiseLike<{ data: T[] | null; error: unknown }>,
  limit = AUDIT_WINDOW
): Promise<Result<T>> {
  const { data, error } = await query;
  if (error) return { rows: [], truncated: false, error: true };
  const rows = data ?? [];
  return { rows, truncated: rows.length >= limit, error: false };
}

/** A ledger row needs a stable voucher key even when `voucher_ref` is missing. */
const ledgerRow = (r: Record<string, unknown>): LedgerEntryRow => {
  const id = String(r.id);
  const ref = (r.voucher_ref as string | null) ?? null;
  return {
    id,
    merchant_id: String(r.merchant_id),
    entry_date: String(r.entry_date ?? ''),
    account_type: String(r.account_type ?? ''),
    party_id: (r.party_id as string | null) ?? null,
    party_name: (r.party_name as string | null) ?? null,
    voucher_type: String(r.voucher_type ?? ''),
    // A null ref must not be grouped with other null refs — that would invent an
    // imbalance across unrelated rows, so each ref-less row stands alone.
    voucher_ref: ref && ref.trim() !== '' ? ref : `#${id.slice(0, 10)}`,
    document_id: (r.document_id as string | null) ?? null,
    narration: (r.narration as string | null) ?? null,
    debit_inr: Number(r.debit_inr ?? 0),
    credit_inr: Number(r.credit_inr ?? 0),
    created_by: (r.created_by as string | null) ?? null,
    created_at: String(r.created_at ?? ''),
  };
};

/**
 * Apply the paging cursor to a PostgREST builder.
 *
 * The builders differ by table, so the cast is confined here: every one of them
 * exposes `lt`, and narrowing the window is the only thing this does. Without a
 * cursor the query is returned untouched, so the first page is unchanged.
 */
function withBefore<T>(query: T, before?: string): T {
  if (!before) return query;
  return (query as unknown as { lt(column: string, value: string): T }).lt('created_at', before);
}

export async function getStaffAuditSnapshot(
  options: { before?: string } = {}
): Promise<StaffAuditSnapshot | null> {
  const staff = await getStaffIdentity();
  if (!staff) return null;

  const before = options.before && options.before.trim() !== '' ? options.before : undefined;

  const supabase = await createSupabaseServerClient();

  // Bounded, newest-first reads, issued together. When a cursor is given, only
  // rows older than it are read — that is the whole paging mechanism.
  const [ledgerRes, movementRes, docEventRes, docRes, orderRes, orderEventRes, itemRes, merchantRes, moderationRes, recomputeRes] =
    await Promise.all([
      readWindow<Record<string, unknown>>(
        withBefore(
          supabase.from('ledger_entries').select('*').order('created_at', { ascending: false }).limit(AUDIT_WINDOW),
          before
        )
      ),
      readWindow<StockMovementLite>(
        withBefore(
          supabase.from('stock_movements').select('*').order('created_at', { ascending: false }).limit(AUDIT_WINDOW),
          before
        )
      ),
      readWindow<DocumentStatusEventRow>(
        withBefore(
          supabase.from('erp_document_status_events').select('*').order('created_at', { ascending: false }).limit(AUDIT_WINDOW),
          before
        )
      ),
      readWindow<ErpDocumentLite>(
        withBefore(
          supabase.from('erp_documents').select('*').order('created_at', { ascending: false }).limit(AUDIT_WINDOW),
          before
        )
      ),
      readWindow<OrderLite>(
        withBefore(supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(AUDIT_WINDOW), before)
      ),
      readWindow<OrderStatusEventRow>(
        withBefore(
          supabase.from('order_status_events').select('*').order('created_at', { ascending: false }).limit(AUDIT_WINDOW),
          before
        )
      ),
      // Reference data, not a trail: items and tenants are read whole, because a
      // paged window should still be able to name the thing a row refers to.
      readWindow<StockItemLite>(supabase.from('stock_items').select('*').limit(AUDIT_WINDOW)),
      readWindow<MerchantLite>(supabase.from('merchants').select('id, legal_name').limit(AUDIT_WINDOW)),
      // Migration 023's log. Absent until it is applied, which is not an error:
      // the result is only ever reported as `moderationLogAvailable: false`.
      readWindow<ModerationActionRow>(
        withBefore(
          supabase.from('moderation_actions').select('*').order('created_at', { ascending: false }).limit(AUDIT_WINDOW),
          before
        )
      ),
      // The recompute's run history (migration 024). Its timestamp column is
      // `started_at`, not `created_at`, so the trail cursor does not apply: this
      // is a short, desk-level list of runs rather than a paged trail.
      readWindow<RecomputeRunRow>(
        supabase.from('trust_recompute_runs').select('*').order('started_at', { ascending: false }).limit(AUDIT_WINDOW)
      ),
    ]);

  let ledger = ledgerRes.rows.map(ledgerRow);

  /**
   * Window safety for the ledger. A voucher is judged only when it is whole; a
   * voucher cut by the window would otherwise be reported unbalanced, which is a
   * false alarm on sound books. Voucher rows are written together, so the ones
   * at risk are those sharing the oldest timestamp in view — plus any voucher
   * showing a single row here. Both are re-fetched in full (bounded), and any
   * that still cannot be completed is marked partial and deliberately not
   * judged.
   */
  const partialVouchers = new Set<string>();
  if (ledgerRes.truncated && ledger.length > 0) {
    const boundaryAt = ledger.reduce(
      (oldest, r) => (r.created_at < oldest ? r.created_at : oldest),
      ledger[0].created_at
    );

    const byVoucher = new Map<string, LedgerEntryRow[]>();
    for (const r of ledger) {
      const key = voucherKey(r.merchant_id, r.voucher_ref);
      byVoucher.set(key, [...(byVoucher.get(key) ?? []), r]);
    }

    const suspects = [...byVoucher.entries()]
      .filter(([, rows]) => rows.some((r) => r.created_at === boundaryAt) || rows.length === 1)
      .slice(0, MAX_BOUNDARY_VOUCHERS);

    for (const [key, rows] of suspects) {
      const first = rows[0];
      // A ref-less row has no voucher to complete (and no real ref to query).
      if (first.voucher_ref.startsWith('#')) continue;

      const complete = await readWindow<Record<string, unknown>>(
        supabase
          .from('ledger_entries')
          .select('*')
          .eq('merchant_id', first.merchant_id)
          .eq('voucher_ref', first.voucher_ref)
          .limit(500),
        500
      );

      if (complete.error) {
        partialVouchers.add(key);
        continue;
      }
      // Swap this voucher's windowed rows for the complete set — concatenating
      // without removing the originals would double-count the voucher.
      ledger = ledger.filter((r) => voucherKey(r.merchant_id, r.voucher_ref) !== key);
      ledger = ledger.concat(complete.rows.map(ledgerRow));
    }
  }

  const stockMovements = movementRes.rows;
  const stockItems = itemRes.rows;
  const documentStatusEvents = docEventRes.rows;
  const documents = docRes.rows;
  const orderStatusEvents = orderEventRes.rows;
  const orders = orderRes.rows;
  const merchants = merchantRes.rows;

  const integrity = checkIntegrity({
    ledger,
    stockItems,
    stockMovements,
    partialVouchers,
    // The item-vs-trail comparison needs an item's whole history; with a cut
    // window it would compare a stale balance, so it is skipped instead.
    checkItemQuantity: !movementRes.truncated,
  });

  // M4-A: the same rows, folded per tenant. It takes the *same* partial-voucher
  // set and window flag as `integrity`, so the roll-up's findings can never
  // disagree with the flat report — one definition of "in balance", two views.
  const tenants = tenantRollup({
    ledger,
    stockItems,
    stockMovements,
    documents,
    documentStatusEvents,
    merchants,
    partialVouchers,
    checkItemQuantity: !movementRes.truncated,
  });

  const events = buildAuditEvents({
    ledger,
    stockMovements,
    stockItems,
    documentStatusEvents,
    documents,
    orderStatusEvents,
    orders,
    moderationActions: moderationRes.rows,
    merchants,
  });

  const counts = {
    ledgerEntries: ledger.length,
    stockMovements: stockMovements.length,
    documentEvents: documentStatusEvents.length,
    orderEvents: orderStatusEvents.length,
    orders: orders.length,
    stockItems: stockItems.length,
    moderationActions: moderationRes.rows.length,
    recomputeRuns: recomputeRes.rows.length,
  };

  const merchantOptions = new Map<string, string>();
  for (const m of merchants) merchantOptions.set(m.id, m.legal_name ?? m.id);
  for (const e of events) {
    if (e.merchantId && !merchantOptions.has(e.merchantId)) {
      merchantOptions.set(e.merchantId, e.merchantName ?? e.merchantId);
    }
  }

  /* Paging: the oldest row in view is where the next "load older" starts, and a
     window that hit its limit is what tells the desk an older slice exists. */
  const oldest = [
    ...ledger.map((r) => r.created_at),
    ...stockMovements.map((r) => r.created_at),
    ...documentStatusEvents.map((e) => e.created_at),
    ...orders.map((o) => o.created_at),
    ...orderStatusEvents.map((e) => e.created_at),
    ...moderationRes.rows.map((e) => e.created_at),
  ]
    .filter(Boolean)
    .reduce<string | null>((min, at) => (min === null || at < min ? at : min), null);

  const hasMore =
    ledgerRes.truncated ||
    movementRes.truncated ||
    docEventRes.truncated ||
    orderRes.truncated ||
    orderEventRes.truncated ||
    moderationRes.truncated;

  return {
    staff: { id: staff.id, email: staff.email },
    window: AUDIT_WINDOW,
    truncated: {
      ledger: ledgerRes.truncated,
      movements: movementRes.truncated,
      documentEvents: docEventRes.truncated,
      orderEvents: orderEventRes.truncated,
    },
    events,
    integrity,
    totals: auditTotals(events),
    issueKeys: [...issueKeysForAudit(integrity, stockMovements)],
    tenants,
    tenantTotals: tenantRollupTotals(tenants),
    merchants: [...merchantOptions.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    counts,
    moderationLogAvailable: !moderationRes.error,
    recomputeRuns: recomputeRes.rows,
    recomputeRunTotals: recomputeRunTotals(recomputeRes.rows),
    recomputeLogAvailable: !recomputeRes.error,
    cursor: { before: before ?? null, oldest, hasMore },
    readError:
      ledgerRes.error ||
      movementRes.error ||
      docEventRes.error ||
      docRes.error ||
      orderRes.error ||
      orderEventRes.error ||
      itemRes.error ||
      merchantRes.error,
    erpTrailEmpty: counts.ledgerEntries === 0 && counts.stockMovements === 0 && counts.documentEvents === 0,
  };
}
