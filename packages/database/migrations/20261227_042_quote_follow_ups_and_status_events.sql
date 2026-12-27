-- 20261227_042_quote_follow_ups_and_status_events.sql
-- Phase C — the CRM follow-up tracker: what the desk promised, and what actually happened.
--
-- *** PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION ***
--
-- WHY. `quotes` records where a quotation IS, never how it got there or who owes
-- the next move. A buyer's quotation can sit for a fortnight with nobody owning
-- the chase, and a rate revision leaves no trace that one was asked for. Two
-- tables close both gaps: a per-quote task list with an owner and a due date, and
-- an append-only trail of status round-trips.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- ⚠️ ONE DESIGN CHANGE I RECOMMEND, AND WHY (please read before approving)
--
-- The brief asks for `quote_follow_ups` to be **append-only** and to carry
-- `completed_at`. Those two cannot both hold literally: an append-only table
-- refuses UPDATE, so `completed_at` could never be written — the field would be
-- dead on arrival. Rather than pick one silently, here is the choice.
--
--   DESIGN A (what this file implements — RECOMMENDED)
--     `quote_follow_ups` is **write-once for its content, with exactly one
--     permitted transition**: a row is created open, and may later be closed once
--     (`completed_at` null → a timestamp, with `completed_by`). Everything else is
--     frozen by a guard, DELETE is refused outright, and a completed row can never
--     be re-opened or altered. The desk gets to tick a task off; the trail still
--     cannot be quietly rewritten. `quote_status_events` stays **strictly
--     append-only** (23001), exactly like the ledger.
--
--   DESIGN B (literal append-only — say the word and this file changes)
--     `quote_follow_ups` uses `reject_append_only_change()` like `ledger_entries`.
--     Closing a task becomes an INSERT of a second row pointing at the first
--     (`parent_id`, `completed_at`), and "is it open?" is answered by a view that
--     picks the newest row per quote. Faithful to the letter of "append-only"; costs
--     a view and a two-row write per task, which is why I do not recommend it.
--
-- I am surfacing this rather than resolving it quietly because it changes the
-- table's contract, and it is your call, not mine.
-- ─────────────────────────────────────────────────────────────────────────────
--
-- ALSO WORTH KNOWING (found while reading the live schema, not assumed):
--   * `order_status_events` — the shape this trail is asked to match — has **no**
--     append-only trigger, so its rows are editable today. Its three policies and
--     its grant list are copied here; the trigger is *added*, deliberately, because
--     a trail you can edit is not a trail. This is a tightening, not a match.
--   * `quotes` already carries `source_supplier_quote_id` (039 provenance), so a
--     trail row can always be traced back to the mill offer behind it.
--   * Nothing here writes to `quotes`. Flipping `quotes.status` and appending the
--     trail row stay separate, app-side acts — so this migration cannot break
--     `place_order_from_quote()`.
--
-- SCOPE. Two new tables, one new guard function, six policies, five indexes, one
-- append-only trigger, one guard trigger. No existing table, column, row, policy
-- or grant is touched.
--
-- ⚠️ APPLYING THIS IS REAL, EVEN INSIDE `BEGIN ... ROLLBACK`.
-- The Management API endpoint does not reliably roll back an explicit transaction
-- whose batch aborts part-way — the DDL in the aborted run still commits. There is
-- therefore no such thing as a "dry run" of this file: anything sent, lands. Verify
-- by inspecting the live catalog afterwards, never by an expected rollback.

BEGIN;

-- ===========================================================================
-- 1. quote_status_events — append-only round-trip trail (order_status_events shape)
-- ===========================================================================
CREATE TABLE public.quote_status_events (
  id            text        NOT NULL DEFAULT (gen_random_uuid())::text,
  quote_id      text        NOT NULL REFERENCES public.quotes(id),
  from_status   text,
  to_status     text        NOT NULL,
  note          text,
  actor_role    text        NOT NULL DEFAULT 'system',
  actor_user_id uuid,
  created_at    timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT quote_status_events_pkey PRIMARY KEY (id)
);

