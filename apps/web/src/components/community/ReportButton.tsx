'use client';

import { useState } from 'react';
import { Flag, Loader2, CheckCircle2, X } from 'lucide-react';
import { createCommunityReportAction } from '@/app/actions/communityActions';

const REASONS = [
  'Spam or advertising',
  'Abusive or harassing',
  'Misleading / false info',
  'Off-topic',
  'Other',
];

/**
 * A compact abuse-report control for a piece of community content.
 *
 * Works signed-out (reports are private to staff) and never touches the
 * content's counters — reporting is separate from upvotes/replies.
 */
export default function ReportButton({
  targetType,
  targetId,
}: {
  targetType: 'question' | 'answer' | 'buy_requirement' | 'logistics_update';
  targetId: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);

    const result = await createCommunityReportAction({ targetType, targetId, reason, details });

    if (result.ok) {
      setDone(true);
      setOpen(false);
    } else {
      setError(result.error ?? 'Could not submit the report.');
    }
    setBusy(false);
  }

  if (done) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300">
        <CheckCircle2 size={12} /> Reported — thank you
      </span>
    );
  }

  return (
    <div className="inline-flex flex-col items-start">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setError(null);
        }}
        className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 hover:text-rose-300 transition-colors"
      >
        {open ? <X size={12} /> : <Flag size={12} />}
        {open ? 'Cancel' : 'Report'}
      </button>

      {open && (
        <form
          onSubmit={handleSubmit}
          className="mt-2 w-full max-w-xs space-y-2 rounded-xl border border-slate-700/60 bg-slate-950/70 p-3"
        >
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-white"
          >
            {REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <textarea
            rows={2}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={1000}
            placeholder="Optional details for the moderator…"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-white placeholder-slate-600"
          />

          {error && <p className="text-[10px] text-rose-300">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-500 disabled:opacity-60"
          >
            {busy ? <Loader2 size={12} className="animate-spin" /> : <Flag size={12} />}
            {busy ? 'Sending…' : 'Send report'}
          </button>
          <p className="text-[9px] leading-relaxed text-slate-500">
            Reports are private and reviewed by the Steelsetu moderation desk.
          </p>
        </form>
      )}
    </div>
  );
}
