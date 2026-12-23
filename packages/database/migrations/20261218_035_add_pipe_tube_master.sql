-- 20261218_035_add_pipe_tube_master.sql
--
-- Four master rows for the `PIPE_TUBE` category, which today holds a single
-- row (PRD-028, "MS Pipes & GI Pipes"). Pipes/tubes are a core Burrabazar
-- line, so the category is seeded with its own master entries.
--
-- WHY THESE SHAPES
-- ----------------
-- `rate_on_request` / `stock_on_request` are NOT columns — `catalogService.toProduct()`
-- derives them:
--     rateOnRequest  = price_per_ton_inr IS NULL
--     stockOnRequest = inventory_tons   IS NULL
-- so a row with **no published rate and no stock figure** is written with both
-- columns NULL and `is_in_stock = false`. That is exactly what these four rows
-- carry: **no invented price and no invented stock**.
--
-- SAFETY
-- ------
--   * ADDITIVE ONLY: 4 `INSERT`s. No UPDATE, no DELETE, no DDL, no column
--     retyped, no existing value rewritten.
--   * Idempotent: `ON CONFLICT (sku) DO NOTHING` (`products_sku_key` is
--     UNIQUE (sku)), so a re-run is a guaranteed no-op.
--   * Explicit `id` + `slug` are supplied, so every existing URL is untouched
--     and the new pages are stable. Slugs collision-checked read-only against
--     all 83 live rows: gi-pipe, ms-erw-black-pipe, shs-rhs-hollow-section,
--     scaffolding-solar-torque-tube — all free. PRD-001..050 are taken; the
--     next free SKUs are PRD-051..054.
--   * `brand_id` is left NULL (brand-only text is not set either) so the table
--     invariant `is_verified = (brand_id IS NOT NULL)` still holds 87/87:
--     `is_verified` is written `false` for all four.
--   * `image_url` is NULL for every row — the 17 live photos are untouched.
--   * `hsn_code` is left NULL rather than guessed (PRD-028 also carries none).
--   * No dealership / authorisation / certification wording; the descriptions
--     state the standard and the end-use only.
--   * `PRD-029` (Hollow Sections, currently ANGLE_CHANNEL) and `PRD-041`
--     (Solar Torque Tubes, currently SOLAR_STRUCTURE) are deliberately NOT
--     re-categorised — this file only adds rows.

BEGIN;

INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name,
    hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr,
    minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified,
    city, supplier_name, price_basis, image_url, research
) VALUES (
    'prd-gi-pipe',
    'PRD-051',
    'gi-pipe',
    'GI Pipe (IS 1239 Part 1)',
    'PIPE_TUBE',
    'Hot-dip galvanized steel pipe to IS 1239 Part 1, supplied in Class A / B / C wall thicknesses for water supply, fire fighting, agriculture and general line piping.',
    NULL,
    'IS 1239',
    'NONE',
    NULL,
    NULL,
    'MTR',
    NULL, NULL, NULL,
    NULL,
    NULL,
    NULL,
    false, false, false,
    NULL, NULL,
    'MT',
    NULL,
    '{"pdf_category": "Long Products (Pipes & Structurals)", "specs_text": "IS 1239 Part 1 / Part 2, Class A / B / C, 15 NB to 150 NB", "uom_source": "Meter / MT / Pieces", "demand": "Core Catalog", "origin_source": "Master catalogue", "seed_status": "Ready to seed", "rate_note": "indicative; excludes GST and freight", "note": "Rate on request — no rate is published for this item yet.", "source": "produ.pdf v1.0 (2026-11-22)"}'::jsonb
),
(
    'prd-ms-erw-black-pipe',
    'PRD-052',
    'ms-erw-black-pipe',
    'MS / ERW Black Pipe',
    'PIPE_TUBE',
    'Mild steel ERW / HFW black pipe to IS 3589 and IS 1239 for structural, plumbing, scaffolding and general engineering use, in plain and threaded ends.',
    NULL,
    'IS 3589',
    'NONE',
    NULL,
    NULL,
    'MTR',
    NULL, NULL, NULL,
    NULL,
    NULL,
    NULL,
    false, false, false,
    NULL, NULL,
    'MT',
    NULL,
    '{"pdf_category": "Long Products (Pipes & Structurals)", "specs_text": "IS 3589 / IS 1239, ERW & HFW, 15 NB to 300 NB, plain / threaded", "uom_source": "Meter / MT / Pieces", "demand": "Core Catalog", "origin_source": "Master catalogue", "seed_status": "Ready to seed", "rate_note": "indicative; excludes GST and freight", "note": "Rate on request — no rate is published for this item yet.", "source": "produ.pdf v1.0 (2026-11-22)"}'::jsonb
),
(
    'prd-shs-rhs-hollow-section',
    'PRD-053',
    'shs-rhs-hollow-section',
    'SHS / RHS Hollow Section (IS 4923)',
    'PIPE_TUBE',
    'Square and rectangular hollow sections to IS 4923 in YST 210 / 240 / 310 grades for structural frames, trusses, gates, sheds and general fabrication.',
    NULL,
    'IS 4923',
    'NONE',
    NULL,
    NULL,
    'MT',
    NULL, NULL, NULL,
    NULL,
    NULL,
    NULL,
    false, false, false,
    NULL, NULL,
    'MT',
    NULL,
    '{"pdf_category": "Long Products (Pipes & Structurals)", "specs_text": "IS 4923, YST 210 / 240 / 310, SHS 20x20 to 200x200, RHS 40x20 to 300x200", "uom_source": "MT / Pieces / Length", "demand": "Core Catalog", "origin_source": "Master catalogue", "seed_status": "Ready to seed", "rate_note": "indicative; excludes GST and freight", "note": "Rate on request — no rate is published for this item yet.", "source": "produ.pdf v1.0 (2026-11-22)"}'::jsonb
),
(
    'prd-scaffolding-solar-torque-tube',
    'PRD-054',
    'scaffolding-solar-torque-tube',
    'Scaffolding Tube / Solar Torque Tube',
    'PIPE_TUBE',
    'Scaffolding tube to IS 1161 and solar torque / mounting tube to IS 4923, in galvanized and bare finishes for scaffolding systems, solar structures and PEB frames.',
    NULL,
    'IS 1161 / IS 4923',
    'NONE',
    NULL,
    NULL,
    'MTR',
    NULL, NULL, NULL,
    NULL,
    NULL,
    NULL,
    false, false, false,
    NULL, NULL,
    'MT',
    NULL,
    '{"pdf_category": "Long Products (Pipes & Structurals)", "specs_text": "IS 1161 (scaffolding 40 NB / 48.3 OD), IS 4923 (torque tube), GI & bare", "uom_source": "Meter / MT / Pieces", "demand": "Core Catalog", "origin_source": "Master catalogue", "seed_status": "Ready to seed", "rate_note": "indicative; excludes GST and freight", "note": "Rate on request — no rate is published for this item yet.", "source": "produ.pdf v1.0 (2026-11-22)"}'::jsonb
)
ON CONFLICT (sku) DO NOTHING;

COMMIT;
