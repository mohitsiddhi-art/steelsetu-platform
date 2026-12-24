import { createSupabaseServerClient } from '@/lib/supabaseServer';
import { emitTenantNotification } from '@/services/notificationService';
import { getStaffIdentity } from '@/services/authService';
import { DOCUMENT_STATUSES, canTransitionDocument } from '@/lib/docStatus';
import type { DocumentStatus } from '@/lib/docStatus';
import {
  buildReports,
  defaultPeriod,
  type DeskReports,
  type ReportCustomerRow,
  type ReportDocRow,
  type ReportLedgerRow,
} from '@/lib/reportMath';
import type { AgeingViewRow } from '@/types/ageing';
import {
  SLOW_MOVING_DAYS,
  buildStockDepth,
  canReverse,
  lowStockWorklist,
  reversalFor,
  slowMovingWorklist,
  stockTotals,
  type StockDepthRow,
  type StockItemRow,
  type StockMovementRow,
} from '@/lib/stockMath';

/**
 * Trade-desk ERP data access — Module 3, server-only.
 *
 * Every read and write goes through the caller's session-bound client, so the
 * `is_merchant_member()` RLS policies are the authority: a merchant can only
 * ever see or touch its own customers, vendors, stock, documents and ledger.
 * This module never takes a merchant id from the client — it resolves the
 * caller's own tenant from the session.
 *
 * Two invariants are enforced by the database and respected here:
 *   * stock only moves by posting `stock_movements` (append-only), which the
 *     trigger uses to keep `stock_items.quantity` in step;
 *   * the udhaar ledger is append-only double entry — corrections are new
 *     opposite entries, never edits.
 */

export interface Merchant {
  id: string;
  legalName: string;
  brandName: string | null;
  gstin: string | null;
  pan: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  invoicePrefix: string;
  defaultGstPct: number;
}

export interface ErpCustomer {
  id: string;
  name: string;
  companyName: string | null;
  gstin: string | null;
  pan: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  state: string | null;
  creditLimitInr: number;
  openingBalanceInr: number;
  /** Signed udhaar from the ledger: debit − credit (positive = customer owes). */
  pendingBalanceInr: number;
}

export interface ErpVendor {
  id: string;
  name: string;
  millName: string | null;
  category: string | null;
  city: string | null;
  gstin: string | null;
  phone: string | null;
  openingBalanceInr: number;
  /** Positive = we owe the vendor. */
  duesOwedInr: number;
}

export interface ErpStockItem {
  id: string;
  sku: string;
  description: string;
  grade: string | null;
  hsn: string | null;
  uom: string;
  quantity: number;
  reorderLevel: number;
  avgCostPerUnit: number;
}

export interface ErpDocument {
  id: string;
  docType: DocumentType;
  docNumber: string;
  docDate: string;
  dueDate: string | null;
  customerId: string | null;
  vendorId: string | null;
  partyName: string | null;
  partyGstin: string | null;
  subtotalInr: number;
  freightInr: number;
  loadingInr: number;
  discountInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  grandTotalInr: number;
  status: string;
  isInterstate: boolean;
  notes: string | null;
}

export interface ErpLedgerEntry {
  id: string;
  entryDate: string;
  accountType: string;
  partyName: string | null;
  voucherType: string;
  voucherRef: string | null;
  narration: string | null;
  debitInr: number;
  creditInr: number;
  createdAt: string;
}

export type DocumentType = 'TAX_INVOICE' | 'PROFORMA' | 'PURCHASE_ORDER' | 'CHALLAN';
export type MovementType = 'IN' | 'OUT' | 'ADJUST';

export interface ErpSnapshot {
  merchant: Merchant | null;
  customers: ErpCustomer[];
  vendors: ErpVendor[];
  stock: ErpStockItem[];
  documents: ErpDocument[];
  ledger: ErpLedgerEntry[];
}

export interface Result<T> {
  ok: boolean;
  error?: string;
  data?: T;
}

const num = (v: number | string | null | undefined, fallback = 0): number => {
  if (v === null || v === undefined || v === '') return fallback;
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

async function sessionUserId(): Promise<string | null> {
  const client = await createSupabaseServerClient();
  const { data, error } = await client.auth.getClaims();
  if (error || !data?.claims) return null;
  return data.claims.sub ?? null;
}

function toMerchant(row: Record<string, any>): Merchant {
  return {
    id: row.id,
    legalName: row.legal_name,
    brandName: row.brand_name,
    gstin: row.gstin,
    pan: row.pan,
    phone: row.phone,
    email: row.email,
    address: row.address,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    invoicePrefix: row.invoice_prefix ?? 'SS',
    defaultGstPct: num(row.default_gst_pct, 18),
  };
}

/**
 * The caller's own merchant/tenant, creating it (once) on first use.
 *
 * Idempotent: an existing merchant owned by the caller is returned as-is, so
 * repeated page loads never mint a second tenant.
 *
 * A verified **staff** session never mints one. Staff read the desk through the
 * staff tools above the ERP panel; they are not a trading tenant, and creating a
 * blank "Staff" merchant on every visit was exactly what filled the page with an
 * empty identity (`No GSTIN yet`) instead of real data. Staff still see any
 * tenant they already belong to, so this is a guard on *creation*, not on reading.
 */
export async function bootstrapMerchant(): Promise<Result<Merchant>> {
  const uid = await sessionUserId();
  if (!uid) return { ok: false, error: 'Sign-in required.' };

  const client = await createSupabaseServerClient();

  const existing = await findExistingMerchant(client, uid);
  if (existing) return { ok: true, data: existing };

  // No tenant — and a staff session must not get one minted for it.
  if (await getStaffIdentity()) {
    return { ok: false, error: 'Staff sessions do not own a merchant tenant.' };
  }

  // Create the tenant, then the owner membership. The membership insert is
  // the tenancy anchor: without it the helper returns false and every
  // tenant table stays invisible.
  const { data: profile } = await client
    .from('user_profiles')
    .select('first_name, last_name, company, gstin, city, phone')
    .eq('user_id', uid)
    .maybeSingle();

  const legalName =
    profile?.company?.trim() ||
    [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() ||
    'My Trade Desk';

  const { data: created, error: createError } = await client
    .from('merchants')
    .insert({
      owner_user_id: uid,
      legal_name: legalName,
      gstin: profile?.gstin ?? null,
      city: profile?.city ?? null,
      phone: profile?.phone ?? null,
    })
    .select('*')
    .single();

  if (createError || !created) {
    return { ok: false, error: createError?.message ?? 'Could not create the merchant.' };
  }

  const { error: linkError } = await client
    .from('merchant_members')
    .insert({ merchant_id: created.id, user_id: uid, role: 'owner' });

  if (linkError) return { ok: false, error: linkError.message };

  return { ok: true, data: toMerchant(created) };
}

/**
 * Pure lookup of the tenant the caller already belongs to — never writes.
 *
 * Split out of `bootstrapMerchant()` so the read paths and the staff guard can
 * resolve an existing tenant without any possibility of creating one.
 */
async function findExistingMerchant(
  client: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  uid: string
): Promise<Merchant | null> {
  // 1. Already a member of a tenant? Use the oldest one.
  const { data: memberships, error: memberError } = await client
    .from('merchant_members')
    .select('merchant_id, created_at')
    .eq('user_id', uid)
    .order('created_at', { ascending: true })
    .limit(1);

  if (memberError) return null;

  if (memberships && memberships.length > 0) {
    const { data: existing } = await client
      .from('merchants')
      .select('*')
      .eq('id', memberships[0].merchant_id)
      .maybeSingle();
    if (existing) return toMerchant(existing);
  }

  // 2. Own a tenant but lost the membership row? Return it.
  const { data: owned } = await client
    .from('merchants')
    .select('*')
    .eq('owner_user_id', uid)
    .order('created_at', { ascending: true })
    .limit(1);

  return owned && owned.length > 0 ? toMerchant(owned[0]) : null;
}

/** Signed udhaar per party, straight from the append-only ledger. */
async function partyBalances(): Promise<Map<string, number>> {
  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('ledger_entries')
    .select('party_id, debit_inr, credit_inr');

  const map = new Map<string, number>();
  if (error) return map;
  for (const row of data ?? []) {
    if (!row.party_id) continue;
    const delta = num(row.debit_inr) - num(row.credit_inr);
    map.set(row.party_id, round2((map.get(row.party_id) ?? 0) + delta));
  }
  return map;
}

export interface ErpMember {
  id: string;
  userId: string;
  role: string;
  createdAt: string;
  /** Co-member contact, when migration 020's lookup is available. */
  email: string | null;
  fullName: string | null;
}

/**
 * The tenant's members and their roles.
 *
 * Contacts come from `get_co_member_contacts()` (a SECURITY DEFINER function
 * that only ever returns members of the caller's own tenant, because
 * `user_profiles` is own-row-only). When that function is not deployed yet the
 * read still works — the contact fields are simply null and the UI shows the
 * user id instead.
 */
export async function listMembers(): Promise<ErpMember[]> {
  const client = await createSupabaseServerClient();
  const [{ data, error }, contacts] = await Promise.all([
    client.from('merchant_members').select('id, user_id, role, created_at').order('created_at', { ascending: true }).limit(100),
    (async (): Promise<{ user_id: string; email: string | null; full_name: string | null }[]> => {
      try {
        const res = await client.rpc('get_co_member_contacts');
        return res.error ? [] : (res.data ?? []);
      } catch {
        return [];
      }
    })(),
  ]);
  if (error || !data) return [];

  const byUser = new Map(contacts.map((c) => [c.user_id, c]));
  return data.map((row) => {
    const contact = byUser.get(row.user_id);
    return {
      id: row.id,
      userId: row.user_id,
      role: row.role,
      createdAt: row.created_at,
      email: contact?.email ?? null,
      fullName: contact?.full_name ?? null,
    };
  });
}

export async function listCustomers(): Promise<ErpCustomer[]> {
  const client = await createSupabaseServerClient();
  const [{ data, error }, balances] = await Promise.all([
    client.from('erp_customers').select('*').order('name', { ascending: true }).limit(500),
    partyBalances(),
  ]);
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id,
    name: row.name,
    companyName: row.company_name,
    gstin: row.gstin,
    pan: row.pan,
    phone: row.phone,
    email: row.email,
    city: row.city,
    state: row.state,
    creditLimitInr: num(row.credit_limit_inr),
    openingBalanceInr: num(row.opening_balance_inr),
    pendingBalanceInr: round2(num(row.opening_balance_inr) + (balances.get(row.id) ?? 0)),
  }));
}

