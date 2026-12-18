'use server';

import { isStaffOrMerchantMember } from '@/services/authService';
import {
  getMarginByDocument,
  getPurchaseRegister,
  getSalesRegister,
} from '@/services/registerService';
import type { MarginRow, PurchaseRegisterRow, SalesRegisterRow } from '@/types/register';

/**
 * Read-only register actions for the trade-desk client.
 *
 * The Phase A views are the only source; there is nothing to validate and
 * nothing to write, so a failure comes back as an empty list rather than an
 * error the console would have to swallow.
 *
 * Each action first requires a verified staff session or a signed-in merchant
 * member (`isStaffOrMerchantMember`). An unauthenticated / unauthorised caller
 * gets an empty list — a clean, non-throwing rejection that matches the actions'
 * own convention — and never reaches the query. RLS and the `security_invoker`
 * views remain the final authority, so an allowed caller still sees only their
 * own tenant's rows.
 */

export async function loadSalesRegisterAction(): Promise<SalesRegisterRow[]> {
  if (!(await isStaffOrMerchantMember())) return [];
  return getSalesRegister();
}

export async function loadPurchaseRegisterAction(): Promise<PurchaseRegisterRow[]> {
  if (!(await isStaffOrMerchantMember())) return [];
  return getPurchaseRegister();
}

export async function loadMarginByDocumentAction(): Promise<MarginRow[]> {
  if (!(await isStaffOrMerchantMember())) return [];
  return getMarginByDocument();
}
