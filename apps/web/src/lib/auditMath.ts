/**
 * ERP audit maths — pure functions over the append-only trails and the
 * double-entry ledger.
 *
 * Same convention as `reportMath.ts` and `stockMath.ts`: no DB client, no React,
 * no `next/*`, so every rule can be exercised with fixtures.
 * `services/auditService.ts` fetches the rows (as a staff session, so RLS is the
 * authority) and delegates the judgement here.
 *
 * Two jobs:
 *
 *   1. **Integrity.** The books are only trustworthy if they can be proved:
 *      every voucher's debits must equal its credits, every movement's
 *      `balance_after` must equal the running sum before it, and the last one
 *      must agree with `stock_items.quantity`. Anything that fails is reported
 *      with the exact rows — never silently repaired, because both trails are
 *      append-only and a correction is a new opposite entry.
 *   2. **Trail search.** The four trails are normalised into one flat
 *      `AuditEvent` shape ("who, when, what changed") so one search box and one
 *      CSV can span them.
 *
 * All of this is READ-ONLY. Nothing in this module writes anything anywhere.
 */

const num = (v: string | number | null | undefined) => {
  const n = typeof v === 'number' ? v : parseFloat(v ?? '');
  return Number.isFinite(n) ? n : 0;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Half a paisa is rounding dust; more than that is a real discrepancy. */
export const EPSILON_INR = 0.004;

/* ------------------------------------------------------------------ rows --- */

export interface LedgerEntryRow {
  id: string;
  merchant_id: string;
  entry_date: string;
  account_type: string;
  party_id?: string | null;
  party_name?: string | null;
  voucher_type: string;
  voucher_ref: string;
  document_id?: string | null;
  narration?: string | null;
  debit_inr?: number | string | null;
  credit_inr?: number | string | null;
  created_by?: string | null;
  created_at: string;
}

export interface StockItemLite {
  id: string;
  sku: string;
  description?: string | null;
  uom?: string | null;
  quantity?: number | string | null;
  avg_cost_per_unit?: number | string | null;
  reorder_level?: number | string | null;
  merchant_id?: string | null;
}

export interface StockMovementLite {
  id: string;
  merchant_id: string;
  stock_item_id: string;
  document_id?: string | null;
  movement_type: string;
  quantity_delta?: number | string | null;
  balance_after?: number | string | null;
  reason?: string | null;
  created_by?: string | null;
  created_at: string;
}

export interface DocumentStatusEventRow {
  id: string;
  document_id: string;
  merchant_id: string;
  from_status?: string | null;
  to_status: string;
  actor?: string | null;
  note?: string | null;
  created_at: string;
}

export interface OrderStatusEventRow {
  id: string;
  order_id: string;
  from_status?: string | null;
  to_status: string;
  note?: string | null;
  actor_role?: string | null;
  actor_user_id?: string | null;
  created_at: string;
}

/**
 * One row of `public.moderation_actions` (migration 023) — one changed field.
 * Written by a trigger, so it exists even for actions taken by a code path that
 * forgot to log anything; SELECT-only to staff.
 */
export interface ModerationActionRow {
  id: string;
  created_at: string;
  actor?: string | null;
  actor_staff?: boolean | null;
  table_name: string;
  row_id: string;
  column_name: string;
  from_value?: string | null;
  to_value?: string | null;
  note?: string | null;
}

/**
 * One row of `public.trust_recompute_runs` (migration 024) — one recompute run.
 * Written by the recompute itself, append-only, staff-readable.
 */
export interface RecomputeRunRow {
  id: string;
  started_at: string;
  finished_at?: string | null;
  actor?: string | null;
  source: string;
  suppliers_updated?: number | string | null;
  badges_written?: number | string | null;
  badges_revoked?: number | string | null;
  badges_restored?: number | string | null;
  note?: string | null;
}

export interface OrderLite {
  id: string;
  order_ref?: string | null;
  buyer_name?: string | null;
  buyer_company?: string | null;
  supplier_name?: string | null;
  status?: string | null;
  total_inr?: number | string | null;
  created_at: string;
}

export interface ErpDocumentLite {
  id: string;
  merchant_id: string;
  doc_type: string;
  doc_number: string;
  party_name?: string | null;
  subtotal_inr?: number | string | null;
  freight_inr?: number | string | null;
  loading_inr?: number | string | null;
  discount_inr?: number | string | null;
  grand_total_inr?: number | string | null;
  status?: string | null;
  created_at: string;
}

export interface MerchantLite {
  id: string;
  legal_name?: string | null;
}

/* ------------------------------------------------------------- integrity --- */

export type LedgerIssueKind = 'unbalanced' | 'one_side_violation' | 'empty_entry' | 'single_sided_voucher';

export interface LedgerIssue {
  kind: LedgerIssueKind;
  merchantId: string;
  voucherRef: string;
  voucherType: string;
  debitInr: number;
  creditInr: number;
  differenceInr: number;
  rows: number;
  detail: string;
}

export interface LedgerVoucherSummary {
  merchantId: string;
  voucherRef: string;
  voucherType: string;
  entryDate: string;
  debitInr: number;
  creditInr: number;
  rows: number;
  balanced: boolean;
  /** True when the window may have cut this voucher's rows, so it cannot be judged. */
  partial: boolean;
}

/** The key a voucher is folded under: `merchantId::voucherRef`. */
export const voucherKey = (merchantId: string, voucherRef: string) => `${merchantId}::${voucherRef}`;

/**
 * Fold the ledger into vouchers. A voucher is the unit that must balance — an
 * individual row never does, by design (the DB enforces "exactly one side").
 *
 * `partial` marks vouchers the caller could not fetch in full (a bounded window
 * cut them), because judging one of those is how you invent a false alarm.
 */
export function ledgerVouchers(entries: LedgerEntryRow[], partial?: Set<string>): LedgerVoucherSummary[] {
  const byVoucher = new Map<string, LedgerVoucherSummary>();

  for (const e of entries) {
    const key = voucherKey(e.merchant_id, e.voucher_ref);
    const existing = byVoucher.get(key);
    const debit = round2(num(e.debit_inr));
    const credit = round2(num(e.credit_inr));

    if (existing) {
      existing.debitInr = round2(existing.debitInr + debit);
      existing.creditInr = round2(existing.creditInr + credit);
      existing.rows += 1;
      if (e.entry_date && e.entry_date < existing.entryDate) existing.entryDate = e.entry_date;
    } else {
      byVoucher.set(key, {
        merchantId: e.merchant_id,
        voucherRef: e.voucher_ref,
        voucherType: e.voucher_type,
        entryDate: e.entry_date,
        debitInr: debit,
        creditInr: credit,
        rows: 1,
        balanced: true,
        partial: partial?.has(key) ?? false,
      });
    }
  }

  const out = [...byVoucher.values()];
  for (const v of out) v.balanced = Math.abs(v.debitInr - v.creditInr) <= EPSILON_INR;
  return out.sort((a, b) => (a.entryDate < b.entryDate ? 1 : a.entryDate > b.entryDate ? -1 : 0));
}

/**
 * Every way the ledger can be wrong, most serious first:
 *   - `unbalanced` — the voucher's debits ≠ credits. The books do not close.
 *   - `single_sided_voucher` — a one-row voucher. Double entry needs two sides.
 *   - `one_side_violation` — a row with both sides filled (or the same side twice).
 *   - `empty_entry` — a row carrying neither a debit nor a credit.
 *
 * Vouchers listed in `partial` are skipped at voucher level: if the window may
 * have cut their rows, an imbalance is an artefact of the window, not the books.
 * Row-level faults are still reported, because those are visible per row.
 */
export function ledgerIssues(entries: LedgerEntryRow[], partial?: Set<string>): LedgerIssue[] {
  const issues: LedgerIssue[] = [];

  for (const e of entries) {
    const debit = round2(num(e.debit_inr));
    const credit = round2(num(e.credit_inr));
    const base = {
      merchantId: e.merchant_id,
      voucherRef: e.voucher_ref,
      voucherType: e.voucher_type,
      debitInr: debit,
      creditInr: credit,
      differenceInr: round2(debit - credit),
      rows: 1,
    };

    if (debit > EPSILON_INR && credit > EPSILON_INR) {
      issues.push({ ...base, kind: 'one_side_violation', detail: `Row ${e.id} has both a debit and a credit (${debit} / ${credit}); double entry needs exactly one side per row.` });
    } else if (debit <= EPSILON_INR && credit <= EPSILON_INR) {
      issues.push({ ...base, kind: 'empty_entry', detail: `Row ${e.id} carries neither a debit nor a credit, so it moves nothing.` });
    }
  }

  for (const v of ledgerVouchers(entries, partial)) {
    if (v.partial) continue;
    if (!v.balanced) {
      issues.push({
        kind: 'unbalanced',
        merchantId: v.merchantId,
        voucherRef: v.voucherRef,
        voucherType: v.voucherType,
        debitInr: v.debitInr,
        creditInr: v.creditInr,
        differenceInr: round2(v.debitInr - v.creditInr),
        rows: v.rows,
        detail: `${v.voucherType} ${v.voucherRef} debits ${v.debitInr} but credits ${v.creditInr} — out by ${round2(v.debitInr - v.creditInr)}.`,
      });
    } else if (v.rows < 2) {
      issues.push({
        kind: 'single_sided_voucher',
        merchantId: v.merchantId,
        voucherRef: v.voucherRef,
        voucherType: v.voucherType,
        debitInr: v.debitInr,
        creditInr: v.creditInr,
        differenceInr: 0,
        rows: v.rows,
        detail: `${v.voucherType} ${v.voucherRef} has only one row; a balanced voucher needs at least two.`,
      });
    }
  }

  const order: Record<LedgerIssueKind, number> = {
    unbalanced: 0,
    single_sided_voucher: 1,
    one_side_violation: 2,
    empty_entry: 3,
  };
  return issues.sort((a, b) => order[a.kind] - order[b.kind] || a.voucherRef.localeCompare(b.voucherRef));
}

export type StockIssueKind = 'balance_mismatch' | 'sequence_out_of_order' | 'type_sign_mismatch' | 'item_quantity_mismatch';

export interface StockIssue {
  kind: StockIssueKind;
  merchantId: string;
  itemId: string;
  sku: string;
  movementId: string | null;
  expected: number;
  actual: number;
  difference: number;
  detail: string;
}

const byTimeThenId = (a: { created_at: string; id: string }, b: { created_at: string; id: string }) =>
  a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/**
 * Does each row follow from the one before it?
 *
 * This is deliberately a **local, adjacent-pair** invariant rather than a
 * replay from zero: the desk reads a bounded window of movements, so a chain
 * replayed from zero would report every item as corrupt simply because its
 * earlier rows were outside the window. Checking `prev.balance_after + delta`
 * against `cur.balance_after` needs only neighbours, so it stays true whether
 * or not the window is complete. The cost is that corruption in the very oldest
 * row in view is invisible — which is why the caller is told when the window
 * was truncated.
 */
function adjacentRowsAgree(movements: StockMovementLite[]): boolean {
  for (let i = 1; i < movements.length; i += 1) {
    const expected = round2(round2(num(movements[i - 1].balance_after)) + round2(num(movements[i].quantity_delta)));
    if (Math.abs(expected - round2(num(movements[i].balance_after))) > EPSILON_INR) return false;
  }
  return true;
}

/**
 * Every way the stock trail can be wrong:
 *   - `balance_mismatch` — `balance_after` disagrees with the row before it.
 *   - `sequence_out_of_order` — the rows agree when ordered by id but not by
 *     timestamp, i.e. `created_at` disagrees with the order the ledger was
 *     actually posted in. (Timestamps can be back-dated or collide; ids cannot.)
 *   - `type_sign_mismatch` — an IN that is not positive, or an OUT that is not
 *     negative.
 *   - `item_quantity_mismatch` — the newest movement's balance ≠ the item's own
 *     `quantity`. Only checked when `checkItemQuantity` is true (i.e. the caller
 *     fetched the item's whole trail), because a stale comparison is worse than
 *     no comparison.
 */
export function stockMovementIssues(
  items: StockItemLite[],
  movements: StockMovementLite[],
  opts: { checkItemQuantity?: boolean } = {}
): StockIssue[] {
  const checkItemQuantity = opts.checkItemQuantity !== false;
  const issues: StockIssue[] = [];
  const skuOf = new Map(items.map((i) => [i.id, { sku: i.sku, merchantId: i.merchant_id ?? '' }]));

  const byItem = new Map<string, StockMovementLite[]>();
  for (const m of movements) {
    const list = byItem.get(m.stock_item_id) ?? [];
    list.push(m);
    byItem.set(m.stock_item_id, list);
  }

  for (const [itemId, list] of byItem) {
    const meta = skuOf.get(itemId) ?? { sku: itemId, merchantId: list[0]?.merchant_id ?? '' };
    const byTime = list.slice().sort(byTimeThenId);
    const byId = list.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    // Type/sign: an IN must add, an OUT must subtract. ADJUST may go either way.
    for (const m of byTime) {
      const delta = round2(num(m.quantity_delta));
      const type = (m.movement_type ?? '').toUpperCase();
      if (type === 'IN' && delta < -EPSILON_INR) {
        issues.push({
          kind: 'type_sign_mismatch',
          merchantId: m.merchant_id,
          itemId,
          sku: meta.sku,
          movementId: m.id,
          expected: 1,
          actual: delta,
          difference: delta,
          detail: `Movement ${m.id} is an IN but carries a negative quantity (${delta}).`,
        });
      }
      if (type === 'OUT' && delta > EPSILON_INR) {
        issues.push({
          kind: 'type_sign_mismatch',
          merchantId: m.merchant_id,
          itemId,
          sku: meta.sku,
          movementId: m.id,
          expected: -1,
          actual: delta,
          difference: delta,
          detail: `Movement ${m.id} is an OUT but carries a positive quantity (${delta}).`,
        });
      }
    }

    const timeOrderOk = adjacentRowsAgree(byTime);

    if (!timeOrderOk && adjacentRowsAgree(byId)) {
      // The rows themselves are fine in posting order — only the timestamps lie.
      issues.push({
        kind: 'sequence_out_of_order',
        merchantId: meta.merchantId,
        itemId,
        sku: meta.sku,
        movementId: null,
        expected: list.length,
        actual: 0,
        difference: 0,
        detail: `${meta.sku}: ${list.length} movements agree only when ordered by id, not by created_at — timestamps disagree with the posting order.`,
      });
    } else if (!timeOrderOk) {
      for (let i = 1; i < byTime.length; i += 1) {
        const prev = byTime[i - 1];
        const cur = byTime[i];
        const expected = round2(round2(num(prev.balance_after)) + round2(num(cur.quantity_delta)));
        const stored = round2(num(cur.balance_after));
        if (Math.abs(expected - stored) > EPSILON_INR) {
          issues.push({
            kind: 'balance_mismatch',
            merchantId: cur.merchant_id,
            itemId,
            sku: meta.sku,
            movementId: cur.id,
            expected,
            actual: stored,
            difference: round2(stored - expected),
            detail: `Movement ${cur.id} stores balance_after ${stored} but ${prev.id} (${round2(num(prev.balance_after))}) plus ${round2(num(cur.quantity_delta))} says ${expected}.`,
          });
        }
      }
    }

    // Does the trail agree with the item's own quantity? Only asked when the
    // caller fetched the item's whole trail (see `checkItemQuantity`).
    const item = items.find((i) => i.id === itemId);
    if (item && checkItemQuantity) {
      const last = byTime.length > 0 ? round2(num(byTime[byTime.length - 1].balance_after)) : 0;
      const onHand = round2(num(item.quantity));
      if (Math.abs(last - onHand) > EPSILON_INR) {
        issues.push({
          kind: 'item_quantity_mismatch',
          merchantId: meta.merchantId,
          itemId,
          sku: meta.sku,
          movementId: null,
          expected: last,
          actual: onHand,
          difference: round2(onHand - last),
          detail: `${meta.sku}: the trail ends at ${last} but the item shows ${onHand} on hand.`,
        });
      }
    }
  }

  const order: Record<StockIssueKind, number> = {
    balance_mismatch: 0,
    sequence_out_of_order: 1,
    type_sign_mismatch: 2,
    item_quantity_mismatch: 3,
  };
  return issues.sort((a, b) => order[a.kind] - order[b.kind] || a.sku.localeCompare(b.sku));
}

export interface IntegrityReport {
  ledger: {
    entries: number;
    vouchers: number;
    issues: LedgerIssue[];
    debitInr: number;
    creditInr: number;
    /** Vouchers the window may have cut, so they were deliberately not judged. */
    partialVouchers: number;
  };
  stock: {
    items: number;
    movements: number;
    issues: StockIssue[];
    /** False when the item-vs-trail comparison was skipped (window truncated). */
    itemQuantityChecked: boolean;
  };
  /** True when both trails reconcile with nothing to report. */
  clean: boolean;
}

export function checkIntegrity(input: {
  ledger: LedgerEntryRow[];
  stockItems: StockItemLite[];
  stockMovements: StockMovementLite[];
  /** Voucher keys (`merchantId::voucherRef`) the window may have cut. */
  partialVouchers?: Set<string>;
  /** Set false when the movement window was truncated (skips the item compare). */
  checkItemQuantity?: boolean;
}): IntegrityReport {
  const checkItemQuantity = input.checkItemQuantity !== false;
  const ledgerIssuesFound = ledgerIssues(input.ledger, input.partialVouchers);
  const stockIssuesFound = stockMovementIssues(input.stockItems, input.stockMovements, { checkItemQuantity });
  const vouchers = ledgerVouchers(input.ledger, input.partialVouchers);

  return {
    ledger: {
      entries: input.ledger.length,
      vouchers: vouchers.length,
      issues: ledgerIssuesFound,
      debitInr: round2(input.ledger.reduce((s, e) => s + num(e.debit_inr), 0)),
      creditInr: round2(input.ledger.reduce((s, e) => s + num(e.credit_inr), 0)),
      partialVouchers: vouchers.filter((v) => v.partial).length,
    },
    stock: {
      items: input.stockItems.length,
      movements: input.stockMovements.length,
      issues: stockIssuesFound,
      itemQuantityChecked: checkItemQuantity,
    },
    clean: ledgerIssuesFound.length === 0 && stockIssuesFound.length === 0,
  };
}

/* ------------------------------------------------------------------ trail --- */

export type AuditSource = 'erp_document_status' | 'order_status' | 'stock_movement' | 'ledger_entry' | 'moderation_action';

export const AUDIT_SOURCES: AuditSource[] = [
  'erp_document_status',
  'order_status',
  'stock_movement',
  'ledger_entry',
  'moderation_action',
];

export const SOURCE_LABELS: Record<AuditSource, string> = {
  erp_document_status: 'ERP document status',
  order_status: 'Order status',
  stock_movement: 'Stock movement',
  ledger_entry: 'Ledger entry',
  moderation_action: 'Moderation action',
};

/** One flat shape for all four trails, so one search and one CSV spans them. */
export interface AuditEvent {
  /** Stable key: `source:id` (the sources have independent id spaces). */
  key: string;
  id: string;
  source: AuditSource;
  /** ISO timestamp of the event. */
  at: string;
  merchantId: string | null;
  merchantName: string | null;
  actorId: string | null;
  /** A readable actor: email when known, else a short id stub. */
  actorLabel: string | null;
  entityId: string;
  /** What the event is about — doc number, order ref, SKU or voucher ref. */
  entityLabel: string;
  /** Short machine-ish verb: `DRAFT → ISSUED`, `IN`, `SALES`, … */
  action: string;
  /** One human line: the whole row in words. */
  summary: string;
  amountInr: number | null;
  detail: Record<string, string | number | boolean | null>;
}

export interface AuditInput {
  ledger: LedgerEntryRow[];
  stockMovements: StockMovementLite[];
  stockItems?: StockItemLite[];
  documentStatusEvents: DocumentStatusEventRow[];
  documents?: ErpDocumentLite[];
  orderStatusEvents: OrderStatusEventRow[];
  orders?: OrderLite[];
  moderationActions?: ModerationActionRow[];
  merchants?: MerchantLite[];
  /** actor uuid → label (an email when the desk knows one). */
  actorLabels?: Record<string, string>;
}

const actor = (id: string | null | undefined, labels?: Record<string, string>) => {
  if (!id) return null;
  const known = labels?.[id];
  if (known) return known;
  return `${id.slice(0, 8)}…`;
};

const short = (v: unknown, max = 120) => {
  const s = String(v ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

export function buildAuditEvents(input: AuditInput): AuditEvent[] {
  const events: AuditEvent[] = [];
  const labels = input.actorLabels ?? {};

  const merchantName = new Map(
    (input.merchants ?? []).map((m) => [m.id, m.legal_name ?? m.id] as const)
  );
  const docOf = new Map((input.documents ?? []).map((d) => [d.id, d] as const));
  const orderOf = new Map((input.orders ?? []).map((o) => [o.id, o] as const));
  const skuOf = new Map((input.stockItems ?? []).map((i) => [i.id, i] as const));

  /* ERP document status trail. */
  for (const e of input.documentStatusEvents) {
    const doc = docOf.get(e.document_id);
    const entityLabel = doc ? `${doc.doc_type} ${doc.doc_number}` : e.document_id.slice(0, 10);
    events.push({
      key: `erp_document_status:${e.id}`,
      id: e.id,
      source: 'erp_document_status',
      at: e.created_at,
      merchantId: e.merchant_id,
      merchantName: merchantName.get(e.merchant_id) ?? null,
      actorId: e.actor ?? null,
      actorLabel: actor(e.actor, labels),
      entityId: e.document_id,
      entityLabel,
      action: `${e.from_status ?? '—'} → ${e.to_status}`,
      summary: `${entityLabel} went ${e.from_status ?? '—'} → ${e.to_status}${e.note ? ` — ${short(e.note)}` : ''}`,
      amountInr: doc ? num(doc.grand_total_inr) : null,
      detail: {
        documentId: e.document_id,
        docType: doc?.doc_type ?? null,
        partyName: doc?.party_name ?? null,
        fromStatus: e.from_status ?? null,
        toStatus: e.to_status,
        note: e.note ?? null,
      },
    });
  }

  /* Order status trail. */
  for (const e of input.orderStatusEvents) {
    const order = orderOf.get(e.order_id);
    const entityLabel = order?.order_ref ?? e.order_id.slice(0, 10);
    const who = order ? [order.buyer_name, order.buyer_company].filter(Boolean).join(' / ') : null;
    events.push({
      key: `order_status:${e.id}`,
      id: e.id,
      source: 'order_status',
      at: e.created_at,
      merchantId: null,
      merchantName: null,
      actorId: e.actor_user_id ?? null,
      actorLabel: e.actor_role ? `${e.actor_role}${actor(e.actor_user_id, labels) ? ` (${actor(e.actor_user_id, labels)})` : ''}` : actor(e.actor_user_id, labels),
      entityId: e.order_id,
      entityLabel,
      action: `${e.from_status ?? '—'} → ${e.to_status}`,
      summary: `Order ${entityLabel}${who ? ` (${who})` : ''} went ${e.from_status ?? '—'} → ${e.to_status}${e.note ? ` — ${short(e.note)}` : ''}`,
      amountInr: order ? num(order.total_inr) : null,
      detail: {
        orderId: e.order_id,
        buyerName: order?.buyer_name ?? null,
        buyerCompany: order?.buyer_company ?? null,
        supplierName: order?.supplier_name ?? null,
        fromStatus: e.from_status ?? null,
        toStatus: e.to_status,
        note: e.note ?? null,
        actorRole: e.actor_role ?? null,
      },
    });
  }

  /* Stock movements. */
  for (const m of input.stockMovements) {
    const item = skuOf.get(m.stock_item_id);
    const delta = round2(num(m.quantity_delta));
    const entityLabel = item?.sku ?? m.stock_item_id.slice(0, 10);
    events.push({
      key: `stock_movement:${m.id}`,
      id: m.id,
      source: 'stock_movement',
      at: m.created_at,
      merchantId: m.merchant_id,
      merchantName: merchantName.get(m.merchant_id) ?? null,
      actorId: m.created_by ?? null,
      actorLabel: actor(m.created_by, labels),
      entityId: m.stock_item_id,
      entityLabel,
      action: `${m.movement_type} ${delta > 0 ? '+' : ''}${delta}`,
      summary: `${m.movement_type} ${delta > 0 ? '+' : ''}${delta} ${item?.uom ?? 'MT'} on ${entityLabel} — balance ${round2(num(m.balance_after))}${m.reason ? ` (${short(m.reason)})` : ''}`,
      amountInr: null,
      detail: {
        stockItemId: m.stock_item_id,
        movementType: m.movement_type,
        quantityDelta: delta,
        balanceAfter: round2(num(m.balance_after)),
        documentId: m.document_id ?? null,
        reason: m.reason ?? null,
      },
    });
  }

  /* Ledger: one event per voucher (that is the unit of meaning), not per row. */
  const ledgerByVoucher = new Map<string, LedgerEntryRow[]>();
  for (const e of input.ledger) {
    const key = voucherKey(e.merchant_id, e.voucher_ref);
    const list = ledgerByVoucher.get(key) ?? [];
    list.push(e);
    ledgerByVoucher.set(key, list);
  }
  for (const [key, rows] of ledgerByVoucher) {
    const first = rows[0];
    const debit = round2(rows.reduce((s, r) => s + num(r.debit_inr), 0));
    const credit = round2(rows.reduce((s, r) => s + num(r.credit_inr), 0));
    const balanced = Math.abs(debit - credit) <= EPSILON_INR;
    const parties = [...new Set(rows.map((r) => r.party_name).filter(Boolean))].join(', ');
    const narration = rows.find((r) => r.narration)?.narration ?? null;
    const at = rows.reduce((latest, r) => (r.created_at > latest ? r.created_at : latest), first.created_at);
    const creator = rows.find((r) => r.created_by)?.created_by ?? null;
    events.push({
      key: `ledger_entry:${key}`,
      id: first.voucher_ref,
      source: 'ledger_entry',
      at,
      merchantId: first.merchant_id,
      merchantName: merchantName.get(first.merchant_id) ?? null,
      actorId: creator,
      actorLabel: actor(creator, labels),
      entityId: key,
      entityLabel: first.voucher_ref,
      action: first.voucher_type,
      summary: `${first.voucher_type} ${first.voucher_ref}${parties ? ` — ${parties}` : ''}: ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}, Dr ${debit} / Cr ${credit}${balanced ? '' : ` — OUT BY ${round2(debit - credit)}`}${narration ? ` (${short(narration)})` : ''}`,
      amountInr: debit,
      detail: {
        voucherType: first.voucher_type,
        voucherRef: first.voucher_ref,
        entryDate: first.entry_date,
        rows: rows.length,
        debitInr: debit,
        creditInr: credit,
        balanced,
        parties: parties || null,
        narration,
      },
    });
  }

  /* Moderation / status changes (migration 023) — one row per changed field. */
  for (const e of input.moderationActions ?? []) {
    const subject = e.table_name.replace(/_/g, ' ');
    const shortRow = e.row_id.length > 10 ? `${e.row_id.slice(0, 8)}…` : e.row_id;
    events.push({
      key: `moderation_action:${e.id}`,
      id: e.id,
      source: 'moderation_action',
      at: e.created_at,
      merchantId: null,
      merchantName: null,
      actorId: e.actor ?? null,
      actorLabel: `${actor(e.actor, labels) ?? 'unknown'}${e.actor_staff ? ' (staff)' : ''}`,
      entityId: e.row_id,
      entityLabel: `${shortRow} ${e.column_name}`,
      action: `${e.from_value ?? '—'} → ${e.to_value ?? '—'}`,
      summary: `${subject} ${e.column_name} went ${e.from_value ?? '—'} → ${e.to_value ?? '—'}${e.note ? ` — ${short(e.note)}` : ''}`,
      amountInr: null,
      detail: {
        tableName: e.table_name,
        rowId: e.row_id,
        columnName: e.column_name,
        fromValue: e.from_value ?? null,
        toValue: e.to_value ?? null,
        note: e.note ?? null,
        actorStaff: e.actor_staff ?? null,
      },
    });
  }

  // Newest first — an audit is read backwards from now.
  return events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.key.localeCompare(b.key)));
}

export interface AuditFilters {
  /** Free text: entity, actor, action, merchant, amounts. */
  q?: string;
  source?: AuditSource | 'all';
  /** Inclusive ISO date (YYYY-MM-DD). */
  from?: string;
  /** Inclusive ISO date (YYYY-MM-DD) — the whole day is included. */
  to?: string;
  merchantId?: string;
  /** Only rows that failed an integrity check (unbalanced voucher / bad movement). */
  onlyIssues?: boolean;
}

export interface AuditFilterInput {
  events: AuditEvent[];
  issueKeys: Set<string>;
  filters: AuditFilters;
}

/** Free-text match across every field a human would search. */
export function matchesQuery(e: AuditEvent, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    e.source,
    SOURCE_LABELS[e.source],
    e.merchantName,
    e.merchantId,
    e.actorLabel,
    e.actorId,
    e.entityLabel,
    e.action,
    e.summary,
    e.amountInr,
    ...Object.values(e.detail),
  ]
    .filter((v) => v !== null && v !== undefined)
    .join(' ')
    .toLowerCase();

  // Every whitespace-separated term must appear (AND), so "sales unbalanced"
  // narrows rather than widens.
  return needle.split(/\s+/).every((term) => haystack.includes(term));
}

