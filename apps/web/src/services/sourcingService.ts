import { randomBytes, randomUUID } from 'crypto';
import { createSupabaseServerClient } from '@/lib/supabaseServer';
import { computeQuoteTotals, lineTotal } from '@/lib/quoteMath';

/**
 * The Seller Centre's marketplace side — Phase C.
 *
 * Two rules shape everything here:
 *
 * 1. **A seller never reads a buyer.** The requirement inbox is the SECURITY
 *    DEFINER projection `supplier_matched_requirements()`, whose select list
 *    simply does not contain buyer_name / company_name / gst_number / user_id.
 *    There is no `rfq_inquiries` read in this file at all — not even scoped —
 *    so there is nothing here that could be widened into one.
 *
 * 2. **`supplier_id` is derived, never accepted.** The client sends an offer's
 *    content, never whose offer it is. The id comes from the caller's own row in
 *    `supplier_accounts` (RLS: `user_id = auth.uid()`) and is then checked
 *    against the distribution being answered. A mismatch fails closed.
 *
 * Writes happen in the order the database's guards expect: quote header → items
 * → distribution flip LAST. PostgREST gives no cross-call transaction, so a
 * failure part-way leaves a *draft* (or an unflipped distribution), never a
 * false "quoted".
 */

export type DistributionStatus = 'sent' | 'viewed' | 'quoted' | 'declined' | 'no_response';
export type OfferStatus = 'draft' | 'submitted' | 'withdrawn' | 'selected' | 'rejected';
export type OfferRateBasis = 'MT' | 'unit';

/** An anonymised requirement, exactly as the projection returns it. */
export interface MatchedRequirement {
  distributionId: string;
  rfqReference: string;
  productName: string | null;
  category: string | null;
  grade: string | null;
  sizeMm: number | null;
  spec: string | null;
  quantityTons: number | null;
  deliveryPincode: string | null;
  deliveryWindow: string | null;
  raisedOn: string | null;
  distributionStatus: DistributionStatus;
  sentAt: string | null;
}

export interface SupplierOfferLine {
  position: number;
  productId: string | null;
  productName: string;
  sku: string | null;
  grade: string | null;
  sizeMm: number | null;
  quantityTons: number;
  ratePerTonInr: number;
  lineTotalInr: number;
  leadTimeDays: number | null;
  notes: string | null;
}

export interface SupplierOffer {
  id: string;
  quoteRef: string;
  distributionId: string | null;
  rfqId: string;
  /** The owning mill. The caller's own id — RLS guarantees it is theirs. */
  supplierId: string;
  /** Resolved from the anonymised projection — never from the buyer's row. */
  rfqReference: string | null;
  status: OfferStatus;
  rateBasis: OfferRateBasis;
  currency: string;
  subtotalInr: number | null;
  freightInr: number;
  gstPct: number;
  totalInr: number | null;
  leadTimeDays: number | null;
  validUntil: string | null;
  notes: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: SupplierOfferLine[];
}

