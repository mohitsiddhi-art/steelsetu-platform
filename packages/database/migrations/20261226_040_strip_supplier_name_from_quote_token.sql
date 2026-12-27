-- 20261226_040_strip_supplier_name_from_quote_token.sql
-- Phase C — close the mill-name leak at the BOUNDARY, not just in the UI.
--
-- *** PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION ***
--
-- WHY. `get_quote_by_token(p_token)` is the anon-reachable READ for the buyer's
-- private quote link. Its jsonb currently includes the key
--   'supplier_name', q.supplier_name
-- so the mill's name travels to the buyer's browser even though the UI no longer
-- renders it (batch 1 removed it from `QuoteComparison`, `/quotes/[token]` and the
-- buyer orders list, and `createQuote` now writes NULL). A value that is sent but
-- not displayed is still sent: this migration removes the KEY.
--
-- SCOPE. One function, replaced. Nothing else changes:
--   * no table, column or row is touched (the `quotes.supplier_name` COLUMN stays —
--     it is now always NULL and costs nothing; dropping it would be destructive DDL
--     and is not needed);
--   * no policy, grant or role is touched;
--   * the RPC keeps its signature, stability and SECURITY DEFINER posture.
--
-- PRE-VALIDATED against the LIVE body (read-only, no apply): running exactly this
-- regexp_replace over the catalog definition turned 26 jsonb keys into 25, removed
-- 38 characters (the single key line), left `notes` / `buyer_name` / `buyer_company`
-- / `rfq_reference` intact, and left no `supplier_name` anywhere in the result.
--
-- METHOD — SPLICE, DO NOT RETYPE. The body is taken from the live catalog with
-- `pg_get_functiondef`, the one key-line is removed by regex, and the result is
-- executed. Retyping a 40-line jsonb builder by hand risks silently dropping an
-- unrelated key; splicing cannot. Two guards make it fail closed:
--   * if the function is absent, it raises;
--   * if the key is STILL present after the edit, it raises instead of shipping a
--     half-edit. (Verified shape of the line in the live body:
--     `    'supplier_name', q.supplier_name,` — a stray space or a reordered key
--     would leave the marker in place, and the guard catches exactly that.)
--
-- IDEMPOTENT: a second apply finds the key already gone, notices, and does nothing.
--
-- `CREATE OR REPLACE FUNCTION` PRESERVES the existing ACLs, so the `anon` /
-- `authenticated` / `service_role` EXECUTE grants on this RPC survive. The verify
-- block re-reads `proacl` to prove it rather than assume it.
--
-- ROLLBACK: see the block at the foot of this file (re-insert the key with the same
-- splice technique, guarded so a re-run is a no-op).
--
-- CODE FOLLOW-UP (same batch, not a migration): `services/quoteService.ts` still
-- declares `supplier_name: string | null` on `QuoteView` and maps it from the
-- payload. After this migration the field arrives as `undefined`, so the type would
-- be lying. Delete the field from `QuoteView` and its mapper — nothing renders it
-- any more.

BEGIN;

DO $$
DECLARE
  def text;
  new_def text;
BEGIN
  SELECT pg_get_functiondef(p.oid)
    INTO def
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname = 'get_quote_by_token';

  IF def IS NULL THEN
    RAISE EXCEPTION 'get_quote_by_token() not found in public — refusing to guess';
  END IF;

  IF def NOT LIKE '%''supplier_name''%' THEN
    RAISE NOTICE 'get_quote_by_token(): supplier_name already absent — nothing to do';
    RETURN;
  END IF;

  -- Remove the jsonb key line. Anchored on 'supplier_name' followed by its value
  -- expression, so an unrelated key can never match.
  new_def := regexp_replace(
    def,
    E'[ \\t]*''supplier_name'',[ \\t]*q\\.supplier_name,[ \\t]*\\r?\\n',
    '',
    'g'
  );

  IF new_def LIKE '%''supplier_name''%' THEN
    RAISE EXCEPTION 'could not remove the supplier_name key — the live body differs; review it by hand';
  END IF;

  EXECUTE new_def;
  RAISE NOTICE 'get_quote_by_token(): supplier_name key removed';
END
$$;

COMMIT;

-- ===========================================================================
-- ROLLBACK (run only if this migration must be undone)
-- ===========================================================================
-- BEGIN;
--
-- DO $$
-- DECLARE
--   def text;
--   new_def text;
-- BEGIN
--   SELECT pg_get_functiondef(p.oid) INTO def
--     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--    WHERE n.nspname='public' AND p.proname='get_quote_by_token';
--
--   IF def IS NULL THEN
--     RAISE EXCEPTION 'get_quote_by_token() not found';
--   END IF;
--
--   IF def LIKE '%''supplier_name''%' THEN
--     RAISE NOTICE 'supplier_name already present — nothing to do';
--     RETURN;
--   END IF;
--
--   -- Re-insert the key directly after the notes key, matching the original order.
--   new_def := regexp_replace(
--     def,
--     E'([ \\t]*''notes'',[ \\t]*q\\.notes,[ \\t]*\\r?\\n)',
--     E'\\1    ''supplier_name'', q.supplier_name,\\n',
--     'g'
--   );
--
--   IF new_def NOT LIKE '%''supplier_name''%' THEN
--     RAISE EXCEPTION 'rollback could not re-insert the key — apply by hand';
--   END IF;
--
--   EXECUTE new_def;
-- END
-- $$;
--
-- COMMIT;

-- ===========================================================================
-- VERIFY AFTER APPLY (read-only, with the expected answers)
-- ===========================================================================
--   -- the key is gone from the definition.
--   -- NOTE: do NOT use `'public.get_quote_by_token(text)'::regproc` — measured, that
--   -- cast fails with 42883 (the signature does not resolve this way). Read pg_proc.
--   select pg_get_functiondef(p.oid) ilike '%supplier_name%'
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname = 'get_quote_by_token';
--     -- expect FALSE
--
--   -- the RPC still answers, and does so for an unknown token without erroring
--   select public.get_quote_by_token('definitely-not-a-token');   -- expect NULL
--
--   -- ACLs survived CREATE OR REPLACE (EXECUTE for anon/authenticated/service_role)
--   select coalesce(array_to_string(p.proacl, ' | '), '(default: PUBLIC EXECUTE)')
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname='public' and p.proname='get_quote_by_token';
--
--   -- a real token's payload: no 'supplier_name' key on the jsonb
--   --   (requires a live quote row; with `quotes` at 0 rows, use a rolled-back seed)
--   select (public.get_quote_by_token((select token from public.quotes limit 1))) ? 'supplier_name';
--     -- expect FALSE, or NULL if there is no quote to read
--
--   -- nothing else moved
--   select count(*) from pg_policies where schemaname='public';        -- expect 125
--   select count(*) from public.schema_migrations;                     -- expect 40 after recording
