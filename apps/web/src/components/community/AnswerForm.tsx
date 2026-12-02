'use client';

import { useState } from 'react';
import { Loader2, AlertTriangle, CheckCircle2, Send } from 'lucide-react';
import { createAnswerAction } from '@/app/actions/communityActions';
import { useCommunityIdentity, CommunitySignInPrompt } from './useCommunityIdentity';

/**
 * Post an answer to a question — writes to `community_answers`.
 *
 * The database trigger bumps the parent question's `replies_count` from the
 * real inserted row, so the reply counter the feed shows can never drift from
 * the answers actually stored.
 */
export default function AnswerForm({
  questionId,
  onPosted,
}: {
  questionId: string;
  onPosted: () => void;
}) {
  const { loading, identity } = useCommunityIdentity();

  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);

    const result = await createAnswerAction({ questionId, content });

    if (result.ok) {
      setContent('');
      setDone(true);
      onPosted();
    } else {
      setError(result.error ?? 'Could not post the answer.');
    }
    setBusy(false);
  }

  if (loading) return null;
  if (!identity.signedIn) return <CommunitySignInPrompt action="answer this question" />;

  if (done) {
    return (
      <p className="flex items-center gap-2 rounded-xl border border-emerald-800/50 bg-emerald-950/30 px-3 py-2 text-[11px] text-emerald-300">
        <CheckCircle2 size={13} /> Answer posted.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <textarea
        rows={3}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        maxLength={4000}
        placeholder="Share a verified, standards-referenced answer…"
        className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-white placeholder-slate-600 focus:border-ss-blue focus:outline-none"
      />

      {error && (
        <p className="flex items-start gap-2 rounded-xl border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-[11px] text-rose-300">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] text-slate-500">
          Answering as <span className="text-slate-300">{identity.authorName}</span>. Moderated.
        </p>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors"
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          {busy ? 'Posting…' : 'Post Answer'}
        </button>
      </div>
    </form>
  );
}
