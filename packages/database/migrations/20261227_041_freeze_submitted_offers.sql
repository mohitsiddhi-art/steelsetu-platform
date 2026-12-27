-- 20261227_041_freeze_submitted_offers.sql
-- Phase C — move the mill-side freeze from the app into the database.
--
-- *** PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION ***
--
-- WHY. Batch 2 froze a submitted offer *in the app only*: the form offers Edit
-- for a draft and Withdraw/Revise for a submitted offer. Nothing stopped a mill
-- from writing the same row through the API. Today the database refuses a mill an
-- edit only once the desk has ruled (`selected`/`rejected`); a `submitted` offer's
-- header and its lines can still be rewritten. This migration closes that gap.
--
-- ⚠️ PREREQUISITE — A SMALL APP CHANGE FIRST, OR SUBMIT BREAKS.
-- `saveOffer` currently inserts the header with `status='submitted'` and THEN
-- inserts its items. Under rule (b) below, the items INSERT would be refused
-- because the parent is no longer a draft, and every submit would fail. The write
-- order must become:
--
--     create:  header(status='draft') → items → header→'submitted' → distribution→'quoted'
--     edit:    header(content, still 'draft') → items upsert → header→'submitted' → distribution→'quoted'
--
--     (reviseOffer already inserts a draft header first, so it needs no change.)
--
-- Each step is then individually safe: a failure before the promote leaves a
-- DRAFT with its lines — never a submitted offer missing lines, and never a
-- distribution marked quoted against an offer that does not exist.
--
-- SCOPE. One function replaced and two policies altered. No table, column, row,
-- grant or trigger is touched. No `DROP` and no `DELETE` anywhere: the two
-- policies are changed with ALTER POLICY, which keeps their names and their role
-- list intact.
--
-- WHO MAY STILL DO WHAT, after this migration:
--   * a mill   — create drafts; edit a draft freely; submit; WITHDRAW a submitted
--                offer; create a revision (which is a new draft)  … but it can no
--                longer edit a submitted offer's figures, lines, validity or notes;
--   * the desk — unchanged: it may set `selected`/`rejected` and may still edit
--                anything (the guard returns early for staff, deliberately);
--   * a buyer  — unaffected: a buyer never touches these tables.

BEGIN;

-- ---------------------------------------------------------------------------
-- (a) Header: once submitted, a mill may only withdraw it — nothing else moves.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.supplier_quotes_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare
  is_staff boolean := coalesce(auth.jwt() -> 'app_metadata' ->> 'staff', '') = 'true';
begin
  if is_staff then
    return new;
  end if;

  if new.supplier_id <> old.supplier_id or new.rfq_id <> old.rfq_id then
    raise exception 'supplier_quotes: supplier_id and rfq_id are immutable'
      using errcode = '23514';
  end if;

  if old.status in ('selected', 'rejected') then
    raise exception 'supplier_quotes: a reviewed offer is frozen (status %)', old.status
      using errcode = '23514';
  end if;

  -- NEW (041): a submitted offer is frozen for its own mill. The one permitted
  -- transition is withdrawal, and nothing else on the row may move with it —
  -- otherwise "withdraw" could be used as a vehicle to rewrite the numbers.
  if old.status <> 'draft' then
    if new.status is distinct from 'withdrawn' then
      raise exception 'supplier_quotes: a submitted offer may only be withdrawn (attempted %)', new.status
        using errcode = '23514';
    end if;

    if new.subtotal_inr     is distinct from old.subtotal_inr
       or new.freight_inr      is distinct from old.freight_inr
       or new.gst_pct          is distinct from old.gst_pct
       or new.total_inr        is distinct from old.total_inr
       or new.rate_basis       is distinct from old.rate_basis
       or new.lead_time_days   is distinct from old.lead_time_days
       or new.valid_until      is distinct from old.valid_until
       or new.notes            is distinct from old.notes
       or new.distribution_id  is distinct from old.distribution_id then
      raise exception 'supplier_quotes: a submitted offer is frozen — withdraw it and create a revision'
        using errcode = '23514';
    end if;

    return new;
  end if;

  -- unchanged: a draft may become submitted or withdrawn, and only the desk may
  -- set anything else.
  if new.status is distinct from old.status
     and new.status not in ('draft', 'submitted', 'withdrawn') then
    raise exception 'supplier_quotes: only the desk may set status %', new.status
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