COMMENT ON TABLE public.quote_status_events IS
  'Append-only trail of a quotation''s status round-trips. Mirrors order_status_events, plus a 23001 append-only trigger.';

CREATE INDEX quote_status_events_quote_idx ON public.quote_status_events (quote_id, created_at);
CREATE INDEX quote_status_events_created_idx ON public.quote_status_events (created_at DESC);

-- a trail you can edit is not a trail
CREATE TRIGGER quote_status_events_append_only
  BEFORE DELETE OR UPDATE ON public.quote_status_events
  FOR EACH ROW EXECUTE FUNCTION public.reject_append_only_change();

-- ===========================================================================
-- 2. quote_follow_ups — the desk's promise: owner, due date, one closure (Design A)
-- ===========================================================================
CREATE TABLE public.quote_follow_ups (
  id             text        NOT NULL DEFAULT (gen_random_uuid())::text,
  quote_id       text        NOT NULL REFERENCES public.quotes(id),
  due_on         date        NOT NULL,
  channel        text        NOT NULL DEFAULT 'call'
                             CONSTRAINT quote_follow_ups_channel_check
                             CHECK (channel IN ('call','whatsapp','email','visit','other')),
  note           text,
  staff_assignee uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  completed_at   timestamp with time zone,
  completed_by   uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_role     text        NOT NULL DEFAULT 'staff',
  created_by     uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at     timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT quote_follow_ups_pkey PRIMARY KEY (id),
  CONSTRAINT quote_follow_ups_completed_together
    CHECK ((completed_at IS NULL) = (completed_by IS NULL))
);

COMMENT ON TABLE public.quote_follow_ups IS
  'A per-quote follow-up: owner, due date, channel, note. Content is written once; the only permitted change is closing it once.';

CREATE INDEX quote_follow_ups_quote_idx      ON public.quote_follow_ups (quote_id, due_on);
CREATE INDEX quote_follow_ups_assignee_idx   ON public.quote_follow_ups (staff_assignee, due_on);
CREATE INDEX quote_follow_ups_open_idx       ON public.quote_follow_ups (due_on) WHERE completed_at IS NULL;

-- The guard. Write-once content, exactly one closure, never a delete.
CREATE OR REPLACE FUNCTION public.quote_follow_ups_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  -- nothing here is ever deleted: close it, or add another
  if tg_op = 'DELETE' then
    raise exception 'quote_follow_ups: a follow-up is never deleted — complete it instead'
      using errcode = 'restrict_violation';
  end if;

  -- a new follow-up is always born open
  if tg_op = 'INSERT' then
    if new.completed_at is not null or new.completed_by is not null then
      raise exception 'quote_follow_ups: a follow-up is created open; complete it afterwards'
        using errcode = '23514';
    end if;
    return new;
  end if;

  -- UPDATE — the content was written once and does not move
  if new.quote_id       is distinct from old.quote_id
     or new.due_on         is distinct from old.due_on
     or new.channel        is distinct from old.channel
     or new.note           is distinct from old.note
     or new.staff_assignee is distinct from old.staff_assignee
     or new.actor_role     is distinct from old.actor_role
     or new.created_by     is distinct from old.created_by
     or new.created_at     is distinct from old.created_at then
    raise exception 'quote_follow_ups: content is written once — add a new follow-up instead'
      using errcode = '23514';
  end if;

  -- …and the one permitted change is closing it, exactly once
  if old.completed_at is not null then
    raise exception 'quote_follow_ups: already completed on %', old.completed_at
      using errcode = '23514';
  end if;
  if new.completed_at is null then
    raise exception 'quote_follow_ups: the only permitted change is completion'
      using errcode = '23514';
  end if;
  if new.completed_by is null then
    raise exception 'quote_follow_ups: completing a follow-up needs completed_by'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

