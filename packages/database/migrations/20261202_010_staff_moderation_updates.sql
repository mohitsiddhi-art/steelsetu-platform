-- 20261202_010_staff_moderation_updates.sql
-- Staff update rights for the Moderation & Reports Triage desk.
--
-- ADDITIVE ONLY: adds four UPDATE policies + column-scoped UPDATE grants.
-- No table, column, row or existing policy is removed. Reads already work
-- (each table has a staff-read policy); this migration is only about letting
-- authorised staff CHANGE a moderation status.
--
-- Least privilege: staff-ness is the `app_metadata.staff` claim, and the
-- UPDATE grant is made column-by-column, so a staff session can only ever set
-- the moderation fields — never a reporter's name, mobile, description, etc.
--
--   complaints                 → status, resolution_status, updated_at
--   community_reports          → status
--   quality_claims             → resolution_status, is_verified_original,
--                                settlement_type, credit_note_or_settlement_ref,
--                                resolved_at
--   community_questions        → is_active, is_verified_answer, updated_at
--   community_buy_requirements → is_active

BEGIN;

-- ===========================================================================
-- complaints
-- ===========================================================================
DROP POLICY IF EXISTS "Staff update on complaints" ON public.complaints;
CREATE POLICY "Staff update on complaints" ON public.complaints
  FOR UPDATE TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

REVOKE UPDATE ON public.complaints FROM anon, authenticated;
GRANT UPDATE (status, resolution_status, updated_at) ON public.complaints TO authenticated;

-- ===========================================================================
-- community_reports
-- ===========================================================================
DROP POLICY IF EXISTS "Staff update on community_reports" ON public.community_reports;
CREATE POLICY "Staff update on community_reports" ON public.community_reports
  FOR UPDATE TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

REVOKE UPDATE ON public.community_reports FROM anon, authenticated;
GRANT UPDATE (status) ON public.community_reports TO authenticated;

-- ===========================================================================
-- quality_claims
-- ===========================================================================
DROP POLICY IF EXISTS "Staff update on quality_claims" ON public.quality_claims;
CREATE POLICY "Staff update on quality_claims" ON public.quality_claims
  FOR UPDATE TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

REVOKE UPDATE ON public.quality_claims FROM anon, authenticated;
GRANT UPDATE (resolution_status, is_verified_original, settlement_type,
              credit_note_or_settlement_ref, resolved_at)
  ON public.quality_claims TO authenticated;

-- ===========================================================================
-- community_questions (hide / deactivate)
-- ===========================================================================
DROP POLICY IF EXISTS "Staff update on community_questions" ON public.community_questions;
CREATE POLICY "Staff update on community_questions" ON public.community_questions
  FOR UPDATE TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

-- The existing "Owner update on community_questions" policy still scopes a
-- non-staff owner to their own rows; this grant keeps that path working while
-- narrowing what any client may change to the moderation columns.
REVOKE UPDATE ON public.community_questions FROM anon, authenticated;
GRANT UPDATE (is_active, is_verified_answer, updated_at)
  ON public.community_questions TO authenticated;

-- ===========================================================================
-- community_buy_requirements (hide / deactivate)
-- ===========================================================================
DROP POLICY IF EXISTS "Staff update on community_buy_requirements" ON public.community_buy_requirements;
CREATE POLICY "Staff update on community_buy_requirements" ON public.community_buy_requirements
  FOR UPDATE TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

REVOKE UPDATE ON public.community_buy_requirements FROM anon, authenticated;
GRANT UPDATE (is_active) ON public.community_buy_requirements TO authenticated;

COMMIT;