export function filterAuditEvents({ events, issueKeys, filters }: AuditFilterInput): AuditEvent[] {
  const from = filters.from ? `${filters.from}T00:00:00.000Z` : null;
  const to = filters.to ? `${filters.to}T23:59:59.999Z` : null;

  return events.filter((e) => {
    if (filters.source && filters.source !== 'all' && e.source !== filters.source) return false;
    if (filters.merchantId && e.merchantId !== filters.merchantId) return false;
    if (from && e.at < from) return false;
    if (to && e.at > to) return false;
    if (filters.onlyIssues && !issueKeys.has(e.key)) return false;
    if (filters.q && !matchesQuery(e, filters.q)) return false;
    return true;
  });
}

export function auditTotals(events: AuditEvent[]) {
  const bySource = Object.fromEntries(AUDIT_SOURCES.map((s) => [s, 0])) as Record<AuditSource, number>;
  let earliest: string | null = null;
  let latest: string | null = null;
  const merchants = new Set<string>();

  for (const e of events) {
    bySource[e.source] += 1;
    if (!earliest || e.at < earliest) earliest = e.at;
    if (!latest || e.at > latest) latest = e.at;
    if (e.merchantId) merchants.add(e.merchantId);
  }

  return {
    total: events.length,
    bySource,
    merchants: merchants.size,
    earliest,
    latest,
    actors: new Set(events.map((e) => e.actorId).filter(Boolean)).size,
  };
}

