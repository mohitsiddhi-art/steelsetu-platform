'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CalendarClock, Check, ChevronDown, ClipboardList, Loader2, Plus } from 'lucide-react';
// Runtime values come from `lib` — importing them from the service would pull
// `next/headers` into this client bundle. Types are erased, so they may come from
// either side.
import {
  DUE_SOON_DAYS,
  FOLLOW_UP_CHANNEL_LABEL,
  FOLLOW_UP_CHANNELS,
  deriveFollowUpSignals,
  type FollowUpChannel,
} from '@/lib/followUpSignals';
import type { DeskFollowUp } from '@/services/deskFollowUpService';
import { completeFollowUpAction, logFollowUpAction } from '@/app/actions/deskFollowUpActions';
import { NEEDS_ACTION_DAYS, deriveQuoteSignals } from '@/lib/quoteSignals';
import { formatDateTime } from '@/lib/format';

/**
 * The desk's follow-up book — who owes the next move, and by when.
 *
 * The pipeline answers where a quotation *is*; this answers who is going to do
 * something about it. Two things it deliberately does not do:
 *
 *   * it never edits or reopens a follow-up — the table refuses both, and a
 *     tracker you can quietly rewrite is not a tracker;
 *   * it never reports a closure that did not happen. Closing an already-closed
 *     follow-up is refused by RLS as **a successful statement that changed no
 *     rows**, so `completeFollowUp` returns a failure on an empty result and this
 *     component shows a warning, not a tick.
 *
 * The 3-day rule is the same one the pipeline uses (`NEEDS_ACTION_DAYS`). Its
 * point here is the *gap*: a quotation the pipeline flags as needing action, with
 * no open follow-up against it, is one nobody owns — which is the real failure
 * this panel exists to surface.
 */

export interface FollowUpQuoteOption {
  id: string;
  quoteRef: string;
  buyerLabel: string;
  status: string;
  issuedAt: string;
  updatedAt: string;
  validUntil: string | null;
}

type FilterKey = 'open' | 'overdue' | 'done' | 'all';

/** "You" for the caller, a short id for anyone else — there is no staff directory yet. */
export function assigneeLabel(assignee: string | null, meId: string | null): string {
  if (!assignee) return 'Unassigned';
  if (meId && assignee === meId) return 'You';
  return `${assignee.slice(0, 8)}…${assignee.slice(-4)}`;
}