export async function listVendors(): Promise<ErpVendor[]> {
  const client = await createSupabaseServerClient();
  const [{ data, error }, balances] = await Promise.all([
    client.from('erp_vendors').select('*').order('name', { ascending: true }).limit(500),
    partyBalances(),
  ]);
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id,
    name: row.name,
    millName: row.mill_name,
    category: row.category,
    city: row.city,
    gstin: row.gstin,
    phone: row.phone,
    openingBalanceInr: num(row.opening_balance_inr),
    // We owe the vendor: credit − debit.
    duesOwedInr: round2(num(row.opening_balance_inr) - (balances.get(row.id) ?? 0)),
  }));
}

export async function listStockItems(): Promise<ErpStockItem[]> {
  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('stock_items')
    .select('*')
    .order('description', { ascending: true })
    .limit(500);
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id,
    sku: row.sku,
    description: row.description,
    grade: row.grade,
    hsn: row.hsn,
    uom: row.uom,
    quantity: num(row.quantity),
    reorderLevel: num(row.reorder_level),
    avgCostPerUnit: num(row.avg_cost_per_unit),
  }));
}

export async function listDocuments(limit = 100): Promise<ErpDocument[]> {
  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('erp_documents')
    .select('*')
    .order('doc_date', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id,
    docType: row.doc_type as DocumentType,
    docNumber: row.doc_number,
    docDate: row.doc_date,
    dueDate: row.due_date,
    customerId: row.customer_id ?? null,
    vendorId: row.vendor_id ?? null,
    partyName: row.party_name,
    partyGstin: row.party_gstin,
    subtotalInr: num(row.subtotal_inr),
    freightInr: num(row.freight_inr),
    loadingInr: num(row.loading_inr),
    discountInr: num(row.discount_inr),
    cgstInr: num(row.cgst_inr),
    sgstInr: num(row.sgst_inr),
    igstInr: num(row.igst_inr),
    grandTotalInr: num(row.grand_total_inr),
    status: row.status,
    isInterstate: Boolean(row.is_interstate),
    notes: row.notes,
  }));
}

export async function listLedger(limit = 200): Promise<ErpLedgerEntry[]> {
  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('ledger_entries')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id,
    entryDate: row.entry_date,
    accountType: row.account_type,
    partyName: row.party_name,
    voucherType: row.voucher_type,
    voucherRef: row.voucher_ref,
    narration: row.narration,
    debitInr: num(row.debit_inr),
    creditInr: num(row.credit_inr),
    createdAt: row.created_at,
  }));
}

/** Everything the trade desk needs, in one merchant-scoped read. */
export async function getSnapshot(): Promise<ErpSnapshot> {
  const merchant = await bootstrapMerchant();
  if (!merchant.ok || !merchant.data) {
    return { merchant: null, customers: [], vendors: [], stock: [], documents: [], ledger: [] };
  }
  const [customers, vendors, stock, documents, ledger] = await Promise.all([
    listCustomers(),
    listVendors(),
    listStockItems(),
    listDocuments(),
    listLedger(),
  ]);
  return { merchant: merchant.data, customers, vendors, stock, documents, ledger };
}

/** Create (or replace details of) a customer inside the caller's tenant. */
export async function createCustomer(input: {
  name: string;
  companyName?: string | null;
  gstin?: string | null;
  pan?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  state?: string | null;
  creditLimitInr?: number;
  openingBalanceInr?: number;
}): Promise<Result<ErpCustomer>> {
  const merchant = await bootstrapMerchant();
  if (!merchant.ok || !merchant.data) return { ok: false, error: merchant.error ?? 'No tenant.' };
  if (!input.name?.trim()) return { ok: false, error: 'Customer name is required.' };

  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('erp_customers')
    .insert({
      merchant_id: merchant.data.id,
      name: input.name.trim(),
      company_name: input.companyName?.trim() || null,
      gstin: input.gstin?.trim() || null,
      pan: input.pan?.trim() || null,
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      city: input.city?.trim() || null,
      state: input.state?.trim() || null,
      credit_limit_inr: num(input.creditLimitInr),
      opening_balance_inr: num(input.openingBalanceInr),
    })
    .select('*')
    .single();

  if (error || !data) return { ok: false, error: error?.message ?? 'Could not save the customer.' };
  return {
    ok: true,
    data: {
      id: data.id,
      name: data.name,
      companyName: data.company_name,
      gstin: data.gstin,
      pan: data.pan,
      phone: data.phone,
      email: data.email,
      city: data.city,
      state: data.state,
      creditLimitInr: num(data.credit_limit_inr),
      openingBalanceInr: num(data.opening_balance_inr),
      pendingBalanceInr: num(data.opening_balance_inr),
    },
  };
}

export async function createVendor(input: {
  name: string;
  millName?: string | null;
  category?: string | null;
  city?: string | null;
  gstin?: string | null;
  phone?: string | null;
  openingBalanceInr?: number;
}): Promise<Result<ErpVendor>> {
  const merchant = await bootstrapMerchant();
  if (!merchant.ok || !merchant.data) return { ok: false, error: merchant.error ?? 'No tenant.' };
  if (!input.name?.trim()) return { ok: false, error: 'Vendor name is required.' };

  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('erp_vendors')
    .insert({
      merchant_id: merchant.data.id,
      name: input.name.trim(),
      mill_name: input.millName?.trim() || null,
      category: input.category?.trim() || null,
      city: input.city?.trim() || null,
      gstin: input.gstin?.trim() || null,
      phone: input.phone?.trim() || null,
      opening_balance_inr: num(input.openingBalanceInr),
    })
    .select('*')
    .single();

  if (error || !data) return { ok: false, error: error?.message ?? 'Could not save the vendor.' };
  return {
    ok: true,
    data: {
      id: data.id,
      name: data.name,
      millName: data.mill_name,
      category: data.category,
      city: data.city,
      gstin: data.gstin,
      phone: data.phone,
      openingBalanceInr: num(data.opening_balance_inr),
      duesOwedInr: num(data.opening_balance_inr),
    },
  };
}

export async function createStockItem(input: {
  sku: string;
  description: string;
  grade?: string | null;
  hsn?: string | null;
  uom?: string;
  quantity?: number;
  reorderLevel?: number;
  avgCostPerUnit?: number;
}): Promise<Result<ErpStockItem>> {
  const merchant = await bootstrapMerchant();
  if (!merchant.ok || !merchant.data) return { ok: false, error: merchant.error ?? 'No tenant.' };
  if (!input.sku?.trim() || !input.description?.trim()) {
    return { ok: false, error: 'SKU and description are required.' };
  }

  const client = await createSupabaseServerClient();
  // Opening quantity goes in as a movement, never as a bare column write — the
  // trigger is what keeps the balance honest.
  const { data, error } = await client
    .from('stock_items')
    .insert({
      merchant_id: merchant.data.id,
      sku: input.sku.trim(),
      description: input.description.trim(),
      grade: input.grade?.trim() || null,
      hsn: input.hsn?.trim() || null,
      uom: input.uom?.trim() || 'MT',
      quantity: 0,
      reorder_level: num(input.reorderLevel),
      avg_cost_per_unit: num(input.avgCostPerUnit),
    })
    .select('*')
    .single();

  if (error || !data) return { ok: false, error: error?.message ?? 'Could not save the stock item.' };

  const opening = num(input.quantity);
  if (opening !== 0) {
    const moved = await postStockMovement({
      stockItemId: data.id,
      movementType: opening > 0 ? 'IN' : 'ADJUST',
      quantityDelta: opening,
      reason: 'Opening stock',
    });
    if (!moved.ok) return { ok: false, error: moved.error };
  }

  const refreshed = await listStockItems();
  const item = refreshed.find((s) => s.id === data.id);
  return item ? { ok: true, data: item } : { ok: false, error: 'Stock item saved but not readable.' };
}

/**
 * Post a stock movement. `stock_items.quantity` is updated by the database
 * trigger from the movement, so this is the only supported way to move stock.
 */
export async function postStockMovement(input: {
  stockItemId: string;
  movementType: MovementType;
  quantityDelta: number;
  documentId?: string | null;
  reason?: string | null;
}): Promise<Result<{ id: string; balanceAfter: number | null }>> {
  const merchant = await bootstrapMerchant();
  if (!merchant.ok || !merchant.data) return { ok: false, error: merchant.error ?? 'No tenant.' };
  if (!input.stockItemId) return { ok: false, error: 'Missing stock item.' };
  const delta = num(input.quantityDelta);
  if (delta === 0) return { ok: false, error: 'Movement quantity cannot be zero.' };

  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('stock_movements')
    .insert({
      merchant_id: merchant.data.id,
      stock_item_id: input.stockItemId,
      document_id: input.documentId ?? null,
      movement_type: input.movementType,
      quantity_delta: delta,
      reason: input.reason?.trim() || null,
    })
    .select('id, balance_after')
    .single();

  if (error || !data) return { ok: false, error: error?.message ?? 'Could not post the movement.' };
  return { ok: true, data: { id: data.id, balanceAfter: data.balance_after == null ? null : num(data.balance_after) } };
}

