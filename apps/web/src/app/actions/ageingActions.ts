'use server';

import { isStaffOrMerchantMember } from '@/services/authService';
import { getCreditorsAgeing, getReceivablesAgeing } from '@/services/ageingService';
import type { AgeingViewRow } from '@/types/ageing';

/**
 * Read-only ageing actions for the trade-desk client.
 *
 * They only ever read the Phase A views, so there is nothing to validate and
 * nothing to write; failures come back as an empty list rather than an error the
 * console would have to swallow.
 *
 * Each action first requires a verified staff session or a signed-in merchant
 * member (`isStaffOrMerchantMember`). An unauthenticated / unauthorised caller
 * gets an empty list — a clean, non-throwing rejection that matches the actions'
 * own convention — and never reaches the query. RLS and the `security_invoker`
 * views remain the final authority, so an allowed caller still sees only their
 * own tenant's rows.
 */

export async function loadReceivablesAgeingAction(): Promise<AgeingViewRow[]> {
  if (!(await isStaffOrMerchantMember())) return [];
  return getReceivablesAgeing();
}

export async function loadCreditorsAgeingAction(): Promise<AgeingViewRow[]> {
  if (!(await isStaffOrMerchantMember())) return [];
  return getCreditorsAgeing();
}
