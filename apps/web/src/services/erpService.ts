import { createSupabaseServerClient } from '@/lib/supabaseServer';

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
 */
export async function bootstrapMerchant(): Promise<Result<Merchant>> {
  const uid = await sessionUserId();
  if (!uid) return { ok: false, error: 'Sign-in required.' };

  const client = await createSupabaseServerClient();

  // 1. Already a member of a tenant? Use the oldest one.
  const { data: memberships, error: memberError } = await client
    .from('merchant_members')
    .select('merchant_id, created_at')
    .eq('user_id', uid)
    .order('created_at', { ascending: true })
    .limit(1);

  if (memberError) return { ok: false, error: memberError.message };

  if (memberships && memberships.length > 0) {
    const { data: existing } = await client
      .from('merchants')
      .select('*')
      .eq('id', memberships[0].merchant_id)
      .maybeSingle();
    if (existing) return { ok: true, data: toMerchant(existing) };
  }

  // 2. Own a tenant but lost the membership row? Return it.
  const { data: owned } = await client
    .from('merchants')
    .select('*')
    .eq('owner_user_id', uid)
    .order('created_at', { ascending: true })
    .limit(1);
  if (owned && owned.length > 0) return { ok: true, data: toMerchant(owned[0]) };

  // 3. Create the tenant, then the owner membership. The membership insert is
  //    the tenancy anchor: without it the helper returns false and every
  //    tenant table stays invisible.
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
  userId: string;
  role: string;
  createdAt: string;
}

/** The tenant's members and their roles (read-only; membership is the model). */
export async function listMembers(): Promise<ErpMember[]> {
  const client = await createSupabaseServerClient();
  const { data, error } = await client
    .from('merchant_members')
    .select('user_id, role, created_at')
    .order('created_at', { ascending: true })
    .limit(100);
  if (error || !data) return [];
  return data.map((row) => ({ userId: row.user_id, role: row.role, createdAt: row.created_at }));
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
