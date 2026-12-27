import { createSupabaseServerClient } from '@/lib/supabaseServer';
import { getStaffIdentity } from '@/services/authService';
import type { DeskResult } from '@/services/deskSourcingService';
import { FOLLOW_UP_CHANNELS, FOLLOW_UP_CHANNEL_LABEL, type FollowUpChannel } from '@/lib/followUpSignals';

// Re-exported so a server-side caller may keep importing the vocabulary from here;
// the definitions live in `lib/followUpSignals` because client components need them
// and this module pulls in `next/headers` through the Supabase server client.
export { FOLLOW_UP_CHANNELS, FOLLOW_UP_CHANNEL_LABEL };
export type { FollowUpChannel };

/**
 * The desk's follow-up book — Phase C, the other half of the CRM tracker.
 *
 * `quotes` says where a quotation is; `quote_follow_ups` says who owes the next
 * move and by when. Everything here is staff-only and the database agrees: the
 * table's three policies all carry the `app_metadata.staff` clause, so a buyer or
 * a mill reading these functions gets an empty list rather than a refusal.
 *
 * Two habits worth stating, because both were learned the hard way in 041/042:
 *
 *   * a write is believed only when the database **returns a row**. A staff RLS
 *     miss is not an error, it is an empty result — and a second closure of an
 *     already-completed follow-up returns **no error and changes nothing**. So
 *     `completeFollowUp` treats "no row" as a failure to report, never as success.
 *   * `quote_status_events` is written by a **trigger**, never from here. This
 *     module only reads it. Nothing in the app can forge a trail entry, which is
 *     the entire point of moving that write into the database.
 */

/** A follow-up as the desk lists it. */
export interface DeskFollowUp {
  id: string;
  quoteId: string;
  quoteRef: string;
  buyerLabel: string;
  dueOn: string;
  channel: FollowUpChannel;
  note: string | null;
  staffAssignee: string | null;
  completedAt: string | null;
  completedBy: string | null;
  createdBy: string | null;
  createdAt: string;
}

/** One leg of a quotation's round trip, as appended by the trigger. */
export interface QuoteTimelineEvent {
  id: string;
  quoteId: string;
  fromStatus: string | null;
  toStatus: string;
  actorRole: string;
  actorUserId: string | null;
  createdAt: string;
}

/** A row this module may write. Kept in one place so the shape cannot drift. */
export interface LogFollowUpInput {
  quoteId: string;
  dueOn: string;
  channel: FollowUpChannel;
  note?: string | null;
  staffAssignee?: string | null;
}

/** Staff, or nothing. Re-checked here so a forged call never reaches the DB. */
async function requireStaff(): Promise<{ id: string } | null> {
  const staff = await getStaffIdentity();
  return staff ? { id: staff.id } : null;
}

/** A note is a note, not a filing cabinet. */
const MAX_NOTE = 500;
/** Enough to work a month of follow-ups without paginating a desk tool. */
const MAX_FOLLOW_UPS = 300;
const MAX_EVENTS = 800;

/**
 * Every follow-up the staff session may see, soonest due first.
 *
 * The quote's reference and buyer are resolved in a second query rather than an
 * embedded select — the same shape `deskSourcingService` uses, and it keeps the
 * label logic in one place instead of relying on a PostgREST relationship hint.
 */
export async function getDeskFollowUps(): Promise<DeskFollowUp[]> {
  const staff = await requireStaff();
  if (!staff) return [];
  const client = await createSupabaseServerClient();

  const { data: rows, error } = await client
    .from('quote_follow_ups')
    .select(
      'id, quote_id, due_on, channel, note, staff_assignee, completed_at, completed_by, created_by, created_at'
    )
    // Open work first, then by when it is due: the desk reads this top-down.
    .order('completed_at', { ascending: true, nullsFirst: true })
    .order('due_on', { ascending: true })
    .limit(MAX_FOLLOW_UPS);

  if (error) {
    console.error('[deskFollowUpService] follow-ups read failed:', error.message);
    return [];
  }
  if (!rows || rows.length === 0) return [];

  const quoteIds = [...new Set(rows.map((r) => r.quote_id))];
  const { data: quoteRows } = await client
    .from('quotes')
    .select('id, quote_ref, buyer_company, buyer_name')
    .in('id', quoteIds);

  const quotes = new Map(
    (quoteRows ?? []).map((q) => [
      q.id,
      {
        ref: q.quote_ref as string,
        buyer: (q.buyer_company || q.buyer_name || 'Buyer') as string,
      },
    ])
  );

  return rows.map((r) => {
    const q = quotes.get(r.quote_id);
    return {
      id: r.id,
      quoteId: r.quote_id,
      quoteRef: q?.ref ?? '—',
      buyerLabel: q?.buyer ?? 'Buyer',
      dueOn: r.due_on,
      channel: r.channel as FollowUpChannel,
      note: r.note,
      staffAssignee: r.staff_assignee,
      completedAt: r.completed_at,
      completedBy: r.completed_by,
      createdBy: r.created_by,
      createdAt: r.created_at,
    };
  });
}

