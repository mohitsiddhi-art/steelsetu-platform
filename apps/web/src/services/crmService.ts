'use client';

import {
  addCustomerAction,
  addStockItemAction,
  addVendorAction,
  createErpDocumentAction,
  inviteMemberAction,
  issueDocumentAction,
  listMembersAction,
  loadCrmSnapshotAction,
  loadDocumentAction,
  loadMerchantAction,
  loadPartyStatementAction,
  loadReportsAction,
  loadStockDepthAction,
  loadStockItemAction,
  peekDocumentNumberAction,
  postAdjustmentNoteAction,
  postLedgerAction,
  postPaymentAction,
  postReceiptAction,
  postStockMovementAction,
  receivePurchaseOrderAction,
  removeMemberAction,
  reverseStockMovementAction,
  updateDocumentStatusAction,
  updateMemberRoleAction,
  updateMerchantSettingsAction,
} from '@/app/actions/erpActions';
import {
  loadCreditorsAgeingAction,
  loadReceivablesAgeingAction,
} from '@/app/actions/ageingActions';
import {
  loadMarginByDocumentAction,
  loadPurchaseRegisterAction,
  loadSalesRegisterAction,
} from '@/app/actions/registerActions';
import type { AgeingViewRow } from '@/types/ageing';
import type { MarginRow, PurchaseRegisterRow, SalesRegisterRow } from '@/types/register';
import type {
  AdjustmentNoteInput,
  DeskReports,
  DocumentDetail,
  DocumentItemInput,
  DocumentStatus,
  DocumentType,
  ErpCustomer,
  ErpDocument,
  ErpDocumentItem,
  ErpDocumentStatusEvent,
  ErpMember,
  ErpSnapshot,
  ErpStockItem,
  ErpVendor,
  InviteStatus,
  IssueDocumentInput,
  IssueDocumentResult,
  KhataVoucherInput,
  LedgerLine,
  Merchant,
  MerchantRole,
  MerchantSettingsInput,
  MovementType,
  PartyStatement,
  ReceivePurchaseOrderInput,
  ReceivePurchaseOrderResult,
  Result,
  StockDepth,
  StockDepthRow,
  StockItemDetail,
  StockLot,
} from '@/services/erpService';

/**
 * Trade-desk CRM client layer — Module 3.
 *
 * There is **no browser storage here at all**. Every read and write goes to the
 * server, where `erpService` resolves the caller's own merchant from the
 * session and the `is_merchant_member()` RLS policies scope the rows.
 *
 * This replaces the previous `localStorage` implementation, whose keys were
 * global and unscoped (`steelsetu_crm_customers_v1`, …) — so every visitor on a
 * browser shared a single CRM/Khata/Bill bucket, including a shared `anonymous`
 * one for signed-out sessions. Nothing is cached client-side now, so separate
 * sessions can never read each other's data.
 */

export type {
  AdjustmentNoteInput,
  DeskReports,
  DocumentDetail,
  DocumentItemInput,
  DocumentStatus,
  DocumentType,
  ErpCustomer,
  ErpDocument,
  ErpDocumentItem,
  ErpDocumentStatusEvent,
  ErpMember,
  ErpSnapshot,
  ErpStockItem,
  ErpVendor,
  InviteStatus,
  IssueDocumentInput,
  IssueDocumentResult,
  KhataVoucherInput,
  LedgerLine,
  Merchant,
  MerchantRole,
  MerchantSettingsInput,
  MovementType,
  PartyStatement,
  ReceivePurchaseOrderInput,
  ReceivePurchaseOrderResult,
  Result,
  StockDepth,
  StockDepthRow,
  StockItemDetail,
  StockLot,
};

/** Empty snapshot used before the first load resolves. */
export const EMPTY_CRM_SNAPSHOT: ErpSnapshot = {
  merchant: null,
  customers: [],
  vendors: [],
  stock: [],
  documents: [],
  ledger: [],
};

/** The caller's own tenant, plus its customers, vendors, stock and documents. */
export async function loadCrmSnapshot(): Promise<ErpSnapshot> {
  return loadCrmSnapshotAction();
}

/** The tenant's members and their roles (read-only). */
export async function loadMembers(): Promise<ErpMember[]> {
  return listMembersAction();
}

/** The caller's own merchant profile (bootstrap-if-missing) — for the bill generator. */
export async function loadMerchant(): Promise<Merchant | null> {
  return loadMerchantAction();
}

/**
 * The 3-tap 4-in-1 issue: document + items + stock deduction + balanced udhaar
 * voucher, all scoped to the caller's own tenant.
 */
export async function issueDocument(input: IssueDocumentInput): Promise<Result<IssueDocumentResult>> {
  return issueDocumentAction(input);
}

/* ---- team membership ---------------------------------------------------- */

/** Invite an existing account by email (exact-match, owner-only, status-only reply). */
export async function inviteMember(input: {
  email: string;
  role: MerchantRole;
}): Promise<Result<{ status: InviteStatus }>> {
  return inviteMemberAction(input);
}

export async function updateMemberRole(input: {
  memberId: string;
  role: MerchantRole;
}): Promise<Result<ErpMember>> {
  return updateMemberRoleAction(input);
}

export async function removeMember(input: { memberId: string }): Promise<Result<{ removed: true }>> {
  return removeMemberAction(input);
}

/* ---- merchant settings -------------------------------------------------- */

