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
   * One row per tenant from `staff_erp_integrity()` (migration 038) — the desk's
   * **only** ERP view now. Migration 038 dropped the raw staff read policies on
   * the ERP tables, so there are no ERP rows to page through; these are counts,
   * and they are counts of the whole table rather than of a window.
   */
  erpIntegrity: ErpIntegrityRow[];
  /** False when the aggregate read failed — reported, never swallowed. */
  erpIntegrityAvailable: boolean;
  /**
   * Integrity signals summed across tenants: negative stock, ledger rows with
   * no document behind them, and non-draft documents with no status event.
   */
  erpAggregateFindings: number;
  /**
   * True when the aggregate returned no tenants at all. This replaces the old
   * "ERP trail came back empty" flag, whose stated cause — migration `021` not
   * being applied — can no longer happen.
   */
  erpTrailEmpty: boolean;
}

/** One tenant's row from `staff_erp_integrity()` — counts only, by design. */
export interface ErpIntegrityRow {
  merchantId: string;
  ledgerEntries: number;
  stockItems: number;
  stockMovements: number;
  documents: number;
  documentStatusEvents: number;
  negativeStockItems: number;
  ledgerRowsWithoutDocument: number;
  documentsWithoutStatusEvent: number;
  latestActivityAt: string | null;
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

/**
 * The aggregate row mapper. Migration 038 removed the raw staff reads on the ERP
 * tables, so nothing here maps a ledger/stock row any more — the desk reads
 * counts through `staff_erp_integrity()` and this is the only shape it gets.
 */
const erpIntegrityRow = (r: Record<string, unknown>): ErpIntegrityRow => ({
  merchantId: String(r.merchant_id ?? ''),
  ledgerEntries: Number(r.ledger_entries ?? 0),
  stockItems: Number(r.stock_items ?? 0),
  stockMovements: Number(r.stock_movements ?? 0),
  documents: Number(r.documents ?? 0),
  documentStatusEvents: Number(r.document_status_events ?? 0),
  negativeStockItems: Number(r.negative_stock_items ?? 0),
  ledgerRowsWithoutDocument: Number(r.ledger_rows_without_document ?? 0),
  documentsWithoutStatusEvent: Number(r.documents_without_status_event ?? 0),
  latestActivityAt: (r.latest_activity_at as string | null) ?? null,
});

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
  // The ERP tables are no longer read row-wise: migration 038 made each tenant's
  // ledger, stock, movements, documents and status events private to that tenant,
  // and the desk's whole ERP view is now one aggregate call per page load. The
  // public trails (orders, order status, moderation, tenants, recompute runs)
  // keep their own staff policies and are still read as rows.
  const [orderRes, orderEventRes, merchantRes, moderationRes, recomputeRes, erpRes] =
    await Promise.all([
      readWindow<OrderLite>(
        withBefore(supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(AUDIT_WINDOW), before)
      ),
      readWindow<OrderStatusEventRow>(
        withBefore(
          supabase.from('order_status_events').select('*').order('created_at', { ascending: false }).limit(AUDIT_WINDOW),
          before
        )
      ),
      // Reference data, not a trail: tenants are read whole, because a paged
      // window should still be able to name the thing a row refers to.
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
      // THE ERP VIEW (migration 038): per-tenant counts and integrity signals,
      // and nothing else. A failure here is reported through
      // `erpIntegrityAvailable`, never dressed up as an empty-but-clean desk.
      readWindow<Record<string, unknown>>(supabase.rpc('staff_erp_integrity'), AUDIT_WINDOW),
    ]);

  // The ERP trails are deliberately not read row-wise any more (migration 038).
  // They stay declared so the checks below keep their explicit types and simply
  // report on nothing, instead of silently changing shape.
  const ledger: LedgerEntryRow[] = [];
  const stockMovements: StockMovementLite[] = [];
  const stockItems: StockItemLite[] = [];
  const documentStatusEvents: DocumentStatusEventRow[] = [];
  const documents: ErpDocumentLite[] = [];

  /* The window-boundary voucher re-read that used to live here is gone with the
     raw reads: with no ledger rows in view there is no voucher to complete, and
     nothing can be wrongly blamed for being cut. */
  const partialVouchers = new Set<string>();

  const erpIntegrity = erpRes.rows.map(erpIntegrityRow);
  const erpAggregateFindings = erpIntegrity.reduce(
    (sum, r) => sum + r.negativeStockItems + r.ledgerRowsWithoutDocument + r.documentsWithoutStatusEvent,
    0
  );
  /** Whole-table counts, summed across tenants — not a window. */
  const erpTotals = erpIntegrity.reduce(
    (a, r) => ({
      ledgerEntries: a.ledgerEntries + r.ledgerEntries,
      stockItems: a.stockItems + r.stockItems,
      stockMovements: a.stockMovements + r.stockMovements,
      documents: a.documents + r.documents,
      documentStatusEvents: a.documentStatusEvents + r.documentStatusEvents,
    }),
    { ledgerEntries: 0, stockItems: 0, stockMovements: 0, documents: 0, documentStatusEvents: 0 }
  );

  const orderStatusEvents = orderEventRes.rows;
  const orders = orderRes.rows;
  const merchants = merchantRes.rows;

  const integrity = checkIntegrity({
    ledger,
    stockItems,
    stockMovements,
    partialVouchers,
    // Nothing to compare: no ERP rows are readable any more, so this runs over
    // empty trails and finds nothing. The aggregate panel carries the ERP check.
    checkItemQuantity: true,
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
    checkItemQuantity: true,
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
    // ERP figures come from the aggregate (whole tables). The rest are rows in view.
    ledgerEntries: erpTotals.ledgerEntries,
    stockMovements: erpTotals.stockMovements,
    documentEvents: erpTotals.documentStatusEvents,
    orderEvents: orderStatusEvents.length,
    orders: orders.length,
    stockItems: erpTotals.stockItems,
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
    ...orders.map((o) => o.created_at),
    ...orderStatusEvents.map((e) => e.created_at),
    ...moderationRes.rows.map((e) => e.created_at),
  ]
    .filter(Boolean)
    .reduce<string | null>((min, at) => (min === null || at < min ? at : min), null);

  // Only the readable trails can be paged now.
  const hasMore = orderRes.truncated || orderEventRes.truncated || moderationRes.truncated;

  return {
    staff: { id: staff.id, email: staff.email },
    window: AUDIT_WINDOW,
    // The ERP trails are not windowed any more — the aggregate counts whole
    // tables — so only the order trail can be cut.
    truncated: {
      ledger: false,
      movements: false,
      documentEvents: false,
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
    erpIntegrity,
    erpIntegrityAvailable: !erpRes.error,
    erpAggregateFindings,
    readError: orderRes.error || orderEventRes.error || merchantRes.error || erpRes.error,
    erpTrailEmpty: erpIntegrity.length === 0,
  };
}
