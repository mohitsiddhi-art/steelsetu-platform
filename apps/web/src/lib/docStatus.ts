/**
 * Document status vocabulary and the legal transition graph — client-safe.
 *
 * This lives outside `erpService` on purpose: the service is server-only (it
 * imports `next/headers` through the Supabase server client), so a client
 * component that needs the status list must not reach into it. This module has
 * no imports at all, which keeps it usable from both sides and keeps the graph
 * in exactly one place.
 *
 * The database constrains the *set* of allowed values
 * (`erp_documents_status_check` = DRAFT / ISSUED / PAID / PARTIAL / CANCELLED)
 * but not the order, so the order lives here — and `erpService` enforces it.
 */

export const DOCUMENT_STATUSES = ['DRAFT', 'ISSUED', 'PAID', 'PARTIAL', 'CANCELLED'] as const;

export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/**
 * The statuses a document may move to from its current one.
 *
 * `PAID → PARTIAL` is deliberately allowed: a credit note reduces what the
 * party owes, so a document that was fully settled can legitimately stop being
 * settled. `CANCELLED` is terminal — a cancellation is undone with a credit
 * note (a new entry), never by reopening the document.
 */
export const LEGAL_DOC_TRANSITIONS: Record<DocumentStatus, DocumentStatus[]> = {
  DRAFT: ['ISSUED', 'CANCELLED'],
  ISSUED: ['PARTIAL', 'PAID', 'CANCELLED'],
  PARTIAL: ['PAID', 'CANCELLED'],
  PAID: ['PARTIAL', 'CANCELLED'],
  CANCELLED: [],
};

/** True when `to` is a legal next status for `from`. */
export function canTransitionDocument(from: string, to: string): boolean {
  const allowed = LEGAL_DOC_TRANSITIONS[from as DocumentStatus];
  return Array.isArray(allowed) && allowed.includes(to as DocumentStatus);
}

/** The statuses the UI may offer for a document currently in `from`. */
export function nextDocumentStatuses(from: string): DocumentStatus[] {
  return LEGAL_DOC_TRANSITIONS[from as DocumentStatus] ?? [];
}
