/**
 * Product-photo pre-flight.
 *
 * Run from `apps/web`:
 *
 *   npx tsx scripts/verify-product-images.ts
 *
 * It is **read-only and filesystem-only** — it never touches the database. It
 * validates every file in `public/images/products/` against the naming contract
 * in `lib/storefront.ts`, reports what is present and what is still missing, and
 * prints the exact `UPDATE public.products SET image_url = …` statements for the
 * files that exist, so the desk can review and apply them deliberately.
 *
 * Applying those statements is the only step that changes anything, and it is
 * intentionally left to a human.
 */
import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  PRODUCT_IMAGE_DIR,
  PRODUCT_IMAGE_EXTENSIONS,
  productImageFilename,
  productImagePath,
} from '../src/lib/storefront';

const dir = resolve(process.cwd(), 'public', 'images', 'products');

/** The catalogue this repo seeds — kept in sync by hand, used only for reporting. */
const EXPECTED_SKUS = [
  'MS-ANG-50-50-6',
  'MS-CH-100-50',
  'MS-SQ-025-6',
  'CR-CL-060-IS513',
  'CR-CL-100-IS513',
  'GL-COIL-045-AZ70',
  'GL-COIL-060-AZ150',
  'GI-040-120GSM-REG',
  'GI-047-080GSM',
  'GI-PLAIN-060-120GSM',
  'HR-CL-016-E350',
  'HR-CL-025-E250',
  'HR-CL-030-E250',
  'PPGL-CL-035-AZ70',
  'PPGL-CL-047-AZ150',
  'GI-PRF-050-120GSM',
  'PPGL-047-AZ150-GRY',
  'PPGL-050-AZ150-BLU',
  'PPGL-060-AZ150-RED',
  'TMT-012-FE500D',
  'TMT-016-FE550D',
];

const IMAGE_RE = new RegExp(`\\.(${PRODUCT_IMAGE_EXTENSIONS.join('|')})$`, 'i');

function humanSize(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.round(bytes / 1024)} KB`;
}

let files: string[];
try {
  files = readdirSync(dir).filter((name) => IMAGE_RE.test(name));
} catch {
  console.error(`✗ no such directory: ${dir}`);
  console.error('  create it and drop the photos in, then run this again.');
  process.exit(2);
}

const present = new Map<string, { file: string; bytes: number }>();
for (const file of files.sort()) {
  const stem = file.replace(IMAGE_RE, '').toLowerCase();
  present.set(stem, { file, bytes: statSync(join(dir, file)).size });
}

console.log(`\nproduct photo pre-flight — ${PRODUCT_IMAGE_DIR}\n`);

let missing = 0;
const warnings: string[] = [];

for (const sku of EXPECTED_SKUS) {
  const stem = productImageFilename(sku).replace(/\.webp$/, '');
  const found = present.get(stem);

  if (!found) {
    missing += 1;
    console.log(`  MISSING  ${sku.padEnd(24)} expected ${stem}.webp`);
    continue;
  }

  // The file must be named exactly per the contract, or the app cannot find it.
  if (found.file.toLowerCase() !== productImageFilename(sku, found.file.split('.').pop()!).toLowerCase()) {
    warnings.push(`${found.file} → expected ${productImageFilename(sku, found.file.split('.').pop()!)}`);
  }

  if (found.bytes > 400 * 1024) {
    warnings.push(`${found.file} is ${humanSize(found.bytes)} — consider resizing to ≤ 200 KB`);
  }

  console.log(
    `  PRESENT  ${sku.padEnd(24)} ${found.file.padEnd(28)} ${humanSize(found.bytes).padStart(8)}`
  );
}

// Files in the folder that match the shape but map to no seeded SKU.
for (const [stem, info] of present) {
  const known = EXPECTED_SKUS.some((sku) => productImageFilename(sku).replace(/\.webp$/, '') === stem);
  if (!known) warnings.push(`${info.file} matches no seeded SKU — it would update nothing`);
}

console.log(`\n${EXPECTED_SKUS.length - missing} / ${EXPECTED_SKUS.length} products have a photo; ${missing} still on the generated tile.`);

if (warnings.length > 0) {
  console.log('\nwarnings:');
  for (const w of warnings) console.log(`  ! ${w}`);
}

if (present.size > 0) {
  console.log('\n--- SQL to apply (review, then run deliberately) -------------------------\n');
  for (const [stem, info] of [...present].sort()) {
    console.log(
      `UPDATE public.products SET image_url = '${productImagePath(stem)}'\n  WHERE lower(sku) = '${stem}';\n`
    );
  }
  console.log('---------------------------------------------------------------------------\n');
} else {
  console.log('\nNo photos yet — nothing to apply. The generated tiles stay in place.\n');
}