/**
 * The audit keys a failed integrity check points at, so the trail can be
 * filtered down to exactly the vouchers/items that need a human look:
 *   - an unbalanced or single-row voucher → that voucher's ledger event;
 *   - a movement-level stock fault → that one movement;
 *   - an item-level fault (sequence, final quantity) → every movement on the
 *     item, because the discrepancy can only be read with the whole chain.
 */
export function issueKeysForAudit(
  report: IntegrityReport,
  movements: StockMovementLite[]
): Set<string> {
  const keys = new Set<string>();

  for (const i of report.ledger.issues) {
    if (i.kind === 'unbalanced' || i.kind === 'single_sided_voucher') {
      keys.add(`ledger_entry:${voucherKey(i.merchantId, i.voucherRef)}`);
    }
  }

  const itemScoped = new Set(
    report.stock.issues.filter((i) => !i.movementId).map((i) => i.itemId)
  );
  for (const i of report.stock.issues) {
    if (i.movementId) keys.add(`stock_movement:${i.movementId}`);
  }
  for (const m of movements) {
    if (itemScoped.has(m.stock_item_id)) keys.add(`stock_movement:${m.id}`);
  }

  return keys;
}

/* ---------------------------------------------------------------- roll-up --- */

/**
 * What the desk needs to know about one tenant **without** opening its books:
 * how much paper it has issued, what its stock is worth, how much ledger it has
 * posted, and — the useful part — whether any of its own trails failed an
 * integrity check.
 *
 * `findings` are the tenant's **own** faults only. A fault in tenant B never
 * appears under tenant A, which is the whole point of a cross-tenant roll-up:
 * the operator can triage by looking at one table instead of reading the flat
 * trail. Read-only by construction — every number here is derived from rows the
 * caller already read, and nothing is written anywhere.
 */
