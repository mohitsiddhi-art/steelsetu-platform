'use client';

import { useEffect, useState } from 'react';
import {
  FileWarning,
  X,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Lock,
  MessageCircle,
  Search,
  Send,
} from 'lucide-react';
import { submitQualityClaimAction, getMyQualityClaimsAction } from '@/app/actions/qualityClaimActions';
import type { MyQualityClaim } from '@/services/qualityService';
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

const STATUS_LABELS: Record<string, string> = {
  pending_verification: 'Pending verification',
  verified_open_public: 'Verified — open',
  supplier_responded: 'Supplier responded',
  settled_credit_note: 'Settled (credit note)',
  settled_replacement: 'Settled (replacement)',
  settled_mutual: 'Settled (mutual)',
  rejected_unverified: 'Rejected — unverified',
};

/**
 * Quality Claim Ledger desk.
 *
 * Files a formal quality claim (private to the trade desk) and lets a
 * signed-in buyer track their own claims' status. Nothing here renders claim
 * data for a public/anon visitor — the ledger has no public read policy.
 */
export default function QualityClaimDesk() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);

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

  const [claimsView, setClaimsView] = useState<{ signedIn: boolean; claims: MyQualityClaim[] } | null>(null);
  const [checking, setChecking] = useState(false);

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

  function resetForm() {
    setAgainstEntityName('');
    setSupplierId('');
    setInvoiceOrBatchNo('');
    setMeasuredVsBilledSpec('');
    setRfqReferenceId('');
    setDescription('');
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);

    const selected = suppliers.find((s) => s.id === supplierId);
    const result = await submitQualityClaimAction({
      againstEntityType,
      againstEntityName: selected?.name ?? againstEntityName,
      reporterRole,
      issueCategory,
      invoiceOrBatchNo,
      description,
      measuredVsBilledSpec,
      supplierId: selected?.id ?? null,
      rfqReferenceId: rfqReferenceId.trim() || null,
    });

    if (result.ok && result.claimRef) {
      setReceipt(result.claimRef);
      resetForm();
      setOpen(false);
      setClaimsView(null); // force a refresh on next check
    } else {
      setError(result.error ?? 'Could not record the claim.');
    }
    setBusy(false);
  }

  async function handleCheck() {
    setChecking(true);
    try {
      const view = await getMyQualityClaimsAction();
      setClaimsView({ signedIn: view.signedIn, claims: view.claims });
    } finally {
      setChecking(false);
    }
  }

  return (
    <section id="quality-claims" className="mt-12">
      <div className="flex items-center gap-2">
        <span className="p-2 rounded-xl bg-rose-950/60 border border-rose-800/60 text-rose-300">
          <FileWarning className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-xl font-bold text-white">Quality Claim Ledger</h2>
          <p className="text-xs text-slate-400">
            File a formal, reference-tracked quality claim or check the status of your own claims.
          </p>
        </div>
      </div>

      {/* Policy explainer — what is public and what is not. */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-2.5 rounded-2xl border border-slate-700/60 bg-slate-900/70 p-4">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ss-blue" aria-hidden="true" />
          <p className="text-[0.82rem] leading-relaxed text-slate-300">
            <span className="font-semibold text-white">Private by default.</span> A claim — and any
            evidence you attach — is visible only to the Singhi trade desk and to you. Unverified
            claims are never published, so no supplier is named publicly until a claim is reviewed
            and verified.
          </p>
        </div>
        <div className="flex items-start gap-2.5 rounded-2xl border border-blue-900/60 bg-blue-950/30 p-4">
          <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-ss-blue" aria-hidden="true" />
          <p className="text-[0.82rem] leading-relaxed text-slate-300">
            <span className="font-semibold text-white">Right of reply.</span> A supplier named in a
            verified claim may respond with evidence; the response and any settlement are recorded
            against the claim, never silently dropped.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setReceipt(null);
            setError(null);
          }}
          className="ss-tap inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-3 text-sm font-bold text-white hover:bg-rose-500 transition-colors"
        >
          <FileWarning className="h-4 w-4" /> File a Quality Claim
        </button>

        <button
          type="button"
          onClick={handleCheck}
          disabled={checking}
          className="ss-tap inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 text-sm font-bold text-slate-200 hover:border-slate-600 disabled:opacity-60 transition-colors"
        >
          {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Check my claim status
        </button>
      </div>

      {receipt && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-800/60 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Claim recorded. Your reference is{' '}
            <span className="font-mono font-bold">{receipt}</span>. Keep it for follow-up — the desk
            will contact you on the details you provided.
          </span>
        </div>
      )}

      {claimsView && (
        <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          {!claimsView.signedIn ? (
            <p className="text-sm text-slate-300">
              <a href="/user-login?next=/trust" className="font-semibold text-ss-blue hover:underline">
                Sign in
              </a>{' '}
              to list the claims filed under your account. Anonymous claims are still filed — quote the
              reference you received.
            </p>
          ) : claimsView.claims.length === 0 ? (
            <p className="text-sm text-slate-400">No claims are filed under your account yet.</p>
          ) : (
            <ul className="space-y-2">
              {claimsView.claims.map((c) => (
                <li
                  key={c.claimRef}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5 text-xs"
                >
                  <span className="font-mono font-bold text-slate-200">{c.claimRef}</span>
                  <span className="text-slate-400">{c.againstEntityName}</span>
                  <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                    {STATUS_LABELS[c.resolutionStatus] ?? c.resolutionStatus}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-rose-500/40 bg-slate-900 p-6 shadow-2xl space-y-5 text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-bold text-white">File a Quality Claim</h3>
                <p className="text-xs text-slate-400">Recorded privately in the Steelsetu claim ledger</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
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
                <span>Your claim and evidence stay private to the trade desk. Unverified claims are never published.</span>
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
                  disabled={busy}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {busy ? 'Submitting…' : 'Submit Claim'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
