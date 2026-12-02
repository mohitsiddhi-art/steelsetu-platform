'use client';

import { BuyRequirementItem, convertBuyToRfq } from '@/services/communityService';
import { buildWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';
import {
  X,
  Send,
  ShieldCheck,
  PhoneCall,
  CheckCircle2,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { useState } from 'react';

interface ConvertToRfqModalProps {
  item: BuyRequirementItem | null;
  onClose: () => void;
}

export default function ConvertToRfqModal({ item, onClose }: ConvertToRfqModalProps) {
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [referenceId, setReferenceId] = useState<string | null>(null);

  if (!item) return null;
  const buyItem = item;

  const whatsappMessage =
    `Hello Singhi Trade Desk,\n\n` +
    `Community buy requirement:\n\n` +
    `• Buyer: ${buyItem.buyerName} (${buyItem.company})\n` +
    `• Requirement: ${buyItem.requirement}\n` +
    `• Location: ${buyItem.location}\n` +
    `• Quantity: ${buyItem.quantityTons} MT\n` +
    `• Target Price: ${buyItem.targetPrice}\n\n` +
    `Please confirm availability and dispatch terms.`;
  const whatsappUrl = buildWhatsAppUrl(getWhatsAppNumber(), whatsappMessage);

  async function handleLogToDesk() {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const result = await convertBuyToRfq(buyItem);
      if (result) {
        setReferenceId(result.referenceId);
        setSuccess(true);
      } else {
        setError('Could not log the RFQ right now. Please retry or share it on WhatsApp.');
      }
    } catch {
      setError('Could not log the RFQ right now. Please retry or share it on WhatsApp.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="ss-glass rounded-3xl p-6 md:p-8 max-w-lg w-full border border-blue-500/30 shadow-2xl relative">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-full bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
        >
          <X size={18} />
        </button>

        <div className="flex items-center gap-2 text-xs font-bold text-ss-blue mb-2 uppercase tracking-wider font-mono">
          <ShieldCheck size={16} /> Singhi Trade Desk • RFQ Bridge
        </div>

        <h3 className="text-xl font-extrabold text-white mb-2">Convert Buy Requirement to RFQ</h3>
        <p className="text-xs text-slate-400 mb-6">
          Instantly route this verified commercial lead to the Singhi Enterprises desk at Burrabazar, Kolkata.
        </p>

        {success ? (
          <div className="p-6 bg-emerald-950/40 border border-emerald-500/30 rounded-2xl text-center space-y-3">
            <CheckCircle2 size={36} className="text-emerald-400 mx-auto" />
            <h4 className="text-sm font-bold text-white">RFQ Logged to the Trade Desk</h4>
            {referenceId && (
              <p className="text-xs text-slate-300 font-mono">
                Reference: <span className="text-emerald-300 font-bold">{referenceId}</span>
              </p>
            )}
            <p className="text-xs text-slate-300">
              The requirement is now on the Burrabazar desk. You can also share the same details on
              WhatsApp (+91 98830 51500) for an instant response.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-2"
              >
                <PhoneCall size={14} /> Share on WhatsApp
              </a>
              <button
                onClick={onClose}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl"
              >
                Close Window
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-4 bg-white/5 rounded-2xl border border-white/5 space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500 font-mono">Buyer:</span>
                <span className="text-white font-bold">{buyItem.buyerName} ({buyItem.company})</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500 font-mono">Location:</span>
                <span className="text-slate-200 font-mono">{buyItem.location}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500 font-mono">Quantity:</span>
                <span className="text-emerald-400 font-mono font-bold">{buyItem.quantityTons} MT</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500 font-mono">Target Rate:</span>
                <span className="text-amber-400 font-mono font-bold">{buyItem.targetPrice}</span>
              </div>
              <div className="pt-2 border-t border-white/5">
                <p className="text-xs text-slate-300 leading-relaxed italic">&quot;{buyItem.requirement}&quot;</p>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-[11px] text-rose-300 flex items-start gap-2">
                <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                onClick={handleLogToDesk}
                disabled={loading}
                className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 transition-all"
              >
                {loading ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                {loading ? 'Logging RFQ…' : 'Log RFQ to Trade Desk'}
              </button>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all"
              >
                <PhoneCall size={15} /> WhatsApp
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
