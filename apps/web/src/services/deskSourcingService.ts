import { randomUUID } from 'crypto';
import { createSupabaseServerClient } from '@/lib/supabaseServer';
import { getStaffIdentity } from '@/services/authService';
import { computeQuoteTotals } from '@/lib/quoteMath';

/**
 * The staff side of the marketplace — Phase C Batch 3.
 *
 * This file is deliberately separate from `sourcingService.ts`. That one is
 * written from a mill's point of view and can only ever see its own rows; this
 * one is the desk's, and its whole purpose is to see across mills at once. Mixing
 * them would put two different notions of "who may read this" in one module.
 *
 * Everything here is gated twice, on purpose:
 *   * `requireStaff()` re-checks the **verified** JWT claim, so a forged call
 *     fails here rather than at the database;
 *   * the database checks again — `Staff read/insert/update` policies on the
 *     039 tables, and the two guard triggers, both of which read
 *     `app_metadata.staff` themselves.
 *
 * The desk never edits a mill's offer. It reads offers and writes verdicts —
 * `selected` / `rejected` — which are the only statuses the 039 guard withholds
 * from a mill. That asymmetry is the whole point of the design.
 */

export type DistributionStatus = 'sent' | 'viewed' | 'quoted' | 'declined' | 'no_response';
export type OfferStatus = 'draft' | 'submitted' | 'withdrawn' | 'selected' | 'rejected';

export interface DeskDistribution {
  id: string;
  supplierId: string;
  /** The mill's own name — public, and the desk must know who it asked. */
  supplierName: string | null;
  status: DistributionStatus;
  sentAt: string | null;
  viewedAt: string | null;
  respondedAt: string | null;
  offerId: string | null;
}

export interface DeskRfq {
  id: string;
  referenceId: string;
  buyerName: string | null;
  companyName: string | null;
  productName: string | null;
  tons: number | null;
  pincode: string | null;
  createdAt: string;
  distributions: DeskDistribution[];
  /** Offers the desk has received for this requirement. */
  offerCount: number;
}

export interface DeskOfferItem {
  position: number;
  productName: string | null;
  sku: string | null;
  grade: string | null;
  sizeMm: number | null;
  quantityTons: number | null;
  ratePerTonInr: number | null;
  lineTotalInr: number | null;
  leadTimeDays: number | null;
}

export interface DeskOffer {
  id: string;
  quoteRef: string;
  rfqId: string;
  rfqReference: string | null;
  supplierId: string;
  supplierName: string | null;
  status: OfferStatus;
  rateBasis: string;
  currency: string;
  subtotalInr: number | null;
  freightInr: number;
  gstPct: number;
  totalInr: number | null;
  /**
   * Recomputed with `lib/quoteMath` from the offer's own lines rather than read
   * from `total_inr`, so the desk compares on the same arithmetic the mill's form
   * and the buyer's quote use — and a stored total that drifted is visible.
   */
  landedTotalInr: number;
  /** True when the stored total and the recomputed one disagree. */
  totalMismatch: boolean;
  leadTimeDays: number | null;
  validUntil: string | null;
  notes: string | null;
  submittedAt: string | null;
  createdAt: string;
  items: DeskOfferItem[];
}

export interface DeskResult {
  ok: boolean;
  error?: string;
  /** Per-mill outcome for a routing batch, so one duplicate cannot hide the rest. */
  routed?: { supplierId: string; supplierName: string | null; ok: boolean; reason?: string }[];
}

/** Staff, or nothing. Re-checked here so a forged call never reaches the DB. */
async function requireStaff(): Promise<{ id: string } | null> {
  const staff = await getStaffIdentity();
  return staff ? { id: staff.id } : null;
}

/**
 * The desk's comparison order: **cheapest landed total first**, with
 * `submitted_at` (then `created_at`) breaking ties so the table never reshuffles
 * between renders of equal-priced offers.
 *
 * Exported and pure so it can be tested directly rather than only through a
 * rendered table — the rule the desk relies on should be verifiable on its own.
 */
export function compareOffersByLanded(a: DeskOffer, b: DeskOffer): number {
  const byTotal = a.landedTotalInr - b.landedTotalInr;
  if (byTotal !== 0) return byTotal;
  return (a.submittedAt ?? a.createdAt).localeCompare(b.submittedAt ?? b.createdAt);
}

/* ================================================================== *
 * Reading
 * ================================================================== */

/** Mill names, from the public supplier directory. */
async function supplierNames(
  client: Awaited<ReturnType<typeof createSupabaseServerClient>>
): Promise<Map<string, string>> {
  const { data } = await client.from('suppliers').select('id, name');
  return new Map((data ?? []).map((s) => [s.id, s.name as string]));
}

/**
 * Every RFQ with its routing state.
 *
 * Read as staff: `Allow staff read on rfq_inquiries` is the policy, so this is
 * the desk's own view of the requirement ledger — not something a mill or a
 * buyer can reach.
 */
