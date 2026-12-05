/**
 * In-app notification shapes.
 *
 * Mirrors `public.notifications` (migration 029). The row is immutable except
 * `read_at`, so there is no "edit" concept here — a notification is created once
 * and only ever marked read.
 */
export type NotificationKind =
  | 'receipt_invoice' // money received against dues
  | 'receipt_advance' // money received on account (advance)
  | 'payment_invoice' // money paid against a vendor bill
  | 'payment_advance' // money paid in advance
  | 'document_issued' // an ERP document was issued
  | 'system';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  href: string | null;
  amountInr: number | null;
  voucherRef: string | null;
  partyName: string | null;
  readAt: string | null;
  createdAt: string;
}

/** The words a trader reads, not the enum. */
export const NOTIFICATION_KIND_LABEL: Record<NotificationKind, string> = {
  receipt_invoice: 'Invoice receipt',
  receipt_advance: 'Advance received',
  payment_invoice: 'Bill payment',
  payment_advance: 'Advance paid',
  document_issued: 'Document issued',
  system: 'Update',
};

/** Which way the money moved — drives the colour on the feed row. */
export const NOTIFICATION_KIND_DIRECTION: Record<NotificationKind, 'in' | 'out' | 'none'> = {
  receipt_invoice: 'in',
  receipt_advance: 'in',
  payment_invoice: 'out',
  payment_advance: 'out',
  document_issued: 'none',
  system: 'none',
};

/** True for the four money kinds — only these get the WhatsApp confirmation. */
export function isMoneyNotification(kind: NotificationKind): boolean {
  return (
    kind === 'receipt_invoice' ||
    kind === 'receipt_advance' ||
    kind === 'payment_invoice' ||
    kind === 'payment_advance'
  );
}
