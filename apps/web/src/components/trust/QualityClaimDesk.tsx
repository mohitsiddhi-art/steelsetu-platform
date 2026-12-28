'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, FileWarning, Lock, Mail, MessageCircle, X } from 'lucide-react';
import { buildWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';
import { getSupplierOptions, type SupplierOption } from '@/services/trustService';

const ENTITY_TYPES: { value: string; label: string }[] = [
  { value: 'brand_mill', label: 'Brand / Mill' },
  { value: 'distributor', label: 'Distributor' },
  { value: 'wholesaler', label: 'Wholesaler' },
  { value: 'dealer', label: 'Dealer' },
  { value: 'retailer', label: 'Retailer' },
];

const REPORTER_ROLES: { value: string; label: string }[] = [
  { value: 'contractor', label: 'Contractor' },
  { value: 'wholesaler', label: 'Wholesaler' },
  { value: 'distributor', label: 'Distributor' },
  { value: 'retailer', label: 'Retailer' },
];

const ISSUE_CATEGORIES: { value: string; label: string }[] = [
  { value: 'under_gauge_thickness', label: 'Under-gauge / thickness' },
  { value: 'weight_shortage_kanta', label: 'Weight shortage (kanta)' },
  { value: 'seconds_mixed_for_prime', label: 'Seconds mixed with prime' },
  { value: 'coating_rust_defect', label: 'Coating / rust defect' },
  { value: 'transit_damage', label: 'Transit damage' },
  { value: 'advance_payment_delay', label: 'Advance payment delay' },
  { value: 'mtc_mismatch', label: 'MTC mismatch' },
];

/** The desk's public inbox — the same address published in the footer and on /contact. */
const DESK_EMAIL = 'hello@steelsetu.com';

function labelOf(list: { value: string; label: string }[], value: string): string {
  return list.find((o) => o.value === value)?.label ?? value;
}

/**
 * File a quality claim with the trade desk.
 *
 * There is no online claim store reachable from this page. `quality_claims`
 * exists in the database and holds nothing, and this desk no longer writes to
 * it: the form prepares the claim and hands it to the desk over WhatsApp or
 * email, which is where the evidence — invoice, weighbridge slip, MTC, gauge
 * photos — can actually travel as attachments.
 *
 * It used to submit through `submitQualityClaimAction`, which validated the
 * fields, inserted the row and handed back a reference to quote. For a
 * signed-out visitor that insert stored `user_id = NULL` — an unattributed
 * claim — which is the branch migration 046 closes. Rather than leave a form
 * that submits into a refusal, the desk states plainly that nothing is saved on
 * the site yet and asks the sender to attach their evidence in the message.
 *
 * `submitQualityClaim` / `submitQualityClaimAction` therefore have no caller in
 * the UI any more. They are left in place rather than deleted: retiring them is
 * a separate decision, and a signed-in owner path could be restored through an
 * RPC if one is wanted.
 */
export default function QualityClaimDesk() {
  const [open, setOpen] = useState(false);
  const [handedOff, setHandedOff] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);

  const [againstEntityType, setAgainstEntityType] = useState('brand_mill');
  const [againstEntityName, setAgainstEntityName] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [reporterRole, setReporterRole] = useState('contractor');
  const [issueCategory, setIssueCategory] = useState('under_gauge_thickness');
  const [invoiceOrBatchNo, setInvoiceOrBatchNo] = useState('');
  const [measuredVsBilledSpec, setMeasuredVsBilledSpec] = useState('');
  const [rfqReferenceId, setRfqReferenceId] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!open || suppliers.length > 0) return;
    let active = true;
    getSupplierOptions()
      .then((options) => {
        if (active) setSuppliers(options);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, suppliers.length]);

  const selected = suppliers.find((s) => s.id === supplierId);
  const counterparty = selected?.name ?? againstEntityName.trim();

  const message = [
    `Quality claim — ${counterparty || '(counterparty not given)'}`,
    `Counterparty type: ${labelOf(ENTITY_TYPES, againstEntityType)}`,
    `Reporter role: ${labelOf(REPORTER_ROLES, reporterRole)}`,
    `Issue: ${labelOf(ISSUE_CATEGORIES, issueCategory)}`,
    `Invoice / batch no.: ${invoiceOrBatchNo}`,
    measuredVsBilledSpec.trim() ? `Measured vs billed: ${measuredVsBilledSpec.trim()}` : '',
    rfqReferenceId.trim() ? `RFQ / enquiry ref: ${rfqReferenceId.trim()}` : '',
    selected ? `Supplier on file: ${selected.name} · ${selected.city}` : '',
    '',
    description,
    '',
    'Evidence: attaching invoice / weighbridge slip / MTC / photos to this message.',
  ]
    .filter((line) => line !== '')
    .join('\n');

  const waHref = buildWhatsAppUrl(getWhatsAppNumber(), message);
  const mailHref = `mailto:${DESK_EMAIL}?subject=${encodeURIComponent(
    `Quality claim — ${counterparty || 'steel supplied'}`
  )}&body=${encodeURIComponent(message)}`;

  function handlePrepare(event: React.FormEvent) {
    event.preventDefault();
    // Only the fields the desk genuinely needs are required; everything else is
    // optional and simply travels as-is.
    const missing: string[] = [];
    if (!counterparty) missing.push('the counterparty name');
    if (!invoiceOrBatchNo.trim()) missing.push('the invoice or batch number');
    if (description.trim().length < 20) missing.push('a description of at least 20 characters');

    if (missing.length > 0) {
      setError(`Please add ${missing.join(', ')} before continuing.`);
      return;
    }
    setError(null);
    setHandedOff(true);
  }

  return (
    <section id="quality-claims" className="mt-12">
      <div className="flex items-center gap-2">
        <span className="p-2 rounded-xl bg-rose-950/60 border border-rose-800/60 text-rose-300">
          <FileWarning className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-xl font-bold text-white">Quality Claim Desk</h2>
          <p className="text-xs text-slate-400">
            Prepare a quality claim and send it to the trade desk with your evidence.
          </p>
        </div>
      </div>

      {/* What actually happens to a claim, stated plainly. */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-2.5 rounded-2xl border border-slate-700/60 bg-slate-900/70 p-4">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ss-blue" aria-hidden="true" />
          <p className="text-[0.82rem] leading-relaxed text-slate-300">
            <span className="font-semibold text-white">Sent, not stored.</span> Nothing written here is
            saved in SteelSetu&apos;s database yet. The form prepares your claim and hands it to the desk
            on WhatsApp or email — attach your invoice, weighbridge slip, MTC or photos to that message.
          </p>
        </div>
        <div className="flex items-start gap-2.5 rounded-2xl border border-blue-900/60 bg-blue-950/30 p-4">
          <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-ss-blue" aria-hidden="true" />
          <p className="text-[0.82rem] leading-relaxed text-slate-300">
            <span className="font-semibold text-white">How the desk handles it.</span> The desk reviews the
            claim with the evidence, puts it to the supplier for a right of reply, and records the outcome
            against the listing by hand. Unverified claims are never published, so no supplier is named
            publicly until a claim has been reviewed and verified.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setHandedOff(false);
            setError(null);
          }}
          className="ss-tap inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-3 text-sm font-bold text-white hover:bg-rose-500 transition-colors"
        >
          <FileWarning className="h-4 w-4" /> Prepare a quality claim
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-rose-500/40 bg-slate-900 p-6 shadow-2xl space-y-5 text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-bold text-white">
                  {handedOff ? 'Send this to the desk' : 'Prepare a quality claim'}
                </h3>
                <p className="text-xs text-slate-400">
                  {handedOff
                    ? 'Nothing has been saved yet — it reaches the desk when you send it.'
                    : 'Prepared for the trade desk. Nothing is saved on this site yet.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {handedOff ? (
              <div className="space-y-4">
                <div className="rounded-xl bg-blue-950/60 border border-blue-800 p-4 space-y-2">
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <ExternalLink className="w-4 h-4 text-blue-400 shrink-0" />
                    Your claim reaches the desk only when you send it
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    <strong className="text-white">Nothing has been saved in SteelSetu.</strong> Open
                    WhatsApp or email below and <strong className="text-white">attach your evidence in that
                    chat</strong> — invoice, weighbridge slip, MTC or photos — before sending.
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
                    onClick={() => setOpen(false)}
                    className="text-xs font-mono text-slate-400 hover:text-white transition-colors"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handlePrepare} className="space-y-4 text-xs">
                <div className="rounded-xl border border-slate-700/60 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
                  Nothing here is stored in the database yet — this prepares your message and hands it to the
                  desk, where you attach the evidence.
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-slate-400">Counterparty type *</label>
                    <select
                      value={againstEntityType}
                      onChange={(e) => setAgainstEntityType(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    >
                      {ENTITY_TYPES.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-400">Your role *</label>
                    <select
                      value={reporterRole}
                      onChange={(e) => setReporterRole(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    >
                      {REPORTER_ROLES.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-slate-400">Against supplier (optional)</label>
                    <select
                      value={supplierId}
                      onChange={(e) => setSupplierId(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    >
                      <option value="">— Not specified —</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} · {s.city}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-400">Counterparty name (if not listed) *</label>
                    <input
                      type="text"
                      value={againstEntityName}
                      onChange={(e) => setAgainstEntityName(e.target.value)}
                      maxLength={140}
                      placeholder="e.g. Howrah Rolling Mills"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-slate-400">Issue category *</label>
                    <select
                      value={issueCategory}
                      onChange={(e) => setIssueCategory(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    >
                      {ISSUE_CATEGORIES.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-400">Invoice / batch no. *</label>
                    <input
                      type="text"
                      value={invoiceOrBatchNo}
                      onChange={(e) => setInvoiceOrBatchNo(e.target.value)}
                      maxLength={80}
                      placeholder="e.g. SS/26-27/894"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-600 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-slate-400">Measured vs billed spec (optional)</label>
                    <input
                      type="text"
                      value={measuredVsBilledSpec}
                      onChange={(e) => setMeasuredVsBilledSpec(e.target.value)}
                      maxLength={300}
                      placeholder="e.g. billed 2.5mm, measured 2.28mm"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-600 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-400">RFQ / enquiry reference (optional)</label>
                    <input
                      type="text"
                      value={rfqReferenceId}
                      onChange={(e) => setRfqReferenceId(e.target.value)}
                      maxLength={60}
                      placeholder="e.g. RFQ-7K2M9"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-600 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-slate-400">Description of the issue *</label>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={2000}
                    placeholder="Describe the truck, heat/batch, weighbridge slip and what you observed…"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-white placeholder-slate-600"
                  />
                </div>

                {error && (
                  <p className="flex items-start gap-2 rounded-xl border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-[11px] text-rose-300">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                    {error}
                  </p>
                )}

                <div className="flex items-start gap-2 rounded-xl border border-slate-700/60 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                  <span>
                    Your claim goes straight to the trade desk. Unverified claims are never published.
                  </span>
                </div>

                <div className="flex gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-800 py-2.5 font-semibold text-slate-300 hover:bg-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 font-bold text-white hover:bg-emerald-500"
                  >
                    <ExternalLink className="w-4 h-4" />
                    Prepare &amp; send to the desk
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
