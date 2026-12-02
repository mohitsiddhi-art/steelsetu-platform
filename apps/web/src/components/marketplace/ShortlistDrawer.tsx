'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ClipboardList,
  Loader2,
  MessageCircle,
  Send,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  SHORTLIST_EVENT,
  SHORTLIST_MAX,
  ShortlistItem,
  clearShortlist,
  getShortlist,
  removeFromShortlist,
  updateShortlistTons,
} from './shortlistStore';
import { submitShortlistRfqAction } from '@/app/actions/shortlistActions';
import { buildWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';

/**
 * Guest shortlist drawer — the no-login "source list" that turns into a
 * structured RFQ in one click, with a prefilled WhatsApp share next to it.
 */
export default function ShortlistDrawer() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ShortlistItem[]>([]);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [gst, setGst] = useState('');
  const [pincode, setPincode] = useState('');
  const [hub, setHub] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);

  const reload = useCallback(() => setItems(getShortlist()), []);

  useEffect(() => {
    reload();
    const sync = () => reload();
    window.addEventListener(SHORTLIST_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(SHORTLIST_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [reload]);

  const totalTons = items.reduce((sum, i) => sum + (i.tons ?? 0), 0);

  async function handleSubmit() {
    setBusy(true);
    setError(null);
    const res = await submitShortlistRfqAction({
      buyerName: name,
      companyName: company,
      gstNumber: gst,
      pincode,
      hub,
      items: items.map((i) => ({ name: i.name, sku: i.meta, tons: i.tons })),
      totalTons,
    });
    setBusy(false);
    if (res.ok && res.referenceId) {
      setReference(res.referenceId);
    } else {
      setError(res.error ?? 'Could not submit the RFQ.');
    }
  }

  function whatsappMessage(ref?: string | null) {
    const lines = items
      .map((i, idx) => `${idx + 1}. ${i.name}${i.meta ? ` (${i.meta})` : ''}${i.tons ? ` — ${i.tons} MT` : ''}`)
      .join('\n');
    return [
      `Hi Singhi Trade Desk, shortlist RFQ${ref ? ` ${ref}` : ''}:`,
      lines,
      `Total: ${totalTons || '—'} MT${hub ? ` | Delivery hub: ${hub}` : ''}`,
      company ? `Company: ${company}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  const waHref = buildWhatsAppUrl(getWhatsAppNumber(), whatsappMessage(reference));

  return (
    <>
      {/* Floating trigger */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-bold text-slate-100 shadow-2xl shadow-black/40 hover:border-blue-500 transition-colors"
      >
        <ClipboardList size={16} className="text-blue-400" />
        Shortlist
        <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5 font-mono text-[10px] text-white">
          {items.length}
        </span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
          <button type="button" aria-label="Close" className="flex-1 cursor-default" onClick={() => setOpen(false)} />
          <aside className="flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-slate-800 bg-slate-950 p-6 text-slate-100">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-white">Your Shortlist RFQ</h2>
                <p className="mt-1 text-xs text-slate-400">
                  No login needed · {items.length}/{SHORTLIST_MAX} items · saved in this browser
                </p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="text-slate-400 hover:text-white">
                <X size={20} />
              </button>
            </div>

            {reference ? (
              <div className="mt-8 space-y-4 text-center">
                <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
                <h3 className="text-base font-bold text-white">RFQ logged with the trade desk</h3>
                <p className="inline-block rounded-full border border-emerald-800 bg-emerald-950/60 px-3 py-1 font-mono text-xs uppercase tracking-widest text-emerald-400">
                  {reference}
                </p>
                <p className="text-xs text-slate-400">
                  The desk will confirm availability, indicative rate and dispatch. Share it on WhatsApp to
                  speed it up.
                </p>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-500"
                >
                  <MessageCircle size={16} /> Share on WhatsApp (+91 98830 51500)
                </a>
                <button
                  type="button"
                  onClick={() => {
                    clearShortlist();
                    setReference(null);
                    setName('');
                    setCompany('');
                    setGst('');
                    setPincode('');
                    setHub('');
                    setOpen(false);
                  }}
                  className="w-full rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:border-slate-500"
                >
                  Start a new shortlist
                </button>
              </div>
            ) : (
              <>
                <div className="mt-6 space-y-2">
                  {items.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-800 px-4 py-10 text-center text-xs text-slate-500">
                      Add 3–5 products or suppliers from the catalogue to build your RFQ.
                    </div>
                  ) : (
                    items.map((item) => (
                      <div key={item.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-white">{item.name}</p>
                            {item.meta && <p className="mt-0.5 truncate font-mono text-[10px] text-slate-500">{item.meta}</p>}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeFromShortlist(item.id)}
                            aria-label="Remove"
                            className="text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <label className="text-[10px] uppercase tracking-wide text-slate-500">Qty (MT)</label>
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={item.tons ?? ''}
                            onChange={(e) => updateShortlistTons(item.id, Number(e.target.value) || 0)}
                            className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
                          />
                          {item.href && (
                            <Link href={item.href} className="ml-auto text-[10px] font-semibold text-blue-400 hover:underline">
                              Open
                            </Link>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {items.length > 0 && (
                  <div className="mt-6 space-y-3 text-xs">
                    <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2">
                      <span className="text-slate-400">Total quantity</span>
                      <span className="font-mono font-bold text-white">{totalTons || 0} MT</span>
                    </div>

                    <Field label="Your name *" value={name} onChange={setName} placeholder="e.g. Rajesh Sharma" />
                    <Field label="Company / firm *" value={company} onChange={setCompany} placeholder="e.g. Apex Infra Pvt Ltd" />
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="GSTIN (optional)" value={gst} onChange={(v) => setGst(v.toUpperCase())} placeholder="15-char" />
                      <Field label="Pincode *" value={pincode} onChange={setPincode} placeholder="700001" />
                    </div>
                    <Field label="Delivery hub (optional)" value={hub} onChange={setHub} placeholder="Kolkata / Durgapur" />

                    {error && (
                      <div className="flex items-center gap-2 rounded-xl border border-red-800 bg-red-950/60 px-3 py-2 text-red-300">
                        <AlertCircle size={14} /> <span>{error}</span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleSubmit}
                      disabled={busy}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-500 disabled:opacity-60"
                    >
                      {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                      {busy ? 'Submitting…' : 'Submit 1-Click RFQ'}
                    </button>

                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 px-4 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/50"
                    >
                      <MessageCircle size={15} /> Or send on WhatsApp instead
                    </a>

                    <p className="text-[10px] leading-relaxed text-slate-500">
                      Rates are indicative (ex-GST, ex-freight) — the desk confirms before order. Your contact
                      details go only to the trade desk.
                    </p>
                  </div>
                )}
              </>
            )}
          </aside>
        </div>
      )}
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] uppercase tracking-wide text-slate-500">{label}</span>
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
      />
    </label>
  );
}