export interface LedgerLine {
  accountType: string;
  partyId?: string | null;
  partyName?: string | null;
  debitInr?: number;
  creditInr?: number;
  narration?: string | null;
}

/**
 * Post a balanced double-entry voucher.
 *
 * The voucher must balance (total debit == total credit), every line must carry
 * exactly one side, and nothing is ever updated or deleted afterwards — a
 * correction is a new, opposite voucher.
 */
export async function postLedgerEntries(input: {
  voucherType: string;
  voucherRef?: string | null;
  documentId?: string | null;
  entryDate?: string | null;
  narration?: string | null;
  lines: LedgerLine[];
}): Promise<Result<{ posted: number }>> {
  const merchant = await bootstrapMerchant();
  if (!merchant.ok || !merchant.data) return { ok: false, error: merchant.error ?? 'No tenant.' };

  const lines = (input.lines ?? []).filter((l) => l && l.accountType);
  if (lines.length < 2) return { ok: false, error: 'Double entry needs at least two lines.' };

  let debit = 0;
  let credit = 0;
  for (const line of lines) {
    const d = num(line.debitInr);
    const c = num(line.creditInr);
    if ((d > 0) === (c > 0)) {
      return { ok: false, error: 'Each ledger line must carry exactly one of debit or credit.' };
    }
    debit += d;
    credit += c;
  }
  if (round2(debit) !== round2(credit)) {
    return { ok: false, error: `Voucher does not balance (debit ${round2(debit)} vs credit ${round2(credit)}).` };
  }

  const client = await createSupabaseServerClient();
  const rows = lines.map((line) => ({
    merchant_id: merchant.data!.id,
    entry_date: input.entryDate || new Date().toISOString().slice(0, 10),
    account_type: line.accountType,
    party_id: line.partyId ?? null,
    party_name: line.partyName?.trim() || null,
    voucher_type: input.voucherType,
    voucher_ref: input.voucherRef?.trim() || null,
    document_id: input.documentId ?? null,
    narration: line.narration?.trim() || input.narration?.trim() || null,
    debit_inr: round2(num(line.debitInr)),
    credit_inr: round2(num(line.creditInr)),
  }));

  const { error } = await client.from('ledger_entries').insert(rows);
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { posted: rows.length } };
}

const TYPE_CODE: Record<DocumentType, string> = {
  TAX_INVOICE: 'INV',
  PROFORMA: 'PRO',
  PURCHASE_ORDER: 'PO',
  CHALLAN: 'CHL',
};

/**
 * Document type → ledger voucher type.
 *
 * The database constrains `ledger_entries.voucher_type` to
 * SALES / PURCHASE / RECEIPT / PAYMENT / JOURNAL / CREDIT_NOTE / DEBIT_NOTE /
 * OPENING — a document type like `TAX_INVOICE` is rejected, so the two
 * vocabularies must be mapped rather than passed through.
 */
const VOUCHER_TYPE: Record<DocumentType, string> = {
  TAX_INVOICE: 'SALES',
  CHALLAN: 'SALES',
  PURCHASE_ORDER: 'PURCHASE',
  PROFORMA: 'JOURNAL',
};

/**
 * Next sequential number for a document type inside the caller's tenant, e.g.
 * `SS-INV-0007`. Sequential per merchant+type; the table's UNIQUE constraint is
 * the final guard if two numbers are minted at once.
 */
export async function nextDocumentNumber(docType: DocumentType): Promise<string> {
  const merchant = await bootstrapMerchant();
  const prefix = merchant.data?.invoicePrefix ?? 'SS';
  const code = TYPE_CODE[docType] ?? 'DOC';

  const client = await createSupabaseServerClient();
  const { data } = await client
    .from('erp_documents')
    .select('doc_number')
    .eq('doc_type', docType)
    .order('created_at', { ascending: false })
    .limit(50);

  let highest = 0;
  for (const row of data ?? []) {
    const m = String(row.doc_number).match(/(\d+)\s*$/);
    if (m) highest = Math.max(highest, parseInt(m[1], 10));
  }
  return `${prefix}-${code}-${String(highest + 1).padStart(4, '0')}`;
}

export interface DocumentItemInput {
  description: string;
  gradeOrSpec?: string | null;
  hsn?: string | null;
  stockItemId?: string | null;
  quantity: number;
  uom?: string;
  ratePerUnit: number;
  gstRatePct?: number;
}

/**
 * Create a 4-in-1 document with its line items.
 *
 * Totals are computed once here and stored, so an issued document never
 * re-prices itself. `isInterstate` decides IGST vs CGST+SGST. Stock and ledger
 * effects are posted separately so each step stays auditable.
 */
export async function createDocument(input: {
  docType: DocumentType;
  docDate?: string | null;
  dueDate?: string | null;
  customerId?: string | null;
  vendorId?: string | null;
  partyName?: string | null;
  partyGstin?: string | null;
  placeOfSupply?: string | null;
  isInterstate?: boolean;
  freightInr?: number;
  loadingInr?: number;
  discountInr?: number;
  notes?: string | null;
  items: DocumentItemInput[];
}): Promise<Result<ErpDocument>> {
  const merchant = await bootstrapMerchant();
  if (!merchant.ok || !merchant.data) return { ok: false, error: merchant.error ?? 'No tenant.' };

  const items = (input.items ?? []).filter((i) => i && i.description?.trim());
  if (items.length === 0) return { ok: false, error: 'Add at least one line item.' };

  const subtotal = round2(items.reduce((s, i) => s + num(i.quantity) * num(i.ratePerUnit), 0));
  const freight = round2(num(input.freightInr));
  const loading = round2(num(input.loadingInr));
  const discount = round2(num(input.discountInr));
  const taxable = round2(subtotal + freight + loading - discount);

  const gstRate = num(items[0].gstRatePct, merchant.data.defaultGstPct);
  const gstTotal = round2((taxable * gstRate) / 100);
  const interstate = Boolean(input.isInterstate);
  const cgst = interstate ? 0 : round2(gstTotal / 2);
  const sgst = interstate ? 0 : round2(gstTotal - gstTotal / 2);
  const igst = interstate ? gstTotal : 0;
  const grandTotal = round2(taxable + cgst + sgst + igst);

  const client = await createSupabaseServerClient();

  for (let attempt = 0; attempt < 5; attempt++) {
    const docNumber = await nextDocumentNumber(input.docType);
    const { data: doc, error: docError } = await client
      .from('erp_documents')
      .insert({
        merchant_id: merchant.data.id,
        doc_type: input.docType,
        doc_number: docNumber,
        doc_date: input.docDate || new Date().toISOString().slice(0, 10),
        due_date: input.dueDate || null,
        customer_id: input.customerId ?? null,
        vendor_id: input.vendorId ?? null,
        party_name: input.partyName?.trim() || null,
        party_gstin: input.partyGstin?.trim() || null,
        place_of_supply: input.placeOfSupply?.trim() || null,
        is_interstate: interstate,
        subtotal_inr: subtotal,
        freight_inr: freight,
        loading_inr: loading,
        discount_inr: discount,
        cgst_inr: cgst,
        sgst_inr: sgst,
        igst_inr: igst,
        grand_total_inr: grandTotal,
        status: input.docType === 'PROFORMA' || input.docType === 'PURCHASE_ORDER' ? 'DRAFT' : 'ISSUED',
        notes: input.notes?.trim() || null,
      })
      .select('*')
      .single();

    // 23505 = duplicate number minted concurrently: renumber and retry.
    if (docError && docError.code === '23505') continue;
    if (docError || !doc) return { ok: false, error: docError?.message ?? 'Could not create the document.' };

    const itemRows = items.map((item, index) => {
      const lineTaxable = round2(num(item.quantity) * num(item.ratePerUnit));
      const lineGst = round2((lineTaxable * num(item.gstRatePct, merchant.data!.defaultGstPct)) / 100);
      return {
        document_id: doc.id,
        merchant_id: merchant.data!.id,
        position: index + 1,
        stock_item_id: item.stockItemId ?? null,
        description: item.description.trim(),
        grade_or_spec: item.gradeOrSpec?.trim() || null,
        hsn: item.hsn?.trim() || null,
        quantity: num(item.quantity),
        uom: item.uom?.trim() || 'MT',
        rate_per_unit: num(item.ratePerUnit),
        taxable_value: lineTaxable,
        gst_rate_pct: num(item.gstRatePct, merchant.data!.defaultGstPct),
        cgst_inr: interstate ? 0 : round2(lineGst / 2),
        sgst_inr: interstate ? 0 : round2(lineGst - lineGst / 2),
        igst_inr: interstate ? lineGst : 0,
        line_total_inr: round2(lineTaxable + lineGst),
      };
    });

    const { error: itemError } = await client.from('erp_document_items').insert(itemRows);
    if (itemError) return { ok: false, error: itemError.message };

    return {
      ok: true,
      data: {
        id: doc.id,
        docType: doc.doc_type as DocumentType,
        docNumber: doc.doc_number,
        docDate: doc.doc_date,
        dueDate: doc.due_date,
        customerId: doc.customer_id ?? null,
        vendorId: doc.vendor_id ?? null,
        partyName: doc.party_name,
        partyGstin: doc.party_gstin,
        subtotalInr: num(doc.subtotal_inr),
        freightInr: num(doc.freight_inr),
        loadingInr: num(doc.loading_inr),
        discountInr: num(doc.discount_inr),
        cgstInr: num(doc.cgst_inr),
        sgstInr: num(doc.sgst_inr),
        igstInr: num(doc.igst_inr),
        grandTotalInr: num(doc.grand_total_inr),
        status: doc.status,
        isInterstate: Boolean(doc.is_interstate),
        notes: doc.notes,
      },
    };
  }

  return { ok: false, error: 'Could not allocate a document number. Please retry.' };
}

