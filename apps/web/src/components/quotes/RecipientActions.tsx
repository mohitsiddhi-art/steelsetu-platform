'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  PencilLine,
  ShieldAlert,
} from 'lucide-react';
import { acceptQuoteAction, requestQuoteRevisionAction } from '@/app/actions/quoteActions';
import { buildWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';

export type RecipientState = 'idle' | 'accepted' | 'revision_requested';

/**
 * Accept / request-a-revision controls for a private quote link.
 *
 * The recipient may be signed out entirely — the token is the authorisation.
 * If the `respond_to_quote` RPC is not present yet (migration 014 pending),
 * the action reports `unavailable` and the UI falls back to the WhatsApp
 * handoff rather than pretending the response was recorded.
 */
export default function RecipientActions({
  token,
  quoteRef,
  status,
  alreadyDecided,
}: {
  token: string;
  quoteRef: string;
  status: string;
  alreadyDecided: boolean;
}) {
  const [busy, setBusy] = useState<null | 'accept' | 'revision'>(null);
  const [state, setState] = useState<RecipientState>('idle');
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [fallback, setFallback] = useState(false);

  const waHref = buildWhatsAppUrl(
    getWhatsAppNumber(),
    `Hi Singhi Trade Desk, regarding quote ${quoteRef}: ${
      state === 'accepted' ? 'we accept these terms.' : 'we would like a revision.'
    }${note ? ` Note: ${note}` : ''}`
  );

  async function accept() {
    setBusy('accept');
    setMessage(null);
    const res = await acceptQuoteAction(token);
    setBusy(null);
    if (res.ok) {
      setState('accepted');
      setMessage('Accepted. The desk has been notified.');
    } else if (res.error === 'unavailable') {
      setFallback(true);
    } else if (res.error === 'not_actionable') {
      setMessage(`This quotation is already ${res.status ?? 'decided'}.`);
    } else {
      setMessage('Could not record the acceptance. Please confirm on WhatsApp.');
    }
  }

  async function requestRevision() {
    setBusy('revision');
    setMessage(null);
    const res = await requestQuoteRevisionAction(token, note);
    setBusy(null);
    if (res.ok) {
      setState('revision_requested');
      setMessage('Revision requested. The desk will re-issue the quote.');
    } else if (res.error === 'unavailable') {
      setFallback(true);
    } else if (res.error === 'not_actionable') {
      setMessage(`This quotation is already ${res.status ?? 'decided'}.`);
    } else {
      setMessage('Could not record the request. Please confirm on WhatsApp.');
    }
  }

  if (alreadyDecided || state !== 'idle') {
    // Honest about *why* it is closed — a won quote is closed because an order
    // exists, not because the recipient asked for a revision.
    const label =
      state === 'accepted'
        ? 'You accepted this quotation'
        : state === 'revision_requested'
          ? 'You requested a revision'
          : status === 'won'
            ? 'An order is placed against this quotation'
            : status === 'accepted'
              ? 'You accepted this quotation'
              : status === 'expired'
                ? 'This quotation has expired'
                : status === 'rejected'
                  ? 'A revision was requested on this quotation'
                  : 'This quotation is closed — ask the desk to re-issue it';
    return (
      <div className="rounded-2xl border border-emerald-800/60 bg-emerald-950/20 p-5">
        <div className="flex items-center gap-2 text-emerald-300">
          <CheckCircle2 size={16} />
          <span className="text-sm font-bold">{label}</span>
        </div>
        {message && <p className="mt-2 text-xs text-slate-400">{message}</p>}
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500"
        >
          <MessageCircle size={14} /> Confirm on WhatsApp
        </a>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
      <h3 className="text-sm font-bold text-white">Your decision</h3>
      <p className="mt-1 text-xs text-slate-400">
        Accept the locked terms, or ask the desk to revise. Line rates stay exactly as issued.
      </p>

      {showNote && (
        <textarea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What should change? (quantity, gauge, delivery date…)"
          className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
        />
      )}

      {message && <p className="mt-3 text-xs text-amber-300">{message}</p>}

      {fallback && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-800/60 bg-amber-950/30 p-3 text-xs text-amber-200">
          <ShieldAlert size={14} className="mt-0.5 shrink-0" />
          <span>
            In-app recording is not enabled yet — use the WhatsApp button below and the desk will action it.
          </span>
        </div>
      )}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={accept}
          disabled={busy !== null}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-60"
        >
          {busy === 'accept' ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
          Accept quotation
        </button>
        <button
          type="button"
          onClick={() => (showNote ? requestRevision() : setShowNote(true))}
          disabled={busy !== null}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-60"
        >
          {busy === 'revision' ? <Loader2 size={14} className="animate-spin" /> : <PencilLine size={14} />}
          {showNote ? 'Send revision request' : 'Request a revision'}
        </button>
      </div>

      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 px-4 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/50"
      >
        <MessageCircle size={14} /> Discuss on WhatsApp (+91 98830 51500)
      </a>
    </div>
  );
}
