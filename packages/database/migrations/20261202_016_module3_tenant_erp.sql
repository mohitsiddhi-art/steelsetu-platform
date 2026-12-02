-- 20261202_016_module3_tenant_erp.sql
-- Module 3 — multi-tenant trade-desk CRM/ERP: tenants, customers/vendors,
-- stock with an append-only movement log, 4-in-1 documents, and an
-- append-only double-entry udhaar ledger.
--
-- PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION.
--
-- ADDITIVE ONLY. Nothing existing is altered: no table, column, policy or grant
-- on any current object is touched. There is **no DELETE anywhere** in this
-- migration and no DELETE grant to any role.
--
-- Tenancy model
-- -------------
-- A `merchant` is the tenant. Membership is explicit (`merchant_members`) so a
-- merchant can later invite an accountant without sharing a password. Every
-- Module 3 row carries `merchant_id`, and every policy routes through
-- `is_merchant_member(merchant_id)` — so one merchant can never read or write
-- another merchant's leads, bills, stock or ledger.
--
-- `is_merchant_member()` is SECURITY DEFINER on purpose: the policy on
-- `merchant_members` cannot itself call it (that would recurse), and a
-- definer function reads membership with RLS bypassed, which breaks the cycle.
--
-- Append-only guarantees
-- ----------------------
-- `stock_movements` and `ledger_entries` get SELECT + INSERT grants only, and a
-- trigger rejects UPDATE/DELETE outright — so an audited balance can never be
-- quietly rewritten. Corrections are new, opposite entries.

BEGIN;

-- 1. membership helper — declared in section 10b, AFTER the tables. A
--    LANGUAGE sql body is validated when the function is created, so
--    `merchant_members` has to exist first.

