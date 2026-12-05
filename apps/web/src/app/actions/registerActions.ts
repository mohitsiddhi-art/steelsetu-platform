'use server';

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
 */

export async function loadSalesRegisterAction(): Promise<SalesRegisterRow[]> {
  return getSalesRegister();
}

export async function loadPurchaseRegisterAction(): Promise<PurchaseRegisterRow[]> {
  return getPurchaseRegister();
}

export async function loadMarginByDocumentAction(): Promise<MarginRow[]> {
  return getMarginByDocument();
}
