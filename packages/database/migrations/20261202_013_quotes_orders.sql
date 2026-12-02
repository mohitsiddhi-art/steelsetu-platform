-- 20261202_013_quotes_orders.sql
-- Module 2 — Private Supplier Quote Links + Structured Quotations, buyer
-- side-by-side comparison, and a controlled order lifecycle.
--
-- PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION.
--
-- ADDITIVE ONLY. Nothing here alters an existing table, policy or grant:
--   * three new tables + their RLS policies and least-privilege grants
--   * one controlled, token-gated read function for the private quote link
--   * two triggers: order status-transition guard + status audit log
--
-- Design notes
-- ------------
-- * Rate integrity: a quote stores the *rate basis* (`ex_mill` / `delivered`)
--   next to the line rates, and the totals are stored explicitly rather than
--   recomputed on read, so an issued quotation can never silently drift.
-- * Private link: quotes have NO public SELECT. The only public read is
--   `public.get_quote_by_token(token)` (SECURITY DEFINER), which returns just
--   the buyer-facing fields for the exact unguessable token in the link.
-- * Lifecycle: PLACED → UNDER_ADMIN_REVIEW → ASSIGNED_TO_SELLER → DISPATCHED
--   → COMPLETED, enforced by trigger; CANCELLED is reachable from any
--   non-terminal state (flagged for review — remove if you want the five
--   statuses only).
-- * No DELETE anywhere — rows are append/update only, matching this lane's rule.

BEGIN;

