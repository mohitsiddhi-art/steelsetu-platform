import { randomBytes, randomUUID } from 'crypto';
import { supabase } from '@/lib/supabase';
import { createSupabaseServerClient } from '@/lib/supabaseServer';
import { getStaffIdentity } from '@/services/authService';
import { STAFF_SETTABLE_STAGES, canStaffMove } from '@/lib/quoteStage';
import { computeQuoteTotals, lineTotal } from '@/lib/quoteMath';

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
  | 'withdrawn'
  // Phase B pipeline stages (migration 030). `won` is written only by
  // `place_order_from_quote()`, once an order exists for the quote.
  | 'rate_locked'
  | 'negotiation'
  | 'won';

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
  // There is deliberately no `supplierName`: a buyer-facing quote must not carry
  // the mill's name (Phase C compliance rule). The desk keeps provenance by id.
  buyerName?: string | null;
  buyerCompany?: string | null;
  /**
   * Which confidential supplier offer this quote was priced from (the desk's
   * award step). Recorded for provenance and never rendered to a buyer — the
   * mill's NAME is not carried at all, only the id.
   */
  sourceSupplierQuoteId?: string | null;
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
  // There is deliberately no `supplier_name`: migration 040 removed the key from
  // `get_quote_by_token()`'s payload, so a buyer-facing quote cannot carry the
  // mill's name even if a future surface tries to render it.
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
  rfqReference: string | null;
  subtotalInr: number | null;
  freightInr: number | null;
  gstPct: number | null;
  totalInr: number | null;
  validUntil: string | null;
  issuedAt: string;
  items: MyQuoteItem[];
}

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

  // One shared implementation (`lib/quoteMath`) so a buyer quote and a supplier
  // offer price the same lines identically. GST is on subtotal + freight.
  const { subtotal, freight, gstPct, gstAmount, total } = computeQuoteTotals({
    lines,
    freightInr: input.freightInr,
    gstPct: input.gstPct,
  });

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
    // Provenance only: the mill is recorded by id for the desk's own records,
    // and its NAME is never written onto a buyer-facing quote. Migration 040 also
    // removed the `supplier_name` key from `get_quote_by_token()`, so the field is
    // absent from the payload as well — the boundary, not just the render.
    supplier_id: input.supplierId ?? null,
    supplier_name: null,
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
    source_supplier_quote_id: input.sourceSupplierQuoteId ?? null,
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
    line_total_inr: lineTotal(l),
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

/* ------------------------------------------------------------------ *
 * Phase B — the desk's pipeline view
 * ------------------------------------------------------------------ */

/** A quote as listed on the staff pipeline (staff RLS decides visibility). */
export interface StaffQuote {
  id: string;
  quoteRef: string;
  token: string;
  status: QuoteStatus;
  buyerName: string | null;
  buyerCompany: string | null;
  supplierName: string | null;
  rfqReference: string | null;
  totalInr: number | null;
  issuedAt: string;
  validUntil: string | null;
  updatedAt: string;
}

/** Every quote the signed-in staff member may see, newest first. */
export async function getStaffQuotes(): Promise<StaffQuote[]> {
  const client = await createSupabaseServerClient();

  const { data, error } = await client
    .from('quotes')
    .select(
      'id, quote_ref, token, status, buyer_name, buyer_company, supplier_name, rfq_reference, total_inr, issued_at, valid_until, updated_at'
    )
    .order('issued_at', { ascending: false })
    .limit(200);

  if (error) {
    console.error('[quoteService] getStaffQuotes failed:', error.message);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    quoteRef: row.quote_ref,
    token: row.token,
    status: row.status as QuoteStatus,
    buyerName: row.buyer_name,
    buyerCompany: row.buyer_company,
    supplierName: row.supplier_name,
    rfqReference: row.rfq_reference,
    totalInr: row.total_inr,
    issuedAt: row.issued_at,
    validUntil: row.valid_until,
    updatedAt: row.updated_at,
  }));
}

export interface AdvanceStageResult {
  ok: boolean;
  error?: string;
  status?: QuoteStatus;
}

/**
 * Move a quote to another pipeline stage — staff only.
 *
 * Two independent refusals protect the price: the transition table in
 * `lib/quoteStage.ts` (which mirrors migration 030) and the `quotes` staff
 * UPDATE RLS policy, which drops the write for a non-staff session. This
 * function touches `status` and pre-appends a desk note — never a rate, a
 * line, or a total. `won` is rejected here on purpose: only
 * `place_order_from_quote()` may set it, so won always means "an order exists".
 */
export async function advanceQuoteStage(input: {
  quoteId: string;
  to: QuoteStatus;
  note?: string | null;
}): Promise<AdvanceStageResult> {
  const staff = await getStaffIdentity();
  if (!staff) return { ok: false, error: 'not_staff' };

  const to = input.to;
  if (to === 'won') return { ok: false, error: 'won_is_earned' };
  if (!STAFF_SETTABLE_STAGES.includes(to)) return { ok: false, error: 'bad_stage' };

  const client = await createSupabaseServerClient();

  const { data: current, error: readError } = await client
    .from('quotes')
    .select('id, status, notes')
    .eq('id', input.quoteId)
    .maybeSingle();

  if (readError) {
    console.error('[quoteService] advanceQuoteStage read failed:', readError.message);
    return { ok: false, error: 'unavailable' };
  }
  if (!current) return { ok: false, error: 'not_found' };

  const from = current.status as QuoteStatus;
  if (!canStaffMove(from, to)) return { ok: false, error: 'illegal_transition', status: from };

  const note = input.note?.trim();
  if (note && note.length > 500) return { ok: false, error: 'note_too_long' };

  const { data: updated, error: writeError } = await client
    .from('quotes')
    .update({
      status: to,
      notes: note ? `${`Desk: ${note}`}\n${current.notes ?? ''}`.trimEnd() : current.notes,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.quoteId)
    .select('status')
    .maybeSingle();

  if (writeError) {
    console.error('[quoteService] advanceQuoteStage write failed:', writeError.message);
    return { ok: false, error: 'unavailable' };
  }
  // A staff RLS miss is not an error — it is an empty result. Fail closed.
  if (!updated) return { ok: false, error: 'forbidden' };

  return { ok: true, status: updated.status as QuoteStatus };
}