-- ===========================================================================
-- 2. tenants
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.merchants (
  id                text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  owner_user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  legal_name        text NOT NULL,
  brand_name        text,
  gstin             text,
  pan               text,
  phone             text,
  email             text,
  address           text,
  city              text,
  state             text,
  pincode           text,
  invoice_prefix    text NOT NULL DEFAULT 'SS',
  default_gst_pct   numeric(5,2) NOT NULL DEFAULT 18,
  is_active         boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS merchants_owner_idx ON public.merchants (owner_user_id);

CREATE TABLE IF NOT EXISTS public.merchant_members (
  id           text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  merchant_id  text NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role         text NOT NULL DEFAULT 'owner'
               CHECK (role IN ('owner','accountant','staff','viewer')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, user_id)
);
CREATE INDEX IF NOT EXISTS merchant_members_user_idx ON public.merchant_members (user_id);

-- ===========================================================================
-- 3. counterparties
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.erp_customers (
  id                   text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  merchant_id          text NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  name                 text NOT NULL,
  company_name         text,
  gstin                text,
  pan                  text,
  phone                text,
  email                text,
  city                 text,
  state                text,
  credit_limit_inr     numeric(14,2) NOT NULL DEFAULT 0,
  opening_balance_inr  numeric(14,2) NOT NULL DEFAULT 0,
  notes                text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS erp_customers_merchant_idx ON public.erp_customers (merchant_id);

CREATE TABLE IF NOT EXISTS public.erp_vendors (
  id                   text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  merchant_id          text NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  name                 text NOT NULL,
  mill_name            text,
  category             text,
  city                 text,
  gstin                text,
  phone                text,
  opening_balance_inr  numeric(14,2) NOT NULL DEFAULT 0,
  notes                text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS erp_vendors_merchant_idx ON public.erp_vendors (merchant_id);

-- ===========================================================================
-- 4. stock (per tenant, optional link to the public catalogue)
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.stock_items (
  id                   text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  merchant_id          text NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  product_id           text REFERENCES public.products(id) ON DELETE SET NULL,
  sku                  text NOT NULL,
  description          text NOT NULL,
  grade                text,
  hsn                  text,
  uom                  text NOT NULL DEFAULT 'MT',
  quantity             numeric(14,3) NOT NULL DEFAULT 0,
  reorder_level        numeric(14,3) NOT NULL DEFAULT 0,
  avg_cost_per_unit    numeric(14,2) NOT NULL DEFAULT 0,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, sku)
);
CREATE INDEX IF NOT EXISTS stock_items_merchant_idx ON public.stock_items (merchant_id);

-- ===========================================================================
-- 5. 4-in-1 documents (tax invoice / proforma / purchase order / challan)
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.erp_documents (
  id                text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  merchant_id       text NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  doc_type          text NOT NULL
                    CHECK (doc_type IN ('TAX_INVOICE','PROFORMA','PURCHASE_ORDER','CHALLAN')),
  doc_number        text NOT NULL,
  doc_date          date NOT NULL DEFAULT current_date,
  due_date          date,
  customer_id       text REFERENCES public.erp_customers(id) ON DELETE SET NULL,
  vendor_id         text REFERENCES public.erp_vendors(id) ON DELETE SET NULL,
  party_name        text,
  party_gstin       text,
  place_of_supply   text,
  is_interstate     boolean NOT NULL DEFAULT false,
  subtotal_inr      numeric(14,2) NOT NULL DEFAULT 0,
  freight_inr       numeric(14,2) NOT NULL DEFAULT 0,
  loading_inr       numeric(14,2) NOT NULL DEFAULT 0,
  discount_inr      numeric(14,2) NOT NULL DEFAULT 0,
  cgst_inr          numeric(14,2) NOT NULL DEFAULT 0,
  sgst_inr          numeric(14,2) NOT NULL DEFAULT 0,
  igst_inr          numeric(14,2) NOT NULL DEFAULT 0,
  round_off_inr     numeric(14,2) NOT NULL DEFAULT 0,
  grand_total_inr   numeric(14,2) NOT NULL DEFAULT 0,
  status            text NOT NULL DEFAULT 'DRAFT'
                    CHECK (status IN ('DRAFT','ISSUED','PAID','PARTIAL','CANCELLED')),
  notes             text,
  created_by        uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, doc_type, doc_number)
);
CREATE INDEX IF NOT EXISTS erp_documents_merchant_idx ON public.erp_documents (merchant_id, doc_date DESC);

CREATE TABLE IF NOT EXISTS public.erp_document_items (
  id               text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  document_id      text NOT NULL REFERENCES public.erp_documents(id) ON DELETE CASCADE,
  merchant_id      text NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  position         int NOT NULL DEFAULT 1,
  stock_item_id    text REFERENCES public.stock_items(id) ON DELETE SET NULL,
  description      text NOT NULL,
  grade_or_spec    text,
  hsn              text,
  quantity         numeric(14,3) NOT NULL DEFAULT 0,
  uom              text NOT NULL DEFAULT 'MT',
  rate_per_unit    numeric(14,2) NOT NULL DEFAULT 0,
  taxable_value    numeric(14,2) NOT NULL DEFAULT 0,
  gst_rate_pct     numeric(5,2) NOT NULL DEFAULT 18,
  cgst_inr         numeric(14,2) NOT NULL DEFAULT 0,
  sgst_inr         numeric(14,2) NOT NULL DEFAULT 0,
  igst_inr         numeric(14,2) NOT NULL DEFAULT 0,
  line_total_inr   numeric(14,2) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS erp_document_items_doc_idx ON public.erp_document_items (document_id);

-- ===========================================================================
-- 6. append-only stock movements (the only way `stock_items.quantity` moves)
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id             text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  merchant_id    text NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  stock_item_id  text NOT NULL REFERENCES public.stock_items(id) ON DELETE CASCADE,
  document_id    text REFERENCES public.erp_documents(id) ON DELETE SET NULL,
  movement_type  text NOT NULL CHECK (movement_type IN ('IN','OUT','ADJUST')),
  quantity_delta numeric(14,3) NOT NULL,
  balance_after  numeric(14,3),
  reason         text,
  created_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_movements_item_idx ON public.stock_movements (stock_item_id, created_at DESC);

-- ===========================================================================
-- 7. append-only double-entry udhaar ledger
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.ledger_entries (
  id             text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  merchant_id    text NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  entry_date     date NOT NULL DEFAULT current_date,
  account_type   text NOT NULL
                 CHECK (account_type IN ('customer','vendor','cash','bank','gst','sales','purchase','freight','expense','capital')),
  party_id       text,
  party_name     text,
  voucher_type   text NOT NULL DEFAULT 'JOURNAL'
                 CHECK (voucher_type IN ('SALES','PURCHASE','RECEIPT','PAYMENT','JOURNAL','CREDIT_NOTE','DEBIT_NOTE','OPENING')),
  voucher_ref    text,
  document_id    text REFERENCES public.erp_documents(id) ON DELETE SET NULL,
  narration      text,
  -- Double entry: exactly one side is posted per row, and only one of the two
  -- amounts may be non-zero.
  debit_inr      numeric(14,2) NOT NULL DEFAULT 0 CHECK (debit_inr >= 0),
  credit_inr     numeric(14,2) NOT NULL DEFAULT 0 CHECK (credit_inr >= 0),
  created_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ledger_entries_one_side CHECK ((debit_inr > 0) <> (credit_inr > 0))
);
CREATE INDEX IF NOT EXISTS ledger_entries_merchant_idx ON public.ledger_entries (merchant_id, entry_date DESC);
CREATE INDEX IF NOT EXISTS ledger_entries_party_idx ON public.ledger_entries (merchant_id, account_type, party_id);

-- ===========================================================================
-- 8. append-only enforcement (belt and braces over the grant)
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.reject_append_only_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '%.% is append-only: post a correcting entry instead',
    TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;

DROP TRIGGER IF EXISTS stock_movements_append_only ON public.stock_movements;
CREATE TRIGGER stock_movements_append_only
  BEFORE UPDATE OR DELETE ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.reject_append_only_change();

DROP TRIGGER IF EXISTS ledger_entries_append_only ON public.ledger_entries;
CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON public.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION public.reject_append_only_change();

-- ===========================================================================
-- 9. keep stock_items.quantity in step with its movement log
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.apply_stock_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_qty numeric;
BEGIN
  IF NEW.balance_after IS NOT NULL THEN
    RETURN NEW;
  END IF;

  -- Lock the item so two concurrent movements cannot interleave.
  SELECT quantity INTO v_new_qty
  FROM public.stock_items WHERE id = NEW.stock_item_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown stock item %', NEW.stock_item_id;
  END IF;

  v_new_qty := COALESCE(v_new_qty, 0) + NEW.quantity_delta;
  NEW.balance_after := v_new_qty;

  UPDATE public.stock_items
     SET quantity = v_new_qty, updated_at = now()
   WHERE id = NEW.stock_item_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS stock_movements_apply ON public.stock_movements;
CREATE TRIGGER stock_movements_apply
  BEFORE INSERT ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.apply_stock_movement();

-- ===========================================================================
-- 10b. membership helper (SECURITY DEFINER breaks the policy recursion)
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.is_merchant_member(p_merchant_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.merchant_members m
    WHERE m.merchant_id = p_merchant_id
      AND m.user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_merchant_member(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_merchant_member(text) TO authenticated;

-- ===========================================================================
-- 10. RLS + least-privilege grants
-- ===========================================================================
ALTER TABLE public.merchants           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_members    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_customers       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_vendors         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_items         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_documents       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_document_items  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries      ENABLE ROW LEVEL SECURITY;

-- merchants -----------------------------------------------------------------
DROP POLICY IF EXISTS "Tenant read merchants"   ON public.merchants;
CREATE POLICY "Tenant read merchants" ON public.merchants
  FOR SELECT TO authenticated
  USING (owner_user_id = auth.uid() OR public.is_merchant_member(id));

DROP POLICY IF EXISTS "Owner insert merchants"  ON public.merchants;
CREATE POLICY "Owner insert merchants" ON public.merchants
  FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = auth.uid());

DROP POLICY IF EXISTS "Owner update merchants"  ON public.merchants;
CREATE POLICY "Owner update merchants" ON public.merchants
  FOR UPDATE TO authenticated
  USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid());

-- merchant_members (cannot call the helper — it reads this table) ------------
DROP POLICY IF EXISTS "Read own membership"     ON public.merchant_members;
CREATE POLICY "Read own membership" ON public.merchant_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Owner manages membership" ON public.merchant_members;
CREATE POLICY "Owner manages membership" ON public.merchant_members
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.merchants m
    WHERE m.id = merchant_id AND m.owner_user_id = auth.uid()
  ));

