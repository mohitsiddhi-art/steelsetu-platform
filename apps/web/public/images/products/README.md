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

## The 21 filenames (current catalogue)

| SKU (database) | File to drop here |
|---|---|
| `MS-ANG-50-50-6` | `ms-ang-50-50-6.webp` |
| `MS-CH-100-50` | `ms-ch-100-50.webp` |
| `MS-SQ-025-6` | `ms-sq-025-6.webp` |
| `CR-CL-060-IS513` | `cr-cl-060-is513.webp` |
| `CR-CL-100-IS513` | `cr-cl-100-is513.webp` |
| `GL-COIL-045-AZ70` | `gl-coil-045-az70.webp` |
| `GL-COIL-060-AZ150` | `gl-coil-060-az150.webp` |
| `GI-040-120GSM-REG` | `gi-040-120gsm-reg.webp` |
| `GI-047-080GSM` | `gi-047-080gsm.webp` |
| `GI-PLAIN-060-120GSM` | `gi-plain-060-120gsm.webp` |
| `HR-CL-016-E350` | `hr-cl-016-e350.webp` |
| `HR-CL-025-E250` | `hr-cl-025-e250.webp` |
| `HR-CL-030-E250` | `hr-cl-030-e250.webp` |
| `PPGL-CL-035-AZ70` | `ppgl-cl-035-az70.webp` |
| `PPGL-CL-047-AZ150` | `ppgl-cl-047-az150.webp` |
| `GI-PRF-050-120GSM` | `gi-prf-050-120gsm.webp` |
| `PPGL-047-AZ150-GRY` | `ppgl-047-az150-gry.webp` |
| `PPGL-050-AZ150-BLU` | `ppgl-050-az150-blu.webp` |
| `PPGL-060-AZ150-RED` | `ppgl-060-az150-red.webp` |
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
