-- 20261202_022_badge_soft_revocation.sql
-- Module 4 (C1) — soft-revoke a supplier badge instead of losing it.
--
-- PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION.
--
-- ADDITIVE AND NON-DESTRUCTIVE. No table, column, row or policy is dropped, no
-- DELETE or UPDATE of data appears anywhere in this file, and no existing
-- privilege is revoked.
--
-- Why
-- ---
-- `supplier_badges` has no way out: it carries `(id, supplier_id, badge_code,
-- awarded_at)` and `authenticated` holds INSERT+SELECT only, so a staff session
-- gets SQLSTATE 42501 on both UPDATE and DELETE (measured 2026-12-03). The
-- recompute is upsert-only, which means **an un-earned badge stays on a supplier
-- forever** — the de-earning gap.
--
-- The fix is a soft revoke: three additive columns record who revoked what and
-- why, and the row stays for history. Nothing is deleted, ever.
--
-- Two consequences worth stating plainly
-- -------------------------------------
--   1. **Public read gets narrowed, not replaced.** The existing policy
--      `Public read on supplier_badges` (`USING (true)`, role `public`) is
--      changed with `ALTER POLICY` — no DROP — to `USING (revoked_at IS NULL)`.
--      A revoked badge therefore disappears from the public scoreboard at the
--      database level, with no app change needed. `ALTER POLICY` keeps the
--      policy's identity and role, so this is a narrowing of one expression.
--   2. **Staff must still see revoked rows**, or the desk could not audit a
--      revocation. A staff SELECT policy is added, so permissive-policy OR-ing
--      gives staff everything and the public only the active badges.
--
-- The privilege is deliberately column-scoped (`GRANT UPDATE (revoked_at,
-- revoked_by, revoke_reason)`): a staff session can stamp a revocation and can
-- **not** rewrite `badge_code` or `supplier_id`, so a badge cannot be
-- re-pointed at another supplier. That mirrors the existing column-grant
-- pattern on `complaints` / `supplier_trust_scores`.
--
-- Follow-up (not in this migration, app code): the recompute should set these
-- columns for badges a supplier no longer earns. The rule is available in the
-- catalogue: `trust_badges.min_score` — a badge whose catalogue `min_score`
-- exceeds the supplier's current `trust_score` is no longer earned.

BEGIN;

/* 1. Additive revocation columns. */
ALTER TABLE public.supplier_badges
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_by uuid,
  ADD COLUMN IF NOT EXISTS revoke_reason text;

COMMENT ON COLUMN public.supplier_badges.revoked_at IS
  'When the badge stopped applying. NULL = active. Set by staff; badges are never deleted.';
COMMENT ON COLUMN public.supplier_badges.revoked_by IS
  'Staff user who revoked the badge (auth.uid()).';
COMMENT ON COLUMN public.supplier_badges.revoke_reason IS
  'Why the badge was revoked — required for a human revoke, free text.';

/* 2. A revocation is atomic: either no revocation fields at all, or a timestamp.
      (revoked_by may be NULL for a system/recompute revoke.) Existing rows are
      all-NULL, so this validates immediately. */
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.supplier_badges'::regclass
      AND conname = 'supplier_badges_revocation_shape'
  ) THEN
    ALTER TABLE public.supplier_badges
      ADD CONSTRAINT supplier_badges_revocation_shape
      CHECK (
        (revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason IS NULL)
        OR (revoked_at IS NOT NULL)
      );
  END IF;
END
$$;

/* 3. The public read path itself stays a lookup of active badges. */
CREATE INDEX IF NOT EXISTS supplier_badges_active_idx
  ON public.supplier_badges (supplier_id)
  WHERE revoked_at IS NULL;

/* 4. Staff can stamp a revocation (INSERT already existed). */
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'supplier_badges'
      AND policyname = 'Staff revoke on supplier_badges'
  ) THEN
    CREATE POLICY "Staff revoke on supplier_badges"
      ON public.supplier_badges
      FOR UPDATE
      TO authenticated
      USING (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true'))
      WITH CHECK (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true'));
  END IF;
END
$$;

/* 5. Staff can read revoked rows (needed to audit a revocation). */
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'supplier_badges'
      AND policyname = 'Staff read on supplier_badges'
  ) THEN
    CREATE POLICY "Staff read on supplier_badges"
      ON public.supplier_badges
      FOR SELECT
      TO authenticated
      USING (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true'));
  END IF;
END
$$;

/* 6. Column-scoped UPDATE only: a revocation can be stamped, a badge cannot be
      re-pointed or re-coded. Deliberately NOT a table-level grant. */
GRANT UPDATE (revoked_at, revoked_by, revoke_reason) ON public.supplier_badges TO authenticated;

/* 7. Narrow the public read to active badges. ALTER, not DROP — the policy, its
      name and its `public` role are preserved; only the expression changes. */
ALTER POLICY "Public read on supplier_badges"
  ON public.supplier_badges
  USING (revoked_at IS NULL);

COMMIT;