-- ---------------------------------------------------------------------------
-- (b) Lines: a mill may write lines only while the offer is a DRAFT.
--     (INSERT on submit is covered by the prerequisite reorder above.)
-- ---------------------------------------------------------------------------
ALTER POLICY "Supplier write supplier_quote_items" ON public.supplier_quote_items
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.supplier_quotes q
      WHERE q.id = supplier_quote_items.supplier_quote_id
        AND public.is_supplier_member(q.supplier_id)
        AND q.status = 'draft'
    )
  );

ALTER POLICY "Supplier update supplier_quote_items" ON public.supplier_quote_items
  USING (
    EXISTS (
      SELECT 1 FROM public.supplier_quotes q
      WHERE q.id = supplier_quote_items.supplier_quote_id
        AND public.is_supplier_member(q.supplier_id)
        AND q.status = 'draft'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.supplier_quotes q
      WHERE q.id = supplier_quote_items.supplier_quote_id
        AND public.is_supplier_member(q.supplier_id)
        AND q.status = 'draft'
    )
  );

COMMIT;

-- ===========================================================================
-- ROLLBACK (restores the exact 039 behaviour)
-- ===========================================================================
-- BEGIN;
--
-- CREATE OR REPLACE FUNCTION public.supplier_quotes_guard()
--  RETURNS trigger LANGUAGE plpgsql
-- AS $function$
-- declare
--   is_staff boolean := coalesce(auth.jwt() -> 'app_metadata' ->> 'staff', '') = 'true';
-- begin
--   if is_staff then return new; end if;
--   if new.supplier_id <> old.supplier_id or new.rfq_id <> old.rfq_id then
--     raise exception 'supplier_quotes: supplier_id and rfq_id are immutable' using errcode = '23514';
--   end if;
--   if old.status in ('selected', 'rejected') then
--     raise exception 'supplier_quotes: a reviewed offer is frozen (status %)', old.status using errcode = '23514';
--   end if;
--   if new.status is distinct from old.status
--      and new.status not in ('draft', 'submitted', 'withdrawn') then
--     raise exception 'supplier_quotes: only the desk may set status %', new.status using errcode = '23514';
--   end if;
--   return new;
-- end;
-- $function$;
--
-- ALTER POLICY "Supplier write supplier_quote_items" ON public.supplier_quote_items
--   WITH CHECK (EXISTS (SELECT 1 FROM public.supplier_quotes q WHERE q.id = supplier_quote_items.supplier_quote_id
--     AND public.is_supplier_member(q.supplier_id) AND q.status = ANY (ARRAY['draft','submitted','withdrawn']))); 
--
-- ALTER POLICY "Supplier update supplier_quote_items" ON public.supplier_quote_items
--   USING (EXISTS (SELECT 1 FROM public.supplier_quotes q WHERE q.id = supplier_quote_items.supplier_quote_id
--     AND public.is_supplier_member(q.supplier_id) AND q.status = ANY (ARRAY['draft','submitted','withdrawn'])))
--   WITH CHECK (EXISTS (SELECT 1 FROM public.supplier_quotes q WHERE q.id = supplier_quote_items.supplier_quote_id
--     AND public.is_supplier_member(q.supplier_id) AND q.status = ANY (ARRAY['draft','submitted','withdrawn'])));
-- COMMIT;

-- ===========================================================================
-- VERIFY AFTER APPLY (read-only, expected answers inline)
-- ===========================================================================
--   -- (1) a MILL still cannot edit a submitted offer's figures
--   --     fixture inside one rolled-back transaction, then:
--   --     update public.supplier_quotes set subtotal_inr = 1 where id='probe';
--   --     expect  23514 "a submitted offer may only be withdrawn"
--
--   -- (2) a MILL can still WITHDRAW a submitted offer
--   --     update public.supplier_quotes set status='withdrawn' where id='probe';
--   --     expect  success
--
--   -- (3) a MILL cannot add a line to a submitted offer
--   --     insert into public.supplier_quote_items (...) values (...);
--   --     expect  42501 (RLS: no policy admits it)
--
--   -- (4) the DESK is unaffected
--   --     (as staff) update public.supplier_quotes set status='selected' where id='probe';
--   --     expect  success
--
--   -- (5) the guard is the live one (not a stale copy)
--   select pg_get_functiondef(p.oid) ilike '%withdraw it and create a revision%' as has_041
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname='public' and p.proname='supplier_quotes_guard';
--     -- expect TRUE
--
--   -- (6) nothing else moved
--   select count(*) from pg_policies where schemaname='public';   -- expect 125 (ALTER, not DROP+CREATE)
--   select count(*) from public.schema_migrations;                -- expect 41 after recording
