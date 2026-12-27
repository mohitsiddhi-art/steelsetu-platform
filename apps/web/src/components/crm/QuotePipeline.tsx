'use client';

import { Fragment, useMemo, useState } from 'react';
import {
  AlertTriangle,
  History,
  ArrowRight,
  ChevronDown,
  Clock,
  Copy,
  Check,
  Loader2,
  MessageCircle,
  TrendingUp,
} from 'lucide-react';
import { advanceQuoteStageAction } from '@/app/actions/quoteActions';
import type { StaffQuote } from '@/services/quoteService';
import {
  QUOTE_STAGE_LABEL,
  canStaffMove,
  isPlaceableByBuyer,
  staffMovesFrom,
  stageChip,
  stageTone,
} from '@/lib/quoteStage';
import type { QuoteStatus } from '@/services/quoteService';
import type { QuoteTimelineEvent } from '@/services/deskFollowUpService';
import QuoteTimeline from '@/components/crm/QuoteTimeline';
import { NEEDS_ACTION_DAYS, deriveQuoteSignals } from '@/lib/quoteSignals';
import { buildWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';

/**
 * Phase B — the desk's quotation pipeline.
 *
 * Lists every quote the staff session may see and lets the desk walk it through
 * `rate_locked → issued → negotiation → accepted → won`. It is a *stage* control:
 * it never edits a rate, a line or a total, and it cannot set `won` — that is
 * stamped by `place_order_from_quote()` when an order actually exists, so the
 * "Won" column can never disagree with the order book.
 *
 * Batch 3b adds the part a stage name cannot say: how long a quotation has been
 * sitting and whether it is about to lapse. Those are **derived** from the row's
 * own timestamps (`lib/quoteSignals`) — nothing was stored, so there is no new
 * column and no migration. `nowIso` is passed down from the server rather than
 * read here, which keeps the render deterministic and the rules testable with
 * synthetic dates.
 */
export default function QuotePipeline({
  quotes,
  nowIso,
  timelines,
}: {
  quotes: StaffQuote[];
  /** The server's instant, so age/expiry are computed once and agree on both sides. */
  nowIso: string;
  /**
   * Each quotation's round trip, keyed by id. Appended by the trigger on `quotes`
   * (migration 043), never by this component — so a missing entry means "no
   * transitions recorded", not "not fetched".
   */
  timelines?: Record<string, QuoteTimelineEvent[]>;
}) {
  const [rows, setRows] = useState<StaffQuote[]>(quotes);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'open' | 'needs'>('open');
  // SSR-safe: an empty pipeline starts collapsed so a phone is not handed a
  // full screen of "no quotations yet" before any real row exists.
  const [open, setOpen] = useState(rows.length > 0);

  // Derived, never stored: age, staleness and expiry for every row in hand.
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const signalsById = useMemo(
    () => new Map(rows.map((r) => [r.id, deriveQuoteSignals(r, now)])),
    [rows, now]
  );

  const visible = useMemo(() => {
    if (filter === 'all') return rows;
    if (filter === 'needs') return rows.filter((r) => signalsById.get(r.id)?.needsAction);
    return rows.filter((r) => !['won', 'withdrawn', 'expired'].includes(r.status));
  }, [rows, filter, signalsById]);

  const needsAttention = useMemo(
    () => rows.filter((r) => signalsById.get(r.id)?.needsAction).length,
    [rows, signalsById]
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);

  async function move(quote: StaffQuote, to: QuoteStatus) {
    setBusyId(quote.id);
    setMessage(null);
    const res = await advanceQuoteStageAction({ quoteId: quote.id, to, note: noteFor === quote.id ? note : null });
    setBusyId(null);
    if (res.ok && res.status) {
      setRows((prev) => prev.map((r) => (r.id === quote.id ? { ...r, status: res.status as QuoteStatus } : r)));
      setMessage({ id: quote.id, text: `Moved to “${QUOTE_STAGE_LABEL[res.status]}”.`, ok: true });
      setNoteFor(null);
      setNote('');
    } else {
      const reason =
        res.error === 'won_is_earned'
          ? '“Won” is set when an order is placed, not by hand.'
          : res.error === 'illegal_transition'
            ? 'That move is not allowed from this stage.'
            : res.error === 'forbidden' || res.error === 'not_staff'
              ? 'Only a staff session can move a quotation.'
              : 'Could not move the quotation.';
      setMessage({ id: quote.id, text: reason, ok: false });
    }
  }

  async function copyLink(quote: StaffQuote) {
    const url = `${window.location.origin}/quotes/${quote.token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(quote.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setMessage({ id: quote.id, text: url, ok: true });
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="quote-pipeline-body"
            className="group flex items-center gap-2 text-sm font-bold text-white"
          >
            <TrendingUp className="h-4 w-4 text-blue-300" /> Quotation pipeline
            {!open && (
              <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                {rows.length === 0 ? 'empty' : `${rows.length} quote${rows.length === 1 ? '' : 's'}`}
              </span>
            )}
            <ChevronDown
              className={`h-4 w-4 text-slate-500 transition-transform group-hover:text-slate-300 ${
                open ? 'rotate-180' : ''
              }`}
            />
          </button>
          <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-slate-400">
            Walk a quote through the desk&apos;s stages. Rates stay exactly as issued — this control only moves the
            stage. <span className="text-slate-300">Won</span> is stamped by the order itself, so it can never
            disagree with the order book.
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-slate-700 bg-black/40 p-1">
          {(
            [
              ['open', 'Open'],
              ['needs', `Needs action${needsAttention > 0 ? ` (${needsAttention})` : ''}`],
              ['all', 'All'],
            ] as const
          ).map(([f, label]) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-all ${
                filter === f
                  ? f === 'needs'
                    ? 'bg-amber-600 text-white'
                    : 'bg-blue-600 text-white'
                  : f === 'needs' && needsAttention > 0
                    ? 'text-amber-300 hover:text-amber-200'
                    : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {open && (
        <div id="quote-pipeline-body">
      {/* stage census — counted from the rows in hand, not asserted */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {(['rate_locked', 'issued', 'negotiation', 'accepted', 'won'] as const).map((s) => (
          <span
            key={s}
            className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${stageTone(s)}`}
          >
            {stageChip(s)} {counts[s] ?? 0}
          </span>
        ))}
        {needsAttention > 0 && (
          <button
            type="button"
            onClick={() => setFilter('needs')}
            title={`Open quotations untouched for ${NEEDS_ACTION_DAYS} days, or within ${NEEDS_ACTION_DAYS} days of their validity date.`}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-700 bg-amber-950/40 px-2.5 py-1 text-[10px] font-bold text-amber-200 hover:border-amber-500"
          >
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            {needsAttention} need attention
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="mt-5 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-4 text-[11px] text-slate-500">
          No quotations yet. Build one above and it will appear here.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[62rem]">
            <thead>
              <tr>
                {['Quote', 'Party', 'Stage', 'Age', 'Attention', 'Total', 'Orderable by buyer', 'Move to', 'History'].map((h) => (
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
              {visible.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-2 py-4 text-[11px] text-slate-500">
                    {filter === 'needs'
                      ? `Nothing needs attention — no open quotation has been untouched for ${NEEDS_ACTION_DAYS} days or is about to lapse.`
                      : 'No open quotations — switch to “All” to see the closed ones.'}
                  </td>
                </tr>
              )}
              {visible.map((q) => {
                const moves = staffMovesFrom(q.status).filter((m) => canStaffMove(q.status, m));
                const busy = busyId === q.id;
                const signals = signalsById.get(q.id);
                return (
                  <Fragment key={q.id}>
                  <tr>
                    <td className="px-2 py-1.5 text-[11px]">
                      <span className="font-mono text-slate-200">{q.quoteRef}</span>
                      <button
                        type="button"
                        onClick={() => void copyLink(q)}
                        className="ml-2 inline-flex items-center gap-1 text-[10px] text-blue-300 hover:text-blue-200"
                        title="Copy the private buyer link"
                      >
                        {copiedId === q.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copiedId === q.id ? 'copied' : 'link'}
                      </button>
                    </td>
                    <td className="px-2 py-1.5 text-[11px] text-slate-300">
                      {q.buyerCompany || q.buyerName || '—'}
                      {q.supplierName && <span className="ml-1 text-[10px] text-slate-500">· {q.supplierName}</span>}
                    </td>
                    <td className="px-2 py-1.5">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${stageTone(q.status)}`}>
                        {stageChip(q.status)}
                      </span>
                    </td>

                    {/* age — derived from issued_at, never stored */}
                    <td className="ss-tabular px-2 py-1.5 text-[10px] text-slate-400">
                      {signals?.ageDays === null || signals?.ageDays === undefined ? (
                        '—'
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-slate-500" aria-hidden="true" />
                          {signals.ageDays}d
                        </span>
                      )}
                    </td>

                    {/* attention — the reasons a quotation needs picking up, or a dash */}
                    <td className="px-2 py-1.5 text-[10px]">
                      {signals?.needsAction ? (
                        <span className="flex flex-col gap-0.5">
                          {signals.reasons.map((reason) => (
                            <span
                              key={reason}
                              className={`inline-flex items-center gap-1 font-semibold ${
                                signals.lapsed || signals.expiringSoon
                                  ? 'text-amber-300'
                                  : 'text-slate-300'
                              }`}
                            >
                              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                              {reason}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>

                    <td className="px-2 py-1.5 text-right font-mono text-[11px] text-slate-300">
                      {q.totalInr === null ? '—' : `₹${q.totalInr.toLocaleString('en-IN')}`}
                    </td>
                    <td className="px-2 py-1.5 text-[10px]">
                      {isPlaceableByBuyer(q.status) ? (
                        <span className="text-emerald-300">yes</span>
                      ) : (
                        <span className="text-slate-500">no</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      {moves.length === 0 ? (
                        <span className="text-[10px] text-slate-600">terminal</span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {moves.map((m) => (
                            <button
                              key={m}
                              type="button"
                              disabled={busy}
                              onClick={() => void move(q, m)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-50"
                            >
                              {stageChip(m)} <ArrowRight className="h-3 w-3" />
                            </button>
                          ))}
                          {moves.includes('negotiation') && (
                            <button
                              type="button"
                              onClick={() => setNoteFor(noteFor === q.id ? null : q.id)}
                              className="rounded-lg border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:border-slate-500"
                            >
                              + note
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
                        <button
                          type="button"
                          onClick={() => setHistoryFor(historyFor === q.id ? null : q.id)}
                          aria-expanded={historyFor === q.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:border-slate-500"
                          title="Every stage change the database recorded for this quotation"
                        >
                          <History className="h-3 w-3" aria-hidden="true" />
                          {(() => {
                            const n = timelines?.[q.id]?.length ?? 0;
                            return n === 0 ? 'none' : `${n}`;
                          })()}
                        </button>
                      </div>
                    </td>
                  </tr>
                  {historyFor === q.id && (
                    <tr className="bg-black/30">
                      <td colSpan={9} className="px-3 py-3">
                        <QuoteTimeline events={timelines?.[q.id] ?? []} />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
        </div>
      )}

      {noteFor && (
        <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <label className="block text-[10px] text-slate-400">
            Desk note (prepended to the quote&apos;s own notes — never to a rate)
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. supplier re-quoted at ₹2,000 lower on 120 MT"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200"
            />
          </label>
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

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <a
          href={buildWhatsAppUrl(
            getWhatsAppNumber(),
            'Hi Singhi Trade Desk, I need to discuss a quotation stage.'
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-700 px-3 py-2 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-950/50"
        >
          <MessageCircle className="h-3.5 w-3.5" /> Discuss on WhatsApp (+91 98830 51500)
        </a>
        <p className="text-[10px] leading-relaxed text-slate-500">
          Source: <span className="font-mono">quotes</span> (staff RLS) — only a staff session can read these rows or
          move a stage; a buyer sees their own quote through the token RPC. Stage changes are the only writes this
          panel makes.
        </p>
      </div>
    </section>
  );
}
