'use client';

import { useState } from 'react';
import {
  ShieldAlert,
  Flag,
  FileWarning,
  MessagesSquare,
  ShoppingCart,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  EyeOff,
  Eye,
  Phone,
  RefreshCw,
} from 'lucide-react';
import type { ModerationQueues } from '@/services/moderationService';
import {
  setBuyRequirementActiveAction,
  setComplaintStatusAction,
  setQualityClaimStatusAction,
  setQuestionActiveAction,
  setReportStatusAction,
} from '@/app/actions/moderationActions';
import { recomputeTrustScoresAction } from '@/app/actions/trustActions';

const COMPLAINT_STATUSES = ['open', 'under_review', 'resolved', 'rejected'];
const REPORT_STATUSES = ['open', 'reviewed', 'dismissed'];
const CLAIM_STATUSES = [
  'pending_verification',
  'verified_open_public',
  'supplier_responded',
  'settled_credit_note',
  'settled_replacement',
  'settled_mutual',
  'rejected_unverified',
];

type Tab = 'complaints' | 'reports' | 'claims' | 'community';

/**
 * Moderation & Reports Triage desk (client).
 *
 * Renders only inside the staff-guarded `/admin/moderation` page. Reporter
 * contact details are shown here because the whole page is behind the staff
 * gate + staff RLS; nothing on a public page ever sees them.
 */
