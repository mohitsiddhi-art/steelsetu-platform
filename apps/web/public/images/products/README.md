# Product photography

Drop real product photos in **this folder** and the storefront will use them
instead of the generated SKU tile. Until a file exists, nothing breaks: the
catalogue shows the deterministic tile (see `src/components/catalog/ProductTile.tsx`).

## The naming contract

**One file per product, named after its SKU:**

```
<sku-lowercased>.webp
```

The SKU is slugified the same way everywhere — lowercase, every run of
non-alphanumeric characters becomes a single `-`, trimmed of leading/trailing
dashes. The single source of truth is `productImageFilename()` in
`apps/web/src/lib/storefront.ts`; do not hand-edit names to something else, or
the mapping script and the database will disagree.

`.webp` is the expected format. `.jpg`, `.jpeg`, `.png` and `.avif` are also
accepted if a photo only exists in one of those — name the file with the real
extension and the script will emit the right path.

## The 83 filenames (current catalogue)

Every SKU in the catalogue, **83 in total** — the 21 hand-seeded rows, the 50
master-catalogue rows added in migration 027 (`PRD-001`…`PRD-050`) and the 12 source
fixtures. A product without a photo here simply keeps its generated tile.

| SKU (database) | File to drop here |
|---|---|
| `ACC-FRP-CORR-DAYLIGHT` | `acc-frp-corr-daylight.webp` |
| `ACC-GI-BINDING-WIRE` | `acc-gi-binding-wire.webp` |
| `ACC-GI-PLAIN-RIDGE` | `acc-gi-plain-ridge.webp` |
| `ACC-MOUNT-SDS-12x25` | `acc-mount-sds-12x25.webp` |
| `ACC-MOUNT-SDS-12x55` | `acc-mount-sds-12x55.webp` |
| `ACC-POLY-MULTIWALL-20` | `acc-poly-multiwall-20.webp` |
| `ACC-PPGL-CORNER-GABLE` | `acc-ppgl-corner-gable.webp` |
| `ACC-PPGL-DONGA-VALLEY` | `acc-ppgl-donga-valley.webp` |
| `ACC-PPGL-RIDGE-050` | `acc-ppgl-ridge-050.webp` |
| `ACC-TURBO-VENT-24` | `acc-turbo-vent-24.webp` |
| `CR-CL-060-IS513` | `cr-cl-060-is513.webp` |
| `CR-CL-100-IS513` | `cr-cl-100-is513.webp` |
| `CR-SHUTTER-PATTI-18G` | `cr-shutter-patti-18g.webp` |
| `GI-040-120GSM-REG` | `gi-040-120gsm-reg.webp` |
| `GI-047-080GSM` | `gi-047-080gsm.webp` |
| `GI-PLAIN-060-120GSM` | `gi-plain-060-120gsm.webp` |
| `GI-PRF-050-120GSM` | `gi-prf-050-120gsm.webp` |
| `GL-COIL-045-AZ70` | `gl-coil-045-az70.webp` |
| `GL-COIL-060-AZ150` | `gl-coil-060-az150.webp` |
| `HR-CL-016-E350` | `hr-cl-016-e350.webp` |
| `HR-CL-025-E250` | `hr-cl-025-e250.webp` |
| `HR-CL-030-E250` | `hr-cl-030-e250.webp` |
| `MS-ANG-50-50-6` | `ms-ang-50-50-6.webp` |
| `MS-CH-100-50` | `ms-ch-100-50.webp` |
| `MS-SQ-025-6` | `ms-sq-025-6.webp` |
| `PPGL-047-AZ150-GRY` | `ppgl-047-az150-gry.webp` |
| `PPGL-050-AZ150-BLU` | `ppgl-050-az150-blu.webp` |
| `PPGL-060-AZ150-RED` | `ppgl-060-az150-red.webp` |
| `PPGL-CL-035-AZ70` | `ppgl-cl-035-az70.webp` |
| `PPGL-CL-047-AZ150` | `ppgl-cl-047-az150.webp` |
| `PRD-001` | `prd-001.webp` |
| `PRD-002` | `prd-002.webp` |
| `PRD-003` | `prd-003.webp` |
| `PRD-004` | `prd-004.webp` |
| `PRD-005` | `prd-005.webp` |
| `PRD-006` | `prd-006.webp` |
| `PRD-007` | `prd-007.webp` |
| `PRD-008` | `prd-008.webp` |
| `PRD-009` | `prd-009.webp` |
| `PRD-010` | `prd-010.webp` |
| `PRD-011` | `prd-011.webp` |
| `PRD-012` | `prd-012.webp` |
| `PRD-013` | `prd-013.webp` |
| `PRD-014` | `prd-014.webp` |
| `PRD-015` | `prd-015.webp` |
| `PRD-016` | `prd-016.webp` |
| `PRD-017` | `prd-017.webp` |
| `PRD-018` | `prd-018.webp` |
| `PRD-019` | `prd-019.webp` |
| `PRD-020` | `prd-020.webp` |
| `PRD-021` | `prd-021.webp` |
| `PRD-022` | `prd-022.webp` |
| `PRD-023` | `prd-023.webp` |
| `PRD-024` | `prd-024.webp` |
| `PRD-025` | `prd-025.webp` |
| `PRD-026` | `prd-026.webp` |
| `PRD-027` | `prd-027.webp` |
| `PRD-028` | `prd-028.webp` |
| `PRD-029` | `prd-029.webp` |
| `PRD-030` | `prd-030.webp` |
| `PRD-031` | `prd-031.webp` |
| `PRD-032` | `prd-032.webp` |
| `PRD-033` | `prd-033.webp` |
| `PRD-034` | `prd-034.webp` |
| `PRD-035` | `prd-035.webp` |
| `PRD-036` | `prd-036.webp` |
| `PRD-037` | `prd-037.webp` |
| `PRD-038` | `prd-038.webp` |
| `PRD-039` | `prd-039.webp` |
| `PRD-040` | `prd-040.webp` |
| `PRD-041` | `prd-041.webp` |
| `PRD-042` | `prd-042.webp` |
| `PRD-043` | `prd-043.webp` |
| `PRD-044` | `prd-044.webp` |
| `PRD-045` | `prd-045.webp` |
| `PRD-046` | `prd-046.webp` |
| `PRD-047` | `prd-047.webp` |
| `PRD-048` | `prd-048.webp` |
| `PRD-049` | `prd-049.webp` |
| `PRD-050` | `prd-050.webp` |
| `PROD-PUF-ROOF-PANEL` | `prod-puf-roof-panel.webp` |
| `TMT-012-FE500D` | `tmt-012-fe500d.webp` |
| `TMT-016-FE550D` | `tmt-016-fe550d.webp` |