-- ===========================================================================
-- 1. quotes — a structured quotation from one supplier for one requirement
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.quotes (
  id             text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  quote_ref      text NOT NULL UNIQUE,                       -- SS-QT-YYYY-XXXX
  token          text NOT NULL UNIQUE,                       -- private-link token
  rfq_id         text REFERENCES public.rfq_inquiries(id) ON DELETE SET NULL,
  rfq_reference  text,
  supplier_id    text REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name  text,
  buyer_user_id  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  buyer_name     text,
  buyer_company  text,
  status         text NOT NULL DEFAULT 'issued'
                 CHECK (status IN ('issued','viewed','accepted','rejected','expired','withdrawn')),
  rate_basis     text NOT NULL DEFAULT 'ex_mill'
                 CHECK (rate_basis IN ('ex_mill','delivered')),
  currency       text NOT NULL DEFAULT 'INR',
  subtotal_inr   numeric(14,2),
  freight_inr    numeric(14,2) NOT NULL DEFAULT 0,
  gst_pct        numeric(5,2)  NOT NULL DEFAULT 18,
  total_inr      numeric(14,2),
  valid_until    timestamptz,
  notes          text,
  issued_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  issued_at      timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quotes_rfq_idx      ON public.quotes (rfq_id);
CREATE INDEX IF NOT EXISTS quotes_supplier_idx ON public.quotes (supplier_id);
CREATE INDEX IF NOT EXISTS quotes_buyer_idx    ON public.quotes (buyer_user_id);
CREATE INDEX IF NOT EXISTS quotes_status_idx   ON public.quotes (status);

-- ===========================================================================
-- 2. quote_items — the priced lines behind a quote
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.quote_items (
  id                text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  quote_id          text NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  position          int  NOT NULL DEFAULT 1,
  product_id        text REFERENCES public.products(id) ON DELETE SET NULL,
  product_name      text NOT NULL,
  sku               text,
  grade             text,
  size_mm           numeric(8,3),
  quantity_tons     numeric(12,3),
  rate_per_ton_inr  numeric(14,2),
  line_total_inr    numeric(14,2),
  lead_time_days    int,
  notes             text,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS quote_items_quote_idx ON public.quote_items (quote_id);

-- ===========================================================================
-- 3. orders — the controlled lifecycle
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.orders (
  id                text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  order_ref         text NOT NULL UNIQUE,                    -- SS-ORD-YYYY-XXXX
  rfq_id            text REFERENCES public.rfq_inquiries(id) ON DELETE SET NULL,
  quote_id          text REFERENCES public.quotes(id) ON DELETE SET NULL,
  buyer_user_id     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  buyer_name        text,
  buyer_company     text,
  supplier_id       text REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name     text,
  status            text NOT NULL DEFAULT 'PLACED'
                    CHECK (status IN ('PLACED','UNDER_ADMIN_REVIEW','ASSIGNED_TO_SELLER','DISPATCHED','COMPLETED','CANCELLED')),
  quantity_tons     numeric(12,3),
  total_inr         numeric(14,2),
  placed_at         timestamptz NOT NULL DEFAULT now(),
  dispatched_at     timestamptz,
  completed_at      timestamptz,
  notes             text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_buyer_idx    ON public.orders (buyer_user_id);
CREATE INDEX IF NOT EXISTS orders_supplier_idx ON public.orders (supplier_id);
CREATE INDEX IF NOT EXISTS orders_status_idx   ON public.orders (status);

-- ===========================================================================
-- 4. order_status_events — append-only audit trail
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.order_status_events (
  id             text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  order_id       text NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  from_status    text,
  to_status      text NOT NULL,
  note           text,
  actor_role     text NOT NULL DEFAULT 'system'
                 CHECK (actor_role IN ('system','staff','buyer')),
  actor_user_id  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_status_events_order_idx ON public.order_status_events (order_id);

-- ===========================================================================
-- 5. lifecycle guard — only the declared transitions are legal
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.validate_order_status_transition()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  allowed text[];
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  allowed := CASE OLD.status
    WHEN 'PLACED'              THEN ARRAY['UNDER_ADMIN_REVIEW','CANCELLED']
    WHEN 'UNDER_ADMIN_REVIEW'  THEN ARRAY['ASSIGNED_TO_SELLER','CANCELLED']
    WHEN 'ASSIGNED_TO_SELLER'  THEN ARRAY['DISPATCHED','CANCELLED']
    WHEN 'DISPATCHED'          THEN ARRAY['COMPLETED','CANCELLED']
    ELSE ARRAY[]::text[]        -- COMPLETED / CANCELLED are terminal
  END;

  IF NOT (NEW.status = ANY (allowed)) THEN
    RAISE EXCEPTION 'Illegal order status transition: % -> %', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status = 'DISPATCHED' AND NEW.dispatched_at IS NULL THEN
    NEW.dispatched_at := now();
  END IF;
  IF NEW.status = 'COMPLETED' AND NEW.completed_at IS NULL THEN
    NEW.completed_at := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_validate_status ON public.orders;
CREATE TRIGGER orders_validate_status
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.validate_order_status_transition();

-- ===========================================================================
-- 6. audit trigger — every status change is recorded once
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.log_order_status_event()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_uid      uuid;
  v_is_staff boolean;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    -- Capture who changed it: a staff JWT, any other signed-in user (buyer),
    -- or the system when there is no session (migrations / service context).
    v_uid      := auth.uid();
    v_is_staff := COALESCE((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true', false);

    INSERT INTO public.order_status_events (order_id, from_status, to_status, actor_role, actor_user_id)
    VALUES (
      NEW.id,
      OLD.status,
      NEW.status,
      CASE WHEN v_is_staff THEN 'staff' WHEN v_uid IS NOT NULL THEN 'buyer' ELSE 'system' END,
      v_uid
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_log_status ON public.orders;
CREATE TRIGGER orders_log_status
  AFTER UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.log_order_status_event();

-- ===========================================================================
-- 7. private quote link — token-gated public read (buyer-facing fields only)
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.get_quote_by_token(p_token text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'quote_ref',     q.quote_ref,
    'status',        q.status,
    'rate_basis',    q.rate_basis,
    'currency',      q.currency,
    'subtotal_inr',  q.subtotal_inr,
    'freight_inr',   q.freight_inr,
    'gst_pct',       q.gst_pct,
    'total_inr',     q.total_inr,
    'valid_until',   q.valid_until,
    'notes',         q.notes,
    'supplier_name', q.supplier_name,
    'buyer_name',    q.buyer_name,
    'buyer_company', q.buyer_company,
    'rfq_reference', q.rfq_reference,
    'issued_at',     q.issued_at,
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'position',         i.position,
               'product_name',     i.product_name,
               'sku',              i.sku,
               'grade',            i.grade,
               'size_mm',          i.size_mm,
               'quantity_tons',    i.quantity_tons,
               'rate_per_ton_inr', i.rate_per_ton_inr,
               'line_total_inr',   i.line_total_inr,
               'lead_time_days',   i.lead_time_days,
               'notes',            i.notes
             ) ORDER BY i.position)
      FROM public.quote_items i WHERE i.quote_id = q.id
    ), '[]'::jsonb)
  )
  FROM public.quotes q
  WHERE q.token = p_token
    AND q.status <> 'withdrawn'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_quote_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_quote_by_token(text) TO anon, authenticated;

-- ===========================================================================
-- 8. RLS + least-privilege grants
-- ===========================================================================
ALTER TABLE public.quotes               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quote_items          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_events  ENABLE ROW LEVEL SECURITY;

-- quotes -------------------------------------------------------------------
DROP POLICY IF EXISTS "Buyer read own quotes"   ON public.quotes;
CREATE POLICY "Buyer read own quotes" ON public.quotes
  FOR SELECT TO authenticated
  USING (buyer_user_id = auth.uid());

DROP POLICY IF EXISTS "Staff read quotes"       ON public.quotes;
CREATE POLICY "Staff read quotes" ON public.quotes
  FOR SELECT TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

DROP POLICY IF EXISTS "Staff insert quotes"     ON public.quotes;
CREATE POLICY "Staff insert quotes" ON public.quotes
  FOR INSERT TO authenticated
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

DROP POLICY IF EXISTS "Staff update quotes"     ON public.quotes;
CREATE POLICY "Staff update quotes" ON public.quotes
  FOR UPDATE TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

-- quote_items --------------------------------------------------------------
DROP POLICY IF EXISTS "Buyer read own quote items" ON public.quote_items;
CREATE POLICY "Buyer read own quote items" ON public.quote_items
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.quotes q
    WHERE q.id = quote_items.quote_id AND q.buyer_user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Staff read quote items"   ON public.quote_items;
CREATE POLICY "Staff read quote items" ON public.quote_items
  FOR SELECT TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

DROP POLICY IF EXISTS "Staff write quote items"  ON public.quote_items;
CREATE POLICY "Staff write quote items" ON public.quote_items
  FOR INSERT TO authenticated
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

-- orders -------------------------------------------------------------------
DROP POLICY IF EXISTS "Buyer read own orders"   ON public.orders;
CREATE POLICY "Buyer read own orders" ON public.orders
  FOR SELECT TO authenticated
  USING (buyer_user_id = auth.uid());

DROP POLICY IF EXISTS "Staff read orders"       ON public.orders;
CREATE POLICY "Staff read orders" ON public.orders
  FOR SELECT TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

DROP POLICY IF EXISTS "Staff insert orders"     ON public.orders;
CREATE POLICY "Staff insert orders" ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

DROP POLICY IF EXISTS "Staff update orders"     ON public.orders;
CREATE POLICY "Staff update orders" ON public.orders
  FOR UPDATE TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true')
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

-- order_status_events ------------------------------------------------------
DROP POLICY IF EXISTS "Buyer read own order events" ON public.order_status_events;
CREATE POLICY "Buyer read own order events" ON public.order_status_events
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_status_events.order_id AND o.buyer_user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Staff read order events"  ON public.order_status_events;
CREATE POLICY "Staff read order events" ON public.order_status_events
  FOR SELECT TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

DROP POLICY IF EXISTS "Staff insert order events" ON public.order_status_events;
CREATE POLICY "Staff insert order events" ON public.order_status_events
  FOR INSERT TO authenticated
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true');

-- grants (table-level; the policies above decide which rows) ---------------
REVOKE ALL ON public.quotes, public.quote_items, public.orders, public.order_status_events
  FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.quotes              TO authenticated;
GRANT SELECT, INSERT         ON public.quote_items         TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.orders              TO authenticated;
GRANT SELECT, INSERT         ON public.order_status_events TO authenticated;

COMMIT;
