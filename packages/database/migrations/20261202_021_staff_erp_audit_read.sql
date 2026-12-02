-- 20261202_021_staff_erp_audit_read.sql
-- Module 4 (M4-B) — staff cross-tenant READ of the ERP audit trails.
--
-- PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION.
--
-- ADDITIVE AND READ-ONLY. Six SELECT policies are added; nothing is dropped,
-- no table/column/row is altered, and there is no INSERT/UPDATE/DELETE
-- anywhere in this file. `IF NOT EXISTS`-style guards keep it re-runnable
-- without a DROP statement.
--
-- Why it is needed
-- ----------------
-- `ledger_entries`, `stock_movements`, `stock_items`, `erp_document_status_events`,
-- `erp_documents` and `merchants` are scoped by `is_merchant_member(merchant_id)`.
-- A staff account is deliberately not a merchant member, so PostgREST returns
-- zero rows for it and the audit desk cannot see the ERP trail at all. The
-- public trails (`orders`, `order_status_events`) already have staff-read
-- policies, which is why that half of the desk works today.
--
-- Why this is safe
-- ----------------
--   * The policy predicate is exactly the one the existing staff policies use:
--     `auth.jwt() -> 'app_metadata' ->> 'staff' = 'true'`. Supabase signs
--     `app_metadata` into the access token, so a client cannot forge it, and
--     `anon` holds no table grant at all — a signed-out visitor still reads
--     nothing.
--   * Postgres ORs permissive policies, so this **widens** access for staff
--     without narrowing or changing anything for merchants: a merchant member
--     still sees only their own tenant.
--   * SELECT only. There is no staff INSERT/UPDATE/DELETE policy, so the desk
--     can investigate but can never modify another tenant's books. Both trails
--     stay append-only (SQLSTATE 23001) for everyone.
--
-- After this is applied, `services/auditService.ts` needs no change: it already
-- reads these tables and reports whatever RLS allows.

BEGIN;

DO $$
DECLARE
  target text;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'ledger_entries',
    'stock_movements',
    'stock_items',
    'erp_document_status_events',
    'erp_documents',
    'merchants'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = target
        AND policyname = 'Staff read ' || target
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((auth.jwt() -> %L ->> %L) = %L)',
        'Staff read ' || target,
        target,
        'app_metadata',
        'staff',
        'true'
      );
    END IF;
  END LOOP;
END
$$;

COMMIT;
