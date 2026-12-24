-- 20261224_037_soft_archive_merged_skus.sql
--
-- Phase 2 (Option B) catalogue consolidation, step 1 of 3.
--
-- The catalogue is 87 rows; 25 of them are the canonical "family hub" (the row
-- that already carries the live rate + stock) and the other 62 are merged into
-- those hubs. This migration records the merge:
--
--   * three ADDITIVE columns - nothing is dropped, nothing is renamed;
--   * 62 idempotent UPDATEs that FLAG a row as archived and name its hub.
--
-- WHAT THIS DOES *NOT* DO
-- -----------------------
--   * NO DELETE / TRUNCATE. `products` stays at 87 rows.
--   * NO slug is changed, so no slug collides and the 301 map is a clean 1:1
--     union. `merged_into_sku` is what the redirect generator reads.
--   * No price, stock, brand, image, category, verification or copy column is
--     touched. An archived row keeps every value it had.
--   * `is_active` defaults to TRUE, so rows added later are live unless flagged.
--
-- WHY A FLAG AND NOT A DELETE
-- ---------------------------
-- Rollback is one statement (see the plan): set `is_active = true` and the row is
-- a standalone product again. A delete would be irreversible, and the archived
-- rows are still needed - the hub's "Also available in this family" block lists
-- them, because 17 of them carry live rates that must stay visible.
--
-- Consumers (all in the app, none here):
--   * `catalogService.getProducts()` filters `.eq('is_active', true)` - so
--     /products, /search, the home page, brand pages and sitemap.xml all drop to
--     25 entries.
--   * `getProductById` / `getProductBySku` / `getProductBySlugOrId` stay
--     UNFILTERED so a hub can read its own family.
--   * `scripts/generate-slug-manifest.ts` fetches `is_active=eq.true` only.
--   * `scripts/generate-redirects.ts` fetches `is_active=eq.false` and emits
--     slug + SKU + id 301 rules into the hub.
--
-- Idempotent: re-running writes the same flags. `archived_at` is refreshed, which
-- is harmless (it is only a record of when the merge was recorded).

BEGIN;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS merged_into_sku text;

COMMENT ON COLUMN public.products.is_active IS
  'False = merged into another SKU; kept in the table and listed by its hub, excluded from listings/sitemap.';
COMMENT ON COLUMN public.products.merged_into_sku IS
  'The canonical hub SKU this row was merged into. Source of the 301 map.';

-- Partial index: the only hot predicate is "the active catalogue".
CREATE INDEX IF NOT EXISTS products_active_idx ON public.products (is_active) WHERE is_active;

-- ----------------------------------------------------------------
-- The 25 hubs (unchanged, listed for reference)
-- ----------------------------------------------------------------
--   TMT-012-FE500D           TMT Bars & Reinforcement Steel  (5 SKUs)
--   GI-PLAIN-060-120GSM      GI / GP Plain Sheet & Coil  (4 SKUs)
--   GI-040-120GSM-REG        GI Corrugated Sheet  (4 SKUs)
--   GL-COIL-045-AZ70         PPGL / Galvalume Coil  (6 SKUs)
--   PPGL-047-AZ150-GRY       PPGL / Colour-Coated Profile Sheet  (4 SKUs)
--   HR-CL-025-E250           HR Coil & Plate  (5 SKUs)
--   CR-CL-060-IS513          CR Coil & Sheet  (3 SKUs)
--   CR-SHUTTER-PATTI-18G     Rolling Shutter Patti / Slats  (1 SKUs)
--   MS-ANG-50-50-6           Angles, Flats & Bars  (4 SKUs)
--   MS-CH-100-50             Channels & Beams  (3 SKUs)
--   PRD-053                  SHS / RHS Hollow Sections  (2 SKUs)
--   PRD-051                  GI Pipe  (1 SKUs)
--   PRD-052                  MS / ERW Black Pipe  (2 SKUs)
--   PRD-054                  Scaffolding Tube & Solar Torque Tube  (3 SKUs)
--   PRD-044                  Scaffolding Systems, Props & Formwork  (3 SKUs)
--   PROD-PUF-ROOF-PANEL      PUF / PIR Insulated Panels  (2 SKUs)
--   ACC-FRP-CORR-DAYLIGHT    Polycarbonate / FRP / Daylight Sheet  (5 SKUs)
--   ACC-GI-PLAIN-RIDGE       Flashing, Gutter, Ridge & Closures  (7 SKUs)
--   ACC-MOUNT-SDS-12x25      Fasteners & Roofing Screws  (4 SKUs)
--   ACC-TURBO-VENT-24        Turbo Ventilators & Roof Ventilation  (3 SKUs)
--   ACC-GI-BINDING-WIRE      Wire, Fencing & Gabion  (7 SKUs)
--   PRD-035                  PEB Systems (Purlins, Decking, LGSF)  (4 SKUs)
--   PRD-011                  Stainless & Aluminium Sheet  (2 SKUs)
--   PRD-023                  Metal Craft & Architectural Cut-outs  (2 SKUs)
--   PRD-034                  Pig Iron & Billets  (1 SKUs)

