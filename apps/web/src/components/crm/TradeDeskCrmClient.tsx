'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  BadgeIndianRupee,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Package,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  ShoppingCart,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { buildWhatsAppUrl, getMoneyConfirmWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';
import { nextDocumentStatuses, type DocumentStatus } from '@/lib/docStatus';
import { buildAgeingFromView } from '@/lib/ageingMath';
import CaExportPanel from '@/components/crm/CaExportPanel';
import type { AgeingViewRow, ReceivableAgeing } from '@/types/ageing';
import {
  COST_BASIS_LABEL,
  PAYMENT_STATE_LABEL,
  RECEIPT_STATE_LABEL,
  SALES_DOC_TYPES,
  type MarginRow,
  type PurchaseRegisterRow,
  type SalesRegisterRow,
} from '@/types/register';
import {
  EMPTY_CRM_SNAPSHOT,
  addCustomer,
  addStockItem,
  addVendor,
  inviteMember,
  issueDocument,
  loadCrmSnapshot,
  loadDocument,
  loadMembers,
  loadPartyStatement,
  loadCreditorsAgeing,
  loadReceivablesAgeing,
  loadMarginByDocument,
  loadPurchaseRegister,
  loadSalesRegister,
  loadReports,
  loadStockDepth,
  loadStockItem,
  peekDocumentNumber,
  postAdjustmentNote,
  postPayment,
  postReceipt,
  postStockMovement,
  receivePurchaseOrder,
  removeMember,
  reverseStockMovement,
  updateDocumentStatus,
  updateMemberRole,
  updateMerchantSettings,
  type DeskReports,
  type DocumentDetail,
  type DocumentType,
  type ErpCustomer,
  type ErpDocument,
  type ErpMember,
  type ErpSnapshot,
  type ErpStockItem,
  type ErpVendor,
  type IssueDocumentResult,
  type MerchantRole,
  type MerchantSettingsInput,
  type PartyStatement,
  type ReceivePurchaseOrderInput,
  type StockDepth,
  type StockDepthRow,
  type StockItemDetail,
} from '@/services/crmService';

/** The roles the database accepts (`merchant_members_role_check`). */
const ROLES = ['owner', 'accountant', 'staff', 'viewer'] as const;

/**
 * Trade-desk ERP desk — Module 3.
 *
 * Five tabs, every one of them reading and writing through the caller's own
 * session: the tenant is resolved server-side from the session and the
 * `is_merchant_member()` policies scope every row, so nothing here can show (or
 * touch) another merchant's pipeline, khata, documents or stock. Nothing is
 * cached in the browser either, so signing out cannot leave data behind.
 *
 * The issue flow is deliberately three steps — party, lines, tax & type — and
 * its four effects (document, line items, stock deduction, balanced udhaar
 * voucher) are posted by `issueDocument` in that order.
 */

type TabKey = 'pipeline' | 'khata' | 'documents' | 'stock' | 'registers' | 'ageing' | 'reports' | 'ca_export' | 'settings';

const TABS: { key: TabKey; label: string; icon: typeof BookOpen }[] = [
  { key: 'pipeline', label: 'Pipeline', icon: ShoppingCart },
  { key: 'khata', label: 'Khata (udhaar)', icon: BookOpen },
  { key: 'documents', label: 'Documents', icon: ClipboardList },
  { key: 'stock', label: 'Stock', icon: Package },
  { key: 'registers', label: 'Registers', icon: BadgeIndianRupee },
  { key: 'ageing', label: 'Ageing', icon: Clock },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
  { key: 'ca_export', label: 'CA export', icon: FileSpreadsheet },
  { key: 'settings', label: 'Settings', icon: Settings2 },
];

const DOC_TYPES: { key: DocumentType; label: string; blurb: string }[] = [
  { key: 'TAX_INVOICE', label: 'Tax Invoice', blurb: 'GST bill — deducts stock and posts udhaar' },
  { key: 'CHALLAN', label: 'Delivery Challan', blurb: 'Goods out — deducts stock' },
  { key: 'PROFORMA', label: 'Proforma', blurb: 'Estimate only — no stock, no udhaar' },
  { key: 'PURCHASE_ORDER', label: 'Purchase Order', blurb: 'Raised on a vendor — no stock movement' },
];

const inr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const num = (v: string | number) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

interface DraftLine {
  key: string;
  stockItemId: string;
  description: string;
  hsn: string;
  quantity: string;
  uom: string;
  ratePerUnit: string;
  gstRatePct: string;
}

const emptyLine = (): DraftLine => ({
  key: Math.random().toString(36).slice(2),
  stockItemId: '',
  description: '',
  hsn: '',
  quantity: '',
  uom: 'MT',
  ratePerUnit: '',
  gstRatePct: '18',
});