CREATE TRIGGER quote_follow_ups_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.quote_follow_ups
  FOR EACH ROW EXECUTE FUNCTION public.quote_follow_ups_guard();

-- ===========================================================================
-- 3. RLS — staff-only, except a buyer reading their own quotation's trail
-- ===========================================================================
ALTER TABLE public.quote_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_follow_ups   ENABLE ROW LEVEL SECURITY;

-- staff may read the trail
CREATE POLICY "Staff read quote status events" ON public.quote_status_events
  FOR SELECT TO authenticated
  USING (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true'));

-- staff may append to the trail
CREATE POLICY "Staff insert quote status events" ON public.quote_status_events
  FOR INSERT TO authenticated
  WITH CHECK (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true'));

-- the buyer may read the trail of their own quotation, and nothing else
CREATE POLICY "Buyer read own quote status events" ON public.quote_status_events
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.quotes q
    WHERE q.id = quote_status_events.quote_id
      AND q.buyer_user_id = auth.uid()
  ));
-- NOTE: no mill access, deliberately. A mill has its own offer trail
-- (supplier_quotes); the buyer's quotation trail is between the desk and the buyer,
-- and exposing it would leak the desk's negotiating notes to a counterparty.

-- follow-ups are the desk's own working list — staff only, in every direction
CREATE POLICY "Staff read quote follow ups" ON public.quote_follow_ups
  FOR SELECT TO authenticated
  USING (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true'));

CREATE POLICY "Staff insert quote follow ups" ON public.quote_follow_ups
  FOR INSERT TO authenticated
  WITH CHECK (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
              AND created_by = auth.uid()
              AND completed_at IS NULL
              AND completed_by IS NULL);

CREATE POLICY "Staff complete quote follow ups" ON public.quote_follow_ups
  FOR UPDATE TO authenticated
  USING (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true') AND completed_at IS NULL)
  WITH CHECK (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
              AND completed_by = auth.uid());

-- ===========================================================================
-- 4. Grants — zero anon, explicit and narrow otherwise
-- ===========================================================================
-- Supabase's default privileges give a brand-new table in `public` the FULL set
-- (arwdDxtm) for anon, authenticated and service_role — so `GRANT SELECT, INSERT`
-- on its own narrows nothing, it only adds what is already there. The REVOKE has
-- to come first, or the "explicit narrow grants" intent is silently unmet.
REVOKE ALL ON public.quote_status_events FROM anon, authenticated;
REVOKE ALL ON public.quote_follow_ups   FROM anon, authenticated;

GRANT SELECT, INSERT         ON public.quote_status_events TO authenticated;  -- appending only
GRANT SELECT, INSERT, UPDATE ON public.quote_follow_ups   TO authenticated;  -- UPDATE only reaches the closure policy

-- ===========================================================================
-- 5. Reload the API schema cache so PostgREST sees the new tables
-- ===========================================================================
NOTIFY pgrst, 'reload schema';

COMMIT;

-- ===========================================================================
-- ROLLBACK  (⚠️ contains DROP TABLE — needs its own explicit permission)
-- ===========================================================================
-- BEGIN;
--   DROP TRIGGER IF EXISTS quote_status_events_append_only ON public.quote_status_events;
--   DROP TRIGGER IF EXISTS quote_follow_ups_guard ON public.quote_follow_ups;
--   DROP TABLE IF EXISTS public.quote_status_events;
--   DROP TABLE IF EXISTS public.quote_follow_ups;
--   DROP FUNCTION IF EXISTS public.quote_follow_ups_guard();
--   NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- (`reject_append_only_change()` is shared with four existing tables and is NOT dropped.)

-- ===========================================================================
-- VERIFY AFTER APPLY  (read-only probes; expected answers inline)
--
-- OBSERVED 2026-12-27 on this project (mig 42 recorded, all probes rolled back,
-- zero rows left behind). The refusals arrive in two layers, which is worth
-- knowing before reading a zero-error result as a pass:
--   privilege / RLS first — an UPDATE on the trail and a DELETE of a follow-up
--     return 42501 (no grant), and a second closure or a mill's write returns
--     NO ERROR with 0 rows affected;
--   the guard second — an OPEN row's content rewrite and a born-completed row
--     return 23514, and the 23001 trigger covers elevated roles.
-- A refusal is proved by "no error AND no change", not by an error alone.
-- ===========================================================================
--   -- (1) both tables exist, both append-only / guarded
--   select tgname from pg_trigger where tgrelid = 'public.quote_status_events'::regclass and not tgisinternal;
--     -- expect quote_status_events_append_only
--   select tgname from pg_trigger where tgrelid = 'public.quote_follow_ups'::regclass and not tgisinternal;
--     -- expect quote_follow_ups_guard
--
--   -- (2) an UPDATE on the trail is refused
--   --     update public.quote_status_events set note='x' where id='<id>';
--     -- expect ERROR 42501 permission denied — `authenticated` has no UPDATE
--     --   grant, so the refusal happens one layer ABOVE the trigger. The 23001
--     --   append-only trigger is the backstop for postgres and service_role.
--
--   -- (3) a follow-up cannot be born completed
--   --     insert ... (completed_at = now(), completed_by = <uid>)
--     -- expect ERROR 23514 "created open"   (the BEFORE INSERT guard fires
--     --   before the FK is even checked, so no fixture row is needed)
--
--   -- (4) a follow-up's content cannot be rewritten
--   --     update public.quote_follow_ups set due_on = due_on + 1 where id='<id>';
--     -- expect ERROR 23514 "content is written once"   (on an OPEN row — on a
--     --   completed row the UPDATE policy's USING clause already excludes it,
--     --   so the guard is never reached and there is no error)
--
--   -- (5) but it CAN be closed once, by its own staff member
--   --     update public.quote_follow_ups set completed_at = now(), completed_by = auth.uid();
--     -- expect success (as staff, 1 row)
--
--   -- (6) and cannot be closed twice
--   --     (run 5 again)
--     -- expect NO ERROR and 0 rows affected — the UPDATE policy's USING clause
--     --   requires completed_at IS NULL, so the row is filtered before the guard
--     --   runs. Silence plus zero rows is the refusal; assert on the row count,
--     --   never on the absence of an error.
--
--   -- (7) a follow-up cannot be deleted
--   --     delete from public.quote_follow_ups where id='<id>';
--     -- expect ERROR 42501 permission denied (no DELETE grant). The guard's
--     --   DELETE branch refuses it too, for postgres and service_role.
--
--   -- (8) a NON-staff (buyer/mill) sees nothing and can change nothing
--   --     select count(*) from public.quote_follow_ups;            -- as the mill -> 0
--   --     update public.quote_follow_ups set completed_at = now(); -- as the mill -> 0 rows
--
--   -- (9) zero anon, exactly as intended
--   select table_name, grantee from information_schema.role_table_grants
--    where table_schema='public' and grantee='anon'
--      and table_name in ('quote_status_events','quote_follow_ups');
--     -- expect zero rows
--
--   -- (10) the grants are genuinely narrow, not the Supabase default
--   select table_name, string_agg(privilege_type,',' order by privilege_type) privs
--     from information_schema.role_table_grants
--    where table_schema='public' and grantee='authenticated'
--      and table_name in ('quote_status_events','quote_follow_ups') group by table_name;
--     -- expect quote_status_events = INSERT,SELECT ; quote_follow_ups = INSERT,SELECT,UPDATE
--
--   -- (11) nothing else moved
--   select count(*) from pg_policies where schemaname='public';   -- expect 125 + 6 = 131
--   select count(*) from public.schema_migrations;                -- expect 42 after recording
