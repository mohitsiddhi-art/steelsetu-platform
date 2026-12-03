-- 20261202_023_moderation_action_log.sql
-- Module 4 (C2) — an append-only log of every moderation/status change.
--
-- PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION.
--
-- ADDITIVE. One table, one trigger function, five row triggers. Nothing is
-- dropped, no existing table/column/policy/grant is changed, and no DELETE or
-- UPDATE of data appears anywhere in this file.
--
-- Why
-- ---
-- Every moderation action today is an **in-place UPDATE**:
-- `complaints.status` / `resolution_status`, `community_reports.status`,
-- `quality_claims.resolution_status` / `is_verified_original`, and
-- `community_questions.is_active` / `community_buy_requirements.is_active`.
-- Nothing records the previous value, so the desk cannot answer "who rejected
-- this complaint, and when?" — the history is overwritten on each click.
--
-- What it builds
-- --------------
--   * `moderation_actions` — one row per changed field, with the actor, both
--     values and an optional note. SELECT-only to staff; `anon` holds no grant
--     at all, so a signed-out visitor reads nothing.
--   * `log_moderation_action()` — a SECURITY DEFINER trigger function that takes
--     the watched column names as trigger arguments, so **one** function serves
--     every moderated table. It skips a column that did not actually change, and
--     it cannot be bypassed by a future code path (unlike an insert the app has
--     to remember to make).
--   * `moderation_actions_append_only` — reuses the existing
--     `reject_append_only_change()` guard (SQLSTATE 23001), the same one that
--     protects `ledger_entries`, `stock_movements` and
--     `erp_document_status_events`. An audit row is never edited or removed.
--
-- Note on the note: an UPDATE statement carries no reason field, so the trigger
-- reads the optional `app.moderation_note` session setting. A caller that wants
-- a reason in the log sets it in the same transaction
-- (`set_config('app.moderation_note', '...', true)`); callers that do not get
-- NULL. Nothing depends on it.

BEGIN;

/* 1. The log itself. Text id, matching the house style of the other audit
      tables; `row_id` is text because a moderated row may be a uuid or a text
      key, and the log must not care. */
CREATE TABLE IF NOT EXISTS public.moderation_actions (
  id           text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  actor        uuid,
  actor_staff  boolean NOT NULL DEFAULT false,
  table_name   text NOT NULL,
  row_id       text NOT NULL,
  column_name  text NOT NULL,
  from_value   text,
  to_value     text,
  note         text
);

COMMENT ON TABLE public.moderation_actions IS
  'Append-only trail of moderation/status changes (who changed which field, from what, to what, when). SELECT for staff only; written solely by the log_moderation_action trigger.';

CREATE INDEX IF NOT EXISTS moderation_actions_created_idx
  ON public.moderation_actions (created_at DESC);
CREATE INDEX IF NOT EXISTS moderation_actions_entity_idx
  ON public.moderation_actions (table_name, row_id, created_at DESC);

/* 2. Append-only: an audit row is never mutated or removed (SQLSTATE 23001). */
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.moderation_actions'::regclass
      AND tgname = 'moderation_actions_append_only'
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER moderation_actions_append_only
      BEFORE UPDATE OR DELETE ON public.moderation_actions
      FOR EACH ROW EXECUTE FUNCTION public.reject_append_only_change();
  END IF;
END
$$;

/* 3. RLS. Staff read only; `anon` reads nothing. */
ALTER TABLE public.moderation_actions ENABLE ROW LEVEL SECURITY;

-- Defence in depth: a new table in `public` inherits Supabase's default
-- privileges, which hand ALL on it to `anon` and `authenticated` (measured:
-- `pg_default_acl` = arwdDxtm). RLS would still return zero rows to them, but
-- an audit log should not be writable-by-privilege at all. So the privileges
-- are narrowed to exactly what the feature needs: staff SELECT, nothing else.
-- Every write comes from the SECURITY DEFINER trigger below.
REVOKE ALL ON public.moderation_actions FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.moderation_actions FROM authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'moderation_actions'
      AND policyname = 'Staff read moderation_actions'
  ) THEN
    CREATE POLICY "Staff read moderation_actions"
      ON public.moderation_actions
      FOR SELECT
      TO authenticated
      USING (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true'));
  END IF;
END
$$;

GRANT SELECT ON public.moderation_actions TO authenticated;

/* 4. The logger. Watched columns arrive as trigger arguments, so `TG_ARGV`
      drives one loop for every table; a column that did not change is not
      logged, so a no-op save writes nothing. */
CREATE OR REPLACE FUNCTION public.log_moderation_action()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor    uuid := auth.uid();
  v_is_staff boolean := COALESCE((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true', false);
  v_note     text := NULLIF(current_setting('app.moderation_note', true), '');
  v_column   text;
  v_from     text;
  v_to       text;
  v_row_id   text;
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  v_row_id := to_jsonb(NEW) ->> 'id';

  FOREACH v_column IN ARRAY TG_ARGV LOOP
    v_from := to_jsonb(OLD) ->> v_column;
    v_to   := to_jsonb(NEW) ->> v_column;

    IF v_from IS DISTINCT FROM v_to THEN
      INSERT INTO public.moderation_actions
        (actor, actor_staff, table_name, row_id, column_name, from_value, to_value, note)
      VALUES
        (v_actor, v_is_staff, TG_TABLE_NAME, v_row_id, v_column, v_from, v_to, v_note);
    END IF;
  END LOOP;

  RETURN NEW;
END;
$function$;

/* 5. One trigger per moderated surface, naming the columns that matter. */
DO $$
DECLARE
  spec record;
BEGIN
  FOR spec IN
    SELECT * FROM (VALUES
      ('complaints',                   ARRAY['status', 'resolution_status']),
      ('community_reports',            ARRAY['status']),
      ('quality_claims',               ARRAY['resolution_status', 'is_verified_original']),
      ('community_questions',          ARRAY['is_active']),
      ('community_buy_requirements',   ARRAY['is_active'])
    ) AS s(tbl, cols)
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = spec.tbl
    ) AND NOT EXISTS (
      SELECT 1 FROM pg_trigger
      WHERE tgrelid = format('public.%I', spec.tbl)::regclass
        AND tgname = spec.tbl || '_moderation_log'
        AND NOT tgisinternal
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER %I AFTER UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.log_moderation_action(%s)',
        spec.tbl || '_moderation_log',
        spec.tbl,
        (SELECT string_agg(quote_literal(c), ', ') FROM unnest(spec.cols) AS c)
      );
    END IF;
  END LOOP;
END
$$;

COMMIT;