export interface IssueDocumentInput {
  docType: DocumentType;
  docDate?: string | null;
  dueDate?: string | null;
  customerId?: string | null;
  vendorId?: string | null;
  partyName?: string | null;
  partyGstin?: string | null;
  placeOfSupply?: string | null;
  isInterstate?: boolean;
  freightInr?: number;
  loadingInr?: number;
  discountInr?: number;
  notes?: string | null;
  items: DocumentItemInput[];
  /** Default true. Deducts each line's stock through an OUT movement. */
  deductStock?: boolean;
  /**
   * Post the double-entry udhaar voucher. Defaults to true for a TAX_INVOICE
   * only: a delivery challan moves goods but does not by itself create a
   * receivable, so booking both would double-count the udhaar once the invoice
   * follows. Pass `true` explicitly to book a challan as a billing event.
   */
  postLedger?: boolean;
}

export interface IssueDocumentResult {
  document: ErpDocument;
  stockMovements: { stockItemId: string; sku: string; quantity: number; balanceAfter: number | null }[];
  ledgerPosted: number;
  notes: string[];
}

/**
 * The 3-tap 4-in-1 issue: document + line items + stock deduction + udhaar
 * ledger, in one call.
 *
 * Order matters and each step stays separately auditable:
 *   1. `createDocument` stores the document and its lines with the totals
 *      computed once (an issued bill never re-prices itself);
 *   2. every line carrying a stock item posts an OUT `stock_movements` row, so
 *      the trigger — not this code — owns `stock_items.quantity`;
 *   3. a balanced double-entry voucher (party debit / sales credit) is appended.
 *
 * Stock is checked *before* anything is written, so an oversell fails cleanly
 * instead of leaving a negative balance behind. Nothing is ever updated or
 * deleted: a correction is a new, opposite document/voucher.
 */
export async function issueDocument(input: IssueDocumentInput): Promise<Result<IssueDocumentResult>> {
  const merchant = await bootstrapMerchant();
  if (!merchant.ok || !merchant.data) return { ok: false, error: merchant.error ?? 'No tenant.' };

  const items = (input.items ?? []).filter((i) => i && i.description?.trim());
  if (items.length === 0) return { ok: false, error: 'Add at least one line item.' };

  const deductStock = input.deductStock !== false;
  const postLedger = input.postLedger ?? input.docType === 'TAX_INVOICE';

  // --- Pre-flight: refuse an oversell before writing anything. --------------
  const warnings: string[] = [];
  if (deductStock) {
    const stock = await listStockItems();
    const byId = new Map(stock.map((s) => [s.id, s]));
    const wanted = new Map<string, number>();
    for (const item of items) {
      if (!item.stockItemId) continue;
      wanted.set(item.stockItemId, round2((wanted.get(item.stockItemId) ?? 0) + num(item.quantity)));
    }
    for (const [stockItemId, qty] of wanted) {
      const row = byId.get(stockItemId);
      if (!row) return { ok: false, error: 'One of the selected stock items no longer exists.' };
      if (qty > row.quantity) {
        return {
          ok: false,
          error: `Only ${row.quantity} ${row.uom} of ${row.sku} is in stock, but ${qty} ${row.uom} is on this document.`,
        };
      }
    }
  } else {
    warnings.push('Stock was not deducted for this document.');
  }

  // --- 1. Document + line items. -------------------------------------------
  const created = await createDocument({
    docType: input.docType,
    docDate: input.docDate,
    dueDate: input.dueDate,
    customerId: input.customerId,
    vendorId: input.vendorId,
    partyName: input.partyName,
    partyGstin: input.partyGstin,
    placeOfSupply: input.placeOfSupply,
    isInterstate: input.isInterstate,
    freightInr: input.freightInr,
    loadingInr: input.loadingInr,
    discountInr: input.discountInr,
    notes: input.notes,
    items,
  });
  if (!created.ok || !created.data) return { ok: false, error: created.error ?? 'Could not create the document.' };
  const document = created.data;

  // --- 2. Stock deduction. -------------------------------------------------
  const stockMovements: IssueDocumentResult['stockMovements'] = [];
  if (deductStock) {
    const stock = await listStockItems();
    const byId = new Map(stock.map((s) => [s.id, s]));
    for (const item of items) {
      if (!item.stockItemId) continue;
      const qty = num(item.quantity);
      if (qty === 0) continue;
      const moved = await postStockMovement({
        stockItemId: item.stockItemId,
        movementType: 'OUT',
        quantityDelta: -qty,
        documentId: document.id,
        reason: `${document.docNumber} ${document.docType}`,
      });
      if (!moved.ok) {
        return {
          ok: false,
          error: `Document ${document.docNumber} was created, but stock deduction failed: ${moved.error} Post a correcting movement rather than editing it.`,
        };
      }
      stockMovements.push({
        stockItemId: item.stockItemId,
        sku: byId.get(item.stockItemId)?.sku ?? '',
        quantity: qty,
        balanceAfter: moved.data?.balanceAfter ?? null,
      });
    }
  }

  // --- 3. Balanced udhaar voucher. -----------------------------------------
  let ledgerPosted = 0;
  if (postLedger && document.grandTotalInr > 0) {
    const isPurchase = document.docType === 'PURCHASE_ORDER';
    // Direction matters: a sale debits the party and credits sales, a purchase
    // is the mirror image and must not be booked as revenue.
    const lines: LedgerLine[] = isPurchase
      ? [
          {
            accountType: 'purchase',
            partyName: document.partyName,
            debitInr: document.grandTotalInr,
            narration: 'Purchase',
          },
          {
            accountType: 'vendor',
            partyId: input.vendorId ?? null,
            partyName: document.partyName,
            creditInr: document.grandTotalInr,
            narration: 'Payable',
          },
        ]
      : [
          {
            accountType: 'customer',
            partyId: input.customerId ?? null,
            partyName: document.partyName,
            debitInr: document.grandTotalInr,
            narration: 'Receivable',
          },
          {
            accountType: 'sales',
            partyName: document.partyName,
            creditInr: document.grandTotalInr,
            narration: 'Sales',
          },
        ];

    const ledger = await postLedgerEntries({
      voucherType: VOUCHER_TYPE[document.docType] ?? 'JOURNAL',
      voucherRef: document.docNumber,
      documentId: document.id,
      entryDate: document.docDate,
      narration: `${document.docNumber} — ${document.partyName ?? 'party'}`,
      lines,
    });
    if (!ledger.ok) {
      return {
        ok: false,
        error: `Document ${document.docNumber} was created, but the ledger voucher failed: ${ledger.error} Post a correcting voucher rather than editing it.`,
      };
    }
    ledgerPosted = ledger.data?.posted ?? 0;
  } else if (!postLedger) {
    warnings.push('No ledger voucher was posted, so this document does not appear in the udhaar khata.');
  } else {
    warnings.push('The document total was zero, so no ledger voucher was needed.');
  }

  return { ok: true, data: { document, stockMovements, ledgerPosted, notes: warnings } };
}

/* ==========================================================================
 * Team membership
 *
 * Migration 017 gives the merchant owner UPDATE/DELETE on `merchant_members`
 * and lets every member read their tenant's rows. The database is the
 * authority: an RLS-filtered UPDATE simply matches no row, which is reported
 * here as "owner only" rather than as a silent success.
 * ========================================================================== */

export const MERCHANT_ROLES = ['owner', 'accountant', 'staff', 'viewer'] as const;
export type MerchantRole = (typeof MERCHANT_ROLES)[number];

export type InviteStatus =
  | 'added'
  | 'already_member'
  | 'no_account'
  | 'not_owner'
  | 'not_authenticated'
  | 'invalid_email'
  | 'invalid_role'
  | 'unavailable';

/**
 * Invite an existing account to the caller's tenant by email.
 *
 * The lookup runs inside `invite_merchant_member()` (SECURITY DEFINER, added in
 * migration 018) because `user_profiles` is own-row-only — a merchant owner has
 * no business reading other people's profiles, and the client must never be
 * able to enumerate users. The function does an exact-match lookup, checks the
 * caller owns the tenant, and returns **only a status code**: no user ids, no
 * emails, no directory.
 */
export async function inviteMember(input: {
  email: string;
  role: MerchantRole;
}): Promise<Result<{ status: InviteStatus }>> {
  const email = input.email?.trim().toLowerCase() ?? '';
  if (!email) return { ok: false, error: 'An email address is required.' };
  if (!MERCHANT_ROLES.includes(input.role)) return { ok: false, error: 'Unknown role.' };

  const client = await createSupabaseServerClient();
  const { data, error } = await client.rpc('invite_merchant_member', {
    p_email: email,
    p_role: input.role,
  });

  if (error) {
    // 42883 = the function does not exist yet (migration 018 not applied).
    if (error.code === '42883' || /invite_merchant_member/.test(error.message)) {
      return { ok: false, error: 'inviteUnavailable' };
    }
    return { ok: false, error: error.message };
  }

  return { ok: true, data: { status: (data ?? 'unavailable') as InviteStatus } };
}

/** Change a teammate's role. Owner-only (017 policy); the last-owner guard applies. */
export async function updateMemberRole(input: {
  memberId: string;
  role: MerchantRole;
}): Promise<Result<ErpMember>> {
  if (!input.memberId) return { ok: false, error: 'Missing member.' };
  if (!MERCHANT_ROLES.includes(input.role)) return { ok: false, error: 'Unknown role.' };

  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('merchant_members')
    .update({ role: input.role })
    .eq('id', input.memberId)
    .select('id, user_id, role, created_at')
    .maybeSingle();

  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'ownerOnly' };

  return {
    ok: true,
    data: { id: data.id, userId: data.user_id, role: data.role, createdAt: data.created_at, email: null, fullName: null },
  };
}

