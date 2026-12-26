-- 20261226_038_seller_accounts_and_listings.sql
-- Phase B — Seller Centre identity/listing schema + tenant-privacy narrowing.
--
-- *** PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION ***
--
-- Three changes, in one transaction:
--
--   A. ADDITIVE schema for the Seller Centre (nothing existing is touched):
--        public.supplier_accounts      — the missing account <-> mill link (1:N)
--        public.is_supplier_member()   — the RLS predicate Phase C will reuse
--        public.seller_listings        — a marketplace-facing *projection*
--      No column is added to products / suppliers / merchants / any ERP table.
--
--   B. PRIVACY narrowing (the approved B1-b decision): DROP the five raw
--      staff cross-tenant READ policies on the ERP books/events/stock trails.
--      `Staff read merchants` is deliberately KEPT — it is tenant *identity*
--      (a label), not the tenant's books.
--
--   C. REPLACEMENT visibility: one SECURITY DEFINER function,
--        public.staff_erp_integrity()
--      that returns per-tenant COUNTS ONLY — no party name, no amount, no
--      GSTIN, no voucher reference. Raw rows become unreachable to staff.
--
-- WHAT THIS FILE DOES NOT DO: no DELETE, no TRUNCATE, no DROP TABLE, no DROP
-- COLUMN, no data migration, no row is added/altered/removed. It only creates
-- objects and drops eight policy definitions (DDL on policies, not on data).
--
-- SEQUENCING NOTE: applying B before the code that calls C leaves
-- `/admin/erp-audit`'s ERP panels empty (services/auditService.ts:183-240 reads
-- those tables directly). Ship this migration and the auditService switch to
-- `staff_erp_integrity()` in the SAME batch, or accept a temporarily empty
-- panel. Say which when approving.
--
-- ROLLBACK (see the block at the foot of this file): dropping the two new
-- tables + the two new functions and re-creating the five policies restores the
-- previous state exactly — no data is at risk in either direction.

BEGIN;

-- ===========================================================================
-- A. Seller Centre schema
-- ===========================================================================

-- A1. account <-> mill link. 1:N on purpose: a mill may have several accounts
--     (owners, accountants, branch staff), mirroring merchant_members.
create table if not exists public.supplier_accounts (
  -- text id, like merchants / merchant_members / the ERP tables (all of which
  -- default to (gen_random_uuid())::text), so every tenant-side key agrees.
  id          text        primary key default (gen_random_uuid())::text,
  supplier_id text        not null references public.suppliers(id)  on delete cascade,
  user_id     uuid        not null references auth.users(id)        on delete cascade,
  role        text        not null default 'member' check (role in ('owner', 'member')),
  created_at  timestamptz not null default now(),
  unique (supplier_id, user_id)
);

create index if not exists supplier_accounts_user_idx
  on public.supplier_accounts (user_id);

comment on table public.supplier_accounts is
  'Links a signed-in account to a public.suppliers row (1:N). Provisioning is operator/service-role only: there is deliberately NO insert/update policy, so an account can never claim a mill for itself.';

