'use client';

import { useEffect, useState } from 'react';
import { ShieldAlert, X, Send, MessageCircle, CheckCircle2, Loader2, AlertTriangle, Lock } from 'lucide-react';
import { submitComplaint, getSupplierOptions, type SupplierOption } from '@/services/trustService';
import { buildWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';

interface ComplaintModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ComplaintModal({ isOpen, onClose }: ComplaintModalProps) {
  const [buyerName, setBuyerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [discrepancyType, setDiscrepancyType] = useState('Weighbridge Shortage');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ complaintRef: string } | null>(null);

  // Optional counterparty / RFQ context. These are private to the trade desk.
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [rfqRef, setRfqRef] = useState('');

  useEffect(() => {
    if (!isOpen || suppliers.length > 0) return;
    let active = true;
    getSupplierOptions()
      .then((options) => {
        if (active) setSuppliers(options);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, suppliers.length]);

  if (!isOpen) return null;

  const whatsappMessage =
    `🛡️ *OFFICIAL COMPLAINT & DISPUTE DESK* 🛡️\n\n` +
    `*Buyer Name:* ${buyerName}\n` +
    `*Mobile:* ${mobile}\n` +
    `*Invoice / Challan No:* ${invoiceNo || 'N/A'}\n` +
    `*Discrepancy:* ${discrepancyType}\n\n` +
    `*Description:* ${description}\n\n` +
    `_Escalated via Steelsetu Trade Desk Platform_`;
  const whatsappUrl = buildWhatsAppUrl(getWhatsAppNumber(), whatsappMessage);

  function resetAndClose() {
    setBuyerName('');
    setMobile('');
    setInvoiceNo('');
    setDescription('');
    setSupplierId('');
    setRfqRef('');
    setError(null);
    setReceipt(null);
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!buyerName || !mobile || !description) {
      setError('Please fill in your name, mobile, and complaint description.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const selected = suppliers.find((s) => s.id === supplierId);
      const result = await submitComplaint({
        buyerName,
        mobile,
        invoiceNo,
        discrepancyType,
        description,
        supplierId: selected?.id ?? null,
        againstEntityType: selected?.supplierType ?? null,
        againstEntityName: selected?.name ?? null,
        rfqReferenceId: rfqRef.trim() || null,
      });
      if (result) {
        setReceipt({ complaintRef: result.complaintRef });
      } else {
        setError('Could not record the complaint right now. Please retry or send it on WhatsApp.');
      }
    } catch {
      setError('Could not record the complaint right now. Please retry or send it on WhatsApp.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-lg rounded-2xl border border-rose-500/40 bg-slate-900 p-6 shadow-2xl space-y-6 text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-rose-950 border border-rose-800 text-rose-400">
              <ShieldAlert className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-white">Complaint Box &amp; Dispute Desk</h3>
              <p className="text-xs text-slate-400">Singhi Enterprises Quality Redressal &amp; Grievance Redressal</p>
            </div>
          </div>
          <button
            onClick={resetAndClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {receipt ? (
          <div className="p-6 bg-emerald-950/40 border border-emerald-500/30 rounded-2xl text-center space-y-3">
            <CheckCircle2 size={36} className="text-emerald-400 mx-auto" />
            <h4 className="text-sm font-bold text-white">Complaint Recorded</h4>
            <p className="text-xs text-slate-300 font-mono">
              Reference: <span className="text-emerald-300 font-bold">{receipt.complaintRef}</span>
            </p>
            <p className="text-xs text-slate-300">
              Our dispute desk has logged this grievance. For the fastest response you can also send the
              same details to the verified WhatsApp line (+91 98830 51500).
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" /> Send on WhatsApp
              </a>
              <button
                onClick={resetAndClose}
                className="px-6 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-slate-400 block mb-1">Buyer / Firm Name *</label>
                <input
                  type="text"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="e.g. Acme Builders"
                  required
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-500"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Contact Mobile *</label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="+91 98310 00000"
                  required
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-500 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-slate-400 block mb-1">Invoice / Challan No.</label>
                <input
                  type="text"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  placeholder="e.g. SS/26-27/894"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-500 font-mono"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Discrepancy Type</label>
                <select
                  value={discrepancyType}
                  onChange={(e) => setDiscrepancyType(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white font-medium"
                >
                  <option value="Weighbridge Shortage">Weighbridge Shortage</option>
                  <option value="Gauge Variation">Gauge / Thickness Variation</option>
                  <option value="Rust / Transit Damage">Rust / Transit Damage</option>
                  <option value="Specification Mismatch">Specification Mismatch</option>
                  <option value="Other Grievance">Other Grievance</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-slate-400 block mb-1">Against supplier (optional)</label>
                <select
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white font-medium"
                >
                  <option value="">— Not specified —</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.city} ({s.supplierType})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-slate-400 block mb-1">RFQ / enquiry reference (optional)</label>
                <input
                  type="text"
                  value={rfqRef}
                  onChange={(e) => setRfqRef(e.target.value)}
                  maxLength={60}
                  placeholder="e.g. RFQ-7K2M9"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-500 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Detailed Description of Discrepancy *</label>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe truck number, weighbridge slip discrepancy, or photos available..."
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-white placeholder-slate-500 leading-relaxed font-sans"
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-[11px] text-rose-300 flex items-start gap-2">
                <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-xl border border-slate-700/60 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              <span>
                Your complaint — including the supplier and RFQ reference — is private to the Singhi
                trade desk. It is never published publicly.
              </span>
            </div>

            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-900/60 text-[11px] text-amber-300 font-mono leading-relaxed">
              ⚠️ This records your grievance in the Steelsetu dispute ledger. You can optionally also
              forward the same details to the verified WhatsApp desk (+91 98830 51500) for rapid resolution.
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="flex-1 py-2.5 px-4 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 font-bold text-white shadow-lg shadow-emerald-600/20 inline-flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {loading ? 'Submitting…' : 'Submit Complaint'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
