import type { WorkbookSheet } from '@/lib/workbook';
import { getSalesRegister, getPurchaseRegister, getMarginByDocument } from '@/services/registerService';
import { getReceivablesAgeing, getCreditorsAgeing } from '@/services/ageingService';
import type { SalesRegisterRow, PurchaseRegisterRow, MarginRow } from '@/types/register';
import type { AgeingViewRow } from '@/types/ageing';

/**
 * Phase F — the CA export bundle.
 *
 * Strictly one-way: every figure below is read from the Phase A reporting views
 * through the session-bound client (so RLS, not this module, decides whose rows
 * come back), and none of it is recomputed. `margin_pct` is passed through with
 * `null` preserved; ageing rows are written with their own `kind` so an opening
 * balance or an unallocated advance stays out of the age buckets.
 *
 * This module contains no Supabase write call of any kind — see the 1-way
 * assertion in the verification notes. Its only imports are read functions.
 */

/** Worksheet names, in workbook order. */
export const CA_EXPORT_SHEETS = [
  'Sales',
  'Purchase',
  'Debtors_Ageing',
  'Creditors_Ageing',
  'Margin',
  'Meta',
] as const;

export interface CaExportBundle {
  generatedAt: string;
  sheets: WorkbookSheet[];
  counts: Record<string, number>;
}

const cell = (v: string | number | boolean | null | undefined) => v ?? null;

function salesSheet(rows: SalesRegisterRow[]): WorkbookSheet {
  return {
    name: 'Sales',
    columns: [
      'Document ID', 'Doc number', 'Doc type', 'Doc date', 'Due date', 'Status',
      'Party', 'Party GSTIN', 'Interstate', 'Place of supply',
      'Subtotal INR', 'Discount INR', 'Freight INR', 'Loading INR',
      'CGST INR', 'SGST INR', 'IGST INR', 'Round off INR', 'Grand total INR',
      'Lines', 'Qty', 'Taxable value', 'Received INR', 'Balance INR', 'Receipt state',
    ],
    rows: rows.map((r) => [
      cell(r.documentId), cell(r.docNumber), cell(r.docType), cell(r.docDate), cell(r.dueDate), cell(r.status),
      cell(r.partyName), cell(r.partyGstin), cell(r.isInterstate), cell(r.placeOfSupply),
      cell(r.subtotalInr), cell(r.discountInr), cell(r.freightInr), cell(r.loadingInr),
      cell(r.cgstInr), cell(r.sgstInr), cell(r.igstInr), cell(r.roundOffInr), cell(r.grandTotalInr),
      cell(r.lineCount), cell(r.qtyTotal), cell(r.taxableValue), cell(r.receivedInr), cell(r.balanceInr),
      cell(r.receiptState),
    ]),
  };
}

function purchaseSheet(rows: PurchaseRegisterRow[]): WorkbookSheet {
  return {
    name: 'Purchase',
    columns: [
      'Document ID', 'Doc number', 'Doc type', 'Doc date', 'Due date', 'Status',
      'Vendor ID', 'Vendor', 'Mill', 'Vendor category', 'Party GSTIN', 'Interstate', 'Place of supply',
      'Subtotal INR', 'Discount INR', 'Freight INR', 'Loading INR',
      'CGST INR', 'SGST INR', 'IGST INR', 'Round off INR', 'Grand total INR',
      'Lines', 'Qty', 'Paid INR', 'Balance INR', 'Payment state',
    ],
    rows: rows.map((r) => [
      cell(r.documentId), cell(r.docNumber), cell(r.docType), cell(r.docDate), cell(r.dueDate), cell(r.status),
      cell(r.vendorId), cell(r.vendorName), cell(r.vendorMillName), cell(r.vendorCategory), cell(r.partyGstin),
      cell(r.isInterstate), cell(r.placeOfSupply),
      cell(r.subtotalInr), cell(r.discountInr), cell(r.freightInr), cell(r.loadingInr),
      cell(r.cgstInr), cell(r.sgstInr), cell(r.igstInr), cell(r.roundOffInr), cell(r.grandTotalInr),
      cell(r.lineCount), cell(r.qtyTotal), cell(r.paidInr), cell(r.balanceInr), cell(r.paymentState),
    ]),
  };
}