export interface OfferLineInput {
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

export interface SaveOfferInput {
  distributionId: string;
  rateBasis: OfferRateBasis;
  freightInr: number;
  gstPct: number;
  validUntil?: string | null;
  leadTimeDays?: number | null;
  notes?: string | null;
  lines: OfferLineInput[];
}

export interface OfferResult {
  ok: boolean;
  error?: string;
  offerId?: string;
  quoteRef?: string;
  /**
   * Set when the offer itself was saved but the distribution row could not be
   * flipped (the LAST write). The offer stands and the desk sees it; this says
   * the routing badge may lag.
   */
  distributionWarning?: string;
}

/** `SS-SO-YYYY-XXXX` — a supplier OFFER, deliberately distinct from a `SS-QT` quote. */
export function generateOfferRef(): string {
  const rand = randomBytes(3).toString('hex').toUpperCase().slice(0, 4);
  return `SS-SO-${new Date().getFullYear()}-${rand}`;
}

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** The signed-in auth user id, or `null`. */
async function currentUserId(client: SupabaseServerClient): Promise<string | null> {
  const { data } = await client.auth.getClaims();
  return data?.claims?.sub ?? null;
}

/**
 * The mills the signed-in user may act for — read from their OWN rows.
 *
 * `supplier_accounts` RLS is `user_id = auth.uid()`, so this cannot return
 * anyone else's membership even if the filter were dropped. Phase C allows one
 * membership per user in practice; the array keeps the 1:N shape the table
 * supports (team/branch access).
 */
export async function getMySupplierIds(client?: SupabaseServerClient): Promise<string[]> {
  const sb = client ?? (await createSupabaseServerClient());
  const { data, error } = await sb.from('supplier_accounts').select('supplier_id').limit(20);
  if (error) {
    console.error('[sourcingService] membership read failed:', error.message);
    return [];
  }
  return (data ?? []).map((r) => r.supplier_id);
}

/* ================================================================== *
 * Reading
 * ================================================================== */

/** The anonymised requirement inbox for the signed-in mill member. */
export async function getMatchedRequirements(): Promise<MatchedRequirement[]> {
  const client = await createSupabaseServerClient();

  const { data, error } = await client.rpc('supplier_matched_requirements');
  if (error) {
    console.error('[sourcingService] matched requirements failed:', error.message);
    return [];
  }

  return (data ?? []).map((row) => ({
    distributionId: row.distribution_id,
    rfqReference: row.rfq_reference,
    productName: row.product_name,
    category: row.category,
    grade: row.grade,
    sizeMm: row.size_mm,
    spec: row.spec,
    quantityTons: row.quantity_tons,
    deliveryPincode: row.delivery_pincode,
    deliveryWindow: row.delivery_window,
    raisedOn: row.raised_on,
    distributionStatus: row.distribution_status as DistributionStatus,
    sentAt: row.sent_at,
  }));
}

async function itemsFor(client: SupabaseServerClient, offerIds: string[]) {
  const byOffer = new Map<string, SupplierOfferLine[]>();
  if (offerIds.length === 0) return byOffer;

  const { data, error } = await client
    .from('supplier_quote_items')
    .select('*')
    .in('supplier_quote_id', offerIds)
    .order('position', { ascending: true });

  if (error) {
    console.error('[sourcingService] offer items failed:', error.message);
    return byOffer;
  }

  for (const item of data ?? []) {
    const list = byOffer.get(item.supplier_quote_id) ?? [];
    list.push({
      position: item.position,
      productId: item.product_id,
      productName: item.product_name ?? '',
      sku: item.sku,
      grade: item.grade,
      sizeMm: item.size_mm,
      quantityTons: item.quantity_tons ?? 0,
      ratePerTonInr: item.rate_per_ton_inr ?? 0,
      lineTotalInr: item.line_total_inr ?? 0,
      leadTimeDays: item.lead_time_days,
      notes: item.notes,
    });
    byOffer.set(item.supplier_quote_id, list);
  }
  return byOffer;
}

/**
 * The mill's own offers, newest first.
 *
 * `rfq_reference` is joined in from the anonymised projection rather than read
 * off the buyer's row — the offers table stores only `rfq_id`, and a seller has
 * no business reading `rfq_inquiries`.
 */
export async function getMyOffers(): Promise<SupplierOffer[]> {
  const client = await createSupabaseServerClient();

  const { data, error } = await client
    .from('supplier_quotes')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    console.error('[sourcingService] offers read failed:', error.message);
    return [];
  }

  const rows = data ?? [];
  const [itemsByOffer, requirements] = await Promise.all([
    itemsFor(client, rows.map((r) => r.id)),
    rows.some((r) => r.distribution_id) ? getMatchedRequirements() : Promise.resolve([]),
  ]);

  const refByDistribution = new Map(
    requirements.map((r) => [r.distributionId, r.rfqReference])
  );

