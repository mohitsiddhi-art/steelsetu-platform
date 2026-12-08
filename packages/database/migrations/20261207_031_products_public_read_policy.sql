-- 20261207_031_products_public_read_policy.sql
-- Record the public-read policy on `products` that until now existed only in the
-- live database.
--
-- WHY THIS FILE EXISTS
-- --------------------
-- The live database lets `anon`/`authenticated` read the catalogue through a
-- policy named `Allow public read on products` — `FOR SELECT TO public USING
-- (true)`. That policy is in **no** migration: the 2026-12-07 live verification
-- found it by diffing `pg_policies` against the repo, and every other policy
-- name matched.
--
-- The consequence is quiet but real drift. `products` has RLS enabled and
-- `anon` holds a table-level SELECT grant, so a database rebuilt from these
-- migrations would have **no policy permitting a public read** — every product
-- page, grid card and sitemap entry would come back empty. The storefront would
-- look like an empty catalogue on an otherwise healthy deploy.
--
-- WHAT THIS DOES
-- --------------
-- Recreates the *identical* policy. Measured on the live database before
-- writing this file: PERMISSIVE, `cmd = SELECT`, `roles = {public}`,
-- `qual = true`, no `WITH CHECK`. So on a database where the policy already
-- exists this file is a no-op in effect, and on a fresh database it creates the
-- policy the storefront needs.
--
-- ADDITIVE AND NON-DESTRUCTIVE. No table, column or row is touched, no data is
-- deleted or updated, and no privilege is revoked. The only `DROP` is
-- `DROP POLICY IF EXISTS` on this one policy, immediately recreated below — the
-- same shape migration 003 already uses for the sibling public tables
-- (`Public read on brands`, `Public read on brand_products`,
-- `Public read on suppliers`, ...). `CREATE POLICY` has no `IF NOT EXISTS`
-- form, which is why the guarded drop is needed to keep re-runs safe.
--
-- The drop and the create sit in one transaction, so the window in which the
-- policy is absent is never visible to a concurrent reader.

BEGIN;

DROP POLICY IF EXISTS "Allow public read on products" ON public.products;

CREATE POLICY "Allow public read on products"
  ON public.products
  FOR SELECT
  TO public
  USING (true);

COMMIT;
