import { randomBytes, randomUUID } from 'crypto';
import { supabase } from '@/lib/supabase';
import { createSupabaseServerClient } from '@/lib/supabaseServer';
import { getStaffIdentity } from '@/services/authService';

/**
 * Quotation data access — Module 2, Part A.
 *
 * Server-only by design: creating a quote needs a staff JWT (the `quotes` RLS
 * policies are staff-write), and reading a private quote link goes through the
 * `get_quote_by_token()` SECURITY DEFINER RPC so there is never a public table
 * read. Client components call the server actions in `app/actions/quoteActions`
 * instead of importing this module.
 *
 * Rate integrity: every rate is written once, at issue, and the totals are
 * stored. Nothing here recomputes or overwrites an issued price.
 */

export type RateBasis = 'ex_mill' | 'delivered';
export type QuoteStatus =
  | 'issued'
  | 'viewed'
  | 'accepted'
  | 'rejected'
  | 'expired'
  | 'withdrawn';

export interface QuoteLine {
  productId?: string | null;
  productName: string;
  sku?: string | null;
  grade?: string | null;
  sizeMm?: number | null;
  quantityTons: number;
  ratePerTonInr: number;
  leadTimeDays?: number | null;
  notes?: string | null;
}

export interface CreateQuoteInput {
  rfqId?: string | null;
  rfqReference?: string | null;
  supplierId?: string | null;
  supplierName?: string | null;
  buyerName?: string | null;
  buyerCompany?: string | null;
  rateBasis: RateBasis;
  freightInr: number;
  gstPct: number;
  validUntil?: string | null;
  notes?: string | null;
  lines: QuoteLine[];
}

export interface CreateQuoteResult {
  ok: boolean;
  error?: string;
  id?: string;
  quoteRef?: string;
  token?: string;
  subtotal?: number;
  freight?: number;
  gstAmount?: number;
  total?: number;
}

/** Buyer-facing shape returned by `get_quote_by_token()`. */
export interface QuoteView {
  quote_ref: string;
  status: QuoteStatus;
  rate_basis: RateBasis;
  currency: string;
  subtotal_inr: number | null;
  freight_inr: number | null;
  gst_pct: number | null;
  total_inr: number | null;
  valid_until: string | null;
  notes: string | null;
  supplier_name: string | null;
  buyer_name: string | null;
  buyer_company: string | null;
  rfq_reference: string | null;
  issued_at: string | null;
  items: Array<{
    position: number;
    product_name: string;
    sku: string | null;
    grade: string | null;
    size_mm: number | null;
    quantity_tons: number | null;
    rate_per_ton_inr: number | null;
    line_total_inr: number | null;
    lead_time_days: number | null;
    notes: string | null;
  }>;
}

export interface RespondResult {
  ok: boolean;
  error?: string;
  status?: QuoteStatus;
  quoteRef?: string;
}

/** A priced line as shown in the buyer's comparison view. */
export interface MyQuoteItem {
  position: number;
  productName: string;
  sku: string | null;
  grade: string | null;
  sizeMm: number | null;
  quantityTons: number | null;
  ratePerTonInr: number | null;
  lineTotalInr: number | null;
  leadTimeDays: number | null;
}

