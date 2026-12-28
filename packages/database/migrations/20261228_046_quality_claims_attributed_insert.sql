-- ============================================================================
-- 20261228_046_quality_claims_attributed_insert.sql
--
--   *** APPLIED 2026-12-28 07:12:59+00 — recorded in schema_migrations (mig 45 -> 46). ***
--
--   *** ONCE APPROVED, APPLY IS REAL. THIS FILE IS NOT A DRY RUN. ***
--   House convention: a single BEGIN ... COMMIT. The Management API does not
--   reliably roll back an explicit transaction whose batch aborts part-way
--   (that is how 042's tables arrived ahead of approval), so whatever is sent
--   here lands.
--
-- ============================================================================
-- ⚠️  READ THIS FIRST: THIS MIGRATION BREAKS A LIVE PUBLIC FEATURE ON ITS OWN
-- ============================================================================
-- `quality_claims` currently accepts claims with `user_id = NULL` — an
-- unattributed claim from a signed-out visitor. That is not an accident in the
-- schema; it is the documented design of the service that files them:
--
--     services/qualityService.ts:16-17 —
--       "An anonymous claim is stored with `user_id = NULL`: it is still filed
--        and returns a quotable reference, it just cannot be listed back to the
--        filer."
--
-- ...and that path is REACHABLE BY THE PUBLIC TODAY:
--
--     components/trust/QualityClaimDesk.tsx  (a filing form)
--       -> mounted at app/trust/page.tsx:30
--       -> /trust answers 200 to a signed-out visitor (verified live)
--     components/... :112  calls submitQualityClaimAction
--     app/actions/qualityClaimActions.ts:62  validates the fields — and has
--       NO session gate anywhere in it
--     services/qualityService.ts:104-138  inserts with `user_id: profileId`,
--       which is null for an anonymous caller
--
-- So this file, applied on its own, makes every claim filed by a signed-out
-- visitor fail at the database. The action would answer "Could not record the
-- claim right now. Please try again." — a dead end that reads like a fault, on
-- a form the site still invites people to use.
--
-- THAT IS A REASON TO SHIP A COMPANION CODE CHANGE, NOT A REASON TO SKIP THIS.
-- Before or with this migration, /trust must either:
--   (i)  require sign-in before the desk can be submitted (and say so on the
--        form, rather than showing a generic failure), or
--   (ii) be withdrawn from the public page and pointed at the WhatsApp/email
--        hand-off the /suppliers dispute card already uses.
-- The schema change and the UI change must land together; either one alone
-- leaves the site telling a lie about what it will do.
--
-- If anonymous filing is wanted BACK later, the honest way to restore it is a
-- SECURITY DEFINER RPC with rate limiting and an explicit `attributed = false`
-- marker — never a bare table INSERT open to `public` again.
--
-- ============================================================================
-- WHAT THIS CHANGES
-- ============================================================================
-- The existing policy, read verbatim before writing this file:
--
--   policy  "Public insert on quality_claims"   cmd INSERT   roles {public}
--   with check:
--     (user_id IS NULL)
--     OR ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
--     OR (EXISTS (SELECT 1 FROM user_profiles p
--                  WHERE p.id = quality_claims.user_id AND p.user_id = auth.uid()))
--
-- Option (a), approved: **drop the `user_id IS NULL` branch**, and narrow the
-- policy from `{public}` to `authenticated`. What remains is the two kinds of
-- claim that can be attributed to somebody: a staff-entered claim, and a claim
-- whose `user_id` is the caller's own profile.
--
-- NO DROP IS USED. `DROP POLICY` is a DROP, and standing instruction is that no
-- DROP runs without explicit permission — so this file does not create a
-- situation where one is needed. `ALTER POLICY` can rename a policy, change the
-- roles it applies to, and replace its expression, all without dropping it, and
-- the policy count stays at 131 (the same property 041 preserved by choosing
-- ALTER over DROP+CREATE).
--
-- The policy's name is renamed too, because "Public insert on quality_claims"
-- would become actively false the moment the roles change. A policy that lies
-- about what it does is worse than a policy with a clumsy name.
--
-- anon: nothing is granted. `anon` holds INSERT on this table today and would
-- keep the privilege; the narrowed policy alone stops it writing, because RLS is
-- default-deny. Step 2 additionally REVOKEs the privilege so the refusal is
-- legible at the privilege layer as well — see the note there. This is a
-- contraction of anon's access, never an expansion.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Rename the policy to something true
-- ---------------------------------------------------------------------------
-- Separate statement: Postgres does not allow RENAME and the other ALTER
-- clauses in one command.
alter policy "Public insert on quality_claims"
  on public.quality_claims
  rename to "Owner or staff insert on quality_claims";

-- ---------------------------------------------------------------------------
-- 2. Narrow who it applies to, and what it accepts
-- ---------------------------------------------------------------------------
-- `to authenticated` closes it to anon entirely. The expression is the original
-- one with the `user_id IS NULL` escape removed and nothing else changed — the
-- staff claim and the owner-of-that-profile check are kept verbatim, so a claim
-- that could be filed before, by somebody signed in, still can be.
alter policy "Owner or staff insert on quality_claims"
  on public.quality_claims
  to authenticated
  with check (
    ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
    or exists (
      select 1 from public.user_profiles p
      where p.id = quality_claims.user_id
        and p.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- 3. anon keeps nothing it will not be refused for
-- ---------------------------------------------------------------------------
-- Optional but recommended, and it is a REVOKE — not a DROP, not a DELETE.
-- With the policy narrowed, an anon INSERT already fails under RLS; revoking the
-- privilege makes it fail as "permission denied" instead of as an RLS violation,
-- which is the clearer of the two when someone is reading an error at 2am.
--
-- Nothing legitimate inserts as anon once the companion change above has landed,
-- so this revokes no working path. If you prefer the RLS-only precedent used for
-- storage.objects in 044, delete this one line and say so — the security outcome
-- is the same, only the error text differs.
revoke insert on public.quality_claims from anon;

-- ---------------------------------------------------------------------------
-- 4. Verification — run AFTER apply. Assert ROW_COUNT, never just "no error".
-- ---------------------------------------------------------------------------
-- RLS refuses writes silently: the statement succeeds and changes nothing. That
-- false negative is what produced a bogus "NO ERROR" pass in the 042 probes, so
-- every behavioural check below counts rows, and each is run in its own probe
-- that ends in ROLLBACK.
--
-- a) The policy: renamed, INSERT, `to authenticated` only, and the expression no
--    longer mentions `user_id IS NULL`.
-- select policyname, cmd, roles::text, coalesce(with_check,'-') c
--   from pg_policies where schemaname='public' and tablename='quality_claims'
--  order by cmd;
--   -- expect: no policy named "Public insert on quality_claims"
--   --         "Owner or staff insert on quality_claims" | INSERT | {authenticated}
--   --         and the expression contains 'user_profiles', NOT 'IS NULL'
--
-- b) anon holds no write privilege on the table any more.
-- select grantee, string_agg(privilege_type, ',') from information_schema.role_table_grants
--  where table_schema='public' and table_name='quality_claims' and grantee='anon' group by grantee;
--   -- expect: no rows at all for grantee='anon' on this table
--   --   (before this migration anon held INSERT; after it, nothing)
--
-- c) Behavioural probes (each its own ROLLBACK batch — never run this file):
--    1. staff, `user_id = NULL`  -> expect 1 row      (staff branch, attributed to nobody by choice)
--    2. signed-in owner, own profile id -> expect 1 row
--    3. signed-in NON-owner, someone else's profile id -> expect 0 rows, no error
--    4. anon                     -> expect 42501 (privilege) after step 3
--    5. anon with `user_id = NULL` (the branch being removed) -> expect 42501
--    Assert every one by re-reading the table (count rows carrying the probe
--    claim_ref), not by whether the statement threw.
--
-- d) Nothing else moved.
-- select count(*) from public.schema_migrations;   -- 46 once recorded
-- select count(*) from pg_policies where schemaname='public';   -- 131 (unchanged)
-- select count(*) from public.quality_claims;      -- 0 before and after
-- select count(*) from public.merchants;           -- 2, Singhi untouched
-- select count(*) from public.products;            -- 87 / 25 active
-- select count(*) from public.rfq_inquiries;       -- 3
--
-- e) The public form's fate, checked by hand rather than by SQL:
--    open /trust signed out and confirm the disposition chosen above is what the
--    page actually does — sign-in prompt, or no form at all. Do not leave a form
--    that submits into a refusal.

-- ---------------------------------------------------------------------------
-- 5. Rollback
-- ---------------------------------------------------------------------------
-- alter policy "Owner or staff insert on quality_claims"
--   on public.quality_claims rename to "Public insert on quality_claims";
-- alter policy "Public insert on quality_claims"
--   on public.quality_claims to public
--   with check (
--     (user_id is null)
--     or ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
--     or exists (select 1 from public.user_profiles p
--                 where p.id = quality_claims.user_id and p.user_id = auth.uid())
--   );
-- grant insert on public.quality_claims to anon;
--
-- NOTE: this rollback contains no DROP and no DELETE — it is reversible with
-- ALTER/GRANT alone. It is still documentation, not something to run unprompted.

COMMIT;
