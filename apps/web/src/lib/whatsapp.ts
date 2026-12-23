import { SteelProduct } from '@/types/steel';
import { ABSENT, formatMm } from '@/lib/format';
import { variantFieldsFor, variantWhatsAppLine, type VariantSelection } from '@/lib/variantConfig';

/**
 * Fallback business number, used when `NEXT_PUBLIC_WHATSAPP_NUMBER` is not
 * set. This is the trade desk's WhatsApp line in international format —
 * country code first, no `+`, no spaces or dashes.
 */
export const DEFAULT_WHATSAPP_NUMBER = '919883051500';

/** The business name buyers are greeted with in the pre-filled message. */
export const BUSINESS_NAME = 'Singhi Enterprises';

/**
 * Resolve the WhatsApp number to link to.
 *
 * Reads `NEXT_PUBLIC_WHATSAPP_NUMBER` and falls back to
 * {@link DEFAULT_WHATSAPP_NUMBER}. The env value is normalised because
 * operators paste these as `+91 98765 43210`, `091-9876543210` and so on,
 * while `wa.me` only accepts bare digits with the country code.
 */
export function getWhatsAppNumber(): string {
  const raw = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '').trim();
  const source = raw || DEFAULT_WHATSAPP_NUMBER;

  // Drop the leading `00` international prefix, keep the country code.
  const digits = source.replace(/^00/, '').replace(/\D/g, '');

  // India writes international numbers with a trunk `0` — `091 98830 51500`.
  // `wa.me` wants the bare country code, so drop it.
  const normalised = digits.replace(/^0(?=91\d{10}$)/, '');

  // A bare 10-digit number is an Indian mobile — assume the +91 default.
  if (normalised.length === 10) return `91${normalised}`;

  return normalised;
}

/** True when a usable number resolved — a link with no digits is useless. */
export function hasWhatsAppNumber(): boolean {
  return getWhatsAppNumber().length > 0;
}

/**
 * Build a `https://wa.me/<number>?text=<message>` link.
 *
 * The message is URL-encoded, so it survives as a query parameter intact.
 */
export function buildWhatsAppUrl(number: string, message: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/**
 * The pre-filled buyer message for a product enquiry.
 *
 * Mirrors the WhatsApp idiom of a one-line spec summary followed by the
 * actual ask, so the trade desk can quote straight off the message.
 */
export function buildProductMessage(product: SteelProduct, variant?: VariantSelection): string {
  const parts = [
    `Hi ${BUSINESS_NAME}, I am interested in ${product.name}`,
    `(${[
      product.brand,
      `${formatMm(product.thicknessMm)}`,
      product.grade,
    ]
      .filter((part) => Boolean(part) && part !== ABSENT)
      .join(', ')})`,
  ];

  const message = `${parts.join(' ')} Please share the best bulk rate for Burrabazar delivery.`;

  // A configured variant appends a spec block. With no variant (every existing
  // caller) the message is byte-identical to before.
  const lines = variant ? variantWhatsAppLine(variant, variantFieldsFor(product.category)) : [];
  if (lines.length === 0) return message;

  return `${message}\n\nSpecification:\n${lines.map((line) => `• ${line}`).join('\n')}`;
}

/** The full WhatsApp deep link for a product, ready to drop into an anchor. */
export function getProductWhatsAppUrl(product: SteelProduct, variant?: VariantSelection): string {
  return buildWhatsAppUrl(getWhatsAppNumber(), buildProductMessage(product, variant));
}

/**
 * The pre-filled confirmation a trader forwards after money has moved.
 *
 * The wording follows the ledger's own vocabulary — an advance is money on
 * account, a receipt/payment is money against dues — so the message a buyer or
 * vendor receives matches the entry that was posted rather than a generic
 * "payment received".
 */
export interface MoneyConfirmInput {
  /** Ledger wording, e.g. "Advance received" or "Bill payment". */
  label: string;
  amountInr: number;
  voucherRef: string;
  partyName?: string;
  /** 'in' = money received from a customer, 'out' = money paid to a vendor. */
  direction?: 'in' | 'out';
}

export function buildMoneyConfirmMessage(input: MoneyConfirmInput): string {
  const amount = `₹${input.amountInr.toLocaleString('en-IN')}`;
  const who = input.partyName?.trim() ? ` — ${input.partyName.trim()}` : '';
  const ref = input.voucherRef?.trim() ? ` (voucher ${input.voucherRef.trim()})` : '';
  const closing =
    input.direction === 'out'
      ? 'Please confirm receipt of this payment.'
      : 'Please confirm this amount is noted against your account.';

  return `Hi, this is to confirm: ${input.label} ${amount}${who}${ref}. ${closing} — ${BUSINESS_NAME}`;
}

/** Ready-to-drop wa.me link for a money confirmation. */
export function getMoneyConfirmWhatsAppUrl(input: MoneyConfirmInput): string {
  return buildWhatsAppUrl(getWhatsAppNumber(), buildMoneyConfirmMessage(input));
}
