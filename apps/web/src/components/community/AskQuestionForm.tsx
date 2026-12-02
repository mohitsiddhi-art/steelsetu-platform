'use client';

import { useState } from 'react';
import { HelpCircle, Loader2, AlertTriangle, CheckCircle2, Send, X } from 'lucide-react';
import { createQuestionAction } from '@/app/actions/communityActions';
import { useCommunityIdentity, CommunitySignInPrompt } from './useCommunityIdentity';

/**
 * Ask a technical question — writes to `community_questions`.
 *
 * Signed-in only: the server action derives `user_id`, `author_name` and
 * `company` from the verified session, so the byline is real and the counts
 * start honest (upvotes 0, replies 0 — the DB trigger owns reply counts).
 */
export default function AskQuestionForm({ onPosted }: { onPosted: () => void }) {
  const { loading, identity } = useCommunityIdentity();

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [standardRef, setStandardRef] = useState('');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setDone(false);

    const result = await createQuestionAction({
      groupId: 'cg_qa',
      title,
      content,
      standardRef,
    });

    if (result.ok) {
      setTitle('');
      setStandardRef('');
      setContent('');
      setDone(true);
      setOpen(false);
      onPosted();
    } else {
      setError(result.error ?? 'Could not post the question.');
    }
    setBusy(false);
  }

  if (loading) return null;
  if (!identity.signedIn) return <CommunitySignInPrompt action="post a question" />;

  return (
    <div className="ss-glass rounded-2xl border border-white/10 p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <HelpCircle size={16} className="text-emerald-400" />
          Ask the standards community
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 transition-colors"
        >
          {open ? <X size={14} /> : <Send size={14} />}
          {open ? 'Cancel' : 'Ask a Question'}
        </button>
      </div>

      {done && !open && (
        <p className="mt-3 flex items-center gap-2 text-xs text-emerald-300">
          <CheckCircle2 size={14} /> Question posted. It is now live in the feed below.
        </p>
      )}

      {open && (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Question title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={160}
              placeholder="e.g. Allowable tolerance on 0.50mm PPGL sheet under IS 277?"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-600 focus:border-ss-blue focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Standard / clause reference (optional)</label>
            <input
              type="text"
              value={standardRef}
              onChange={(e) => setStandardRef(e.target.value)}
              maxLength={80}
              placeholder="e.g. IS 277 Clause 7.2"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-600 focus:border-ss-blue focus:outline-none font-mono"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Details *</label>
            <textarea
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={4000}
              placeholder="Give the site/grade context and what you have observed..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-white placeholder-slate-600 focus:border-ss-blue focus:outline-none"
            />
          </div>

          {error && (
            <p className="flex items-start gap-2 rounded-xl border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-[11px] text-rose-300">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-3">
            <p className="text-[10px] leading-relaxed text-slate-500">
              Posted as <span className="text-slate-300">{identity.authorName}</span>
              {identity.company ? <> · <span className="text-slate-300">{identity.company}</span></> : null}
              . Content is moderated — abusive posts are hidden.
            </p>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {busy ? 'Posting…' : 'Post Question'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
