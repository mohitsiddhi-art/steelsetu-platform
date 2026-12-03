/**
 * Trust badge rules — pure functions, dependency-free.
 *
 * Same convention as `reportMath.ts`, `stockMath.ts` and `auditMath.ts`: no DB
 * client, no React, no `next/*`, so the rules can be exercised with fixtures.
 * `services/trustRecomputeService.ts` fetches the rows and delegates here.
 *
 * Why these live in one place: **awarding and revoking must use the same
 * predicate.** If the award path had one rule and the revocation path another,
 * an eligibility change would grant and withdraw on different terms and the two
 * would drift. `badgeEarned()` is that single rule; the recompute calls it to
 * build the earned set, awards what is missing, restores what was revoked and
 * is still earned, and soft-revokes what is held but no longer earned.
 */

export interface BadgeRule {
  code: string;
  min_score?: number | string | null;
}

export interface BadgeEligibilityInput {
  supplierType?: string | null;
  complaintCount: number;
  trustScore: number;
}

const toNumber = (v: unknown, fallback = 0) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : fallback;
};

/**
 * "This supplier earns this badge" — the single definition, used by both the
 * award and the revocation.
 *
 * The rules are the ones the platform already applied when awarding:
 *   * the score must reach the badge's catalogue `min_score`;
 *   * `mill_certified` is only for a mill;
 *   * `zero_dispute` requires no non-rejected complaint/claim.
 */
export function badgeEarned(supplier: BadgeEligibilityInput, badge: BadgeRule): boolean {
  if (supplier.trustScore < toNumber(badge.min_score)) return false;
  if (badge.code === 'mill_certified' && supplier.supplierType !== 'mill') return false;
  if (badge.code === 'zero_dispute' && supplier.complaintCount > 0) return false;
  return true;
}

/**
 * Why a badge stopped applying, in words a person can read later. Kept on the
 * row as `revoke_reason`, so a revoked badge explains itself without digging
 * through logs.
 */
export function revocationReason(supplier: BadgeEligibilityInput, badge: BadgeRule): string {
  const minScore = toNumber(badge.min_score);
  const parts: string[] = [];

  if (badge.code === 'mill_certified' && supplier.supplierType !== 'mill') {
    parts.push(`not a mill (supplier_type ${supplier.supplierType ?? 'unknown'})`);
  }
  if (badge.code === 'zero_dispute' && supplier.complaintCount > 0) {
    parts.push(`${supplier.complaintCount} non-rejected complaint(s)/claim(s)`);
  }
  if (supplier.trustScore < minScore) {
    parts.push(`score ${supplier.trustScore} below min_score ${minScore}`);
  }

  const detail = parts.length > 0 ? ` — ${parts.join('; ')}` : '';
  return `recompute: eligibility for '${badge.code}' no longer met${detail}`;
}

/** A code-level reason for a batch revoke, when rows are updated per code. */
export function revocationReasonForCode(badge: BadgeRule): string {
  const minScore = toNumber(badge.min_score);
  const threshold = badge.min_score === null || badge.min_score === undefined ? '' : ` (min_score ${minScore})`;
  return `recompute: eligibility for '${badge.code}' no longer met${threshold}`;
}
