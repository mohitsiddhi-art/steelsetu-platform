-- 20261208_033_backfill_mock_products.sql
--
-- (1) Additive `price_basis` column, and (2) the backfill of the 12 in-code
--     MOCK_PRODUCTS rows into `products`.
--
-- The two live in ONE file on purpose: the INSERTs reference `price_basis`, so
-- the column has to exist first, and one transaction makes that ordering
-- impossible to get wrong.
--
-- WHY THE COLUMN
-- --------------
-- `products` could not previously express a UNIT-priced row: `toProduct()` hard-
-- coded `priceBasis: 'MT'` for every row read from the table. That is correct for
-- the existing catalogue — 25 rows carry `uom = 'PCS'` (MS angles/channels, GI
-- sheets, TMT, PPGL) and are deliberately quoted per tonne with PCS as the mere
-- dispatch unit. But the 12 accessories being backfilled are genuinely unit-priced
-- (per Box / Pc / Running Ft / Unit / Kg / Sq Mtr), so without this column they
-- would render `₹1,420 /Box` as `₹1,420 /MT`.
--
-- `price_basis` therefore lets a row declare its own basis. It is added as
-- `text NOT NULL DEFAULT 'MT'`, so **all 71 pre-existing rows are 'MT' and their
-- rendering is byte-identical to before**. `catalogService.toProduct()` reads
-- `row.price_basis ?? 'MT'`; no widget, formatter or label changes.
--
-- SAFETY
-- ------
--   * ADDITIVE ONLY: 1 `ADD COLUMN` + 12 `INSERT`s. No UPDATE, no DELETE, no
--     column is dropped or retyped, and no existing value is rewritten.
--   * Idempotent end to end: `ADD COLUMN IF NOT EXISTS` and
--     `ON CONFLICT (sku) DO NOTHING` (verified: `products_sku_key` is UNIQUE (sku)),
--     so a re-run is a guaranteed no-op.
--   * `image_url` is written as NULL for every row — the existing 4 live sheet
--     photos are untouched and the count stays 4.
--   * `id` and `slug` are supplied so every existing URL is unchanged: the mock
--     `id` (e.g. `acc-mount-sds-12x55`) is already what `/products/<…>` serves
--     today, and `slug = lower(sku)` is collision-checked against all 71 slugs.
--   * No dealership/authorisation/certification wording is introduced — the
--     values are the rows' own descriptions, which contain none.
--   * Verified read-only before writing this file: 0 sku, 0 id and 0 slug
--     collisions; products 71; image_url 4.
--
-- The `price_basis` CHECK constraint permits only 'MT' and 'unit', so a typo in a
-- future write fails loudly rather than mislabelling a rate.

BEGIN;

-- (1) additive column — every existing row becomes 'MT', unchanged
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS price_basis text NOT NULL DEFAULT 'MT'
  CHECK (price_basis IN ('MT', 'unit'));

-- (2) the 12 unit-priced rows, now expressible
-- ACC-MOUNT-SDS-12x55  (ROOFING_ACCESSORY, Box-priced)
INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name, hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr, minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified, city, supplier_name, price_basis, image_url
) VALUES (
    'acc-mount-sds-12x55',
    'ACC-MOUNT-SDS-12x55',
    'acc-mount-sds-12x55',
    'Mount Self-Drilling Screws (SDS) 12x55mm with EPDM Washer',
    'ROOFING_ACCESSORY',
    'Mount Self-Drilling Screws (SDS) 12x55mm with EPDM Washer — Box of 1,000 pcs for secure roofing sheet installation.',
    'Mount',
    'Class 3 Anti-Corrosion',
    'CUSTOM',
    'Mount Fasteners & Hardware',
    '7318.14',
    'Box',
    5.5,
    12,
    55,
    1420,
    1,
    600,
    true,
    true,
    true,
    'Kolkata',
    'Singhi Enterprises — Burrabazar',
    'unit',
    NULL
)
ON CONFLICT (sku) DO NOTHING;

-- ACC-MOUNT-SDS-12x25  (ROOFING_ACCESSORY, Box-priced)
INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name, hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr, minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified, city, supplier_name, price_basis, image_url
) VALUES (
    'acc-mount-sds-12x25',
    'ACC-MOUNT-SDS-12x25',
    'acc-mount-sds-12x25',
    'Mount Self-Drilling Screws (SDS) 12x25mm for Stitching',
    'ROOFING_ACCESSORY',
    'Mount Self-Drilling Screws (SDS) 12x25mm for lap stitching and accessory fastening — Box of 1,000 pcs.',
    'Mount',
    'Class 3 Anti-Corrosion',
    'CUSTOM',
    'Mount Fasteners & Hardware',
    '7318.14',
    'Box',
    5.5,
    12,
    25,
    1180,
    1,
    750,
    true,
    true,
    true,
    'Kolkata',
    'Singhi Enterprises — Burrabazar',
    'unit',
    NULL
)
ON CONFLICT (sku) DO NOTHING;

