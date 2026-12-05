/**
 * Ageing shapes shared by the SQL views (Phase A) and the UI (Phase E).
 *
 * The views `v_receivables_ageing` / `v_creditors_ageing` are the single
 * authority for ageing: they bucket by `coalesce(due_date, entry_date)` and emit
 * opening balances and unallocated advances as their own `kind` rows. Nothing in
 * the UI re-derives those numbers — it renders what the view returned.
 *
 * `bucket` values on a row are therefore one of the four age buckets, or
 * `'opening'`, or `'advance'`.
 */
export type AgeingKind = 'invoice' | 'bill' | 'opening' | 'advance';

export type AgeingBucket = '0-30' | '31-60' | '61-90' | '90+';

/** Fixed display order. Never re-sorted by value — a trader reads the age, not the size. */
export const AGEING_BUCKET_ORDER: AgeingBucket[] = ['0-30', '31-60', '61-90', '90+'];

/** Human labels, matching the buckets the view emits. */
export const AGEING_BUCKET_LABEL: Record<AgeingBucket, string> = {
  '0-30': '0–30 days',
  '31-60': '31–60 days',
  '61-90': '61–90 days',
  '90+': '90+ days',
};

/** One row of `v_receivables_ageing` / `v_creditors_ageing` (snake_case, as returned). */
export interface AgeingViewRow {
  party_id: string | null;
  party_name: string | null;
  party_company: string | null;
  party_gstin: string | null;
  kind: string;
  bucket: string;
  amount_inr: number | string | null;
  age_days: number | null;
  due_date?: string | null;
  doc_number?: string | null;
}

/** True when the bucket string is one of the four aged buckets. */
export function isAgedBucket(bucket: string): bucket is AgeingBucket {
  return (AGEING_BUCKET_ORDER as string[]).includes(bucket);
}

/** One party's aged position: four bucket totals plus a grand total. */
export interface AgeingRow {
  partyId: string;
  partyName: string;
  /** Aligned with `AGEING_BUCKET_ORDER`. */
  buckets: number[];
  totalInr: number;
}

/** What an ageing screen shows. Opening and advances are separate fields, never buckets. */
export interface ReceivableAgeing {
  asOf: string;
  bucketLabels: string[];
  rows: AgeingRow[];
  totals: number[];
  grandTotalInr: number;
  /** Unsettled receipts sitting as an advance — excluded from the buckets. */
  advancesInr: number;
  /** Opening balances — shown separately, never aged into a bucket. */
  openingInr: number;
  notes: string[];
}
