-- 20261227_043_quote_trail_staff_only_and_autolog.sql
-- Phase C — make the quotation trail staff-only, and make it write itself.
--
-- *** APPLY IS REAL. DO NOT "DRY-RUN" THIS FILE. ***
-- The Management API does not reliably roll back an explicit transaction whose
-- batch aborts part-way, so any DDL sent here lands (that is how 042's tables
-- arrived ahead of their approval). Verify by reading the catalog afterwards.
--
-- TWO CHANGES, both agreed explicitly before writing:
--
-- (1) ⚠️ DROP POLICY — approved by Mohit in writing.
--     In 042 I gave the buyer SELECT on their own `quote_status_events`, with a
--     comment congratulating the design for keeping mills out. That was wrong for
--     the same reason it was right about mills: `note` is written by the desk, so
--     it can name a mill or quote a rate back at the buyer. One column cannot be
--     simultaneously an internal working note and a buyer-visible record — it
--     leaks by construction. The trail becomes what it always was: the desk's.
--     The buyer is not left in the dark; they see their quotation's status through
--     the token RPC, which is the surface built to be read by them.
--
-- (2) A trigger so every stage change is recorded, whoever made it.
--     Writing the trail from the app would have covered only the paths the app
--     owns; `place_order_from_quote()` sets `won` inside the database, and would
--     have been the one interesting transition with no record. A trigger on
--     `quotes` cannot be bypassed by a code path we forget.
--
--     It is SECURITY DEFINER on purpose. The trail's INSERT policy admits staff
--     only, but a BUYER changes status too — accepting or rejecting a quotation
--     is theirs to do — and a plain trigger would have let that INSERT fail, which
--     in PostgreSQL fails the *whole* statement: the buyer's acceptance would be
--     refused because our audit insert was. Running as the function owner keeps the
--     audit insert out of the buyer's way while leaving `auth.uid()` intact, so the
--     row still records who really acted. `search_path` is pinned, as the house
--     pattern for a definer function (`is_supplier_member` does the same).
--
--     Note deliberately NOT copied into the event: `quotes.notes` can hold the
--     desk's full note thread. Duplicating it into a second table multiplies the
--     places it can leak from, and the desk note is already readable on the quote.
--
-- SCOPE. One DROP POLICY (approved), one function, one trigger, one index. No
-- table, column or row is created, altered or removed; no grant changes.

BEGIN;

-- ===========================================================================
-- 1. The trail is the desk's — buyer read policy removed (APPROVED DROP)
-- ===========================================================================
DROP POLICY "Buyer read own quote status events" ON public.quote_status_events;

-- After this the table has exactly two policies: "Staff read quote status events"
-- and "Staff insert quote status events". No mill policy ever existed.

-- ===========================================================================
-- 2. Append the event automatically, on any status change, from any code path
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.quotes_log_status_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
declare
  actor text;
  uid   uuid := auth.uid();
begin
  -- The WHEN clause on the trigger already restricts this to real transitions;
  -- the guard is repeated so the function is safe if it is ever re-attached.
  if new.status is not distinct from old.status then
    return null;
  end if;

  -- Who acted, as far as it can honestly be known:
  --   * a staff claim            -> 'staff'
  --   * the quotation's own buyer -> 'buyer'   (a signed-in buyer placing their order)
  --   * nobody identified        -> 'system'  (a TOKEN response, which is
  --     authorised by the token and not by a user, so the actor genuinely is
  --     unknown; `respond_to_quote` is called by signed-OUT visitors)
  actor := case
             when coalesce(auth.jwt() -> 'app_metadata' ->> 'staff', '') = 'true' then 'staff'
             when uid is not null and uid = new.buyer_user_id then 'buyer'
             else 'system'
           end;

  -- `note` stays null: the desk's note thread lives on `quotes` and is not copied
  -- into a second table where it could leak from.
  insert into public.quote_status_events (quote_id, from_status, to_status, actor_role, actor_user_id)
  values (new.id, old.status, new.status, actor, uid);

  return null;  -- AFTER trigger; the return value is ignored
