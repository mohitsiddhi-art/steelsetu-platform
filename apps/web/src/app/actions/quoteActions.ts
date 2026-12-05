'use server';

import {
  CreateQuoteInput,
  CreateQuoteResult,
  RespondResult,
  createQuote,
  respondToQuote,
} from '@/services/quoteService';
import {
  AdvanceStageResult,
  advanceQuoteStage,
} from '@/services/quoteService';
import type { QuoteStatus } from '@/services/quoteService';

/**
 * Quotation server actions — Module 2, Part A.
 *
 * `createQuoteAction` is staff-only (re-verified inside `createQuote`, and the
 * `quotes` RLS policies enforce it a second time). The two recipient actions
 * are token-authorised, so they work from the private link without sign-in.
 */

export async function createQuoteAction(input: CreateQuoteInput): Promise<CreateQuoteResult> {
  return createQuote(input);
}

export async function acceptQuoteAction(token: string): Promise<RespondResult> {
  return respondToQuote(token, 'accept');
}

export async function requestQuoteRevisionAction(
  token: string,
  note: string
): Promise<RespondResult> {
  if (note && note.length > 800) {
    return { ok: false, error: 'Please keep the note under 800 characters.' };
  }
  return respondToQuote(token, 'request_revision', note);
}

/**
 * Move a quote along the desk's pipeline (Phase B). Staff-only: re-verified in
 * `advanceQuoteStage` and again by the `quotes` staff UPDATE policy. Rates and
 * lines are never touched, and `won` cannot be set from here.
 */
export async function advanceQuoteStageAction(input: {
  quoteId: string;
  to: QuoteStatus;
  note?: string | null;
}): Promise<AdvanceStageResult> {
  return advanceQuoteStage(input);
}
