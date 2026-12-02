import { supabase, supabaseServer } from '@/lib/supabase';

/**
 * Supplier trust, verification and complaint data access.
 *
 * Backed by the Phase 1 tables created in
 * packages/database/migrations/20261122_006_phase1_community_trust.sql:
 *
 *   supplier_trust_scores  — one scoreboard row per supplier
 *   trust_badges           — the badge catalogue
 *   supplier_badges        — which badge each supplier has earned
 *   complaints             — the public dispute desk
 *
 * Read paths use `supabaseServer` (anon key, `no-store`) so a server
 * component always sees fresh trust data. The complaint write uses the
 * browser-safe `supabase` client because it is fired from the client-side
 * ComplaintModal; the table's public INSERT policy (migration 006) is what
 * lets a signed-out buyer file a grievance, exactly like the RFQ form.
 *
 * The insert deliberately does NOT ask for the row back (`.select()`):
 * that would turn the write into `INSERT ... RETURNING`, which PostgREST
 * serves under SELECT privilege — and neither `anon` nor a non-staff
 * `authenticated` role can read `complaints`.
 */

export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'suspended';

export interface TrustBadge {
  code: string;
  label: string;
  description: string | null;
  accentColor: string;
  minScore: number;
}

export interface SupplierTrustProfile {
  supplierId: string;
  trustScore: number;
  verificationStatus: VerificationStatus;
  tier: string;
  responseRatePct: number;
  onTimeDeliveryPct: number;
  complaintCount: number;
  orderCount: number;
  badges: TrustBadge[];
  lastComputedAt: string | null;
}

export interface ComplaintInput {
  buyerName: string;
  mobile: string;
  discrepancyType: string;
  description: string;
  invoiceNo?: string | null;
  againstEntityType?: string | null;
  againstEntityName?: string | null;
  supplierId?: string | null;
  rfqReferenceId?: string | null;
  /** Resolved from the verified session by the caller; never trusted from a form. */
  userId?: string | null;
}

export interface ComplaintReceipt {
  complaintRef: string;
  createdAt: string;
}

/** `CMP-` + 6 base-36 chars — matches the table's `^CMP-[A-Z0-9]{5,}$` check. */
function makeComplaintRef(): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `CMP-${rand}`;
}

function toBadge(row: {
  code: string;
  label: string;
  description: string | null;
  min_score: number;
  accent_color: string;
}): TrustBadge {
  return {
    code: row.code,
    label: row.label,
    description: row.description,
    accentColor: row.accent_color,
    minScore: Number(row.min_score) || 0,
  };
}

/** The full badge catalogue, ordered for display. */
export async function getTrustBadgeCatalogue(): Promise<TrustBadge[]> {
  const { data, error } = await supabaseServer
    .from('trust_badges')
    .select('code, label, description, min_score, accent_color')
    .order('sort_order', { ascending: true });

  if (error) {
    console.error('[trustService] getTrustBadgeCatalogue failed:', error.message);
    return [];
  }

  return (data ?? []).map(toBadge);
}

/** A scoreboard row: a supplier plus its trust score, tier and badges. */
export interface TrustScoreboardRow {
  supplierId: string;
  name: string;
  city: string;
  supplierType: string;
  trustScore: number;
  tier: string;
  verificationStatus: VerificationStatus;
  badges: TrustBadge[];
  lastComputedAt: string | null;
}

/**
 * The top suppliers by trust score, for the /trust scoreboard.
 *
 * Read-only, and uses the browser-safe anon client (`supplier_trust_scores`,
 * `suppliers`, `supplier_badges` and `trust_badges` all have public SELECT
 * policies), so it is safe to call from a client component. Values are read
 * verbatim from the database — the UI never invents a score, tier or badge.
 */
export async function getTrustScoreboard(limit = 12): Promise<TrustScoreboardRow[]> {
  const { data: scores, error } = await supabase
    .from('supplier_trust_scores')
    .select('supplier_id, trust_score, verification_status, tier, last_computed_at')
    .order('trust_score', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('[trustService] getTrustScoreboard failed:', error.message);
    return [];
  }
  if (!scores || scores.length === 0) return [];

  const ids = scores.map((row) => row.supplier_id);

  const [{ data: suppliers }, { data: awarded }, { data: badges }] = await Promise.all([
    supabase.from('suppliers').select('id, name, city, supplier_type').in('id', ids),
    supabase.from('supplier_badges').select('supplier_id, badge_code').in('supplier_id', ids),
    supabase
      .from('trust_badges')
      .select('code, label, description, min_score, accent_color')
      .order('sort_order', { ascending: true }),
  ]);

  const supplierById = new Map((suppliers ?? []).map((row) => [row.id, row]));
  const badgeByCode = new Map((badges ?? []).map((row) => [row.code, toBadge(row)]));

  const badgesBySupplier = new Map<string, TrustBadge[]>();
  for (const row of awarded ?? []) {
    const badge = badgeByCode.get(row.badge_code);
    if (!badge) continue;
    const list = badgesBySupplier.get(row.supplier_id) ?? [];
    list.push(badge);
    badgesBySupplier.set(row.supplier_id, list);
  }

  return scores.map((row) => {
    const supplier = supplierById.get(row.supplier_id);
    return {
      supplierId: row.supplier_id,
      name: supplier?.name ?? row.supplier_id,
      city: supplier?.city ?? '—',
      supplierType: supplier?.supplier_type ?? 'supplier',
      trustScore: Number(row.trust_score) || 0,
      tier: row.tier,
      verificationStatus: row.verification_status as VerificationStatus,
      badges: badgesBySupplier.get(row.supplier_id) ?? [],
      lastComputedAt: row.last_computed_at,
    };
  });
}