-- A2. The RLS predicate, mirroring is_merchant_member() exactly.
create or replace function public.is_supplier_member(p_supplier_id text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select exists (
    select 1 from public.supplier_accounts a
    where a.supplier_id = p_supplier_id
      and a.user_id = auth.uid()
  );
$function$;

-- A3. The marketplace-facing listing. A *projection*: the seller's private
--     stock stays in the ERP (stock_items / stock_movements). inventory_tons is
--     an independent field in Phase B by decision, so the two layers are not
--     coupled; nothing here invents a rate or a stock figure — both may be null.
create table if not exists public.seller_listings (
  id                  text        primary key default (gen_random_uuid())::text,
  supplier_id         text        not null references public.suppliers(id) on delete cascade,
  product_id          text        references public.products(id) on delete set null,
  sku                 text,
  title               text        not null,
  grade               text,
  size_mm             numeric,
  price_basis         text        not null default 'MT' check (price_basis in ('MT', 'unit')),
  price_per_ton_inr   numeric,
  minimum_order_tons  numeric,
  inventory_tons      numeric     not null default 0,
  lead_time_days      integer,
  city                text,
  status              text        not null default 'draft' check (status in ('draft', 'published', 'paused')),
  published_at        timestamptz,
  created_by          uuid        references auth.users(id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists seller_listings_supplier_status_idx
  on public.seller_listings (supplier_id, status);

comment on table public.seller_listings is
  'Seller Centre listings. Owner-scoped by is_supplier_member(); NOT publicly readable in Phase B — a published listing stays inside the Seller Centre until a later phase decides storefront publication.';

-- A4. RLS + policies.
alter table public.supplier_accounts enable row level security;
alter table public.seller_listings  enable row level security;

-- An account may resolve its own memberships (that is how the Seller Centre
-- knows which mill it is), and nothing else. No write policy at all.
drop policy if exists "Read own supplier accounts" on public.supplier_accounts;
create policy "Read own supplier accounts" on public.supplier_accounts
  for select to authenticated
  using (user_id = auth.uid());

-- Listings are readable and writable only inside the seller's own tenant.
drop policy if exists "Supplier read seller_listings" on public.seller_listings;
create policy "Supplier read seller_listings" on public.seller_listings
  for select to authenticated
  using (public.is_supplier_member(supplier_id));

drop policy if exists "Supplier insert seller_listings" on public.seller_listings;
create policy "Supplier insert seller_listings" on public.seller_listings
  for insert to authenticated
  with check (public.is_supplier_member(supplier_id));

drop policy if exists "Supplier update seller_listings" on public.seller_listings;
create policy "Supplier update seller_listings" on public.seller_listings
  for update to authenticated
  using (public.is_supplier_member(supplier_id))
  with check (public.is_supplier_member(supplier_id));

-- A5. Grants. Deliberately NO grant to `anon` on either table.
--
-- IMPORTANT: Supabase's `postgres` role carries ALTER DEFAULT PRIVILEGES that
-- hand every new table in `public` to `anon` AND `authenticated` with ALL
-- privileges, and every new function to `anon`/`authenticated`/PUBLIC with
-- EXECUTE. A plain GRANT therefore does NOT produce least privilege here — the
-- defaults must be revoked first. (Found by verification after the first apply:
-- the tables came back with anon = arwdDxtm.) The house convention is a narrow
-- explicit set: `erp_customers` is INSERT,SELECT,UPDATE for authenticated and
-- nothing at all for anon.
revoke all on public.supplier_accounts from anon;
revoke all on public.supplier_accounts from authenticated;
grant select on public.supplier_accounts to authenticated;

revoke all on public.seller_listings from anon;
revoke all on public.seller_listings from authenticated;
grant select, insert, update on public.seller_listings to authenticated;

-- A6. Function execution. Same default-privilege trap: revoke from PUBLIC *and*
--     from anon, then grant only to the role that evaluates the policies.
revoke all on function public.is_supplier_member(text) from public;
revoke all on function public.is_supplier_member(text) from anon;
grant execute on function public.is_supplier_member(text) to authenticated;

-- ===========================================================================
-- B. Privacy narrowing — the approved B1-b drop
-- ===========================================================================
-- These five were created by 20261202_021_staff_erp_audit_read.sql purely for
-- /admin/erp-audit. With them gone, a staff JWT reads zero rows of any tenant's
-- books; the desk's visibility is replaced by the aggregate function in (C).
-- `Staff read merchants` is NOT in this list — that one stays (tenant label).

drop policy if exists "Staff read erp_documents"             on public.erp_documents;
drop policy if exists "Staff read erp_document_status_events" on public.erp_document_status_events;
drop policy if exists "Staff read stock_items"               on public.stock_items;
drop policy if exists "Staff read stock_movements"           on public.stock_movements;
drop policy if exists "Staff read ledger_entries"            on public.ledger_entries;

-- ===========================================================================
-- C. Replacement: aggregate-only staff integrity function
-- ===========================================================================
-- SECURITY DEFINER, so it bypasses RLS by design — which is exactly why it
-- (1) verifies the staff claim in-body before returning anything, and
-- (2) can only ever return counts and one timestamp. It has no way to express a
-- party name, an amount, a GSTIN or a voucher reference: those columns are
-- never projected. merchant_id is an opaque id (the desk already holds the
-- `merchants` label via the policy kept in B).
create or replace function public.staff_erp_integrity()
returns table (
  merchant_id                    text,
  ledger_entries                 bigint,
  stock_items                    bigint,
  stock_movements                bigint,
  documents                      bigint,
  document_status_events         bigint,
  negative_stock_items           bigint,
  ledger_rows_without_document   bigint,
  documents_without_status_event bigint,
  latest_activity_at             timestamptz
)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'staff', '') <> 'true' then
    raise exception 'staff_erp_integrity: a staff session is required'
      using errcode = '42501';
  end if;

  return query
  select
    m.id,
    (select count(*) from public.ledger_entries  l where l.merchant_id = m.id),
    (select count(*) from public.stock_items     s where s.merchant_id = m.id),
    (select count(*) from public.stock_movements v where v.merchant_id = m.id),
    (select count(*) from public.erp_documents   d where d.merchant_id = m.id),
    (select count(*) from public.erp_document_status_events e where e.merchant_id = m.id),
    -- integrity signals, not content
    (select count(*) from public.stock_items     s where s.merchant_id = m.id and s.quantity < 0),
    (select count(*) from public.ledger_entries  l where l.merchant_id = m.id and l.document_id is null),
    (select count(*) from public.erp_documents   d
      where d.merchant_id = m.id
        and d.status <> 'DRAFT'
        and not exists (
          select 1 from public.erp_document_status_events e where e.document_id = d.id
        )),
    greatest(
      (select max(l.created_at) from public.ledger_entries l where l.merchant_id = m.id),
      (select max(d.created_at) from public.erp_documents  d where d.merchant_id = m.id)
    )
  from public.merchants m
  order by m.id;
end;
$function$;

revoke all on function public.staff_erp_integrity() from public;
revoke all on function public.staff_erp_integrity() from anon;
grant execute on function public.staff_erp_integrity() to authenticated;

comment on function public.staff_erp_integrity() is
  'Aggregate-only replacement for the dropped staff ERP read policies: per-tenant row counts and integrity signals. Returns no party name, amount, GSTIN or voucher reference. Requires app_metadata.staff = true, verified in-body.';

COMMIT;

-- ===========================================================================
-- ROLLBACK (run only if this migration must be undone)
-- ===========================================================================
-- BEGIN;
--
--   -- C: remove the aggregate replacement
--   drop function if exists public.staff_erp_integrity();
--
--   -- B: restore the five staff read policies exactly as 021 created them
--   do $$
--   declare target text;
--   begin
--     foreach target in array array[
--       'ledger_entries','stock_movements','stock_items',
--       'erp_document_status_events','erp_documents'
--     ]
--     loop
--       if not exists (
--         select 1 from pg_policies
--         where schemaname='public' and tablename=target
--           and policyname='Staff read '||target
--       ) then
--         execute format(
--           'create policy %I on public.%I for select to authenticated using ((auth.jwt() -> %L ->> %L) = %L)',
--           'Staff read '||target, target, 'app_metadata', 'staff', 'true');
--       end if;
--     end loop;
--   end $$;
--
--   -- A: remove the Seller Centre schema (empty by construction at rollback time)
--   drop table if exists public.seller_listings;
--   drop table if exists public.supplier_accounts;
--   drop function if exists public.is_supplier_member(text);
--
-- COMMIT;
--
-- ===========================================================================
-- VERIFY AFTER APPLY (read-only)
-- ===========================================================================
--   select tablename, policyname, cmd from pg_policies
--    where schemaname='public' and tablename in ('supplier_accounts','seller_listings');
--   select c.relname, c.relrowsecurity from pg_class c
--    join pg_namespace n on n.oid=c.relnamespace
--    where n.nspname='public' and c.relname in ('supplier_accounts','seller_listings');
--   select count(*) from pg_policies           -- 112 - 5 + 4 = 111
--    where schemaname='public';
--   select policyname from pg_policies          -- expect ZERO rows
--    where schemaname='public' and policyname like 'Staff read %'
--      and tablename <> 'merchants';
--   select table_name, grantee from information_schema.role_table_grants
--    where table_schema='public' and grantee='anon'
--      and table_name in ('supplier_accounts','seller_listings');  -- expect ZERO
--   select routine_name, grantee from information_schema.routine_privileges
--    where routine_schema='public' and grantee='anon'
--      and routine_name in ('is_supplier_member','staff_erp_integrity');  -- expect ZERO
--   select * from public.staff_erp_integrity();  -- expect 42501 (no staff JWT)
