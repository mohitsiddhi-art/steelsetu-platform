'use server';

import {
  DocumentItemInput,
  DocumentType,
  ErpCustomer,
  ErpDocument,
  ErpMember,
  ErpSnapshot,
  ErpStockItem,
  ErpVendor,
  IssueDocumentInput,
  IssueDocumentResult,
  LedgerLine,
  Merchant,
  MovementType,
  Result,
  bootstrapMerchant,
  createCustomer,
  createDocument,
  createStockItem,
  createVendor,
  getSnapshot,
  issueDocument,
  listMembers,
  nextDocumentNumber,
  postLedgerEntries,
  postStockMovement,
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
