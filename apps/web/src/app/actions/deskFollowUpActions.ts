'use server';

import { revalidatePath } from 'next/cache';
import {
  FOLLOW_UP_CHANNELS,
  completeFollowUp,
  logFollowUp,
  type FollowUpChannel,
  type LogFollowUpInput,
} from '@/services/deskFollowUpService';
import type { DeskResult } from '@/services/deskSourcingService';

/**
 * Desk actions for the CRM follow-up tracker (Phase C).
 *
 * Staff-only like every other desk action, and checked three times over: the page
 * guard, `requireStaff()` inside the service, and the table's own RLS policies.
 * This layer keeps the *shape* of what may be sent in one place; it is not the
 * gate. Note what is absent — there is no action to append to the trail, because
 * a trigger owns that write, and no action that edits a follow-up's content,
 * because the table refuses it.
 */

function isBadId(v: unknown): boolean {
  return typeof v !== 'string' || v.trim().length === 0 || v.length > 64;
}

export interface FollowUpActionResult extends DeskResult {}

/** Log one follow-up against a quotation. */
export async function logFollowUpAction(input: LogFollowUpInput): Promise<FollowUpActionResult> {
  if (isBadId(input?.quoteId)) return { ok: false, error: 'Choose a quotation.' };
  const channel = input?.channel as FollowUpChannel;
  if (!FOLLOW_UP_CHANNELS.includes(channel)) return { ok: false, error: 'Unknown channel.' };

  const result = await logFollowUp({ ...input, channel });
  if (result.ok) revalidatePath('/trade-desk');
  return { ok: result.ok, error: result.error };
}

/** Close one follow-up. Exactly one write, and it is believed only if a row came back. */
export async function completeFollowUpAction(id: string): Promise<FollowUpActionResult> {
  if (isBadId(id)) return { ok: false, error: 'Missing the follow-up.' };

  const result = await completeFollowUp(id);
  if (result.ok) revalidatePath('/trade-desk');
  return result;
}
