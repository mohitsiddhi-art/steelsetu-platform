-- 20261202_008_quality_claims_rls.sql
-- Harden the quality_claims table created by migration 005.
--
-- Migration 005 only created the table — it left RLS disabled and did not
-- trim the default Supabase grants, which meant the public anon key could
-- read and write every claim. This migration is ADDITIVE and idempotent: it
-- enables RLS, installs least-privilege grants, and adds three policies.
--
-- Access model (mirrors migrations 002 / 003 / 006):
--   * anon          → INSERT only (a buyer files a claim from the public form)
--   * authenticated → SELECT (owner or staff, decided by RLS) + INSERT
--   * staff         → read every claim, via the app_metadata.staff claim
--   * owner         → read their own claims (resolved through user_profiles)
--
-- The public INSERT check lets an anonymous visitor file an unowned claim
-- (user_id IS NULL), lets a signed-in buyer attribute a claim to their own
-- profile, and lets staff file on a buyer's behalf — nothing else.

BEGIN;

ALTER TABLE public.quality_claims ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 1. Public insert — the public quality-claim form posts with the anon key.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Public insert on quality_claims" ON public.quality_claims;
CREATE POLICY "Public insert on quality_claims" ON public.quality_claims
  FOR INSERT TO public
  WITH CHECK (
    user_id IS NULL
    OR (auth.jwt() -> 'app_metadata' ->> 'staff') = 'true'
    OR EXISTS (SELECT 1 FROM public.user_profiles p
                WHERE p.id = quality_claims.user_id AND p.user_id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- 2. Staff read — every claim.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Staff read on quality_claims" ON public.quality_claims;
CREATE POLICY "Staff read on quality_claims" ON public.quality_claims
  FOR SELECT TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

-- ---------------------------------------------------------------------------
-- 3. Owner read — a buyer's own claims only.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Owner read on quality_claims" ON public.quality_claims;
CREATE POLICY "Owner read on quality_claims" ON public.quality_claims
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_profiles p
                  WHERE p.id = quality_claims.user_id AND p.user_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- 4. Least-privilege grants.
-- ---------------------------------------------------------------------------

REVOKE ALL ON public.quality_claims FROM anon, authenticated;
GRANT INSERT ON public.quality_claims TO anon;
GRANT SELECT, INSERT ON public.quality_claims TO authenticated;

COMMIT;
