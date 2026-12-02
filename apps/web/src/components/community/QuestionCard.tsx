'use client';

import { TechnicalQaItem, upvoteQuestion } from '@/services/communityService';
import { ThumbsUp, MessageSquare, CheckCircle2 } from 'lucide-react';
import { useState, useEffect } from 'react';
import AnswerForm from './AnswerForm';
import ReportButton from './ReportButton';
import { isQuestionVoted, markQuestionVoted } from './voteStore';

export default function QuestionCard({
  item,
  onAnswered,
}: {
  item: TechnicalQaItem;
  onAnswered?: () => void;
}) {
  const [upvotes, setUpvotes] = useState(item.upvotes);
  const [voted, setVoted] = useState(false);
  const [pending, setPending] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);

  // Restore this browser's vote after mount — localStorage is client-only, so
  // reading it during render would break hydration.
  useEffect(() => {
    if (isQuestionVoted(item.id)) setVoted(true);
  }, [item.id]);

  async function handleUpvote() {
    // Already voted from this browser — do nothing, so the honest server count
    // is never inflated by a repeat click.
    if (pending || voted) return;

    setVoted(true);
    setUpvotes((current) => current + 1);
    setPending(true);
    try {
      const fresh = await upvoteQuestion(item.id);
      if (fresh !== null) {
        setUpvotes(fresh);
        markQuestionVoted(item.id);
      } else {
        // The write did not land — roll the optimistic bump back so the UI
        // still matches the server.
        setVoted(false);
        setUpvotes((current) => Math.max(current - 1, 0));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="ss-glass rounded-2xl p-5 border border-white/10 hover:border-blue-500/30 transition-all">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="px-2 py-0.5 bg-blue-600/20 text-blue-400 border border-blue-500/30 rounded-md text-[10px] font-mono font-bold">
              {item.standardRef}
            </span>
            {item.isVerifiedAnswer && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-950/50 px-2 py-0.5 rounded-md border border-emerald-800/60">
                <CheckCircle2 size={12} /> Verified Standard Expert Answer
              </span>
            )}
          </div>
          <h4 className="text-sm font-bold text-white hover:text-ss-blue transition-colors">{item.title}</h4>
        </div>
      </div>

      <p className="text-xs text-slate-300 leading-relaxed mb-4">{item.content}</p>

      <div className="flex items-center justify-between pt-3 border-t border-white/5 text-[11px] text-slate-400">
        <div className="flex items-center gap-2">
          <span className="font-bold text-slate-200">{item.author}</span>
          <span className="text-slate-500">({item.company})</span>
          <span className="text-slate-600 font-mono">• {item.createdAt}</span>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleUpvote}
            disabled={voted || pending}
            title={voted ? 'You already upvoted this' : 'Upvote'}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition-colors ${
              voted
                ? 'bg-blue-600 text-white border-blue-500'
                : 'bg-white/5 text-slate-300 border-white/10 hover:border-white/20'
            } ${pending ? 'opacity-70' : ''}`}
          >
            <ThumbsUp size={13} />
            <span className="font-mono font-bold">{upvotes}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAnswer((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 border border-white/10 rounded-xl text-slate-300 hover:border-white/20 transition-colors"
          >
            <MessageSquare size={13} />
            <span className="font-mono font-bold">{item.repliesCount}</span>
            <span className="hidden sm:inline">{showAnswer ? 'Close' : 'Answer'}</span>
          </button>
        </div>
      </div>

      <div className="mt-2 flex justify-end">
        <ReportButton targetType="question" targetId={item.id} />
      </div>

      {showAnswer && (
        <div className="mt-4 border-t border-white/5 pt-4">
          <AnswerForm
            questionId={item.id}
            onPosted={() => {
              setShowAnswer(false);
              onAnswered?.();
            }}
          />
        </div>
      )}
    </div>
  );
}
