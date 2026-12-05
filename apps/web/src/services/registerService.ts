import { createSupabaseServerClient } from '@/lib/supabaseServer';
import type { MarginRow, PurchaseRegisterRow, SalesRegisterRow } from '@/types/register';

/**
 * Register + margin data access — server-only, read-only.
 *
 * Every figure comes from a Phase A view (`security_invoker = true`), read
 * through the caller's session-bound client, so the merchant's own RLS decides
 * what comes back. There is deliberately NO arithmetic here or in the UI beyond
 * normalising a numeric string to a number and picking a display order: margin,
 * receipts, balances and line counts are the view's own values. Recomputing any
 * of them in TypeScript is exactly the duplication Phase D0 removed from ageing.
 */

const SALES_COLUMNS =
  'document_id, doc_number, doc_type, doc_date, due_date, status, party_name, party_gstin, ' +
  'is_interstate, place_of_supply, subtotal_inr, discount_inr, freight_inr, loading_inr, ' +
  'cgst_inr, sgst_inr, igst_inr, round_off_inr, grand_total_inr, line_count, qty_total, ' +
  'taxable_value, received_inr, balance_inr, receipt_state';

const PURCHASE_COLUMNS =
  'document_id, doc_number, doc_type, doc_date, due_date, status, vendor_id, vendor_name, ' +
  'vendor_mill_name, vendor_category, party_gstin, is_interstate, place_of_supply, ' +
  'subtotal_inr, discount_inr, freight_inr, loading_inr, cgst_inr, sgst_inr, igst_inr, ' +
  'round_off_inr, grand_total_inr, line_count, qty_total, paid_inr, balance_inr, payment_state';

const MARGIN_COLUMNS =
  'document_id, doc_number, doc_date, status, party_name, revenue_inr, est_cost_inr, ' +
  'gross_margin_inr, line_count, lines_without_cost, margin_pct, cost_basis';

/** numeric arrives as a string over PostgREST. */
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const strOrNull = (v: unknown): string | null =>
  v === null || v === undefined ? null : String(v);
const bool = (v: unknown): boolean => v === true || v === 'true';

async function readView<T>(
  view: string,
  columns: string,
  map: (r: Record<string, unknown>) => T
): Promise<T[]> {
  try {
    const client = await createSupabaseServerClient();
    // The views are not in the generated Database types yet, so the relation and
    // projection are cast at this boundary.
    const { data, error } = await client
      .from(view as never)
      .select(columns as never);
    if (error) return [];
    return ((data ?? []) as unknown as Record<string, unknown>[]).map(map);
  } catch {
    return [];
  }
}

const byDocDateDesc = <T extends { docDate: string }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => (a.docDate < b.docDate ? 1 : a.docDate > b.docDate ? -1 : 0));

/** Sales register — TAX_INVOICE, PROFORMA and CHALLAN, newest first. */
export async function getSalesRegister(): Promise<SalesRegisterRow[]> {
  const rows = await readView('v_sales_register', SALES_COLUMNS, (r): SalesRegisterRow => ({
    documentId: str(r.document_id),
    docNumber: str(r.doc_number),
    docType: str(r.doc_type),
    docDate: str(r.doc_date),
    dueDate: strOrNull(r.due_date),
    status: str(r.status),
    partyName: strOrNull(r.party_name),
    partyGstin: strOrNull(r.party_gstin),
    isInterstate: bool(r.is_interstate),
    placeOfSupply: strOrNull(r.place_of_supply),
    subtotalInr: num(r.subtotal_inr),
    discountInr: num(r.discount_inr),
    freightInr: num(r.freight_inr),
    loadingInr: num(r.loading_inr),
    cgstInr: num(r.cgst_inr),
    sgstInr: num(r.sgst_inr),
    igstInr: num(r.igst_inr),
    roundOffInr: num(r.round_off_inr),
    grandTotalInr: num(r.grand_total_inr),
    lineCount: num(r.line_count),
    qtyTotal: num(r.qty_total),
    taxableValue: num(r.taxable_value),
    receivedInr: num(r.received_inr),
    balanceInr: num(r.balance_inr),
    receiptState: str(r.receipt_state),
  }));
  return byDocDateDesc(rows);
}

/** Purchase register — doc_type PURCHASE_ORDER, newest first. */
export async function getPurchaseRegister(): Promise<PurchaseRegisterRow[]> {
  const rows = await readView('v_purchase_register', PURCHASE_COLUMNS, (r): PurchaseRegisterRow => ({
    documentId: str(r.document_id),
    docNumber: str(r.doc_number),
    docType: str(r.doc_type),
    docDate: str(r.doc_date),
    dueDate: strOrNull(r.due_date),
    status: str(r.status),
    vendorId: strOrNull(r.vendor_id),
    vendorName: strOrNull(r.vendor_name),
    vendorMillName: strOrNull(r.vendor_mill_name),
    vendorCategory: strOrNull(r.vendor_category),
    partyGstin: strOrNull(r.party_gstin),
    isInterstate: bool(r.is_interstate),
    placeOfSupply: strOrNull(r.place_of_supply),
    subtotalInr: num(r.subtotal_inr),
    discountInr: num(r.discount_inr),
    freightInr: num(r.freight_inr),
    loadingInr: num(r.loading_inr),
    cgstInr: num(r.cgst_inr),
    sgstInr: num(r.sgst_inr),
    igstInr: num(r.igst_inr),
    roundOffInr: num(r.round_off_inr),
    grandTotalInr: num(r.grand_total_inr),
    lineCount: num(r.line_count),
    qtyTotal: num(r.qty_total),
    paidInr: num(r.paid_inr),
    balanceInr: num(r.balance_inr),
    paymentState: str(r.payment_state),
  }));
  return byDocDateDesc(rows);
}

/** Gross margin per invoice, exactly as `v_margin_by_document` computed it. */
export async function getMarginByDocument(): Promise<MarginRow[]> {
  const rows = await readView('v_margin_by_document', MARGIN_COLUMNS, (r): MarginRow => ({
    documentId: str(r.document_id),
    docNumber: str(r.doc_number),
    docDate: str(r.doc_date),
    status: str(r.status),
    partyName: strOrNull(r.party_name),
    revenueInr: num(r.revenue_inr),
    estCostInr: num(r.est_cost_inr),
    grossMarginInr: num(r.gross_margin_inr),
    lineCount: num(r.line_count),
    linesWithoutCost: num(r.lines_without_cost),
    // NULL stays NULL — never coerced to 0, or a missing cost basis would read
    // as a 0% margin instead of "we cannot say".
    marginPct: numOrNull(r.margin_pct),
    costBasis: strOrNull(r.cost_basis),
  }));
  return byDocDateDesc(rows);
}