-- ----------------------------------------------------------------
-- The 62 merged SKUs -> their hub (62 statements)
-- ----------------------------------------------------------------
-- TMT Bars & Reinforcement Steel
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'TMT-012-FE500D'
  WHERE sku = 'PRD-025';

-- TMT Bars & Reinforcement Steel
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'TMT-012-FE500D'
  WHERE sku = 'PRD-026';

-- TMT Bars & Reinforcement Steel
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'TMT-012-FE500D'
  WHERE sku = 'TMT-016-FE550D';

-- TMT Bars & Reinforcement Steel
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'TMT-012-FE500D'
  WHERE sku = 'PRD-043';

-- GI / GP Plain Sheet & Coil
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'GI-PLAIN-060-120GSM'
  WHERE sku = 'PRD-002';

-- GI / GP Plain Sheet & Coil
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'GI-PLAIN-060-120GSM'
  WHERE sku = 'PRD-003';

-- GI / GP Plain Sheet & Coil
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'GI-PLAIN-060-120GSM'
  WHERE sku = 'PRD-006';

-- GI Corrugated Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'GI-040-120GSM-REG'
  WHERE sku = 'PRD-001';

-- GI Corrugated Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'GI-040-120GSM-REG'
  WHERE sku = 'GI-047-080GSM';

-- GI Corrugated Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'GI-040-120GSM-REG'
  WHERE sku = 'GI-PRF-050-120GSM';

-- PPGL / Galvalume Coil
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'GL-COIL-045-AZ70'
  WHERE sku = 'PRD-004';

-- PPGL / Galvalume Coil
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'GL-COIL-045-AZ70'
  WHERE sku = 'PRD-005';

-- PPGL / Galvalume Coil
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'GL-COIL-045-AZ70'
  WHERE sku = 'GL-COIL-060-AZ150';

-- PPGL / Galvalume Coil
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'GL-COIL-045-AZ70'
  WHERE sku = 'PPGL-CL-035-AZ70';

-- PPGL / Galvalume Coil
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'GL-COIL-045-AZ70'
  WHERE sku = 'PPGL-CL-047-AZ150';

-- PPGL / Colour-Coated Profile Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PPGL-047-AZ150-GRY'
  WHERE sku = 'PRD-007';

-- PPGL / Colour-Coated Profile Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PPGL-047-AZ150-GRY'
  WHERE sku = 'PPGL-050-AZ150-BLU';

-- PPGL / Colour-Coated Profile Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PPGL-047-AZ150-GRY'
  WHERE sku = 'PPGL-060-AZ150-RED';

-- HR Coil & Plate
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'HR-CL-025-E250'
  WHERE sku = 'PRD-009';

-- HR Coil & Plate
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'HR-CL-025-E250'
  WHERE sku = 'PRD-010';

-- HR Coil & Plate
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'HR-CL-025-E250'
  WHERE sku = 'HR-CL-016-E350';

-- HR Coil & Plate
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'HR-CL-025-E250'
  WHERE sku = 'HR-CL-030-E250';

-- CR Coil & Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'CR-CL-060-IS513'
  WHERE sku = 'PRD-008';

-- CR Coil & Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'CR-CL-060-IS513'
  WHERE sku = 'CR-CL-100-IS513';

-- Angles, Flats & Bars
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'MS-ANG-50-50-6'
  WHERE sku = 'PRD-032';

-- Angles, Flats & Bars
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'MS-ANG-50-50-6'
  WHERE sku = 'PRD-033';

-- Angles, Flats & Bars
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'MS-ANG-50-50-6'
  WHERE sku = 'MS-SQ-025-6';

-- Channels & Beams
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'MS-CH-100-50'
  WHERE sku = 'PRD-030';

-- Channels & Beams
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'MS-CH-100-50'
  WHERE sku = 'PRD-031';

