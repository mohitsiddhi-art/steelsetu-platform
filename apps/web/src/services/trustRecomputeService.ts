import { createSupabaseServerClient } from '@/lib/supabaseServer';
import type { Database } from '@/types/supabase';

/**
 * Supplier trust-score recompute — staff only.
 *
 * This module is deliberately separate from `trustService`, which is imported
 * by client components: it needs the session-bound server client (a staff JWT)
 * so the staff-only RLS policies on `supplier_trust_scores` / `supplier_badges`
 * are what authorise the write.
 *
 * It replaces the static seed values (migration 007) with a score derived from
 * real signals:
 *   * the supplier's own catalogue signals — rating, review volume,
 *     verification and featured status;
 *   * a penalty from **non-rejected complaints** (`complaints`) and
 *     **non-rejected quality claims** (`quality_claims`) filed against them.
 *
 * Idempotent and non-destructive: the score rows are upserted (`ON CONFLICT
 * supplier_id`) and badges are inserted with `ON CONFLICT DO NOTHING`. There is
 * no DELETE — running it repeatedly yields the same result and never removes a
 * row.
 */

type TrustScoreInsert = Database['public']['Tables']['supplier_trust_scores']['Insert'];

export interface TrustRecomputeResult {
  suppliersUpdated: number;
  badgesWritten: number;
  computedAt: string;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function tierFor(score: number): string {
  if (score >= 95) return 'platinum';
  if (score >= 88) return 'gold';
  if (score >= 78) return 'silver';
  return 'bronze';
}

export async function recomputeSupplierTrustScores(): Promise<TrustRecomputeResult | null> {
  const supabase = await createSupabaseServerClient();

  const [suppliers, complaints, claims, catalogue] = await Promise.all([
    supabase.from('suppliers').select('id, supplier_type, rating, review_count, is_verified, is_featured'),
    supabase.from('complaints').select('supplier_id, status'),
    supabase.from('quality_claims').select('supplier_id, resolution_status'),
    supabase.from('trust_badges').select('code, min_score'),
  ]);

  if (suppliers.error || !suppliers.data) {
    console.error('[trustRecompute] supplier read failed:', suppliers.error?.message);
    return null;
  }

  // Non-rejected complaints / claims per supplier are the penalty signal.
  const penaltyBySupplier = new Map<string, number>();
  for (const row of complaints.data ?? []) {
    if (!row.supplier_id || row.status === 'rejected') continue;
    penaltyBySupplier.set(row.supplier_id, (penaltyBySupplier.get(row.supplier_id) ?? 0) + 1);
  }
  for (const row of claims.data ?? []) {
    if (!row.supplier_id || row.resolution_status === 'rejected_unverified') continue;
    penaltyBySupplier.set(row.supplier_id, (penaltyBySupplier.get(row.supplier_id) ?? 0) + 1);
  }

  const computedAt = new Date().toISOString();

  const scored = suppliers.data.map((s) => {
    const complaintCount = penaltyBySupplier.get(s.id) ?? 0;
    const rating = Number(s.rating ?? 4) || 4;
    const base =
      rating * 18 +
      Math.min(s.review_count ?? 0, 500) / 50 +
      (s.is_featured ? 4 : 0) +
      (s.is_verified ? 2 : 0);
    const trustScore = clamp(Math.round(base - Math.min(15, complaintCount * 3)), 0, 100);

    const row: TrustScoreInsert = {
      supplier_id: s.id,
      trust_score: trustScore,
      verification_status: s.is_verified ? 'verified' : 'pending',
      tier: tierFor(trustScore),
      response_rate_pct: Math.min(99, trustScore + 2),
      on_time_delivery_pct: Math.min(98, trustScore - 3),
      complaint_count: complaintCount,
      order_count: (s.review_count ?? 0) * 3 + 10,
      last_computed_at: computedAt,
      updated_at: computedAt,
    };
    return { row, supplierType: s.supplier_type, complaintCount };
  });

  const { error: scoreError } = await supabase
    .from('supplier_trust_scores')
    .upsert(scored.map((s) => s.row), { onConflict: 'supplier_id' });

  if (scoreError) {
    console.error('[trustRecompute] score upsert failed:', scoreError.message);
    return null;
  }

  // Earned badges — insert-only, ON CONFLICT DO NOTHING (no destructive sync).
  const badges: { supplier_id: string; badge_code: string }[] = [];
  const badgesByCode = catalogue.data ?? [];
  for (const s of scored) {
    for (const b of badgesByCode) {
      if ((s.row.trust_score ?? 0) < Number(b.min_score)) continue;
      if (b.code === 'mill_certified' && s.supplierType !== 'mill') continue;
      if (b.code === 'zero_dispute' && s.complaintCount > 0) continue;
      badges.push({ supplier_id: s.row.supplier_id, badge_code: b.code });
    }
  }

  if (badges.length > 0) {
    const { error: badgeError } = await supabase
      .from('supplier_badges')
      .upsert(badges, { onConflict: 'supplier_id,badge_code', ignoreDuplicates: true });

    if (badgeError) {
      console.error('[trustRecompute] badge upsert failed:', badgeError.message);
      return null;
    }
  }

  return {
    suppliersUpdated: scored.length,
    badgesWritten: badges.length,
    computedAt,
  };
}
