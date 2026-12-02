-- 20261202_018_module3_member_invite.sql
-- Module 3 Batch A — invite an existing account into a merchant tenant.
--
-- PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION.
--
-- ADDITIVE. One new function is created; no table, column, policy, grant or row
-- is touched, and there is no DELETE or UPDATE anywhere in this file.
--
-- Why a function is needed at all
-- -------------------------------
-- `user_profiles` is own-row-only (`user_id = auth.uid()`), and rightly so: a
-- merchant owner must not be able to read other people's profiles. But an
-- invite flow needs to turn one email address into one user id, and PostgREST
-- cannot do that with the anon key — `auth.users` is not exposed.
--
-- So the lookup lives here, as a SECURITY DEFINER function that:
--   * refuses to run unless the caller (a) is authenticated and (b) owns a
--     tenant;
--   * matches an email **exactly** (case-insensitively) — no listing, no
--     prefix search, no wildcards, so it cannot be used as a user directory;
--   * returns **only a status code**, never a user id, email or any other row.
--
-- Privacy trade-off (deliberate, flagging it explicitly): because the caller
-- owns the tenant, `no_account` vs `added` does tell the owner whether an email
-- has a Steelsetu account. That is inherent to any invite-by-email flow, and it
-- is scoped to one authenticated owner rather than the public. If that oracle
-- is not acceptable, the alternative is an invitation token that the invitee
-- redeems — a larger design, not a smaller one.
--
-- The membership insert itself still has to pass the `merchant_members` INSERT
-- policy and the `merchant_members_guard` trigger from migration 017 (the guard
-- fires on UPDATE/DELETE only, so an insert is unaffected), and the role is
-- limited to the four values the table's CHECK constraint allows.

BEGIN;

CREATE OR REPLACE FUNCTION public.invite_merchant_member(
  p_email text,
  p_role  text DEFAULT 'staff'
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid         uuid;
  v_merchant_id text;
  v_email       text := lower(btrim(coalesce(p_email, '')));
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 'not_authenticated';
  END IF;

  IF v_email = '' OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RETURN 'invalid_email';
  END IF;

  IF p_role IS NULL OR p_role NOT IN ('owner', 'accountant', 'staff', 'viewer') THEN
    RETURN 'invalid_role';
  END IF;

  -- The caller's own tenant (the oldest one they own).
  SELECT m.id INTO v_merchant_id
    FROM public.merchants m
   WHERE m.owner_user_id = auth.uid()
   ORDER BY m.created_at
   LIMIT 1;

  IF v_merchant_id IS NULL THEN
    RETURN 'not_owner';
  END IF;

  -- Exact match only. There is no way to list or search.
  SELECT u.id INTO v_uid
    FROM auth.users u
   WHERE lower(u.email) = v_email
   LIMIT 1;

  IF v_uid IS NULL THEN
    RETURN 'no_account';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.merchant_members m
     WHERE m.merchant_id = v_merchant_id AND m.user_id = v_uid
  ) THEN
    RETURN 'already_member';
  END IF;

  INSERT INTO public.merchant_members (merchant_id, user_id, role)
  VALUES (v_merchant_id, v_uid, p_role);

  RETURN 'added';
END;
$$;

-- Only a signed-in user may call it, and only with an authenticated session.
REVOKE ALL ON FUNCTION public.invite_merchant_member(text, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.invite_merchant_member(text, text) TO authenticated;

COMMIT;
