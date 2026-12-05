import {
  AGEING_BUCKET_LABEL,
  AGEING_BUCKET_ORDER,
  isAgedBucket,
  type AgeingRow,
  type AgeingViewRow,
  type ReceivableAgeing,
} from '@/types/ageing';

/**
 * Ageing maths — pure, over the rows the SQL views return.
 *
 * This is the ONLY ageing rule in the app. It replaced a TypeScript-side
 * `buildAgeing()` that bucketed by `entry_date`, excluded opening balances and
 * ignored due dates — so the Reports tab and anything reading
 * `v_receivables_ageing` could disagree about the same khata. Now the view
 * decides the FIFO allocation, the bucket (`coalesce(due_date, entry_date)`) and
 * the opening/advance split; this file only groups what it returned.
 *
 * Rules that must not drift:
 *   * the four aged buckets are read from the row's own `bucket` — never
 *     recomputed from `age_days` here, or the two could disagree again;
 *   * `opening` and `advance` rows are collected into their OWN totals and are
 *     never folded into an age bucket;
 *   * an unrecognised bucket is skipped, not guessed into `90+`.
 */
export function buildAgeingFromView(rows: AgeingViewRow[], asOf: string): ReceivableAgeing {
  const byParty = new Map<string, AgeingRow>();
  const totals = AGEING_BUCKET_ORDER.map(() => 0);
  let advancesInr = 0;
  let openingInr = 0;

  for (const row of rows) {
    const amount = Number(row.amount_inr ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const bucket = String(row.bucket ?? '').trim();

    if (bucket === 'advance') {
      advancesInr = round2(advancesInr + amount);
      continue;
    }
    if (bucket === 'opening') {
      openingInr = round2(openingInr + amount);
      continue;
    }
    if (!isAgedBucket(bucket)) {
      // A bucket we do not know how to age is skipped rather than guessed.
      continue;
    }

    const key = row.party_id ?? row.party_company ?? row.party_name ?? '—';
    const existing = byParty.get(key) ?? {
      partyId: key,
      partyName: row.party_company || row.party_name || 'Party',
      buckets: AGEING_BUCKET_ORDER.map(() => 0),
      totalInr: 0,
    };
    const index = AGEING_BUCKET_ORDER.indexOf(bucket);
    existing.buckets[index] = round2(existing.buckets[index] + amount);
    existing.totalInr = round2(existing.totalInr + amount);
    totals[index] = round2(totals[index] + amount);
    byParty.set(key, existing);
  }

  const parties = [...byParty.values()].sort((a, b) => b.totalInr - a.totalInr);

  return {
    asOf,
    bucketLabels: AGEING_BUCKET_ORDER.map((b) => AGEING_BUCKET_LABEL[b]),
    rows: parties,
    totals,
    grandTotalInr: round2(totals.reduce((s, t) => s + t, 0)),
    advancesInr,
    openingInr,
    notes: [
      'Ageing is as of today and ignores the period — a 100-day-old balance is 100 days old either way.',
      'Buckets follow the invoice due date (falling back to the posting date where no due date is set).',
      'Only the party control account is aged, so the cash/sales legs of a voucher never count as an invoice.',
      'Opening balances and advances are shown separately and are never aged into a bucket.',
      'Source: the v_receivables_ageing / v_creditors_ageing views, under the caller’s own row-level security.',
    ],
  };
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