export interface TenantRollup {
  merchantId: string;
  merchantName: string | null;
  documents: {
    count: number;
    /** Indicative taxable value: subtotal + freight + loading − discount. */
    taxableInr: number;
    /** Sum of grand_total_inr. */
    totalInr: number;
    byType: Record<string, number>;
  };
  stock: {
    items: number;
    /** quantity × avg_cost_per_unit, summed. */
    valueInr: number;
    /** Units on hand across all items. */
    onHand: number;
    movements: number;
  };
  ledger: {
    entries: number;
    vouchers: number;
    debitInr: number;
    creditInr: number;
    imbalanceInr: number;
  };
  events: {
    documentStatus: number;
  };
  findings: {
    ledger: LedgerIssue[];
    stock: StockIssue[];
    total: number;
  };
  /** Newest timestamp across everything attributed to this tenant. */
  lastActivityAt: string | null;
  flagged: boolean;
}

const taxableOf = (d: {
  subtotal_inr?: number | string | null;
  freight_inr?: number | string | null;
  loading_inr?: number | string | null;
  discount_inr?: number | string | null;
}) => round2(num(d.subtotal_inr) + num(d.freight_inr) + num(d.loading_inr) - num(d.discount_inr));

/**
 * Fold everything in view into one row per tenant.
 *
 * Tenants with no activity are **included** (when the caller passes the tenant
 * list) with zeros — a roll-up that hides the quiet accounts cannot answer
 * "which tenants exist?", which is the first question an operator asks.
 */
