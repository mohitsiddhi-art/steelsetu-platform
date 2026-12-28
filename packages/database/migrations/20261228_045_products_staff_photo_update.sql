-- ============================================================================
-- 20261228_045_products_staff_photo_update.sql
--
--   *** APPLIED 2026-12-28 06:46:41+00 — recorded in schema_migrations (mig 44 -> 45). ***
--
--   *** APPLY IS REAL. THIS FILE IS NOT A DRY RUN. ***
--   House convention: a single BEGIN ... COMMIT. The Management API does not
--   reliably roll back an explicit transaction whose batch aborts part-way
--   (that is how 042's tables arrived ahead of approval), so whatever is sent
--   here lands. To check behaviour first, write a separate probe ending in
--   ROLLBACK — never "test" this file.
--
-- ============================================================================
-- WHY THIS MIGRATION EXISTS
-- ============================================================================
-- `app/actions/productImageActions.ts` (pushed as 45769ca) uploads a photo to
-- the `product-images` bucket, then writes `products.image_url`. That second
-- step currently does nothing at all: `products` has exactly ONE policy —
-- "Allow public read on products" (SELECT, roles {public}, using true) — so RLS
-- refuses every UPDATE, and PostgREST reports the zero-row result as *success*
-- with no error. The action detects this (it writes with `.select()` and reports
-- zero rows as its own refusal) and the UI says so plainly, but the loop cannot
-- close until a staff UPDATE path exists.
--
-- This is the smallest change that closes it. The action needs NO code change
-- afterwards: an update that returns one row is already treated as success.
--
-- ============================================================================
-- THE DESIGN DECISION THAT MATTERS: SCOPE IT TO ONE COLUMN
-- ============================================================================
-- The obvious version of this migration — `grant update on public.products to
-- authenticated` plus a staff RLS policy — would be a much bigger hole than the
-- feature needs. `products` has **38 columns**, and 8 of them are commercially
-- load-bearing:
--
--     price_per_ton_inr, price_range_min_per_ton_inr, price_range_max_per_ton_inr,
--     price_basis, name, mill_name, supplier_name, specifications
--
-- A table-level UPDATE grant hands a staff session the ability to rewrite a
-- published price through the API — not by using the photo screen, just by
-- calling PostgREST directly with the same session. That is a real edit that
-- would show up on the storefront with no audit trail, and it is far outside
-- "an operator attaches a photograph".
--
-- So the grant is **column-scoped**: `UPDATE (image_url)` only. A staff session
-- can then write the photo pointer and nothing else, whatever the client asks
-- for. Postgres enforces this at the privilege layer, before RLS is even
-- consulted — the two are independent locks, and both must pass.
--
-- ============================================================================
-- CURRENT STATE, MEASURED (not assumed)
-- ============================================================================
--   * products privileges: anon = SELECT; authenticated = SELECT;
--     service_role = everything. Neither anon nor authenticated holds UPDATE —
--     so this migration adds access where there was none, and does not need to
--     revoke anything. (Contrast 042/storage: there, defaults did exist.)
--   * products has RLS enabled (relrowsecurity = true, not forced) and one
--     SELECT policy. No column-level UPDATE privilege exists for either role.
--   * No policy named "Staff update product photo" exists yet — no collision.
--
-- anon: deliberately untouched. Zero anon write, as before.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Privilege — authenticated may update ONE column, and only that one
-- ---------------------------------------------------------------------------
-- Column-level, not table-level. `anon` is not mentioned on purpose: it keeps
-- the SELECT-only grant it already has, and gains nothing here.
grant update (image_url) on public.products to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Policy — and the row must belong to a staff session
-- ---------------------------------------------------------------------------
-- The privilege decides *which column*; this decides *who*. Both are required:
-- a grant with no policy yields zero rows, and a policy cannot grant a privilege
-- the role does not hold. The claim is the same one the auth gates and the
-- bucket policies already rely on — no is_staff() helper exists in public today,
-- so it is inlined exactly as migration 044 inlines it on storage.objects.
create policy "Staff update product photo"
  on public.products
  for update
  to authenticated
  using (
    (auth.jwt() -> 'app_metadata' ->> 'staff')::boolean is true
  )
  with check (
    (auth.jwt() -> 'app_metadata' ->> 'staff')::boolean is true
  );

-- ---------------------------------------------------------------------------
-- 3. Verification — run AFTER apply. Assert ROW_COUNT, never just "no error".
-- ---------------------------------------------------------------------------
-- RLS filters rows silently: a refused write returns success and changes
-- nothing. That false negative is exactly what produced a bogus "NO ERROR" pass
-- during the 042 probes, so every check below counts rows.
--
-- a) The policy exists, is UPDATE, is `to authenticated` only, and carries the
--    staff claim in both `using` and `with_check`.
-- select policyname, cmd, roles::text, coalesce(qual,'-') u, coalesce(with_check,'-') c
--   from pg_policies where schemaname='public' and tablename='products'
--  order by cmd, policyname;
--
-- b) The privilege is column-scoped, and `anon` still has no write of any kind.
-- select grantee, privilege_type, column_name
--   from information_schema.column_privileges
--  where table_schema='public' and table_name='products' and privilege_type='UPDATE';
--   -- expect exactly one row: authenticated / UPDATE / image_url
--
-- select grantee, string_agg(privilege_type, ',') from information_schema.role_table_grants
--  where table_schema='public' and table_name='products' and grantee='anon' group by grantee;
--   -- expect: anon | SELECT   (unchanged)
--
-- c) Behavioural proof — a SEPARATE probe ending in ROLLBACK, not this file.
--    Seed against a product whose image_url is NULL so the change is visible:
--    (as an authenticated role with the staff claim)
--       update public.products set image_url='/images/products/probe-045.webp'
--        where sku='<a SKU with image_url IS NULL>';      -- expect ROW_COUNT 1
--    (as authenticated WITHOUT the staff claim)
--       same update                                      -- expect ROW_COUNT 0, no error
--    (as anon)
--       same update                                      -- expect 42501 (no UPDATE privilege)
--    (staff, reaching for a column it must NOT have)
--       update public.products set price_per_ton_inr=1 where sku='<same>';  -- expect 42501
--    (staff, confirming nothing else moved)
--       select name, price_per_ton_inr, mill_name from public.products where sku='<same>';
--       -- expect the pre-probe values, unchanged, while image_url changed
--
-- d) Nothing else moved.
-- select count(*) from public.schema_migrations;   -- 45 once recorded
-- select count(*) from public.products;            -- 87 / 25 active
-- select count(*) from public.merchants;           -- 2, Singhi untouched
-- select count(*) from pg_policies where schemaname='public';  -- 130 -> 131

-- ---------------------------------------------------------------------------
-- 4. Rollback
-- ---------------------------------------------------------------------------
-- drop policy if exists "Staff update product photo" on public.products;
-- revoke update (image_url) on public.products from authenticated;
--
-- NOTE: the rollback contains a DROP. Per standing instruction, no DROP or
-- DELETE runs without Mohit's explicit permission — this block is documentation,
-- not something to execute unprompted.

COMMIT;