-- ACC-PPGL-RIDGE-050  (ROOFING_ACCESSORY, Pc-priced)
INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name, hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr, minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified, city, supplier_name, price_basis, image_url
) VALUES (
    'acc-ppgl-ridge-050',
    'ACC-PPGL-RIDGE-050',
    'acc-ppgl-ridge-050',
    'PPGL Plain Ridge Flashing (0.50mm / 8ft length)',
    'ROOFING_ACCESSORY',
    'PPGL Plain Ridge Flashing (0.50mm / 8ft length) color matched for apex roof sealing.',
    'Tata Steel / JSW',
    'IS 277',
    'AZ150',
    'Tata Steel Kalinganagar',
    '7210.41',
    'Pc',
    0.5,
    300,
    2440,
    320,
    10,
    350,
    true,
    true,
    true,
    'Kolkata',
    'Singhi Enterprises — Burrabazar',
    'unit',
    NULL
)
ON CONFLICT (sku) DO NOTHING;

-- ACC-GI-PLAIN-RIDGE  (ROOFING_ACCESSORY, Pc-priced)
INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name, hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr, minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified, city, supplier_name, price_basis, image_url
) VALUES (
    'acc-gi-plain-ridge',
    'ACC-GI-PLAIN-RIDGE',
    'acc-gi-plain-ridge',
    'Galvanized (GI) Plain Ridge (0.45mm / 8ft length)',
    'ROOFING_ACCESSORY',
    'Galvanized (GI) Plain Ridge (0.45mm / 8ft length) economical ridge capping.',
    'Local Mandi Rolling',
    'IS 277',
    '120GSM',
    'Burrabazar Local Rolling',
    '7210.41',
    'Pc',
    0.45,
    300,
    2440,
    260,
    10,
    400,
    true,
    true,
    true,
    'Kolkata',
    'Singhi Enterprises — Burrabazar',
    'unit',
    NULL
)
ON CONFLICT (sku) DO NOTHING;

-- ACC-PPGL-DONGA-VALLEY  (ROOFING_ACCESSORY, Pc-priced)
INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name, hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr, minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified, city, supplier_name, price_basis, image_url
) VALUES (
    'acc-ppgl-donga-gutter',
    'ACC-PPGL-DONGA-VALLEY',
    'acc-ppgl-donga-valley',
    'PPGL Rainwater Donga / Valley Gutter (Custom Girth / 0.50mm)',
    'ROOFING_ACCESSORY',
    'PPGL Rainwater Donga / Valley Gutter (Custom Girth / 0.50mm) for industrial drainage.',
    'Singhi Fabricators',
    'IS 277',
    'AZ150',
    'Singhi Sheet Metal Works',
    '7210.41',
    'Pc',
    0.5,
    450,
    3000,
    410,
    5,
    280,
    true,
    true,
    true,
    'Kolkata',
    'Singhi Enterprises — Burrabazar',
    'unit',
    NULL
)
ON CONFLICT (sku) DO NOTHING;

-- ACC-PPGL-CORNER-GABLE  (ROOFING_ACCESSORY, Pc-priced)
INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name, hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr, minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified, city, supplier_name, price_basis, image_url
) VALUES (
    'acc-ppgl-corner-gable',
    'ACC-PPGL-CORNER-GABLE',
    'acc-ppgl-corner-gable',
    'PPGL Corner / Gable Flashing (8ft length)',
    'ROOFING_ACCESSORY',
    'PPGL Corner / Gable Flashing (8ft length) for clean building side termination.',
    'Singhi Fabricators',
    'IS 277',
    'AZ150',
    'Singhi Sheet Metal Works',
    '7210.41',
    'Pc',
    0.5,
    300,
    2440,
    290,
    5,
    220,
    true,
    true,
    true,
    'Kolkata',
    'Singhi Enterprises — Burrabazar',
    'unit',
    NULL
)
ON CONFLICT (sku) DO NOTHING;

-- ACC-FRP-CORR-DAYLIGHT  (ROOFING_ACCESSORY, Running Ft-priced)
INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name, hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr, minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified, city, supplier_name, price_basis, image_url
) VALUES (
    'acc-frp-daylight',
    'ACC-FRP-CORR-DAYLIGHT',
    'acc-frp-corr-daylight',
    'FRP Corrugated Daylight Profile Sheet (1.5mm UV Coated)',
    'ROOFING_ACCESSORY',
    'FRP Corrugated Daylight Profile Sheet (1.5mm UV Coated) for translucent roof lighting.',
    'FibreTech',
    'UV Stabilized FRP',
    'NONE',
    'FibreTech Polymers',
    '3921.90',
    'Running Ft',
    1.5,
    1060,
    3000,
    165,
    5,
    180,
    true,
    true,
    true,
    'Kolkata',
    'Singhi Enterprises — Burrabazar',
    'unit',
    NULL
)
ON CONFLICT (sku) DO NOTHING;