end;
$function$;

-- Fires on any UPDATE that actually moves the status, whatever the SET list says
-- (`after update of status` would miss an update that changes status indirectly).
CREATE TRIGGER quotes_log_status_event
  AFTER UPDATE ON public.quotes
  FOR EACH ROW
  WHEN (old.status IS DISTINCT FROM new.status)
  EXECUTE FUNCTION public.quotes_log_status_event();

-- The trail is read per quote, newest last — the timeline's access path.
CREATE INDEX quote_status_events_quote_created_idx
  ON public.quote_status_events (quote_id, created_at);

-- No EXECUTE grants are revoked: the trigger function is invoked by the system,
-- and an over-eager REVOKE is a foot-gun for whichever role next moves a status.
-- It is not usefully callable by hand — it returns `trigger`.

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ===========================================================================
-- ROLLBACK  (⚠️ contains DROP TRIGGER — needs its own explicit permission)
-- ===========================================================================
-- BEGIN;
--   DROP TRIGGER IF EXISTS quotes_log_status_event ON public.quotes;
--   DROP FUNCTION IF EXISTS public.quotes_log_status_event();
--   DROP INDEX IF EXISTS public.quote_status_events_quote_created_idx;
--   CREATE POLICY "Buyer read own quote status events" ON public.quote_status_events
--     FOR SELECT TO authenticated
--     USING (EXISTS (SELECT 1 FROM public.quotes q
--                    WHERE q.id = quote_status_events.quote_id AND q.buyer_user_id = auth.uid()));
--   NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- (The buyer-read policy is restored only if you are deliberately undoing change 1.)

-- ===========================================================================
-- VERIFY AFTER APPLY  (read it back from the catalog; do not trust the apply call)
-- ===========================================================================
--   -- (1) the buyer policy is gone; two staff policies remain
--   select policyname from pg_policies
--    where schemaname='public' and tablename='quote_status_events' order by policyname;
--     -- expect: Staff insert quote status events, Staff read quote status events
--   select count(*)::int from pg_policies where schemaname='public';   -- expect 131 - 1 = 130
--
--   -- (2) the trigger is attached and enabled
--   select tgname, tgenabled from pg_trigger
--    where tgrelid='public.quotes'::regclass and not tgisinternal;
--     -- expect quotes_log_status_event, tgenabled = 'O'
--
--   -- (3) the function is SECURITY DEFINER with a pinned search_path
--   select p.prosecdef, p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
--    where n.nspname='public' and p.proname='quotes_log_status_event';
--     -- expect prosecdef = true, proconfig = {search_path=public}
--
--   -- (4) a STAGE CHANGE LOGS ITSELF — as STAFF
--   --     update public.quotes set status='issued' where id='<id>';
--     -- expect a new row in quote_status_events with actor_role='staff',
--     --   from_status=old, to_status='issued'
--
--   -- (5) …AND AS A BUYER — which is the case SECURITY DEFINER exists for.
--   --     The status change must SUCCEED **and** be logged; if the definer
--   --     attribute were missing, the buyer's acceptance would be refused.
--   --     update public.quotes set status='accepted' where id='<id>';   -- as the buyer
--     -- expect the update to succeed AND actor_role='buyer'
--
--   -- (6) a no-op update logs nothing
--   --     update public.quotes set status=<same>, notes=<same> where id='<id>';
--     -- expect 0 new rows
--
--   -- (7) the buyer cannot read the trail any more — 0 rows, no error
--   --     select count(*) from public.quote_status_events;   -- as the buyer
--     -- expect 0
--
--   -- (8) nothing else moved
--   select count(*) from public.schema_migrations;   -- expect 43 after recording
--   select count(*) from information_schema.role_table_grants
--    where table_schema='public' and grantee='anon'
--      and table_name in ('quote_status_events','quote_follow_ups');   -- expect 0
