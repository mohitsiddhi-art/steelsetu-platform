import { createSupabaseServerClient } from '@/lib/supabaseServer';
import type { AgeingViewRow } from '@/types/ageing';

/**
 * Ageing data access — server-only, read-only.
 *
 * Both views are `security_invoker = true`, so the caller's own RLS policies on
 * `ledger_entries`, `erp_documents`, `erp_customers` and `erp_vendors` decide
 * what comes back: a merchant sees its own parties and nobody else's. The views
 * are read with the session-bound client — no service-role key anywhere.
 *
 * No maths happens here or in the UI. The view already applied the FIFO
 * allocation, the due-date bucket and the opening/advance split; these functions
 * only fetch and normalise.
 */

const COLUMNS =
  'party_id, party_name, party_company, party_gstin, kind, bucket, amount_inr, age_days, due_date, doc_number';

async function readAgeingView(view: string): Promise<AgeingViewRow[]> {
  try {
    const client = await createSupabaseServerClient();
    // The two views are not in the generated Database types yet, so the table
    // name and projection are cast at this boundary.
    const { data, error } = await client
      .from(view as never)
      .select(COLUMNS);

    if (error) return [];
    const rows = (data ?? []) as unknown as AgeingViewRow[];
    // Biggest exposure first — the trader's eye should land on the largest debt.
    return [...rows].sort(
      (a, b) => Number(b.amount_inr ?? 0) - Number(a.amount_inr ?? 0)
    );
  } catch {
    return [];
  }
}

/** Debtors: customer receivables, FIFO-aged, opening/advance separated. */
export function getReceivablesAgeing(): Promise<AgeingViewRow[]> {
  return readAgeingView('v_receivables_ageing');
}

/** Creditors: supplier payables, FIFO-aged, opening/advance separated. */
export function getCreditorsAgeing(): Promise<AgeingViewRow[]> {
  return readAgeingView('v_creditors_ageing');
}
