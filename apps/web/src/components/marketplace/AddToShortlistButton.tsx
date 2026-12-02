'use client';

import { useEffect, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import {
  SHORTLIST_EVENT,
  ShortlistItem,
  addToShortlist,
  isShortlisted,
} from './shortlistStore';

/**
 * Adds a product/supplier to the guest shortlist. State stays in sync with the
 * drawer through the shared `ss-shortlist-changed` event.
 */
export default function AddToShortlistButton({
  item,
  className = '',
  label = 'Shortlist',
}: {
  item: ShortlistItem;
  className?: string;
  label?: string;
}) {
  const [added, setAdded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setAdded(isShortlisted(item.id));
    sync();
    window.addEventListener(SHORTLIST_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(SHORTLIST_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [item.id]);

  function handleClick() {
    if (added) return;
    const res = addToShortlist(item);
    if (res.ok) {
      setAdded(true);
    } else if (res.reason) {
      setNotice(res.reason);
      window.setTimeout(() => setNotice(null), 2600);
    }
  }

  return (
    <div className={`relative ${className}`}>
      <button
        type="button"
        onClick={handleClick}
        disabled={added}
        aria-pressed={added}
        className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
          added
            ? 'border-emerald-600/60 bg-emerald-950/60 text-emerald-300'
            : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'
        }`}
      >
        {added ? <Check size={14} /> : <Plus size={14} />}
        {added ? 'Shortlisted' : label}
      </button>
      {notice && (
        <span className="pointer-events-none absolute -top-8 left-0 z-10 whitespace-nowrap rounded-lg border border-amber-700 bg-amber-950 px-2 py-1 text-[10px] font-medium text-amber-300">
          {notice}
        </span>
      )}
    </div>
  );
}