export function tenantRollup(
  input: {
    ledger: LedgerEntryRow[];
    stockItems: StockItemLite[];
    stockMovements: StockMovementLite[];
    documents?: ErpDocumentLite[];
    documentStatusEvents?: DocumentStatusEventRow[];
    merchants?: MerchantLite[];
    partialVouchers?: Set<string>;
    checkItemQuantity?: boolean;
  }
): TenantRollup[] {
  const ids = new Set<string>();

  // Seed from the tenant list so quiet tenants appear, then widen with whatever
  // the trails actually reference (a tenant the directory did not return must
  // still be visible, or its trail would look unattributed).
  for (const m of input.merchants ?? []) ids.add(m.id);
  for (const r of input.ledger) ids.add(r.merchant_id);
  for (const i of input.stockItems) if (i.merchant_id) ids.add(i.merchant_id);
  for (const m of input.stockMovements) ids.add(m.merchant_id);
  for (const d of input.documents ?? []) ids.add(d.merchant_id);
  for (const e of input.documentStatusEvents ?? []) ids.add(e.merchant_id);

  const nameOf = new Map((input.merchants ?? []).map((m) => [m.id, m.legal_name ?? null] as const));

  const rollups: TenantRollup[] = [];

  for (const merchantId of ids) {
    const ledger = input.ledger.filter((r) => r.merchant_id === merchantId);
    const stockItems = input.stockItems.filter((i) => i.merchant_id === merchantId);
    const stockMovements = input.stockMovements.filter((m) => m.merchant_id === merchantId);
    const documents = (input.documents ?? []).filter((d) => d.merchant_id === merchantId);
    const documentStatusEvents = (input.documentStatusEvents ?? []).filter((e) => e.merchant_id === merchantId);

    const vouchers = ledgerVouchers(ledger, input.partialVouchers);
    const ledgerFindings = ledgerIssues(ledger, input.partialVouchers);
    const stockFindings = stockMovementIssues(stockItems, stockMovements, {
      checkItemQuantity: input.checkItemQuantity !== false,
    });

    const byType: Record<string, number> = {};
    for (const d of documents) byType[d.doc_type] = (byType[d.doc_type] ?? 0) + 1;

    const allTimes = [
      ...ledger.map((r) => r.created_at),
      ...stockMovements.map((m) => m.created_at),
      ...documents.map((d) => d.created_at),
      ...documentStatusEvents.map((e) => e.created_at),
    ].filter(Boolean);

    const debitInr = round2(ledger.reduce((s, r) => s + num(r.debit_inr), 0));
    const creditInr = round2(ledger.reduce((s, r) => s + num(r.credit_inr), 0));
    const totalFindings = ledgerFindings.length + stockFindings.length;

    rollups.push({
      merchantId,
      merchantName: nameOf.get(merchantId) ?? null,
      documents: {
        count: documents.length,
        taxableInr: round2(documents.reduce((s, d) => s + taxableOf(d), 0)),
        totalInr: round2(documents.reduce((s, d) => s + num(d.grand_total_inr), 0)),
        byType,
      },
      stock: {
        items: stockItems.length,
        valueInr: round2(stockItems.reduce((s, i) => s + num(i.quantity) * num(i.avg_cost_per_unit), 0)),
        onHand: round2(stockItems.reduce((s, i) => s + num(i.quantity), 0)),
        movements: stockMovements.length,
      },
      ledger: {
        entries: ledger.length,
        vouchers: vouchers.length,
        debitInr,
        creditInr,
        imbalanceInr: round2(debitInr - creditInr),
      },
      events: { documentStatus: documentStatusEvents.length },
      findings: { ledger: ledgerFindings, stock: stockFindings, total: totalFindings },
      lastActivityAt: allTimes.length > 0 ? allTimes.reduce((a, b) => (a > b ? a : b)) : null,
      flagged: totalFindings > 0,
    });
  }

  // Most material first — the desk reads down from the biggest tenant.
  return rollups.sort((a, b) => b.documents.totalInr - a.documents.totalInr || a.merchantId.localeCompare(b.merchantId));
}

