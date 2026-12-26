-- 20261226_039_supplier_quotes_and_distribution.sql
-- Phase C — the two-sided marketplace: RFQ distribution + CONFIDENTIAL supplier offers.
--
-- *** PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION ***
--
-- What this adds, in one transaction:
--
--   A. public.rfq_distributions       — the missing hop: which mill was sent which
--                                       RFQ, and where that went (sent → viewed →
--                                       quoted / declined / no_response).
--   B. public.supplier_quotes         — a mill's CONFIDENTIAL offer to the desk.
--      public.supplier_quote_items   — its lines.
--   C. The anonymised seller projection: one SECURITY DEFINER function that is the
--      ONLY way a seller reads a requirement, and that CANNOT project buyer_name,
--      company_name, gst_number, user_id or any contact field.
--   D. Two immutability/freeze guards so an UPDATE cannot re-point a distribution
--      at another RFQ/mill, and a reviewed offer cannot be silently rewritten.
--   E. (optional, flagged) quotes.source_supplier_quote_id — provenance from the
--      chosen supplier offer to the buyer-facing quote.
--   F. (optional, flagged) rfq_inquiries.delivery_window — the field the anonymised
--      rule promises ("grade, spec, qty, city/PIN, delivery window") does not exist
--      on the table today; this adds it nullable. If it is not wanted, delete the
--      one ALTER and the projection returns NULL for it.
--
-- ARCHITECTURE INVARIANTS THIS FILE IS WRITTEN TO RESPECT
--   * Desk-mediated (Option 1): a supplier offer is NEVER visible to a buyer. There
--     is no buyer policy on supplier_quotes / supplier_quote_items /
--     rfq_distributions, and the buyer-facing artefact stays `quotes` + `quote_items`.
--   * Anonymised requirements: no policy grants a seller SELECT on `rfq_inquiries`.
--     RLS is therefore deny-by-default for them there, and the only seller read
--     path is the function in (C) — which structurally cannot return the buyer's
--     identity because those columns are not in its select list at all.
--   * Tenant isolation of the personal ERP is untouched: this file does not read,
--     write or alter any `erp_*` / `stock_*` / `ledger_*` object.
--
-- WHAT THIS FILE DOES NOT DO: no DELETE, no TRUNCATE, no DROP TABLE, no DROP COLUMN,
-- no row is added/altered/removed, and no existing policy is dropped. It is purely
-- additive apart from the two CREATE TRIGGER/… guards (which add behaviour to NEW
-- tables only).
--
-- GRANT TRAP (learned from 038): Supabase's `postgres` role carries ALTER DEFAULT
-- PRIVILEGES handing every new `public` table to `anon` AND `authenticated` with
-- arwdDxtm, and every new function to `anon`/`authenticated`/PUBLIC with EXECUTE.
-- A plain GRANT therefore does NOT produce least privilege, and `revoke … from
-- public` does NOT clear the `anon` grant (different grantee). Every object here is
-- therefore revoked from anon AND authenticated AND public BEFORE the narrow grant.
--
-- ROLLBACK: see the commented block at the foot of this file. Every object is new,
-- so the rollback is drops + one `drop column`; nothing that existed before is
-- re-created because nothing that existed before is removed.

BEGIN;

-- ===========================================================================
-- A. rfq_distributions — RFQ → supplier routing
-- ===========================================================================

