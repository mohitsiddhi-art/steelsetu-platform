-- 20261202_011_staff_trust_score_writes.sql
-- Staff write access for the trust-score recompute.
--
-- ADDITIVE ONLY: adds INSERT/UPDATE policies + grants so a staff session can
-- recompute `supplier_trust_scores` and add earned `supplier_badges`. No table,
-- column, row or existing policy is removed, and there is deliberately NO
-- DELETE grant — the recompute is upsert-only and never destroys a row.
--
--   supplier_trust_scores → staff INSERT (new suppliers) + staff UPDATE on the
--                           scoring columns only
--   supplier_badges       → staff INSERT (earned badges; ON CONFLICT no-op)
--
-- Staff-ness is the `app_metadata.staff` claim, matching migrations 002–010.

BEGIN;

-- ===========================================================================
-- supplier_trust_scores
-- ===========================================================================
DROP POLICY IF EXISTS "Staff insert on supplier_trust_scores" ON public.supplier_trust_scores;
CREATE POLICY "Staff insert on supplier_trust_scores" ON public.supplier_trust_scores
  FOR INSERT TO authenticated
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

DROP POLICY IF EXISTS "Staff update on supplier_trust_scores" ON public.supplier_trust_scores;
CREATE POLICY "Staff update on supplier_trust_scores" ON public.supplier_trust_scores
  FOR UPDATE TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

REVOKE INSERT, UPDATE ON public.supplier_trust_scores FROM anon, authenticated;
GRANT INSERT ON public.supplier_trust_scores TO authenticated;
GRANT UPDATE (trust_score, verification_status, tier, response_rate_pct,
              on_time_delivery_pct, complaint_count, order_count,
              last_computed_at, updated_at)
  ON public.supplier_trust_scores TO authenticated;

-- ===========================================================================
-- supplier_badges
-- ===========================================================================
DROP POLICY IF EXISTS "Staff insert on supplier_badges" ON public.supplier_badges;
CREATE POLICY "Staff insert on supplier_badges" ON public.supplier_badges
  FOR INSERT TO authenticated
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

REVOKE INSERT ON public.supplier_badges FROM anon, authenticated;
GRANT INSERT ON public.supplier_badges TO authenticated;

COMMIT;
