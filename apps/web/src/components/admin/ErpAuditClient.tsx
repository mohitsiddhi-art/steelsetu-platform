'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AUDIT_SOURCES,
  SOURCE_LABELS,
  auditCsvName,
  auditEventsCsv,
  filterAuditEvents,
  integrityCsv,
  ledgerIssuesCsv,
  recomputeRunsCsv,
  stockIssuesCsv,
  tenantRollupCsv,
  type AuditEvent,
  type AuditFilters,
  type AuditSource,
  type RecomputeRunRow,
  type TenantRollup,
} from '@/lib/auditMath';
import type { StaffAuditSnapshot } from '@/services/auditService';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Printer,
  Scale,
  Search,
  ShieldCheck,
  Waves,
} from 'lucide-react';

/**
 * The audit desk's interactive half.
 *
 * Everything it shows was read **on the server** by `getStaffAuditSnapshot()`,
 * which refuses to run without a verified staff session, and by a session-bound
 * client, so RLS allowed every row that reached this prop. Searching and
 * filtering therefore happen here, over an already-authorised snapshot — they
 * cannot widen access, they only narrow the view. The maths is the same pure
 * `auditMath` the server uses, so a CSV always agrees with what is on screen.
 */

const ISSUE_KIND_LABEL: Record<string, string> = {
  unbalanced: 'Voucher does not balance',
  single_sided_voucher: 'Voucher has one row',
  one_side_violation: 'Row fills both sides',
  empty_entry: 'Row moves nothing',
  balance_mismatch: 'Balance does not follow',
  sequence_out_of_order: 'Timestamps out of order',
  type_sign_mismatch: 'Movement type vs sign',
  item_quantity_mismatch: 'Trail vs item on hand',
};

function downloadCsv(name: string, csv: string) {
  // A BOM keeps Excel from mangling the ₹-adjacent text and em dashes.
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const today = () => new Date().toISOString().slice(0, 10);

const inr = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const when = (iso: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 16).replace('T', ' ');
};