-- ACC-POLY-MULTIWALL-20  (ROOFING_ACCESSORY, Running Ft-priced)
INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name, hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr, minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified, city, supplier_name, price_basis, image_url
) VALUES (
    'acc-poly-multiwall',
    'ACC-POLY-MULTIWALL-20',
    'acc-poly-multiwall-20',
    'Polycarbonate Multiwall / Profile Sheet (2.0mm Clear Embossed)',
    'ROOFING_ACCESSORY',
    'Polycarbonate Multiwall / Profile Sheet (2.0mm Clear Embossed) with superior impact resistance.',
    'Palram',
    'Clear Embossed UV Protected',
    'NONE',
    'Polycarb Extrusion Works',
    '3920.61',
    'Running Ft',
    2,
    1220,
    3660,
    880,
    3,
    140,
    true,
    true,
    true,
    'Kolkata',
    'Singhi Enterprises — Burrabazar',
    'unit',
    NULL
)
ON CONFLICT (sku) DO NOTHING;

-- ACC-TURBO-VENT-24  (ROOFING_ACCESSORY, Unit-priced)
INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name, hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr, minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified, city, supplier_name, price_basis, image_url
) VALUES (
    'acc-turbo-vent-24',
    'ACC-TURBO-VENT-24',
    'acc-turbo-vent-24',
    '24-Inch Wind Turbo Ventilator with Aluminum Base',
    'ROOFING_ACCESSORY',
    '24-Inch Wind Turbo Ventilator with Aluminum Base. Zero electricity roof ventilation.',
    'Aeroflow',
    'Aluminum / Stainless Bearings',
    'CUSTOM',
    'Ventilation Dynamics',
    '8414.59',
    'Unit',
    1.2,
    600,
    600,
    3850,
    2,
    95,
    true,
    true,
    true,
    'Kolkata',
    'Singhi Enterprises — Burrabazar',
    'unit',
    NULL
)
ON CONFLICT (sku) DO NOTHING;

-- ACC-GI-BINDING-WIRE  (ROOFING_ACCESSORY, Kg-priced)
INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name, hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr, minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified, city, supplier_name, price_basis, image_url
) VALUES (
    'acc-gi-binding-wire',
    'ACC-GI-BINDING-WIRE',
    'acc-gi-binding-wire',
    'Galvanized GI Binding Wire (20G Soft Annealed)',
    'ROOFING_ACCESSORY',
    'Galvanized GI Binding Wire (20G Soft Annealed, 25kg bundles) for rebar tying.',
    'Tata Wiron',
    'Soft Annealed',
    '120GSM',
    'Tata Steel Wire Division',
    '7217.20',
    'Kg',
    1.2,
    0,
    0,
    74,
    25,
    450,
    true,
    true,
    true,
    'Kolkata',
    'Singhi Enterprises — Burrabazar',
    'unit',
    NULL
)
ON CONFLICT (sku) DO NOTHING;

-- PROD-PUF-ROOF-PANEL  (PROFILE_SHEET, Sq Mtr-priced)
INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name, hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr, minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified, city, supplier_name, price_basis, image_url
) VALUES (
    'prod-puf-panel',
    'PROD-PUF-ROOF-PANEL',
    'prod-puf-roof-panel',
    'PUF Insulated Roofing Panel / Sandwich Sheet (30mm/50mm Core)',
    'PROFILE_SHEET',
    'PUF Insulated Roofing Panel / Sandwich Sheet (30mm/50mm Core) for thermal insulation in PEB warehouses.',
    'Jindal Mectec',
    'PUR / PIR 40kg/m3',
    'NONE',
    'Jindal Mectec Sandwich Panels',
    '7308.90',
    'Sq Mtr',
    50,
    1000,
    6000,
    1150,
    5,
    110,
    true,
    true,
    true,
    'Kolkata',
    'Singhi Enterprises — Burrabazar',
    'unit',
    NULL
)
ON CONFLICT (sku) DO NOTHING;

-- CR-SHUTTER-PATTI-18G  (CR_COIL, Kg-priced)
INSERT INTO public.products (
    id, sku, slug, name, category, description, brand, grade, coating, mill_name, hsn_code, uom, thickness_mm, width_mm, length_mm, price_per_ton_inr, minimum_order_tons, inventory_tons, is_in_stock, is_featured, is_verified, city, supplier_name, price_basis, image_url
) VALUES (
    'prod-shutter-patti',
    'CR-SHUTTER-PATTI-18G',
    'cr-shutter-patti-18g',
    'Industrial Rolling Shutter Patti / Slats (18G / 20G Cold Rolled)',
    'CR_COIL',
    'Industrial Rolling Shutter Patti / Slats (18G / 20G Cold Rolled) for commercial storefronts.',
    'Burrabazar Local Rolling',
    'IS 513 CR',
    'NONE',
    'Burrabazar Shutter Mills',
    '7308.30',
    'Kg',
    1.2,
    75,
    3000,
    68,
    2,
    320,
    true,
    true,
    true,
    'Kolkata',
    'Singhi Enterprises — Burrabazar',
    'unit',
    NULL
)
ON CONFLICT (sku) DO NOTHING;

COMMIT;