## What makes a good photo

- **Framing:** landscape, roughly **16:7** (cards) — the same frame the tile
  occupies, so the grid does not reflow when photos arrive. The detail page's
  hero is 16:6.
- **Size:** at least **1200 px** wide, ideally ≤ **200 KB** per file.
- **Subject:** the actual product family — a coil face, a stack of rebars, a
  profile sheet on the stack — not a generic stock photo of a factory. The desk's
  own yard is the differentiator.
- **No text overlays.** Prices are rendered live and are indicative; baking a
  rate into an image would go stale and would contradict the indicative framing.

## Workflow (per batch of photos)

1. Drop the files in this folder using the names above.
2. Run, from `apps/web`:
   ```bash
   npx tsx scripts/verify-product-images.ts
   ```
   It validates the names, lists what is present/missing, and prints the exact
   `UPDATE` statements for the files that exist.
3. **Review those statements, then apply them to `products.image_url`** (the desk
   applies them explicitly — nothing writes to the database on its own).
4. The card, the featured/trending strips and the detail hero all pick the photo
   up automatically. If a file is ever renamed or lost, the tile comes back —
   never a broken image.

## Why the database is still the source of truth

`products.image_url` is what the app reads. The filename convention exists so the
mapping is mechanical and reviewable, not so that the app can guess: guessing
would mean probing the filesystem on every render, and a wrong guess renders a
broken image rather than a tile.
