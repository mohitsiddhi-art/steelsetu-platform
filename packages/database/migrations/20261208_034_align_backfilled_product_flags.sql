-- 20261208_034_align_backfilled_product_flags.sql
--
-- Follow-up to migration 033. Two scoped corrections to the 12 rows that 033
-- backfilled out of the in-code MOCK_PRODUCTS, plus one naming-accuracy fix.
--
-- WHY
-- ---
-- (1) FLAGS. `public.products` carries an exact invariant across its
--     pre-existing rows: `is_verified = (brand_id IS NOT NULL)` holds for all
--     71 of them (verified-but-no-brand = 0). The 12 rows added by 033 carried
--     `is_verified = true` and `is_featured = true` across from the mocks, and
--     all 12 have `brand_id IS NULL` — so they were the only rows in the table
--     breaking that invariant (after 033: 21 verified-with-brand,
--     12 verified-without-brand). Clearing the flag on exactly those 12 puts
--     `is_verified = (brand_id IS NOT NULL)` back to 83/83, and the card chip
--     falls back from "Verified" to "Mill reference".
--
--     `is_featured` is cleared on the same 12 so the homepage featured strip
--     (`getFeaturedProducts` — featured + in-stock) is not 12-of-25 accessories.
--
-- (2) NAMING. `ACC-PPGL-RIDGE-050` carried `brand = 'Tata Steel / JSW'` on a
--     roll-formed PPGL plain ridge flashing. That reads as if the flashing were
--     made by those mills, which do not make flashing — the coil is theirs, the
--     roll-forming is not. It is set to `Singhi Fabricators`, matching the two
--     sibling flashing rows from the same backfill (ACC-PPGL-DONGA-VALLEY and
--     ACC-PPGL-CORNER-GABLE). This is a factual-accuracy fix: no authorisation,
--     dealership or certification is implied either before or after.
--
-- SCOPE — THIS IS THE ENTIRE CHANGE
-- ---------------------------------
-- 13 rows' worth of column values, across two `UPDATE`s, on `public.products`
-- only. No INSERT, no DELETE, no DDL. **`image_url` is not in either SET list**,
-- so the 4 live sheet photos stay 4. No other table, column, policy or grant is
-- touched.
--
-- Idempotent: both statements set fixed values selected by primary key
-- (`sku`), so a re-run writes the same values and affects 12 + 1 rows.
--
-- Applied with the owner's explicit approval of Options A + B and the naming fix.

BEGIN;

-- (1) is_verified / is_featured -> false for the 12 rows backfilled by 033
UPDATE public.products
   SET is_verified = false,
       is_featured = false
 WHERE sku IN (
   'ACC-MOUNT-SDS-12x55',
   'ACC-MOUNT-SDS-12x25',
   'ACC-PPGL-RIDGE-050',
   'ACC-GI-PLAIN-RIDGE',
   'ACC-PPGL-DONGA-VALLEY',
   'ACC-PPGL-CORNER-GABLE',
   'ACC-FRP-CORR-DAYLIGHT',
   'ACC-POLY-MULTIWALL-20',
   'ACC-TURBO-VENT-24',
   'ACC-GI-BINDING-WIRE',
   'PROD-PUF-ROOF-PANEL',
   'CR-SHUTTER-PATTI-18G'
);

-- (2) naming accuracy: the ridge flashing is roll-formed, not mill-made.
--     Guarded on the old value so the statement is a no-op once it has run.
UPDATE public.products
   SET brand = 'Singhi Fabricators'
 WHERE sku = 'ACC-PPGL-RIDGE-050'
   AND brand = 'Tata Steel / JSW';

COMMIT;