create table if not exists public.rfq_distributions (
  id                text        primary key default (gen_random_uuid())::text,
  rfq_id            text        not null references public.rfq_inquiries(id) on delete cascade,
  supplier_id       text        not null references public.suppliers(id)      on delete cascade,
  status            text        not null default 'sent'
                                check (status in ('sent', 'viewed', 'quoted', 'declined', 'no_response')),
  sent_at           timestamptz not null default now(),
  viewed_at         timestamptz,
  responded_at      timestamptz,
  -- Back-pointer to the offer this distribution produced. The forward pointer
  -- (supplier_quotes.distribution_id) is added below, once both tables exist.
  supplier_quote_id text,
  created_by        uuid        references auth.users(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- One routing row per (RFQ, mill): re-sending updates the row, it does not fork it.
  unique (rfq_id, supplier_id)
);

create index if not exists rfq_distributions_supplier_status_idx
  on public.rfq_distributions (supplier_id, status);
create index if not exists rfq_distributions_rfq_idx
  on public.rfq_distributions (rfq_id);

comment on table public.rfq_distributions is
  'Which mill was sent which RFQ (the desk-mediated distribution hop) and its progression. rfq_id/supplier_id are immutable (guard trigger); a supplier may only move status.';

-- ===========================================================================
-- B. supplier_quotes — the mill's CONFIDENTIAL offer to the desk
-- ===========================================================================

create table if not exists public.supplier_quotes (
  id              text        primary key default (gen_random_uuid())::text,
  quote_ref       text        not null unique,
  distribution_id text,
  rfq_id          text        not null references public.rfq_inquiries(id) on delete cascade,
  supplier_id     text        not null references public.suppliers(id)      on delete cascade,
  status          text        not null default 'draft'
                              check (status in ('draft', 'submitted', 'withdrawn', 'selected', 'rejected')),
  rate_basis      text        not null default 'MT' check (rate_basis in ('MT', 'unit')),
  currency        text        not null default 'INR',
  subtotal_inr    numeric,
  freight_inr     numeric     not null default 0,
  gst_pct         numeric     not null default 18,
  total_inr       numeric,
  lead_time_days  integer,
  valid_until     date,
  notes           text,
  submitted_at    timestamptz,
  -- Set by the desk when it picks this offer for the buyer-facing quote.
  reviewed_by     uuid        references auth.users(id),
  reviewed_at     timestamptz,
  created_by      uuid        references auth.users(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists supplier_quotes_supplier_status_idx
  on public.supplier_quotes (supplier_id, status);
create index if not exists supplier_quotes_rfq_idx
  on public.supplier_quotes (rfq_id);

comment on table public.supplier_quotes is
  'A mill''s confidential offer to the Singhi desk. Readable by that mill (is_supplier_member) and by staff; NEVER by a buyer — the buyer sees only the separate repriced `quotes` row.';

create table if not exists public.supplier_quote_items (
  id                text        primary key default (gen_random_uuid())::text,
  supplier_quote_id text        not null references public.supplier_quotes(id) on delete cascade,
  position          integer     not null default 1,
  product_id        text        references public.products(id) on delete set null,
  product_name      text,
  sku               text,
  grade             text,
  size_mm           numeric,
  quantity_tons     numeric,
  rate_per_ton_inr  numeric,
  line_total_inr    numeric,
  lead_time_days    integer,
  notes             text,
  created_at        timestamptz not null default now()
);

create index if not exists supplier_quote_items_parent_idx
  on public.supplier_quote_items (supplier_quote_id, position);

-- Circular back-pointer, added now that both tables exist. Nullable on purpose:
-- a distribution exists before any offer does.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'rfq_distributions_supplier_quote_fk'
      and conrelid = 'public.rfq_distributions'::regclass
  ) then
    alter table public.rfq_distributions
      add constraint rfq_distributions_supplier_quote_fk
      foreign key (supplier_quote_id) references public.supplier_quotes(id) on delete set null;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'supplier_quotes_distribution_fk'
      and conrelid = 'public.supplier_quotes'::regclass
  ) then
    alter table public.supplier_quotes
      add constraint supplier_quotes_distribution_fk
      foreign key (distribution_id) references public.rfq_distributions(id) on delete set null;
  end if;
end $$;

-- ===========================================================================
-- F. Optional: the delivery-window field the anonymised rule promises
-- ===========================================================================
alter table public.rfq_inquiries
  add column if not exists delivery_window text;

comment on column public.rfq_inquiries.delivery_window is
  'Free-text delivery expectation ("within 2 weeks", "by 15 Jan"). Surfaced to sellers (anonymised) via supplier_matched_requirements().';

-- ===========================================================================
-- C. The anonymised seller projection — the ONLY seller read of a requirement
-- ===========================================================================
-- SECURITY DEFINER because it must read `rfq_inquiries`, on which no policy
-- admits a supplier (that is the point: a raw read would expose buyer_name,
-- company_name and gst_number). It is therefore self-scoping AND structurally
-- incapable of leaking: the suppressed columns are not in the select list, so no
-- future caller can ask for them.
create or replace function public.supplier_matched_requirements()
returns table (
  distribution_id     text,
  rfq_reference       text,
  product_name        text,
  category            text,
  grade               text,
  size_mm             numeric,
  spec                text,
  quantity_tons       numeric,
  delivery_pincode    text,
  delivery_window     text,
  raised_on           timestamptz,
  distribution_status text,
  sent_at             timestamptz
)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select
    d.id,
    r.reference_id,
    r.product_name,
    p.category,
    p.grade,
    p.thickness_mm,
    -- `products.specifications` is jsonb (a key -> value object), while the buyer's
    -- `custom_specs` is free text. Flatten the jsonb to an ordered "k: v · k: v"
    -- string so the seller reads a spec, not a cast JSON blob. Both sides are
    -- product attributes — no buyer identity is involved either way.
    coalesce(
      nullif(btrim(r.custom_specs), ''),
      (select string_agg(format('%s: %s', kv.key, kv.value), ' · ' order by kv.key)
         from jsonb_each_text(p.specifications) as kv)
    ),
    r.tons,
    r.delivery_pincode,
    r.delivery_window,
    r.created_at,
    d.status,
    d.sent_at
  from public.rfq_distributions d
  join public.rfq_inquiries r on r.id = d.rfq_id
  left join public.products  p on p.id = r.product_id
  where exists (
    select 1 from public.supplier_accounts a
    where a.supplier_id = d.supplier_id
      and a.user_id = auth.uid()
  )
  order by d.sent_at desc;
$function$;

comment on function public.supplier_matched_requirements() is
  'Anonymised requirement inbox for the signed-in seller: grade, spec, qty, PIN and delivery window only. Cannot project buyer_name / company_name / gst_number / user_id — those columns are absent from the select list.';

-- ===========================================================================
-- D. Guards
-- ===========================================================================

-- D1. Routing is immutable, AND a mill's write is limited to its own PROGRESS.
--
--     Why a trigger and not a column-scoped GRANT: the staff desk and the mills
--     share ONE database role (`authenticated`) — the staff claim lives in the JWT,
--     not the role — so `grant update (status)` would clamp the desk too. The
--     trigger can read the claim and distinguish, so the column restriction lives
--     here and a table-wide UPDATE grant stays safe:
--       * rfq_id / supplier_id  — immutable for everyone (re-routing = a new row);
--       * sent_at / created_by  — desk-only (the routing act's own facts);
--       * supplier_quote_id     — a mill may only point its row at its OWN offer;
--       * status                — a mill may set viewed / quoted / declined only.
--                                 `sent` is the desk's routing act and
--                                 `no_response` is the desk's assessment, so
--                                 neither is self-servable;
--       * status = quoted       — requires a real link to one of the mill's own
--                                 submitted offers, so "quoted" can never be an
--                                 empty claim with no offer behind it.
create or replace function public.rfq_distributions_guard()
returns trigger
language plpgsql
as $function$
declare
  is_staff boolean := coalesce(auth.jwt() -> 'app_metadata' ->> 'staff', '') = 'true';
begin
  if new.rfq_id <> old.rfq_id or new.supplier_id <> old.supplier_id then
    raise exception 'rfq_distributions: rfq_id and supplier_id are immutable'
      using errcode = '23514';
  end if;

  if not is_staff then
    if new.sent_at <> old.sent_at or new.created_by is distinct from old.created_by then
      raise exception 'rfq_distributions: sent_at and created_by are desk-only'
        using errcode = '23514';
    end if;

    if new.supplier_quote_id is distinct from old.supplier_quote_id
       and not exists (
         select 1 from public.supplier_quotes q
         where q.id = new.supplier_quote_id
           and q.supplier_id = new.supplier_id
       ) then
      raise exception 'rfq_distributions: supplier_quote_id must be one of this mill''s own offers'
        using errcode = '23514';
    end if;

    if new.status is distinct from old.status
       and new.status not in ('viewed', 'quoted', 'declined') then
      raise exception 'rfq_distributions: a mill may set status to viewed, quoted or declined only (got %)', new.status
        using errcode = '23514';
    end if;

    if new.status = 'quoted' and new.supplier_quote_id is null then
      raise exception 'rfq_distributions: status=quoted requires supplier_quote_id'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists rfq_distributions_guard on public.rfq_distributions;
create trigger rfq_distributions_guard
  before update on public.rfq_distributions
  for each row execute function public.rfq_distributions_guard();

-- D2. A mill owns its offer's CONTENT and its draft lifecycle — never its review.
--       * selected / rejected   — set by the DESK only. Without this, a mill could
--                                 self-declare `selected` and win its own award;
--       * reviewed offer frozen — once the desk has ruled, a non-staff update is
--                                 refused (staff keep the ability to correct);
--       * rfq_id / supplier_id  — immutable, so an offer cannot be moved to another
--                                 requirement or re-attributed to another mill.
create or replace function public.supplier_quotes_guard()
returns trigger
language plpgsql
as $function$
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

  if new.status is distinct from old.status
     and new.status not in ('draft', 'submitted', 'withdrawn') then
    raise exception 'supplier_quotes: only the desk may set status %', new.status
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

drop trigger if exists supplier_quotes_guard on public.supplier_quotes;
create trigger supplier_quotes_guard
  before update on public.supplier_quotes
  for each row execute function public.supplier_quotes_guard();

-- D3. A BEFORE UPDATE guard does not cover an INSERT, so a mill could otherwise
--     OPEN an offer already marked `selected` and win its own award in one call.
--     A new offer may start as draft or submitted only.
create or replace function public.supplier_quotes_insert_guard()
returns trigger
language plpgsql
as $function$
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'staff', '') <> 'true'
     and new.status not in ('draft', 'submitted') then
    raise exception 'supplier_quotes: a new offer may start as draft or submitted only (got %)', new.status
      using errcode = '23514';
  end if;
  return new;
end;
$function$;

drop trigger if exists supplier_quotes_insert_guard on public.supplier_quotes;
create trigger supplier_quotes_insert_guard
  before insert on public.supplier_quotes
  for each row execute function public.supplier_quotes_insert_guard();

-- ===========================================================================
-- E. Optional provenance on the buyer-facing quote (flagged, delete the 2 lines
--    if the desk does not want to record which offer it repriced from)
-- ===========================================================================
alter table public.quotes
  add column if not exists source_supplier_quote_id text
  references public.supplier_quotes(id) on delete set null;

comment on column public.quotes.source_supplier_quote_id is
  'Which confidential supplier offer the desk repriced into this buyer-facing quote. Provenance only — it carries no rate.';

-- ===========================================================================
-- G. RLS
-- ===========================================================================

alter table public.rfq_distributions    enable row level security;
alter table public.supplier_quotes      enable row level security;
alter table public.supplier_quote_items enable row level security;

-- --- rfq_distributions ---
drop policy if exists "Supplier read rfq_distributions" on public.rfq_distributions;
create policy "Supplier read rfq_distributions" on public.rfq_distributions
  for select to authenticated
  using (public.is_supplier_member(supplier_id));

-- The mill moves its own row along (viewed → quoted/declined). USING and CHECK
-- both bind, so a row cannot be MOVED to another mill.
drop policy if exists "Supplier update rfq_distributions" on public.rfq_distributions;
create policy "Supplier update rfq_distributions" on public.rfq_distributions
  for update to authenticated
  using (public.is_supplier_member(supplier_id))
  with check (public.is_supplier_member(supplier_id));

-- The desk routes RFQs. There is no service-role key in the app, so the staff
-- claim is the writer (same shape the quote builder already uses).
drop policy if exists "Staff read rfq_distributions" on public.rfq_distributions;
create policy "Staff read rfq_distributions" on public.rfq_distributions
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

drop policy if exists "Staff insert rfq_distributions" on public.rfq_distributions;
create policy "Staff insert rfq_distributions" on public.rfq_distributions
  for insert to authenticated
  with check ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

drop policy if exists "Staff update rfq_distributions" on public.rfq_distributions;
create policy "Staff update rfq_distributions" on public.rfq_distributions
  for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
  with check ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

-- --- supplier_quotes ---
drop policy if exists "Supplier read supplier_quotes" on public.supplier_quotes;
create policy "Supplier read supplier_quotes" on public.supplier_quotes
  for select to authenticated
  using (public.is_supplier_member(supplier_id));

drop policy if exists "Supplier insert supplier_quotes" on public.supplier_quotes;
create policy "Supplier insert supplier_quotes" on public.supplier_quotes
  for insert to authenticated
  with check (public.is_supplier_member(supplier_id));

drop policy if exists "Supplier update supplier_quotes" on public.supplier_quotes;
create policy "Supplier update supplier_quotes" on public.supplier_quotes
  for update to authenticated
  using (public.is_supplier_member(supplier_id))
  with check (public.is_supplier_member(supplier_id));

-- The desk's comparison surface reads every mill's offer for an RFQ; only staff.
drop policy if exists "Staff read supplier_quotes" on public.supplier_quotes;
create policy "Staff read supplier_quotes" on public.supplier_quotes
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

drop policy if exists "Staff update supplier_quotes" on public.supplier_quotes;
create policy "Staff update supplier_quotes" on public.supplier_quotes
  for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
  with check ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

-- --- supplier_quote_items (scoped through the parent offer) ---
drop policy if exists "Supplier read supplier_quote_items" on public.supplier_quote_items;
create policy "Supplier read supplier_quote_items" on public.supplier_quote_items
  for select to authenticated
  using (exists (
    select 1 from public.supplier_quotes q
    where q.id = supplier_quote_id and public.is_supplier_member(q.supplier_id)
  ));

-- The parent's STATUS is part of the predicate, not just its ownership: a mill
-- must not rewrite line rates on an offer the desk has already reviewed (the
-- parent guard freezes the header; without this the LINES would stay open).
drop policy if exists "Supplier write supplier_quote_items" on public.supplier_quote_items;
create policy "Supplier write supplier_quote_items" on public.supplier_quote_items
  for insert to authenticated
  with check (exists (
    select 1 from public.supplier_quotes q
    where q.id = supplier_quote_id
      and public.is_supplier_member(q.supplier_id)
      and q.status in ('draft', 'submitted', 'withdrawn')
  ));

drop policy if exists "Supplier update supplier_quote_items" on public.supplier_quote_items;
create policy "Supplier update supplier_quote_items" on public.supplier_quote_items
  for update to authenticated
  using (exists (
    select 1 from public.supplier_quotes q
    where q.id = supplier_quote_id
      and public.is_supplier_member(q.supplier_id)
      and q.status in ('draft', 'submitted', 'withdrawn')
  ))
  with check (exists (
    select 1 from public.supplier_quotes q
    where q.id = supplier_quote_id
      and public.is_supplier_member(q.supplier_id)
      and q.status in ('draft', 'submitted', 'withdrawn')
  ));

drop policy if exists "Staff read supplier_quote_items" on public.supplier_quote_items;
create policy "Staff read supplier_quote_items" on public.supplier_quote_items
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

-- NOTE deliberately absent: any policy for a buyer, and any `anon` grant. A buyer
-- reaches ONLY `quotes` / `quote_items`; the confidential side is unreachable.

-- ===========================================================================
-- H. Grants — narrow, explicit, zero anon (see the GRANT TRAP note in the header)
-- ===========================================================================

revoke all on public.rfq_distributions    from anon;
revoke all on public.rfq_distributions    from authenticated;
revoke all on public.supplier_quotes      from anon;
revoke all on public.supplier_quotes      from authenticated;
revoke all on public.supplier_quote_items from anon;
revoke all on public.supplier_quote_items from authenticated;

-- No DELETE anywhere: an offer is withdrawn, a distribution is closed, not erased.
grant select, insert, update on public.rfq_distributions    to authenticated;
grant select, insert, update on public.supplier_quotes      to authenticated;
grant select, insert, update on public.supplier_quote_items to authenticated;

revoke all on function public.supplier_matched_requirements() from public;
revoke all on function public.supplier_matched_requirements() from anon;
grant execute on function public.supplier_matched_requirements() to authenticated;

COMMIT;

-- ===========================================================================
-- ROLLBACK (run only if this migration must be undone)
-- ===========================================================================
-- BEGIN;
--
--   -- H: nothing to un-grant (the objects are dropped below)
--   -- G/E/F: the public-side additions
--   alter table public.quotes          drop column if exists source_supplier_quote_id;
--   alter table public.rfq_inquiries   drop column if exists delivery_window;
--
--   -- D: guards
--   drop trigger  if exists supplier_quotes_guard        on public.supplier_quotes;
--   drop trigger  if exists supplier_quotes_insert_guard on public.supplier_quotes;
--   drop trigger  if exists rfq_distributions_guard      on public.rfq_distributions;
--   drop function if exists public.supplier_quotes_guard();
--   drop function if exists public.supplier_quotes_insert_guard();
--   drop function if exists public.rfq_distributions_guard();
--
--   -- C: the anonymised projection
--   drop function if exists public.supplier_matched_requirements();
--
--   -- B/A: the tables (the cross FKs go with them)
--   drop table if exists public.supplier_quote_items;
--   drop table if exists public.supplier_quotes;
--   drop table if exists public.rfq_distributions;
--
-- COMMIT;
--
-- Nothing that existed before this file is removed, so no policy or object needs
-- re-creating. Re-check that `supplier_accounts` / `seller_listings` (038) and
-- every `erp_*` table are untouched afterwards.

-- ===========================================================================
-- VERIFY AFTER APPLY (read-only, with the expected numbers)
-- ===========================================================================
--   -- the three tables exist and are RLS-on
--   select c.relname, c.relrowsecurity from pg_class c
--     join pg_namespace n on n.oid = c.relnamespace
--    where n.nspname='public'
--      and c.relname in ('rfq_distributions','supplier_quotes','supplier_quote_items');
--
--   -- policies: 5 (rfq_distributions) + 5 (supplier_quotes) + 4 (supplier_quote_items)
--   --           = 14 added. (The first draft of this file said 12 — wrong arithmetic,
--   --           caught by reading the count back from pg_policies after the apply.)
--   select tablename, policyname, cmd from pg_policies where schemaname='public'
--     and tablename in ('rfq_distributions','supplier_quotes','supplier_quote_items') order by 1,3,2;
--   -- policy total: 111 + 14 - 0 = 125  (nothing is dropped by this file)
--   select count(*) from pg_policies where schemaname='public';
--
--   -- ZERO anon grants, both tables and function
--   select table_name, grantee from information_schema.role_table_grants
--    where table_schema='public' and grantee='anon'
--      and table_name in ('rfq_distributions','supplier_quotes','supplier_quote_items');
--   select routine_name, grantee from information_schema.routine_privileges
--    where routine_schema='public' and grantee='anon'
--      and routine_name = 'supplier_matched_requirements';
--
--   -- the projection refuses an ../signed-out caller and never names the buyer:
--   select * from public.supplier_matched_requirements();   -- expect 0 rows, no error
--   select pg_get_functiondef('public.supplier_matched_requirements()'::regproc)
--     not ilike '%buyer_name%';   -- expect TRUE
--
--   -- guards registered: expect rfq_distributions_guard; supplier_quotes_guard;
--   -- supplier_quotes_insert_guard
--   select tgname from pg_trigger where not tgisinternal
--     and tgrelid in ('public.rfq_distributions'::regclass,'public.supplier_quotes'::regclass)
--     order by tgname;
--
--   -- the supplier WRITE SCOPE, proven in one rolled-back request (see the report):
--   --   a member sees only its own distributions; a stranger sees 0;
--   --   a non-staff UPDATE to status='selected' is refused 23514;
--   --   a non-staff UPDATE re-pointing supplier_id is refused 23514;
--   --   a non-staff UPDATE to status='quoted' without an own offer is refused 23514;
--   --   a non-staff INSERT of a distribution is refused 42501 (no insert policy).
--
--   -- 038's objects and the ERP tables untouched
--   select count(*) from public.supplier_accounts;   -- expect 0 (unchanged)
--   select count(*) from pg_policies where schemaname='public' and tablename like 'erp%';