export default function ModerationClient({ queues }: { queues: ModerationQueues }) {
  const [tab, setTab] = useState<Tab>('complaints');
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const [complaints, setComplaints] = useState(queues.complaints);
  const [reports, setReports] = useState(queues.reports);
  const [claims, setClaims] = useState(queues.claims);
  const [questions, setQuestions] = useState(queues.questions);
  const [buys, setBuys] = useState(queues.buyRequirements);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [recomputing, setRecomputing] = useState(false);

  function flash(ok: boolean, text: string) {
    setBanner({ ok, text });
  }

  async function handleRecompute() {
    setRecomputing(true);
    setBanner(null);
    const result = await recomputeTrustScoresAction();
    setRecomputing(false);
    if (result.ok) {
      // Badges move both ways now: revoked softly when no longer earned,
      // restored when earned again — so the toast reports all four numbers, and
      // says plainly whether the run itself was recorded (migration 024).
      const revoked = result.badgesRevoked ?? 0;
      const restored = result.badgesRestored ?? 0;
      const logged = result.runLogged === false ? ' Run log NOT written — see server logs.' : ' Run recorded.';
      flash(
        true,
        `Trust scores recomputed — ${result.suppliersUpdated ?? 0} suppliers, ${result.badgesWritten ?? 0} badge awards, ${revoked} revoked, ${restored} restored.${logged}`
      );
    } else {
      flash(false, result.error ?? 'Recompute failed.');
    }
  }

  async function run(id: string, fn: () => Promise<{ ok: boolean; error?: string }>, okText: string) {
    setBusyId(id);
    setBanner(null);
    const result = await fn();
    setBusyId(null);
    if (result.ok) flash(true, okText);
    else flash(false, result.error ?? 'Update failed.');
  }

  const tabs: { id: Tab; label: string; count: number; icon: React.ReactNode }[] = [
    { id: 'complaints', label: 'Complaints', count: complaints.length, icon: <ShieldAlert size={14} /> },
    { id: 'reports', label: 'Abuse reports', count: reports.length, icon: <Flag size={14} /> },
    { id: 'claims', label: 'Quality claims', count: claims.length, icon: <FileWarning size={14} /> },
    { id: 'community', label: 'Community content', count: questions.length + buys.length, icon: <MessagesSquare size={14} /> },
  ];

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
            banner.ok
              ? 'border-emerald-800/60 bg-emerald-950/40 text-emerald-300'
              : 'border-rose-800/60 bg-rose-950/40 text-rose-300'
          }`}
        >
          {banner.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" />}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-400">
          Staff actions are re-verified server-side and enforced by RLS.
        </p>
        <button
          type="button"
          onClick={handleRecompute}
          disabled={recomputing}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 hover:border-slate-600 disabled:opacity-60 transition-colors"
        >
          {recomputing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          {recomputing ? 'Recomputing…' : 'Recompute trust scores'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
              tab === t.id
                ? 'border-ss-orange/70 bg-ss-orange/10 text-ss-orange'
                : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
            }`}
          >
            {t.icon}
            {t.label}
            <span className="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {/* Complaints */}
      {tab === 'complaints' && (
        <div className="space-y-3">
          {complaints.length === 0 && <Empty label="No complaints filed." />}
          {complaints.map((c) => (
            <Row
              key={c.id}
              title={c.complaintRef}
              subtitle={`${c.buyerName} · ${c.discrepancyType}`}
              badge={c.status}
              busy={busyId === c.id}
              meta={
                <>
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                    <Phone size={11} /> {c.mobile}
                  </span>
                  {c.againstEntityName && <span className="text-[11px] text-slate-400">Against: <strong className="text-slate-200">{c.againstEntityName}</strong></span>}
                  {c.rfqReferenceId && <span className="text-[11px] font-mono text-slate-400">RFQ: {c.rfqReferenceId}</span>}
                  {c.invoiceNo && <span className="text-[11px] font-mono text-slate-400">Invoice: {c.invoiceNo}</span>}
                </>
              }
              body={c.description}
              actions={
                <StatusControl
                  value={c.status}
                  options={COMPLAINT_STATUSES}
                  busy={busyId === c.id}
                  onChange={(status) =>
                    run(
                      c.id,
                      () => setComplaintStatusAction(c.id, status),
                      `Complaint ${c.complaintRef} set to ${status}.`
                    ).then(() => setComplaints((prev) => prev.map((x) => (x.id === c.id ? { ...x, status } : x))))
                  }
                />
              }
            />
          ))}
        </div>
      )}

      {/* Reports */}
      {tab === 'reports' && (
        <div className="space-y-3">
          {reports.length === 0 && <Empty label="No abuse reports." />}
          {reports.map((r) => (
            <Row
              key={r.id}
              title={`${r.reason}`}
              subtitle={`${r.targetType} · ${r.targetId.slice(0, 8)}…`}
              badge={r.status}
              busy={busyId === r.id}
              meta={
                <span className="text-[11px] text-slate-400">
                  Reporter: <span className="font-mono text-slate-300">{r.reporterUserId ? `${r.reporterUserId.slice(0, 8)}…` : 'anonymous'}</span>
                </span>
              }
              body={r.details ?? '—'}
              actions={
                <StatusControl
                  value={r.status}
                  options={REPORT_STATUSES}
                  busy={busyId === r.id}
                  onChange={(status) =>
                    run(r.id, () => setReportStatusAction(r.id, status), `Report marked ${status}.`).then(() =>
                      setReports((prev) => prev.map((x) => (x.id === r.id ? { ...x, status } : x)))
                    )
                  }
                />
              }
            />
          ))}
        </div>
      )}

      {/* Claims */}
      {tab === 'claims' && (
        <div className="space-y-3">
          {claims.length === 0 && <Empty label="No quality claims." />}
          {claims.map((cl) => (
            <Row
              key={cl.id}
              title={cl.claimRef}
              subtitle={`${cl.againstEntityName} · ${cl.issueCategory}`}
              badge={cl.resolutionStatus}
              busy={busyId === cl.id}
              body={cl.description}
              actions={
                <StatusControl
                  value={cl.resolutionStatus}
                  options={CLAIM_STATUSES}
                  busy={busyId === cl.id}
                  onChange={(status) =>
                    run(cl.id, () => setQualityClaimStatusAction(cl.id, status), `Claim ${cl.claimRef} → ${status}.`).then(() =>
                      setClaims((prev) => prev.map((x) => (x.id === cl.id ? { ...x, resolutionStatus: status } : x)))
                    )
                  }
                />
              }
            />
          ))}
        </div>
      )}

      {/* Community content */}
      {tab === 'community' && (
        <div className="space-y-6">
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-200">
              <MessagesSquare size={15} className="text-ss-blue" /> Questions
            </h3>
            {questions.length === 0 && <Empty label="No community questions." />}
            {questions.map((q) => (
              <Row
                key={q.id}
                title={q.title}
                subtitle={`${q.author}${q.company ? ` · ${q.company}` : ''}`}
                badge={q.isActive ? 'visible' : 'hidden'}
                dim={!q.isActive}
                busy={busyId === q.id}
                meta={<span className="text-[11px] text-slate-400">{q.repliesCount} replies</span>}
                actions={
                  <VisibilityButton
                    active={q.isActive}
                    busy={busyId === q.id}
                    onClick={() =>
                      run(q.id, () => setQuestionActiveAction(q.id, !q.isActive), q.isActive ? 'Question hidden.' : 'Question restored.').then(() =>
                        setQuestions((prev) => prev.map((x) => (x.id === q.id ? { ...x, isActive: !x.isActive } : x)))
                      )
                    }
                  />
                }
              />
            ))}
          </div>

          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-200">
              <ShoppingCart size={15} className="text-ss-blue" /> Buy requirements
            </h3>
            {buys.length === 0 && <Empty label="No buy requirements." />}
            {buys.map((b) => (
              <Row
                key={b.id}
                title={`${b.company}`}
                subtitle={b.buyerName}
                badge={b.isActive ? 'visible' : 'hidden'}
                dim={!b.isActive}
                busy={busyId === b.id}
                body={b.requirement}
                actions={
                  <VisibilityButton
                    active={b.isActive}
                    busy={busyId === b.id}
                    onClick={() =>
                      run(b.id, () => setBuyRequirementActiveAction(b.id, !b.isActive), b.isActive ? 'Requirement hidden.' : 'Requirement restored.').then(() =>
                        setBuys((prev) => prev.map((x) => (x.id === b.id ? { ...x, isActive: !x.isActive } : x)))
                      )
                    }
                  />
                }
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Empty({ label }: { label: string }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 text-center text-sm text-slate-400">
      {label}
    </div>
  );
}

function Row({
  title,
  subtitle,
  badge,
  meta,
  body,
  actions,
  busy,
  dim,
}: {
  title: string;
  subtitle?: string;
  badge?: string;
  meta?: React.ReactNode;
  body?: string;
  actions?: React.ReactNode;
  busy?: boolean;
  dim?: boolean;
}) {
  return (
    <div className={`rounded-2xl border border-slate-800 bg-slate-900 p-4 ${dim ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-bold text-white">{title}</h4>
            {badge && (
              <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                {badge}
              </span>
            )}
            {busy && <Loader2 size={13} className="animate-spin text-slate-400" />}
          </div>
          {subtitle && <p className="mt-1 text-xs text-slate-400">{subtitle}</p>}
          {meta && <div className="mt-2 flex flex-wrap items-center gap-3">{meta}</div>}
        </div>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
      {body && <p className="mt-3 border-t border-white/5 pt-3 text-xs leading-relaxed text-slate-300">{body}</p>}
    </div>
  );
}

function StatusControl({
  value,
  options,
  busy,
  onChange,
}: {
  value: string;
  options: string[];
  busy?: boolean;
  onChange: (next: string) => void;
}) {
  return (
    <select
      value={value}
      disabled={busy}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white disabled:opacity-60"
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

function VisibilityButton({
  active,
  busy,
  onClick,
}: {
  active: boolean;
  busy?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-white disabled:opacity-60 ${
        active ? 'bg-rose-600 hover:bg-rose-500' : 'bg-emerald-600 hover:bg-emerald-500'
      }`}
    >
      {active ? <EyeOff size={13} /> : <Eye size={13} />}
      {active ? 'Hide' : 'Restore'}
    </button>
  );
}
