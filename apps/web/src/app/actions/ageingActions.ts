'use server';

import { getCreditorsAgeing, getReceivablesAgeing } from '@/services/ageingService';
import type { AgeingViewRow } from '@/types/ageing';

/**
 * Read-only ageing actions for the trade-desk client.
 *
 * They only ever read the Phase A views, so there is nothing to validate and
 * nothing to write; failures come back as an empty list rather than an error the
 * console would have to swallow.
 */

export async function loadReceivablesAgeingAction(): Promise<AgeingViewRow[]> {
  return getReceivablesAgeing();
}

export async function loadCreditorsAgeingAction(): Promise<AgeingViewRow[]> {
  return getCreditorsAgeing();
}