export async function getDeskRfqs(): Promise<DeskRfq[]> {
  const staff = await requireStaff();
  if (!staff) return [];
  const client = await createSupabaseServerClient();

  const [{ data: rfqRows, error }, { data: distRows }, names] = await Promise.all([
    client
      .from('rfq_inquiries')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100),
    client.from('rfq_distributions').select('*'),
    supplierNames(client),
  ]);

  if (error) {
    console.error('[deskSourcingService] rfq read failed:', error.message);
    return [];
  }

  const rfqs = rfqRows ?? [];
  const rfqIds = new Set(rfqs.map((r) => r.id));
  const offersByRfq = new Map<string, number>();

  const { data: offerRows } = await client.from('supplier_quotes').select('id, rfq_id, status');
  for (const o of offerRows ?? []) {
    if (o.status === 'withdrawn') continue;
    offersByRfq.set(o.rfq_id, (offersByRfq.get(o.rfq_id) ?? 0) + 1);
  }

  const distributionsByRfq = new Map<string, DeskDistribution[]>();
  for (const d of distRows ?? []) {
    if (!rfqIds.has(d.rfq_id)) continue;
    const list = distributionsByRfq.get(d.rfq_id) ?? [];
    list.push({
      id: d.id,
      supplierId: d.supplier_id,
      supplierName: names.get(d.supplier_id) ?? null,
      status: d.status as DistributionStatus,
      sentAt: d.sent_at,
      viewedAt: d.viewed_at,
      respondedAt: d.responded_at,
      offerId: d.supplier_quote_id,
    });
    distributionsByRfq.set(d.rfq_id, list);
  }

  return rfqs.map((r) => ({
    id: r.id,
    referenceId: r.reference_id,
    buyerName: r.buyer_name,
    companyName: r.company_name,
    productName: r.product_name,
    tons: r.tons === null ? null : Number(r.tons),
    pincode: r.delivery_pincode,
    createdAt: r.created_at ?? '',
    distributions: distributionsByRfq.get(r.id) ?? [],
    offerCount: offersByRfq.get(r.id) ?? 0,
  }));
}

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

async function buildOffers(
  client: Client,
  rows: {
    id: string; quote_ref: string; rfq_id: string; supplier_id: string; status: string;
    rate_basis: string; currency: string; subtotal_inr: number | null; freight_inr: number;
    gst_pct: number; total_inr: number | null; lead_time_days: number | null;
    valid_until: string | null; notes: string | null; submitted_at: string | null; created_at: string;
  }[],
  refsByRfq: Map<string, string | null>,
  names: Map<string, string>
): Promise<DeskOffer[]> {
  const byOffer = new Map<string, DeskOfferItem[]>();
  if (rows.length > 0) {
    const { data: items } = await client
      .from('supplier_quote_items')
      .select('*')
      .in('supplier_quote_id', rows.map((r) => r.id))
      .order('position', { ascending: true });

    for (const i of items ?? []) {
      const list = byOffer.get(i.supplier_quote_id) ?? [];
      list.push({
        position: i.position,
        productName: i.product_name,
        sku: i.sku,
        grade: i.grade,
        sizeMm: i.size_mm,
        quantityTons: i.quantity_tons === null ? null : Number(i.quantity_tons),
        ratePerTonInr: i.rate_per_ton_inr === null ? null : Number(i.rate_per_ton_inr),
        lineTotalInr: i.line_total_inr === null ? null : Number(i.line_total_inr),
        leadTimeDays: i.lead_time_days,
      });
      byOffer.set(i.supplier_quote_id, list);
    }
  }

  return rows.map((row) => {
    const items = byOffer.get(row.id) ?? [];

    // The same arithmetic as the mill's form and the buyer's quote.
    const totals = computeQuoteTotals({
      lines: items.map((i) => ({
        quantityTons: i.quantityTons ?? 0,
        ratePerTonInr: i.ratePerTonInr ?? 0,
      })),
      freightInr: Number(row.freight_inr ?? 0),
      gstPct: Number(row.gst_pct ?? 0),
    });

    return {
      id: row.id,
      quoteRef: row.quote_ref,
      rfqId: row.rfq_id,
      rfqReference: refsByRfq.get(row.rfq_id) ?? null,
      supplierId: row.supplier_id,
      supplierName: names.get(row.supplier_id) ?? null,
      status: row.status as OfferStatus,
      rateBasis: row.rate_basis,
      currency: row.currency,
      subtotalInr: row.subtotal_inr,
      freightInr: Number(row.freight_inr ?? 0),
      gstPct: Number(row.gst_pct ?? 0),
      totalInr: row.total_inr,
      landedTotalInr: totals.total,
      totalMismatch: row.total_inr !== null && Math.abs(Number(row.total_inr) - totals.total) > 0.01,
      leadTimeDays: row.lead_time_days,
      validUntil: row.valid_until,
      notes: row.notes,
      submittedAt: row.submitted_at,
      createdAt: row.created_at,
      items,
    };
  });
}

