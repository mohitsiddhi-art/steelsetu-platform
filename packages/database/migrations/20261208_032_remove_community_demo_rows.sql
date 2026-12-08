-- 20261208_032_remove_community_demo_rows.sql
--
-- WHY THIS FILE EXISTS
-- --------------------
-- Two community tables carried seeded demo rows that the public `/community`
-- page rendered as if they were real trade activity:
--
--   * `community_buy_requirements` — 5 rows with invented companies
--     ("Guha Infrastructure Ltd", "Jhunjhunwala Roofing Solutions", …),
--     invented requirements and invented target prices.
--   * `community_logistics_updates` — 5 rows with invented freight routes and
--     invented rates ("₹2,100 / MT", "Immediate (12 trucks ready)").
--
-- Every row carries a hand-written fixture id (`b4000000-…0001` … `b4000000-…0005`
-- and `b5000000-…0001` … `b5000000-…0005`) and a seed-time `created_at` of
-- 2026-12-01/02. A fabricated operational list is the one output a reader cannot
-- detect from a diff, and it hardens into "fact" for later phases — so the rows
-- are removed rather than relabelled.
--
-- SCOPE — THIS IS THE ENTIRE CHANGE
-- ---------------------------------
-- Exactly ten rows, named by primary key below. Nothing else is touched:
-- no column, no policy, no grant, no other table. `community_questions`,
-- `community_answers`, `community_groups`, `products`, `brands`, `suppliers`
-- and every ERP/reporting table are untouched by this file.
--
-- The ids are listed explicitly rather than a `DELETE … WHERE created_at < …`
-- predicate so the blast radius is reviewable line by line, and so a re-run is
-- a guaranteed no-op (there is nothing left to match).
--
-- Applied with the owner's explicit permission to delete these ten rows.

BEGIN;

DELETE FROM public.community_buy_requirements
WHERE id IN (
  'b4000000-0000-4000-8000-000000000001', -- Guha Infrastructure Ltd
  'b4000000-0000-4000-8000-000000000002', -- Jhunjhunwala Roofing Solutions
  'b4000000-0000-4000-8000-000000000003', -- Bengal Roofing Solutions
  'b4000000-0000-4000-8000-000000000004', -- Eastern Infra Projects
  'b4000000-0000-4000-8000-000000000005'  -- Durgapur PEB Works
);

DELETE FROM public.community_logistics_updates
WHERE id IN (
  'b5000000-0000-4000-8000-000000000001', -- Burrabazar Yard → Dankuni Site
  'b5000000-0000-4000-8000-000000000002', -- Kalinganagar Mill → Burrabazar Godown
  'b5000000-0000-4000-8000-000000000003', -- Durgapur (SRMB/SEL) → Kolkata Burrabazar
  'b5000000-0000-4000-8000-000000000004', -- Howrah Works (Jindal) → Barasat PEB Site
  'b5000000-0000-4000-8000-000000000005'  -- Haldia Port → Durgapur Mandi
);

COMMIT;
