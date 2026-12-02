-- 20261202_017_module3_member_access.sql
-- Module 3 #1 — merchant member visibility and owner-only membership control.
--
-- CONFIRMED for application on 2026-12-02 (Mohit Singhi).
--
-- ADDITIVE. Nothing existing is dropped or altered: migration 016's tables,
-- columns, grants and policies all stay exactly as they are. This file only
-- *adds* to `public.merchant_members`:
--   * a SELECT policy so a merchant's own members can see who else is in their
--     tenant (today a member sees only their own row);
--   * an owner-only UPDATE policy (change a teammate's role);
--   * an owner-only DELETE policy (remove a teammate);
--   * the matching column grants;
--   * a guard trigger so a tenant can never lose its last `owner` row.
--
-- Why an extra SELECT policy instead of widening the existing one: policies are
-- permissive and OR-ed, so the existing "Read own membership" policy keeps
-- working untouched and this one only widens the set of visible rows to the
-- caller's own tenant. `is_merchant_member()` is SECURITY DEFINER (created in
-- 016), so evaluating it here does not recurse back into this table's RLS.
--
-- The two DROP … IF EXISTS statements are idempotency guards for objects that
-- this same file creates. They cannot touch anything that existed before it.
--
-- Roles are already constrained by `merchant_members_role_check`
-- (owner / accountant / staff / viewer), so this migration cannot widen the set
-- of assignable roles.

BEGIN;

-- ===========================================================================
-- 1. Visibility — a member sees the membership rows of their own tenant only.
-- ===========================================================================
DROP POLICY IF EXISTS "Read tenant membership" ON public.merchant_members;
CREATE POLICY "Read tenant membership"
  ON public.merchant_members
  FOR SELECT
  TO authenticated
  USING (public.is_merchant_member(merchant_id));

-- ===========================================================================
-- 2. Owner-only role change.
--
-- The subquery reads `merchants` as the caller, so its own SELECT policy
-- applies — an owner can see their own merchant row, and nobody else can.
-- WITH CHECK is the same expression, so a row cannot be updated into a tenant
-- the caller does not own.
-- ===========================================================================
DROP POLICY IF EXISTS "Owner updates membership" ON public.merchant_members;
CREATE POLICY "Owner updates membership"
  ON public.merchant_members
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.merchants m
      WHERE m.id = merchant_members.merchant_id
        AND m.owner_user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.merchants m
      WHERE m.id = merchant_members.merchant_id
        AND m.owner_user_id = auth.uid()
    )
  );

-- ===========================================================================
-- 3. Owner-only removal.
-- ===========================================================================
DROP POLICY IF EXISTS "Owner removes membership" ON public.merchant_members;
CREATE POLICY "Owner removes membership"
  ON public.merchant_members
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.merchants m
      WHERE m.id = merchant_members.merchant_id
        AND m.owner_user_id = auth.uid()
    )
  );

-- ===========================================================================
-- 4. Grants — the policies above are inert without these. anon stays empty.
-- ===========================================================================
REVOKE ALL ON public.merchant_members FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.merchant_members TO authenticated;

-- ===========================================================================
-- 5. Last-owner guard.
--
-- A merchant must always keep at least one `owner` membership row. The trigger
-- fires BEFORE UPDATE OR DELETE and refuses to:
--   * move a membership row to another merchant or user (identity is fixed);
--   * demote or delete the final `owner` row of a tenant.
--
-- SECURITY DEFINER, like `is_merchant_member()`: the head-count must be
-- authoritative and not filtered by whatever RLS the caller happens to have.
--
-- Cascade note: when a whole `merchants` row is deleted, the FK cascade removes
-- its memberships too. At that point the parent merchant row is already gone in
-- this command, so the `EXISTS (SELECT … FROM merchants …)` test is false and
-- the guard stands aside — deleting a tenant (an admin/service-role action; no
-- DELETE grant exists for the app) still works. Only an attempt to strip a
-- live tenant of its last owner is rejected.
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.merchant_members_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  owners_left integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- A membership row is (merchant, user): it is never re-pointed.
    IF NEW.merchant_id IS DISTINCT FROM OLD.merchant_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'A membership row cannot be moved to another merchant or user'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- Losing an owner row, or demoting it, is only allowed while another owner
  -- remains — and only while the tenant itself still exists.
  IF OLD.role = 'owner'
     AND (TG_OP = 'DELETE' OR NEW.role IS DISTINCT FROM 'owner')
     AND EXISTS (SELECT 1 FROM public.merchants m WHERE m.id = OLD.merchant_id)
  THEN
    SELECT count(*) INTO owners_left
      FROM public.merchant_members m
     WHERE m.merchant_id = OLD.merchant_id
       AND m.role = 'owner'
       AND m.id <> OLD.id;

    IF owners_left = 0 THEN
      RAISE EXCEPTION 'A merchant must keep at least one owner'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS merchant_members_guard ON public.merchant_members;
CREATE TRIGGER merchant_members_guard
  BEFORE UPDATE OR DELETE ON public.merchant_members
  FOR EACH ROW
  EXECUTE FUNCTION public.merchant_members_guard();

COMMIT;
