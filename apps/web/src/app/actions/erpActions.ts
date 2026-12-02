'use server';

import {
  AdjustmentNoteInput,
  DocumentDetail,
  DocumentItemInput,
  DocumentStatus,
  DocumentType,
  ErpCustomer,
  ErpDocument,
  ErpMember,
  ErpSnapshot,
  ErpStockItem,
  ErpVendor,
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
  DeskReports,
  Result,
  StockDepth,
  StockItemDetail,
  InviteStatus,
  bootstrapMerchant,
  createCustomer,
  createDocument,
  createStockItem,
  createVendor,
  getDocument,
  getPartyStatement,
  getReports,
  getSnapshot,
  getStockDepth,
  getStockItemDetail,
  reverseStockMovement,
  inviteMember,
  issueDocument,
  listMembers,
  nextDocumentNumber,
  postAdjustmentNote,
  postLedgerEntries,
  postPayment,
  postReceipt,
  postStockMovement,
  receivePurchaseOrder,
  removeMember,
  updateDocumentStatus,
  updateMemberRole,
  updateMerchantSettings,
} from '@/services/erpService';

/**
 * Trade-desk ERP server actions — Module 3.
 *
 * The client never sends a merchant id: each action resolves the caller's own
 * tenant from the session inside `erpService`, and the `is_merchant_member()`
 * RLS policies enforce the same rule in the database. So one merchant cannot
 * read or write another merchant's customers, stock, documents or ledger.
 */

export async function loadCrmSnapshotAction(): Promise<ErpSnapshot> {
  return getSnapshot();
}

export async function listMembersAction(): Promise<ErpMember[]> {
  return listMembers();
}

/**
 * The caller's own merchant profile (bootstrap-if-missing).
 *
 * Used by the standalone bill generator to prefill the *sender* from the real
 * tenant instead of shipping someone's identity in the bundle.
 */
export async function loadMerchantAction(): Promise<Merchant | null> {
  const merchant = await bootstrapMerchant();
  return merchant.ok ? merchant.data ?? null : null;
}

export async function addCustomerAction(input: {
  name: string;
  companyName?: string | null;
  gstin?: string | null;
  phone?: string | null;
  city?: string | null;
  creditLimitInr?: number;
  openingBalanceInr?: number;
}): Promise<Result<ErpCustomer>> {
  return createCustomer(input);
}

export async function addVendorAction(input: {
  name: string;
  millName?: string | null;
  category?: string | null;
  city?: string | null;
  gstin?: string | null;
  phone?: string | null;
  openingBalanceInr?: number;
}): Promise<Result<ErpVendor>> {
  return createVendor(input);
}

export async function addStockItemAction(input: {
  sku: string;
  description: string;
  grade?: string | null;
  hsn?: string | null;
  uom?: string;
  quantity?: number;
  reorderLevel?: number;
  avgCostPerUnit?: number;
}): Promise<Result<ErpStockItem>> {
  return createStockItem(input);
}

export async function postStockMovementAction(input: {
  stockItemId: string;
  movementType: MovementType;
  quantityDelta: number;
  documentId?: string | null;
  reason?: string | null;
}): Promise<Result<{ id: string; balanceAfter: number | null }>> {
  return postStockMovement(input);
}

export async function postLedgerAction(input: {
  voucherType: string;
  voucherRef?: string | null;
  documentId?: string | null;
  entryDate?: string | null;
  narration?: string | null;
  lines: LedgerLine[];
}): Promise<Result<{ posted: number }>> {
  return postLedgerEntries(input);
}

export async function peekDocumentNumberAction(docType: DocumentType): Promise<string> {
  return nextDocumentNumber(docType);
}

export async function createErpDocumentAction(input: {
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
  return createDocument(input);
}

/**
 * The 3-tap 4-in-1 issue: document + items + stock deduction + balanced udhaar
 * voucher. All four effects are merchant-scoped by the caller's session.
 */
export async function issueDocumentAction(input: IssueDocumentInput): Promise<Result<IssueDocumentResult>> {
  return issueDocument(input);
}

/* ---- team membership (migration 017 policies + 018 invite RPC) ---------- */

export async function inviteMemberAction(input: {
  email: string;
  role: MerchantRole;
}): Promise<Result<{ status: InviteStatus }>> {
  return inviteMember(input);
}

export async function updateMemberRoleAction(input: {
  memberId: string;
  role: MerchantRole;
}): Promise<Result<ErpMember>> {
  return updateMemberRole(input);
}

export async function removeMemberAction(input: { memberId: string }): Promise<Result<{ removed: true }>> {
  return removeMember(input);
}

/* ---- merchant settings -------------------------------------------------- */

export async function updateMerchantSettingsAction(input: MerchantSettingsInput): Promise<Result<Merchant>> {
  return updateMerchantSettings(input);
}

/* ---- khata receipts / payments + statement ------------------------------ */

export async function postReceiptAction(
  input: KhataVoucherInput
): Promise<Result<{ posted: number; voucherRef: string }>> {
  return postReceipt(input);
}

export async function postPaymentAction(
  input: KhataVoucherInput
): Promise<Result<{ posted: number; voucherRef: string }>> {
  return postPayment(input);
}

export async function loadPartyStatementAction(partyId: string): Promise<PartyStatement | null> {
  return getPartyStatement(partyId);
}

/* ---- document detail, status and adjustment notes ----------------------- */

/** One document with its lines and the ledger rows it produced. */
export async function loadDocumentAction(documentId: string): Promise<DocumentDetail | null> {
  return getDocument(documentId);
}

/** Move a document's status along the legal transition graph. */
export async function updateDocumentStatusAction(input: {
  documentId: string;
  status: DocumentStatus;
}): Promise<Result<{ from: string; to: string }>> {
  return updateDocumentStatus(input);
}

/** Post a credit note or debit note (a new, balanced, append-only voucher). */
export async function postAdjustmentNoteAction(
  input: AdjustmentNoteInput
): Promise<Result<{ voucherRef: string; posted: number; notes: string[] }>> {
  return postAdjustmentNote(input);
}

/**
 * Receive a purchase order into stock: IN movements + an optional balanced
 * PURCHASE voucher. Refuses a second receipt of the same document.
 */
export async function receivePurchaseOrderAction(
  input: ReceivePurchaseOrderInput
): Promise<Result<ReceivePurchaseOrderResult>> {
  return receivePurchaseOrder(input);
}

/* ---- reports ------------------------------------------------------------ */

/** GST summary, daybook, receivable ageing and the credit-limit report. */
export async function loadReportsAction(input?: {
  from?: string | null;
  to?: string | null;
}): Promise<DeskReports> {
  return getReports(input);
}

/* ---- stock depth -------------------------------------------------------- */

/** Valuation, FIFO age, the low-stock and slow-moving worklists. */
export async function loadStockDepthAction(): Promise<StockDepth> {
  return getStockDepth();
}

/** One item with its append-only movement history. */
export async function loadStockItemAction(stockItemId: string): Promise<StockItemDetail | null> {
  return getStockItemDetail(stockItemId);
}

/** Post the guided correction for a movement (a new opposite ADJUST row). */
export async function reverseStockMovementAction(input: {
  movementId: string;
  reason?: string;
}): Promise<Result<{ balanceAfter: number; quantityDelta: number }>> {
  return reverseStockMovement(input);
}
