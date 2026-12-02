'use server';

import { createSupabaseServerClient } from '@/lib/supabaseServer';
import { addRfq } from '@/services/rfqService';

/**
 * Guest shortlist → 1-Click structured RFQ.
 *
 * No login required: the INSERT policy on `rfq_inquiries` allows `public`, and
 * `addRfq` writes without asking for the row back (the anon role cannot SELECT
 * it). When a buyer happens to be signed in, their session id is attached from
 * the verified claims so the RFQ also appears in their portal.
 *
 * Reference format: `SS-RFQ-YYYY-XXXX`. `reference_id` is unique, so a rare
 * collision simply regenerates and retries.
 */

export interface ShortlistRfqItem {
  name: string;
  sku?: string;
  tons?: number;
}

export interface ShortlistRfqInput {
  buyerName: string;
  companyName: string;
  gstNumber?: string;
  pincode: string;
  hub?: string;
  items: ShortlistRfqItem[];
  /** Total tonnage across the shortlist. */
  totalTons: number;
}

export interface ShortlistRfqResult {
  ok: boolean;
  error?: string;
  referenceId?: string;
}

function makeReference(): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0');
  return `SS-RFQ-${new Date().getFullYear()}-${rand}`;
}

async function resolveSessionUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data?.claims) return null;
    return data.claims.sub ?? null;
  } catch {
    return null;
  }
}

export async function submitShortlistRfqAction(
  input: ShortlistRfqInput
): Promise<ShortlistRfqResult> {
  const buyerName = String(input.buyerName ?? '').trim();
  const companyName = String(input.companyName ?? '').trim();
  const gstNumber = String(input.gstNumber ?? '').trim().toUpperCase();
  const pincode = String(input.pincode ?? '').trim();
  const hub = String(input.hub ?? '').trim();
  const items = Array.isArray(input.items) ? input.items.filter((i) => i && i.name) : [];
  const totalTons = Number(input.totalTons);

  if (!buyerName) return { ok: false, error: 'Please enter your name.' };
  if (!companyName) return { ok: false, error: 'Please enter your company / firm.' };
  if (!/^\d{6}$/.test(pincode)) return { ok: false, error: 'Delivery pincode must be 6 digits.' };
  if (items.length === 0) return { ok: false, error: 'Your shortlist is empty.' };
  if (items.length > 5) return { ok: false, error: 'A shortlist RFQ supports up to 5 items.' };
  if (!Number.isFinite(totalTons) || totalTons <= 0) {
    return { ok: false, error: 'Enter a total quantity in MT.' };
  }

  const specLines = items
    .map((i) => `${i.name}${i.sku ? ` (${i.sku})` : ''}${i.tons ? ` × ${i.tons} MT` : ''}`)
    .join(' | ');
  const customSpecs = `Shortlist (${items.length} items)${hub ? ` | Hub: ${hub}` : ''} — ${specLines}`;

  const userId = await resolveSessionUserId();

  for (let attempt = 0; attempt < 3; attempt++) {
    const referenceId = makeReference();
    const stored = await addRfq({
      referenceId,
      buyerName,
      companyName,
      // GSTIN is optional for a guest lead; blank when not provided. The column
      // is NOT NULL, and an empty string records "not given" honestly.
      gstNumber,
      tons: totalTons,
      productId: null,
      productName: `Shortlist — ${items.length} item(s)`,
      pincode,
      customSpecs,
      status: 'PENDING',
      userId,
    });
    if (stored) return { ok: true, referenceId: stored.referenceId };
  }

  return { ok: false, error: 'Could not register the RFQ. Please try WhatsApp.' };
}
