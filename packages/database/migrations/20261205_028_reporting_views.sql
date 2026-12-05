-- 20261205_028_reporting_views.sql
-- Phase A — READ-ONLY reporting views for the CRM/ERP workspace.
--
-- Additive only: no new tables, no data writes, no change to any existing
-- object's grants or triggers. Every view is security_invoker = true so the
-- caller's own RLS policies on erp_documents, erp_document_items, erp_customers,
-- erp_vendors, ledger_entries and stock_items keep applying — a report can
-- never widen access, and the append-only guards (SQLSTATE 23001) still fire on
-- the base-table triggers because nothing here writes.
--
-- Reads: SELECT granted to authenticated + service_role only; anon revoked.
--
-- Ledger semantics relied on (from 016_module3_tenant_erp.sql):
--   account_type  = customer | vendor | ...        (party control accounts)
--   voucher_type  = SALES | PURCHASE | RECEIPT | PAYMENT | JOURNAL
--                 | CREDIT_NOTE | DEBIT_NOTE | OPENING
--   one side per row: (debit_inr > 0) <> (credit_inr > 0)
--   customer: SALES/DEBIT_NOTE  -> debit (invoice)   RECEIPT/CREDIT_NOTE -> credit
--   vendor  : PURCHASE/CREDIT_NOTE -> credit (bill)  PAYMENT/DEBIT_NOTE  -> debit

begin;

-- ===========================================================================
-- 1. Sales register — one row per sales-side document, with receipt position
--    doc_type is exposed so the UI can filter: TAX_INVOICE is the sale proper;
--    PROFORMA and CHALLAN ride along unhidden.
-- ===========================================================================
create or replace view public.v_sales_register
with (security_invoker = true, security_barrier = true) as
select
  d.merchant_id,
  d.id                                   as document_id,
  d.doc_number,
  d.doc_type,
  d.doc_date,
  d.due_date,
  d.status,
  d.party_name,
  d.party_gstin,
  d.is_interstate,
  d.place_of_supply,
  d.subtotal_inr,
  d.discount_inr,
  d.freight_inr,
  d.loading_inr,
  d.cgst_inr,
  d.sgst_inr,
  d.igst_inr,
  d.round_off_inr,
  d.grand_total_inr,
  coalesce(i.line_count, 0)              as line_count,
  coalesce(i.qty_total, 0)               as qty_total,
  coalesce(i.taxable_value, 0)           as taxable_value,
  coalesce(r.received_inr, 0)            as received_inr,
  d.grand_total_inr - coalesce(r.received_inr, 0) as balance_inr,
  case
    when d.grand_total_inr - coalesce(r.received_inr, 0) <= 0 then 'settled'
    when coalesce(r.received_inr, 0) > 0                     then 'part_received'
    else                                                          'unreceived'
  end                                    as receipt_state
from public.erp_documents d
left join lateral (
  select count(*) as line_count,
         sum(it.quantity) as qty_total,
         sum(it.taxable_value) as taxable_value
  from public.erp_document_items it
  where it.document_id = d.id
) i on true
left join lateral (
  -- receipts/posted credits explicitly tied to THIS document.
  -- Unlinked receipts are allocated FIFO in v_receivables_ageing instead.
  select sum(l.credit_inr) as received_inr
  from public.ledger_entries l
  where l.document_id = d.id
    and l.account_type = 'customer'
    and l.voucher_type in ('RECEIPT', 'CREDIT_NOTE')
) r on true
where d.doc_type in ('TAX_INVOICE', 'PROFORMA', 'CHALLAN');

comment on view public.v_sales_register is
  'Sales-side document register (TAX_INVOICE / PROFORMA / CHALLAN) with line totals and receipts posted against each document. security_invoker: caller RLS applies.';