/** Remove a teammate. Owner-only (017 policy); the last-owner guard applies. */
export async function removeMember(input: { memberId: string }): Promise<Result<{ removed: true }>> {
  if (!input.memberId) return { ok: false, error: 'Missing member.' };

  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('merchant_members')
    .delete()
    .eq('id', input.memberId)
    .select('id');

  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) return { ok: false, error: 'ownerOnly' };

  return { ok: true, data: { removed: true } };
}

/* ==========================================================================
 * Merchant settings
 * ========================================================================== */

export interface MerchantSettingsInput {
  legalName: string;
  brandName?: string | null;
  gstin?: string | null;
  pan?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  invoicePrefix?: string;
  defaultGstPct?: number;
}

/** 15 characters: 2 digits, 5 letters, 4 digits, letter, alnum, Z, alnum. */
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const PIN_RE = /^[0-9]{6}$/;
const PREFIX_RE = /^[A-Z0-9]{2,5}$/;

/**
 * Update the caller's own merchant profile.
 *
 * Validated here *and* scoped by the database: the `merchants` UPDATE policy is
 * owner-only, so a non-owner's update matches no row and is reported as such.
 */
export async function updateMerchantSettings(
  input: MerchantSettingsInput
): Promise<Result<Merchant>> {
  const merchant = await bootstrapMerchant();
  if (!merchant.ok || !merchant.data) return { ok: false, error: merchant.error ?? 'No tenant.' };

  const legalName = input.legalName?.trim() ?? '';
  if (legalName.length < 2) return { ok: false, error: 'Business name must be at least 2 characters.' };

  const gstin = input.gstin?.trim().toUpperCase() || null;
  if (gstin && !GSTIN_RE.test(gstin)) return { ok: false, error: 'GSTIN must be 15 characters (e.g. 19AABCS1428K1ZU).' };

  const pan = input.pan?.trim().toUpperCase() || null;
  if (pan && !PAN_RE.test(pan)) return { ok: false, error: 'PAN must be 10 characters (e.g. AABCS1428K).' };

  const pincode = input.pincode?.trim() || null;
  if (pincode && !PIN_RE.test(pincode)) return { ok: false, error: 'Pincode must be 6 digits.' };

  const invoicePrefix = (input.invoicePrefix?.trim() || 'SS').toUpperCase();
  if (!PREFIX_RE.test(invoicePrefix)) {
    return { ok: false, error: 'Invoice prefix must be 2–5 letters or digits (e.g. SS).' };
  }

  const gstPct = input.defaultGstPct === undefined ? merchant.data.defaultGstPct : num(input.defaultGstPct);
  if (gstPct < 0 || gstPct > 28) return { ok: false, error: 'Default GST must be between 0 and 28.' };

  const email = input.email?.trim().toLowerCase() || null;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: 'That email address does not look right.' };

  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('merchants')
    .update({
      legal_name: legalName,
      brand_name: input.brandName?.trim() || null,
      gstin,
      pan,
      phone: input.phone?.trim() || null,
      email,
      address: input.address?.trim() || null,
      city: input.city?.trim() || null,
      state: input.state?.trim() || null,
      pincode,
      invoice_prefix: invoicePrefix,
      default_gst_pct: gstPct,
    })
    .eq('id', merchant.data.id)
    .select('*')
    .maybeSingle();

  if (error) return { ok: false, error: error.message };
  // RLS filtered the row out: the caller is a member but not the owner.
  if (!data) return { ok: false, error: 'ownerOnly' };

  return { ok: true, data: toMerchant(data) };
}

/* ==========================================================================
 * Khata — receipts and payments
 *
 * Both are ordinary balanced double-entry vouchers appended to
 * `ledger_entries`, which is append-only: a mistake is corrected with an
 * opposite voucher, never by editing the original.
 * ========================================================================== */

export interface KhataVoucherInput {
  partyId: string;
  amountInr: number;
  /** Where the money moved: cash in hand or the bank account. */
  mode?: 'cash' | 'bank';
  entryDate?: string | null;
  reference?: string | null;
  narration?: string | null;
}

