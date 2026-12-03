-- 20261202_025_trust_scores_upsert_grant.sql
-- Module 4 (C3 fix) — let the staff-only score upsert write its own conflict
-- target.
--
-- CONFIRMED BY MOHIT — safe to apply.
--
-- ADDITIVE. One GRANT. Nothing is created, dropped or restructured, no existing
-- policy or privilege is withdrawn, and no data statement (INSERT/UPDATE/DELETE)
-- appears anywhere in this file. Re-running it is a no-op, because GRANT is
-- idempotent — a database that already has the privilege is left exactly as it is.
--
-- Why
-- ---
-- The recompute writes scores with `supabase-js`'s
-- `.from('supplier_trust_scores').upsert(rows, { onConflict: 'supplier_id' })`.
-- PostgREST turns that into
--
--   INSERT INTO supplier_trust_scores (...) VALUES (...)
--   ON CONFLICT (supplier_id)
--   DO UPDATE SET supplier_id = EXCLUDED.supplier_id, trust_score = ..., ...
--
-- i.e. it lists the **conflict target itself** among the columns being updated.
-- The `authenticated` role holds only a **column-scoped** UPDATE grant on
-- `supplier_trust_scores` (migration 011), which covers every value column but
-- not `supplier_id` — so the statement died with
--
--   SQLSTATE 42501   permission denied for table supplier_trust_scores
--
-- which the service treats as fatal, so the whole recompute aborted at its first
-- write and the desk reported "Trust recompute failed." Nothing else was written,
-- because the score upsert is the first write in the run.
--
-- Reproduced before this fix, inside BEGIN … ROLLBACK:
--   * the upsert *with* `supplier_id = EXCLUDED.supplier_id` in the SET list
--     → 42501, as in production;
--   * the identical upsert *without* that line → 201 OK;
--   * `UPDATE supplier_trust_scores SET <col> = <col> WHERE false` for each
--     payload column → allowed for trust_score, tier, updated_at,
--     complaint_count, … and denied for `supplier_id` alone.
--
-- Why this is the minimal safe fix
-- --------------------------------
-- It grants exactly the one missing column privilege and widens nothing else.
-- Every write to this table is still authorised by the existing staff-only RLS
-- policies ("Staff insert on supplier_trust_scores" / "Staff update on
-- supplier_trust_scores"), whose predicate is `app_metadata.staff = 'true'` — so
-- a non-staff session still cannot write, with or without this grant. `anon`
-- holds no UPDATE privilege on this table and none is granted here.
--
-- The alternative considered was a code change — replacing the merge-duplicates
-- upsert with an explicit UPDATE-then-INSERT pair — which needs two round trips
-- and more moving parts. The one-line grant is smaller, and it also fixes any
-- future code that upserts on this table the same way.

BEGIN;

GRANT UPDATE (supplier_id) ON public.supplier_trust_scores TO authenticated;

COMMIT;