-- ===========================================================================
-- 2. Purchase register — one row per purchase document, with payment position
--    NOTE: the schema has no separate purchase-bill type; doc_type
--    'PURCHASE_ORDER' carries the purchase entry (disclosed, not invented).
-- ===========================================================================
create or replace view public.v_purchase_register
with (security_invoker = true, security_barrier = true) as
select
  d.merchant_id,
  d.id                                   as document_id,
  d.doc_number,
  d.doc_type,
  d.doc_date,
  d.due_date,
  d.status,
  d.vendor_id,
  coalesce(v.name, d.party_name)         as vendor_name,
  v.mill_name                            as vendor_mill_name,
  v.category                             as vendor_category,
  d.party_gstin,
  d.is_interstate,
  d.place_of_supply,
  d.subtotal_inr,
  d.discount_inr,
  d.freight_inr,
  d.loading_inr,
  d.cgst_inr,
  d.sgst_inr,
  d.igst_inr,
  d.round_off_inr,
  d.grand_total_inr,
  coalesce(i.line_count, 0)              as line_count,
  coalesce(i.qty_total, 0)               as qty_total,
  coalesce(p.paid_inr, 0)                as paid_inr,
  d.grand_total_inr - coalesce(p.paid_inr, 0) as balance_inr,
  case
    when d.grand_total_inr - coalesce(p.paid_inr, 0) <= 0 then 'settled'
    when coalesce(p.paid_inr, 0) > 0                      then 'part_paid'
    else                                                       'unpaid'
  end                                    as payment_state
from public.erp_documents d
left join public.erp_vendors v on v.id = d.vendor_id
left join lateral (
  select count(*) as line_count, sum(it.quantity) as qty_total
  from public.erp_document_items it
  where it.document_id = d.id
) i on true
left join lateral (
  select sum(l.debit_inr) as paid_inr
  from public.ledger_entries l
  where l.document_id = d.id
    and l.account_type = 'vendor'
    and l.voucher_type in ('PAYMENT', 'DEBIT_NOTE')
) p on true
where d.doc_type = 'PURCHASE_ORDER';

comment on view public.v_purchase_register is
  'Purchase register over erp_documents.doc_type = PURCHASE_ORDER with line totals and payments posted against each document. security_invoker: caller RLS applies.';

-- ===========================================================================
-- 3. Margin by document — gross margin on the moving-average cost basis
--    est_cost uses stock_items.avg_cost_per_unit. A line with no cost basis
--    contributes 0 to est_cost and is counted in lines_without_cost, so a
--    missing cost can never be mistaken for a 100% margin.
-- ===========================================================================
create or replace view public.v_margin_by_document
with (security_invoker = true, security_barrier = true) as
select
  d.merchant_id,
  d.id                                   as document_id,
  d.doc_number,
  d.doc_date,
  d.status,
  d.party_name,
  sum(it.taxable_value)                  as revenue_inr,
  sum(case when si.avg_cost_per_unit is not null
           then it.quantity * si.avg_cost_per_unit else 0 end) as est_cost_inr,
  sum(case when si.avg_cost_per_unit is not null
           then it.taxable_value - it.quantity * si.avg_cost_per_unit else 0 end) as gross_margin_inr,
  count(*)                               as line_count,
  count(*) filter (where si.avg_cost_per_unit is null) as lines_without_cost,
  case
    when sum(case when si.avg_cost_per_unit is not null then it.taxable_value else 0 end) > 0
    then round(
      100 * sum(case when si.avg_cost_per_unit is not null
                     then it.taxable_value - it.quantity * si.avg_cost_per_unit else 0 end)
          / sum(case when si.avg_cost_per_unit is not null then it.taxable_value else 0 end)
    , 2)
    else null
  end                                    as margin_pct,
  'avg_cost'::text                       as cost_basis
from public.erp_documents d
join public.erp_document_items it on it.document_id = d.id
left join public.stock_items si on si.id = it.stock_item_id
where d.doc_type = 'TAX_INVOICE'
group by d.merchant_id, d.id, d.doc_number, d.doc_date, d.status, d.party_name;

comment on view public.v_margin_by_document is
  'Per-invoice gross margin on stock_items.avg_cost_per_unit (not FIFO lot costing). margin_pct is null when no line has a cost basis. security_invoker: caller RLS applies.';