export async function updateMerchantSettings(input: MerchantSettingsInput): Promise<Result<Merchant>> {
  return updateMerchantSettingsAction(input);
}

/* ---- khata receipts / payments + statement ------------------------------ */

export async function postReceipt(
  input: KhataVoucherInput
): Promise<Result<{ posted: number; voucherRef: string }>> {
  return postReceiptAction(input);
}

export async function postPayment(
  input: KhataVoucherInput
): Promise<Result<{ posted: number; voucherRef: string }>> {
  return postPaymentAction(input);
}

export async function loadPartyStatement(partyId: string): Promise<PartyStatement | null> {
  return loadPartyStatementAction(partyId);
}

/* ---- document detail, status and adjustment notes ----------------------- */

export async function loadDocument(documentId: string): Promise<DocumentDetail | null> {
  return loadDocumentAction(documentId);
}

export async function updateDocumentStatus(input: {
  documentId: string;
  status: DocumentStatus;
}): Promise<Result<{ from: string; to: string }>> {
  return updateDocumentStatusAction(input);
}

export async function postAdjustmentNote(
  input: AdjustmentNoteInput
): Promise<Result<{ voucherRef: string; posted: number; notes: string[] }>> {
  return postAdjustmentNoteAction(input);
}

/**
 * Receive a purchase order into stock (IN movements + optional balanced
 * PURCHASE voucher), scoped to the caller's own tenant.
 */
export async function receivePurchaseOrder(
  input: ReceivePurchaseOrderInput
): Promise<Result<ReceivePurchaseOrderResult>> {
  return receivePurchaseOrderAction(input);
}

/** GST summary, daybook, receivable ageing and the credit-limit report. */
export async function loadReports(input?: { from?: string | null; to?: string | null }): Promise<DeskReports> {
  return loadReportsAction(input);
}

/* ---- Phase E: ageing (read-only, straight from the Phase A views) --------- */

/** Debtors — `v_receivables_ageing`, already FIFO-aged and bucketed. */
export async function loadReceivablesAgeing(): Promise<AgeingViewRow[]> {
  return loadReceivablesAgeingAction();
}

/** Creditors — `v_creditors_ageing`, already FIFO-aged and bucketed. */
export async function loadCreditorsAgeing(): Promise<AgeingViewRow[]> {
  return loadCreditorsAgeingAction();
}

/* ---- Phase D: registers + margin (read-only, straight from the Phase A views) */

/** Sales register — `v_sales_register` (TAX_INVOICE / PROFORMA / CHALLAN). */
export async function loadSalesRegister(): Promise<SalesRegisterRow[]> {
  return loadSalesRegisterAction();
}

/** Purchase register — `v_purchase_register`. */
export async function loadPurchaseRegister(): Promise<PurchaseRegisterRow[]> {
  return loadPurchaseRegisterAction();
}

/** Gross margin per invoice — `v_margin_by_document`. Null margin stays null. */
export async function loadMarginByDocument(): Promise<MarginRow[]> {
  return loadMarginByDocumentAction();
}

/** Valuation, FIFO stock age, and the low-stock / slow-moving worklists. */
export async function loadStockDepth(): Promise<StockDepth> {
  return loadStockDepthAction();
}

/** One stock item with its append-only movement history. */
export async function loadStockItem(stockItemId: string): Promise<StockItemDetail | null> {
  return loadStockItemAction(stockItemId);
}

/** Post the guided correction for a movement (a new opposite ADJUST row). */
export async function reverseStockMovement(input: {
  movementId: string;
  reason?: string;
}): Promise<Result<{ balanceAfter: number; quantityDelta: number }>> {
  return reverseStockMovementAction(input);
}

export async function addCustomer(input: {
  name: string;
  companyName?: string | null;
  gstin?: string | null;
  phone?: string | null;
  city?: string | null;
  creditLimitInr?: number;
  openingBalanceInr?: number;
}): Promise<Result<ErpCustomer>> {
  return addCustomerAction(input);
}

export async function addVendor(input: {
  name: string;
  millName?: string | null;
  category?: string | null;
  city?: string | null;
  gstin?: string | null;
  phone?: string | null;
  openingBalanceInr?: number;
}): Promise<Result<ErpVendor>> {
  return addVendorAction(input);
}

export async function addStockItem(input: {
  sku: string;
  description: string;
  grade?: string | null;
  hsn?: string | null;
  uom?: string;
  quantity?: number;
  reorderLevel?: number;
  avgCostPerUnit?: number;
}): Promise<Result<ErpStockItem>> {
  return addStockItemAction(input);
}

/** Post a stock movement — the only supported way stock moves. */
export async function postStockMovement(input: {
  stockItemId: string;
  movementType: MovementType;
  quantityDelta: number;
  documentId?: string | null;
  reason?: string | null;
}): Promise<Result<{ id: string; balanceAfter: number | null }>> {
  return postStockMovementAction(input);
}

/** Post a balanced double-entry voucher (append-only; corrections are new entries). */
export async function postLedger(input: {
  voucherType: string;
  voucherRef?: string | null;
  documentId?: string | null;
  entryDate?: string | null;
  narration?: string | null;
  lines: LedgerLine[];
}): Promise<Result<{ posted: number }>> {
  return postLedgerAction(input);
}

/** Preview the next sequential document number for this tenant. */
export async function peekDocumentNumber(docType: DocumentType): Promise<string> {
  return peekDocumentNumberAction(docType);
}

export async function createErpDocument(input: {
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
  return createErpDocumentAction(input);
}
