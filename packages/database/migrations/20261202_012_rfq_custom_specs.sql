-- 20261202_012_rfq_custom_specs.sql
-- Add the missing `custom_specs` column to `rfq_inquiries`.
--
-- ADDITIVE ONLY: adds one nullable text column. No row, policy or grant is
-- touched, and the existing table-level INSERT/SELECT grants already cover the
-- new column, so staff and the admin cockpit keep working unchanged.
--
-- WHY: `services/rfqService.ts` has always written `custom_specs` (the app's
-- grade / spec / shortlist detail), but the live table never had the column, so
-- every public RFQ insert failed with `PGRST204`/`42703` and the desk lost all
-- web enquiries. The code now defends itself by dropping any column the schema
-- reports missing, so the form works either way — this migration makes the spec
-- text persist instead of being discarded.

BEGIN;

ALTER TABLE public.rfq_inquiries
  ADD COLUMN IF NOT EXISTS custom_specs text;

COMMIT;
