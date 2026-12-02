-- 20261202_020_merchant_member_contacts.sql
-- Module 3 — teammate names and emails in the trade-desk Settings tab.
--
-- PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION.
--
-- ADDITIVE. One function is created; no table, column, policy, grant on a table
-- or row is touched, and there is no DELETE or UPDATE anywhere in this file.
--
-- Why a function is needed at all
-- -------------------------------
-- `merchant_members` already lets a member see the tenant's membership rows
-- (migration 017), so the Settings tab knows every teammate's user id and role.
-- It cannot show a name or an email, because those live in `user_profiles`,
-- which is deliberately own-row-only (`user_id = auth.uid()`) — a merchant owner
-- must not be able to read arbitrary profiles.
--
-- So the lookup lives here, as a SECURITY DEFINER function that:
--   * returns rows **only for members of a merchant the caller is themselves a
--     member of** (`is_merchant_member(merchant_id)`, the same tenant-scoped
--     helper every ERP policy uses) — never the user directory, never another
--     tenant's people;
--   * is executable only by `authenticated` — `anon` and `public` are revoked,
--     so a signed-out visitor cannot call it at all;
--   * is STABLE and reads only: no writes, no logging, nothing to undo.
--
-- Privacy note: this is strictly wider than the invite RPC (018), which returns
-- only a status code. Here a co-member sees the email of the people they
-- already share a tenant with. That is the point of the feature — a trader has
-- to know which teammate is which to manage their access — and it is scoped to
-- one tenant rather than the public. Contact details never cross a tenant
-- boundary, and a non-member calling it gets zero rows.
--
-- The email falls back to `auth.users.email` when the profile row is missing or
-- its email is null, because a signed-up account always has one and a teammate
-- who never filled in their profile would otherwise be nameless here.

BEGIN;

CREATE OR REPLACE FUNCTION public.get_co_member_contacts()
RETURNS TABLE (user_id uuid, email text, full_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT mm.user_id,
         COALESCE(up.email, u.email)::text                             AS email,
         NULLIF(btrim(concat_ws(' ', up.first_name, up.last_name)), '')::text AS full_name
    FROM public.merchant_members mm
    JOIN auth.users u            ON u.id = mm.user_id
    LEFT JOIN public.user_profiles up ON up.user_id = mm.user_id
   WHERE public.is_merchant_member(mm.merchant_id);
$$;

REVOKE ALL ON FUNCTION public.get_co_member_contacts() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_co_member_contacts() TO authenticated;

COMMIT;