/** Desk-level totals across the roll-up, for the summary strip. */
export function tenantRollupTotals(rollups: TenantRollup[]) {
  return {
    tenants: rollups.length,
    flagged: rollups.filter((r) => r.flagged).length,
    documents: rollups.reduce((s, r) => s + r.documents.count, 0),
    documentValueInr: round2(rollups.reduce((s, r) => s + r.documents.totalInr, 0)),
    taxableInr: round2(rollups.reduce((s, r) => s + r.documents.taxableInr, 0)),
    stockValueInr: round2(rollups.reduce((s, r) => s + r.stock.valueInr, 0)),
    ledgerEntries: rollups.reduce((s, r) => s + r.ledger.entries, 0),
    findings: rollups.reduce((s, r) => s + r.findings.total, 0),
  };
}

export const TENANT_ROLLUP_CSV_HEADER = [
  'tenant_id',
  'tenant',
  'documents',
  'document_types',
  'taxable_inr',
  'document_total_inr',
  'stock_items',
  'stock_on_hand',
  'stock_value_inr',
  'stock_movements',
  'ledger_entries',
  'ledger_vouchers',
  'debit_inr',
  'credit_inr',
  'imbalance_inr',
  'document_status_events',
  'findings',
  'flagged',
  'last_activity',
];