  return rows.map((row) => ({
    id: row.id,
    quoteRef: row.quote_ref,
    distributionId: row.distribution_id,
    rfqId: row.rfq_id,
    supplierId: row.supplier_id,
    rfqReference: row.distribution_id ? refByDistribution.get(row.distribution_id) ?? null : null,
    status: row.status as OfferStatus,
    rateBasis: row.rate_basis as OfferRateBasis,
    currency: row.currency,
    subtotalInr: row.subtotal_inr,
    freightInr: Number(row.freight_inr ?? 0),
    gstPct: Number(row.gst_pct ?? 0),
    totalInr: row.total_inr,
    leadTimeDays: row.lead_time_days,
    validUntil: row.valid_until,
    notes: row.notes,
    submittedAt: row.submitted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: itemsByOffer.get(row.id) ?? [],
  }));
}

/** One offer, scoped to the caller by RLS. */
export async function getOfferById(offerId: string): Promise<SupplierOffer | null> {
  const client = await createSupabaseServerClient();

  const { data, error } = await client
    .from('supplier_quotes')
    .select('*')
    .eq('id', offerId)
    .maybeSingle();

  if (error || !data) return null;

  const itemsByOffer = await itemsFor(client, [data.id]);

  return {
    id: data.id,
    quoteRef: data.quote_ref,
    distributionId: data.distribution_id,
    rfqId: data.rfq_id,
    supplierId: data.supplier_id,
    rfqReference: null,
    status: data.status as OfferStatus,
    rateBasis: data.rate_basis as OfferRateBasis,
    currency: data.currency,
    subtotalInr: data.subtotal_inr,
    freightInr: Number(data.freight_inr ?? 0),
    gstPct: Number(data.gst_pct ?? 0),
    totalInr: data.total_inr,
    leadTimeDays: data.lead_time_days,
    validUntil: data.valid_until,
    notes: data.notes,
    submittedAt: data.submitted_at,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
    items: itemsByOffer.get(data.id) ?? [],
  };
}

/* ================================================================== *
 * Writing
 * ================================================================== */

function cleanLines(lines: OfferLineInput[]) {
  return (lines ?? []).filter(
    (l) => l && String(l.productName ?? '').trim() && Number(l.quantityTons) > 0
  );
}