-- ===========================================================================
-- 4. Receivables ageing (customers) — FIFO allocation, due-date buckets
--    kind: 'invoice' (aged) | 'opening' (ledger OPENING) | 'advance' (excess receipt)
--    configured_opening_inr is the erp_customers value, for reconciliation only —
--    it is NOT added into amount_inr, so nothing is double counted.
-- ===========================================================================
create or replace view public.v_receivables_ageing
with (security_invoker = true, security_barrier = true) as
with debits as (
  select
    l.merchant_id, l.party_id, l.party_name,
    l.id as entry_id, l.document_id, l.entry_date, l.voucher_type,
    d.doc_number,
    coalesce(d.due_date, l.entry_date) as due_date,
    l.debit_inr,
    (l.voucher_type = 'OPENING') as is_opening,
    sum(l.debit_inr) over (
      partition by l.merchant_id, l.party_id
      order by l.entry_date, l.id
      rows between unbounded preceding and current row
    ) as cum_debit
  from public.ledger_entries l
  left join public.erp_documents d on d.id = l.document_id
  where l.account_type = 'customer' and l.debit_inr > 0
),
credits as (
  select merchant_id, party_id, sum(credit_inr) as total_credit
  from public.ledger_entries
  where account_type = 'customer' and credit_inr > 0
  group by merchant_id, party_id
),
debit_tot as (
  select merchant_id, party_id, sum(debit_inr) as total_debit from debits group by merchant_id, party_id
),
aged as (
  select
    b.*,
    greatest(0, least(b.debit_inr, b.cum_debit - coalesce(c.total_credit, 0))) as outstanding_inr,
    greatest(0, current_date - b.due_date)::int as age_days
  from debits b
  left join credits c
    on c.merchant_id = b.merchant_id and c.party_id is not distinct from b.party_id
)
select
  a.merchant_id,
  a.party_id,
  a.party_name,
  cust.company_name                      as party_company,
  cust.gstin                             as party_gstin,
  case when a.is_opening then 'opening' else 'invoice' end as kind,
  a.document_id,
  a.doc_number,
  a.entry_date                           as doc_date,
  a.due_date,
  a.voucher_type,
  a.age_days,
  case
    when a.is_opening       then 'opening'
    when a.age_days <= 30   then '0-30'
    when a.age_days <= 60   then '31-60'
    when a.age_days <= 90   then '61-90'
    else                         '90+'
  end                                    as bucket,
  a.outstanding_inr                      as amount_inr,
  cust.credit_limit_inr,
  cust.opening_balance_inr               as configured_opening_inr
from aged a
left join public.erp_customers cust
  on cust.id = a.party_id and cust.merchant_id = a.merchant_id
where a.outstanding_inr > 0

union all

select
  c.merchant_id,
  c.party_id,
  coalesce(cust.company_name, cust.name) as party_name,
  cust.company_name                      as party_company,
  cust.gstin                             as party_gstin,
  'advance'::text                        as kind,
  null::text                             as document_id,
  null::text                             as doc_number,
  null::date                             as doc_date,
  null::date                             as due_date,
  null::text                             as voucher_type,
  null::int                              as age_days,
  'advance'::text                        as bucket,
  greatest(0, c.total_credit - coalesce(t.total_debit, 0)) as amount_inr,
  cust.credit_limit_inr,
  cust.opening_balance_inr               as configured_opening_inr
from credits c
left join debit_tot t
  on t.merchant_id = c.merchant_id and t.party_id is not distinct from c.party_id
left join public.erp_customers cust
  on cust.id = c.party_id and cust.merchant_id = c.merchant_id
where greatest(0, c.total_credit - coalesce(t.total_debit, 0)) > 0;

comment on view public.v_receivables_ageing is
  'Customer receivables aged FIFO by entry_date into due-date buckets 0-30/31-60/61-90/90+, with opening balances and unallocated advances as separate kind rows. security_invoker: caller RLS applies.';

