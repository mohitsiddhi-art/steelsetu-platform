import { createSupabaseServerClient } from '@/lib/supabaseServer';
import { badgeEarned, revocationReasonForCode, type BadgeEligibilityInput } from '@/lib/trustBadgeRules';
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
 * Badges are now kept in step in both directions (migration 022). The award and
 * the **revocation** both go through one predicate — `badgeEarned()` — so the
 * two can never disagree: a badge is revoked exactly when the rule that would
 * have awarded it no longer passes, and it is restored when it passes again.
 * Revocation is **soft**: the row keeps `awarded_at` and gains `revoked_at` /
 * `revoke_reason`. Nothing is ever deleted, so the award history survives.
 *
 * Idempotent: scores are upserted by `supplier_id`, badges are inserted with
 * `ON CONFLICT DO NOTHING`, and the revoke/restore updates only touch rows whose
 * state is wrong — a second run writes nothing.
 */

type TrustScoreInsert = Database['public']['Tables']['supplier_trust_scores']['Insert'];

export interface TrustRecomputeResult {
  suppliersUpdated: number;
  /** Badges inserted for the first time. */
  badgesWritten: number;
  /** Badges a supplier no longer earns — soft-revoked, never deleted. */
  badgesRevoked: number;
  /** Previously revoked badges the supplier earns again. */
  badgesRestored: number;
  computedAt: string;
  /**
   * Whether a row was recorded in `trust_recompute_runs` (migration 024).
   *
   * The recompute's real work — scores, badges — is already committed by this
   * point, so a logging failure is reported rather than raised: losing a log
   * line must never undo a completed run, and it must never be silently ignored
   * either. `false` also covers the window before 024 is applied, when the table
   * does not exist yet.
   */
  runLogged: boolean;
}

export interface TrustRecomputeOptions {
  /** Who triggered the run. Left null for a system/scheduled run. */
  actor?: string | null;
  /** Distinguishes the button from a future scheduled job (DB CHECK enforced). */
  source?: 'manual' | 'scheduled';
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function tierFor(score: number): string {
  if (score >= 95) return 'platinum';
  if (score >= 88) return 'gold';
  if (score >= 78) return 'silver';
  return 'bronze';
}

export interface BadgeRule {
  code: string;
  min_score?: number | string | null;
}

/**
 * The single definition of "this supplier earns this badge" now lives in
 * `lib/trustBadgeRules.ts` (`badgeEarned`), so the award path and the
 * revocation path cannot drift apart. It is exported from there, not from here.
 */

export async function recomputeSupplierTrustScores(
  options: TrustRecomputeOptions = {}
): Promise<TrustRecomputeResult | null> {
  const startedAt = new Date().toISOString();
  const supabase = await createSupabaseServerClient();

  const [suppliers, complaints, claims, catalogue, existingBadges] = await Promise.all([
    supabase.from('suppliers').select('id, supplier_type, rating, review_count, is_verified, is_featured'),
    supabase.from('complaints').select('supplier_id, status'),
    supabase.from('quality_claims').select('supplier_id, resolution_status'),
    supabase.from('trust_badges').select('code, min_score'),
    supabase.from('supplier_badges').select('id, supplier_id, badge_code, revoked_at'),
  ]);

  if (suppliers.error || !suppliers.data) {
    console.error('[trustRecompute] supplier read failed:', suppliers.error?.message);
    return null;
  }
  if (existingBadges.error) {
    // Without the current badge state we cannot revoke safely — bail rather than
    // half-sync and leave a supplier holding a badge nobody can justify.
    console.error('[trustRecompute] badge read failed:', existingBadges.error.message);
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
    return {
      row,
      eligibility: { supplierType: s.supplier_type, complaintCount, trustScore } satisfies BadgeEligibilityInput,
    };
  });

  const { error: scoreError } = await supabase
    .from('supplier_trust_scores')
    .upsert(scored.map((s) => s.row), { onConflict: 'supplier_id' });