export function tenantRollupCsv(rollups: TenantRollup[]): string {
  return buildCsv(
    TENANT_ROLLUP_CSV_HEADER,
    rollups.map((r) => [
      r.merchantId,
      r.merchantName ?? '',
      r.documents.count,
      Object.entries(r.documents.byType)
        .map(([k, v]) => `${k}:${v}`)
        .join(' '),
      r.documents.taxableInr,
      r.documents.totalInr,
      r.stock.items,
      r.stock.onHand,
      r.stock.valueInr,
      r.stock.movements,
      r.ledger.entries,
      r.ledger.vouchers,
      r.ledger.debitInr,
      r.ledger.creditInr,
      r.ledger.imbalanceInr,
      r.events.documentStatus,
      r.findings.total,
      r.flagged ? 'yes' : 'no',
      r.lastActivityAt ?? '',
    ])
  );
}

/* ------------------------------------------------- recompute run history --- */

/**
 * The recompute's own history, rolled up for the desk's summary strip.
 *
 * Runs are **not** tenant-scoped — a recompute sweeps every supplier — so there
 * is one history, not one per tenant, and it is presented as such.
 */
export function recomputeRunTotals(runs: RecomputeRunRow[]) {
  const n = (v: unknown) => {
    const parsed = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const newest = runs.reduce<string | null>(
    (latest, r) => (latest === null || r.started_at > latest ? r.started_at : latest),
    null
  );
  const oldest = runs.reduce<string | null>(
    (earliest, r) => (earliest === null || r.started_at < earliest ? r.started_at : earliest),
    null
  );

  return {
    runs: runs.length,
    /** Runs the desk can attribute to a person (source `manual` with an actor). */
    manual: runs.filter((r) => r.source === 'manual').length,
    scheduled: runs.filter((r) => r.source === 'scheduled').length,
    /** Runs whose `finished_at` never landed — the run was interrupted. */
    unfinished: runs.filter((r) => !r.finished_at).length,
    suppliersUpdated: runs.reduce((s, r) => s + n(r.suppliers_updated), 0),
    badgesWritten: runs.reduce((s, r) => s + n(r.badges_written), 0),
    badgesRevoked: runs.reduce((s, r) => s + n(r.badges_revoked), 0),
    badgesRestored: runs.reduce((s, r) => s + n(r.badges_restored), 0),
    latestAt: newest,
    earliestAt: oldest,
  };
}

export const RECOMPUTE_RUNS_CSV_HEADER = [
  'started_at',
  'finished_at',
  'actor',
  'source',
  'suppliers_updated',
  'badges_written',
  'badges_revoked',
  'badges_restored',
  'note',
];

export function recomputeRunsCsv(runs: RecomputeRunRow[]): string {
  return buildCsv(
    RECOMPUTE_RUNS_CSV_HEADER,
    runs.map((r) => [
      r.started_at,
      r.finished_at ?? '',
      r.actor ?? '',
      r.source,
      r.suppliers_updated ?? 0,
      r.badges_written ?? 0,
      r.badges_revoked ?? 0,
      r.badges_restored ?? 0,
      r.note ?? '',
    ])
  );
}

/* -------------------------------------------------------------------- CSV --- */

/** RFC 4180: quote when the value contains a comma, quote, CR or LF. */
export function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export const AUDIT_CSV_HEADER = [
  'at',
  'source',
  'merchant',
  'actor',
  'entity',
  'action',
  'amount_inr',
  'summary',
];

export function auditEventsCsv(events: AuditEvent[]): string {
  return buildCsv(
    AUDIT_CSV_HEADER,
    events.map((e) => [
      e.at,
      SOURCE_LABELS[e.source],
      e.merchantName ?? e.merchantId ?? '',
      e.actorLabel ?? '',
      e.entityLabel,
      e.action,
      e.amountInr,
      e.summary,
    ])
  );
}

export function ledgerIssuesCsv(issues: LedgerIssue[]): string {
  return buildCsv(
    ['kind', 'merchant', 'voucher_type', 'voucher_ref', 'debit_inr', 'credit_inr', 'difference_inr', 'rows', 'detail'],
    issues.map((i) => [i.kind, i.merchantId, i.voucherType, i.voucherRef, i.debitInr, i.creditInr, i.differenceInr, i.rows, i.detail])
  );
}

export function stockIssuesCsv(issues: StockIssue[]): string {
  return buildCsv(
    ['kind', 'merchant', 'sku', 'movement_id', 'expected', 'actual', 'difference', 'detail'],
    issues.map((i) => [i.kind, i.merchantId, i.sku, i.movementId ?? '', i.expected, i.actual, i.difference, i.detail])
  );
}

/** A single CSV holding both halves of the integrity report. */
export function integrityCsv(report: IntegrityReport): string {
  const rows: (string | number | null)[][] = [
    ['LEDGER', '', '', '', '', '', '', ''],
    ...report.ledger.issues.map((i) => [
      'ledger_issue',
      i.kind,
      i.merchantId,
      i.voucherType,
      i.voucherRef,
      i.debitInr,
      i.creditInr,
      i.detail,
    ]),
    ['STOCK', '', '', '', '', '', '', ''],
    ...report.stock.issues.map((i) => [
      'stock_issue',
      i.kind,
      i.merchantId,
      i.sku,
      i.movementId ?? '',
      i.expected,
      i.actual,
      i.detail,
    ]),
  ];
  return buildCsv(['section', 'kind', 'merchant', 'ref', 'id', 'expected_or_debit', 'actual_or_credit', 'detail'], rows);
}

/** The filename a download should carry, so evidence is self-describing. */
export function auditCsvName(prefix: string, filters: AuditFilters, stamp: string): string {
  const bits = [prefix, filters.from ?? 'all', filters.to ?? 'all', stamp];
  return `steelsetu-${bits.map((b) => String(b).replace(/[^A-Za-z0-9-]+/g, '-')).join('-')}.csv`;
}