-- ===========================================================================
-- 5. Creditors ageing (vendors) — mirror of #4
--    kind: 'bill' (aged) | 'opening' (ledger OPENING) | 'advance' (excess payment)
-- ===========================================================================
create or replace view public.v_creditors_ageing
with (security_invoker = true, security_barrier = true) as
with bills as (
  select
    l.merchant_id, l.party_id, l.party_name,
    l.id as entry_id, l.document_id, l.entry_date, l.voucher_type,
    d.doc_number,
    coalesce(d.due_date, l.entry_date) as due_date,
    l.credit_inr,
    (l.voucher_type = 'OPENING') as is_opening,
    sum(l.credit_inr) over (
      partition by l.merchant_id, l.party_id
      order by l.entry_date, l.id
      rows between unbounded preceding and current row
    ) as cum_credit
  from public.ledger_entries l
  left join public.erp_documents d on d.id = l.document_id
  where l.account_type = 'vendor' and l.credit_inr > 0
),
payments as (
  select merchant_id, party_id, sum(debit_inr) as total_paid
  from public.ledger_entries
  where account_type = 'vendor' and debit_inr > 0
  group by merchant_id, party_id
),
bill_tot as (
  select merchant_id, party_id, sum(credit_inr) as total_billed from bills group by merchant_id, party_id
),
aged as (
  select
    b.*,
    greatest(0, least(b.credit_inr, b.cum_credit - coalesce(p.total_paid, 0))) as outstanding_inr,
    greatest(0, current_date - b.due_date)::int as age_days
  from bills b
  left join payments p
    on p.merchant_id = b.merchant_id and p.party_id is not distinct from b.party_id
)
select
  a.merchant_id,
  a.party_id,
  a.party_name,
  coalesce(v.mill_name, v.name)          as party_company,
  v.gstin                                as party_gstin,
  v.category                             as party_category,
  case when a.is_opening then 'opening' else 'bill' end as kind,
  a.document_id,
  a.doc_number,
  a.entry_date                           as doc_date,
  a.due_date,
  a.voucher_type,
  a.age_days,
  case
    when a.is_opening       then 'opening'
    when a.age_days <= 30   then '0-30'
    when a.age_days <= 60   then '31-60'
    when a.age_days <= 90   then '61-90'
    else                         '90+'
  end                                    as bucket,
  a.outstanding_inr                      as amount_inr,
  v.opening_balance_inr                  as configured_opening_inr
from aged a
left join public.erp_vendors v
  on v.id = a.party_id and v.merchant_id = a.merchant_id
where a.outstanding_inr > 0

union all

select
  p.merchant_id,
  p.party_id,
  coalesce(v.mill_name, v.name)          as party_name,
  coalesce(v.mill_name, v.name)          as party_company,
  v.gstin                                as party_gstin,
  v.category                             as party_category,
  'advance'::text                        as kind,
  null::text                             as document_id,
  null::text                             as doc_number,
  null::date                             as doc_date,
  null::date                             as due_date,
  null::text                             as voucher_type,
  null::int                              as age_days,
  'advance'::text                        as bucket,
  greatest(0, p.total_paid - coalesce(t.total_billed, 0)) as amount_inr,
  v.opening_balance_inr                  as configured_opening_inr
from payments p
left join bill_tot t
  on t.merchant_id = p.merchant_id and t.party_id is not distinct from p.party_id
left join public.erp_vendors v
  on v.id = p.party_id and v.merchant_id = p.merchant_id
where greatest(0, p.total_paid - coalesce(t.total_billed, 0)) > 0;

comment on view public.v_creditors_ageing is
  'Supplier payables aged FIFO by entry_date into due-date buckets 0-30/31-60/61-90/90+, with opening balances and excess payments (advances paid) as separate kind rows. security_invoker: caller RLS applies.';

-- ===========================================================================
-- 6. Read-only grants — SELECT only; nothing here is insertable/updatable
--    NOTE: Supabase's `alter default privileges ... grant all on tables to
--    anon, authenticated, service_role` also covers VIEWS, so a freshly created
--    simple view arrives with INSERT/UPDATE/DELETE granted. A simple view is
--    auto-updatable in PostgreSQL, so those grants are revoked explicitly —
--    otherwise "read-only" would be a claim rather than a property.
-- ===========================================================================
revoke all on public.v_sales_register      from anon, authenticated, service_role;
revoke all on public.v_purchase_register   from anon, authenticated, service_role;
revoke all on public.v_margin_by_document  from anon, authenticated, service_role;
revoke all on public.v_receivables_ageing  from anon, authenticated, service_role;
revoke all on public.v_creditors_ageing    from anon, authenticated, service_role;

grant select on public.v_sales_register      to authenticated, service_role;
grant select on public.v_purchase_register   to authenticated, service_role;
grant select on public.v_margin_by_document  to authenticated, service_role;
grant select on public.v_receivables_ageing  to authenticated, service_role;
grant select on public.v_creditors_ageing    to authenticated, service_role;

-- ===========================================================================
-- 7. Record the migration (mirrors 026/027: id = filename)
-- ===========================================================================
insert into public.schema_migrations (id) values ('20261205_028_reporting_views.sql')
on conflict (id) do nothing;

commit;
