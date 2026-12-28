-- ============================================================================
-- 20261227_044_product_images_storage.sql
--
--   *** APPLIED 2026-12-28 06:00:34+00 — recorded in schema_migrations (mig 43 -> 44). ***
--
--   *** APPLY IS REAL. THIS FILE IS NOT A DRY RUN. ***
--   House convention: a single BEGIN ... COMMIT. The Management API does not
--   reliably roll back an explicit transaction whose batch aborts part-way
--   (that is how 042's tables arrived ahead of approval), so whatever is sent
--   here lands. To check behaviour first, write a separate probe ending in
--   ROLLBACK — never "test" this file.
--
-- Creates the Supabase Storage bucket that replaces the manual
-- "drop a .webp into apps/web/public/images/products/ and hand-apply an UPDATE"
-- workflow with a staff-only upload path.
--
-- Scope: storage only. It does NOT touch products, RLS on any public table, or
-- any existing policy.
--
-- ============================================================================
-- RLS-ONLY. THERE IS NO `REVOKE ALL ON storage.objects` HERE — AND WHY IT IS
-- STILL ZERO ANON WRITE.
-- ============================================================================
-- An earlier draft of this file mirrored the 042 fix: revoke the Supabase
-- defaults, then grant back narrowly. That was rejected for the storage schema,
-- and reading the live catalog shows why:
--
--   * storage.objects is Supabase-managed (owner: supabase_storage_admin) and
--     the storage API itself runs as `anon`/`authenticated` for public-URL
--     reads. This app holds NO service-role key (see
--     apps/web/src/lib/supabaseServer.ts), so the staff upload path also runs
--     as `authenticated`. Revoking table privileges the API depends on can
--     break public reads and the upload path in the same stroke.
--
--   * Verified in the live catalog: storage.objects has ROW LEVEL SECURITY
--     ENABLED and currently holds **zero** policies. RLS is default-deny, so
--     today not one object is reachable through the API by any role.
--
-- So the guarantee here does not come from privileges — it comes from RLS, which
-- is the model Supabase is built around. `anon` keeps the table-level INSERT
-- privilege Supabase ships it, but with **no INSERT policy that matches it**,
-- Postgres refuses the row. Zero anon write access is enforced at the row level,
-- not the grant level. Every write policy below is `to authenticated` and
-- re-checks the staff claim; there is deliberately no `to anon` counterpart
-- anywhere in this file.
--
-- If privilege-level zero is ever wanted instead, that is a different migration
-- and a different risk conversation. It is not this one.
--
-- ============================================================================
-- WHY THE STAFF CHECK IS INLINED
-- ============================================================================
-- No `is_staff()` helper exists in public today (verified: only
-- is_merchant_member / is_supplier_member). The check is inlined against the
-- same JWT claim the auth gates already rely on:
--     (auth.jwt() -> 'app_metadata' ->> 'staff')::boolean
-- A future public.is_staff() can wrap this expression exactly.
--
-- The bucket is public-READ because product photos are marketing assets that
-- must render on a public catalogue with no session. Writes are staff-only.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. The bucket — public read, 512 KB ceiling, images only
-- ---------------------------------------------------------------------------
-- 512 KB sits above the 400 KB the pre-flight script warns at (README asks for
-- ≤200 KB). It is a hard stop for the pathological case, not the target.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  524288,
  array['image/webp', 'image/jpeg', 'image/png', 'image/avif']
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- 2. Policies — read is public, every write needs the staff claim
-- ---------------------------------------------------------------------------
-- No REVOKE, no GRANT: RLS is the gate (see the header). Four policies, all
-- scoped to this one bucket so none of them can widen another.

-- Public read. Scoped to this bucket so it cannot reach any other.
create policy "Public read product images"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'product-images');

-- Staff upload. There is no anon counterpart in this file — an unauthenticated
-- request matches no INSERT policy and RLS refuses the row.
create policy "Staff upload product images"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (auth.jwt() -> 'app_metadata' ->> 'staff')::boolean is true
  );

-- Staff replace (a re-shoot of the same SKU overwrites the same object path).
create policy "Staff replace product images"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and (auth.jwt() -> 'app_metadata' ->> 'staff')::boolean is true
  )
  with check (
    bucket_id = 'product-images'
    and (auth.jwt() -> 'app_metadata' ->> 'staff')::boolean is true
  );

-- Staff delete (retiring a photo).
create policy "Staff delete product images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'product-images'
    and (auth.jwt() -> 'app_metadata' ->> 'staff')::boolean is true
  );

-- ---------------------------------------------------------------------------
-- 3. Verification — run AFTER apply, read-only
-- ---------------------------------------------------------------------------
-- a) The bucket exists with the expected ceiling and MIME list.
-- select id, public, file_size_limit, allowed_mime_types
--   from storage.buckets where id = 'product-images';
--
-- b) Exactly four policies on storage.objects, and NOT ONE of them is reachable
--    by `anon` for a write. This is the whole guarantee — read it.
-- select policyname, cmd, roles::text,
--        coalesce(qual, '-')       as using_expr,
--        coalesce(with_check, '-') as check_expr
--   from pg_policies
--  where schemaname = 'storage' and tablename = 'objects'
--  order by cmd, policyname;
--
-- c) RLS is still enabled on storage.objects (it was, and nothing here turns it
--    off). If this ever reads false, the policies above are decoration.
-- select relrowsecurity, relforcerowsecurity
--   from pg_class where oid = 'storage.objects'::regclass;
--
-- d) The bucket starts empty, and nothing else in the project moved.
-- select count(*) from storage.objects where bucket_id = 'product-images';  -- 0
-- select count(*) from public.products;                                      -- 87 / 25 active
-- select count(*) from public.merchants;                                     -- 2, Singhi untouched
-- select count(*) from public.schema_migrations;                             -- 44 once recorded
--
-- e) Behavioural proof — a SEPARATE probe ending in ROLLBACK, never this file:
--    - anon INSERT                 -> refused (42501, or 0 rows and no error)
--    - non-staff authenticated     -> 0 rows, no error
--    - staff authenticated INSERT  -> 1 row
--    - staff UPDATE / DELETE       -> 1 row each
--    Assert on ROW_COUNT, not merely on the absence of an error: RLS can filter
--    a write down to nothing and still return success — the exact false negative
--    that produced a bogus "NO ERROR" pass in the 042 probes.

-- ---------------------------------------------------------------------------
-- 4. Rollback
-- ---------------------------------------------------------------------------
-- drop policy if exists "Staff delete product images"  on storage.objects;
-- drop policy if exists "Staff replace product images" on storage.objects;
-- drop policy if exists "Staff upload product images"  on storage.objects;
-- drop policy if exists "Public read product images"   on storage.objects;
-- -- The bucket itself, only if still empty:
-- delete from storage.buckets where id = 'product-images' and not exists (
--   select 1 from storage.objects where bucket_id = 'product-images'
-- );
--
-- NOTE: the rollback contains DROP and DELETE. Per standing instruction, neither
-- runs without Mohit's explicit permission — this block is documentation, not
-- something to execute unprompted.

COMMIT;
