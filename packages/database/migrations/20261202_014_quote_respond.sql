-- 20261202_014_quote_respond.sql
-- Module 2 (Part A) — let the recipient of a private quote link accept or
-- request a revision, safely.
--
-- PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION.
--
-- ADDITIVE ONLY: one SECURITY DEFINER function. No table, column, policy or
-- grant on any existing object is touched.
--
-- WHY a function rather than a policy: a quote link can be opened by someone
-- with no account at all, so there is no `auth.uid()` to scope the row by. The
-- token itself is the authorisation. The function is the only place a quote can
-- be moved to `accepted` / `rejected`, it locks the row (`FOR UPDATE`), it
-- refuses anything that is not currently actionable, and it NEVER touches a
-- rate or a total — so an issued quotation's prices stay frozen.
--
-- Status mapping (the quotes CHECK already allows both):
--   action = 'accept'           -> status 'accepted'
--   action = 'request_revision' -> status 'rejected'  (recipient declined the
--                                  current terms and asked for a new version)

BEGIN;

CREATE OR REPLACE FUNCTION public.respond_to_quote(
  p_token  text,
  p_action text,
  p_note   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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

  -- Only an as-yet-undecided quote can be actioned.
  IF v_quote.status NOT IN ('issued', 'viewed') THEN
    RETURN jsonb_build_object(
      'ok', false, 'error', 'not_actionable', 'status', v_quote.status
    );
  END IF;

  -- The recipient's message is appended under a clear marker; staff notes are
  -- never overwritten.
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
$$;

REVOKE ALL ON FUNCTION public.respond_to_quote(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.respond_to_quote(text, text, text) TO anon, authenticated;

COMMIT;