function itemRows(offerId: string, lines: OfferLineInput[]) {
  return lines.map((l, index) => ({
    supplier_quote_id: offerId,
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
}

/**
 * Resolve the mill for a distribution — from membership, and only membership.
 *
 * Reads the caller's own `supplier_accounts` rows, reads the distribution (RLS
 * admits only the caller's own), and requires the two to agree. Either read
 * coming back empty is a refusal, not a silent default.
 */
async function resolveSupplierFor(
  client: SupabaseServerClient,
  distributionId: string
): Promise<{ ok: true; supplierId: string; rfqId: string; distributionStatus: DistributionStatus } | { ok: false; error: string }> {
  const { data: distribution, error } = await client
    .from('rfq_distributions')
    .select('id, rfq_id, supplier_id, status')
    .eq('id', distributionId)
    .maybeSingle();

  if (error) {
    console.error('[sourcingService] distribution read failed:', error.message);
    return { ok: false, error: 'unavailable' };
  }
  // A row the caller may not see is not an error — it is an empty result.
  if (!distribution) return { ok: false, error: 'not_found' };

  const mine = await getMySupplierIds(client);
  if (!mine.includes(distribution.supplier_id)) {
    console.error('[sourcingService] membership mismatch on distribution', distributionId);
    return { ok: false, error: 'forbidden' };
  }

  return {
    ok: true,
    supplierId: distribution.supplier_id,
    rfqId: distribution.rfq_id,
    distributionStatus: distribution.status as DistributionStatus,
  };
}

/**
 * Flip the distribution LAST, after the offer exists.
 *
 * `quoted` needs `supplier_quote_id` (the 039 guard insists), so setting both in
 * one statement is the only shape that satisfies it.
 */
async function flipDistributionToQuoted(
  client: SupabaseServerClient,
  distributionId: string,
  offerId: string
): Promise<string | undefined> {
  const now = new Date().toISOString();
  const { data, error } = await client
    .from('rfq_distributions')
    .update({ status: 'quoted', supplier_quote_id: offerId, responded_at: now, updated_at: now })
    .eq('id', distributionId)
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[sourcingService] distribution flip failed:', error.message);
    return 'The offer was saved, but the requirement could not be marked as quoted. The desk still sees the offer.';
  }
  if (!data) {
    return 'The offer was saved, but the requirement was not updated. The desk still sees the offer.';
  }
  return undefined;
}

/**
 * Promote a draft to `submitted` — deliberately its **own** write.
 *
 * Two reasons, both about what a failure leaves behind:
 *
 *  1. Migration 041 narrows the items policy to a `draft` parent, so the lines
 *     have to be written while the offer is still a draft. Submitting first and
 *     inserting lines afterwards would be refused outright.
 *  2. If this write fails, the offer remains a complete **draft with its lines** —
 *     never a submitted offer with no lines, and never a distribution marked
 *     `quoted` against an offer that was never fully written.
 *
 * The `status = 'draft'` filter makes it atomic: it can only promote from draft,
 * so a double submit changes nothing rather than re-stamping `submitted_at`.
 */
async function promoteToSubmitted(
  client: SupabaseServerClient,
  offerId: string,
  now: string
): Promise<boolean> {
  const { data, error } = await client
    .from('supplier_quotes')
    .update({ status: 'submitted', submitted_at: now, updated_at: now })
    .eq('id', offerId)
    .eq('status', 'draft')
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[sourcingService] promote to submitted failed:', error.message);
    return false;
  }
  return Boolean(data);
}

/**
 * Create an offer, or update one that is still a draft.
 *
 * `submit: false` leaves it a draft the mill can keep editing. `submit: true`
 * writes the content as a draft, puts the lines in, promotes it to `submitted`,
 * and only then flips the distribution to `quoted` — each step safe on its own.
 */
export async function saveOffer(
  input: SaveOfferInput,
  opts: { submit: boolean; offerId?: string }
): Promise<OfferResult> {
  const client = await createSupabaseServerClient();

  const uid = await currentUserId(client);
  if (!uid) return { ok: false, error: 'signInFailed' };

  const lines = cleanLines(input.lines);
  if (lines.length === 0) {
    return { ok: false, error: 'Add at least one line with a name and a quantity.' };
  }

  const resolved = await resolveSupplierFor(client, input.distributionId);
  if (!resolved.ok) return { ok: false, error: resolved.error };

  const { subtotal, freight, gstPct, total } = computeQuoteTotals({
    lines,
    freightInr: input.freightInr,
    gstPct: input.gstPct,
  });
  const now = new Date().toISOString();

  // ---- editing an existing draft -------------------------------------------
  if (opts.offerId) {
    const { data: existing, error: readError } = await client
      .from('supplier_quotes')
      .select('id, status, distribution_id')
      .eq('id', opts.offerId)
      .maybeSingle();

    if (readError || !existing) return { ok: false, error: 'not_found' };

    // The app-level freeze: a submitted offer is edited by revising it, not by
    // rewriting it. (The database permits this until migration 041 tightens the
    // guard; see the report — the UI must not rely on that.)
    if (existing.status !== 'draft') return { ok: false, error: 'frozen' };
    if (existing.distribution_id !== input.distributionId) {
      return { ok: false, error: 'forbidden' };
    }

    // A line cannot be removed: the schema grants no DELETE and keeps withdrawn
    // rows on purpose. Refuse before writing anything rather than leaving the
    // extra rows behind.
    const { data: currentItems } = await client
      .from('supplier_quote_items')
      .select('id, position')
      .eq('supplier_quote_id', opts.offerId);
    if ((currentItems?.length ?? 0) > lines.length) {
      return { ok: false, error: 'lines_cannot_shrink' };
    }

    // STEP 1 — content, while the offer is still a draft. Promotion is a
    // separate write (step 3), so the narrowed items policy never sees a
    // submitted parent.
    const { error: headerError } = await client
      .from('supplier_quotes')
      .update({
        status: 'draft',
        rate_basis: input.rateBasis,
        subtotal_inr: subtotal,
        freight_inr: freight,
        gst_pct: gstPct,
        total_inr: total,
        lead_time_days: input.leadTimeDays ?? null,
        valid_until: input.validUntil || null,
        notes: input.notes?.trim() || null,
        submitted_at: null,
        updated_at: now,
      })
      .eq('id', opts.offerId);

    if (headerError) {
      console.error('[sourcingService] offer update failed:', headerError.message);
      return { ok: false, error: 'unavailable' };
    }

    const byPosition = new Map((currentItems ?? []).map((r) => [r.position, r.id]));
    const rows = itemRows(opts.offerId, lines);
    for (const row of rows) {
      const id = byPosition.get(row.position);
      if (id) {
        const { error } = await client.from('supplier_quote_items').update(row).eq('id', id);
        if (error) {
          console.error('[sourcingService] offer item update failed:', error.message);
          return { ok: false, error: 'items_failed', offerId: opts.offerId };
        }
      } else {
        const { error } = await client.from('supplier_quote_items').insert(row);
        if (error) {
          console.error('[sourcingService] offer item insert failed:', error.message);
          return { ok: false, error: 'items_failed', offerId: opts.offerId };
        }
      }
    }

    // STEP 3 — promote, then flip. Both only on an explicit submit.
    if (opts.submit) {
      const promoted = await promoteToSubmitted(client, opts.offerId, now);
      if (!promoted) {
        // The lines are saved and the offer is still a draft — say so honestly.
        return { ok: false, error: 'unavailable', offerId: opts.offerId };
      }
    }

    const warning = opts.submit
      ? await flipDistributionToQuoted(client, input.distributionId, opts.offerId)
      : undefined;

    return { ok: true, offerId: opts.offerId, distributionWarning: warning };
  }

  // ---- a new offer ----------------------------------------------------------
  const id = randomUUID();
  const quoteRef = generateOfferRef();

  const { error: headerError } = await client.from('supplier_quotes').insert({
    id,
    quote_ref: quoteRef,
    distribution_id: input.distributionId,
    rfq_id: resolved.rfqId,
    // Derived from membership above — never sent by the client.
    supplier_id: resolved.supplierId,
    // Always a draft on insert: the lines land next, and the promotion is a
    // separate write. A failure anywhere leaves a draft, never a broken offer.
    status: 'draft',
    rate_basis: input.rateBasis,
    currency: 'INR',
    subtotal_inr: subtotal,
    freight_inr: freight,
    gst_pct: gstPct,
    total_inr: total,
    lead_time_days: input.leadTimeDays ?? null,
    valid_until: input.validUntil || null,
    notes: input.notes?.trim() || null,
    submitted_at: null,
    created_by: uid,
  });

  if (headerError) {
    console.error('[sourcingService] offer insert failed:', headerError.message);
    return { ok: false, error: 'unavailable' };
  }

  const { error: itemError } = await client
    .from('supplier_quote_items')
    .insert(itemRows(id, lines));

  if (itemError) {
    console.error('[sourcingService] offer items failed:', itemError.message);
    // The header exists as a draft with no lines — say so rather than pretend.
    return { ok: false, error: 'items_failed', offerId: id, quoteRef };
  }

  if (opts.submit) {
    const promoted = await promoteToSubmitted(client, id, now);
    if (!promoted) {
      // Offer + lines exist as a draft; the desk has not been told about it.
      return { ok: false, error: 'unavailable', offerId: id, quoteRef };
    }
  }

  const warning = opts.submit
    ? await flipDistributionToQuoted(client, input.distributionId, id)
    : undefined;

  return { ok: true, offerId: id, quoteRef, distributionWarning: warning };
}

/**
 * Withdraw an offer.
 *
 * Refused once the desk has ruled (selected/rejected) — the 039 guard enforces
 * that too. If the requirement was already marked `quoted` against this offer,
 * it is moved to `declined`, because the mill is no longer offering.
 */
export async function withdrawOffer(offerId: string): Promise<OfferResult> {
  const client = await createSupabaseServerClient();

  const { data: offer, error: readError } = await client
    .from('supplier_quotes')
    .select('id, status, distribution_id')
    .eq('id', offerId)
    .maybeSingle();

  if (readError) return { ok: false, error: 'unavailable' };
  if (!offer) return { ok: false, error: 'not_found' };
  if (offer.status === 'selected' || offer.status === 'rejected') {
    return { ok: false, error: 'frozen_by_desk' };
  }
  if (offer.status === 'withdrawn') return { ok: true, offerId };

  const now = new Date().toISOString();
  const { data: updated, error } = await client
    .from('supplier_quotes')
    .update({ status: 'withdrawn', updated_at: now })
    .eq('id', offerId)
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[sourcingService] withdraw failed:', error.message);
    return { ok: false, error: 'unavailable' };
  }
  if (!updated) return { ok: false, error: 'forbidden' };

  if (offer.distribution_id) {
    // Only if it currently stands as quoted against THIS offer.
    const { error: distError } = await client
      .from('rfq_distributions')
      .update({ status: 'declined', updated_at: now })
      .eq('id', offer.distribution_id)
      .eq('status', 'quoted')
      .eq('supplier_quote_id', offerId);
    if (distError) {
      console.error('[sourcingService] distribution unwind failed:', distError.message);
    }
  }

  return { ok: true, offerId };
}

