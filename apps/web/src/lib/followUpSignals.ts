/**
 * Derived follow-up signals — Phase C, the CRM tracker.
 *
 * The same two rules as `lib/quoteSignals`, for the same reasons:
 *
 * 1. **Nothing is stored.** Overdue, due-today and "how long has this been
 *    sitting" are computed from `due_on` and `created_at`, so there is no column
 *    to fall out of date.
 * 2. **`now` is a parameter, never `new Date()` inside.** The desk page passes a
 *    server-rendered instant down, so the render is deterministic across
 *    hydration and every rule below is testable with synthetic dates.
 *
 * The whole-day arithmetic is deliberately the same shape as `quoteSignals`
 * (UTC calendar days, truncated towards zero) so a follow-up and the quotation it
 * belongs to never disagree about what "3 days" means. It is duplicated rather
 * than shared because the two modules are meant to be readable apart — but the
 * rule is one rule, and both must be changed together if it ever changes.
 */

/** Days before `due_on` at which a follow-up counts as coming up. */
export const DUE_SOON_DAYS = 3;

/**
 * The channel vocabulary, kept **here** rather than in the service on purpose.
 *
 * The desk components are client components, and the service reaches for
 * `createSupabaseServerClient()` → `next/headers`, which cannot be bundled for the
 * browser. A client component that imported these constants from the service would
 * drag `next/headers` into the client graph and fail the build — so the vocabulary
 * that both sides need lives in this dependency-free module, and the service
 * re-exports it to keep its own surface unchanged.
 */
export type FollowUpChannel = 'call' | 'whatsapp' | 'email' | 'visit' | 'other';

export const FOLLOW_UP_CHANNELS: FollowUpChannel[] = ['call', 'whatsapp', 'email', 'visit', 'other'];

export const FOLLOW_UP_CHANNEL_LABEL: Record<FollowUpChannel, string> = {
  call: 'Call',
  whatsapp: 'WhatsApp',
  email: 'Email',
  visit: 'Visit',
  other: 'Other',
};

export type FollowUpBucket = 'overdue' | 'due_today' | 'due_soon' | 'open' | 'closed';

export interface FollowUpSignals {
  /** Whole days since the follow-up was logged, or null when it has no timestamp. */
  openAgeDays: number | null;
  /** Days until `due_on` — negative once the date has passed. */
  daysUntilDue: number | null;
  /** `due_on` is behind us and it is still open. */
  overdue: boolean;
  /** `due_on` is today and it is still open. */
  dueToday: boolean;
  /** Due within `DUE_SOON_DAYS`, today included. */
  dueSoon: boolean;
  /** It has been closed. Nothing is late once it is done. */
  closed: boolean;
  /** One verdict for the filter. */
  needsAction: boolean;
  /** The bucket the row is listed under. */
  bucket: FollowUpBucket;
  /** A short phrase for the row, in the order it should be read. */
  reasons: string[];
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Whole UTC calendar days **until** `dueOn` — positive when the date is still
 * ahead, negative once it has passed.
 *
 * The sign direction is the whole point: a first draft subtracted the other way
 * round and reported every future date as overdue, which the render probe caught
 * immediately (a follow-up due next week read "10 days overdue"). A number that
 * feeds an alert must be tested against a real row, not just reasoned about.
 *
 * `due_on` is a DATE, so it is anchored to UTC midnight and `now` is reduced to its
 * UTC day before subtracting. Comparing a date to an instant in the server's local
 * zone would make a follow-up fall due at a different moment depending on where the
 * server runs — which is exactly the kind of bug a due date cannot have.
 */
function daysUntil(dueOn: string, now: Date): number | null {
  if (!dueOn) return null;
  const iso = dueOn.length <= 10 ? `${dueOn}T00:00:00Z` : dueOn;
  const due = Date.parse(iso);
  if (!Number.isFinite(due)) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.trunc((due - today) / MS_PER_DAY);
}

function wholeDaysSince(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const from = Date.parse(iso);
  if (!Number.isFinite(from)) return null;
  return Math.trunc((now.getTime() - from) / MS_PER_DAY);
}

/** The signals for one follow-up. */
export function deriveFollowUpSignals(
  followUp: {
    dueOn: string;
    createdAt?: string | null;
    completedAt?: string | null;
  },
  now: Date
): FollowUpSignals {
  const closed = Boolean(followUp.completedAt);
  const openAgeDays = wholeDaysSince(followUp.createdAt, now);
  const daysUntilDue = daysUntil(followUp.dueOn, now);

  // A closed follow-up is not late — flagging it would train the desk to ignore
  // the flag, exactly as a closed quotation is not "stalled".
  const overdue = !closed && daysUntilDue !== null && daysUntilDue < 0;
  const dueToday = !closed && daysUntilDue === 0;
  const dueSoon =
    !closed && daysUntilDue !== null && daysUntilDue > 0 && daysUntilDue <= DUE_SOON_DAYS;

  const reasons: string[] = [];
  if (overdue && daysUntilDue !== null) {
    reasons.push(`${Math.abs(daysUntilDue)} day${Math.abs(daysUntilDue) === 1 ? '' : 's'} overdue`);
  } else if (dueToday) {
    reasons.push('Due today');
  } else if (dueSoon && daysUntilDue !== null) {
    reasons.push(`Due in ${daysUntilDue} day${daysUntilDue === 1 ? '' : 's'}`);
  }

  const bucket: FollowUpBucket = closed
    ? 'closed'
    : overdue
      ? 'overdue'
      : dueToday
        ? 'due_today'
        : dueSoon
          ? 'due_soon'
          : 'open';

  return {
    openAgeDays,
    daysUntilDue,
    overdue,
    dueToday,
    dueSoon,
    closed,
    needsAction: overdue || dueToday || dueSoon,
    bucket,
    reasons,
  };
}