-- SHS / RHS Hollow Sections
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PRD-053'
  WHERE sku = 'PRD-029';

-- MS / ERW Black Pipe
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PRD-052'
  WHERE sku = 'PRD-028';

-- Scaffolding Tube & Solar Torque Tube
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PRD-054'
  WHERE sku = 'PRD-041';

-- Scaffolding Tube & Solar Torque Tube
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PRD-054'
  WHERE sku = 'PRD-040';

-- Scaffolding Systems, Props & Formwork
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PRD-044'
  WHERE sku = 'PRD-045';

-- Scaffolding Systems, Props & Formwork
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PRD-044'
  WHERE sku = 'PRD-046';

-- PUF / PIR Insulated Panels
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PROD-PUF-ROOF-PANEL'
  WHERE sku = 'PRD-016';

-- Polycarbonate / FRP / Daylight Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-FRP-CORR-DAYLIGHT'
  WHERE sku = 'PRD-013';

-- Polycarbonate / FRP / Daylight Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-FRP-CORR-DAYLIGHT'
  WHERE sku = 'PRD-014';

-- Polycarbonate / FRP / Daylight Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-FRP-CORR-DAYLIGHT'
  WHERE sku = 'PRD-015';

-- Polycarbonate / FRP / Daylight Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-FRP-CORR-DAYLIGHT'
  WHERE sku = 'ACC-POLY-MULTIWALL-20';

-- Flashing, Gutter, Ridge & Closures
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-GI-PLAIN-RIDGE'
  WHERE sku = 'PRD-017';

-- Flashing, Gutter, Ridge & Closures
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-GI-PLAIN-RIDGE'
  WHERE sku = 'PRD-018';

-- Flashing, Gutter, Ridge & Closures
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-GI-PLAIN-RIDGE'
  WHERE sku = 'PRD-019';

-- Flashing, Gutter, Ridge & Closures
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-GI-PLAIN-RIDGE'
  WHERE sku = 'ACC-PPGL-RIDGE-050';

-- Flashing, Gutter, Ridge & Closures
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-GI-PLAIN-RIDGE'
  WHERE sku = 'ACC-PPGL-CORNER-GABLE';

-- Flashing, Gutter, Ridge & Closures
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-GI-PLAIN-RIDGE'
  WHERE sku = 'ACC-PPGL-DONGA-VALLEY';

-- Fasteners & Roofing Screws
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-MOUNT-SDS-12x25'
  WHERE sku = 'PRD-021';

-- Fasteners & Roofing Screws
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-MOUNT-SDS-12x25'
  WHERE sku = 'PRD-022';

-- Fasteners & Roofing Screws
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-MOUNT-SDS-12x25'
  WHERE sku = 'ACC-MOUNT-SDS-12x55';

-- Turbo Ventilators & Roof Ventilation
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-TURBO-VENT-24'
  WHERE sku = 'PRD-020';

-- Turbo Ventilators & Roof Ventilation
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-TURBO-VENT-24'
  WHERE sku = 'PRD-039';

-- Wire, Fencing & Gabion
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-GI-BINDING-WIRE'
  WHERE sku = 'PRD-027';

-- Wire, Fencing & Gabion
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-GI-BINDING-WIRE'
  WHERE sku = 'PRD-047';

-- Wire, Fencing & Gabion
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-GI-BINDING-WIRE'
  WHERE sku = 'PRD-048';

-- Wire, Fencing & Gabion
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-GI-BINDING-WIRE'
  WHERE sku = 'PRD-049';

-- Wire, Fencing & Gabion
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-GI-BINDING-WIRE'
  WHERE sku = 'PRD-050';

-- Wire, Fencing & Gabion
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'ACC-GI-BINDING-WIRE'
  WHERE sku = 'PRD-042';

-- PEB Systems (Purlins, Decking, LGSF)
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PRD-035'
  WHERE sku = 'PRD-036';

-- PEB Systems (Purlins, Decking, LGSF)
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PRD-035'
  WHERE sku = 'PRD-037';

-- PEB Systems (Purlins, Decking, LGSF)
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PRD-035'
  WHERE sku = 'PRD-038';

-- Stainless & Aluminium Sheet
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PRD-011'
  WHERE sku = 'PRD-012';

-- Metal Craft & Architectural Cut-outs
UPDATE public.products SET is_active = false, archived_at = now(), merged_into_sku = 'PRD-023'
  WHERE sku = 'PRD-024';

COMMIT;