/** A minimal supplier option for the complaint form's counterparty picker. */
export interface SupplierOption {
  id: string;
  name: string;
  city: string;
  supplierType: string;
}

/**
 * Suppliers for the complaint form's optional "against supplier" picker.
 * Public directory data (anon SELECT), so it is safe from a client component.
 */
export async function getSupplierOptions(): Promise<SupplierOption[]> {
  const { data, error } = await supabase
    .from('suppliers')
    .select('id, name, city, supplier_type')
    .order('name', { ascending: true });

  if (error) {
    console.error('[trustService] getSupplierOptions failed:', error.message);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    city: row.city,
    supplierType: row.supplier_type,
  }));
}

/**
 * A supplier's trust profile, or `null` when the supplier has no scoreboard
 * row yet (which is the expected state for every supplier until scoring runs).
 */
export async function getSupplierTrust(
  supplierId: string
): Promise<SupplierTrustProfile | null> {
  const { data: score, error } = await supabaseServer
    .from('supplier_trust_scores')
    .select('*')
    .eq('supplier_id', supplierId)
    .maybeSingle();

  if (error) {
    console.error('[trustService] getSupplierTrust failed:', error.message);
    return null;
  }

  if (!score) return null;

  const [{ data: awarded }, catalogue] = await Promise.all([
    supabaseServer.from('supplier_badges').select('badge_code').eq('supplier_id', supplierId),
    getTrustBadgeCatalogue(),
  ]);

  const byCode = new Map(catalogue.map((badge) => [badge.code, badge]));
  const badges = (awarded ?? [])
    .map((row) => byCode.get(row.badge_code))
    .filter((badge): badge is TrustBadge => Boolean(badge));

  return {
    supplierId: score.supplier_id,
    trustScore: Number(score.trust_score) || 0,
    verificationStatus: score.verification_status as VerificationStatus,
    tier: score.tier,
    responseRatePct: Number(score.response_rate_pct) || 0,
    onTimeDeliveryPct: Number(score.on_time_delivery_pct) || 0,
    complaintCount: score.complaint_count,
    orderCount: score.order_count,
    badges,
    lastComputedAt: score.last_computed_at,
  };
}

/**
 * The verification status shown on a supplier card.
 *
 * Prefers the trust scoreboard; falls back to the flat `suppliers.is_verified`
 * flag so a supplier still reads as verified/not before scoring exists.
 */
export async function getSupplierVerificationStatus(
  supplierId: string
): Promise<VerificationStatus> {
  const profile = await getSupplierTrust(supplierId);
  if (profile) return profile.verificationStatus;

  const { data, error } = await supabaseServer
    .from('suppliers')
    .select('is_verified')
    .eq('id', supplierId)
    .maybeSingle();

  if (error || !data) return 'unverified';
  return data.is_verified ? 'verified' : 'unverified';
}

/**
 * File a complaint. Public — no session required, matching the public RFQ
 * form. Returns a receipt the caller can show, or `null` on failure.
 *
 * Retries once or twice on a `complaint_ref` unique collision (SQLSTATE
 * 23505); any other error is logged and surfaced as failure.
 */
export async function submitComplaint(
  input: ComplaintInput
): Promise<ComplaintReceipt | null> {
  const createdAt = new Date().toISOString();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const complaintRef = makeComplaintRef();

    const { error } = await supabase.from('complaints').insert({
      complaint_ref: complaintRef,
      user_id: input.userId ?? null,
      buyer_name: input.buyerName.trim(),
      mobile: input.mobile.trim(),
      invoice_no: input.invoiceNo?.trim() || null,
      against_entity_type: input.againstEntityType ?? null,
      against_entity_name: input.againstEntityName ?? null,
      supplier_id: input.supplierId ?? null,
      rfq_reference_id: input.rfqReferenceId ?? null,
      discrepancy_type: input.discrepancyType,
      description: input.description.trim(),
      status: 'open',
      resolution_status: 'pending',
      created_at: createdAt,
    });

    if (!error) return { complaintRef, createdAt };

    if (error.code === '23505') continue; // ref collision — try another

    console.error('[trustService] submitComplaint failed:', error.message);
    return null;
  }

  console.error('[trustService] submitComplaint: exhausted ref attempts');
  return null;
}
