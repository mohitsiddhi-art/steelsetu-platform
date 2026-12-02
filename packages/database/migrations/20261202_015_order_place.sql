-- 20261202_015_order_place.sql
-- Module 2 (Part B) — convert a quotation into a controlled order record, and
-- log the order's very first status.
--
-- PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION.
--
-- ADDITIVE ONLY: one function + one AFTER INSERT trigger. No table, column,
-- policy or grant on any existing object is changed, and the existing
-- `orders_validate_status` / `orders_log_status` (UPDATE) triggers are left
-- exactly as they are.
--
-- WHY a function: `orders` INSERT is staff-only by design (migration 013). A
-- buyer accepting a private quote has no staff JWT, so placement must be
-- token-authorised — the same reasoning as `respond_to_quote`. The function
-- copies the LOCKED quote totals (it never recomputes a rate), refuses a quote
-- that is withdrawn / expired / rejected, and is idempotent: asking twice for
-- the same quote returns the existing order instead of creating a duplicate.

BEGIN;

-- ===========================================================================
-- 1. log the initial status (the UPDATE trigger only fires on transitions)
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.log_order_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_uid      uuid;
  v_is_staff boolean;
BEGIN
  v_uid      := auth.uid();
  v_is_staff := COALESCE((auth.jwt() -> 'app_metadata' ->> 'staff') = 'true', false);

  INSERT INTO public.order_status_events (order_id, from_status, to_status, actor_role, actor_user_id)
  VALUES (
    NEW.id,
    NULL,
    NEW.status,
    CASE WHEN v_is_staff THEN 'staff' WHEN v_uid IS NOT NULL THEN 'buyer' ELSE 'system' END,
    v_uid
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_log_insert ON public.orders;
CREATE TRIGGER orders_log_insert
  AFTER INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.log_order_insert();

-- ===========================================================================
-- 2. place an order from a private quote link (token-authorised)
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.place_order_from_quote(
  p_token text,
  p_note  text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quote     public.quotes;
  v_existing  public.orders;
  v_order_id  text;
  v_order_ref text;
  v_qty       numeric;
  v_note      text;
  v_ok        boolean := false;
  i           int;
BEGIN
  IF p_token IS NULL OR btrim(p_token) = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bad_token');
  END IF;

  SELECT * INTO v_quote
  FROM public.quotes
  WHERE token = p_token AND status <> 'withdrawn'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  -- Idempotent: one live order per quote.
  SELECT * INTO v_existing
  FROM public.orders
  WHERE quote_id = v_quote.id AND status <> 'CANCELLED'
  ORDER BY created_at
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true, 'already', true,
      'order_ref', v_existing.order_ref,
      'status', v_existing.status,
      'id', v_existing.id
    );
  END IF;

  IF v_quote.status NOT IN ('issued', 'viewed', 'accepted') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_placeable', 'status', v_quote.status);
  END IF;

  SELECT COALESCE(sum(quantity_tons), 0) INTO v_qty
  FROM public.quote_items WHERE quote_id = v_quote.id;

  v_note := NULLIF(btrim(COALESCE(p_note, '')), '');

  FOR i IN 1..5 LOOP
    v_order_id  := gen_random_uuid()::text;
    v_order_ref := 'SS-ORD-' || to_char(now(), 'YYYY') || '-' ||
                   upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
    BEGIN
      INSERT INTO public.orders (
        id, order_ref, rfq_id, quote_id, buyer_user_id, buyer_name, buyer_company,
        supplier_id, supplier_name, status, quantity_tons, total_inr, notes
      ) VALUES (
        v_order_id,
        v_order_ref,
        v_quote.rfq_id,
        v_quote.id,
        -- A signed-in buyer gets the order in their own tracker; a guest stays
        -- linked to the private quote rather than to an account.
        COALESCE(v_quote.buyer_user_id, auth.uid()),
        v_quote.buyer_name,
        v_quote.buyer_company,
        v_quote.supplier_id,
        v_quote.supplier_name,
        'PLACED',
        v_qty,
        -- The locked total, copied verbatim from the quote.
        v_quote.total_inr,
        CASE WHEN v_note IS NULL THEN NULL ELSE 'Buyer: ' || v_note END
      );
      v_ok := true;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      CONTINUE;
    END;
  END LOOP;

  IF NOT v_ok THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ref_collision');
  END IF;

  RETURN jsonb_build_object(
    'ok', true, 'already', false,
    'id', v_order_id, 'order_ref', v_order_ref, 'status', 'PLACED'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_order_from_quote(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order_from_quote(text, text) TO anon, authenticated;

COMMIT;