function voucherRef(prefix: string): string {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `${prefix}-${stamp}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

async function postPartyVoucher(
  kind: 'customer' | 'vendor',
  input: KhataVoucherInput
): Promise<Result<{ posted: number; voucherRef: string }>> {
  const merchant = await bootstrapMerchant();
  if (!merchant.ok || !merchant.data) return { ok: false, error: merchant.error ?? 'No tenant.' };
  if (!input.partyId) return { ok: false, error: 'Choose a party.' };

  const amount = round2(num(input.amountInr));
  if (amount <= 0) return { ok: false, error: 'Amount must be greater than zero.' };

  const client = await createSupabaseServerClient();
  const table = kind === 'customer' ? 'erp_customers' : 'erp_vendors';
  const { data: party } = await client.from(table).select('id, name').eq('id', input.partyId).maybeSingle();
  if (!party) return { ok: false, error: 'That party is not in your khata.' };

  const mode = input.mode === 'bank' ? 'bank' : 'cash';
  const ref = input.reference?.trim() || voucherRef(kind === 'customer' ? 'RCPT' : 'PAY');
  const isReceipt = kind === 'customer';

  // Phase C — the party's balance BEFORE this posting decides whether the money
  // is against dues or an advance on account. Read from the append-only ledger,
  // so the classification cannot drift from the entries themselves.
  const { data: priorRows } = await client
    .from('ledger_entries')
    .select('debit_inr, credit_inr')
    .eq('account_type', kind)
    .eq('party_id', input.partyId);
  const priorDebit = (priorRows ?? []).reduce((sum, r) => sum + num(r.debit_inr), 0);
  const priorCredit = (priorRows ?? []).reduce((sum, r) => sum + num(r.credit_inr), 0);
  // Positive = the party owes us (customer) / we owe the party (vendor).
  const priorDues = isReceipt ? priorDebit - priorCredit : priorCredit - priorDebit;

  const lines: LedgerLine[] = isReceipt
    ? [
        // Money in: cash/bank increases.
        { accountType: mode, debitInr: amount, narration: 'Received' },
        // The customer's receivable shrinks.
        {
          accountType: 'customer',
          partyId: input.partyId,
          partyName: party.name,
          creditInr: amount,
          narration: input.narration?.trim() || 'Against udhaar',
        },
      ]
    : [
        // Paying a vendor shrinks what we owe them.
        {
          accountType: 'vendor',
          partyId: input.partyId,
          partyName: party.name,
          debitInr: amount,
          narration: input.narration?.trim() || 'Paid to vendor',
        },
        // Money out: cash/bank decreases.
        { accountType: mode, creditInr: amount, narration: 'Paid' },
      ];

  const posted = await postLedgerEntries({
    voucherType: isReceipt ? 'RECEIPT' : 'PAYMENT',
    voucherRef: ref,
    entryDate: input.entryDate || null,
    narration: `${ref} — ${party.name}`,
    lines,
  });

  if (!posted.ok) return { ok: false, error: posted.error };

  // Phase C — notify the tenant. `emitTenantNotification` swallows its own
  // errors by design: the voucher is already in the append-only ledger, and a
  // notification problem must never turn a posted payment into a failure.
  const againstDues = priorDues > 0;
  const kindTag = isReceipt
    ? againstDues
      ? 'receipt_invoice'
      : 'receipt_advance'
    : againstDues
      ? 'payment_invoice'
      : 'payment_advance';
  const rupees = `₹${amount.toLocaleString('en-IN')}`;
  const title = isReceipt
    ? againstDues
      ? `Receipt ${rupees} against dues — ${party.name}`
      : `Advance received ${rupees} — ${party.name}`
    : againstDues
      ? `Payment ${rupees} against bill — ${party.name}`
      : `Advance paid ${rupees} — ${party.name}`;

  await emitTenantNotification({
    merchantId: merchant.data.id,
    kind: kindTag,
    title,
    body: `${ref} · ${mode === 'bank' ? 'Bank' : 'Cash'}`,
    href: '/dashboard',
    amountInr: amount,
    voucherRef: ref,
    partyName: party.name,
  });

  return { ok: true, data: { posted: posted.data?.posted ?? 0, voucherRef: ref } };
}

/** Money received from a customer against their udhaar. */
export async function postReceipt(
  input: KhataVoucherInput
): Promise<Result<{ posted: number; voucherRef: string }>> {
  return postPartyVoucher('customer', input);
}

/** Money paid to a vendor against our dues. */
export async function postPayment(
  input: KhataVoucherInput
): Promise<Result<{ posted: number; voucherRef: string }>> {
  return postPartyVoucher('vendor', input);
}

/* ==========================================================================
 * Party statement
 * ========================================================================== */

export interface PartyStatementRow {
  id: string;
  entryDate: string;
  accountType: string;
  voucherType: string;
  voucherRef: string | null;
  narration: string | null;
  debitInr: number;
  creditInr: number;
  /** Running balance, signed the way the party's own book reads it. */
  balanceInr: number;
}

export interface PartyStatement {
  partyId: string;
  partyName: string | null;
  kind: 'customer' | 'vendor' | 'unknown';
  openingBalanceInr: number;
  rows: PartyStatementRow[];
  totalDebitInr: number;
  totalCreditInr: number;
  /** Positive = they owe you (customer) / you owe them (vendor). */
  closingBalanceInr: number;
}

/**
 * Everything that has passed through one party's khata, oldest first, with a
 * running balance. Read straight from the append-only ledger, so the statement
 * can never disagree with the entries that produced it.
 */
export async function getPartyStatement(partyId: string): Promise<PartyStatement | null> {
  if (!partyId) return null;

  const client = await createSupabaseServerClient();

  const [{ data: customer }, { data: vendor }] = await Promise.all([
    client.from('erp_customers').select('id, name, opening_balance_inr').eq('id', partyId).maybeSingle(),
    client.from('erp_vendors').select('id, name, opening_balance_inr').eq('id', partyId).maybeSingle(),
  ]);

  const kind: PartyStatement['kind'] = customer ? 'customer' : vendor ? 'vendor' : 'unknown';
  const partyName: string | null = customer?.name ?? vendor?.name ?? null;
  const opening = num(customer?.opening_balance_inr ?? vendor?.opening_balance_inr);

  const { data, error } = await client
    .from('ledger_entries')
    .select('*')
    .eq('party_id', partyId)
    .order('created_at', { ascending: true })
    .limit(1000);

  if (error) return null;

  // A customer's book grows with a debit; a vendor's payable grows with a credit.
  const sign = kind === 'vendor' ? -1 : 1;
  let running = round2(opening * sign);
  let totalDebit = 0;
  let totalCredit = 0;

  const rows: PartyStatementRow[] = (data ?? []).map((row) => {
    const debit = num(row.debit_inr);
    const credit = num(row.credit_inr);
    totalDebit = round2(totalDebit + debit);
    totalCredit = round2(totalCredit + credit);
    running = round2(running + (debit - credit) * sign);
    return {
      id: row.id,
      entryDate: row.entry_date,
      accountType: row.account_type,
      voucherType: row.voucher_type,
      voucherRef: row.voucher_ref,
      narration: row.narration,
      debitInr: debit,
      creditInr: credit,
      balanceInr: running,
    };
  });

  return {
    partyId,
    partyName,
    kind,
    openingBalanceInr: round2(opening * sign),
    rows,
    totalDebitInr: totalDebit,
    totalCreditInr: totalCredit,
    closingBalanceInr: running,
  };
}

/* ==========================================================================
 * Document detail, controlled status, and credit/debit notes
 * ========================================================================== */

export interface ErpDocumentItem {
  id: string;
  position: number;
  description: string;
  gradeOrSpec: string | null;
  hsn: string | null;
  stockItemId: string | null;
  quantity: number;
  uom: string;
  ratePerUnit: number;
  taxableValue: number;
  gstRatePct: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  lineTotalInr: number;
}

export interface ErpDocumentStatusEvent {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  actor: string | null;
  note: string | null;
  createdAt: string;
}

export interface DocumentDetail {
  document: ErpDocument;
  items: ErpDocumentItem[];
  /** Every ledger row this document produced (the sale/purchase voucher and any notes). */
  ledger: ErpLedgerEntry[];
  /** The status history, oldest first — written by the 019 trigger, read-only here. */
  events: ErpDocumentStatusEvent[];
  /** Total of credit notes and debit notes already posted against it. */
  creditNotesInr: number;
  debitNotesInr: number;
  /** True once any IN movement has been posted against this document. */
  received: boolean;
}

/**
 * One document with its lines and the ledger rows it produced.
 *
 * Scoped by RLS: another merchant's id simply returns nothing, so the caller
 * cannot tell "not yours" from "does not exist".
 */
export async function getDocument(documentId: string): Promise<DocumentDetail | null> {
  if (!documentId) return null;

  const client = await createSupabaseServerClient();

  const { data: doc, error } = await client
    .from('erp_documents')
    .select('*')
    .eq('id', documentId)
    .maybeSingle();

  if (error || !doc) return null;

  const [{ data: itemRows }, { data: ledgerRows }, { data: eventRows }, { data: movementRows }] = await Promise.all([
    client
      .from('erp_document_items')
      .select('*')
      .eq('document_id', documentId)
      .order('position', { ascending: true }),
    client
      .from('ledger_entries')
      .select('*')
      .eq('document_id', documentId)
      .order('created_at', { ascending: true }),
    // Written by the migration-019 trigger; a plain tenant-scoped read here.
    client
      .from('erp_document_status_events')
      .select('id, from_status, to_status, actor, note, created_at')
      .eq('document_id', documentId)
      .order('created_at', { ascending: true }),
    client.from('stock_movements').select('id').eq('document_id', documentId).limit(1),
  ]);

  const items: ErpDocumentItem[] = (itemRows ?? []).map((row) => ({
    id: row.id,
    position: row.position,
    description: row.description,
    gradeOrSpec: row.grade_or_spec,
    hsn: row.hsn,
    stockItemId: row.stock_item_id ?? null,
    quantity: num(row.quantity),
    uom: row.uom,
    ratePerUnit: num(row.rate_per_unit),
    taxableValue: num(row.taxable_value),
    gstRatePct: num(row.gst_rate_pct),
    cgstInr: num(row.cgst_inr),
    sgstInr: num(row.sgst_inr),
    igstInr: num(row.igst_inr),
    lineTotalInr: num(row.line_total_inr),
  }));

  const ledger: ErpLedgerEntry[] = (ledgerRows ?? []).map((row) => ({
    id: row.id,
    entryDate: row.entry_date,
    accountType: row.account_type,
    partyName: row.party_name,
    voucherType: row.voucher_type,
    voucherRef: row.voucher_ref,
    narration: row.narration,
    debitInr: num(row.debit_inr),
    creditInr: num(row.credit_inr),
    createdAt: row.created_at,
  }));

  const sumType = (t: string) =>
    round2(
      ledger
        .filter((l) => l.voucherType === t)
        .reduce((s, l) => s + Math.max(l.debitInr, l.creditInr), 0)
    );

  return {
    document: {
      id: doc.id,
      docType: doc.doc_type as DocumentType,
      docNumber: doc.doc_number,
      docDate: doc.doc_date,
      dueDate: doc.due_date,
      customerId: doc.customer_id ?? null,
      vendorId: doc.vendor_id ?? null,
      partyName: doc.party_name,
      partyGstin: doc.party_gstin,
      subtotalInr: num(doc.subtotal_inr),
      freightInr: num(doc.freight_inr),
      loadingInr: num(doc.loading_inr),
      discountInr: num(doc.discount_inr),
      cgstInr: num(doc.cgst_inr),
      sgstInr: num(doc.sgst_inr),
      igstInr: num(doc.igst_inr),
      grandTotalInr: num(doc.grand_total_inr),
      status: doc.status,
      isInterstate: Boolean(doc.is_interstate),
      notes: doc.notes,
    },
    items,
    ledger,
    events: (eventRows ?? []).map((row) => ({
      id: row.id,
      fromStatus: row.from_status,
      toStatus: row.to_status,
      actor: row.actor,
      note: row.note,
      createdAt: row.created_at,
    })),
    creditNotesInr: sumType('CREDIT_NOTE'),
    debitNotesInr: sumType('DEBIT_NOTE'),
    received: (movementRows ?? []).length > 0,
  };
}

/*
 * The status vocabulary and the legal transition graph live in `@/lib/docStatus`
 * — a module with no imports at all — so the client can share them without
 * pulling this server-only file into its bundle. Re-exported here so callers
 * that already hold this module keep one import.
 */
export { DOCUMENT_STATUSES, LEGAL_DOC_TRANSITIONS, canTransitionDocument } from '@/lib/docStatus';
export type { DocumentStatus } from '@/lib/docStatus';

/**
 * Move a document's status along the legal graph.
 *
 * Only the `status` column is ever written — the amounts are read back from
 * the row and never re-sent, so an issued bill cannot be re-priced by this
 * path. The update is guarded by the status we read, so a concurrent change
 * fails loudly instead of silently overwriting someone else's decision.
 */
export async function updateDocumentStatus(input: {
  documentId: string;
  status: DocumentStatus;
}): Promise<Result<{ from: string; to: string }>> {
  if (!input.documentId) return { ok: false, error: 'Missing document.' };
  if (!DOCUMENT_STATUSES.includes(input.status)) return { ok: false, error: 'Unknown status.' };

  const detail = await getDocument(input.documentId);
  if (!detail) return { ok: false, error: 'That document is not in your trade desk.' };

  const from = detail.document.status;
  if (from === input.status) return { ok: true, data: { from, to: input.status } };

  if (!canTransitionDocument(from, input.status)) {
    return { ok: false, error: `A ${from} document cannot move to ${input.status}.` };
  }

  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('erp_documents')
    .update({ status: input.status })
    .eq('id', input.documentId)
    .eq('status', from)
    .select('id, status');

  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) {
    return { ok: false, error: 'The document changed while you were working. Reload and try again.' };
  }

  return { ok: true, data: { from, to: input.status } };
}

export interface AdjustmentNoteInput {
  documentId: string;
  kind: 'CREDIT_NOTE' | 'DEBIT_NOTE';
  amountInr: number;
  reason?: string | null;
  entryDate?: string | null;
}

/**
 * Post a credit note or debit note against an issued document.
 *
 * The note is an ordinary balanced voucher appended to `ledger_entries` — the
 * original sale/purchase voucher is never touched, and the document's stored
 * amounts are never rewritten. That is how a correction is meant to work: a
 * credit note to a customer debits `sales` and credits the customer, so their
 * receivable drops and the books stay balanced.
 *
 * Notes are capped at the document total (less any notes already posted), so a
 * correction can never turn into a hidden over-credit.
 */
export async function postAdjustmentNote(
  input: AdjustmentNoteInput
): Promise<Result<{ voucherRef: string; posted: number; notes: string[] }>> {
  if (input.kind !== 'CREDIT_NOTE' && input.kind !== 'DEBIT_NOTE') {
    return { ok: false, error: 'Unknown note type.' };
  }

  const amount = round2(num(input.amountInr));
  if (amount <= 0) return { ok: false, error: 'Amount must be greater than zero.' };

  const detail = await getDocument(input.documentId);
  if (!detail) return { ok: false, error: 'That document is not in your trade desk.' };

  const doc = detail.document;
  if (doc.docType === 'PROFORMA') {
    return { ok: false, error: 'A proforma carries no ledger voucher, so there is nothing to adjust.' };
  }
  if (doc.status === 'DRAFT') {
    return { ok: false, error: 'Issue the document before posting a note against it.' };
  }

  const alreadyNoted = round2(detail.creditNotesInr + detail.debitNotesInr);
  const headroom = round2(doc.grandTotalInr - alreadyNoted);
  if (amount > headroom) {
    return {
      ok: false,
      error: `Notes already total ${alreadyNoted} against a document of ${doc.grandTotalInr}. At most ${headroom} more can be adjusted.`,
    };
  }

  const isPurchase = doc.docType === 'PURCHASE_ORDER';
  const isCredit = input.kind === 'CREDIT_NOTE';

  // A credit note reduces the value we billed / were billed; a debit note
  // increases it. Which side of the ledger moves depends on the direction.
  const lines: LedgerLine[] = isPurchase
    ? isCredit
      ? [
          { accountType: 'vendor', partyId: doc.vendorId, partyName: doc.partyName, debitInr: amount, narration: 'Vendor credit note' },
          { accountType: 'purchase', partyName: doc.partyName, creditInr: amount, narration: 'Purchase reduced' },
        ]
      : [
          { accountType: 'purchase', partyName: doc.partyName, debitInr: amount, narration: 'Purchase increased' },
          { accountType: 'vendor', partyId: doc.vendorId, partyName: doc.partyName, creditInr: amount, narration: 'Vendor debit note' },
        ]
    : isCredit
      ? [
          { accountType: 'sales', partyName: doc.partyName, debitInr: amount, narration: 'Sales reduced' },
          {
            accountType: 'customer',
            partyId: doc.customerId,
            partyName: doc.partyName,
            creditInr: amount,
            narration: input.reason?.trim() || 'Credit note',
          },
        ]
      : [
          {
            accountType: 'customer',
            partyId: doc.customerId,
            partyName: doc.partyName,
            debitInr: amount,
            narration: input.reason?.trim() || 'Debit note',
          },
          { accountType: 'sales', partyName: doc.partyName, creditInr: amount, narration: 'Sales increased' },
        ];

  const existing = detail.ledger.filter((l) => l.voucherType === input.kind).length;
  const ref = `${isCredit ? 'CN' : 'DN'}-${doc.docNumber}-${existing + 1}`;

  const posted = await postLedgerEntries({
    voucherType: input.kind,
    voucherRef: ref,
    documentId: doc.id,
    entryDate: input.entryDate || null,
    narration: `${ref} — ${doc.partyName ?? 'party'}${input.reason?.trim() ? ` (${input.reason.trim()})` : ''}`,
    lines,
  });

  if (!posted.ok) return { ok: false, error: posted.error };

  const notes: string[] = [];
  if (doc.status === 'PAID' && isCredit) {
    notes.push('This document is marked PAID — a credit note reduces the amount owed, so consider reopening it to PARTIAL.');
  }
  if (doc.status === 'CANCELLED') {
    notes.push('This document is CANCELLED; the note only corrects the ledger, not the cancellation.');
  }

  return { ok: true, data: { voucherRef: ref, posted: posted.data?.posted ?? 0, notes } };
}

/* ==========================================================================
 * Goods receipt against a purchase order
 * ========================================================================== */

export interface ReceivePurchaseOrderLine {
  documentItemId: string;
  /** How much of this line actually arrived. */
  quantity: number;
}

export interface ReceivePurchaseOrderInput {
  documentId: string;
  /** Omit to receive every line in full. */
  lines?: ReceivePurchaseOrderLine[];
  /**
   * Book the balanced PURCHASE voucher as well. Defaults to true; skipped
   * automatically when the document already has a PURCHASE voucher, so the
   * payable can never be counted twice.
   */
  postLedger?: boolean;
  entryDate?: string | null;
}

export interface ReceivePurchaseOrderResult {
  received: { documentItemId: string; sku: string; quantity: number; balanceAfter: number | null }[];
  /** Lines that carry no stock item, so there is nothing to move. */
  skipped: string[];
  /** Still outstanding per line after this receipt. */
  outstanding: { description: string; quantity: number; uom: string }[];
  receiptValueInr: number;
  ledgerPosted: number;
  ledgerRef: string | null;
  notes: string[];
}

/**
 * Receive a purchase order into stock: an `IN` movement per line (append-only,
 * and the trigger keeps `stock_items.quantity` in step), plus an optional
 * balanced PURCHASE voucher so stock and the vendor payable move together.
 *
 * Guards, because a goods receipt is the easiest place to double-count:
 *   * only a `PURCHASE_ORDER` can be received;
 *   * it must have been issued (not DRAFT) and not cancelled;
 *   * a document that already has a movement against it is refused outright, so
 *     a double-click cannot receive the same goods twice;
 *   * the voucher is only posted when the document has none yet.
 *
 * Nothing is ever edited: a mistake is corrected with an opposite movement (or
 * a credit/debit note), never by rewriting the receipt.
 */
export async function receivePurchaseOrder(
  input: ReceivePurchaseOrderInput
): Promise<Result<ReceivePurchaseOrderResult>> {
  const merchant = await bootstrapMerchant();
  if (!merchant.ok || !merchant.data) return { ok: false, error: merchant.error ?? 'No tenant.' };
  if (!input.documentId) return { ok: false, error: 'Missing document.' };

  const detail = await getDocument(input.documentId);
  if (!detail) return { ok: false, error: 'That document is not in your trade desk.' };

  const doc = detail.document;
  if (doc.docType !== 'PURCHASE_ORDER') {
    return { ok: false, error: 'Only a purchase order can be received into stock.' };
  }
  if (doc.status === 'DRAFT') {
    return { ok: false, error: 'Issue the purchase order before receiving against it.' };
  }
  if (doc.status === 'CANCELLED') {
    return { ok: false, error: 'A cancelled purchase order cannot be received.' };
  }
  if (detail.received) {
    return { ok: false, error: 'This purchase order has already been received into stock. Post a correcting movement instead.' };
  }

  const overrides = new Map((input.lines ?? []).map((l) => [l.documentItemId, num(l.quantity)]));
  const notes: string[] = [];
  const skipped: string[] = [];
  const outstanding: ReceivePurchaseOrderResult['outstanding'] = [];

  // What is actually arriving, line by line.
  const plan: { item: ErpDocumentItem; quantity: number }[] = [];
  for (const item of detail.items) {
    const wanted = overrides.has(item.id) ? overrides.get(item.id)! : item.quantity;
    const qty = round2(Math.min(Math.max(wanted, 0), item.quantity));
    if (qty <= 0) {
      outstanding.push({ description: item.description, quantity: item.quantity, uom: item.uom });
      continue;
    }
    if (!item.stockItemId) {
      skipped.push(item.description);
      continue;
    }
    plan.push({ item, quantity: qty });
    const left = round2(item.quantity - qty);
    if (left > 0) outstanding.push({ description: item.description, quantity: left, uom: item.uom });
  }

  if (plan.length === 0) {
    return {
      ok: false,
      error: skipped.length
        ? 'None of the lines on this purchase order are linked to a stock item, so there is nothing to receive.'
        : 'Nothing to receive: every line was zero.',
    };
  }

  // --- 1. Stock IN, one movement per line. ---------------------------------
  const received: ReceivePurchaseOrderResult['received'] = [];
  const stock = await listStockItems();
  const byId = new Map(stock.map((s) => [s.id, s]));

  for (const { item, quantity } of plan) {
    const moved = await postStockMovement({
      stockItemId: item.stockItemId!,
      movementType: 'IN',
      quantityDelta: quantity,
      documentId: doc.id,
      reason: `GRN ${doc.docNumber}`,
    });
    if (!moved.ok) {
      return {
        ok: false,
        error: `Stock receipt failed after ${received.length} line(s): ${moved.error} Post a correcting movement rather than editing.`,
      };
    }
    received.push({
      documentItemId: item.id,
      sku: byId.get(item.stockItemId!)?.sku ?? '',
      quantity,
      balanceAfter: moved.data?.balanceAfter ?? null,
    });
  }

  // --- 2. The purchase voucher, valued at what actually arrived. -----------
  // Line totals are stored for the full line quantity, so a partial receipt is
  // valued pro-rata rather than re-priced.
  const receiptValueInr = round2(
    plan.reduce((s, { item, quantity }) => {
      if (item.quantity <= 0) return s + item.lineTotalInr;
      return s + (item.lineTotalInr * quantity) / item.quantity;
    }, 0)
  );

  let ledgerPosted = 0;
  let ledgerRef: string | null = null;
  const alreadyBooked = detail.ledger.some((l) => l.voucherType === 'PURCHASE');

  if (input.postLedger === false) {
    notes.push('No purchase voucher was booked — remember to record the payable.');
  } else if (alreadyBooked) {
    notes.push('A purchase voucher already exists for this purchase order, so none was added.');
  } else if (receiptValueInr > 0) {
    ledgerRef = `GRN-${doc.docNumber}`;
    const posted = await postLedgerEntries({
      voucherType: 'PURCHASE',
      voucherRef: ledgerRef,
      documentId: doc.id,
      entryDate: input.entryDate || doc.docDate,
      narration: `${ledgerRef} — ${doc.partyName ?? 'vendor'}`,
      lines: [
        {
          accountType: 'purchase',
          partyName: doc.partyName,
          debitInr: receiptValueInr,
          narration: 'Goods received',
        },
        {
          accountType: 'vendor',
          partyId: doc.vendorId,
          partyName: doc.partyName,
          creditInr: receiptValueInr,
          narration: 'Payable',
        },
      ],
    });
    if (!posted.ok) {
      return {
        ok: false,
        error: `Stock was received, but the purchase voucher failed: ${posted.error} Post a correcting voucher rather than editing.`,
      };
    }
    ledgerPosted = posted.data?.posted ?? 0;
  }

  if (skipped.length) {
    notes.push(`Not received (no stock item linked): ${skipped.join(', ')}.`);
  }
  if (outstanding.length) {
    notes.push('This is a partial receipt — the rest is still outstanding.');
  }
  if (outstanding.length === 0 && ledgerPosted > 0) {
    notes.push('Fully received. Consider marking the purchase order PAID once the vendor is settled.');
  }

  return {
    ok: true,
    data: { received, skipped, outstanding, receiptValueInr, ledgerPosted, ledgerRef, notes },
  };
}

/* ==========================================================================
 * Reports — the fetching half.
 *
 * All of the maths lives in `lib/reportMath.ts`, which has no client, no React
 * and no `next/*` import, so it can be exercised with fixtures. This function
 * only reads the rows (tenant-scoped by RLS, like every other read here) and
 * hands them over. Nothing in the report path writes.
 * ========================================================================== */

export type {
  AgeingRow,
  CreditLimitRow,
  Daybook,
  DaybookRow,
  DeskReports,
  GstAdjustmentRow,
  GstSummary,
  GstSummaryRow,
  ReceivableAgeing,
} from '@/lib/reportMath';

/**
 * GST summary, daybook, receivable ageing and the credit-limit report.
 *
 * The ageing is "as of today" and ignores the period — a balance that is 100
 * days old is 100 days old whether you are looking at last month or this one.
 * Everything else respects `from`/`to`.
 */
export async function getReports(input?: { from?: string | null; to?: string | null }): Promise<DeskReports> {
  const period = defaultPeriod(input?.from, input?.to);
  const asOf = new Date().toISOString().slice(0, 10);
  const client = await createSupabaseServerClient();

  const [{ data: docRows }, { data: ledgerRows }, { data: customerRows }, { data: ageingRows }] =
    await Promise.all([
    client
      .from('erp_documents')
      .select('*')
      .gte('doc_date', period.from)
      .lte('doc_date', period.to)
      .order('doc_date', { ascending: true }),
    // The ledger is read whole: the ageing needs the full history, and the
    // period filter is applied in the pure builders.
    client.from('ledger_entries').select('*').order('created_at', { ascending: true }),
    client.from('erp_customers').select('id, name, credit_limit_inr, opening_balance_inr'),
    // Phase D0 — ageing is read from the view, never re-derived here. The view
    // buckets by due date and splits opening/advance out, and it applies the
    // caller's own RLS (security_invoker = true).
    client
      .from('v_receivables_ageing' as never)
      .select('party_id, party_name, party_company, kind, bucket, amount_inr, age_days'),
  ]);

  return buildReports({
    docs: (docRows ?? []) as ReportDocRow[],
    ledger: (ledgerRows ?? []) as ReportLedgerRow[],
    customers: (customerRows ?? []) as ReportCustomerRow[],
    ageingRows: (ageingRows ?? []) as unknown as AgeingViewRow[],
    period,
    asOf,
  });
}

/* ==========================================================================
 * Stock depth — the fetching half.
 *
 * All of the maths (FIFO lot ageing, valuation, slow-moving, the reversal a
 * correction should post) lives in `lib/stockMath.ts`, which has no client, no
 * React and no `next/*` import, so it can be exercised with fixtures.
 *
 * Nothing here edits a movement: `stock_movements` is append-only and the
 * balance is trigger-maintained, so a correction is a new opposite row.
 * ========================================================================== */

export type { StockDepthRow, StockLot } from '@/lib/stockMath';

/** The most movements any one read will pull. Ageing beyond this needs paging. */
export const STOCK_MOVEMENT_WINDOW = 2000;

export interface StockMovementHistoryRow {
  id: string;
  movementType: string;
  quantityDelta: number;
  balanceAfter: number | null;
  reason: string | null;
  documentId: string | null;
  /** The raising document's number, when the movement came from one. */
  documentNumber: string | null;
  createdAt: string;
  /** What a guided reversal would post. */
  reversalQuantityDelta: number;
  reversalReason: string;
  reversible: boolean;
  blockedReason?: string;
}

export interface StockItemDetail {
  item: StockDepthRow;
  /** Newest first, for display. */
  movements: StockMovementHistoryRow[];
}

export interface StockDepth {
  asOf: string;
  slowDays: number;
  rows: StockDepthRow[];
  lowStock: StockDepthRow[];
  slowMoving: StockDepthRow[];
  totals: { items: number; valueInr: number; belowReorder: number; slowMoving: number };
  movementCount: number;
  /** True when the movement window was hit, so the age is a recent-window age. */
  truncated: boolean;
}

/**
 * Valuation, FIFO age and the two worklists (low stock, slow moving).
 *
 * The movement read is capped at `STOCK_MOVEMENT_WINDOW` newest rows; when the
 * cap is hit `truncated` is set so the UI can say the age is window-based.
 */
export async function getStockDepth(): Promise<StockDepth> {
  const client = await createSupabaseServerClient();
  const asOf = new Date().toISOString().slice(0, 10);

  const [{ data: itemRows }, { data: moveRows }] = await Promise.all([
    client.from('stock_items').select('*').order('sku', { ascending: true }).limit(500),
    client
      .from('stock_movements')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(STOCK_MOVEMENT_WINDOW),
  ]);

  const items = (itemRows ?? []) as StockItemRow[];
  // Newest first for the window, oldest first for the FIFO replay.
  const movements = ((moveRows ?? []) as StockMovementRow[]).slice().reverse();
  const rows = buildStockDepth(items, movements, asOf);

  return {
    asOf,
    slowDays: SLOW_MOVING_DAYS,
    rows,
    lowStock: lowStockWorklist(rows),
    slowMoving: slowMovingWorklist(rows),
    totals: stockTotals(rows),
    movementCount: movements.length,
    truncated: movements.length >= STOCK_MOVEMENT_WINDOW,
  };
}

/** One item with its full movement history and the reversal each row would post. */
export async function getStockItemDetail(stockItemId: string): Promise<StockItemDetail | null> {
  if (!stockItemId) return null;
  const client = await createSupabaseServerClient();
  const asOf = new Date().toISOString().slice(0, 10);

  const { data: itemRow } = await client.from('stock_items').select('*').eq('id', stockItemId).maybeSingle();
  if (!itemRow) return null;

  const { data: moveRows } = await client
    .from('stock_movements')
    .select('*')
    .eq('stock_item_id', stockItemId)
    .order('created_at', { ascending: true });

  const movements = (moveRows ?? []) as StockMovementRow[];
  const [item] = buildStockDepth([itemRow as StockItemRow], movements, asOf);

  const docIds = [...new Set(movements.map((m) => m.document_id).filter((id): id is string => Boolean(id)))];
  const docNumbers = new Map<string, string>();
  if (docIds.length > 0) {
    const { data: docRows } = await client.from('erp_documents').select('id, doc_number').in('id', docIds);
    for (const d of docRows ?? []) docNumbers.set(d.id as string, d.doc_number as string);
  }

  const history: StockMovementHistoryRow[] = movements
    .slice()
    .reverse()
    .map((m) => {
      const rev = reversalFor(m);
      const check = canReverse(m, item.quantity);
      return {
        id: m.id,
        movementType: m.movement_type,
        quantityDelta: num(m.quantity_delta),
        balanceAfter: m.balance_after === null || m.balance_after === undefined ? null : num(m.balance_after),
        reason: m.reason ?? null,
        documentId: m.document_id ?? null,
        documentNumber: m.document_id ? docNumbers.get(m.document_id) ?? null : null,
        createdAt: m.created_at,
        reversalQuantityDelta: rev.quantityDelta,
        reversalReason: rev.reason,
        reversible: check.ok,
        blockedReason: check.reason,
      };
    });

  return { item, movements: history };
}

/**
 * Post the guided correction for a movement: a new opposite ADJUST row.
 *
 * Refused when it would take the item below zero — goods that have since been
 * despatched cannot be un-received. A movement that came from a document is
 * reversed for stock only; its ledger voucher is untouched, because the ledger is
 * append-only too and a money correction is a credit/debit note.
 */
export async function reverseStockMovement(input: {
  movementId: string;
  reason?: string;
}): Promise<Result<{ balanceAfter: number; quantityDelta: number }>> {
  if (!input.movementId) return { ok: false, error: 'Missing movement.' };

  const client = await createSupabaseServerClient();
  const { data: movement } = await client
    .from('stock_movements')
    .select('*')
    .eq('id', input.movementId)
    .maybeSingle();
  if (!movement) return { ok: false, error: 'That movement is not in your trade desk.' };

  const { data: item } = await client
    .from('stock_items')
    .select('id, sku, quantity')
    .eq('id', movement.stock_item_id)
    .maybeSingle();
  if (!item) return { ok: false, error: 'The stock item for that movement is no longer in your trade desk.' };

  const check = canReverse(movement as StockMovementRow, num(item.quantity));
  if (!check.ok) return { ok: false, error: check.reason ?? 'That movement cannot be reversed.' };

  const rev = reversalFor(movement as StockMovementRow);
  const reason = input.reason?.trim() || rev.reason;

  const { data, error } = await client
    .from('stock_movements')
    .insert({
      merchant_id: movement.merchant_id,
      stock_item_id: movement.stock_item_id,
      movement_type: 'ADJUST',
      quantity_delta: rev.quantityDelta,
      reason,
    })
    .select('balance_after')
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? 'The reversal could not be posted.' };

  return { ok: true, data: { balanceAfter: num(data.balance_after), quantityDelta: rev.quantityDelta } };
}
