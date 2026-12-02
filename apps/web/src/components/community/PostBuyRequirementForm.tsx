'use client';

import { useEffect, useState } from 'react';
import { Zap, Loader2, AlertTriangle, CheckCircle2, Send, X } from 'lucide-react';
import { createBuyRequirementAction } from '@/app/actions/communityActions';
import { useCommunityIdentity, CommunitySignInPrompt } from './useCommunityIdentity';

/**
 * Post a buy requirement — writes to `community_buy_requirements`.
 *
 * The buyer name / company default from the signed-in profile but stay
 * editable, because a buyer legitimately posts for their firm. The row is
 * still owned by the session (`user_id = auth.uid()`), and it starts with no
 * engagement counters, so the feed never shows invented numbers.
 */
export default function PostBuyRequirementForm({ onPosted }: { onPosted: () => void }) {
  const { loading, identity } = useCommunityIdentity();

  const [open, setOpen] = useState(false);
  const [buyerName, setBuyerName] = useState('');
  const [company, setCompany] = useState('');
  const [requirement, setRequirement] = useState('');
  const [location, setLocation] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [quantityTons, setQuantityTons] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // Prefill buyer / company from the verified profile once it resolves.
  useEffect(() => {
    if (!identity.signedIn) return;
    setBuyerName((v) => v || identity.authorName || '');
    setCompany((v) => v || identity.company || '');
  }, [identity]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setDone(false);

    const result = await createBuyRequirementAction({
      groupId: 'cg_buyers',
      buyerName,
      company,
      requirement,
      location,
      targetPrice,
      quantityTons,
    });

    if (result.ok) {
      setRequirement('');
      setLocation('');
      setTargetPrice('');
      setQuantityTons('');
      setDone(true);
      setOpen(false);
      onPosted();
    } else {
      setError(result.error ?? 'Could not post the requirement.');
    }
    setBusy(false);
  }

  if (loading) return null;
  if (!identity.signedIn) return <CommunitySignInPrompt action="post a buy requirement" />;

  return (
    <div className="ss-glass rounded-2xl border border-white/10 p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Zap size={16} className="text-ss-blue" />
          Post your buy requirement
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500 transition-colors"
        >
          {open ? <X size={14} /> : <Send size={14} />}
          {open ? 'Cancel' : 'Post Requirement'}
        </button>
      </div>

      {done && !open && (
        <p className="mt-3 flex items-center gap-2 text-xs text-emerald-300">
          <CheckCircle2 size={14} /> Requirement posted to the exchange feed.
        </p>
      )}

      {open && (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Buyer / firm name *</label>
              <input
                type="text"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                maxLength={120}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-600 focus:border-ss-blue focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Company *</label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                maxLength={120}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-600 focus:border-ss-blue focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Requirement *</label>
            <textarea
              rows={3}
              value={requirement}
              onChange={(e) => setRequirement(e.target.value)}
              maxLength={4000}
              placeholder="e.g. 25 MT GI Sheets 80 GSM 0.60mm (IS 277) for godown roofing, MTC required."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-white placeholder-slate-600 focus:border-ss-blue focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Location</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                maxLength={120}
                placeholder="Howrah, WB"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-600 focus:border-ss-blue focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Target price</label>
              <input
                type="text"
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                maxLength={60}
                placeholder="₹68,500/MT"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-600 focus:border-ss-blue focus:outline-none font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Quantity (MT)</label>
              <input
                type="number"
                min="0"
                step="any"
                value={quantityTons}
                onChange={(e) => setQuantityTons(e.target.value)}
                placeholder="25"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-600 focus:border-ss-blue focus:outline-none font-mono"
              />
            </div>
          </div>

          {error && (
            <p className="flex items-start gap-2 rounded-xl border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-[11px] text-rose-300">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-3">
            <p className="text-[10px] text-slate-500">
              Posted as <span className="text-slate-300">{identity.authorName}</span>. Moderated.
            </p>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {busy ? 'Posting…' : 'Publish Requirement'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