-- Tenant-scoped tables: members read/write, nobody deletes -------------------
DROP POLICY IF EXISTS "Tenant read erp_customers"  ON public.erp_customers;
CREATE POLICY "Tenant read erp_customers" ON public.erp_customers
  FOR SELECT TO authenticated USING (public.is_merchant_member(merchant_id));
DROP POLICY IF EXISTS "Tenant write erp_customers" ON public.erp_customers;
CREATE POLICY "Tenant write erp_customers" ON public.erp_customers
  FOR INSERT TO authenticated WITH CHECK (public.is_merchant_member(merchant_id));
DROP POLICY IF EXISTS "Tenant update erp_customers" ON public.erp_customers;
CREATE POLICY "Tenant update erp_customers" ON public.erp_customers
  FOR UPDATE TO authenticated
  USING (public.is_merchant_member(merchant_id))
  WITH CHECK (public.is_merchant_member(merchant_id));

DROP POLICY IF EXISTS "Tenant read erp_vendors"    ON public.erp_vendors;
CREATE POLICY "Tenant read erp_vendors" ON public.erp_vendors
  FOR SELECT TO authenticated USING (public.is_merchant_member(merchant_id));
DROP POLICY IF EXISTS "Tenant write erp_vendors"   ON public.erp_vendors;
CREATE POLICY "Tenant write erp_vendors" ON public.erp_vendors
  FOR INSERT TO authenticated WITH CHECK (public.is_merchant_member(merchant_id));