/**
 * Revise a submitted offer: withdraw the old one and open a NEW draft carrying
 * its contents. History is preserved — the desk keeps the version it reviewed.
 */
export async function reviseOffer(offerId: string): Promise<OfferResult> {
  const client = await createSupabaseServerClient();

  const uid = await currentUserId(client);
  if (!uid) return { ok: false, error: 'signInFailed' };

  const source = await getOfferById(offerId);
  if (!source) return { ok: false, error: 'not_found' };
  if (source.status === 'selected' || source.status === 'rejected') {
    return { ok: false, error: 'frozen_by_desk' };
  }

  const id = randomUUID();
  const quoteRef = generateOfferRef();

  const { error: headerError } = await client.from('supplier_quotes').insert({
    id,
    quote_ref: quoteRef,
    distribution_id: source.distributionId,
    rfq_id: source.rfqId,
    // The source offer's own mill, read under RLS — not "the first membership".
    supplier_id: source.supplierId,
    status: 'draft',
    rate_basis: source.rateBasis,
    currency: 'INR',
    subtotal_inr: source.subtotalInr,
    freight_inr: source.freightInr,
    gst_pct: source.gstPct,
    total_inr: source.totalInr,
    lead_time_days: source.leadTimeDays,
    valid_until: source.validUntil,
    notes: source.notes,
    created_by: uid,
  });

  if (headerError) {
    console.error('[sourcingService] revision insert failed:', headerError.message);
    return { ok: false, error: 'unavailable' };
  }

  const lines: OfferLineInput[] = source.items.map((i) => ({
    productId: i.productId,
    productName: i.productName,
    sku: i.sku,
    grade: i.grade,
    sizeMm: i.sizeMm,
    quantityTons: i.quantityTons,
    ratePerTonInr: i.ratePerTonInr,
    leadTimeDays: i.leadTimeDays,
    notes: i.notes,
  }));

  if (lines.length > 0) {
    const { error: itemError } = await client
      .from('supplier_quote_items')
      .insert(itemRows(id, lines));
    if (itemError) {
      console.error('[sourcingService] revision items failed:', itemError.message);
      return { ok: false, error: 'items_failed', offerId: id, quoteRef };
    }
  }

  // Withdraw the old version only once the revision exists, so a failure never
  // leaves the mill with neither.
  const withdrawn = await withdrawOffer(offerId);
  if (!withdrawn.ok) {
    return { ok: true, offerId: id, quoteRef, distributionWarning: 'withdraw_failed' };
  }

  return { ok: true, offerId: id, quoteRef };
}

/** Mark a requirement as seen. Only ever moves `sent` → `viewed`. */
export async function markRequirementViewed(distributionId: string): Promise<boolean> {
  const client = await createSupabaseServerClient();
  const now = new Date().toISOString();

  const { data, error } = await client
    .from('rfq_distributions')
    .update({ status: 'viewed', viewed_at: now, updated_at: now })
    .eq('id', distributionId)
    .eq('status', 'sent')
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[sourcingService] mark viewed failed:', error.message);
    return false;
  }
  return Boolean(data);
}
