-- 20261202_024_trust_recompute_runs.sql
-- Module 4 (C3) — a log of every trust-score recompute run.
--
-- PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION.
--
-- ADDITIVE. One table. Nothing is dropped, no existing table/column/policy/grant
-- is changed, and no DELETE or UPDATE of data appears anywhere in this file.
--
-- Why
-- ---
-- The recompute is a button on `/admin/moderation`. When it runs, it upserts
-- every supplier's score, awards badges, soft-revokes the ones no longer earned
-- and restores the ones earned again (migration 022) — and the only trace left
-- is `supplier_trust_scores.last_computed_at`, which says *when* but never *who*,
-- and never *what changed*. If a supplier's badge disappears, nobody can tell
-- whether a human revoked it or a recompute withdrew it, or which run did.
--
-- This table records one row per run, including the counts the recompute already
-- computes internally (`suppliersUpdated`, `badgesWritten`, `badgesRevoked`,
-- `badgesRestored`), so the scoreboard's history becomes answerable.
--
-- Access mirrors `moderation_actions` (migration 023) with one deliberate
-- difference: this table needs a **writer**.
--   * append-only via the existing `reject_append_only_change()` guard (23001) —
--     a run record is never edited or removed;
--   * `anon` is revoked entirely, and `authenticated` keeps only SELECT + INSERT:
--     a staff session may record its own run, and nothing may rewrite history;
--   * a staff INSERT policy gates that write the same way every other staff
--     write is gated (`app_metadata.staff = true`), so a non-staff session
--     cannot forge a run.
--
-- (An earlier draft of this file revoked INSERT too, on the reasoning that "a log
-- should not be client-writable". That was wrong for this table: unlike
-- `moderation_actions`, whose rows come from a trigger, a recompute run has no
-- trigger to observe it — the application IS the writer. Revoking INSERT would
-- have made the log permanently empty. Recorded rather than silently rewritten.)
--
-- `source` distinguishes a human pressing the button from a scheduled run, so a
-- future cron does not muddy the two. It is constrained now, before any writer
-- exists, rather than trusting a caller to spell it right later.

BEGIN;

CREATE TABLE IF NOT EXISTS public.trust_recompute_runs (
  id                text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  started_at        timestamptz NOT NULL DEFAULT now(),
  finished_at       timestamptz,
  actor             uuid,
  source            text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'scheduled')),
  suppliers_updated integer NOT NULL DEFAULT 0,
  badges_written    integer NOT NULL DEFAULT 0,
  badges_revoked    integer NOT NULL DEFAULT 0,
  badges_restored   integer NOT NULL DEFAULT 0,
  note              text
);

COMMENT ON TABLE public.trust_recompute_runs IS
  'Append-only log of trust-score recompute runs (who/when, and what the run changed). SELECT for staff only; never edited or deleted.';

CREATE INDEX IF NOT EXISTS trust_recompute_runs_started_idx
  ON public.trust_recompute_runs (started_at DESC);

/* Append-only: a run record is never mutated or removed (SQLSTATE 23001). */
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.trust_recompute_runs'::regclass
      AND tgname = 'trust_recompute_runs_append_only'
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER trust_recompute_runs_append_only
      BEFORE UPDATE OR DELETE ON public.trust_recompute_runs
      FOR EACH ROW EXECUTE FUNCTION public.reject_append_only_change();
  END IF;
END
$$;

/* RLS, then narrow the inherited privileges to exactly what the feature needs.
   A new table in `public` inherits Supabase's default privileges (`anon`,
   `authenticated` and `service_role` all get ALL — measured), so anything not
   needed is revoked explicitly rather than left to RLS alone. */
ALTER TABLE public.trust_recompute_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.trust_recompute_runs FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.trust_recompute_runs FROM authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'trust_recompute_runs'
      AND policyname = 'Staff read trust_recompute_runs'
  ) THEN
    CREATE POLICY "Staff read trust_recompute_runs"
      ON public.trust_recompute_runs
      FOR SELECT
      TO authenticated
      USING (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'trust_recompute_runs'
      AND policyname = 'Staff insert trust_recompute_runs'
  ) THEN
    CREATE POLICY "Staff insert trust_recompute_runs"
      ON public.trust_recompute_runs
      FOR INSERT
      TO authenticated
      WITH CHECK (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true'));
  END IF;
END
$$;

GRANT SELECT, INSERT ON public.trust_recompute_runs TO authenticated;

COMMIT;
