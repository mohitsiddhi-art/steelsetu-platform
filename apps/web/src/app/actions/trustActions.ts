'use server';

import { getStaffIdentity } from '@/services/authService';
import { recomputeSupplierTrustScores } from '@/services/trustRecomputeService';

/**
 * Admin action: recompute every supplier's trust score from real signals.
 *
 * Staff-only — re-verifies the Supabase staff identity before writing, and the
 * RLS policies on `supplier_trust_scores` / `supplier_badges` (migration 011)
 * enforce the same rule a second time. Idempotent and non-destructive.
 */

export interface TrustRecomputeActionResult {
  ok: boolean;
  error?: string;
  suppliersUpdated?: number;
  badgesWritten?: number;
  badgesRevoked?: number;
  badgesRestored?: number;
  /** False when the run could not be recorded in `trust_recompute_runs`. */
  runLogged?: boolean;
}

/**
 * Admin action: recompute every supplier's trust score from real signals.
 *
 * `manual` source on purpose: this is the button, not a scheduled job, and the
 * run log distinguishes the two so a future cron does not muddy the history.
 */
export async function recomputeTrustScoresAction(): Promise<TrustRecomputeActionResult> {
  const staff = await getStaffIdentity();
  if (!staff) {
    return { ok: false, error: 'Not authorised. Staff sign-in required.' };
  }

  const result = await recomputeSupplierTrustScores({ actor: staff.id, source: 'manual' });
  if (!result) {
    return { ok: false, error: 'Trust recompute failed. Check the server logs.' };
  }

  return {
    ok: true,
    suppliersUpdated: result.suppliersUpdated,
    badgesWritten: result.badgesWritten,
    badgesRevoked: result.badgesRevoked,
    badgesRestored: result.badgesRestored,
    runLogged: result.runLogged,
  };
}
