-- 20261205_030_quote_pipeline_stages.sql
--
-- Phase B (v1): quotation pipeline stages — rate_locked, negotiation, won.
--
-- Additive and rate-neutral:
--   * widens quotes_status_check (a CHECK constraint swap; no row, no rate and no
--     existing value is touched — every current status stays valid);
--   * teaches respond_to_quote() that a quote under negotiation can still be
--     accepted / sent back for revision, so the desk's in-flight stages never
--     dead-end the buyer ('won' stays non-actionable);
--   * makes place_order_from_quote() stamp status = 'won' once an order exists,
--     so 'won' has exactly one writer and means exactly one thing;
--   * widens its placeable set to include rate_locked / negotiation, without which
--     the desk's in-flight stages could never reach 'won' at all (found by probe:
--     placing from 'negotiation' returned not_placeable). 'won' itself stays
--     non-placeable — a second place on a won quote returns already:true.
--
-- Both functions are SECURITY DEFINER with search_path pinned; CREATE OR REPLACE
-- preserves their anon / authenticated / service_role EXECUTE grants and bodies.
--
-- Deliberately NOT in v1: a quote_stage_events audit table (approved deferral).

alter table public.quotes drop constraint if exists quotes_status_check;
alter table public.quotes add constraint quotes_status_check
  check (status in (
    'issued', 'viewed', 'accepted', 'rejected', 'expired', 'withdrawn',
    'rate_locked', 'negotiation', 'won'
  ));

CREATE OR REPLACE FUNCTION public.respond_to_quote(p_token text, p_action text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_quote public.quotes;
  v_new   text;
  v_note  text;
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

  IF p_action = 'accept' THEN
    v_new := 'accepted';
  ELSIF p_action = 'request_revision' THEN
    v_new := 'rejected';
  ELSE
    RETURN jsonb_build_object('ok', false, 'error', 'bad_action');
  END IF;

  IF v_quote.status NOT IN ('issued', 'viewed', 'rate_locked', 'negotiation') THEN
    RETURN jsonb_build_object(
      'ok', false, 'error', 'not_actionable', 'status', v_quote.status
    );
  END IF;

  v_note := NULLIF(btrim(COALESCE(p_note, '')), '');

  UPDATE public.quotes
     SET status     = v_new,
         notes      = CASE
                        WHEN v_note IS NULL THEN notes
                        ELSE COALESCE(notes || E'\n', '') || 'Recipient: ' || v_note
                      END,
         updated_at = now()
   WHERE id = v_quote.id;

  RETURN jsonb_build_object(
    'ok', true, 'status', v_new, 'quote_ref', v_quote.quote_ref
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.place_order_from_quote(p_token text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  IF v_quote.status NOT IN ('issued', 'viewed', 'rate_locked', 'negotiation', 'accepted') THEN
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
        COALESCE(v_quote.buyer_user_id, auth.uid()),
        v_quote.buyer_name,
        v_quote.buyer_company,
        v_quote.supplier_id,
        v_quote.supplier_name,
        'PLACED',
        v_qty,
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

  -- NEW (030): 'won' == an order exists. Stamp it now that the insert stuck.
  UPDATE public.quotes
     SET status = 'won', updated_at = now()
   WHERE id = v_quote.id AND status <> 'won';

  RETURN jsonb_build_object(
    'ok', true, 'already', false,
    'id', v_order_id, 'order_ref', v_order_ref, 'status', 'PLACED'
  );
END;
$function$;

insert into public.schema_migrations (id)
values ('20261205_030_quote_pipeline_stages.sql')
on conflict (id) do nothing;
