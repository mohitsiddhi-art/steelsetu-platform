/**
 * Register + margin shapes, mirroring the three Phase A views.
 *
 *   v_sales_register      → SalesRegisterRow
 *   v_purchase_register   → PurchaseRegisterRow
 *   v_margin_by_document  → MarginRow
 *
 * Numeric columns are normalised to `number` in `registerService` because
 * PostgREST returns `numeric` as a string ("5000.00"). Nothing here computes a
 * figure: every money value is the view's own.
 */

export interface SalesRegisterRow {
  documentId: string;
  docNumber: string;
  docType: string;
  docDate: string;
  dueDate: string | null;
  status: string;
  partyName: string | null;
  partyGstin: string | null;
  isInterstate: boolean;
  placeOfSupply: string | null;
  subtotalInr: number;
  discountInr: number;
  freightInr: number;
  loadingInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  roundOffInr: number;
  grandTotalInr: number;
  lineCount: number;
  qtyTotal: number;
  taxableValue: number;
  receivedInr: number;
  balanceInr: number;
  receiptState: string;
}

export interface PurchaseRegisterRow {
  documentId: string;
  docNumber: string;
  docType: string;
  docDate: string;
  dueDate: string | null;
  status: string;
  vendorId: string | null;
  vendorName: string | null;
  vendorMillName: string | null;
  vendorCategory: string | null;
  partyGstin: string | null;
  isInterstate: boolean;
  placeOfSupply: string | null;
  subtotalInr: number;
  discountInr: number;
  freightInr: number;
  loadingInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  roundOffInr: number;
  grandTotalInr: number;
  lineCount: number;
  qtyTotal: number;
  paidInr: number;
  balanceInr: number;
  paymentState: string;
}

export interface MarginRow {
  documentId: string;
  docNumber: string;
  docDate: string;
  status: string;
  partyName: string | null;
  revenueInr: number;
  estCostInr: number;
  grossMarginInr: number;
  lineCount: number;
  /**
   * Lines the cost basis could not cover. A document with lines here shows a
   * margin computed on the costed lines only — the count is what makes that
   * visible instead of silently overstating the margin.
   */
  linesWithoutCost: number;
  /** NULL when no line has a cost basis. Never render this as 0%. */
  marginPct: number | null;
  /** 'avg_cost' = moving average from stock_items.avg_cost_per_unit, not FIFO lots. */
  costBasis: string | null;
}

/** The sales-side document types the register can show (all exposed by the view). */
export const SALES_DOC_TYPES = ['TAX_INVOICE', 'PROFORMA', 'CHALLAN'] as const;

export const RECEIPT_STATE_LABEL: Record<string, string> = {
  settled: 'Settled',
  part_received: 'Part received',
  unreceived: 'Unreceived',
};

export const PAYMENT_STATE_LABEL: Record<string, string> = {
  settled: 'Settled',
  part_paid: 'Part paid',
  unpaid: 'Unpaid',
};

/** Human wording for the moving-average cost basis the margin view uses. */
export const COST_BASIS_LABEL: Record<string, string> = {
  avg_cost: 'moving-average cost (stock_items.avg_cost_per_unit) — not FIFO lot costing',
};
