import type { QuoteStatus } from '@/services/quoteService';

/**
 * Quotation pipeline stages — Phase B.
 *
 * The database owns the status domain (`quotes_status_check`), the buyer's
 * token RPCs decide what a recipient may do, and this module only mirrors
 * those rules so the UI cannot offer a move the database will refuse.
 *
 * Keep the three sets below in lockstep with migration 030:
 *   * `isActionableByBuyer`  == the set `respond_to_quote()` accepts;
 *   * `isPlaceableByBuyer`   == the set `place_order_from_quote()` accepts;
 *   * `'won'` is written by neither the UI nor the desk — only
 *     `place_order_from_quote()` stamps it, because won means "an order exists".
 */

/** Stages a staff member may set by hand. `won` is deliberately absent. */
export const STAFF_SETTABLE_STAGES: QuoteStatus[] = ['rate_locked', 'issued', 'negotiation'];

/** Forward-only pipeline, in the order the desk works it. */
export const PIPELINE_ORDER: QuoteStatus[] = ['rate_locked', 'issued', 'negotiation', 'accepted', 'won'];

/**
 * Legal staff moves. Every stage can still be withdrawn; terminal stages have
 * no exits. `won` is unreachable from here by design.
 */
export const STAFF_TRANSITIONS: Record<QuoteStatus, QuoteStatus[]> = {
  rate_locked: ['issued', 'withdrawn'],
  issued: ['negotiation', 'viewed', 'expired', 'withdrawn'],
  viewed: ['negotiation', 'expired', 'withdrawn'],
  negotiation: ['issued', 'accepted', 'rejected', 'withdrawn'],
  accepted: ['withdrawn'],
  won: [],
  rejected: ['issued', 'negotiation'],
  expired: ['issued'],
  withdrawn: [],
};

export function staffMovesFrom(from: QuoteStatus): QuoteStatus[] {
  return STAFF_TRANSITIONS[from] ?? [];
}

export function canStaffMove(from: QuoteStatus, to: QuoteStatus): boolean {
  return staffMovesFrom(from).includes(to);
}

/** Mirrors `respond_to_quote()` — a recipient can still accept while we negotiate. */
export function isActionableByBuyer(status: QuoteStatus): boolean {
  return status === 'issued' || status === 'viewed' || status === 'rate_locked' || status === 'negotiation';
}

/** Mirrors `place_order_from_quote()` — an order can come out of any live stage. */
export function isPlaceableByBuyer(status: QuoteStatus): boolean {
  return isActionableByBuyer(status) || status === 'accepted';
}

export function isTerminal(status: QuoteStatus): boolean {
  return status === 'won' || status === 'withdrawn' || status === 'expired';
}

/**
 * Desk-side wording. `rate_locked` is honest about what it is: the rate is
 * locked with the supplier and the quotation is still being prepared, so a
 * token holder who opens the link early is told exactly that.
 */
export const QUOTE_STAGE_LABEL: Record<QuoteStatus, string> = {
  rate_locked: 'Rate locked — quotation being prepared',
  issued: 'Sent to buyer',
  viewed: 'Viewed by buyer',
  negotiation: 'In negotiation',
  accepted: 'Accepted by buyer',
  won: 'Converted to an order',
  rejected: 'Revision requested',
  expired: 'Expired',
  withdrawn: 'Withdrawn',
};

/** Short chip text (the full label is used in disclosures). */
export const QUOTE_STAGE_CHIP: Record<QuoteStatus, string> = {
  rate_locked: 'Rate locked',
  issued: 'Sent',
  viewed: 'Viewed',
  negotiation: 'Negotiation',
  accepted: 'Accepted',
  won: 'Won',
  rejected: 'Revision',
  expired: 'Expired',
  withdrawn: 'Withdrawn',
};

export const QUOTE_STAGE_TONE: Record<QuoteStatus, string> = {
  rate_locked: 'border-sky-800 bg-sky-950/60 text-sky-300',
  issued: 'border-blue-800 bg-blue-950/60 text-blue-300',
  viewed: 'border-blue-800 bg-blue-950/60 text-blue-300',
  negotiation: 'border-amber-800 bg-amber-950/60 text-amber-300',
  accepted: 'border-emerald-800 bg-emerald-950/60 text-emerald-300',
  won: 'border-emerald-700 bg-emerald-900/50 text-emerald-200',
  rejected: 'border-amber-800 bg-amber-950/60 text-amber-300',
  expired: 'border-slate-700 bg-slate-900 text-slate-400',
  withdrawn: 'border-slate-700 bg-slate-900 text-slate-400',
};

export function stageLabel(status: string): string {
  return QUOTE_STAGE_LABEL[status as QuoteStatus] ?? status;
}

export function stageChip(status: string): string {
  return QUOTE_STAGE_CHIP[status as QuoteStatus] ?? status;
}

export function stageTone(status: string): string {
  return QUOTE_STAGE_TONE[status as QuoteStatus] ?? 'border-slate-700 bg-slate-900 text-slate-400';
}
