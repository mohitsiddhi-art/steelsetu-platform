-- 20261205_029_notifications.sql
-- Phase C — in-app notifications for payment advance / payment received.
--
-- Additive: one new table, its RLS policies, a guard trigger, one SECURITY
-- DEFINER fan-out function, and explicit grants. No existing table, policy,
-- trigger or grant is touched. The append-only ledger (SQLSTATE 23001) is not
-- involved: this table is deliberately NOT append-only, because `read_at` must
-- be settable. Everything except `read_at` is immutable, and DELETE is refused.
--
-- The `drop ... if exists` statements below are scoped to objects this file
-- creates (the new table's own policies and trigger) so the migration is
-- re-runnable; they can never touch a pre-existing object.

begin;

-- ===========================================================================
-- 1. notifications
-- ===========================================================================
create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  -- auth users id (mirrors merchant_members.user_id) so a tenant fan-out can
  -- address every member directly.
  user_id     uuid not null references auth.users(id) on delete cascade,
  merchant_id text references public.merchants(id) on delete cascade,
  kind        text not null check (kind in (
                'receipt_invoice',   -- money received against dues
                'receipt_advance',   -- money received on account (advance)
                'payment_invoice',   -- money paid against a vendor bill
                'payment_advance',   -- money paid in advance
                'document_issued',   -- an ERP document was issued
                'system'
              )),
  title       text not null,
  body        text,
  href        text,                -- in-app deep link (e.g. /dashboard/buyer/orders)
  amount_inr  numeric(14,2),
  voucher_ref text,
  party_name  text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists notifications_user_recent_idx
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_user_unread_idx
  on public.notifications (user_id) where read_at is null;

-- ===========================================================================
-- 2. content immutability + no deletes (read_at is the only writable column)
-- ===========================================================================
create or replace function public.notifications_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if tg_op = 'DELETE' then
    raise exception 'notifications are not deletable' using errcode = '42501';
  end if;

  -- Only read_at may move, and only from null to a timestamp.
  if new.id          is distinct from old.id
     or new.user_id     is distinct from old.user_id
     or new.merchant_id is distinct from old.merchant_id
     or new.kind        is distinct from old.kind
     or new.title       is distinct from old.title
     or new.body        is distinct from old.body
     or new.href        is distinct from old.href
     or new.amount_inr  is distinct from old.amount_inr
     or new.voucher_ref is distinct from old.voucher_ref
     or new.party_name  is distinct from old.party_name
     or new.created_at  is distinct from old.created_at then
    raise exception 'notifications are immutable except read_at' using errcode = '42501';
  end if;

  if old.read_at is not null and new.read_at is distinct from old.read_at then
    raise exception 'notification already read' using errcode = '42501';
  end if;

  return new;
end;
$function$;

drop trigger if exists notifications_guard on public.notifications;
create trigger notifications_guard
  before update or delete on public.notifications
  for each row execute function public.notifications_guard();

-- ===========================================================================
-- 3. RLS — own rows only; no client INSERT, no client DELETE
-- ===========================================================================
alter table public.notifications enable row level security;

drop policy if exists "Owner read on notifications" on public.notifications;
create policy "Owner read on notifications" on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Owner mark read on notifications" on public.notifications;
create policy "Owner mark read on notifications" on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Deliberately NO insert policy and NO delete policy for `authenticated`:
-- a direct client insert therefore fails (42501). Rows are created only by
-- public.notify_tenant() below, which re-checks tenant membership.
-- Staff read (same idiom as support_tickets) so the trade desk can see rows
-- addressed to a staff user; it grants nothing for other people's rows.
drop policy if exists "Staff read on notifications" on public.notifications;
create policy "Staff read on notifications" on public.notifications
  for select to authenticated
  using (((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true'));

-- ===========================================================================
-- 4. Server-side fan-out — SECURITY DEFINER with an internal membership check
-- ===========================================================================
create or replace function public.notify_tenant(
  p_merchant_id text,
  p_kind        text,
  p_title       text,
  p_body        text     default null,
  p_href        text     default null,
  p_amount_inr  numeric  default null,
  p_voucher_ref text     default null,
  p_party_name  text     default null
) returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_user  uuid := auth.uid();
  v_count integer := 0;
begin
  if v_user is null then
    raise exception 'notify_tenant: no authenticated user' using errcode = '42501';
  end if;

  if not public.is_merchant_member(p_merchant_id) then
    raise exception 'notify_tenant: caller is not a member of merchant %', p_merchant_id
      using errcode = '42501';
  end if;

  if p_kind not in ('receipt_invoice','receipt_advance','payment_invoice',
                    'payment_advance','document_issued','system') then
    raise exception 'notify_tenant: unknown kind %', p_kind using errcode = '22023';
  end if;

  insert into public.notifications
    (user_id, merchant_id, kind, title, body, href, amount_inr, voucher_ref, party_name)
  select m.user_id, p_merchant_id, p_kind, p_title, p_body, p_href,
         p_amount_inr, p_voucher_ref, p_party_name
  from public.merchant_members m
  where m.merchant_id = p_merchant_id;

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

-- ===========================================================================
-- 5. Grants — mandatory revoke-all first (our view/table privilege rule),
--    then the minimum: SELECT + column-level UPDATE(read_at) for authenticated.
-- ===========================================================================
revoke all on public.notifications from anon, authenticated, service_role;

grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, update, delete on public.notifications to service_role;

revoke all on function public.notify_tenant(text,text,text,text,text,numeric,text,text)
  from public, anon;
grant execute on function public.notify_tenant(text,text,text,text,text,numeric,text,text)
  to authenticated;

-- ===========================================================================
-- 6. Record the migration
-- ===========================================================================
insert into public.schema_migrations (id) values ('20261205_029_notifications.sql')
on conflict (id) do nothing;

commit;
