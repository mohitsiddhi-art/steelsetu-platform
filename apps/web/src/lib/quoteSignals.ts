import { isTerminal } from '@/lib/quoteStage';
import type { QuoteStatus } from '@/services/quoteService';

/**
 * Derived pipeline signals — Phase C Batch 3b.
 *
 * The nine stages are the database's (`quotes_status_check`) and are not
 * widened here. What this module adds is the part a stage name cannot say: how
 * long a quotation has been sitting, whether it is about to lapse, and therefore
 * whether somebody needs to pick it up.
 *
 * Two rules govern everything below:
 *
 * 1. **Nothing is stored.** Age, expiry and staleness are computed from
 *    timestamps the row already has (`issued_at`, `updated_at`, `valid_until`),
 *    so there is no column to fall out of date and no migration to add one.
 *    Batch 3b therefore needs no schema change.
 *
 * 2. **`now` is a parameter, never `new Date()` inside.** The desk page passes a
 *    server-rendered instant down, which keeps the render deterministic and
 *    avoids a server/client hydration disagreement at a day boundary — and it
 *    makes every rule here directly testable with synthetic dates instead of
 *    only through a rendered table.
 *
 * The thresholds are deliberate and conservative:
 *   * a working stage untouched for **3 days** is stalled — the desk agreed on 3
 *     rather than 7 because a steel rate moves faster than a week;
 *   * a quotation inside **3 days** of `valid_until` is expiring soon, and the
 *     desk should chase it before it lapses rather than after.
 */

/** Days a working quotation may sit untouched before it is called stalled. */
export const NEEDS_ACTION_DAYS = 3;

/** Days before `valid_until` at which a quotation counts as expiring. */
export const EXPIRING_SOON_DAYS = 3;

/** Stages where a quotation is genuinely in flight and someone can act. */
const WORKING_STAGES: QuoteStatus[] = ['rate_locked', 'issued', 'viewed', 'negotiation'];

export interface QuoteSignals {
  /** Whole days since the quotation was issued, or null when it has no issue date. */
  ageDays: number | null;
  /** Whole days since anything last changed on it. */
  daysSinceUpdate: number | null;
  /** Days until `valid_until` — negative once it has passed. */
  daysToExpiry: number | null;
  /** In flight and untouched for `NEEDS_ACTION_DAYS` or more. */
  stalled: boolean;
  /** `valid_until` is today or within `EXPIRING_SOON_DAYS`. */
  expiringSoon: boolean;
  /** `valid_until` has passed (the row may not say `expired` yet — statuses are moved by hand). */
  lapsed: boolean;
  /** One verdict for the filter, plus the reasons behind it. */
  needsAction: boolean;
  /** Short human-readable reasons, in the order they should be read. */
  reasons: string[];
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Whole days from `a` to `b`, rounded towards zero, or null if either is unusable. */
function wholeDaysBetween(a: string | null | undefined, b: Date): number | null {
  if (!a) return null;
  const from = new Date(a).getTime();
  if (!Number.isFinite(from)) return null;
  return Math.trunc((b.getTime() - from) / MS_PER_DAY);
}

/**
 * The signals for one quotation.
 *
 * Terminal stages (`won`, `withdrawn`, `expired`) carry no signal at all: a
 * closed quotation is not late, and flagging it would train the desk to ignore
 * the flag.
 */
export function deriveQuoteSignals(
  quote: {
    status: string;
    issuedAt?: string | null;
    updatedAt?: string | null;
    createdAt?: string | null;
    validUntil?: string | null;
  },
  now: Date
): QuoteSignals {
  const status = quote.status as QuoteStatus;
  const terminal = isTerminal(status);

  const ageDays = wholeDaysBetween(quote.issuedAt ?? quote.createdAt, now);
  // updated_at is the honest "last touched" — not created_at, which never moves.
  const daysSinceUpdate = wholeDaysBetween(quote.updatedAt ?? quote.createdAt, now);
  // Inverted so the sign reads naturally: positive = still in the future.
  const expiryDelta = wholeDaysBetween(quote.validUntil, now);
  const daysToExpiry = expiryDelta === null ? null : -expiryDelta;

  const working = WORKING_STAGES.includes(status);

  const stalled =
    !terminal && working && daysSinceUpdate !== null && daysSinceUpdate >= NEEDS_ACTION_DAYS;

  const expiringSoon =
    !terminal &&
    working &&
    daysToExpiry !== null &&
    daysToExpiry >= 0 &&
    daysToExpiry <= EXPIRING_SOON_DAYS;

  const lapsed = !terminal && working && daysToExpiry !== null && daysToExpiry < 0;

  const reasons: string[] = [];
  if (stalled && daysSinceUpdate !== null) {
    reasons.push(`No movement for ${daysSinceUpdate} day${daysSinceUpdate === 1 ? '' : 's'}`);
  }
  if (lapsed) {
    reasons.push(`Validity passed ${Math.abs(daysToExpiry ?? 0)} day(s) ago`);
  } else if (expiringSoon) {
    reasons.push(
      daysToExpiry === 0 ? 'Expires today' : `Expires in ${daysToExpiry} day${daysToExpiry === 1 ? '' : 's'}`
    );
  }

  return {
    ageDays,
    daysSinceUpdate,
    daysToExpiry,
    stalled,
    expiringSoon,
    lapsed,
    needsAction: reasons.length > 0,
    reasons,
  };
}