/**
 * The trail for the quotations in hand, grouped by quote.
 *
 * Read-only: 043 moved the write into a trigger on `quotes`, so there is no
 * append path in the app at all. `actorRole` is whatever the trigger could
 * honestly determine — `staff`, `buyer`, or `system` for a token response, which
 * is authorised by the link rather than by a user.
 */
export async function getQuoteTimelines(
  quoteIds: string[]
): Promise<Record<string, QuoteTimelineEvent[]>> {
  const staff = await requireStaff();
  if (!staff) return {};

  const ids = [...new Set(quoteIds.filter((id) => typeof id === 'string' && id.trim().length > 0))];
  if (ids.length === 0) return {};

  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('quote_status_events')
    .select('id, quote_id, from_status, to_status, actor_role, actor_user_id, created_at')
    .in('quote_id', ids)
    .order('created_at', { ascending: true })
    .limit(MAX_EVENTS);

  if (error) {
    console.error('[deskFollowUpService] trail read failed:', error.message);
    return {};
  }

  const grouped: Record<string, QuoteTimelineEvent[]> = {};
  for (const row of data ?? []) {
    const list = grouped[row.quote_id] ?? (grouped[row.quote_id] = []);
    list.push({
      id: row.id,
      quoteId: row.quote_id,
      fromStatus: row.from_status,
      toStatus: row.to_status,
      actorRole: row.actor_role,
      actorUserId: row.actor_user_id,
      createdAt: row.created_at,
    });
  }
  return grouped;
}

/**
 * Log a follow-up — one INSERT, one row.
 *
 * `created_by` must be the caller: the RLS `WITH CHECK` requires it, and the
 * table's guard refuses a row that is born completed. Both are asserted here as
 * well so the desk gets a sentence rather than a silent nothing.
 */
export async function logFollowUp(
  input: LogFollowUpInput
): Promise<DeskResult & { id?: string }> {
  const staff = await requireStaff();
  if (!staff) return { ok: false, error: 'A staff session is required.' };

  const quoteId = input.quoteId?.trim();
  if (!quoteId) return { ok: false, error: 'Choose a quotation.' };

  const dueOn = input.dueOn?.trim();
  // A date-only value: anything else would compare wrongly against the UTC day
  // arithmetic in `lib/followUpSignals`.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueOn)) return { ok: false, error: 'Choose a due date.' };

  if (!FOLLOW_UP_CHANNELS.includes(input.channel)) {
    return { ok: false, error: 'Unknown channel.' };
  }

  const note = input.note?.trim() || null;
  if (note && note.length > MAX_NOTE) {
    return { ok: false, error: `Keep the note under ${MAX_NOTE} characters.` };
  }

  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('quote_follow_ups')
    .insert({
      quote_id: quoteId,
      due_on: dueOn,
      channel: input.channel,
      note,
      // Defaulted to the caller: an unowned follow-up is how a quotation dies.
      staff_assignee: input.staffAssignee?.trim() || staff.id,
      created_by: staff.id,
      completed_at: null,
      completed_by: null,
    })
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[deskFollowUpService] log follow-up failed:', error.message);
    return { ok: false, error: 'Could not log the follow-up.' };
  }
  // A staff RLS miss is an empty result, not an error. Fail closed.
  if (!data) return { ok: false, error: 'Could not log the follow-up.' };

  return { ok: true, id: data.id };
}

/**
 * Close a follow-up — the one permitted change to the row.
 *
 * ⚠️ The `.is('completed_at', null)` filter and the returned-row check are the
 * whole point. Closing an already-closed follow-up is refused by the UPDATE
 * policy's `USING (completed_at IS NULL)`, and RLS filtering a row is **not an
 * error** — it is a successful statement that changed nothing. So an empty result
 * here must be reported as a failure; reporting "completed" on it would tell the
 * desk a chase was logged when it was not.
 */
export async function completeFollowUp(id: string): Promise<DeskResult> {
  const staff = await requireStaff();
  if (!staff) return { ok: false, error: 'A staff session is required.' };

  const followUpId = id?.trim();
  if (!followUpId) return { ok: false, error: 'Missing the follow-up.' };

  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('quote_follow_ups')
    .update({ completed_at: new Date().toISOString(), completed_by: staff.id })
    .eq('id', followUpId)
    .is('completed_at', null)
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[deskFollowUpService] complete follow-up failed:', error.message);
    return { ok: false, error: 'Could not close the follow-up.' };
  }
  if (!data) {
    // Zero rows: already closed, or not visible to this session. Either way it is
    // NOT a success, and the UI must say so rather than showing a tick.
    return { ok: false, error: 'already_completed' };
  }
  return { ok: true };
}