/** Buyer-facing quote as shown in their own dashboard (owner RLS). */
export interface MyQuote {
  id: string;
  quoteRef: string;
  token: string;
  status: QuoteStatus;
  rateBasis: RateBasis;
  supplierName: string | null;
  rfqReference: string | null;
  subtotalInr: number | null;
  freightInr: number | null;
  gstPct: number | null;
  totalInr: number | null;
  validUntil: string | null;
  issuedAt: string;
  items: MyQuoteItem[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** `SS-QT-YYYY-XXXX` — matches the reference format used across the platform. */
export function generateQuoteRef(): string {
  const rand = randomBytes(3).toString('hex').toUpperCase().slice(0, 4);
  return `SS-QT-${new Date().getFullYear()}-${rand}`;
}

/** An unguessable, URL-safe private-link token. */
export function generateQuoteToken(): string {
  return randomBytes(24).toString('base64url');
}

/**
 * Issue a structured quote against an RFQ. Staff only.
 *
 * Totals are computed once here and stored: subtotal from the locked line
 * rates, then freight, then GST on (subtotal + freight). The quote is written
 * without `RETURNING` — the id is generated up front so the line items can be
 * written in the same call without asking the row back.
 */
export async function createQuote(input: CreateQuoteInput): Promise<CreateQuoteResult> {
  const staff = await getStaffIdentity();
  if (!staff) return { ok: false, error: 'Not authorised. Staff sign-in required.' };

  const lines = (input.lines ?? []).filter(
    (l) => l && String(l.productName ?? '').trim() && Number(l.quantityTons) > 0
  );
  if (lines.length === 0) {
    return { ok: false, error: 'Add at least one line with a name and a quantity.' };
  }

  const subtotal = round2(
    lines.reduce((sum, l) => sum + Number(l.quantityTons) * Number(l.ratePerTonInr || 0), 0)
  );
  const freight = round2(Math.max(0, Number(input.freightInr) || 0));
  const gstPct = Math.min(28, Math.max(0, Number(input.gstPct) || 0));
  const gstAmount = round2(((subtotal + freight) * gstPct) / 100);
  const total = round2(subtotal + freight + gstAmount);

  const id = randomUUID();
  const quoteRef = generateQuoteRef();
  const token = generateQuoteToken();

  const supabaseServerClient = await createSupabaseServerClient();

  const { error: quoteError } = await supabaseServerClient.from('quotes').insert({
    id,
    quote_ref: quoteRef,
    token,
    rfq_id: input.rfqId ?? null,
    rfq_reference: input.rfqReference ?? null,
    supplier_id: input.supplierId ?? null,
    supplier_name: input.supplierName ?? null,
    buyer_name: input.buyerName ?? null,
    buyer_company: input.buyerCompany ?? null,
    status: 'issued',
    rate_basis: input.rateBasis,
    currency: 'INR',
    subtotal_inr: subtotal,
    freight_inr: freight,
    gst_pct: gstPct,
    total_inr: total,
    valid_until: input.validUntil || null,
    notes: input.notes?.trim() || null,
    issued_by: staff.id,
  });

  if (quoteError) {
    console.error('[quoteService] createQuote failed:', quoteError.message);
    return { ok: false, error: 'Could not save the quote. Please retry.' };
  }

  const itemRows = lines.map((l, index) => ({
    quote_id: id,
    position: index + 1,
    product_id: l.productId ?? null,
    product_name: String(l.productName).trim(),
    sku: l.sku?.trim() || null,
    grade: l.grade?.trim() || null,
    size_mm: l.sizeMm ?? null,
    quantity_tons: Number(l.quantityTons),
    rate_per_ton_inr: Number(l.ratePerTonInr || 0),
    line_total_inr: round2(Number(l.quantityTons) * Number(l.ratePerTonInr || 0)),
    lead_time_days: l.leadTimeDays ?? null,
    notes: l.notes?.trim() || null,
  }));

  const { error: itemError } = await supabaseServerClient.from('quote_items').insert(itemRows);
  if (itemError) {
    console.error('[quoteService] quote items failed:', itemError.message);
    // The quote header exists but is unusable without its lines — surface it
    // rather than pretending the quote is complete.
    return { ok: false, error: 'Quote saved but the line items failed. Ask the desk to re-issue.' };
  }

  return { ok: true, id, quoteRef, token, subtotal, freight, gstAmount, total };
}

/**
 * Read a quote by its private token — via the RPC only.
 *
 * The anon client is enough: `get_quote_by_token()` is SECURITY DEFINER and
 * returns buyer-facing fields only. There is deliberately no table read here,
 * so `quotes` keeps its "no public SELECT" posture.
 */
export async function getQuoteByToken(token: string): Promise<QuoteView | null> {
  if (!token || token.length < 8) return null;

  const { data, error } = await supabase.rpc('get_quote_by_token', { p_token: token });

  if (error) {
    console.error('[quoteService] getQuoteByToken failed:', error.message);
    return null;
  }
  if (!data) return null;

  return data as unknown as QuoteView;
}

/**
 * Recipient accepts, or asks for a revision. Token-authorised (works for a
 * signed-out visitor), refuses a non-actionable quote, and never touches rates.
 */
export async function respondToQuote(
  token: string,
  action: 'accept' | 'request_revision',
  note?: string | null
): Promise<RespondResult> {
  if (!token) return { ok: false, error: 'Missing quote token.' };

  const { data, error } = await supabase.rpc('respond_to_quote', {
    p_token: token,
    p_action: action,
    p_note: note?.trim() || null,
  });

  if (error) {
    console.error('[quoteService] respondToQuote failed:', error.message);
    return { ok: false, error: 'unavailable' };
  }

  const payload = (data ?? {}) as {
    ok?: boolean;
    error?: string;
    status?: QuoteStatus;
    quote_ref?: string;
  };

  if (!payload.ok) {
    return { ok: false, error: payload.error ?? 'failed', status: payload.status };
  }

  return { ok: true, status: payload.status, quoteRef: payload.quote_ref };
}

/** The signed-in buyer's own quotes, newest first (owner RLS). */
export async function getMyQuotes(): Promise<MyQuote[]> {
  const client = await createSupabaseServerClient();

  const { data: claims } = await client.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return [];

  const { data, error } = await client
    .from('quotes')
    .select('*')
    .eq('buyer_user_id', userId)
    .order('issued_at', { ascending: false })
    .limit(100);

  if (error) {
    console.error('[quoteService] getMyQuotes failed:', error.message);
    return [];
  }

  const rows = data ?? [];

  // Line items for the buyer's own quotes (owner RLS on quote_items resolves
  // through the parent quote).
  const itemsByQuote = new Map<string, MyQuoteItem[]>();
  if (rows.length > 0) {
    const { data: itemRows, error: itemError } = await client
      .from('quote_items')
      .select('*')
      .in('quote_id', rows.map((r) => r.id))
      .order('position', { ascending: true });

    if (itemError) {
      console.error('[quoteService] getMyQuotes items failed:', itemError.message);
    } else {
      for (const item of itemRows ?? []) {
        const list = itemsByQuote.get(item.quote_id) ?? [];
        list.push({
          position: item.position,
          productName: item.product_name,
          sku: item.sku,
          grade: item.grade,
          sizeMm: item.size_mm,
          quantityTons: item.quantity_tons,
          ratePerTonInr: item.rate_per_ton_inr,
          lineTotalInr: item.line_total_inr,
          leadTimeDays: item.lead_time_days,
        });
        itemsByQuote.set(item.quote_id, list);
      }
    }
  }

  return rows.map((row) => ({
    id: row.id,
    quoteRef: row.quote_ref,
    token: row.token,
    status: row.status as QuoteStatus,
    rateBasis: row.rate_basis as RateBasis,
    supplierName: row.supplier_name,
    rfqReference: row.rfq_reference,
    subtotalInr: row.subtotal_inr,
    freightInr: row.freight_inr,
    gstPct: row.gst_pct,
    totalInr: row.total_inr,
    validUntil: row.valid_until,
    issuedAt: row.issued_at,
    items: itemsByQuote.get(row.id) ?? [],
  }));
}