/**
 * The desk's money queue: every live offer, cheapest landed first.
 *
 * `draft` rows are excluded — a mill's unfinished work is not a quote the desk
 * can compare, and showing it would invite comparing against a half-typed rate.
 */
export async function getDeskOffers(): Promise<DeskOffer[]> {
  const staff = await requireStaff();
  if (!staff) return [];
  const client = await createSupabaseServerClient();

  const [{ data: rows, error }, names] = await Promise.all([
    client
      .from('supplier_quotes')
      .select('*')
      .neq('status', 'draft')
      .neq('status', 'withdrawn')
      .order('submitted_at', { ascending: true })
      .limit(200),
    supplierNames(client),
  ]);

  if (error) {
    console.error('[deskSourcingService] offers read failed:', error.message);
    return [];
  }

  const { data: rfqRows } = await client.from('rfq_inquiries').select('id, reference_id');
  const refs = new Map((rfqRows ?? []).map((r) => [r.id, r.reference_id as string | null]));

  const offers = await buildOffers(client, (rows ?? []) as never, refs, names);

  return offers.sort(compareOffersByLanded);
}

/** The offers for one requirement, same ordering. */
export async function getOffersForRfq(rfqId: string): Promise<DeskOffer[]> {
  const all = await getDeskOffers();
  return all.filter((o) => o.rfqId === rfqId);
}

/** One offer, for the award handoff. */
export async function getOfferForAward(offerId: string): Promise<DeskOffer | null> {
  const all = await getDeskOffers();
  return all.find((o) => o.id === offerId) ?? null;
}

/* ================================================================== *
 * Writing
 * ================================================================== */

/**
 * Route one requirement to one or more mills.
 *
 * Inserted **one row at a time** so a duplicate `(rfq_id, supplier_id)` — which
 * the unique index refuses — reports against that mill only, instead of failing
 * the whole batch and leaving the desk guessing which half landed.
 */
export async function routeRfqToSuppliers(
  rfqId: string,
  supplierIds: string[]
): Promise<DeskResult> {
  const staff = await requireStaff();
  if (!staff) return { ok: false, error: 'A staff session is required.' };
  if (!rfqId || supplierIds.length === 0) {
    return { ok: false, error: 'Choose at least one mill to route this requirement to.' };
  }

  const client = await createSupabaseServerClient();
  const names = await supplierNames(client);
  const now = new Date().toISOString();

  const routed: DeskResult['routed'] = [];

  for (const supplierId of supplierIds) {
    const { error } = await client.from('rfq_distributions').insert({
      id: randomUUID(),
      rfq_id: rfqId,
      supplier_id: supplierId,
      status: 'sent',
      sent_at: now,
      created_by: staff.id,
    });

    if (!error) {
      routed.push({ supplierId, supplierName: names.get(supplierId) ?? null, ok: true });
      continue;
    }

    // 23505 = unique violation → already routed. Name it rather than shout.
    const reason =
      error.code === '23505'
        ? 'already routed to this mill'
        : error.message || 'could not route';
    routed.push({ supplierId, supplierName: names.get(supplierId) ?? null, ok: false, reason });
  }

  const anyOk = routed.some((r) => r.ok);
  return { ok: anyOk, routed, error: anyOk ? undefined : 'No mill could be routed.' };
}

/** Move a routing on the mill's behalf (the desk phoned it in). */
export async function setDistributionStatus(
  distributionId: string,
  status: DistributionStatus
): Promise<DeskResult> {
  const staff = await requireStaff();
  if (!staff) return { ok: false, error: 'A staff session is required.' };

  const client = await createSupabaseServerClient();
  const { error } = await client
    .from('rfq_distributions')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', distributionId);

  if (error) {
    console.error('[deskSourcingService] distribution update failed:', error.message);
    return { ok: false, error: 'Could not update the routing.' };
  }
  return { ok: true };
}

/**
 * The award. ONE write, one row.
 *
 * `supplier_quotes_guard` returns early for a staff session, which is exactly
 * why `selected`/`rejected` are desk-only. There is no fan-out here — no second
 * statement that could fail after the first succeeded and leave a half-award.
 */
async function setOfferVerdict(
  offerId: string,
  status: 'selected' | 'rejected'
): Promise<DeskResult> {
  const staff = await requireStaff();
  if (!staff) return { ok: false, error: 'A staff session is required.' };

  const client = await createSupabaseServerClient();
  const now = new Date().toISOString();

  const { data, error } = await client
    .from('supplier_quotes')
    .update({ status, reviewed_by: staff.id, reviewed_at: now, updated_at: now })
    .eq('id', offerId)
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[deskSourcingService] verdict failed:', error.message);
    return { ok: false, error: 'Could not record the decision.' };
  }
  if (!data) return { ok: false, error: 'That offer no longer exists.' };
  return { ok: true };
}

export async function markOfferSelected(offerId: string): Promise<DeskResult> {
  return setOfferVerdict(offerId, 'selected');
}

export async function markOfferRejected(offerId: string): Promise<DeskResult> {
  return setOfferVerdict(offerId, 'rejected');
}
