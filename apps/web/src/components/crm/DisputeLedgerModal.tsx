'use client';

import { useState } from 'react';
import { ShieldAlert, Upload, X, Lock, MessageCircle, Mail, ExternalLink } from 'lucide-react';
import { buildWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';

interface DisputeLedgerModalProps {
  supplierName: string;
  isOpen: boolean;
  onClose: () => void;
}

/** The desk's public inbox — the same address published in the footer and on /contact. */
const DESK_EMAIL = 'hello@steelsetu.com';

const ISSUE_LABELS: Record<string, string> = {
  under_gauge: 'Under-Gauge / Thickness Deficiency',
  transit_rust: 'Transit Rust / Atmospheric Oxidation',
  weight_shortage: 'Weighbridge Shortage vs Invoice',
  mtc_mismatch: 'Mill Test Certificate (MTC) Mismatch',
};

/**
 * Raise a trade concern with the desk.
 *
 * There is no online dispute store yet: `quality_claims` exists in the database
 * and holds nothing, and nothing in this component writes to it. So this form
 * makes no claim to file or store anything. It composes the grievance and hands
 * it to the desk over WhatsApp or email — the two places the documentary proof
 * can actually travel as an attachment — and says so plainly on screen. The
 * moment this is wired to `submitQualityClaimAction`, that copy must change with
 * it; until then it must not promise persistence it does not perform.
 */
export default function DisputeLedgerModal({ supplierName, isOpen, onClose }: DisputeLedgerModalProps) {
  const [invoiceNo, setInvoiceNo] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [issueType, setIssueType] = useState('under_gauge');
  const [description, setDescription] = useState('');
  const [proofName, setProofName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [handedOff, setHandedOff] = useState(false);

  if (!isOpen) return null;

  const issueLabel = ISSUE_LABELS[issueType] ?? issueType;

  const message = [
    `Trade concern — ${supplierName}`,
    `Invoice / challan no.: ${invoiceNo}`,
    `Mill batch / heat no.: ${batchNo}`,
    `Issue: ${issueLabel}`,
    '',
    description,
    proofName ? `\nProof file: ${proofName} — attached to this message.` : '',
  ].join('\n');

  const waHref = buildWhatsAppUrl(getWhatsAppNumber(), message);
  const mailHref = `mailto:${DESK_EMAIL}?subject=${encodeURIComponent(
    `Trade concern — ${supplierName}`,
  )}&body=${encodeURIComponent(message)}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceNo.trim() || !batchNo.trim() || !description.trim()) {
      setErrorMsg('Fill in the invoice number, the mill batch number and a description before continuing.');
      return;
    }
    setErrorMsg('');
    setHandedOff(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl text-slate-100">
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 text-slate-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-6">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-orange-950 border border-orange-800 text-ss-orange">
            <ShieldAlert className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-xl font-bold font-display text-white">Raise a trade concern</h3>
            <p className="text-xs text-slate-400 font-mono">{supplierName}</p>
          </div>
        </div>

        {handedOff ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-blue-950/60 border border-blue-800 p-4 space-y-2">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <ExternalLink className="w-4 h-4 text-blue-400 shrink-0" />
                Send it to the desk to lodge it
              </h4>
              <p className="text-xs text-slate-300 leading-relaxed">
                <strong className="text-white">Nothing has been saved on SteelSetu.</strong> Online dispute
                submission is not switched on yet — this form only prepares your message. It reaches the desk
                when you send it below, and the outcome is recorded against the listing by hand. Open WhatsApp or
                email and <strong className="text-white">attach your proof file in that chat</strong> (invoice,
                weighbridge slip, mill test certificate) before sending.
              </p>
            </div>

            <pre className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-[11px] leading-relaxed text-slate-300 font-mono whitespace-pre-wrap break-words">
              {message}
            </pre>

            <div className="flex flex-col gap-2">
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" /> Send on WhatsApp
              </a>
              <a
                href={mailHref}
                className="w-full py-3 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-200 text-sm font-semibold transition-colors flex items-center justify-center gap-2"
              >
                <Mail className="w-4 h-4" /> Send by email
              </a>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setHandedOff(false)}
                className="text-xs font-mono text-slate-400 hover:text-white transition-colors"
              >
                ← Back to the form
              </button>
              <button
                type="button"
                onClick={onClose}
                className="text-xs font-mono text-slate-400 hover:text-white transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                This form does not store anything on SteelSetu yet. It prepares your grievance and hands it to the
                desk over WhatsApp or email, where you attach the proof.
              </p>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-red-950/80 border border-red-800 p-3 text-xs text-red-200 font-mono flex items-center gap-2">
                <Lock className="w-4 h-4 text-red-400 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono text-slate-400 mb-1">Invoice / Challan No.</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. INV-2026-884"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-mono text-slate-400 mb-1">Mill Batch / Heat No.</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. HT-99420"
                  value={batchNo}
                  onChange={(e) => setBatchNo(e.target.value)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono text-slate-400 mb-1">Issue Category</label>
              <select
                value={issueType}
                onChange={(e) => setIssueType(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
              >
                {Object.entries(ISSUE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono text-slate-400 mb-1">Detailed Description</label>
              <textarea
                rows={2}
                required
                placeholder="Describe the variance — weighbridge slip number, measured vs billed spec, batch…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-mono text-slate-400 mb-1 flex items-center gap-1">
                <Upload className="w-3.5 h-3.5" /> Proof file — have it ready
              </label>
              <div className="border border-dashed border-slate-700 rounded-xl p-4 text-center cursor-pointer hover:border-blue-500 transition-colors bg-slate-950/60 relative">
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setProofName(e.target.files[0].name);
                      setErrorMsg('');
                    }
                  }}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <Upload className="w-5 h-5 text-blue-400 mx-auto mb-1" />
                <span className="text-xs text-slate-300 font-mono">
                  {proofName ? `Will attach: ${proofName}` : 'Pick your weighbridge slip / MTC / gauge photo (PDF/JPG/PNG)'}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 font-mono leading-relaxed">
                The file is not uploaded here — you attach it to the WhatsApp or email message on the next step.
              </p>
            </div>

            <button
              type="submit"
              className="w-full py-3 bg-ss-orange hover:bg-orange-600 text-white rounded-xl font-semibold text-sm transition-colors shadow-lg"
            >
              Prepare &amp; send to the desk
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