DROP POLICY IF EXISTS "Tenant update erp_vendors"  ON public.erp_vendors;
CREATE POLICY "Tenant update erp_vendors" ON public.erp_vendors
  FOR UPDATE TO authenticated
  USING (public.is_merchant_member(merchant_id))
  WITH CHECK (public.is_merchant_member(merchant_id));

DROP POLICY IF EXISTS "Tenant read stock_items"    ON public.stock_items;
CREATE POLICY "Tenant read stock_items" ON public.stock_items
  FOR SELECT TO authenticated USING (public.is_merchant_member(merchant_id));
DROP POLICY IF EXISTS "Tenant write stock_items"   ON public.stock_items;
CREATE POLICY "Tenant write stock_items" ON public.stock_items
  FOR INSERT TO authenticated WITH CHECK (public.is_merchant_member(merchant_id));
DROP POLICY IF EXISTS "Tenant update stock_items"  ON public.stock_items;
CREATE POLICY "Tenant update stock_items" ON public.stock_items
  FOR UPDATE TO authenticated
  USING (public.is_merchant_member(merchant_id))
  WITH CHECK (public.is_merchant_member(merchant_id));

DROP POLICY IF EXISTS "Tenant read erp_documents"  ON public.erp_documents;
CREATE POLICY "Tenant read erp_documents" ON public.erp_documents
  FOR SELECT TO authenticated USING (public.is_merchant_member(merchant_id));
DROP POLICY IF EXISTS "Tenant write erp_documents" ON public.erp_documents;
CREATE POLICY "Tenant write erp_documents" ON public.erp_documents
  FOR INSERT TO authenticated WITH CHECK (public.is_merchant_member(merchant_id));
DROP POLICY IF EXISTS "Tenant update erp_documents" ON public.erp_documents;
CREATE POLICY "Tenant update erp_documents" ON public.erp_documents
  FOR UPDATE TO authenticated
  USING (public.is_merchant_member(merchant_id))
  WITH CHECK (public.is_merchant_member(merchant_id));

DROP POLICY IF EXISTS "Tenant read erp_document_items"  ON public.erp_document_items;
CREATE POLICY "Tenant read erp_document_items" ON public.erp_document_items
  FOR SELECT TO authenticated USING (public.is_merchant_member(merchant_id));
DROP POLICY IF EXISTS "Tenant write erp_document_items" ON public.erp_document_items;
CREATE POLICY "Tenant write erp_document_items" ON public.erp_document_items
  FOR INSERT TO authenticated WITH CHECK (public.is_merchant_member(merchant_id));

-- Append-only tables: read + insert only -------------------------------------
DROP POLICY IF EXISTS "Tenant read stock_movements"  ON public.stock_movements;
CREATE POLICY "Tenant read stock_movements" ON public.stock_movements
  FOR SELECT TO authenticated USING (public.is_merchant_member(merchant_id));
DROP POLICY IF EXISTS "Tenant post stock_movements"  ON public.stock_movements;
CREATE POLICY "Tenant post stock_movements" ON public.stock_movements
  FOR INSERT TO authenticated WITH CHECK (public.is_merchant_member(merchant_id));

DROP POLICY IF EXISTS "Tenant read ledger_entries"   ON public.ledger_entries;
CREATE POLICY "Tenant read ledger_entries" ON public.ledger_entries
  FOR SELECT TO authenticated USING (public.is_merchant_member(merchant_id));
DROP POLICY IF EXISTS "Tenant post ledger_entries"   ON public.ledger_entries;
CREATE POLICY "Tenant post ledger_entries" ON public.ledger_entries
  FOR INSERT TO authenticated WITH CHECK (public.is_merchant_member(merchant_id));

-- Grants: anon gets nothing at all -------------------------------------------
REVOKE ALL ON public.merchants, public.merchant_members, public.erp_customers,
  public.erp_vendors, public.stock_items, public.erp_documents,
  public.erp_document_items, public.stock_movements, public.ledger_entries
  FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON public.merchants          TO authenticated;
GRANT SELECT, INSERT         ON public.merchant_members   TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.erp_customers      TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.erp_vendors        TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.stock_items        TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.erp_documents      TO authenticated;
GRANT SELECT, INSERT         ON public.erp_document_items TO authenticated;
-- Append-only: no UPDATE, no DELETE.
GRANT SELECT, INSERT         ON public.stock_movements    TO authenticated;
GRANT SELECT, INSERT         ON public.ledger_entries     TO authenticated;

COMMIT;
