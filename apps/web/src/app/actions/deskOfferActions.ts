'use server';

import { revalidatePath } from 'next/cache';
import {
  markOfferRejected,
  markOfferSelected,
  routeRfqToSuppliers,
  setDistributionStatus,
  type DeskResult,
  type DistributionStatus,
} from '@/services/deskSourcingService';

/**
 * Desk actions for the supplier-offer comparison surface (Phase C Batch 3).
 *
 * Every one of these is staff-only, and the check happens three times over: the
 * page guard, `requireStaff()` inside the service, and the `Staff …` RLS policies
 * plus the 039 guard triggers inside the database. This layer exists to keep the
 * *shape* of what may be sent in one place, not to be the gate.
 */

const DISTRIBUTION_STATUSES: DistributionStatus[] = [
  'sent',
  'viewed',
  'quoted',
  'declined',
  'no_response',
];

function isBadId(v: unknown): boolean {
  return typeof v !== 'string' || v.trim().length === 0 || v.length > 64;
}

export interface DeskActionResult extends DeskResult {}

/** Route a requirement to one or more mills. */
export async function routeRfqAction(
  rfqId: string,
  supplierIds: string[]
): Promise<DeskActionResult> {
  if (isBadId(rfqId)) return { ok: false, error: 'Missing the requirement.' };

  const ids = Array.isArray(supplierIds)
    ? [...new Set(supplierIds.filter((id) => !isBadId(id)))]
    : [];

  if (ids.length === 0) return { ok: false, error: 'Choose at least one mill.' };
  // A routing batch is a deliberate act; an accidental 100-mill paste is not.
  if (ids.length > 25) return { ok: false, error: 'Route to at most 25 mills at a time.' };

  const result = await routeRfqToSuppliers(rfqId, ids);
  if (result.ok) revalidatePath('/trade-desk');
  return result;
}

/** Move a routing's status (the desk acting on a mill's behalf). */
export async function setDistributionStatusAction(
  distributionId: string,
  status: DistributionStatus
): Promise<DeskActionResult> {
  if (isBadId(distributionId)) return { ok: false, error: 'Missing the routing.' };
  if (!DISTRIBUTION_STATUSES.includes(status)) {
    return { ok: false, error: 'Unknown routing status.' };
  }

  const result = await setDistributionStatus(distributionId, status);
  if (result.ok) revalidatePath('/trade-desk');
  return result;
}

/**
 * Mark the winning offer. One write, one row — the award cannot half-happen.
 *
 * This deliberately does **not** create the buyer quote: the desk reprices
 * first. `?award=<offerId>` opens the existing builder prefilled with everything
 * except the rate, so the mill's margin is a decision the desk makes, not a
 * value that leaks across.
 */
export async function selectOfferAction(offerId: string): Promise<DeskActionResult> {
  if (isBadId(offerId)) return { ok: false, error: 'Missing the offer.' };
  const result = await markOfferSelected(offerId);
  if (result.ok) revalidatePath('/trade-desk');
  return result;
}

/** Reject one offer. Manual and per-offer, by decision. */
export async function rejectOfferAction(offerId: string): Promise<DeskActionResult> {
  if (isBadId(offerId)) return { ok: false, error: 'Missing the offer.' };
  const result = await markOfferRejected(offerId);
  if (result.ok) revalidatePath('/trade-desk');
  return result;
}