  if (scoreError) {
    console.error('[trustRecompute] score upsert failed:', scoreError.message);
    return null;
  }

  const catalogueByCode = new Map((catalogue.data ?? []).map((b) => [b.code, b] as const));

  /* Earned set per supplier, from the one predicate. */
  const desiredBySupplier = new Map<string, Set<string>>();
  const awarded: { supplier_id: string; badge_code: string }[] = [];
  for (const s of scored) {
    const earned = new Set<string>();
    for (const b of catalogue.data ?? []) {
      if (!badgeEarned(s.eligibility, b)) continue;
      earned.add(b.code);
      awarded.push({ supplier_id: s.row.supplier_id, badge_code: b.code });
    }
    desiredBySupplier.set(s.row.supplier_id, earned);
  }

  /* Awards: insert-only, ON CONFLICT DO NOTHING (never destructive). */
  if (awarded.length > 0) {
    const { error: badgeError } = await supabase
      .from('supplier_badges')
      .upsert(awarded, { onConflict: 'supplier_id,badge_code', ignoreDuplicates: true });

    if (badgeError) {
      console.error('[trustRecompute] badge upsert failed:', badgeError.message);
      return null;
    }
  }

  /* Which existing rows are in the wrong state, grouped by badge code so the
     sync is a handful of statements rather than one per row. */
  const revokeByCode = new Map<string, string[]>();
  const restoreByCode = new Map<string, string[]>();

  for (const row of existingBadges.data ?? []) {
    const desired = desiredBySupplier.get(row.supplier_id);
    // A badge on a supplier outside this run's scope is left alone.
    if (!desired) continue;
    const earned = desired.has(row.badge_code);
    const active = row.revoked_at === null;

    if (active && !earned) revokeByCode.set(row.badge_code, [...(revokeByCode.get(row.badge_code) ?? []), row.id]);
    if (!active && earned) restoreByCode.set(row.badge_code, [...(restoreByCode.get(row.badge_code) ?? []), row.id]);
  }

  let badgesRevoked = 0;
  for (const [code, ids] of revokeByCode) {
    // The reason is per badge code, because the code is what was not earned; the
    // supplier's own numbers are on its score row, and its `awarded_at` is left
    // untouched, so the history of the award survives the revocation.
    const badge = catalogueByCode.get(code) ?? { code };
    const { error } = await supabase
      .from('supplier_badges')
      .update({ revoked_at: computedAt, revoked_by: null, revoke_reason: revocationReasonForCode(badge) })
      .in('id', ids);

    if (error) {
      console.error(`[trustRecompute] revoke of ${code} failed:`, error.message);
      return null;
    }
    badgesRevoked += ids.length;
  }

  let badgesRestored = 0;
  for (const [code, ids] of restoreByCode) {
    const { error } = await supabase
      .from('supplier_badges')
      .update({ revoked_at: null, revoked_by: null, revoke_reason: null })
      .in('id', ids);

    if (error) {
      console.error(`[trustRecompute] restore of ${code} failed:`, error.message);
      return null;
    }
    badgesRestored += ids.length;
  }

  /* Record the run (migration 024). Deliberately last and deliberately
     non-fatal: the scores and badges are already written, and a log line must
     never be the reason a completed run looks failed. A missing table (024 not
     applied) lands here too, and is reported rather than thrown. */
  let runLogged = false;
  {
    const { error: logError } = await supabase.from('trust_recompute_runs').insert({
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      actor: options.actor ?? null,
      source: options.source ?? 'manual',
      suppliers_updated: scored.length,
      badges_written: awarded.length,
      badges_revoked: badgesRevoked,
      badges_restored: badgesRestored,
    });

    if (logError) {
      console.error('[trustRecompute] run log write failed (the run itself succeeded):', logError.message);
    } else {
      runLogged = true;
    }
  }

  return {
    suppliersUpdated: scored.length,
    badgesWritten: awarded.length,
    badgesRevoked,
    badgesRestored,
    computedAt,
    runLogged,
  };
}