export default function ErpAuditClient({ snapshot }: { snapshot: StaffAuditSnapshot }) {
  const router = useRouter();
  const [tab, setTab] = useState<'integrity' | 'tenants' | 'recompute' | 'trail'>('integrity');
  const [q, setQ] = useState('');
  const [source, setSource] = useState<AuditSource | 'all'>('all');
  const [merchantId, setMerchantId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [tenantSort, setTenantSort] = useState<'value' | 'documents' | 'findings' | 'stock' | 'recent' | 'name'>('value');

  const filters: AuditFilters = useMemo(
    () => ({
      q,
      source,
      merchantId: merchantId || undefined,
      from: from || undefined,
      to: to || undefined,
      onlyIssues,
    }),
    [q, source, merchantId, from, to, onlyIssues]
  );

  const issueKeys = useMemo(() => new Set(snapshot.issueKeys), [snapshot.issueKeys]);
  const filtered = useMemo(
    () => filterAuditEvents({ events: snapshot.events, issueKeys, filters }),
    [snapshot.events, issueKeys, filters]
  );

  // A copy, sorted — `snapshot.tenants` is never mutated (it is the server's).
  const sortedTenants = useMemo(() => {
    const list = snapshot.tenants.slice();
    switch (tenantSort) {
      case 'documents':
        return list.sort((a, b) => b.documents.count - a.documents.count || a.merchantId.localeCompare(b.merchantId));
      case 'findings':
        return list.sort((a, b) => b.findings.total - a.findings.total || a.merchantId.localeCompare(b.merchantId));
      case 'stock':
        return list.sort((a, b) => b.stock.valueInr - a.stock.valueInr || a.merchantId.localeCompare(b.merchantId));
      case 'recent':
        return list.sort((a, b) => (b.lastActivityAt ?? '').localeCompare(a.lastActivityAt ?? '') || a.merchantId.localeCompare(b.merchantId));
      case 'name':
        return list.sort((a, b) => (a.merchantName ?? a.merchantId).localeCompare(b.merchantName ?? b.merchantId));
      default:
        return list.sort((a, b) => b.documents.totalInr - a.documents.totalInr || a.merchantId.localeCompare(b.merchantId));
    }
  }, [snapshot.tenants, tenantSort]);

  /**
   * M4-A drill-down: pick a tenant, pre-filter the trail to it and jump there.
   * The filters are cleared first so the operator is not silently carrying a
   * date range or a search term from a previous question.
   */
  const drillInto = (id: string) => {
    setQ('');
    setSource('all');
    setFrom('');
    setTo('');
    setOnlyIssues(false);
    setMerchantId(id);
    setTab('trail');
  };

  const { ledger, stock } = snapshot.integrity;
  const issueCount = ledger.issues.length + stock.issues.length + snapshot.erpAggregateFindings;
  const stamp = today();

  const csvName = (prefix: string) => auditCsvName(prefix, filters, stamp);

  return (
    <div className="space-y-5">
      {/* How to read this page — deliberately blunt about what it could and
          could not see. */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-xs leading-relaxed text-slate-400">
        <p className="flex flex-wrap items-center gap-2 text-slate-300">
          <ShieldCheck size={14} className="text-emerald-400" />
          Signed in as staff <span className="font-mono text-slate-200">{snapshot.staff.email ?? snapshot.staff.id.slice(0, 8)}</span>
          {snapshot.totals.merchants > 0 && (
            <span>
              · <span className="font-mono text-slate-200">{snapshot.totals.merchants}</span> tenant{snapshot.totals.merchants === 1 ? '' : 's'} in view
              · <span className="font-mono text-slate-200">{snapshot.totals.actors}</span> actor{snapshot.totals.actors === 1 ? '' : 's'}
            </span>
          )}
        </p>
        <p className="mt-1.5">
          Read-only by construction: this desk has no write path anywhere, and both the ledger and the stock trail are
          append-only for everyone (an UPDATE or DELETE is rejected by the database with SQLSTATE{' '}
          <span className="font-mono">23001</span>). An integrity fault is corrected with a new opposite entry, never an
          edit.
        </p>
        <p className="mt-1.5">
          <span className="text-slate-300">Where the ERP ends and this desk begins:</span> migration{' '}
          <span className="font-mono">038</span> made every tenant&apos;s ledger, stock, movements and documents private to
          that tenant, so this desk reads <span className="text-slate-300">no ERP rows at all</span>. It reads counts
          through <span className="font-mono">staff_erp_integrity()</span> — see the ERP integrity panel — while the
          row-level trail below is the order and moderation trail, which still carries staff-read policies.
        </p>
        <p className="mt-1.5">
          The order trail is judged over the newest <span className="font-mono">{snapshot.window}</span> rows.
          {snapshot.truncated.orderEvents ? (
            <span className="text-amber-300"> This read hit the window — older rows are not in view.</span>
          ) : (
            <span className="text-emerald-400"> It was read whole.</span>
          )}
        </p>
        {/* Paging: the window is a slice, not the whole history, and the desk
            says so rather than implying it has seen everything. */}
        <div className="mt-2 flex flex-wrap items-center gap-2 ss-no-print">
          <span className="text-slate-500">
            Window:{' '}
            {snapshot.cursor.before ? (
              <>
                rows older than <span className="font-mono">{when(snapshot.cursor.before)}</span>
              </>
            ) : (
              <>newest rows</>
            )}
            {snapshot.cursor.oldest && (
              <>
                {' '}
                · oldest in view <span className="font-mono">{when(snapshot.cursor.oldest)}</span>
              </>
            )}
          </span>
          {snapshot.cursor.hasMore && snapshot.cursor.oldest && (
            <button
              onClick={() => router.push(`/admin/erp-audit?before=${encodeURIComponent(snapshot.cursor.oldest as string)}`)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:text-white"
            >
              Load older →
            </button>
          )}
          {!snapshot.cursor.hasMore && (
            <span className="text-slate-500">· nothing further back — every trail was read whole</span>
          )}
          {snapshot.cursor.before && (
            <button
              onClick={() => router.push('/admin/erp-audit')}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:text-white"
            >
              ← Back to newest
            </button>
          )}
        </div>
        {snapshot.readError && (
          <p className="mt-1.5 flex items-center gap-2 text-rose-300">
            <AlertTriangle size={13} /> A read failed. What follows is incomplete — treat an empty panel as “could not
            look”, not as “nothing to see”.
          </p>
        )}
        {!snapshot.moderationLogAvailable && !snapshot.readError && (
          <p className="mt-1.5 flex items-start gap-2 text-slate-400">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
            <span>
              The moderation action log is not readable — the additive migration <span className="font-mono">023</span>{' '}
              (append-only <span className="font-mono">moderation_actions</span>) is probably not applied yet. Until it
              is, a moderation decision overwrites the previous value and leaves no trail.
            </span>
          </p>
        )}
        {!snapshot.erpIntegrityAvailable && (
          <p className="mt-1.5 flex items-start gap-2 text-amber-300">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
            <span>
              The ERP aggregate (<span className="font-mono">staff_erp_integrity()</span>, migration{' '}
              <span className="font-mono">038</span>) could not be read. Until it is, this desk has{' '}
              <span className="text-slate-300">no</span> ERP visibility at all — the raw tables are tenant-private, and
              that is deliberate, so a failure here means a gap rather than a clean bill of health.
            </span>
          </p>
        )}
        {snapshot.erpIntegrityAvailable && snapshot.erpTrailEmpty && (
          <p className="mt-1.5 text-slate-400">
            The aggregate returned no tenants, so there is no ERP data to summarise yet.
          </p>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['integrity', 'Integrity', issueCount],
            ['tenants', 'Tenants', snapshot.tenantTotals.tenants],
            ['recompute', 'Recompute runs', snapshot.recomputeRunTotals.runs],
            ['trail', 'Audit trail', snapshot.totals.total],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`rounded-xl px-4 py-2.5 text-xs font-bold transition-colors ${
              tab === key ? 'bg-ss-orange text-white' : 'bg-slate-900 text-slate-300 border border-slate-800 hover:text-white'
            }`}
          >
            {label} <span className="font-mono opacity-80">({count})</span>
          </button>
        ))}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            onClick={() => downloadCsv(csvName('erp-integrity'), integrityCsv(snapshot.integrity))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:text-white"
          >
            <Download size={13} /> Integrity CSV
          </button>
          <button
            onClick={() => downloadCsv(csvName('erp-tenants'), tenantRollupCsv(sortedTenants))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:text-white"
          >
            <Building2 size={13} /> Tenants CSV ({sortedTenants.length})
          </button>
          <button
            onClick={() => downloadCsv(csvName('erp-recompute-runs'), recomputeRunsCsv(snapshot.recomputeRuns))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:text-white"
          >
            <History size={13} /> Run history CSV ({snapshot.recomputeRuns.length})
          </button>
          <button
            onClick={() => downloadCsv(csvName('erp-audit'), auditEventsCsv(filtered))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:text-white"
          >
            <FileSpreadsheet size={13} /> Trail CSV ({filtered.length})
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:text-white"
          >
            <Printer size={13} /> Print
          </button>
        </div>
      </div>

      {tab === 'integrity' && (
        <div id="ss-audit-area" className="space-y-5">
          {/* Verdict */}
          <section
            className={`rounded-2xl border p-5 ${
              issueCount === 0 ? 'border-emerald-900/60 bg-emerald-950/20' : 'border-amber-900/60 bg-amber-950/20'
            }`}
          >
            <div className="flex items-start gap-3">
              {issueCount === 0 ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              ) : (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              )}
              <div>
                <h2 className="text-sm font-bold text-white">
                  {issueCount === 0
                    ? 'Both trails reconcile'
                    : `${issueCount} integrity ${issueCount === 1 ? 'finding' : 'findings'}`}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  {ledger.entries === 0 && stock.movements === 0 ? (
                    <>
                      The voucher-level and stock-balance checks had no readable rows to run over — migration{' '}
                      <span className="font-mono">038</span> keeps the ERP tables private to each tenant. The count{' '}
                      {issueCount === 1 ? 'above is' : 'above is'} from the aggregate instead:{' '}
                      {snapshot.erpAggregateFindings} signal{snapshot.erpAggregateFindings === 1 ? '' : 's'} across{' '}
                      {snapshot.erpIntegrity.length} tenant{snapshot.erpIntegrity.length === 1 ? '' : 's'}.
                    </>
                  ) : (
                    <>
                      {ledger.vouchers} voucher{ledger.vouchers === 1 ? '' : 's'} from {ledger.entries} ledger row
                      {ledger.entries === 1 ? '' : 's'} (Dr {inr(ledger.debitInr)} / Cr {inr(ledger.creditInr)}), and{' '}
                      {stock.movements} stock movement{stock.movements === 1 ? '' : 's'} across {stock.items} item
                      {stock.items === 1 ? '' : 's'}.
                    </>
                  )}
                  {ledger.partialVouchers > 0 && (
                    <span className="text-slate-400">
                      {' '}
                      {ledger.partialVouchers} voucher{ledger.partialVouchers === 1 ? '' : 's'} could not be read whole
                      and {ledger.partialVouchers === 1 ? 'was' : 'were'} deliberately not judged.
                    </span>
                  )}
                  {!stock.itemQuantityChecked && (
                    <span className="text-slate-400"> The item-vs-trail comparison was skipped because the movement window was cut.</span>
                  )}
                </p>
              </div>
            </div>
          </section>

          {/* ERP integrity — the desk's whole ERP view since migration 038. */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <ShieldCheck size={15} className="text-ss-orange" /> ERP integrity — per tenant, counts only
              </h3>
              <span className="text-[11px] text-slate-500">
                {snapshot.erpIntegrityAvailable
                  ? `${snapshot.erpIntegrity.length} tenant${snapshot.erpIntegrity.length === 1 ? '' : 's'}`
                  : 'not readable'}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Migration <span className="font-mono">038</span> made each tenant&apos;s ledger, stock, movements and
              documents private to that tenant, so this desk no longer reads those rows. What it reads is{' '}
              <span className="font-mono">staff_erp_integrity()</span>: row counts plus three integrity signals per
              tenant. A count cannot name a party, an amount or a GSTIN — which is the point.
            </p>
            {!snapshot.erpIntegrityAvailable ? (
              <p className="mt-3 flex items-start gap-2 text-xs text-amber-300">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <span>The aggregate could not be read — treat every ERP figure on this page as unknown.</span>
              </p>
            ) : snapshot.erpIntegrity.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">No tenants exist yet, so there is nothing to aggregate.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-400">
                    <tr className="border-b border-slate-800">
                      <th className="py-2 pr-3 font-semibold">Tenant</th>
                      <th className="py-2 pr-3 text-right font-semibold">Ledger</th>
                      <th className="py-2 pr-3 text-right font-semibold">Stock items</th>
                      <th className="py-2 pr-3 text-right font-semibold">Movements</th>
                      <th className="py-2 pr-3 text-right font-semibold">Documents</th>
                      <th className="py-2 pr-3 text-right font-semibold">Status events</th>
                      <th className="py-2 pr-3 text-right font-semibold">Negative stock</th>
                      <th className="py-2 pr-3 text-right font-semibold">Ledger w/o doc</th>
                      <th className="py-2 pr-3 text-right font-semibold">Status gaps</th>
                      <th className="py-2 font-semibold">Latest activity</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-300">
                    {snapshot.erpIntegrity.map((r) => {
                      const flagged =
                        r.negativeStockItems + r.ledgerRowsWithoutDocument + r.documentsWithoutStatusEvent;
                      return (
                        <tr
                          key={r.merchantId}
                          className={`border-b border-slate-800/60 ${flagged > 0 ? 'text-amber-200' : ''}`}
                        >
                          <td className="py-2 pr-3 font-mono text-slate-400">{r.merchantId}</td>
                          <td className="py-2 pr-3 text-right font-mono">{r.ledgerEntries}</td>
                          <td className="py-2 pr-3 text-right font-mono">{r.stockItems}</td>
                          <td className="py-2 pr-3 text-right font-mono">{r.stockMovements}</td>
                          <td className="py-2 pr-3 text-right font-mono">{r.documents}</td>
                          <td className="py-2 pr-3 text-right font-mono">{r.documentStatusEvents}</td>
                          <td className="py-2 pr-3 text-right font-mono">{r.negativeStockItems}</td>
                          <td className="py-2 pr-3 text-right font-mono">{r.ledgerRowsWithoutDocument}</td>
                          <td className="py-2 pr-3 text-right font-mono">{r.documentsWithoutStatusEvent}</td>
                          <td className="py-2 font-mono text-slate-400">
                            {r.latestActivityAt ? String(r.latestActivityAt).slice(0, 19).replace('T', ' ') : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Ledger */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <Scale size={15} className="text-ss-orange" /> Ledger — debits must equal credits
              </h3>
              <button
                onClick={() => downloadCsv(csvName('erp-ledger-issues'), ledgerIssuesCsv(ledger.issues))}
                className="ss-no-print inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:text-white"
              >
                <Download size={12} /> CSV
              </button>
            </div>
            {ledger.issues.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                {ledger.entries === 0
                  ? 'No ledger rows are readable by this desk (migration 038 keeps them tenant-private), so there is nothing to check voucher by voucher. The ERP integrity panel above carries the check that is possible.'
                  : 'Every voucher in view balances, each row carries exactly one side, and none is empty.'}
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-400">
                    <tr className="border-b border-slate-800">
                      <th className="py-2 pr-3 font-semibold">Finding</th>
                      <th className="py-2 pr-3 font-semibold">Voucher</th>
                      <th className="py-2 pr-3 font-semibold">Tenant</th>
                      <th className="py-2 pr-3 text-right font-semibold">Debit</th>
                      <th className="py-2 pr-3 text-right font-semibold">Credit</th>
                      <th className="py-2 pr-3 text-right font-semibold">Out by</th>
                      <th className="py-2 font-semibold">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-300">
                    {ledger.issues.map((i, idx) => (
                      <tr key={`${i.kind}-${i.voucherRef}-${idx}`} className="border-b border-slate-800/60">
                        <td className="py-2 pr-3 whitespace-nowrap text-amber-300">{ISSUE_KIND_LABEL[i.kind] ?? i.kind}</td>
                        <td className="py-2 pr-3 font-mono">{i.voucherType} {i.voucherRef}</td>
                        <td className="py-2 pr-3 font-mono text-slate-400">{i.merchantId}</td>
                        <td className="py-2 pr-3 text-right font-mono">{inr(i.debitInr)}</td>
                        <td className="py-2 pr-3 text-right font-mono">{inr(i.creditInr)}</td>
                        <td className="py-2 pr-3 text-right font-mono text-amber-300">{inr(i.differenceInr)}</td>
                        <td className="py-2 text-slate-400">{i.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Stock */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <Waves size={15} className="text-ss-orange" /> Stock — every balance must follow the one before it
              </h3>
              <button
                onClick={() => downloadCsv(csvName('erp-stock-issues'), stockIssuesCsv(stock.issues))}
                className="ss-no-print inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:text-white"
              >
                <Download size={12} /> CSV
              </button>
            </div>
            {stock.issues.length === 0 ? (
              <p className={`mt-3 text-xs ${stock.movements === 0 ? 'text-slate-400' : 'text-emerald-400'}`}>
                {stock.movements === 0
                  ? 'No stock movements are readable by this desk (migration 038 keeps them tenant-private), so there is nothing to follow. The ERP integrity panel above reports the aggregate stock signals instead.'
                  : 'Every movement in view follows its predecessor, its type matches its sign, and each item agrees with its own on-hand quantity.'}
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-400">
                    <tr className="border-b border-slate-800">
                      <th className="py-2 pr-3 font-semibold">Finding</th>
                      <th className="py-2 pr-3 font-semibold">Item</th>
                      <th className="py-2 pr-3 font-semibold">Movement</th>
                      <th className="py-2 pr-3 text-right font-semibold">Expected</th>
                      <th className="py-2 pr-3 text-right font-semibold">Actual</th>
                      <th className="py-2 font-semibold">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-300">
                    {stock.issues.map((i, idx) => (
                      <tr key={`${i.kind}-${i.sku}-${i.movementId ?? idx}`} className="border-b border-slate-800/60">
                        <td className="py-2 pr-3 whitespace-nowrap text-amber-300">{ISSUE_KIND_LABEL[i.kind] ?? i.kind}</td>
                        <td className="py-2 pr-3 font-mono">{i.sku}</td>
                        <td className="py-2 pr-3 font-mono text-slate-400">{i.movementId ?? '—'}</td>
                        <td className="py-2 pr-3 text-right font-mono">{i.expected}</td>
                        <td className="py-2 pr-3 text-right font-mono">{i.actual}</td>
                        <td className="py-2 text-slate-400">{i.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Counts actually read */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h3 className="text-sm font-bold text-white">What was actually read</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  // The first three are whole-table counts from the aggregate, not
                  // windowed rows — the desk cannot read those tables directly.
                  ['Ledger rows (aggregate)', snapshot.counts.ledgerEntries, false],
                  ['Stock movements (aggregate)', snapshot.counts.stockMovements, false],
                  ['Document status events (aggregate)', snapshot.counts.documentEvents, false],
                  ['Order status events', snapshot.counts.orderEvents, snapshot.truncated.orderEvents],
                  ['Moderation actions', snapshot.counts.moderationActions, false],
                  ['Orders', snapshot.counts.orders, false],
                  ['Stock items (aggregate)', snapshot.counts.stockItems, false],
                ] as const
              ).map(([label, count, cut]) => (
                <div key={label} className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-slate-500">{label}</p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-200">
                    {count}
                    {cut && <span className="ml-2 text-[10px] font-normal text-amber-400">window cut</span>}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'tenants' && (
        <div id="ss-audit-area" className="space-y-4">
          {/* Desk-level totals across the tenants below. */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ['Tenants in view', String(snapshot.tenantTotals.tenants), `${snapshot.tenantTotals.flagged} flagged`],
                ['Document value', inr(snapshot.tenantTotals.documentValueInr), `${snapshot.tenantTotals.documents} documents · taxable ${inr(snapshot.tenantTotals.taxableInr)}`],
                ['Stock value', inr(snapshot.tenantTotals.stockValueInr), `${snapshot.counts.stockItems} items · ${snapshot.counts.stockMovements} movements`],
                ['Ledger & findings', String(snapshot.tenantTotals.ledgerEntries), `${snapshot.tenantTotals.findings} finding${snapshot.tenantTotals.findings === 1 ? '' : 's'} across the roll-up`],
              ] as const
            ).map(([label, value, sub]) => (
              <div key={label} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <p className="text-[10px] uppercase tracking-wide text-slate-500">{label}</p>
                <p className="mt-1 font-mono text-xl font-bold text-slate-100">{value}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-4">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Building2 size={15} className="text-ss-orange" /> One row per tenant
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                  Derived from exactly the rows the other tabs read, with the same in-balance definition — so a tenant
                  flagged here is flagged on the Integrity tab too. Click a row to open its trail.
                  {snapshot.tenantTotals.tenants === 0 && ' No tenants in view — see the note at the top of the page.'}
                </p>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-400">
                Sort
                <select
                  value={tenantSort}
                  onChange={(e) => setTenantSort(e.target.value as typeof tenantSort)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
                >
                  <option value="value">Document value</option>
                  <option value="documents">Document count</option>
                  <option value="findings">Findings first</option>
                  <option value="stock">Stock value</option>
                  <option value="recent">Most recent activity</option>
                  <option value="name">Name</option>
                </select>
              </label>
            </div>

            {sortedTenants.length === 0 ? (
              <p className="p-5 text-xs text-slate-400">No tenants to show.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-400">
                    <tr className="border-b border-slate-800">
                      <th className="py-2 pl-4 pr-3 font-semibold">Tenant</th>
                      <th className="py-2 pr-3 text-right font-semibold">Documents</th>
                      <th className="py-2 pr-3 text-right font-semibold">Doc value</th>
                      <th className="py-2 pr-3 text-right font-semibold">Stock</th>
                      <th className="py-2 pr-3 text-right font-semibold">Ledger</th>
                      <th className="py-2 pr-3 text-right font-semibold">Imbalance</th>
                      <th className="py-2 pr-3 font-semibold">Findings</th>
                      <th className="py-2 pr-3 font-semibold">Last activity</th>
                      <th className="py-2 pr-4 font-semibold" />
                    </tr>
                  </thead>
                  <tbody className="text-slate-300">
                    {sortedTenants.map((t: TenantRollup) => (
                      <tr
                        key={t.merchantId}
                        onClick={() => drillInto(t.merchantId)}
                        className={`cursor-pointer border-b border-slate-800/60 hover:bg-slate-800/40 ${t.flagged ? 'bg-amber-950/20' : ''}`}
                      >
                        <td className="py-2 pl-4 pr-3">
                          <div className="flex items-center gap-2">
                            {t.flagged && <AlertTriangle size={12} className="shrink-0 text-amber-400" />}
                            <span className="font-semibold text-slate-200">{t.merchantName ?? t.merchantId}</span>
                            {t.flagged && (
                              <span className="rounded-md border border-amber-800/60 bg-amber-950/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                flagged
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-slate-500">{t.merchantId}</span>
                          {Object.keys(t.documents.byType).length > 0 && (
                            <span className="ml-2 text-[10px] text-slate-500">
                              {Object.entries(t.documents.byType)
                                .map(([k, v]) => `${k}:${v}`)
                                .join(' · ')}
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono">{t.documents.count}</td>
                        <td className="py-2 pr-3 text-right font-mono">{inr(t.documents.totalInr)}</td>
                        <td className="py-2 pr-3 text-right font-mono">
                          {t.stock.items}
                          <span className="block text-[10px] text-slate-500">{inr(t.stock.valueInr)}</span>
                        </td>
                        <td className="py-2 pr-3 text-right font-mono">{t.ledger.entries}</td>
                        <td className={`py-2 pr-3 text-right font-mono ${Math.abs(t.ledger.imbalanceInr) > 0.004 ? 'text-amber-300' : 'text-slate-500'}`}>
                          {inr(t.ledger.imbalanceInr)}
                        </td>
                        <td className="py-2 pr-3">
                          {t.findings.total === 0 ? (
                            <span className="text-emerald-400">none</span>
                          ) : (
                            <span className="text-amber-300">
                              {t.findings.total}
                              <span className="block text-[10px] text-slate-500">
                                {[...t.findings.ledger, ...t.findings.stock]
                                  .map((i) => ISSUE_KIND_LABEL[i.kind] ?? i.kind)
                                  .join(' · ')}
                              </span>
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap font-mono text-slate-400">
                          {t.lastActivityAt ? when(t.lastActivityAt) : '—'}
                        </td>
                        <td className="py-2 pr-4 text-right">
                          <span className="text-[11px] font-bold text-ss-orange">Trail →</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500">
            Marketplace order-status events are <strong className="text-slate-400">not</strong> attributed to a tenant —
            an order carries no merchant id — so they appear only on the Audit trail tab. Stock value is quantity ×
            average cost, and document value is the sum of grand totals (taxable = subtotal + freight + loading −
            discount), both indicative working figures rather than a filed return.
          </p>
        </div>
      )}

      {tab === 'recompute' && (
        <div id="ss-audit-area" className="space-y-4">
          {/* Summary across the runs in view. */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                [
                  'Runs recorded',
                  String(snapshot.recomputeRunTotals.runs),
                  `${snapshot.recomputeRunTotals.manual} manual · ${snapshot.recomputeRunTotals.scheduled} scheduled` +
                    (snapshot.recomputeRunTotals.unfinished > 0 ? ` · ${snapshot.recomputeRunTotals.unfinished} unfinished` : ''),
                ],
                [
                  'Suppliers re-scored',
                  String(snapshot.recomputeRunTotals.suppliersUpdated),
                  'summed across the runs in view',
                ],
                [
                  'Badges awarded',
                  String(snapshot.recomputeRunTotals.badgesWritten),
                  `${snapshot.recomputeRunTotals.badgesRevoked} revoked · ${snapshot.recomputeRunTotals.badgesRestored} restored`,
                ],
                [
                  'Most recent run',
                  snapshot.recomputeRunTotals.latestAt ? when(snapshot.recomputeRunTotals.latestAt) : '—',
                  snapshot.recomputeRunTotals.earliestAt ? `history starts ${when(snapshot.recomputeRunTotals.earliestAt)}` : 'nothing recorded yet',
                ],
              ] as const
            ).map(([label, value, sub]) => (
              <div key={label} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                <p className="text-[10px] uppercase tracking-wide text-slate-500">{label}</p>
                <p className="mt-1 font-mono text-xl font-bold text-slate-100">{value}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-4">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <History size={15} className="text-ss-orange" /> Trust recompute run history
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                  Written by the recompute itself (migration <span className="font-mono">024</span>) and read here only — the
                  desk has no write path to it. Append-only, so a run is never edited or removed; the four counts are what
                  that run changed. Runs are not tenant-scoped: one recompute sweeps every supplier.
                </p>
              </div>
            </div>

            {!snapshot.recomputeLogAvailable ? (
              <p className="p-5 text-xs text-slate-400">
                The run history is not readable — migration <span className="font-mono">024</span> (
                <span className="font-mono">trust_recompute_runs</span>) may not be applied. Until it is, a recompute leaves
                only the score row&apos;s timestamp, with no record of who ran it or what it changed.
              </p>
            ) : snapshot.recomputeRuns.length === 0 ? (
              <p className="p-5 text-xs text-slate-400">
                No runs recorded yet. Press <span className="text-slate-300">Recompute trust scores</span> on the moderation
                desk and the run will appear here with what it changed.
              </p>
            ) : (
              <div className="max-h-[60vh] overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-900 text-slate-400">
                    <tr className="border-b border-slate-800">
                      <th className="py-2 pl-4 pr-3 font-semibold">Started</th>
                      <th className="py-2 pr-3 font-semibold">Finished</th>
                      <th className="py-2 pr-3 font-semibold">Actor</th>
                      <th className="py-2 pr-3 font-semibold">Source</th>
                      <th className="py-2 pr-3 text-right font-semibold">Suppliers</th>
                      <th className="py-2 pr-3 text-right font-semibold">Awarded</th>
                      <th className="py-2 pr-3 text-right font-semibold">Revoked</th>
                      <th className="py-2 pr-4 text-right font-semibold">Restored</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-300">
                    {snapshot.recomputeRuns.map((r: RecomputeRunRow) => (
                      <tr key={r.id} className="border-b border-slate-800/60">
                        <td className="py-2 pl-4 pr-3 whitespace-nowrap font-mono">{when(r.started_at)}</td>
                        <td className="py-2 pr-3 whitespace-nowrap font-mono text-slate-400">
                          {r.finished_at ? when(r.finished_at) : <span className="text-amber-300">not finished</span>}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap font-mono text-slate-400">
                          {r.actor ? `${r.actor.slice(0, 8)}…` : 'system'}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <span className="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                            {r.source}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-right font-mono">{r.suppliers_updated ?? 0}</td>
                        <td className="py-2 pr-3 text-right font-mono">{r.badges_written ?? 0}</td>
                        <td className="py-2 pr-3 text-right font-mono text-amber-300">{r.badges_revoked ?? 0}</td>
                        <td className="py-2 pr-4 text-right font-mono text-emerald-300">{r.badges_restored ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'trail' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-[220px] flex-1">
                <span className="text-[10px] uppercase tracking-wide text-slate-500">Search — every term must match</span>
                <span className="mt-1 flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3">
                  <Search size={13} className="text-slate-500" />
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="doc number, order ref, SKU, voucher, party, actor, amount…"
                    className="w-full bg-transparent py-2 text-xs text-slate-200 outline-none placeholder:text-slate-600"
                  />
                </span>
              </label>
              <label>
                <span className="text-[10px] uppercase tracking-wide text-slate-500">Trail</span>
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value as AuditSource | 'all')}
                  className="mt-1 block rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
                >
                  <option value="all">All five trails</option>
                  {AUDIT_SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {SOURCE_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="text-[10px] uppercase tracking-wide text-slate-500">Tenant</span>
                <select
                  value={merchantId}
                  onChange={(e) => setMerchantId(e.target.value)}
                  className="mt-1 block max-w-[200px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
                >
                  <option value="">All tenants</option>
                  {snapshot.merchants.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="text-[10px] uppercase tracking-wide text-slate-500">From</span>
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="mt-1 block rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
                />
              </label>
              <label>
                <span className="text-[10px] uppercase tracking-wide text-slate-500">To</span>
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="mt-1 block rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
                />
              </label>
              <label className="flex items-center gap-2 pb-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={onlyIssues}
                  onChange={(e) => setOnlyIssues(e.target.checked)}
                  className="h-3.5 w-3.5"
                />
                Only flagged rows
              </label>
              <button
                onClick={() => {
                  setQ('');
                  setSource('all');
                  setMerchantId('');
                  setFrom('');
                  setTo('');
                  setOnlyIssues(false);
                }}
                className="mb-1 rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:text-white"
              >
                Clear
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              {filtered.length} of {snapshot.totals.total} events in view
              {onlyIssues && ' — narrowed to the rows an integrity finding points at'}.
            </p>
          </div>

          {/* The trail */}
          <div id="ss-audit-area" className="rounded-2xl border border-slate-800 bg-slate-900/60">
            {filtered.length === 0 ? (
              <p className="p-5 text-xs text-slate-400">Nothing matches. Clear a filter, or widen the date range.</p>
            ) : (
              <div className="max-h-[60vh] overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-900 text-slate-400">
                    <tr className="border-b border-slate-800">
                      <th className="py-2 pl-4 pr-3 font-semibold">When</th>
                      <th className="py-2 pr-3 font-semibold">Trail</th>
                      <th className="py-2 pr-3 font-semibold">Tenant</th>
                      <th className="py-2 pr-3 font-semibold">Actor</th>
                      <th className="py-2 pr-3 font-semibold">Entity</th>
                      <th className="py-2 pr-3 font-semibold">Change</th>
                      <th className="py-2 pr-3 text-right font-semibold">Amount</th>
                      <th className="py-2 pr-4 font-semibold">What happened</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-300">
                    {filtered.map((e: AuditEvent) => {
                      const flagged = issueKeys.has(e.key);
                      return (
                        <tr
                          key={e.key}
                          className={`border-b border-slate-800/60 ${flagged ? 'bg-amber-950/20' : ''}`}
                        >
                          <td className="py-2 pl-4 pr-3 whitespace-nowrap font-mono text-slate-400">{when(e.at)}</td>
                          <td className="py-2 pr-3 whitespace-nowrap text-slate-400">{SOURCE_LABELS[e.source]}</td>
                          <td className="py-2 pr-3 whitespace-nowrap">{e.merchantName ?? '—'}</td>
                          <td className="py-2 pr-3 whitespace-nowrap font-mono text-slate-400">{e.actorLabel ?? '—'}</td>
                          <td className="py-2 pr-3 whitespace-nowrap font-mono">{e.entityLabel}</td>
                          <td className="py-2 pr-3 whitespace-nowrap">
                            <span className="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                              {e.action}
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-right font-mono">{inr(e.amountInr)}</td>
                          <td className="py-2 pr-4">
                            {flagged && <AlertTriangle size={12} className="mr-1 inline text-amber-400" />}
                            {e.summary}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