export default function TradeDeskCrmClient({
  initialRfqs,
  isStaff = false,
}: {
  initialRfqs: unknown[];
  /** True for a verified staff session — the page renders the desk tools above. */
  isStaff?: boolean;
}) {
  const [snapshot, setSnapshot] = useState<ErpSnapshot>(EMPTY_CRM_SNAPSHOT);
  const [members, setMembers] = useState<ErpMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Deep links from the portal's private-ERP tiles arrive as `?tab=khata` etc.
  // Only a value that names a REAL tab is honoured; anything else falls back to
  // the default, so a hand-typed URL can never leave the desk on a blank tab.
  const searchParams = useSearchParams();
  const requestedTab = searchParams?.get('tab') ?? '';
  const initialTab: TabKey = TABS.some((entry) => entry.key === requestedTab)
    ? (requestedTab as TabKey)
    : 'pipeline';
  const [tab, setTab] = useState<TabKey>(initialTab);
  /** A stock item the low-stock worklist wants turned into a purchase order. */
  const [pendingPo, setPendingPo] = useState<{ item: StockDepthRow; quantity: number } | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await loadCrmSnapshot();
      setSnapshot(data);
      setError(null);
    } catch {
      setError('Could not load your trade desk. Please reload.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [data, team] = await Promise.all([loadCrmSnapshot(), loadMembers()]);
        if (!cancelled) {
          setSnapshot(data);
          setMembers(team);
        }
      } catch {
        if (!cancelled) setError('Could not load your trade desk. Please reload.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const merchant = snapshot.merchant;
  const khata = useMemo(
    () => snapshot.customers.filter((c) => Math.abs(c.pendingBalanceInr) > 0.004),
    [snapshot.customers]
  );
  const udhaarTotal = useMemo(
    () => snapshot.customers.reduce((s, c) => s + c.pendingBalanceInr, 0),
    [snapshot.customers]
  );
  const stockValue = useMemo(
    () => snapshot.stock.reduce((s, i) => s + i.quantity * i.avgCostPerUnit, 0),
    [snapshot.stock]
  );
  const billedTotal = useMemo(
    () =>
      snapshot.documents
        .filter((d) => d.docType === 'TAX_INVOICE' || d.docType === 'CHALLAN')
        .reduce((s, d) => s + d.grandTotalInr, 0),
    [snapshot.documents]
  );

  async function run<T>(
    label: string,
    fn: () => Promise<{ ok: boolean; error?: string; data?: T }>,
    after?: (data: T) => string
  ): Promise<T | null> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fn();
      if (!res.ok) {
        setError(res.error ?? `${label} failed.`);
        return null;
      }
      await refresh();
      if (after && res.data !== undefined) setNotice(after(res.data));
      return res.data ?? null;
    } catch {
      setError(`${label} failed. Please try again.`);
      return null;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-6 pb-16 pt-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-blue-300">
            <Building2 size={14} /> Trade Desk ERP
            {/* One component serves both audiences, so the role is stated here
                instead of being inferred from whichever panels render above it. */}
            {isStaff ? (
              <span className="inline-flex items-center rounded-full border border-blue-700 bg-blue-950/60 px-2 py-0.5 normal-case tracking-normal text-blue-300">
                Staff workspace
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 normal-case tracking-normal text-slate-300">
                Your tenant
              </span>
            )}
          </div>
          <h1 className="mt-1 text-xl font-bold text-white">
            {loading ? 'Loading your workspace…' : merchant?.legalName ?? 'No merchant yet'}
          </h1>
          {/* Identity line only once a tenant exists — never a row of empty
              fields, and a missing GSTIN is actionable rather than dead copy. */}
          {merchant && (
            <p className="mt-1 text-[11px] text-slate-400">
              {merchant.brandName ? `${merchant.brandName} · ` : ''}
              {merchant.gstin ? (
                <span className="font-mono">{merchant.gstin}</span>
              ) : (
                <>
                  <span className="text-amber-300">No GSTIN on file — </span>
                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className="text-blue-300 underline hover:text-blue-200"
                  >
                    add it in Settings
                  </button>
                </>
              )}
              {merchant.city ? ` · ${merchant.city}` : ''} · prefix{' '}
              <span className="font-mono">{merchant.invoicePrefix}</span> · GST {merchant.defaultGstPct}%
            </p>
          )}
          {!merchant && !loading && (
            <p className="mt-1 text-[11px] text-slate-400">
              No tenant yet — every row below is scoped to this account alone once it exists.
            </p>
          )}
        </div>
        <button
          onClick={() => void refresh()}
          disabled={busy || loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:border-slate-500 disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </header>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-800 bg-red-950/60 px-3 py-2.5 text-xs text-red-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-800 bg-emerald-950/50 px-3 py-2.5 text-xs text-emerald-300">
          <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> <span>{notice}</span>
        </div>
      )}

      <nav className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/50 p-1.5">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
              tab === key ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Icon size={13} /> {label}
          </button>
        ))}
      </nav>

      {tab === 'pipeline' && (
        <PipelineTab
          snapshot={snapshot}
          initialRfqs={initialRfqs}
          udhaarTotal={udhaarTotal}
          stockValue={stockValue}
          billedTotal={billedTotal}
        />
      )}

      {tab === 'khata' && (
        <KhataTab
          customers={snapshot.customers}
          khata={khata}
          vendors={snapshot.vendors}
          ledger={snapshot.ledger.slice(0, 60)}
          busy={busy}
          onAddCustomer={(input) =>
            run('Add party', () => addCustomer(input), (c) => `Party “${c.name}” added to your khata.`)
          }
          onReceipt={(input) =>
            run('Post receipt', () => postReceipt(input), (r) => {
              // Phase C — a receipt is money in: hand the desk a one-click
              // confirmation to forward on WhatsApp (+91 98830 51500).
              const name = snapshot.customers.find((c) => c.id === input.partyId)?.name ?? '';
              return `Receipt ${r.voucherRef} posted. Send confirmation: ${getMoneyConfirmWhatsAppUrl(
                {
                  label: 'Receipt received',
                  amountInr: input.amountInr,
                  voucherRef: r.voucherRef,
                  partyName: name,
                  direction: 'in',
                }
              )}`;
            })
          }
          onPayment={(input) =>
            run('Post payment', () => postPayment(input), (r) => {
              const name = snapshot.vendors.find((v) => v.id === input.partyId)?.name ?? '';
              return `Payment ${r.voucherRef} posted. Send confirmation: ${getMoneyConfirmWhatsAppUrl(
                {
                  label: 'Payment released',
                  amountInr: input.amountInr,
                  voucherRef: r.voucherRef,
                  partyName: name,
                  direction: 'out',
                }
              )}`;
            })
          }
          loadStatement={loadPartyStatement}
        />
      )}

      {tab === 'documents' && (
        <DocumentsTab
          documents={snapshot.documents}
          customers={snapshot.customers}
          vendors={snapshot.vendors}
          stock={snapshot.stock}
          merchant={merchant}
          defaultGstPct={merchant?.defaultGstPct ?? 18}
          busy={busy}
          onStatusChange={(input) =>
            run('Update status', () => updateDocumentStatus(input), (r) =>
              r.from === r.to ? `Already ${r.to}.` : `${r.from} → ${r.to}.`
            )
          }
          onPostNote={(input) =>
            run('Post note', () => postAdjustmentNote(input), (r) =>
              `${r.voucherRef} posted${r.notes.length ? ` — ${r.notes.join(' ')}` : ''}`
            )
          }
          onReceive={(input) =>
            run('Receive PO', () => receivePurchaseOrder(input), (r) => {
              const bits = [`received ${r.receiptValueInr > 0 ? inr(r.receiptValueInr) : 'stock'}`];
              if (r.received.length) bits.push(`${r.received.length} line(s) into stock`);
              if (r.ledgerPosted) bits.push(`${r.ledgerRef} voucher posted`);
              if (r.notes.length) bits.push(r.notes.join(' '));
              return bits.join(' · ');
            })
          }
          onIssue={(input) =>
            run('Issue document', () => issueDocument(input), (r: IssueDocumentResult) => {
              const bits = [`${r.document.docNumber} issued at ${inr(r.document.grandTotalInr)}`];
              if (r.stockMovements.length) {
                bits.push(
                  `stock deducted: ${r.stockMovements.map((m) => `${m.sku || m.stockItemId} → ${m.balanceAfter ?? '?'}`).join(', ')}`
                );
              }
              if (r.ledgerPosted) bits.push(`${r.ledgerPosted}-line udhaar voucher posted`);
              return bits.join(' · ');
            })
          }
          peekNumber={peekDocumentNumber}
          prefill={pendingPo}
          onPrefillConsumed={() => setPendingPo(null)}
        />
      )}

      {tab === 'stock' && (
        <StockTab
          stock={snapshot.stock}
          busy={busy}
          refreshKey={snapshot.stock.reduce((s, i) => s + i.quantity, 0)}
          onAdd={(input) => run('Add stock item', () => addStockItem(input), (s) => `${s.sku} added.`)}
          onMove={(input) =>
            run('Post movement', () => postStockMovement(input), (r) => `Movement posted — balance now ${r.balanceAfter}.`)
          }
          onReverse={(input) =>
            run('Reverse movement', () => reverseStockMovement(input), (r) =>
              `Correction posted (${r.quantityDelta > 0 ? '+' : ''}${r.quantityDelta}) — balance now ${r.balanceAfter}.`
            )
          }
          onRaisePo={(item) => {
            setPendingPo({ item, quantity: item.shortfallQty > 0 ? item.shortfallQty : 1 });
            setTab('documents');
          }}
        />
      )}

      {tab === 'registers' && <RegistersTab />}
      {tab === 'ca_export' && <CaExportPanel />}
      {tab === 'ageing' && <AgeingTab />}
      {tab === 'reports' && <ReportsTab />}

      {tab === 'settings' && (
        <SettingsTab
          merchant={merchant}
          members={members}
          vendors={snapshot.vendors}
          busy={busy}
          onAddVendor={(input) => run('Add vendor', () => addVendor(input), (v) => `${v.name} added as a vendor.`)}
          onSaveSettings={(input) =>
            run('Save settings', () => updateMerchantSettings(input), (m) => `Saved. Documents will use prefix ${m.invoicePrefix}.`)
          }
          onInvite={(input) =>
            run('Invite teammate', () => inviteMember(input), (r) => {
              switch (r.status) {
                case 'added':
                  return 'Teammate added to your tenant.';
                case 'already_member':
                  return 'That account is already in your team.';
                case 'no_account':
                  return 'No Steelsetu account uses that email yet — ask them to sign up first, then invite again.';
                case 'not_owner':
                  return 'Only the merchant owner can invite teammates.';
                case 'invalid_email':
                  return 'That email address does not look right.';
                default:
                  return 'Invite could not be completed.';
              }
            })
          }
          onRoleChange={(input) =>
            run('Change role', () => updateMemberRole(input), () => `Role updated to ${input.role}.`)
          }
          onRemove={(input) => run('Remove member', () => removeMember(input), () => 'Removed from your tenant.')}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ pipeline */

function PipelineTab({
  snapshot,
  initialRfqs,
  udhaarTotal,
  stockValue,
  billedTotal,
}: {
  snapshot: ErpSnapshot;
  initialRfqs: unknown[];
  udhaarTotal: number;
  stockValue: number;
  billedTotal: number;
}) {
  const kpis = [
    { label: 'RFQs in desk', value: String(initialRfqs.length), icon: FileText },
    { label: 'Parties', value: String(snapshot.customers.length), icon: Users },
    { label: 'Vendors', value: String(snapshot.vendors.length), icon: Truck },
    { label: 'Documents', value: String(snapshot.documents.length), icon: ClipboardList },
    { label: 'Udhaar outstanding', value: inr(udhaarTotal), icon: BadgeIndianRupee },
    { label: 'Stock value', value: inr(stockValue), icon: Package },
    { label: 'Billed (inv + challan)', value: inr(billedTotal), icon: ShoppingCart },
  ];

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
              <div className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                <Icon size={13} className="text-blue-400" /> {k.label}
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-white">{k.value}</div>
            </div>
          );
        })}
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="text-sm font-bold text-white">Recent documents</h2>
        {snapshot.documents.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No documents yet. Open the <span className="text-slate-300">Documents</span> tab and issue your first bill or
            challan in three steps.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-800/70">
            {snapshot.documents.slice(0, 8).map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <span className="font-mono text-slate-300">{d.docNumber}</span>
                <span className="text-slate-400">{d.partyName ?? '—'}</span>
                <span className="rounded-full border border-slate-700 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                  {d.docType}
                </span>
                <span className="font-mono text-slate-200">{inr(d.grandTotalInr)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-[10px] text-slate-500">
        Stock only moves by posting a movement, and the udhaar khata is append-only double entry — a correction is a new
        opposite entry, never an edit.
      </p>
    </div>
  );
}

/* --------------------------------------------------------------------- khata */

function KhataTab({
  customers,
  khata,
  vendors,
  ledger,
  busy,
  onAddCustomer,
  onReceipt,
  onPayment,
  loadStatement,
}: {
  customers: ErpCustomer[];
  khata: ErpCustomer[];
  vendors: ErpVendor[];
  ledger: ErpSnapshot['ledger'];
  busy: boolean;
  onAddCustomer: (input: {
    name: string;
    companyName?: string;
    gstin?: string;
    phone?: string;
    city?: string;
  }) => Promise<unknown>;
  onReceipt: (input: {
    partyId: string;
    amountInr: number;
    mode: 'cash' | 'bank';
    reference?: string;
  }) => Promise<unknown>;
  onPayment: (input: {
    partyId: string;
    amountInr: number;
    mode: 'cash' | 'bank';
    reference?: string;
  }) => Promise<unknown>;
  loadStatement: (partyId: string) => Promise<PartyStatement | null>;
}) {
  const [form, setForm] = useState({ name: '', companyName: '', gstin: '', phone: '', city: '' });
  const [voucher, setVoucher] = useState({
    direction: 'receipt' as 'receipt' | 'payment',
    partyId: '',
    amount: '',
    mode: 'bank' as 'cash' | 'bank',
    reference: '',
  });
  const [statement, setStatement] = useState<PartyStatement | null>(null);
  const [statementFor, setStatementFor] = useState('');
  const [statementBusy, setStatementBusy] = useState(false);

  async function openStatement(partyId: string) {
    setStatementFor(partyId);
    if (!partyId) {
      setStatement(null);
      return;
    }
    setStatementBusy(true);
    try {
      setStatement(await loadStatement(partyId));
    } finally {
      setStatementBusy(false);
    }
  }

  const voucherParties = voucher.direction === 'receipt' ? customers : vendors;

  return (
    <div className="space-y-6">
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="text-sm font-bold text-white">Customer khata (they owe you)</h2>
          {khata.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No outstanding balance with any party yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-800/70">
              {khata.map((c) => {
                const overLimit = c.creditLimitInr > 0 && c.pendingBalanceInr > c.creditLimitInr;
                return (
                  <li key={c.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300">
                        {c.name}
                        {c.companyName ? <span className="text-slate-500"> · {c.companyName}</span> : null}
                      </span>
                      <span className={`font-mono ${c.pendingBalanceInr > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
                        {inr(c.pendingBalanceInr)}
                      </span>
                    </div>
                    {overLimit && (
                      <p className="mt-1 flex items-center gap-1 text-[10px] font-medium text-red-400">
                        <AlertTriangle size={10} /> Over credit limit of {inr(c.creditLimitInr)} by{' '}
                        {inr(c.pendingBalanceInr - c.creditLimitInr)}
                      </p>
                    )}
                    {c.creditLimitInr <= 0 && (
                      <p className="mt-1 text-[10px] text-slate-500">No credit limit set</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="text-sm font-bold text-white">Vendor dues (you owe them)</h2>
          {vendors.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No vendors yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-800/70">
              {vendors.map((v) => (
                <li key={v.id} className="flex items-center justify-between py-2.5 text-xs">
                  <span className="text-slate-300">
                    {v.name}
                    {v.millName ? <span className="text-slate-500"> · {v.millName}</span> : null}
                  </span>
                  <span className="font-mono text-slate-300">{inr(v.duesOwedInr)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <Plus size={14} className="text-blue-400" /> Add a party
        </h2>
        <form
          className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!form.name.trim() || busy) return;
            await onAddCustomer(form);
            setForm({ name: '', companyName: '', gstin: '', phone: '', city: '' });
          }}
        >
          <Field label="Name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} placeholder="e.g. Amit Kumar" />
          <Field
            label="Company"
            value={form.companyName}
            onChange={(v) => setForm({ ...form, companyName: v })}
            placeholder="e.g. Apex Infra"
          />
          <Field label="GSTIN" value={form.gstin} onChange={(v) => setForm({ ...form, gstin: v })} placeholder="15 characters" />
          <Field label="Phone" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} placeholder="+91 …" />
          <Field label="City" value={form.city} onChange={(v) => setForm({ ...form, city: v })} placeholder="e.g. Durgapur" />
          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy || !form.name.trim()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Save party
            </button>
          </div>
        </form>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-white">
            <BadgeIndianRupee size={14} className="text-emerald-400" /> Receipt / payment voucher
          </h2>
          <p className="mt-1 text-[10px] text-slate-500">
            Each voucher is a balanced double entry appended to the ledger — nothing is ever overwritten.
          </p>
          <form
            className="mt-3 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!voucher.partyId || num(voucher.amount) <= 0 || busy) return;
              const payload = {
                partyId: voucher.partyId,
                amountInr: num(voucher.amount),
                mode: voucher.mode,
                reference: voucher.reference || undefined,
              };
              await (voucher.direction === 'receipt' ? onReceipt(payload) : onPayment(payload));
              setVoucher({ ...voucher, partyId: '', amount: '', reference: '' });
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs">
                <span className="mb-1 block text-slate-400">Direction</span>
                <select
                  value={voucher.direction}
                  onChange={(e) =>
                    setVoucher({ ...voucher, direction: e.target.value as 'receipt' | 'payment', partyId: '' })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-blue-500"
                >
                  <option value="receipt">Receipt — money in from a customer</option>
                  <option value="payment">Payment — money out to a vendor</option>
                </select>
              </label>
              <label className="text-xs">
                <span className="mb-1 block text-slate-400">Party</span>
                <select
                  value={voucher.partyId}
                  onChange={(e) => setVoucher({ ...voucher, partyId: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-blue-500"
                >
                  <option value="">— pick a party —</option>
                  {voucherParties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                label="Amount ₹"
                value={voucher.amount}
                onChange={(v) => setVoucher({ ...voucher, amount: v })}
                numeric
              />
              <label className="text-xs">
                <span className="mb-1 block text-slate-400">Money moved</span>
                <select
                  value={voucher.mode}
                  onChange={(e) => setVoucher({ ...voucher, mode: e.target.value as 'cash' | 'bank' })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-blue-500"
                >
                  <option value="bank">Bank</option>
                  <option value="cash">Cash in hand</option>
                </select>
              </label>
              <Field
                label="Reference (optional)"
                value={voucher.reference}
                onChange={(v) => setVoucher({ ...voucher, reference: v })}
                placeholder="e.g. UTR / cheque no."
                className="sm:col-span-2"
              />
            </div>
            <button
              type="submit"
              disabled={busy || !voucher.partyId || num(voucher.amount) <= 0}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
              {voucher.direction === 'receipt' ? 'Post receipt' : 'Post payment'}
            </button>
          </form>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="text-sm font-bold text-white">Party statement</h2>
          <label className="mt-3 block text-xs">
            <span className="mb-1 block text-slate-400">Customer or vendor</span>
            <select
              value={statementFor}
              onChange={(e) => void openStatement(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-blue-500"
            >
              <option value="">— pick a party —</option>
              <optgroup label="Customers">
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Vendors">
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>

          {statementBusy && <Loader2 size={14} className="mt-3 animate-spin text-slate-500" />}

          {statement && !statementBusy && (
            <div className="mt-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-300">{statement.partyName ?? 'Party'}</span>
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsv(
                        `steelsetu-statement-${(statement.partyName ?? 'party').replace(/[^A-Za-z0-9]+/g, '-')}.csv`,
                        [
                          ['Date', 'Voucher', 'Ref', 'Narration', 'Debit', 'Credit', 'Balance'],
                          ['', '', '', 'Opening', '', '', statement.openingBalanceInr],
                          ...statement.rows.map((r) => [
                            r.entryDate,
                            r.voucherType,
                            r.voucherRef,
                            r.narration,
                            r.debitInr,
                            r.creditInr,
                            r.balanceInr,
                          ]),
                          ['', '', '', 'Closing', '', '', statement.closingBalanceInr],
                        ]
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800"
                  >
                    <Download size={12} /> CSV
                  </button>
                  <span className="font-mono text-slate-400">Closing {inr(statement.closingBalanceInr)}</span>
                </span>
              </div>
              <p className="mt-1 text-[10px] text-slate-500">
                {statement.kind === 'vendor'
                  ? 'Positive closing = you owe the vendor.'
                  : 'Positive closing = the customer owes you.'}{' '}
                Opening {inr(statement.openingBalanceInr)} · entries {statement.rows.length}
              </p>
              {statement.rows.length > 0 && (
                <div className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-slate-800">
                  <table className="w-full text-left text-[11px] text-slate-300">
                    <thead className="bg-slate-950 text-[10px] uppercase text-slate-500">
                      <tr>
                        <th className="px-2 py-1.5">Date</th>
                        <th className="px-2 py-1.5">Voucher</th>
                        <th className="px-2 py-1.5 text-right">Dr</th>
                        <th className="px-2 py-1.5 text-right">Cr</th>
                        <th className="px-2 py-1.5 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {statement.rows.map((r) => (
                        <tr key={r.id}>
                          <td className="px-2 py-1.5 font-mono text-slate-500">{r.entryDate}</td>
                          <td className="px-2 py-1.5">
                            <span className="font-mono text-[10px] text-slate-400">{r.voucherRef ?? r.voucherType}</span>
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono">{r.debitInr ? inr(r.debitInr) : '—'}</td>
                          <td className="px-2 py-1.5 text-right font-mono">{r.creditInr ? inr(r.creditInr) : '—'}</td>
                          <td className="px-2 py-1.5 text-right font-mono text-slate-200">{inr(r.balanceInr)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="text-sm font-bold text-white">Ledger (append-only)</h2>
        {ledger.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No vouchers yet — one is posted automatically when you issue a tax invoice.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Account</th>
                  <th className="py-2 pr-4">Party</th>
                  <th className="py-2 pr-4">Voucher</th>
                  <th className="py-2 pr-4 text-right">Debit</th>
                  <th className="py-2 text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {ledger.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-4 font-mono text-slate-400">{l.entryDate}</td>
                    <td className="py-2 pr-4">{l.accountType}</td>
                    <td className="py-2 pr-4 text-slate-400">{l.partyName ?? '—'}</td>
                    <td className="py-2 pr-4 font-mono text-[10px] text-slate-500">{l.voucherRef ?? l.voucherType}</td>
                    <td className="py-2 pr-4 text-right font-mono">{l.debitInr ? inr(l.debitInr) : '—'}</td>
                    <td className="py-2 text-right font-mono">{l.creditInr ? inr(l.creditInr) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/* ----------------------------------------------------------------- documents */

function DocumentsTab({
  documents,
  customers,
  vendors,
  stock,
  merchant,
  defaultGstPct,
  busy,
  onIssue,
  onStatusChange,
  onPostNote,
  onReceive,
  peekNumber,
  prefill,
  onPrefillConsumed,
}: {
  documents: ErpDocument[];
  customers: ErpCustomer[];
  vendors: ErpVendor[];
  stock: ErpStockItem[];
  merchant: ErpSnapshot['merchant'];
  defaultGstPct: number;
  busy: boolean;
  onIssue: (input: Parameters<typeof issueDocument>[0]) => Promise<IssueDocumentResult | null>;
  onStatusChange: (input: { documentId: string; status: DocumentStatus }) => Promise<unknown>;
  onPostNote: (input: {
    documentId: string;
    kind: 'CREDIT_NOTE' | 'DEBIT_NOTE';
    amountInr: number;
    reason?: string;
  }) => Promise<unknown>;
  onReceive: (input: ReceivePurchaseOrderInput) => Promise<unknown>;
  peekNumber: (t: DocumentType) => Promise<string>;
  /** A purchase order raised from the stock low-stock worklist. */
  prefill?: { item: StockDepthRow; quantity: number } | null;
  onPrefillConsumed?: () => void;
}) {
  const [step, setStep] = useState(1);
  const [docType, setDocType] = useState<DocumentType>('TAX_INVOICE');
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('');
  const [isInterstate, setIsInterstate] = useState(false);
  const [freight, setFreight] = useState('');
  const [loading, setLoading] = useState('');
  const [discount, setDiscount] = useState('');
  const [deductStock, setDeductStock] = useState(true);
  const [bookUdhaar, setBookUdhaar] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>([emptyLine()]);
  const [preview, setPreview] = useState('');
  const [lastResult, setLastResult] = useState<IssueDocumentResult | null>(null);
  const [openDoc, setOpenDoc] = useState<string | null>(null);
  const [prefillNotice, setPrefillNotice] = useState<string | null>(null);

  // A purchase order raised from the stock low-stock worklist: seed the wizard
  // with the item and the shortfall, then let the trader pick the vendor.
  useEffect(() => {
    if (!prefill) return;
    const { item, quantity } = prefill;
    setDocType('PURCHASE_ORDER');
    setStep(1);
    setPartyId('');
    setPartyName('');
    setPartyGstin('');
    setLines([
      {
        ...emptyLine(),
        stockItemId: item.itemId,
        description: item.description,
        hsn: item.hsn ?? '',
        uom: item.uom,
        quantity: String(quantity),
        ratePerUnit: item.avgCostPerUnit > 0 ? String(item.avgCostPerUnit) : '',
      },
    ]);
    setPrefillNotice(
      `Raised from the low-stock worklist: ${item.sku} is at ${item.quantity} ${item.uom} against a reorder level of ${item.reorderLevel}. Pick the vendor — the line is prefilled.`
    );
    onPrefillConsumed?.();
  }, [prefill, onPrefillConsumed]);

  const docCount = documents.length;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const n = await peekNumber(docType);
      if (!cancelled) setPreview(n);
    })();
    return () => {
      cancelled = true;
    };
  }, [docType, peekNumber, docCount]);

  const isChallan = docType === 'CHALLAN';
  const isProforma = docType === 'PROFORMA';
  const isPurchase = docType === 'PURCHASE_ORDER';
  // Defaults follow the document's nature; a challan can be booked explicitly.
  const willDeduct = isProforma || isPurchase ? false : deductStock;
  const willBook = isProforma || isPurchase ? false : docType === 'TAX_INVOICE' || bookUdhaar;

  const subtotal = lines.reduce((s, l) => s + num(l.quantity) * num(l.ratePerUnit), 0);
  const taxable = subtotal + num(freight) + num(loading) - num(discount);
  const gstRate = num(lines[0]?.gstRatePct) || defaultGstPct;
  const gstTotal = (taxable * gstRate) / 100;
  const grand = taxable + gstTotal;

  const totalQty = (itemId: string) =>
    lines.filter((l) => l.stockItemId === itemId).reduce((s, l) => s + num(l.quantity), 0);

  function pickStockLine(key: string, stockItemId: string) {
    const item = stock.find((s) => s.id === stockItemId);
    setLines((prev) =>
      prev.map((l) =>
        l.key === key
          ? {
              ...l,
              stockItemId,
              description: item ? item.description : l.description,
              hsn: item?.hsn ?? l.hsn,
              uom: item?.uom ?? l.uom,
            }
          : l
      )
    );
  }

  const partyOptions: (ErpCustomer | ErpVendor)[] = isPurchase ? vendors : customers;
  const step1Ready = partyName.trim().length > 1;
  const step2Ready = lines.some((l) => l.description.trim() && num(l.quantity) > 0 && num(l.ratePerUnit) > 0);
  const oversell = willDeduct
    ? stock.find((s) => lines.some((l) => l.stockItemId === s.id) && totalQty(s.id) > s.quantity)
    : undefined;

  async function submit() {
    const items = lines
      .filter((l) => l.description.trim() && num(l.quantity) > 0 && num(l.ratePerUnit) > 0)
      .map((l) => ({
        description: l.description.trim(),
        stockItemId: l.stockItemId || null,
        hsn: l.hsn || null,
        quantity: num(l.quantity),
        uom: l.uom || 'MT',
        ratePerUnit: num(l.ratePerUnit),
        gstRatePct: num(l.gstRatePct) || defaultGstPct,
      }));
    const result = await onIssue({
      docType,
      customerId: isPurchase ? null : partyId || null,
      vendorId: isPurchase ? partyId || null : null,
      partyName,
      partyGstin,
      placeOfSupply,
      isInterstate,
      freightInr: num(freight),
      loadingInr: num(loading),
      discountInr: num(discount),
      items,
      deductStock: willDeduct,
      postLedger: willBook,
    });
    if (result) {
      setLastResult(result);
      setLines([emptyLine()]);
      setFreight('');
      setLoading('');
      setDiscount('');
      setPartyId('');
      setPartyName('');
      setPartyGstin('');
      setStep(1);
    }
  }

  return (
    <div className="space-y-6">
      {prefillNotice && (
        <div className="flex items-start gap-2 rounded-xl border border-blue-800 bg-blue-950/40 px-3 py-2.5 text-xs text-blue-200">
          <ClipboardList size={14} className="mt-0.5 shrink-0" />
          <span className="flex-1">{prefillNotice}</span>
          <button
            type="button"
            onClick={() => setPrefillNotice(null)}
            className="text-blue-300 hover:text-white"
            aria-label="Dismiss"
          >
            <X size={13} />
          </button>
        </div>
      )}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-white">Issue a 4-in-1 document</h2>
          <div className="flex items-center gap-2 text-[10px] text-slate-400">
            <span className={step >= 1 ? 'text-blue-300' : ''}>1 Party</span>
            <span>›</span>
            <span className={step >= 2 ? 'text-blue-300' : ''}>2 Lines</span>
            <span>›</span>
            <span className={step >= 3 ? 'text-blue-300' : ''}>3 Tax &amp; issue</span>
          </div>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {DOC_TYPES.map((t) => (
            <button
              key={t.key}
              onClick={() => setDocType(t.key)}
              className={`rounded-xl border p-3 text-left text-xs transition-colors ${
                docType === t.key ? 'border-blue-500 bg-blue-950/40' : 'border-slate-800 hover:border-slate-600'
              }`}
            >
              <div className="font-semibold text-slate-200">{t.label}</div>
              <div className="mt-1 text-[10px] leading-snug text-slate-500">{t.blurb}</div>
            </button>
          ))}
        </div>

        <p className="mt-3 text-[11px] text-slate-500">
          Next number: <span className="font-mono text-slate-300">{preview || '…'}</span>
        </p>

        {step === 1 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs">
              <span className="mb-1 block text-slate-400">{isPurchase ? 'Vendor' : 'Party'}</span>
              <select
                value={partyId}
                onChange={(e) => {
                  const id = e.target.value;
                  setPartyId(id);
                  const hit = partyOptions.find((p) => p.id === id);
                  if (hit) {
                    setPartyName(hit.name);
                    setPartyGstin(hit.gstin ?? '');
                    setPlaceOfSupply(('city' in hit ? hit.city : null) ?? '');
                  }
                }}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-blue-500"
              >
                <option value="">— pick or type below —</option>
                {partyOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <Field label="Name on document" value={partyName} onChange={setPartyName} placeholder="e.g. Apex Infra" />
            <Field label="Party GSTIN" value={partyGstin} onChange={setPartyGstin} placeholder="15 characters" />
            <Field
              label="Place of supply"
              value={placeOfSupply}
              onChange={setPlaceOfSupply}
              placeholder="e.g. West Bengal"
            />
            <label className="flex items-end gap-2 pb-2 text-xs text-slate-300">
              <input type="checkbox" checked={isInterstate} onChange={(e) => setIsInterstate(e.target.checked)} />
              Interstate (IGST instead of CGST + SGST)
            </label>
            <div className="sm:col-span-2 lg:col-span-3">
              <CreditLimitWarning party={customers.find((c) => c.id === partyId)} />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-4 space-y-3">
            {lines.map((l) => {
              const item = stock.find((s) => s.id === l.stockItemId);
              const short = item ? totalQty(item.id) > item.quantity : false;
              return (
                <div key={l.key} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
                    <label className="text-[11px] lg:col-span-2">
                      <span className="mb-1 block text-slate-400">Stock item</span>
                      <select
                        value={l.stockItemId}
                        onChange={(e) => pickStockLine(l.key, e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-white outline-none focus:border-blue-500"
                      >
                        <option value="">— free text line —</option>
                        {stock.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.sku} · {s.description} ({s.quantity} {s.uom})
                          </option>
                        ))}
                      </select>
                    </label>
                    <Field
                      label="Description"
                      value={l.description}
                      onChange={(v) => setLines((p) => p.map((x) => (x.key === l.key ? { ...x, description: v } : x)))}
                      placeholder="e.g. TMT Bar 12mm"
                      className="lg:col-span-2"
                    />
                    <Field
                      label={`Qty ${l.uom}${item ? ` (${item.quantity} in stock)` : ''}`}
                      value={l.quantity}
                      onChange={(v) => setLines((p) => p.map((x) => (x.key === l.key ? { ...x, quantity: v } : x)))}
                      numeric
                    />
                    <Field
                      label="Rate / unit"
                      value={l.ratePerUnit}
                      onChange={(v) => setLines((p) => p.map((x) => (x.key === l.key ? { ...x, ratePerUnit: v } : x)))}
                      numeric
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[10px]">
                    <span className={short ? 'text-red-400' : 'text-slate-500'}>
                      {item && short
                        ? `Short by ${totalQty(item.id) - item.quantity} ${item.uom}`
                        : `Line value ${inr(num(l.quantity) * num(l.ratePerUnit))}`}
                    </span>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines((p) => p.filter((x) => x.key !== l.key))}
                        className="inline-flex items-center gap-1 text-red-400 hover:text-red-300"
                      >
                        <Trash2 size={11} /> Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setLines((p) => [...p, emptyLine()])}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:border-slate-500"
            >
              <Plus size={13} /> Add line
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Freight ₹" value={freight} onChange={setFreight} numeric />
              <Field label="Loading ₹" value={loading} onChange={setLoading} numeric />
              <Field label="Discount ₹" value={discount} onChange={setDiscount} numeric />
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs">
              <Row label="Subtotal" value={inr(subtotal)} />
              <Row label={`GST @ ${gstRate}% ${isInterstate ? '(IGST)' : '(CGST + SGST)'}`} value={inr(gstTotal)} />
              <Row label="Grand total" value={inr(grand)} strong />
            </div>

            <div className="space-y-2 text-xs text-slate-300">
              {!isProforma && !isPurchase && (
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={deductStock} onChange={(e) => setDeductStock(e.target.checked)} />
                  Deduct stock through a movement
                </label>
              )}
              {isChallan && (
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={bookUdhaar} onChange={(e) => setBookUdhaar(e.target.checked)} />
                  Also post the udhaar voucher (a challan normally does not create a receivable)
                </label>
              )}
              <p className="text-[10px] text-slate-500">
                Effects: document {willDeduct ? '+ stock deduction ' : ''}
                {willBook ? '+ balanced udhaar voucher' : 'and no ledger voucher'}
                {oversell ? ` · ⚠ only ${oversell.quantity} ${oversell.uom} of ${oversell.sku} in stock` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy || !step1Ready || !step2Ready || Boolean(oversell)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />} Issue{' '}
              {preview || 'document'}
            </button>
          </div>
        )}

        <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            disabled={step === 1}
            className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:border-slate-500 disabled:opacity-40"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => setStep((s) => Math.min(3, s + 1))}
            disabled={step === 3 || (step === 1 ? !step1Ready : !step2Ready)}
            className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </section>

      {lastResult && (
        <section className="rounded-2xl border border-emerald-800 bg-emerald-950/30 p-5 text-xs text-emerald-200">
          <h3 className="font-bold">{lastResult.document.docNumber} issued</h3>
          <p className="mt-1 text-emerald-300/90">
            {lastResult.document.docType} · {inr(lastResult.document.grandTotalInr)} ·{' '}
            {lastResult.document.partyName ?? '—'}
          </p>
          {lastResult.stockMovements.length > 0 && (
            <ul className="mt-2 space-y-0.5 font-mono text-[11px] text-emerald-300/80">
              {lastResult.stockMovements.map((m) => (
                <li key={m.stockItemId}>
                  −{m.quantity} {m.sku || m.stockItemId} → balance {m.balanceAfter ?? '—'}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2">
            {lastResult.ledgerPosted
              ? `${lastResult.ledgerPosted}-line balanced udhaar voucher posted.`
              : 'No ledger voucher — nothing booked to the khata.'}
          </p>
          {lastResult.notes.map((n) => (
            <p key={n} className="mt-1 text-amber-300/90">
              {n}
            </p>
          ))}
        </section>
      )}

      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="text-sm font-bold text-white">Issued documents</h2>
        {documents.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">Nothing issued yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Number</th>
                  <th className="py-2 pr-4">Type</th>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Party</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4 text-right">Taxable</th>
                  <th className="py-2 pr-4 text-right">Total</th>
                  <th className="py-2 text-right">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {documents.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 pr-4 font-mono text-slate-400">{d.docNumber}</td>
                    <td className="py-2 pr-4">{d.docType}</td>
                    <td className="py-2 pr-4 font-mono text-slate-500">{d.docDate}</td>
                    <td className="py-2 pr-4">{d.partyName ?? '—'}</td>
                    <td className="py-2 pr-4">
                      <span className={statusChipClass(d.status)}>{d.status}</span>
                    </td>
                    <td className="py-2 pr-4 text-right font-mono">{inr(d.subtotalInr)}</td>
                    <td className="py-2 pr-4 text-right font-mono text-slate-100">{inr(d.grandTotalInr)}</td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setOpenDoc(d.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:border-slate-500"
                      >
                        <FileText size={11} /> Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {openDoc && (
        <DocumentModal
          documentId={openDoc}
          merchant={merchant}
          busy={busy}
          onClose={() => setOpenDoc(null)}
          onStatusChange={onStatusChange}
          onPostNote={onPostNote}
          onReceive={onReceive}
        />
      )}
    </div>
  );
}

/** Status chip tone, kept next to the table so the two stay in step. */
function statusChipClass(status: string): string {
  const base = 'rounded-full border px-2 py-0.5 font-mono text-[10px] ';
  switch (status) {
    case 'PAID':
      return base + 'border-emerald-800 bg-emerald-950 text-emerald-400';
    case 'PARTIAL':
      return base + 'border-amber-800 bg-amber-950 text-amber-400';
    case 'CANCELLED':
      return base + 'border-red-900 bg-red-950 text-red-400';
    case 'ISSUED':
      return base + 'border-blue-800 bg-blue-950 text-blue-300';
    default:
      return base + 'border-slate-700 bg-slate-900 text-slate-400';
  }
}

/* --------------------------------------------------------------- document modal */

/**
 * One issued document: a print/PDF-ready sheet, a WhatsApp share link, the
 * controlled status control, and the credit/debit note form.
 *
 * The detail is re-read from the server on every change, so the sheet always
 * shows what the database holds — the modal never edits a total, and it never
 * mutates a posted ledger row.
 */
function DocumentModal({
  documentId,
  merchant,
  busy,
  onClose,
  onStatusChange,
  onPostNote,
  onReceive,
}: {
  documentId: string;
  merchant: ErpSnapshot['merchant'];
  busy: boolean;
  onClose: () => void;
  onStatusChange: (input: { documentId: string; status: DocumentStatus }) => Promise<unknown>;
  onPostNote: (input: {
    documentId: string;
    kind: 'CREDIT_NOTE' | 'DEBIT_NOTE';
    amountInr: number;
    reason?: string;
  }) => Promise<unknown>;
  onReceive: (input: ReceivePurchaseOrderInput) => Promise<unknown>;
}) {
  const [detail, setDetail] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState({ kind: 'CREDIT_NOTE' as 'CREDIT_NOTE' | 'DEBIT_NOTE', amount: '', reason: '' });
  /** Per-line receipt quantities; an absent key means "the full line". */
  const [recvQty, setRecvQty] = useState<Record<string, string>>({});
  const [bookPurchase, setBookPurchase] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await loadDocument(documentId);
      setDetail(data);
      if (!data) setError('That document is not in your trade desk.');
    } catch {
      setError('Could not load the document.');
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const doc = detail?.document;
  const nextStatuses = doc ? nextDocumentStatuses(doc.status) : [];

  const shareMessage = doc
    ? [
        `${doc.docType.replace('_', ' ')} ${doc.docNumber} dated ${doc.docDate}`,
        doc.partyName ? `for ${doc.partyName}` : null,
        `— total ${inr(doc.grandTotalInr)} (taxable ${inr(doc.subtotalInr)} + GST ${inr(doc.cgstInr + doc.sgstInr + doc.igstInr)})`,
        merchant?.legalName ? `from ${merchant.legalName}${merchant.gstin ? ` (GSTIN ${merchant.gstin})` : ''}` : null,
        'Please review and confirm.',
      ]
        .filter(Boolean)
        .join(' ')
    : '';

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 sm:p-8">
      <div
        id="ss-print-area-ancestor"
        className="w-full max-w-3xl rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
      >
        {/* Controls — never printed. */}
        <div className="ss-no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <FileText size={14} className="text-blue-400" />
            <span className="font-mono">{doc?.docNumber ?? 'Document'}</span>
            {doc && <span className={statusChipClass(doc.status)}>{doc.status}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500"
            >
              <Printer size={12} /> Print / PDF
            </button>
            {doc && (
              <a
                href={buildWhatsAppUrl(getWhatsAppNumber(), shareMessage)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-800 bg-emerald-950/60 px-3 py-1.5 text-xs text-emerald-300 hover:border-emerald-600"
              >
                <Send size={12} /> WhatsApp share
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500"
            >
              <X size={12} /> Close
            </button>
          </div>
        </div>

        {loading && (
          <div className="p-10 text-center">
            <Loader2 size={18} className="mx-auto animate-spin text-slate-500" />
          </div>
        )}

        {error && !loading && (
          <p className="p-6 text-xs text-red-300">{error}</p>
        )}

        {detail && doc && (
          <>
            {/* The printable sheet. */}
            <div id="ss-print-area" className="bg-white px-6 py-6 text-black sm:px-8">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-300 pb-4">
                <div>
                  <p className="text-base font-bold">{merchant?.legalName ?? 'Trade desk'}</p>
                  {merchant?.brandName && <p className="text-[11px] text-zinc-600">{merchant.brandName}</p>}
                  {merchant?.address && <p className="text-[11px] text-zinc-600">{merchant.address}</p>}
                  <p className="text-[11px] text-zinc-600">
                    {[merchant?.city, merchant?.state, merchant?.pincode].filter(Boolean).join(' · ')}
                  </p>
                  {merchant?.gstin && <p className="text-[11px] text-zinc-600">GSTIN: {merchant.gstin}</p>}
                  {merchant?.phone && <p className="text-[11px] text-zinc-600">{merchant.phone}</p>}
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold uppercase tracking-wide">
                    {doc.docType.replace('_', ' ')}
                  </p>
                  <p className="font-mono text-sm">{doc.docNumber}</p>
                  <p className="text-[11px] text-zinc-600">Date: {doc.docDate}</p>
                  {doc.dueDate && <p className="text-[11px] text-zinc-600">Due: {doc.dueDate}</p>}
                  <p className="mt-1 text-[11px] font-semibold uppercase">{doc.status}</p>
                </div>
              </div>

              <div className="mt-4">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Billed to</p>
                <p className="text-sm font-semibold">{doc.partyName ?? '—'}</p>
                {doc.partyGstin && <p className="font-mono text-[11px] text-zinc-600">GSTIN: {doc.partyGstin}</p>}
              </div>

              <table className="mt-4 w-full border-collapse text-[11px]">
                <thead>
                  <tr className="border-y border-zinc-300 text-left">
                    <th className="py-1.5 pr-2">#</th>
                    <th className="py-1.5 pr-2">Description</th>
                    <th className="py-1.5 pr-2">HSN</th>
                    <th className="py-1.5 pr-2 text-right">Qty</th>
                    <th className="py-1.5 pr-2 text-right">Rate</th>
                    <th className="py-1.5 pr-2 text-right">Taxable</th>
                    <th className="py-1.5 text-right">GST</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.items.map((it) => (
                    <tr key={it.id} className="border-b border-zinc-200">
                      <td className="py-1.5 pr-2">{it.position}</td>
                      <td className="py-1.5 pr-2">
                        {it.description}
                        {it.gradeOrSpec ? <span className="text-zinc-500"> · {it.gradeOrSpec}</span> : null}
                      </td>
                      <td className="py-1.5 pr-2 font-mono">{it.hsn ?? '—'}</td>
                      <td className="py-1.5 pr-2 text-right font-mono">
                        {it.quantity} {it.uom}
                      </td>
                      <td className="py-1.5 pr-2 text-right font-mono">{inr(it.ratePerUnit)}</td>
                      <td className="py-1.5 pr-2 text-right font-mono">{inr(it.taxableValue)}</td>
                      <td className="py-1.5 text-right font-mono">
                        {inr(it.cgstInr + it.sgstInr + it.igstInr)} @{it.gstRatePct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-4 ml-auto w-full max-w-xs text-[11px]">
                <PrintRow label="Subtotal" value={inr(doc.subtotalInr)} />
                {doc.freightInr > 0 && <PrintRow label="Freight" value={inr(doc.freightInr)} />}
                {doc.loadingInr > 0 && <PrintRow label="Loading" value={inr(doc.loadingInr)} />}
                {doc.discountInr > 0 && <PrintRow label="Discount" value={`− ${inr(doc.discountInr)}`} />}
                {doc.isInterstate ? (
                  <PrintRow label="IGST" value={inr(doc.igstInr)} />
                ) : (
                  <>
                    <PrintRow label="CGST" value={inr(doc.cgstInr)} />
                    <PrintRow label="SGST" value={inr(doc.sgstInr)} />
                  </>
                )}
                <PrintRow label="Grand total" value={inr(doc.grandTotalInr)} strong />
                {detail.creditNotesInr > 0 && (
                  <PrintRow label="Less: credit notes" value={`− ${inr(detail.creditNotesInr)}`} />
                )}
                {detail.debitNotesInr > 0 && <PrintRow label="Add: debit notes" value={inr(detail.debitNotesInr)} />}
                {(detail.creditNotesInr > 0 || detail.debitNotesInr > 0) && (
                  <PrintRow
                    label="Net payable"
                    value={inr(doc.grandTotalInr - detail.creditNotesInr + detail.debitNotesInr)}
                    strong
                  />
                )}
              </div>

              {doc.notes && <p className="mt-4 text-[11px] text-zinc-600">Notes: {doc.notes}</p>}

              <p className="mt-6 border-t border-zinc-300 pt-2 text-[10px] text-zinc-500">
                Computer-generated {doc.docType.replace('_', ' ').toLowerCase()}. Amounts are as stored when the
                document was issued; corrections are separate credit/debit notes, never edits.
              </p>
            </div>

            {/* Controls that act on the document — never printed. */}
            <div className="ss-no-print space-y-4 border-t border-slate-800 px-4 py-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Status</p>
                  {nextStatuses.length === 0 ? (
                    <p className="mt-1 text-[11px] text-slate-500">
                      {doc.status} is final for this document. Corrections go through a credit or debit note.
                    </p>
                  ) : (
                    <div className="mt-1 flex items-center gap-2">
                      <select
                        value={nextStatuses[0]}
                        disabled={busy}
                        onChange={async (e) => {
                          await onStatusChange({ documentId: doc.id, status: e.target.value as DocumentStatus });
                          await reload();
                        }}
                        className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-blue-500 disabled:opacity-50"
                      >
                        {nextStatuses.map((s) => (
                          <option key={s} value={s}>
                            Move to {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <form
                  className="space-y-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (busy || num(note.amount) <= 0) return;
                    await onPostNote({
                      documentId: doc.id,
                      kind: note.kind,
                      amountInr: num(note.amount),
                      reason: note.reason || undefined,
                    });
                    setNote({ ...note, amount: '', reason: '' });
                    await reload();
                  }}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Credit / debit note
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={note.kind}
                      onChange={(e) => setNote({ ...note, kind: e.target.value as 'CREDIT_NOTE' | 'DEBIT_NOTE' })}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-blue-500"
                    >
                      <option value="CREDIT_NOTE">Credit note (reduce)</option>
                      <option value="DEBIT_NOTE">Debit note (increase)</option>
                    </select>
                    <input
                      type="number"
                      value={note.amount}
                      onChange={(e) => setNote({ ...note, amount: e.target.value })}
                      placeholder="Amount ₹"
                      className="w-32 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none placeholder:text-slate-600 focus:border-blue-500"
                    />
                    <input
                      type="text"
                      value={note.reason}
                      onChange={(e) => setNote({ ...note, reason: e.target.value })}
                      placeholder="Reason (e.g. rate difference)"
                      className="min-w-[10rem] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none placeholder:text-slate-600 focus:border-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || num(note.amount) <= 0}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    <Plus size={12} /> Post note
                  </button>
                  <p className="text-[10px] text-slate-500">
                    Posted as a new balanced voucher. The original voucher is never edited, and notes are capped at the
                    document total.
                  </p>
                </form>
              </div>

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Ledger entries for this document
                </p>
                {detail.ledger.length === 0 ? (
                  <p className="mt-1 text-[11px] text-slate-500">
                    No ledger rows — a proforma, or the document was issued without booking to the khata.
                  </p>
                ) : (
                  <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-slate-400">
                    {detail.ledger.map((l) => (
                      <li key={l.id}>
                        {l.voucherType} {l.voucherRef ?? ''} · {l.accountType} · Dr {inr(l.debitInr)} / Cr{' '}
                        {inr(l.creditInr)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Status history</p>
                {detail.events.length === 0 ? (
                  <p className="mt-1 text-[11px] text-slate-500">
                    No transitions recorded yet. Every status change is logged by the database from here on.
                  </p>
                ) : (
                  <ol className="mt-1 space-y-1 text-[11px] text-slate-400">
                    {detail.events.map((e) => (
                      <li key={e.id} className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-mono text-slate-500">
                          {new Date(e.createdAt).toLocaleString('en-IN')}
                        </span>
                        <span className="font-mono text-slate-300">
                          {e.fromStatus ?? '—'} → {e.toStatus}
                        </span>
                        <span className="text-slate-500">
                          {e.actor ? `by ${e.actor.slice(0, 8)}…${e.actor.slice(-4)}` : 'by the service'}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
                <p className="mt-1 text-[10px] text-slate-500">
                  Append-only: the log is written by a trigger, so an entry cannot be edited or removed.
                </p>
              </div>

              {doc.docType === 'PURCHASE_ORDER' && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Receive into stock (GRN)
                  </p>
                  {doc.status === 'DRAFT' ? (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Issue this purchase order first — a draft may still change.
                    </p>
                  ) : doc.status === 'CANCELLED' ? (
                    <p className="mt-1 text-[11px] text-slate-500">This purchase order was cancelled.</p>
                  ) : detail.received ? (
                    <p className="mt-1 text-[11px] text-emerald-300">
                      Already received into stock. A mistake is fixed with a correcting movement, not by re-receiving.
                    </p>
                  ) : (
                    <form
                      className="mt-2 space-y-2"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (busy) return;
                        const lines = detail.items
                          .filter((it) => it.stockItemId)
                          .map((it) => ({
                            documentItemId: it.id,
                            quantity: num(recvQty[it.id] ?? it.quantity),
                          }));
                        await onReceive({ documentId: doc.id, lines, postLedger: bookPurchase });
                        setRecvQty({});
                        await reload();
                      }}
                    >
                      <table className="w-full text-left text-[11px] text-slate-300">
                        <thead className="text-[10px] uppercase text-slate-500">
                          <tr>
                            <th className="py-1 pr-2">Line</th>
                            <th className="py-1 pr-2 text-right">Ordered</th>
                            <th className="py-1 text-right">Receiving</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.items.map((it) => (
                            <tr key={it.id} className="border-t border-slate-800/60">
                              <td className="py-1.5 pr-2">
                                {it.description}
                                {!it.stockItemId && <span className="text-amber-400"> · no stock item</span>}
                              </td>
                              <td className="py-1.5 pr-2 text-right font-mono">
                                {it.quantity} {it.uom}
                              </td>
                              <td className="py-1.5 text-right">
                                {it.stockItemId ? (
                                  <input
                                    type="number"
                                    value={recvQty[it.id] ?? String(it.quantity)}
                                    onChange={(e) => setRecvQty({ ...recvQty, [it.id]: e.target.value })}
                                    className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-right text-[11px] text-white outline-none focus:border-blue-500"
                                  />
                                ) : (
                                  <span className="text-slate-500">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <label className="flex items-center gap-2 text-[11px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={bookPurchase}
                          onChange={(e) => setBookPurchase(e.target.checked)}
                        />
                        Also book the balanced purchase voucher (debit purchase / credit vendor)
                      </label>
                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {busy ? <Loader2 size={12} className="animate-spin" /> : <Package size={12} />} Receive into
                        stock
                      </button>
                      <p className="text-[10px] text-slate-500">
                        Posts an IN movement per line — the trigger keeps the stock balance — and books the voucher
                        pro-rata for a partial receipt. Nothing is ever overwritten.
                      </p>
                    </form>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** A label/value line on the printed sheet. */
function PrintRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex items-center justify-between py-0.5 ${strong ? 'border-t border-zinc-300 font-bold' : ''}`}>
      <span className={strong ? '' : 'text-zinc-600'}>{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}

/* --------------------------------------------------------------------- stock */

function StockTab({
  stock,
  busy,
  refreshKey,
  onAdd,
  onMove,
  onReverse,
  onRaisePo,
}: {
  stock: ErpStockItem[];
  busy: boolean;
  /** Changes whenever the parent's snapshot refreshes, so the depth reloads. */
  refreshKey: number;
  onAdd: (input: {
    sku: string;
    description: string;
    grade?: string;
    hsn?: string;
    uom?: string;
    quantity?: number;
    reorderLevel?: number;
    avgCostPerUnit?: number;
  }) => Promise<unknown>;
  onMove: (input: {
    stockItemId: string;
    movementType: 'IN' | 'OUT' | 'ADJUST';
    quantityDelta: number;
    reason?: string;
  }) => Promise<unknown>;
  onReverse: (input: { movementId: string; reason?: string }) => Promise<unknown>;
  onRaisePo: (item: StockDepthRow) => void;
}) {
  const [item, setItem] = useState({
    sku: '',
    description: '',
    grade: '',
    hsn: '',
    uom: 'MT',
    quantity: '',
    reorderLevel: '',
    avgCostPerUnit: '',
  });
  const [move, setMove] = useState({
    stockItemId: '',
    movementType: 'IN' as 'IN' | 'OUT' | 'ADJUST',
    quantity: '',
    reason: '',
  });

  const [depth, setDepth] = useState<StockDepth | null>(null);
  const [depthLoading, setDepthLoading] = useState(true);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const [detail, setDetail] = useState<StockItemDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [pendingReverse, setPendingReverse] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const loadDepth = useCallback(async () => {
    setDepthLoading(true);
    try {
      setDepth(await loadStockDepth());
    } finally {
      setDepthLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDepth();
  }, [loadDepth, refreshKey]);

  const openItem = useCallback(async (id: string) => {
    setOpenItemId(id);
    setDetailLoading(true);
    setPendingReverse(null);
    setReverseReason('');
    try {
      setDetail(await loadStockItem(id));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  return (
    <div className="space-y-6">
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Stock items', value: String(depth?.totals.items ?? stock.length), tone: 'text-slate-100' },
          { label: 'Stock value', value: inr(depth?.totals.valueInr ?? 0), tone: 'text-slate-100' },
          { label: 'At / below reorder', value: String(depth?.totals.belowReorder ?? 0), tone: 'text-amber-300' },
          { label: 'Slow moving', value: String(depth?.totals.slowMoving ?? 0), tone: 'text-orange-300' },
        ].map((t) => (
          <div key={t.label} className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{t.label}</p>
            <p className={`mt-1 text-lg font-bold ${t.tone}`}>{t.value}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <AlertTriangle size={14} className="text-amber-400" /> Low stock — reorder worklist
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Items at or below their reorder level, most urgent first. &ldquo;Raise PO&rdquo; opens the issue wizard with
              the line prefilled and a purchase order selected — you only pick the vendor.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDepth()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800"
          >
            <RefreshCw size={12} className={depthLoading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        {depthLoading && !depth ? (
          <p className="mt-3 flex items-center gap-2 text-xs text-slate-400">
            <Loader2 size={13} className="animate-spin" /> Reading stock…
          </p>
        ) : (depth?.lowStock ?? []).length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            Nothing at or below its reorder level. Set a reorder level on an item to see it here.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs text-slate-300">
              <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">SKU</th>
                  <th className="py-2 pr-4">Item</th>
                  <th className="py-2 pr-4 text-right">On hand</th>
                  <th className="py-2 pr-4 text-right">Reorder level</th>
                  <th className="py-2 pr-4 text-right">Shortfall</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {depth?.lowStock.map((r) => (
                  <tr key={r.itemId}>
                    <td className="py-2 pr-4 font-mono text-slate-400">{r.sku}</td>
                    <td className="py-2 pr-4">{r.description}</td>
                    <td className="py-2 pr-4 text-right font-mono text-amber-300">
                      {r.quantity} {r.uom}
                    </td>
                    <td className="py-2 pr-4 text-right font-mono text-slate-500">{r.reorderLevel}</td>
                    <td className="py-2 pr-4 text-right font-mono">{r.shortfallQty}</td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onRaisePo(r)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-500"
                      >
                        <ShoppingCart size={11} /> Raise PO
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <Package size={14} className="text-blue-400" /> Valuation &amp; ageing
        </h2>
        <p className="mt-0.5 text-[11px] text-slate-400">
          Value at average cost, and the age of the oldest unit still on hand — derived by replaying the movements as
          FIFO lots, because a movement records a delta and a date, never a per-lot allocation. Slow moving means no
          despatch for {depth?.slowDays ?? 30} days (or, if nothing has ever gone out, stock older than that).
        </p>

        {(depth?.rows ?? []).length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">No stock items yet — add one below with its opening quantity.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs text-slate-300">
              <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">SKU</th>
                  <th className="py-2 pr-4">Description</th>
                  <th className="py-2 pr-4 text-right">Qty</th>
                  <th className="py-2 pr-4 text-right">Avg cost</th>
                  <th className="py-2 pr-4 text-right">Value</th>
                  <th className="py-2 pr-4 text-right">Oldest lot</th>
                  <th className="py-2 pr-4 text-right">Last despatch</th>
                  <th className="py-2 text-right">History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {depth?.rows.map((r) => (
                  <tr key={r.itemId}>
                    <td className="py-2 pr-4 font-mono text-slate-400">{r.sku}</td>
                    <td className="py-2 pr-4">
                      {r.description} <span className="text-slate-500">· {r.uom}</span>
                      <span className="ml-2 flex flex-wrap gap-1">
                        {r.belowReorder && (
                          <span className="rounded bg-amber-950/70 px-1.5 py-0.5 text-[10px] text-amber-300">
                            reorder
                          </span>
                        )}
                        {r.slowMoving && (
                          <span className="rounded bg-orange-950/70 px-1.5 py-0.5 text-[10px] text-orange-300">
                            slow moving
                          </span>
                        )}
                      </span>
                    </td>
                    <td
                      className={`py-2 pr-4 text-right font-mono ${
                        r.belowReorder ? 'text-amber-300' : 'text-slate-100'
                      }`}
                    >
                      {r.quantity}
                    </td>
                    <td className="py-2 pr-4 text-right font-mono text-slate-400">{inr(r.avgCostPerUnit)}</td>
                    <td className="py-2 pr-4 text-right font-mono">{inr(r.valueInr)}</td>
                    <td className="py-2 pr-4 text-right font-mono text-slate-400">
                      {r.oldestLotAgeDays === null ? '—' : `${r.oldestLotAgeDays} d`}
                      {r.oldestLotOn && (
                        <span className="ml-1 text-[10px] text-slate-600">{r.oldestLotOn}</span>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-right font-mono text-slate-400">
                      {r.lastOutOn ?? '—'}
                      {r.daysSinceLastOut !== null && (
                        <span className="ml-1 text-[10px] text-slate-600">({r.daysSinceLastOut} d)</span>
                      )}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => void openItem(r.itemId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                      >
                        <ClipboardList size={11} /> Movements ({r.movementCount})
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {depth?.truncated && (
          <p className="mt-2 text-[10px] text-amber-400">
            Showing the newest {depth.movementCount} movements, so the age is a recent-window age. A longer history needs
            paging.
          </p>
        )}
      </section>

      {openItemId && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <ClipboardList size={14} className="text-blue-400" /> Movement history
                {detail && <span className="font-mono text-[11px] text-slate-400">{detail.item.sku}</span>}
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Append-only: nothing here can be edited or deleted. A correction posts a new opposite ADJUST row, which
                is what the Reverse button does.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpenItemId(null);
                setDetail(null);
                setPendingReverse(null);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800"
            >
              <X size={12} /> Close
            </button>
          </div>

          {detailLoading && (
            <p className="mt-3 flex items-center gap-2 text-xs text-slate-400">
              <Loader2 size={13} className="animate-spin" /> Reading the history…
            </p>
          )}

          {detail && !detailLoading && (
            <>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-slate-400">
                <span>
                  On hand <span className="font-mono text-slate-100">{detail.item.quantity} {detail.item.uom}</span>
                </span>
                <span>
                  Value <span className="font-mono text-slate-100">{inr(detail.item.valueInr)}</span>
                </span>
                <span>
                  Lots open{' '}
                  <span className="font-mono text-slate-100">
                    {detail.item.lots.length}
                    {detail.item.lots.length
                      ? ` · oldest ${detail.item.lots[0].acquiredOn}`
                      : ''}
                  </span>
                </span>
              </div>

              {detail.movements.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">No movements for this item yet.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[780px] text-left text-xs text-slate-300">
                    <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-4">When</th>
                        <th className="py-2 pr-4">Type</th>
                        <th className="py-2 pr-4 text-right">Δ</th>
                        <th className="py-2 pr-4 text-right">Balance</th>
                        <th className="py-2 pr-4">Reason</th>
                        <th className="py-2 pr-4">Document</th>
                        <th className="py-2 text-right">Correct</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {detail.movements.map((m) => (
                        <tr key={m.id}>
                          <td className="py-2 pr-4 font-mono text-slate-500">
                            {new Date(m.createdAt).toLocaleString('en-IN')}
                          </td>
                          <td className="py-2 pr-4">
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px]">{m.movementType}</span>
                          </td>
                          <td
                            className={`py-2 pr-4 text-right font-mono ${
                              m.quantityDelta < 0 ? 'text-amber-300' : 'text-emerald-300'
                            }`}
                          >
                            {m.quantityDelta > 0 ? '+' : ''}
                            {m.quantityDelta}
                          </td>
                          <td className="py-2 pr-4 text-right font-mono text-slate-400">
                            {m.balanceAfter ?? '—'}
                          </td>
                          <td className="py-2 pr-4 text-slate-400">{m.reason ?? '—'}</td>
                          <td className="py-2 pr-4 font-mono text-[10px] text-slate-500">{m.documentNumber ?? '—'}</td>
                          <td className="py-2 text-right">
                            {!m.reversible ? (
                              <span className="text-[10px] text-slate-500" title={m.blockedReason}>
                                not reversible
                              </span>
                            ) : pendingReverse === m.id ? (
                              <span className="inline-flex flex-col items-end gap-1">
                                <input
                                  value={reverseReason}
                                  onChange={(e) => setReverseReason(e.target.value)}
                                  placeholder={m.reversalReason}
                                  className="w-56 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white outline-none focus:border-blue-500"
                                />
                                <span className="flex gap-1">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      await onReverse({ movementId: m.id, reason: reverseReason || undefined });
                                      setPendingReverse(null);
                                      setReverseReason('');
                                      await openItem(openItemId);
                                    }}
                                    className="rounded-lg bg-amber-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
                                  >
                                    Post opposite {m.reversalQuantityDelta > 0 ? '+' : ''}
                                    {m.reversalQuantityDelta}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPendingReverse(null);
                                      setReverseReason('');
                                    }}
                                    className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingReverse(m.id);
                                  setReverseReason('');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                              >
                                <RotateCcw size={11} /> Reverse
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {detail.movements.some((m) => m.documentId) && (
                <p className="mt-2 text-[10px] text-amber-400">
                  A movement raised by a document is reversed for stock only — its ledger voucher stays as posted,
                  because the ledger is append-only too. Correct the money with a credit or debit note on the document.
                </p>
              )}
            </>
          )}
        </section>
      )}

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="text-sm font-bold text-white">Add a stock item</h2>
          <form
            className="mt-3 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!item.sku.trim() || !item.description.trim() || busy) return;
              await onAdd({
                sku: item.sku,
                description: item.description,
                grade: item.grade || undefined,
                hsn: item.hsn || undefined,
                uom: item.uom || 'MT',
                quantity: num(item.quantity),
                reorderLevel: num(item.reorderLevel),
                avgCostPerUnit: num(item.avgCostPerUnit),
              });
              setItem({
                sku: '',
                description: '',
                grade: '',
                hsn: '',
                uom: 'MT',
                quantity: '',
                reorderLevel: '',
                avgCostPerUnit: '',
              });
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="SKU" value={item.sku} onChange={(v) => setItem({ ...item, sku: v })} placeholder="e.g. TMT12" />
              <Field label="UOM" value={item.uom} onChange={(v) => setItem({ ...item, uom: v })} placeholder="MT / PCS / KG" />
              <Field
                label="Description"
                value={item.description}
                onChange={(v) => setItem({ ...item, description: v })}
                placeholder="e.g. TMT Bar 12mm Fe500D"
              />
              <Field label="Grade" value={item.grade} onChange={(v) => setItem({ ...item, grade: v })} placeholder="e.g. Fe500D" />
              <Field label="HSN" value={item.hsn} onChange={(v) => setItem({ ...item, hsn: v })} placeholder="e.g. 7214" />
              <Field label="Opening qty" value={item.quantity} onChange={(v) => setItem({ ...item, quantity: v })} numeric />
              <Field
                label="Reorder level"
                value={item.reorderLevel}
                onChange={(v) => setItem({ ...item, reorderLevel: v })}
                numeric
              />
              <Field
                label="Avg cost / unit ₹"
                value={item.avgCostPerUnit}
                onChange={(v) => setItem({ ...item, avgCostPerUnit: v })}
                numeric
              />
            </div>
            <button
              type="submit"
              disabled={busy || !item.sku.trim() || !item.description.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Save stock item
            </button>
            <p className="text-[10px] text-slate-500">
              Opening quantity is posted as a movement, never written straight onto the balance.
            </p>
          </form>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="text-sm font-bold text-white">Post a movement</h2>
          <form
            className="mt-3 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!move.stockItemId || busy || num(move.quantity) === 0) return;
              await onMove({
                stockItemId: move.stockItemId,
                movementType: move.movementType,
                quantityDelta: move.movementType === 'OUT' ? -Math.abs(num(move.quantity)) : num(move.quantity),
                reason: move.reason || undefined,
              });
              setMove({ stockItemId: '', movementType: 'IN', quantity: '', reason: '' });
            }}
          >
            <label className="block text-xs">
              <span className="mb-1 block text-slate-400">Stock item</span>
              <select
                value={move.stockItemId}
                onChange={(e) => setMove({ ...move, stockItemId: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-blue-500"
              >
                <option value="">— pick an item —</option>
                {stock.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.sku} · {s.description} ({s.quantity} {s.uom})
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs">
                <span className="mb-1 block text-slate-400">Type</span>
                <select
                  value={move.movementType}
                  onChange={(e) => setMove({ ...move, movementType: e.target.value as 'IN' | 'OUT' | 'ADJUST' })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-blue-500"
                >
                  <option value="IN">IN — received</option>
                  <option value="OUT">OUT — despatched</option>
                  <option value="ADJUST">ADJUST — correction</option>
                </select>
              </label>
              <Field label="Quantity" value={move.quantity} onChange={(v) => setMove({ ...move, quantity: v })} numeric />
            </div>
            <Field
              label="Reason / reference"
              value={move.reason}
              onChange={(v) => setMove({ ...move, reason: v })}
              placeholder="e.g. Mill receipt 4451"
            />
            <button
              type="submit"
              disabled={busy || !move.stockItemId || num(move.quantity) === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Post movement
            </button>
            <p className="text-[10px] text-slate-500">
              Movements are append-only. A mistake is corrected with an opposite movement, not by editing.
            </p>
          </form>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ settings */

function SettingsTab({
  merchant,
  members,
  vendors,
  busy,
  onAddVendor,
  onSaveSettings,
  onInvite,
  onRoleChange,
  onRemove,
}: {
  merchant: ErpSnapshot['merchant'];
  members: ErpMember[];
  vendors: ErpVendor[];
  busy: boolean;
  onAddVendor: (input: {
    name: string;
    millName?: string;
    category?: string;
    city?: string;
    gstin?: string;
    phone?: string;
  }) => Promise<unknown>;
  onSaveSettings: (input: MerchantSettingsInput) => Promise<unknown>;
  onInvite: (input: { email: string; role: MerchantRole }) => Promise<unknown>;
  onRoleChange: (input: { memberId: string; role: MerchantRole }) => Promise<unknown>;
  onRemove: (input: { memberId: string }) => Promise<unknown>;
}) {
  const [form, setForm] = useState({ name: '', millName: '', category: '', city: '', gstin: '', phone: '' });
  const [profile, setProfile] = useState({
    legalName: '',
    brandName: '',
    gstin: '',
    pan: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    invoicePrefix: 'SS',
    defaultGstPct: '18',
  });
  const [invite, setInvite] = useState({ email: '', role: 'staff' as MerchantRole });

  // Seed the form from the tenant once it arrives (and after every save, since
  // `run()` refreshes the snapshot).
  useEffect(() => {
    if (!merchant) return;
    setProfile({
      legalName: merchant.legalName ?? '',
      brandName: merchant.brandName ?? '',
      gstin: merchant.gstin ?? '',
      pan: merchant.pan ?? '',
      phone: merchant.phone ?? '',
      email: merchant.email ?? '',
      address: merchant.address ?? '',
      city: merchant.city ?? '',
      state: merchant.state ?? '',
      pincode: merchant.pincode ?? '',
      invoicePrefix: merchant.invoicePrefix ?? 'SS',
      defaultGstPct: String(merchant.defaultGstPct ?? 18),
    });
  }, [merchant]);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="text-sm font-bold text-white">Merchant profile</h2>
        {!merchant ? (
          <p className="mt-2 text-xs text-slate-500">No tenant yet — it is created on first use.</p>
        ) : (
          <form
            className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || !profile.legalName.trim()) return;
              await onSaveSettings({
                legalName: profile.legalName,
                brandName: profile.brandName || null,
                gstin: profile.gstin || null,
                pan: profile.pan || null,
                phone: profile.phone || null,
                email: profile.email || null,
                address: profile.address || null,
                city: profile.city || null,
                state: profile.state || null,
                pincode: profile.pincode || null,
                invoicePrefix: profile.invoicePrefix,
                defaultGstPct: Number(profile.defaultGstPct),
              });
            }}
          >
            <Field
              label="Business name"
              value={profile.legalName}
              onChange={(v) => setProfile({ ...profile, legalName: v })}
              placeholder="e.g. Singhi Enterprises"
            />
            <Field
              label="Brand (optional)"
              value={profile.brandName}
              onChange={(v) => setProfile({ ...profile, brandName: v })}
              placeholder="e.g. Singhi Steel"
            />
            <Field label="GSTIN" value={profile.gstin} onChange={(v) => setProfile({ ...profile, gstin: v })} placeholder="15 characters" />
            <Field label="PAN" value={profile.pan} onChange={(v) => setProfile({ ...profile, pan: v })} placeholder="10 characters" />
            <Field label="Phone" value={profile.phone} onChange={(v) => setProfile({ ...profile, phone: v })} placeholder="+91 …" />
            <Field label="Email" value={profile.email} onChange={(v) => setProfile({ ...profile, email: v })} placeholder="accounts@…" />
            <Field
              label="Address"
              value={profile.address}
              onChange={(v) => setProfile({ ...profile, address: v })}
              placeholder="Street / area"
              className="sm:col-span-2 lg:col-span-3"
            />
            <Field label="City" value={profile.city} onChange={(v) => setProfile({ ...profile, city: v })} placeholder="e.g. Kolkata" />
            <Field label="State" value={profile.state} onChange={(v) => setProfile({ ...profile, state: v })} placeholder="e.g. West Bengal" />
            <Field label="Pincode" value={profile.pincode} onChange={(v) => setProfile({ ...profile, pincode: v })} placeholder="6 digits" />
            <Field
              label="Invoice prefix"
              value={profile.invoicePrefix}
              onChange={(v) => setProfile({ ...profile, invoicePrefix: v })}
              placeholder="e.g. SS"
            />
            <Field
              label="Default GST %"
              value={profile.defaultGstPct}
              onChange={(v) => setProfile({ ...profile, defaultGstPct: v })}
              numeric
            />
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy || !profile.legalName.trim()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {busy ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />} Save settings
              </button>
            </div>
          </form>
        )}
        <p className="mt-3 text-[10px] text-slate-500">
          Scoped to your own tenant — the database’s update policy is owner-only, so a teammate’s save is refused. These
          details feed the bill generator; the sender is never hardcoded into the app.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <Users size={14} className="text-blue-400" /> Team &amp; access
        </h2>

        {members.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">No members yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-800/70">
            {members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <span className="min-w-0">
                  {m.fullName || m.email ? (
                    <>
                      <span className="block truncate text-slate-200">{m.fullName || 'Teammate'}</span>
                      <span className="block truncate font-mono text-[10px] text-slate-500">{m.email ?? '—'}</span>
                    </>
                  ) : (
                    <span className="font-mono text-[11px] text-slate-400">
                      {m.userId.slice(0, 8)}…{m.userId.slice(-4)}
                    </span>
                  )}
                </span>
                <span className="text-[10px] text-slate-500">
                  added {new Date(m.createdAt).toLocaleDateString('en-IN')}
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={m.role}
                    disabled={busy}
                    onChange={(e) => void onRoleChange({ memberId: m.id, role: e.target.value as MerchantRole })}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white outline-none focus:border-blue-500 disabled:opacity-50"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onRemove({ memberId: m.id })}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-900 px-2 py-1 text-[11px] text-red-400 hover:border-red-600 hover:text-red-300 disabled:opacity-40"
                    title="Remove from this tenant"
                  >
                    <Trash2 size={11} /> Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {members.length > 0 && members.every((m) => !m.email && !m.fullName) && (
          <p className="mt-2 text-[10px] text-slate-500">
            Teammate names and emails appear once the additive migration 020 (<code>get_co_member_contacts</code>) is
            applied — until then only the account id is known, because <code>user_profiles</code> is readable by its own
            owner only.
          </p>
        )}

        <form
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || !invite.email.trim()) return;
            await onInvite({ email: invite.email, role: invite.role });
            setInvite({ email: '', role: 'staff' });
          }}
        >
          <Field
            label="Invite by email"
            value={invite.email}
            onChange={(v) => setInvite({ ...invite, email: v })}
            placeholder="teammate@example.com"
            className="lg:col-span-2"
          />
          <label className="text-xs">
            <span className="mb-1 block text-slate-400">Role</span>
            <select
              value={invite.role}
              onChange={(e) => setInvite({ ...invite, role: e.target.value as MerchantRole })}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none focus:border-blue-500"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end lg:col-span-3">
            <button
              type="submit"
              disabled={busy || !invite.email.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Invite teammate
            </button>
          </div>
        </form>

        <p className="mt-2 text-[10px] leading-snug text-slate-500">
          Only the merchant owner can invite, change a role or remove a teammate, and a tenant always keeps at least one
          owner. The invite matches an <span className="text-slate-300">existing</span> account by exact email — it never
          lists users, and it will not create an account for a stranger.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <Plus size={14} className="text-blue-400" /> Add a vendor / mill
        </h2>
        <form
          className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!form.name.trim() || busy) return;
            await onAddVendor(form);
            setForm({ name: '', millName: '', category: '', city: '', gstin: '', phone: '' });
          }}
        >
          <Field label="Vendor name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} placeholder="e.g. Shyam Metalics" />
          <Field label="Mill" value={form.millName} onChange={(v) => setForm({ ...form, millName: v })} placeholder="e.g. Shyam Metalics Ltd" />
          <Field label="Category" value={form.category} onChange={(v) => setForm({ ...form, category: v })} placeholder="e.g. TMT / Structural" />
          <Field label="City" value={form.city} onChange={(v) => setForm({ ...form, city: v })} placeholder="e.g. Sambalpur" />
          <Field label="GSTIN" value={form.gstin} onChange={(v) => setForm({ ...form, gstin: v })} placeholder="15 characters" />
          <Field label="Phone" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} placeholder="+91 …" />
          <div className="flex items-end lg:col-span-3">
            <button
              type="submit"
              disabled={busy || !form.name.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Save vendor
            </button>
          </div>
        </form>
        <p className="mt-2 text-[10px] text-slate-500">
          Vendors appear in the purchase-order party picker.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
        <h2 className="text-sm font-bold text-white">Vendors / mills</h2>
        {vendors.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">No vendors yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-800/70">
            {vendors.map((v) => (
              <li key={v.id} className="flex items-center justify-between py-2.5 text-xs">
                <span className="text-slate-300">
                  {v.name}
                  {v.millName ? <span className="text-slate-500"> · {v.millName}</span> : null}
                </span>
                <span className="font-mono text-slate-400">{inr(v.duesOwedInr)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------- atoms */

function Field({
  label,
  value,
  onChange,
  placeholder,
  numeric,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  numeric?: boolean;
  className?: string;
}) {
  return (
    <label className={`block text-xs ${className ?? ''}`}>
      <span className="mb-1 block text-slate-400">{label}</span>
      <input
        type={numeric ? 'number' : 'text'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-white outline-none placeholder:text-slate-600 focus:border-blue-500"
      />
    </label>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className="text-slate-400">{label}</span>
      <span className={`font-mono ${strong ? 'font-bold text-slate-100' : 'text-slate-300'}`}>{value}</span>
    </div>
  );
}

function Info({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className={`mt-0.5 text-slate-200 ${mono ? 'font-mono' : ''}`}>{value}</dd>
    </div>
  );
}

/** Inline credit-limit warning for a party that is over its limit. */
function CreditLimitWarning({ party }: { party: ErpCustomer | undefined }) {
  if (!party || party.creditLimitInr <= 0 || party.pendingBalanceInr <= party.creditLimitInr) return null;
  return (
    <p className="mt-3 flex items-start gap-1.5 rounded-xl border border-red-900 bg-red-950/40 px-3 py-2 text-[11px] text-red-300">
      <AlertTriangle size={12} className="mt-0.5 shrink-0" />
      <span>
        {party.name} is over their credit limit: {inr(party.pendingBalanceInr)} outstanding against a limit of{' '}
        {inr(party.creditLimitInr)} (excess {inr(party.pendingBalanceInr - party.creditLimitInr)}). This is a warning,
        not a block — the document can still be issued.
      </span>
    </p>
  );
}

/* ------------------------------------------------------------------- reports */

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Download rows as CSV. A BOM keeps Excel from mangling the rupee sign. */
function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const CREDIT_NOTE = 'CREDIT_NOTE';

function ReportSection({
  id,
  title,
  blurb,
  onCsv,
  children,
}: {
  id: string;
  title: string;
  blurb: string;
  onCsv: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4" id={id}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <p className="mt-0.5 max-w-2xl text-[11px] text-slate-400">{blurb}</p>
        </div>
        <button
          type="button"
          onClick={onCsv}
          className="ss-no-print inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800"
        >
          <Download size={12} /> CSV
        </button>
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/**
 * One side of the ageing screen (debtors or creditors).
 *
 * The buckets come from the view's own `bucket` column — this component never
 * recomputes an age. Opening balances and advances are shown as their own totals
 * underneath the table so they can never be misread as an overdue amount.
 */
function AgeingCard({
  title,
  blurb,
  summary,
  advanceLabel,
  onSelectParty,
}: {
  title: string;
  blurb: string;
  summary: ReceivableAgeing;
  advanceLabel: string;
  onSelectParty: (partyId: string) => void;
}) {
  const th = 'px-2 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500';
  const numCell = 'px-2 py-1.5 text-right font-mono text-[11px] text-slate-300';

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
      <h3 className="text-sm font-bold text-white">{title}</h3>
      <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">{blurb}</p>

      {summary.rows.length === 0 ? (
        <p className="py-5 text-center text-[11px] text-slate-500">Nothing outstanding.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[34rem]">
            <thead>
              <tr>
                <th className={th}>Party</th>
                {summary.bucketLabels.map((b) => (
                  <th key={b} className={`${th} text-right`}>
                    {b}
                  </th>
                ))}
                <th className={`${th} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {summary.rows.map((r) => (
                <tr key={r.partyId}>
                  <td className="px-2 py-1.5 text-[11px] text-slate-300">
                    <button
                      type="button"
                      onClick={() => onSelectParty(r.partyId)}
                      className="hover:text-white hover:underline"
                    >
                      {r.partyName}
                    </button>
                  </td>
                  {r.buckets.map((b, i) => (
                    <td key={i} className={numCell}>
                      {b ? inr(b) : '—'}
                    </td>
                  ))}
                  <td className={`${numCell} font-semibold text-slate-200`}>{inr(r.totalInr)}</td>
                </tr>
              ))}
              <tr className="border-t border-white/10">
                <td className={`${th} text-slate-300`}>Total</td>
                {summary.totals.map((t, i) => (
                  <td key={i} className={`${numCell} font-semibold text-slate-200`}>
                    {inr(t)}
                  </td>
                ))}
                <td className={`${numCell} font-bold text-white`}>{inr(summary.grandTotalInr)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <p className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[10px] text-amber-200/90">
          Opening balances (not aged): {inr(summary.openingInr)}
        </p>
        <p className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-[10px] text-emerald-200/90">
          {advanceLabel} (not aged): {inr(summary.advancesInr)}
        </p>
      </div>
    </div>
  );
}

/**
 * Phase E — Debtors & Creditors ageing.
 *
 * Reads `v_receivables_ageing` and `v_creditors_ageing` (both security_invoker,
 * so each merchant sees only its own parties) and renders the four fixed
 * buckets in due-date order with opening and advance kept out of them. There is
 * no ageing maths in this component: `buildAgeingFromView` only groups the rows
 * the view returned, which is what keeps it in step with the Reports tab.
 */
function AgeingTab() {
  const [receivables, setReceivables] = useState<AgeingViewRow[]>([]);
  const [creditors, setCreditors] = useState<AgeingViewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statement, setStatement] = useState<PartyStatement | null>(null);

  const asOf = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [r, c] = await Promise.all([loadReceivablesAgeing(), loadCreditorsAgeing()]);
        if (!live) return;
        setReceivables(r);
        setCreditors(c);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : 'Ageing could not be loaded.');
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const debtors = buildAgeingFromView(receivables, asOf);
  const accounts = buildAgeingFromView(creditors, asOf);

  async function openStatement(partyId: string) {
    try {
      setStatement(await loadPartyStatement(partyId));
    } catch {
      setStatement(null);
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
          {error}
        </p>
      )}

      {loading ? (
        <p className="flex items-center gap-2 py-6 text-[11px] text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading ageing…
        </p>
      ) : (
        <>
          <AgeingCard
            title="Debtors — receivables ageing"
            blurb="Customer balances by due date. Receipts settle the oldest invoice first (FIFO). Opening balances and advances held are kept out of the buckets."
            summary={debtors}
            advanceLabel="Advances held"
            onSelectParty={(id) => void openStatement(id)}
          />
          <AgeingCard
            title="Creditors — payables ageing"
            blurb="Supplier balances by due date. Payments settle the oldest bill first (FIFO). Opening balances and advances paid are kept out of the buckets."
            summary={accounts}
            advanceLabel="Advances paid"
            onSelectParty={(id) => void openStatement(id)}
          />
        </>
      )}

      {statement && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">
                Statement — {statement.partyName ?? statement.partyId}
              </h3>
              <p className="mt-0.5 text-[10px] text-slate-500">
                Closing balance {inr(statement.closingBalanceInr)} · {statement.rows.length} entries ·
                opening {inr(statement.openingBalanceInr)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStatement(null)}
              className="text-[10px] text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>
        </div>
      )}

      <p className="text-[10px] leading-relaxed text-slate-500">
        Source: v_receivables_ageing / v_creditors_ageing (security_invoker) — each merchant sees only
        its own parties. Buckets are due-date based; opening balances and advances are never aged.
      </p>
    </div>
  );
}

/**
 * Phase D — Sales & Purchase Register + Gross Margin.
 *
 * Reads `v_sales_register`, `v_purchase_register` and `v_margin_by_document`
 * (all security_invoker, so RLS decides which merchant's rows come back) and
 * renders them as-is. Notably it does NOT compute a margin: `margin_pct` is the
 * view's own number, shown as "—" when null, with `lines_without_cost` beside it
 * so a document costed on only some of its lines cannot read as a clean margin.
 */
type RegisterView = 'sales' | 'purchase' | 'margin';

function RegistersTab() {
  const [view, setView] = useState<RegisterView>('sales');
  const [salesRows, setSalesRows] = useState<SalesRegisterRow[]>([]);
  const [purchaseRows, setPurchaseRows] = useState<PurchaseRegisterRow[]>([]);
  const [marginRows, setMarginRows] = useState<MarginRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [docType, setDocType] = useState<string>('TAX_INVOICE');
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<DocumentDetail | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [s, p, m] = await Promise.all([
          loadSalesRegister(),
          loadPurchaseRegister(),
          loadMarginByDocument(),
        ]);
        if (!live) return;
        setSalesRows(s);
        setPurchaseRows(p);
        setMarginRows(m);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : 'Registers could not be loaded.');
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  // The state vocabularies differ per view, so the filter resets on a switch
  // rather than silently carrying a value that cannot match.
  useEffect(() => {
    setStateFilter('all');
  }, [view]);

  const matches = (docNumber: string, party: string | null | undefined) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${docNumber} ${party ?? ''}`.toLowerCase().includes(q);
  };

  const sales = salesRows.filter(
    (r) =>
      r.docType === docType &&
      (stateFilter === 'all' || r.receiptState === stateFilter) &&
      matches(r.docNumber, r.partyName)
  );
  const purchases = purchaseRows.filter(
    (r) =>
      (stateFilter === 'all' || r.paymentState === stateFilter) &&
      matches(r.docNumber, r.vendorName ?? r.vendorMillName)
  );
  const margins = marginRows.filter((r) => matches(r.docNumber, r.partyName));

  const stateOptions: Record<string, string> =
    view === 'sales' ? RECEIPT_STATE_LABEL : view === 'purchase' ? PAYMENT_STATE_LABEL : {};

  async function openDoc(documentId: string) {
    try {
      setDetail(await loadDocument(documentId));
    } catch {
      setDetail(null);
    }
  }

  const th = 'px-2 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500';
  const td = 'px-2 py-1.5 text-[11px] text-slate-300';
  const numCell = 'px-2 py-1.5 text-right font-mono text-[11px] text-slate-300';
  const docBtn = 'font-mono text-[11px] text-blue-300 hover:text-blue-200 hover:underline';

  const csvName =
    view === 'sales'
      ? 'steelsetu-sales-register'
      : view === 'purchase'
        ? 'steelsetu-purchase-register'
        : 'steelsetu-margin-register';

  function exportCsv() {
    if (view === 'sales') {
      downloadCsv(`${csvName}.csv`, [
        ['Doc', 'Type', 'Date', 'Party', 'GSTIN', 'Qty', 'Taxable', 'Grand total', 'Received', 'Balance', 'State'],
        ...sales.map((r) => [
          r.docNumber, r.docType, r.docDate, r.partyName, r.partyGstin, r.qtyTotal,
          r.taxableValue, r.grandTotalInr, r.receivedInr, r.balanceInr, r.receiptState,
        ]),
      ]);
      return;
    }
    if (view === 'purchase') {
      downloadCsv(`${csvName}.csv`, [
        ['Doc', 'Date', 'Vendor', 'Mill', 'Qty', 'Grand total', 'Paid', 'Balance', 'State'],
        ...purchases.map((r) => [
          r.docNumber, r.docDate, r.vendorName, r.vendorMillName, r.qtyTotal,
          r.grandTotalInr, r.paidInr, r.balanceInr, r.paymentState,
        ]),
      ]);
      return;
    }
    downloadCsv(`${csvName}.csv`, [
      ['Doc', 'Date', 'Party', 'Revenue', 'Est cost', 'Gross margin', 'Margin %', 'Lines', 'Lines without cost'],
      ...margins.map((r) => [
        r.docNumber, r.docDate, r.partyName, r.revenueInr, r.estCostInr,
        r.grossMarginInr, r.marginPct === null ? '' : r.marginPct,
        r.lineCount, r.linesWithoutCost,
      ]),
    ]);
  }

  return (
    <div className="space-y-3">
      <div className="ss-no-print flex flex-wrap items-end gap-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <div className="inline-flex rounded-xl border border-slate-700 bg-black/40 p-1">
          {(['sales', 'purchase', 'margin'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-all ${
                view === v ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {v === 'margin' ? 'Gross margin' : v}
            </button>
          ))}
        </div>

        {view === 'sales' && (
          <label className="text-[10px] text-slate-400">
            Doc type
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="ml-2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
            >
              {SALES_DOC_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        )}

        {view !== 'margin' && (
          <label className="text-[10px] text-slate-400">
            {view === 'sales' ? 'Receipt state' : 'Payment state'}
            <select
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              className="ml-2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
            >
              <option value="all">All</option>
              {Object.entries(stateOptions).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="text-[10px] text-slate-400">
          Search
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="doc no. or party"
            className="ml-2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
          />
        </label>

        <button
          type="button"
          onClick={exportCsv}
          className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-slate-500"
        >
          <Download className="h-3.5 w-3.5" /> CSV
        </button>
      </div>

      {error && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
          {error}
        </p>
      )}

      {loading ? (
        <p className="flex items-center gap-2 py-6 text-[11px] text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading registers…
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/50 p-2">
          {view === 'sales' && (
            <table className="w-full min-w-[52rem]">
              <thead>
                <tr>
                  <th className={th}>Doc</th>
                  <th className={th}>Date</th>
                  <th className={th}>Party</th>
                  <th className={`${th} text-right`}>Qty</th>
                  <th className={`${th} text-right`}>Grand total</th>
                  <th className={`${th} text-right`}>Received</th>
                  <th className={`${th} text-right`}>Balance</th>
                  <th className={th}>State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {sales.length === 0 && (
                  <tr>
                    <td className={`${td} text-slate-500`} colSpan={8}>
                      No {docType} documents in this register.
                    </td>
                  </tr>
                )}
                {sales.map((r) => (
                  <tr key={r.documentId}>
                    <td className={td}>
                      <button type="button" className={docBtn} onClick={() => void openDoc(r.documentId)}>
                        {r.docNumber}
                      </button>
                    </td>
                    <td className={td}>{r.docDate}</td>
                    <td className={td}>{r.partyName ?? '—'}</td>
                    <td className={numCell}>{r.qtyTotal}</td>
                    <td className={numCell}>{inr(r.grandTotalInr)}</td>
                    <td className={numCell}>{inr(r.receivedInr)}</td>
                    <td className={numCell}>{inr(r.balanceInr)}</td>
                    <td className={td}>{RECEIPT_STATE_LABEL[r.receiptState] ?? r.receiptState}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {view === 'purchase' && (
            <table className="w-full min-w-[52rem]">
              <thead>
                <tr>
                  <th className={th}>Doc</th>
                  <th className={th}>Date</th>
                  <th className={th}>Vendor</th>
                  <th className={`${th} text-right`}>Qty</th>
                  <th className={`${th} text-right`}>Grand total</th>
                  <th className={`${th} text-right`}>Paid</th>
                  <th className={`${th} text-right`}>Balance</th>
                  <th className={th}>State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {purchases.length === 0 && (
                  <tr>
                    <td className={`${td} text-slate-500`} colSpan={8}>
                      No purchase documents in this register.
                    </td>
                  </tr>
                )}
                {purchases.map((r) => (
                  <tr key={r.documentId}>
                    <td className={td}>
                      <button type="button" className={docBtn} onClick={() => void openDoc(r.documentId)}>
                        {r.docNumber}
                      </button>
                    </td>
                    <td className={td}>{r.docDate}</td>
                    <td className={td}>{r.vendorMillName ?? r.vendorName ?? '—'}</td>
                    <td className={numCell}>{r.qtyTotal}</td>
                    <td className={numCell}>{inr(r.grandTotalInr)}</td>
                    <td className={numCell}>{inr(r.paidInr)}</td>
                    <td className={numCell}>{inr(r.balanceInr)}</td>
                    <td className={td}>{PAYMENT_STATE_LABEL[r.paymentState] ?? r.paymentState}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {view === 'margin' && (
            <>
              <table className="w-full min-w-[56rem]">
                <thead>
                  <tr>
                    <th className={th}>Doc</th>
                    <th className={th}>Date</th>
                    <th className={th}>Party</th>
                    <th className={`${th} text-right`}>Revenue</th>
                    <th className={`${th} text-right`}>Est. cost</th>
                    <th className={`${th} text-right`}>Gross margin</th>
                    <th className={`${th} text-right`}>Margin %</th>
                    <th className={`${th} text-right`}>Lines</th>
                    <th className={`${th} text-right`}>No cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {margins.length === 0 && (
                    <tr>
                      <td className={`${td} text-slate-500`} colSpan={9}>
                        No invoiced documents yet.
                      </td>
                    </tr>
                  )}
                  {margins.map((r) => (
                    <tr key={r.documentId}>
                      <td className={td}>
                        <button type="button" className={docBtn} onClick={() => void openDoc(r.documentId)}>
                          {r.docNumber}
                        </button>
                      </td>
                      <td className={td}>{r.docDate}</td>
                      <td className={td}>{r.partyName ?? '—'}</td>
                      <td className={numCell}>{inr(r.revenueInr)}</td>
                      <td className={numCell}>{inr(r.estCostInr)}</td>
                      <td className={numCell}>{inr(r.grossMarginInr)}</td>
                      <td className={`${numCell} font-semibold ${r.marginPct === null ? 'text-slate-500' : 'text-white'}`}>
                        {r.marginPct === null ? '—' : `${r.marginPct}%`}
                      </td>
                      <td className={numCell}>{r.lineCount}</td>
                      <td className={`${numCell} ${r.linesWithoutCost > 0 ? 'text-amber-300' : ''}`}>
                        {r.linesWithoutCost}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 px-2 text-[10px] leading-relaxed text-slate-500">
                Margin % is the view&apos;s own figure and shows <span className="text-slate-300">—</span> when no
                line carries a cost basis — never 0%. &ldquo;No cost&rdquo; counts lines the cost basis could not
                cover, so a partly-costed document is visible. Cost basis:{' '}
                {COST_BASIS_LABEL['avg_cost']}.
              </p>
            </>
          )}
        </div>
      )}

      {detail && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">Document detail</h3>
              <p className="mt-0.5 text-[10px] text-slate-500">
                {detail.items.length} line{detail.items.length === 1 ? '' : 's'} · {detail.ledger.length} ledger
                entr{detail.ledger.length === 1 ? 'y' : 'ies'} · credit notes {inr(detail.creditNotesInr)} ·
                debit notes {inr(detail.debitNotesInr)} · {detail.received ? 'received into stock' : 'not received'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDetail(null)}
              className="text-[10px] text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>
        </div>
      )}

      <p className="text-[10px] leading-relaxed text-slate-500">
        Source: v_sales_register / v_purchase_register / v_margin_by_document (security_invoker) — each merchant
        sees only its own documents. Nothing on this tab is recomputed in the browser.
      </p>
    </div>
  );
}

function ReportsTab() {
  const [from, setFrom] = useState(() => `${new Date().toISOString().slice(0, 7)}-01`);
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [reports, setReports] = useState<DeskReports | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (f: string, t: string) => {
    setLoading(true);
    setError(null);
    try {
      setReports(await loadReports({ from: f, to: t }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Reports could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Native date inputs emit one change per complete date, so re-reading on every
  // change is a real edit, not a keystroke.
  useEffect(() => {
    void load(from, to);
  }, [load, from, to]);

  const th = 'px-2 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-500';
  const td = 'px-2 py-1.5 text-[11px] text-slate-300';
  const numCell = 'px-2 py-1.5 text-right font-mono text-[11px] text-slate-300';

  const gst = reports?.gst;
  const gstRows = [...(gst?.output ?? []), ...(gst?.input ?? [])];
  const gstCsv: (string | number)[][] = [
    ['Doc type', 'Count', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'],
    ...(gst?.output ?? []).map((r) => ['OUTPUT ' + r.docType, r.count, r.taxableInr, r.cgstInr, r.sgstInr, r.igstInr, r.totalInr]),
    ...(gst?.input ?? []).map((r) => ['INPUT ' + r.docType, r.count, r.taxableInr, r.cgstInr, r.sgstInr, r.igstInr, r.totalInr]),
    ...(gst?.adjustments ?? []).map((a) => [a.voucherType, a.count, a.taxableInr, 0, 0, 0, a.valueInr]),
  ];

  const daybook = reports?.daybook;
  const daybookCsv: (string | number | null)[][] = [
    ['Date', 'Voucher', 'Ref', 'Account', 'Party', 'Narration', 'Debit', 'Credit', 'Running'],
    ...(daybook?.rows ?? []).map((r) => [
      r.entryDate,
      r.voucherType,
      r.voucherRef,
      r.accountType,
      r.partyName,
      r.narration,
      r.debitInr,
      r.creditInr,
      r.runningInr,
    ]),
  ];

  const ageing = reports?.ageing;
  const ageingCsv: (string | number)[][] = [
    ['Party', ...(ageing?.bucketLabels ?? []), 'Total'],
    ...(ageing?.rows ?? []).map((r) => [r.partyName, ...r.buckets, r.totalInr]),
    ['TOTAL', ...(ageing?.totals ?? []), ageing?.grandTotalInr ?? 0],
  ];

  const creditCsv: (string | number)[][] = [
    ['Party', 'Limit', 'Outstanding', 'Excess'],
    ...(reports?.creditLimits ?? []).map((r) => [r.partyName, r.limitInr, r.outstandingInr, r.excessInr]),
  ];

  return (
    <div id="ss-report-area-ancestor" className="relative space-y-3">
      <div className="ss-no-print flex flex-wrap items-end gap-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <div>
          <label className="block text-[11px] font-medium text-slate-400">From</label>
          <input
            type="date"
            value={from}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
            className="mt-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-blue-500"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-400">To</label>
          <input
            type="date"
            value={to}
            onChange={(e) => e.target.value && setTo(e.target.value)}
            className="mt-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-blue-500"
          />
        </div>
        <button
          type="button"
          onClick={() => void load(from, to)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
        >
          <Printer size={12} /> Print
        </button>
        <p className="text-[11px] text-slate-500">
          Daybook and GST respect the period. Ageing is always as of today.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-800 bg-red-950/60 px-3 py-2.5 text-xs text-red-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> <span>{error}</span>
        </div>
      )}

      {loading && !reports && (
        <p className="flex items-center gap-2 px-1 text-xs text-slate-400">
          <Loader2 size={13} className="animate-spin" /> Building your reports…
        </p>
      )}

      {reports && (
        <div id="ss-report-area" className="space-y-3">
          <ReportSection
            id="ss-report-gst"
            title="GST working summary"
            blurb="Output tax on tax invoices and challans, input tax on purchase orders, and note adjustments — for the selected period. An indicative working summary, not a GSTR return."
            onCsv={() => downloadCsv(`steelsetu-gst-${gst?.from}-to-${gst?.to}.csv`, gstCsv)}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-800">
                    <th className={th}>Doc type</th>
                    <th className={th}>Count</th>
                    <th className={`${th} text-right`}>Taxable</th>
                    <th className={`${th} text-right`}>CGST</th>
                    <th className={`${th} text-right`}>SGST</th>
                    <th className={`${th} text-right`}>IGST</th>
                    <th className={`${th} text-right`}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {gstRows.length === 0 && (
                    <tr>
                      <td className={td} colSpan={7}>
                        No documents in this period.
                      </td>
                    </tr>
                  )}
                  {gst?.output.map((r) => (
                    <tr key={`out-${r.docType}`} className="border-b border-slate-800/60">
                      <td className={td}>Output · {r.docType}</td>
                      <td className={numCell}>{r.count}</td>
                      <td className={numCell}>{inr(r.taxableInr)}</td>
                      <td className={numCell}>{inr(r.cgstInr)}</td>
                      <td className={numCell}>{inr(r.sgstInr)}</td>
                      <td className={numCell}>{inr(r.igstInr)}</td>
                      <td className={numCell}>{inr(r.totalInr)}</td>
                    </tr>
                  ))}
                  {gst?.input.map((r) => (
                    <tr key={`in-${r.docType}`} className="border-b border-slate-800/60">
                      <td className={td}>Input · {r.docType}</td>
                      <td className={numCell}>{r.count}</td>
                      <td className={numCell}>{inr(r.taxableInr)}</td>
                      <td className={numCell}>{inr(r.cgstInr)}</td>
                      <td className={numCell}>{inr(r.sgstInr)}</td>
                      <td className={numCell}>{inr(r.igstInr)}</td>
                      <td className={numCell}>{inr(r.totalInr)}</td>
                    </tr>
                  ))}
                  <tr className="border-b border-slate-800/60">
                    <td className={`${td} font-semibold text-slate-200`}>Output total</td>
                    <td className={numCell} />
                    <td className={`${numCell} font-semibold text-slate-200`}>{inr(gst?.totalTaxableInr ?? 0)}</td>
                    <td className={`${numCell} font-semibold text-slate-200`}>{inr(gst?.totalCgstInr ?? 0)}</td>
                    <td className={`${numCell} font-semibold text-slate-200`}>{inr(gst?.totalSgstInr ?? 0)}</td>
                    <td className={`${numCell} font-semibold text-slate-200`}>{inr(gst?.totalIgstInr ?? 0)}</td>
                    <td className={numCell} />
                  </tr>
                  {gst?.adjustments.map((a) => (
                    <tr key={a.voucherType} className="border-b border-slate-800/60">
                      <td className={td}>
                        {a.voucherType === CREDIT_NOTE ? 'Less: credit notes' : 'Add: debit notes'} ({a.count})
                      </td>
                      <td className={numCell} />
                      <td className={numCell}>{inr(a.taxableInr)}</td>
                      <td className={numCell} colSpan={3}>
                        tax {inr(a.taxInr)}
                      </td>
                      <td className={numCell}>{inr(a.valueInr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="mt-2 space-y-0.5 text-[10px] text-slate-500">
              {gst?.notes.map((n) => (
                <li key={n}>· {n}</li>
              ))}
            </ul>
          </ReportSection>

          <ReportSection
            id="ss-report-daybook"
            title="Daybook"
            blurb="Every voucher posted in the period, in entry order, with a running net (debit − credit). Both sides of each voucher appear, so the period always balances."
            onCsv={() => downloadCsv(`steelsetu-daybook-${daybook?.from}-to-${daybook?.to}.csv`, daybookCsv)}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-800">
                    <th className={th}>Date</th>
                    <th className={th}>Voucher</th>
                    <th className={th}>Ref</th>
                    <th className={th}>Account</th>
                    <th className={th}>Party</th>
                    <th className={th}>Narration</th>
                    <th className={`${th} text-right`}>Debit</th>
                    <th className={`${th} text-right`}>Credit</th>
                    <th className={`${th} text-right`}>Running</th>
                  </tr>
                </thead>
                <tbody>
                  {(daybook?.rows ?? []).length === 0 && (
                    <tr>
                      <td className={td} colSpan={9}>
                        No vouchers in this period.
                      </td>
                    </tr>
                  )}
                  {(daybook?.rows ?? []).map((r) => (
                    <tr key={r.id} className="border-b border-slate-800/60">
                      <td className={`${td} whitespace-nowrap`}>{r.entryDate}</td>
                      <td className={td}>{r.voucherType}</td>
                      <td className={`${td} font-mono text-[10px]`}>{r.voucherRef ?? '—'}</td>
                      <td className={td}>{r.accountType}</td>
                      <td className={td}>{r.partyName ?? '—'}</td>
                      <td className={`${td} text-slate-400`}>{r.narration ?? '—'}</td>
                      <td className={numCell}>{r.debitInr ? inr(r.debitInr) : '—'}</td>
                      <td className={numCell}>{r.creditInr ? inr(r.creditInr) : '—'}</td>
                      <td className={numCell}>{inr(r.runningInr)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className={`${td} font-semibold text-slate-200`} colSpan={6}>
                      Totals ({(daybook?.rows ?? []).length} rows)
                    </td>
                    <td className={`${numCell} font-semibold text-slate-200`}>{inr(daybook?.totalDebitInr ?? 0)}</td>
                    <td className={`${numCell} font-semibold text-slate-200`}>{inr(daybook?.totalCreditInr ?? 0)}</td>
                    <td className={numCell} />
                  </tr>
                </tbody>
              </table>
            </div>
          </ReportSection>

          <ReportSection
            id="ss-report-ageing"
            title="Receivable ageing (as of today)"
            blurb="Outstanding customer balances bucketed by age. Receipts are settled against the oldest invoice first (FIFO by posting order)."
            onCsv={() => downloadCsv(`steelsetu-ageing-${ageing?.asOf}.csv`, ageingCsv)}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-800">
                    <th className={th}>Party</th>
                    {(ageing?.bucketLabels ?? []).map((b) => (
                      <th key={b} className={`${th} text-right`}>
                        {b}
                      </th>
                    ))}
                    <th className={`${th} text-right`}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(ageing?.rows ?? []).length === 0 && (
                    <tr>
                      <td className={td} colSpan={6}>
                        Nothing outstanding — every invoice is settled.
                      </td>
                    </tr>
                  )}
                  {(ageing?.rows ?? []).map((r) => (
                    <tr key={r.partyId} className="border-b border-slate-800/60">
                      <td className={td}>{r.partyName}</td>
                      {r.buckets.map((b, i) => (
                        <td key={i} className={`${numCell} ${i === r.buckets.length - 1 && b > 0 ? 'text-amber-300' : ''}`}>
                          {b ? inr(b) : '—'}
                        </td>
                      ))}
                      <td className={`${numCell} font-semibold text-slate-200`}>{inr(r.totalInr)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className={`${td} font-semibold text-slate-200`}>Total</td>
                    {(ageing?.totals ?? []).map((t, i) => (
                      <td key={i} className={`${numCell} font-semibold text-slate-200`}>
                        {inr(t)}
                      </td>
                    ))}
                    <td className={`${numCell} font-semibold text-slate-200`}>{inr(ageing?.grandTotalInr ?? 0)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[10px] text-slate-500">
              {(ageing?.advancesInr ?? 0) > 0 && (
                <>
                  Advances held (excluded): {inr(ageing?.advancesInr ?? 0)}.{' '}
                </>
              )}
              {(ageing?.notes ?? []).map((n) => (
                <span key={n}>· {n} </span>
              ))}
            </p>
          </ReportSection>

          <ReportSection
            id="ss-report-credit"
            title="Credit-limit report"
            blurb="Parties carrying a credit limit who are currently over it — the same party and balance the issue wizard warns about."
            onCsv={() => downloadCsv(`steelsetu-credit-limits-${ageing?.asOf}.csv`, creditCsv)}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-800">
                    <th className={th}>Party</th>
                    <th className={`${th} text-right`}>Limit</th>
                    <th className={`${th} text-right`}>Outstanding</th>
                    <th className={`${th} text-right`}>Excess</th>
                  </tr>
                </thead>
                <tbody>
                  {(reports.creditLimits ?? []).length === 0 && (
                    <tr>
                      <td className={td} colSpan={4}>
                        Every party with a limit is inside it.
                      </td>
                    </tr>
                  )}
                  {reports.creditLimits.map((r) => (
                    <tr key={r.partyId} className="border-b border-slate-800/60">
                      <td className={td}>{r.partyName}</td>
                      <td className={numCell}>{inr(r.limitInr)}</td>
                      <td className={numCell}>{inr(r.outstandingInr)}</td>
                      <td className={`${numCell} text-red-300`}>{inr(r.excessInr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ReportSection>
        </div>
      )}
    </div>
  );
}