export default function QuoteFollowUps({
  followUps,
  quotes,
  nowIso,
  currentUserId,
}: {
  followUps: DeskFollowUp[];
  quotes: FollowUpQuoteOption[];
  /** The server's instant, so overdue/due are computed once and agree on both sides. */
  nowIso: string;
  currentUserId: string | null;
}) {
  const router = useRouter();
  const now = useMemo(() => new Date(nowIso), [nowIso]);

  const [filter, setFilter] = useState<FilterKey>('open');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [open, setOpen] = useState(followUps.length > 0);

  // The log form.
  const [showForm, setShowForm] = useState(false);
  const [formQuote, setFormQuote] = useState(quotes[0]?.id ?? '');
  const [formDue, setFormDue] = useState('');
  const [formChannel, setFormChannel] = useState<FollowUpChannel>('call');
  const [formNote, setFormNote] = useState('');
  const [saving, setSaving] = useState(false);

  const signalsById = useMemo(
    () => new Map(followUps.map((f) => [f.id, deriveFollowUpSignals(f, now)])),
    [followUps, now]
  );

  const counts = useMemo(() => {
    const c = { open: 0, overdue: 0, done: 0, all: followUps.length };
    for (const f of followUps) {
      const s = signalsById.get(f.id);
      if (!s) continue;
      if (s.closed) c.done += 1;
      else c.open += 1;
      if (s.overdue) c.overdue += 1;
    }
    return c;
  }, [followUps, signalsById]);

  const visible = useMemo(() => {
    if (filter === 'all') return followUps;
    if (filter === 'done') return followUps.filter((f) => signalsById.get(f.id)?.closed);
    if (filter === 'overdue') return followUps.filter((f) => signalsById.get(f.id)?.overdue);
    return followUps.filter((f) => !signalsById.get(f.id)?.closed);
  }, [followUps, filter, signalsById]);

  /**
   * Quotations the pipeline calls late, with nothing open against them. Computed
   * from the same 3-day rule the pipeline uses, so the two panels cannot disagree.
   */
  const unowned = useMemo(() => {
    const withOpen = new Set(
      followUps.filter((f) => !signalsById.get(f.id)?.closed).map((f) => f.quoteId)
    );
    return quotes.filter((q) => {
      if (withOpen.has(q.id)) return false;
      return deriveQuoteSignals(q, now).needsAction;
    });
  }, [quotes, followUps, signalsById, now]);

  async function complete(row: DeskFollowUp) {
    setBusyId(row.id);
    setMessage(null);
    const res = await completeFollowUpAction(row.id);
    setBusyId(null);

    if (res.ok) {
      setMessage({ text: `Closed the follow-up on ${row.quoteRef}.`, ok: true });
      router.refresh();
      return;
    }
    // The honest branch: RLS refuses a second closure with no error and no row.
    setMessage({
      text:
        res.error === 'already_completed'
          ? 'That follow-up was already closed — nothing was changed. Refreshing.'
          : res.error?.includes('staff')
            ? 'Only a staff session can close a follow-up.'
            : 'Could not close the follow-up.',
      ok: false,
    });
    if (res.error === 'already_completed') router.refresh();
  }

  async function submit() {
    setSaving(true);
    setMessage(null);
    const res = await logFollowUpAction({
      quoteId: formQuote,
      dueOn: formDue,
      channel: formChannel,
      note: formNote,
    });
    setSaving(false);
    if (res.ok) {
      setMessage({ text: 'Follow-up logged.', ok: true });
      setFormDue('');
      setFormNote('');
      setShowForm(false);
      router.refresh();
    } else {
      setMessage({ text: res.error ?? 'Could not log the follow-up.', ok: false });
    }
  }

  function startFor(quoteId: string) {
    setFormQuote(quoteId);
    setShowForm(true);
    setMessage(null);
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="quote-followups-body"
            className="group flex items-center gap-2 text-sm font-bold text-white"
          >
            <ClipboardList className="h-4 w-4 text-amber-300" /> Follow-ups
            {!open && (
              <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                {counts.open === 0 ? 'none open' : `${counts.open} open`}
              </span>
            )}
            <ChevronDown
              className={`h-4 w-4 text-slate-500 transition-transform group-hover:text-slate-300 ${
                open ? 'rotate-180' : ''
              }`}
            />
          </button>
          <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-slate-400">
            Who owes the next move on a quotation, and by when. A follow-up&apos;s content is written once and can only
            be <span className="text-slate-300">closed once</span> — it cannot be edited, reopened or deleted.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-700 px-3 py-2 text-[11px] font-bold text-amber-200 hover:bg-amber-950/40"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Log follow-up
        </button>
      </div>

      {open && (
        <div id="quote-followups-body">
          {/* the gap: flagged by the pipeline, owned by nobody */}
          {unowned.length > 0 && (
            <div className="mt-4 rounded-xl border border-amber-900/60 bg-amber-950/30 px-3 py-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-amber-200">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {unowned.length} quotation{unowned.length === 1 ? '' : 's'} need action with no follow-up logged
              </p>
              <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-amber-100/90">
                {unowned.map((q) => (
                  <li key={q.id} className="flex items-center gap-1.5">
                    <span className="font-mono">{q.quoteRef}</span>
                    <span className="text-amber-200/60">{q.buyerLabel}</span>
                    <button
                      type="button"
                      onClick={() => startFor(q.id)}
                      className="text-[10px] font-semibold text-amber-300 underline decoration-dotted hover:text-amber-100"
                    >
                      log one
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 inline-flex rounded-xl border border-slate-700 bg-black/40 p-1">
            {(
              [
                ['open', `Open${counts.open ? ` (${counts.open})` : ''}`],
                ['overdue', `Overdue${counts.overdue ? ` (${counts.overdue})` : ''}`],
                ['done', `Done${counts.done ? ` (${counts.done})` : ''}`],
                ['all', 'All'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-all ${
                  filter === key
                    ? key === 'overdue'
                      ? 'bg-amber-600 text-white'
                      : 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {followUps.length === 0 ? (
            <p className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-4 text-[11px] text-slate-500">
              Nothing logged yet. A quotation with nobody chasing it is the one that goes quiet.
            </p>
          ) : visible.length === 0 ? (
            <p className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-4 text-[11px] text-slate-500">
              {filter === 'overdue'
                ? 'Nothing overdue.'
                : filter === 'done'
                  ? 'Nothing closed yet.'
                  : 'No open follow-ups — switch to “All” to see the closed ones.'}
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[56rem]">
                <thead>
                  <tr>
                    {['Quote', 'Buyer', 'Due', 'Channel', 'Note', 'Owner', 'Logged', ''].map((h) => (
                      <th
                        key={h}
                        className="px-2 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {visible.map((f) => {
                    const s = signalsById.get(f.id);
                    const closed = Boolean(s?.closed);
                    return (
                      <tr key={f.id} className={closed ? 'opacity-60' : undefined}>
                        <td className="px-2 py-1.5 text-[11px] font-mono text-slate-200">{f.quoteRef}</td>
                        <td className="px-2 py-1.5 text-[11px] text-slate-300">{f.buyerLabel}</td>
                        <td className="px-2 py-1.5 text-[11px]">
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarClock
                              className={`h-3 w-3 ${
                                s?.overdue ? 'text-amber-400' : s?.dueSoon ? 'text-amber-300' : 'text-slate-500'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="ss-tabular text-slate-300">{f.dueOn}</span>
                            {s && s.reasons.length > 0 && (
                              <span
                                className={`text-[10px] font-semibold ${
                                  s.overdue ? 'text-amber-300' : 'text-slate-400'
                                }`}
                              >
                                {s.reasons[0]}
                              </span>
                            )}
                            {closed && <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 text-[11px] text-slate-400">{FOLLOW_UP_CHANNEL_LABEL[f.channel]}</td>
                        <td className="max-w-[18rem] px-2 py-1.5 text-[11px] text-slate-400">
                          {f.note ?? <span className="text-slate-600">—</span>}
                        </td>
                        <td className="px-2 py-1.5 text-[10px] font-mono text-slate-400">
                          {assigneeLabel(f.staffAssignee, currentUserId)}
                        </td>
                        <td className="px-2 py-1.5 text-[10px] text-slate-500">
                          {closed ? `closed ${formatDateTime(f.completedAt)}` : formatDateTime(f.createdAt)}
                        </td>
                        <td className="px-2 py-1.5">
                          {closed ? (
                            <span className="text-[10px] text-slate-600">closed</span>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === f.id}
                              onClick={() => void complete(f)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-50"
                            >
                              {busyId === f.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Check className="h-3 w-3" />
                              )}
                              Mark done
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {showForm && (
            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[11px] font-semibold text-slate-300">Log a follow-up</p>
              <div className="mt-2 flex flex-wrap items-end gap-3">
                <label className="flex min-w-0 flex-1 flex-col text-[10px] text-slate-400">
                  Quotation
                  <select
                    value={formQuote}
                    onChange={(e) => setFormQuote(e.target.value)}
                    className="mt-1 w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200"
                  >
                    {quotes.length === 0 && <option value="">No quotations in hand</option>}
                    {quotes.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.quoteRef} · {q.buyerLabel}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col text-[10px] text-slate-400">
                  Due
                  <input
                    type="date"
                    value={formDue}
                    onChange={(e) => setFormDue(e.target.value)}
                    className="mt-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200"
                  />
                </label>
                <label className="flex flex-col text-[10px] text-slate-400">
                  Channel
                  <select
                    value={formChannel}
                    onChange={(e) => setFormChannel(e.target.value as FollowUpChannel)}
                    className="mt-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200"
                  >
                    {FOLLOW_UP_CHANNELS.map((c) => (
                      <option key={c} value={c}>
                        {FOLLOW_UP_CHANNEL_LABEL[c]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="mt-2 block text-[10px] text-slate-400">
                Note (optional)
                <textarea
                  rows={2}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="e.g. buyer asked us to hold the rate until Friday"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200"
                />
              </label>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving || !formQuote || !formDue}
                  onClick={() => void submit()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-700 bg-amber-950/40 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:border-amber-500 disabled:opacity-40"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Log it
                </button>
                <span className="text-[10px] text-slate-500">
                  Owned by you unless assigned otherwise. DUE_SOON = {DUE_SOON_DAYS} days, the same threshold the
                  pipeline uses ({NEEDS_ACTION_DAYS} days untouched).
                </span>
              </div>
            </div>
          )}

          {message && (
            <p
              className={`mt-3 rounded-xl border px-3 py-2 text-[11px] ${
                message.ok
                  ? 'border-emerald-800/60 bg-emerald-950/30 text-emerald-200'
                  : 'border-amber-800/60 bg-amber-950/30 text-amber-200'
              }`}
            >
              {message.text}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