function marginSheet(rows: MarginRow[]): WorkbookSheet {
  return {
    name: 'Margin',
    columns: [
      'Document ID', 'Doc number', 'Doc date', 'Status', 'Party',
      'Revenue INR', 'Est. cost INR', 'Gross margin INR', 'Margin %',
      'Lines', 'Lines without cost', 'Cost basis',
    ],
    rows: rows.map((r) => [
      cell(r.documentId), cell(r.docNumber), cell(r.docDate), cell(r.status), cell(r.partyName),
      cell(r.revenueInr), cell(r.estCostInr), cell(r.grossMarginInr),
      // Empty, never 0 — a missing cost basis is not a zero margin.
      r.marginPct === null || r.marginPct === undefined ? null : r.marginPct,
      cell(r.lineCount), cell(r.linesWithoutCost), cell(r.costBasis),
    ]),
  };
}

function ageingSheet(name: 'Debtors_Ageing' | 'Creditors_Ageing', rows: AgeingViewRow[]): WorkbookSheet {
  return {
    name,
    columns: [
      'Party ID', 'Party', 'Company', 'Party GSTIN', 'Kind', 'Bucket',
      'Amount INR', 'Age (days)', 'Due date', 'Doc number',
    ],
    rows: rows.map((r) => [
      cell(r.party_id), cell(r.party_name), cell(r.party_company), cell(r.party_gstin),
      cell(r.kind), cell(r.bucket), cell(r.amount_inr), cell(r.age_days),
      cell(r.due_date ?? null), cell(r.doc_number ?? null),
    ]),
  };
}

function metaSheet(counts: Record<string, number>, generatedAt: string): WorkbookSheet {
  const rows: (string | number | null)[][] = [
    ['Generated at', generatedAt],
    ['Source', 'Supabase PostgreSQL — read-only reporting views (Phase A)'],
    ['Direction', 'Supabase → this workbook. One-way. There is no write-back path.'],
    ['Scope', 'The workbook carries exactly what the exporting session may read under RLS.'],
    ['Views read', 'v_sales_register, v_purchase_register, v_margin_by_document, v_receivables_ageing, v_creditors_ageing'],
    ['Recomputation', 'None. Every figure is the view\u2019s own value; nothing is recalculated in the application.'],
    ['Margin basis', 'margin_pct comes from v_margin_by_document. cost_basis "avg_cost" = moving average of stock_items.avg_cost_per_unit, not FIFO lot costing.'],
    ['Blank margin', 'An empty Margin % cell means no line carried a cost basis — it is never written as 0%. Check "Lines without cost" beside it.'],
    ['Ageing rule', 'Bucketed by due date. kind = "opening" and kind = "advance" are separate rows and are never mixed into a bucket.'],
    ['', ''],
    ['Row counts', ''],
  ];
  for (const [name, n] of Object.entries(counts)) {
    rows.push([name, n]);
  }
  return { name: 'Meta', columns: ['Field', 'Value'], rows };
}

/** Read the five views and shape them into the workbook. Read-only. */
export async function buildCaExportBundle(): Promise<CaExportBundle> {
  const [sales, purchases, margins, debtors, creditors] = await Promise.all([
    getSalesRegister(),
    getPurchaseRegister(),
    getMarginByDocument(),
    getReceivablesAgeing(),
    getCreditorsAgeing(),
  ]);

  const counts: Record<string, number> = {
    Sales: sales.length,
    Purchase: purchases.length,
    Debtors_Ageing: debtors.length,
    Creditors_Ageing: creditors.length,
    Margin: margins.length,
  };

  const generatedAt = new Date().toISOString();

  return {
    generatedAt,
    counts,
    sheets: [
      salesSheet(sales),
      purchaseSheet(purchases),
      ageingSheet('Debtors_Ageing', debtors),
      ageingSheet('Creditors_Ageing', creditors),
      marginSheet(margins),
      metaSheet(counts, generatedAt),
    ],
  };
}
