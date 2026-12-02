-- 20261202_019_erp_document_immutability_and_audit.sql
-- Module 3 — make an issued document's money immutable, and record every status
-- change in an append-only audit table.
--
-- PROPOSAL — DO NOT APPLY WITHOUT EXPLICIT CONFIRMATION.
--
-- ADDITIVE. One table, three functions and three triggers are added. Nothing
-- that predates this file is altered, and there is no DROP or DELETE of any
-- existing object. (The `DROP TRIGGER IF EXISTS` statements below are
-- idempotency guards for triggers this same file creates.)
--
-- Why
-- ---
-- Two guarantees are today only conventions enforced by `erpService`:
--
--   1. An issued bill must never be re-priced. The `erp_documents` UPDATE grant
--      is table-wide, so nothing at the database level stops a client from
--      rewriting `grand_total_inr` on an ISSUED row. A correction is supposed to
--      be a new CREDIT_NOTE / DEBIT_NOTE voucher.
--   2. A status change is a decision, and decisions need a trail. `orders` has
--      `order_status_events`; `erp_documents` has nothing.
--
-- What this file does
-- -------------------
--   * `erp_documents_guard` — BEFORE UPDATE: while `OLD.status <> 'DRAFT'`,
--     every money/identity column must be bit-for-bit identical. `status`,
--     `notes` and `updated_at` stay writable, so the app's own status flow is
--     unaffected. A DRAFT row is still free to change.
--   * `erp_document_status_events` — append-only audit of every transition,
--     written by a trigger so a client cannot forge (or omit) an entry.
--   * RLS: tenant-scoped SELECT through `is_merchant_member(merchant_id)`;
--     `anon` gets nothing at all; no UPDATE/DELETE grant to anyone.
--
-- Note on drafts: `erp_document_items` only ever received INSERT + SELECT
-- grants (migration 016), so a draft's *line items* were never editable through
-- the API anyway. This migration therefore closes the header gap without making
-- drafts harder to work with than they already were.

BEGIN;

-- ===========================================================================
-- 1. Audit table — append-only, tenant-scoped.
-- ===========================================================================
CREATE TABLE IF NOT EXISTS public.erp_document_status_events (
  id          text PRIMARY KEY DEFAULT (gen_random_uuid())::text,
  document_id text NOT NULL REFERENCES public.erp_documents(id) ON DELETE CASCADE,
  merchant_id text NOT NULL REFERENCES public.merchants(id)      ON DELETE CASCADE,
  from_status text,
  to_status   text NOT NULL,
  -- `auth.uid()` at the moment of the change; null for a service-side write.
  actor       uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.erp_document_status_events ENABLE ROW LEVEL SECURITY;

-- A merchant reads its own history; nobody reads anyone else's.
DROP POLICY IF EXISTS "Tenant read erp_document_status_events" ON public.erp_document_status_events;
CREATE POLICY "Tenant read erp_document_status_events"
  ON public.erp_document_status_events
  FOR SELECT
  TO authenticated
  USING (public.is_merchant_member(merchant_id));

-- Least privilege: the trigger does the writing (SECURITY DEFINER), so the API
-- role gets SELECT and nothing else — an audit row cannot be forged or erased.
REVOKE ALL ON public.erp_document_status_events FROM anon, authenticated;
GRANT  SELECT ON public.erp_document_status_events TO authenticated;

CREATE INDEX IF NOT EXISTS erp_document_status_events_document_idx
  ON public.erp_document_status_events (document_id, created_at);
CREATE INDEX IF NOT EXISTS erp_document_status_events_merchant_idx
  ON public.erp_document_status_events (merchant_id, created_at DESC);

-- Reuse the generic append-only guard the ledger and stock log already use.
DROP TRIGGER IF EXISTS erp_document_status_events_append_only ON public.erp_document_status_events;
CREATE TRIGGER erp_document_status_events_append_only
  BEFORE UPDATE OR DELETE ON public.erp_document_status_events
  FOR EACH ROW
  EXECUTE FUNCTION public.reject_append_only_change();

-- ===========================================================================
-- 2. Status-change log.
--
-- Written by the database, not the app: every INSERT (a document starts life
-- with one event) and every change to `status` is recorded, with the actor read
-- from `auth.uid()`. SECURITY DEFINER so it can write into a table the caller
-- has no INSERT grant on.
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.erp_documents_status_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.erp_document_status_events
      (document_id, merchant_id, from_status, to_status, actor)
    VALUES (NEW.id, NEW.merchant_id, NULL, NEW.status, auth.uid());
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.erp_document_status_events
      (document_id, merchant_id, from_status, to_status, actor)
    VALUES (NEW.id, NEW.merchant_id, OLD.status, NEW.status, auth.uid());
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS erp_documents_status_event ON public.erp_documents;
CREATE TRIGGER erp_documents_status_event
  AFTER INSERT OR UPDATE ON public.erp_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.erp_documents_status_event();

-- ===========================================================================
-- 3. Money immutability.
--
-- Everything below must be identical once the document has left DRAFT. Only
-- `status`, `notes` and `updated_at` may keep moving, which is exactly what the
-- app's controlled status flow and the credit/debit note path need.
-- ===========================================================================
CREATE OR REPLACE FUNCTION public.erp_documents_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF OLD.status <> 'DRAFT' THEN
    IF NEW.merchant_id      IS DISTINCT FROM OLD.merchant_id
       OR NEW.doc_type      IS DISTINCT FROM OLD.doc_type
       OR NEW.doc_number    IS DISTINCT FROM OLD.doc_number
       OR NEW.doc_date      IS DISTINCT FROM OLD.doc_date
       OR NEW.due_date      IS DISTINCT FROM OLD.due_date
       OR NEW.customer_id   IS DISTINCT FROM OLD.customer_id
       OR NEW.vendor_id     IS DISTINCT FROM OLD.vendor_id
       OR NEW.party_name    IS DISTINCT FROM OLD.party_name
       OR NEW.party_gstin   IS DISTINCT FROM OLD.party_gstin
       OR NEW.place_of_supply IS DISTINCT FROM OLD.place_of_supply
       OR NEW.is_interstate IS DISTINCT FROM OLD.is_interstate
       OR NEW.subtotal_inr  IS DISTINCT FROM OLD.subtotal_inr
       OR NEW.freight_inr   IS DISTINCT FROM OLD.freight_inr
       OR NEW.loading_inr   IS DISTINCT FROM OLD.loading_inr
       OR NEW.discount_inr  IS DISTINCT FROM OLD.discount_inr
       OR NEW.cgst_inr      IS DISTINCT FROM OLD.cgst_inr
       OR NEW.sgst_inr      IS DISTINCT FROM OLD.sgst_inr
       OR NEW.igst_inr      IS DISTINCT FROM OLD.igst_inr
       OR NEW.round_off_inr IS DISTINCT FROM OLD.round_off_inr
       OR NEW.grand_total_inr IS DISTINCT FROM OLD.grand_total_inr
       OR NEW.created_by    IS DISTINCT FROM OLD.created_by
       OR NEW.created_at    IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'An issued document cannot be re-priced: post a credit note or debit note instead'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS erp_documents_guard ON public.erp_documents;
CREATE TRIGGER erp_documents_guard
  BEFORE UPDATE ON public.erp_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.erp_documents_guard();

COMMIT;
