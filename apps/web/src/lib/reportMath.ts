/**
 * Report maths — pure functions over the append-only records.
 *
 * Deliberately dependency-free (no DB client, no React, no `next/*`): the
 * reports are the trader's month-end numbers, so the aggregation has to be
 * testable with fixtures rather than only through a signed-in session.
 * `erpService.getReports()` fetches the rows and delegates here.
 *
 * Nothing in this file writes. The GST summary and daybook read `erp_documents`
 * and `ledger_entries` (both immutable / append-only); the receivable ageing
 * settles receipts against invoices oldest-first (FIFO), which is the honest
 * way to age a khata that stores balances rather than per-invoice allocations.
 */

import { buildAgeingFromView } from '@/lib/ageingMath';
import type { AgeingRow, AgeingViewRow, ReceivableAgeing } from '@/types/ageing';

export type { AgeingRow, ReceivableAgeing };

const num = (v: string | number | null | undefined) => {
  const n = typeof v === 'number' ? v : parseFloat(v ?? '');
  return Number.isFinite(n) ? n : 0;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** First day of the current month → today, when the caller gives no period. */
export function defaultPeriod(from?: string | null, to?: string | null) {
  const end = to || new Date().toISOString().slice(0, 10);
  const start = from || `${end.slice(0, 7)}-01`;
  return { from: start, to: end };
}

/* ---- row shapes (structurally what the tables return) -------------------- */

export interface ReportDocRow {
  id: string;
  doc_type: string;
  doc_date: string;
  subtotal_inr?: number | string | null;
  freight_inr?: number | string | null;
  loading_inr?: number | string | null;
  discount_inr?: number | string | null;
  cgst_inr?: number | string | null;
  sgst_inr?: number | string | null;
  igst_inr?: number | string | null;
  grand_total_inr?: number | string | null;
}

export interface ReportLedgerRow {
  id: string;
  entry_date: string;
  voucher_type: string;
  voucher_ref?: string | null;
  account_type: string;
  party_id?: string | null;
  party_name?: string | null;
  narration?: string | null;
  document_id?: string | null;
  debit_inr?: number | string | null;
  credit_inr?: number | string | null;
}

export interface ReportCustomerRow {
  id: string;
  name?: string | null;
  credit_limit_inr?: number | string | null;
  opening_balance_inr?: number | string | null;
}

/* ---- shapes the UI reads ------------------------------------------------- */

export interface GstSummaryRow {
  docType: string;
  count: number;
  taxableInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  totalInr: number;
}

export interface GstAdjustmentRow {
  voucherType: string;
  count: number;
  valueInr: number;
  taxableInr: number;
  taxInr: number;
}

export interface GstSummary {
  from: string;
  to: string;
  output: GstSummaryRow[];
  input: GstSummaryRow[];
  adjustments: GstAdjustmentRow[];
  totalTaxableInr: number;
  totalCgstInr: number;
  totalSgstInr: number;
  totalIgstInr: number;
  notes: string[];
}

export interface DaybookRow {
  id: string;
  entryDate: string;
  voucherType: string;
  voucherRef: string | null;
  accountType: string;
  partyName: string | null;
  narration: string | null;
  debitInr: number;
  creditInr: number;
  runningInr: number;
}

export interface Daybook {
  from: string;
  to: string;
  rows: DaybookRow[];
  totalDebitInr: number;
  totalCreditInr: number;
}

/** One party's credit position against the limit on their khata. */
export interface CreditLimitRow {
  partyId: string;
  partyName: string;
  limitInr: number;
  outstandingInr: number;
  excessInr: number;
}

export interface DeskReports {
  period: { from: string; to: string };
  gst: GstSummary;
  daybook: Daybook;
  ageing: ReceivableAgeing;
  creditLimits: CreditLimitRow[];
}

/**
 * The ledger account a customer's balance lives on. Every party-balance read
 * below filters on it, so the other leg of a voucher (cash, sales, gst) can
 * never be mistaken for an invoice or a settlement.
 */
export const RECEIVABLE_ACCOUNT = 'customer';

/** Document types that carry output tax. */
export const OUTPUT_DOC_TYPES = ['TAX_INVOICE', 'CHALLAN'];
/** Document types that carry input tax. */
export const INPUT_DOC_TYPES = ['PURCHASE_ORDER'];

const inPeriod = (date: string, period: { from: string; to: string }) => date >= period.from && date <= period.to;

/* ---- GST summary --------------------------------------------------------- */

export function buildGstSummary(
  docs: ReportDocRow[],
  ledger: ReportLedgerRow[],
  period: { from: string; to: string }
): GstSummary {
  const byType = new Map<string, GstSummaryRow>();
  for (const d of docs) {
    const key = d.doc_type;
    const row =
      byType.get(key) ?? { docType: key, count: 0, taxableInr: 0, cgstInr: 0, sgstInr: 0, igstInr: 0, totalInr: 0 };
    row.count += 1;
    row.taxableInr = round2(
      row.taxableInr + num(d.subtotal_inr) + num(d.freight_inr) + num(d.loading_inr) - num(d.discount_inr)
    );
    row.cgstInr = round2(row.cgstInr + num(d.cgst_inr));
    row.sgstInr = round2(row.sgstInr + num(d.sgst_inr));
    row.igstInr = round2(row.igstInr + num(d.igst_inr));
    row.totalInr = round2(row.totalInr + num(d.grand_total_inr));
    byType.set(key, row);
  }
  const docById = new Map(docs.map((d) => [d.id, d]));

  // Notes in the period, with the tax split derived from the parent document —
  // a ledger note stores one amount, so the split cannot be read off the row.
  const noteGroups = new Map<string, GstAdjustmentRow>();
  for (const l of ledger) {
    if (l.voucher_type !== 'CREDIT_NOTE' && l.voucher_type !== 'DEBIT_NOTE') continue;
    if (!inPeriod(l.entry_date, period)) continue;
    if (l.account_type !== 'sales' && l.account_type !== 'purchase') continue;
    const value = round2(Math.max(num(l.debit_inr), num(l.credit_inr)));
    if (value <= 0) continue;
    const parent = l.document_id ? docById.get(l.document_id) : undefined;
    const grand = parent ? num(parent.grand_total_inr) : 0;
    const tax = parent ? num(parent.cgst_inr) + num(parent.sgst_inr) + num(parent.igst_inr) : 0;
    const taxShare = grand > 0 ? round2((value * tax) / grand) : 0;
    const g = noteGroups.get(l.voucher_type) ?? {
      voucherType: l.voucher_type,
      count: 0,
      valueInr: 0,
      taxableInr: 0,
      taxInr: 0,
    };
    g.count += 1;
    g.valueInr = round2(g.valueInr + value);
    g.taxInr = round2(g.taxInr + taxShare);
    g.taxableInr = round2(g.taxableInr + (value - taxShare));
    noteGroups.set(l.voucher_type, g);
  }

  const all = [...byType.values()];
  const output = all.filter((r) => OUTPUT_DOC_TYPES.includes(r.docType));
  const input = all.filter((r) => INPUT_DOC_TYPES.includes(r.docType));
  const adjustments = [...noteGroups.values()];
  const noteTax = round2(adjustments.reduce((s, a) => s + a.taxInr, 0));
  const noteTaxable = round2(adjustments.reduce((s, a) => s + a.taxableInr, 0));

  return {
    from: period.from,
    to: period.to,
    output,
    input,
    adjustments,
    totalTaxableInr: round2(output.reduce((s, r) => s + r.taxableInr, 0)),
    totalCgstInr: round2(output.reduce((s, r) => s + r.cgstInr, 0)),
    totalSgstInr: round2(output.reduce((s, r) => s + r.sgstInr, 0)),
    totalIgstInr: round2(output.reduce((s, r) => s + r.igstInr, 0)),
    notes: [
      `Output totals cover ${OUTPUT_DOC_TYPES.join(' and ')}; input totals cover ${INPUT_DOC_TYPES.join(', ')}.`,
      'The GST split on a note is derived from its parent document — the ledger stores a single amount per note.',
      `Adjustments in this period: taxable ${noteTaxable}, tax ${noteTax}.`,
      'Indicative working summary, not a GSTR return.',
    ],
  };
}

/* ---- daybook ------------------------------------------------------------- */

export function buildDaybook(ledger: ReportLedgerRow[], period: { from: string; to: string }): Daybook {
  let running = 0;
  const rows: DaybookRow[] = [];
  let totalDebit = 0;
  let totalCredit = 0;
  for (const l of ledger) {
    if (!inPeriod(l.entry_date, period)) continue;
    const debit = num(l.debit_inr);
    const credit = num(l.credit_inr);
    totalDebit = round2(totalDebit + debit);
    totalCredit = round2(totalCredit + credit);
    running = round2(running + debit - credit);
    rows.push({
      id: l.id,
      entryDate: l.entry_date,
      voucherType: l.voucher_type,
      voucherRef: l.voucher_ref ?? null,
      accountType: l.account_type,
      partyName: l.party_name ?? null,
      narration: l.narration ?? null,
      debitInr: debit,
      creditInr: credit,
      runningInr: running,
    });
  }
  return { from: period.from, to: period.to, rows, totalDebitInr: totalDebit, totalCreditInr: totalCredit };
}

/* ---- receivable ageing ---------------------------------------------------
 * RETIRED (Phase D0). The FIFO ageing used to live here and bucketed by
 * `entry_date`, excluded opening balances and ignored due dates — a second rule
 * that could disagree with `v_receivables_ageing`. Ageing now has exactly one
 * authority: the SQL views, mapped by `buildAgeingFromView()` in
 * `@/lib/ageingMath`. `buildCreditLimits`, `buildGstSummary` and `buildDaybook`
 * below are NOT duplicated by the views and stay here.
 * ------------------------------------------------------------------------- */

/* ---- credit-limit report ------------------------------------------------- */

export function buildCreditLimits(
  ledger: ReportLedgerRow[],
  customers: ReportCustomerRow[]
): CreditLimitRow[] {
  const customerIds = new Set(customers.map((c) => c.id));
  const balanceByParty = new Map<string, number>();
  for (const l of ledger) {
    const partyId = l.party_id ?? null;
    if (!partyId || !customerIds.has(partyId)) continue;
    // Same rule as the ageing: only the customer control account carries the
    // party's balance.
    if (l.account_type !== RECEIVABLE_ACCOUNT) continue;
    const delta = num(l.debit_inr) - num(l.credit_inr);
    balanceByParty.set(partyId, round2((balanceByParty.get(partyId) ?? 0) + delta));
  }

  const rows: CreditLimitRow[] = [];
  for (const c of customers) {
    const limit = num(c.credit_limit_inr);
    if (limit <= 0) continue;
    const outstanding = round2(num(c.opening_balance_inr) + (balanceByParty.get(c.id) ?? 0));
    if (outstanding > limit) {
      rows.push({
        partyId: c.id,
        partyName: c.name ?? 'Party',
        limitInr: limit,
        outstandingInr: outstanding,
        excessInr: round2(outstanding - limit),
      });
    }
  }
  rows.sort((a, b) => b.excessInr - a.excessInr);
  return rows;
}

/* ---- everything the Reports tab shows ------------------------------------ */

export function buildReports(input: {
  docs: ReportDocRow[];
  ledger: ReportLedgerRow[];
  customers: ReportCustomerRow[];
  /** Rows straight from `v_receivables_ageing` — the single ageing authority. */
  ageingRows: AgeingViewRow[];
  period: { from: string; to: string };
  asOf: string;
}): DeskReports {
  const { docs, ledger, customers, ageingRows, period, asOf } = input;
  return {
    period,
    gst: buildGstSummary(docs, ledger, period),
    daybook: buildDaybook(ledger, period),
    ageing: buildAgeingFromView(ageingRows, asOf),
    creditLimits: buildCreditLimits(ledger, customers),
  };
}
