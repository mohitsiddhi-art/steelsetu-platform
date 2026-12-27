'use server';

import { revalidatePath } from 'next/cache';
import {
  markRequirementViewed,
  reviseOffer,
  saveOffer,
  withdrawOffer,
  type OfferLineInput,
  type OfferRateBasis,
  type SaveOfferInput,
} from '@/services/sourcingService';

/**
 * Seller Centre write actions (Phase C).
 *
 * The service layer already refuses anyone who is not a member of the mill the
 * distribution belongs to, and derives `supplier_id` from the session — so there
 * is nothing here for a client to spoof. What this layer adds is *shape*: it is
 * the boundary that decides whether a payload is even worth a database call, and
 * it keeps every bound in one place.
 *
 * There is no Zod in the codebase (a known gap), so the checks are explicit and
 * deliberately conservative: this data is a price, and a NaN that reaches the
 * database would become a stored numeric.
 */

export interface SellerOfferActionResult {
  ok: boolean;
  /** A message key the UI translates, or a plain fallback sentence. */
  error?: string;
  offerId?: string;
  quoteRef?: string;
  distributionWarning?: string;
}

const MAX_LINES = 20;
const MAX_NOTE = 2000;
const MAX_RATE = 10_000_000; // ₹1 crore / tonne — far above any real steel rate
const MAX_TONS = 1_000_000;

function isBadId(v: unknown): boolean {
  return typeof v !== 'string' || v.trim().length === 0 || v.length > 64;
}

function num(v: unknown, { min, max }: { min: number; max: number }): number | null {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

/** `YYYY-MM-DD` or nothing. A date the database will accept, or null. */
function validUntil(v: unknown): string | null | undefined {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  return v;
}

function cleanLine(raw: OfferLineInput): OfferLineInput | null {
  if (!raw || typeof raw !== 'object') return null;

  const productName = String(raw.productName ?? '').trim();
  if (!productName || productName.length > 200) return null;

  const quantityTons = num(raw.quantityTons, { min: 0.001, max: MAX_TONS });
  const ratePerTonInr = num(raw.ratePerTonInr, { min: 0, max: MAX_RATE });
  if (quantityTons === null || ratePerTonInr === null) return null;

  const leadTimeDays =
    raw.leadTimeDays === null || raw.leadTimeDays === undefined
      ? null
      : num(raw.leadTimeDays, { min: 0, max: 365 });

  const notes = String(raw.notes ?? '').trim();

  return {
    productId: raw.productId ? String(raw.productId).slice(0, 64) : null,
    productName,
    sku: raw.sku ? String(raw.sku).trim().slice(0, 80) : null,
    grade: raw.grade ? String(raw.grade).trim().slice(0, 80) : null,
    sizeMm: raw.sizeMm === null || raw.sizeMm === undefined ? null : num(raw.sizeMm, { min: 0, max: 5000 }),
    quantityTons,
    ratePerTonInr,
    leadTimeDays,
    notes: notes ? notes.slice(0, MAX_NOTE) : null,
  };
}

function refresh() {
  revalidatePath('/dashboard/seller/matched');
  revalidatePath('/dashboard/seller/offers');
}

/** Create a draft, or update one. `submit` promotes it to the desk. */
export async function saveOfferAction(
  input: SaveOfferInput,
  opts: { submit: boolean; offerId?: string }
): Promise<SellerOfferActionResult> {
  if (!input || isBadId(input.distributionId)) {
    return { ok: false, error: 'Missing the requirement this offer is against.' };
  }
  if (opts?.offerId && isBadId(opts.offerId)) {
    return { ok: false, error: 'Missing the offer to update.' };
  }

  const rawLines = Array.isArray(input.lines) ? input.lines : [];
  if (rawLines.length > MAX_LINES) {
    return { ok: false, error: `An offer can carry at most ${MAX_LINES} lines.` };
  }

  const lines = rawLines.map(cleanLine).filter((l): l is OfferLineInput => l !== null);
  if (lines.length === 0) {
    return { ok: false, error: 'Add at least one line with a product, a quantity and a rate.' };
  }

  const freightInr = num(input.freightInr ?? 0, { min: 0, max: MAX_RATE });
  const gstPct = num(input.gstPct ?? 0, { min: 0, max: 28 });
  if (freightInr === null || gstPct === null) {
    return { ok: false, error: 'Check the freight and GST figures.' };
  }

  const validity = validUntil(input.validUntil);
  if (validity === undefined) {
    return { ok: false, error: 'The validity date must be in YYYY-MM-DD form.' };
  }

  const rateBasis: OfferRateBasis = input.rateBasis === 'unit' ? 'unit' : 'MT';
  const notes = String(input.notes ?? '').trim().slice(0, MAX_NOTE);

  const result = await saveOffer(
    {
      distributionId: input.distributionId,
      rateBasis,
      freightInr,
      gstPct,
      validUntil: validity,
      leadTimeDays:
        input.leadTimeDays === null || input.leadTimeDays === undefined
          ? null
          : num(input.leadTimeDays, { min: 0, max: 365 }),
      notes: notes || null,
      lines,
    },
    { submit: Boolean(opts?.submit), offerId: opts?.offerId }
  );

  if (result.ok) refresh();
  return result;
}

/** Withdraw an offer. Refused once the desk has ruled on it. */
export async function withdrawOfferAction(offerId: string): Promise<SellerOfferActionResult> {
  if (isBadId(offerId)) return { ok: false, error: 'Missing the offer.' };
  const result = await withdrawOffer(offerId);
  if (result.ok) refresh();
  return result;
}

/** Withdraw a submitted offer and open a fresh draft from it. */
export async function reviseOfferAction(offerId: string): Promise<SellerOfferActionResult> {
  if (isBadId(offerId)) return { ok: false, error: 'Missing the offer.' };
  const result = await reviseOffer(offerId);
  if (result.ok) refresh();
  return result;
}

/** Mark a requirement as seen (sent → viewed only). */
export async function markRequirementViewedAction(
  distributionId: string
): Promise<SellerOfferActionResult> {
  if (isBadId(distributionId)) return { ok: false, error: 'Missing the requirement.' };
  const ok = await markRequirementViewed(distributionId);
  if (ok) revalidatePath('/dashboard/seller/matched');
  return { ok };
}
