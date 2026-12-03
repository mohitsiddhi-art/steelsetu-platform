/**
 * Product-photo pre-flight.
 *
 * Run from `apps/web`:
 *
 *   npx tsx scripts/verify-product-images.ts
 *
 * It is **read-only and filesystem-only** — it never touches the database. It
 * validates every file in `public/images/products/` against the naming contract
 * in `lib/storefront.ts`, reads each file's **real pixel dimensions** from its
 * header, flags anything that will look wrong in the grid, reports what is
 * present and what is still missing, and prints the exact
 * `UPDATE public.products SET image_url = …` statements **for the files that
 * exist**.
 *
 * Applying those statements is the only step that changes anything, and it is
 * intentionally left to a human.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  PRODUCT_IMAGE_DIR,
  PRODUCT_IMAGE_EXTENSIONS,
  productImageFilename,
  productImagePath,
} from '../src/lib/storefront';
import { EXPECTED_SKUS, auditPhoto, readImageSize } from './productPhotoAudit';

const dir = resolve(process.cwd(), 'public', 'images', 'products');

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

interface Found {
  file: string;
  bytes: number;
  dimensions: string;
  issues: string[];
}

const present = new Map<string, Found>();
for (const file of files.sort()) {
  const stem = file.toLowerCase().replace(IMAGE_RE, '');
  const path = join(dir, file);
  const bytes = statSync(path).size;

  // Judge the actual pixels, not the filename.
  let dimensions = 'unreadable';
  let issues: string[] = [];
  try {
    const size = readImageSize(readFileSync(path));
    if (size) dimensions = `${size.width}×${size.height} ${size.format}`;
    issues = auditPhoto(size, bytes);
  } catch (error) {
    issues = [`could not read the file: ${(error as Error).message}`];
  }

  present.set(stem, { file, bytes, dimensions, issues });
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
  const expectedName = productImageFilename(sku, found.file.split('.').pop()!).toLowerCase();
  if (found.file.toLowerCase() !== expectedName) {
    found.issues.push(`named "${found.file}" but the contract expects "${expectedName}"`);
  }

  const flag = found.issues.length > 0 ? 'FLAG' : 'OK  ';
  console.log(
    `  ${flag}     ${sku.padEnd(24)} ${found.file.padEnd(28)} ${humanSize(found.bytes).padStart(8)}  ${found.dimensions}`
  );
  for (const issue of found.issues) {
    console.log(`           ↳ ${issue}`);
    warnings.push(`${found.file}: ${issue}`);
  }
}

// Files in the folder that match the shape but map to no seeded SKU.
for (const [stem, info] of present) {
  const known = EXPECTED_SKUS.some((sku) => productImageFilename(sku).replace(/\.webp$/, '') === stem);
  if (!known) warnings.push(`${info.file} matches no seeded SKU — it would update nothing`);
}

console.log(
  `\n${EXPECTED_SKUS.length - missing} / ${EXPECTED_SKUS.length} products have a photo; ${missing} still on the generated tile.`
);

if (warnings.length > 0) {
  console.log(`\n${warnings.length} thing(s) to look at:`);
  for (const w of warnings) console.log(`  ! ${w}`);
} else if (present.size > 0) {
  console.log('\nNo naming, size or dimension issues found.');
}

if (present.size > 0) {
  const flagged = [...present.values()].filter((f) => f.issues.length > 0).length;
  console.log('\n--- SQL to apply (review, then run deliberately) -------------------------\n');
  if (flagged > 0) {
    console.log(
      `${flagged} of these file(s) are flagged above — fix those first, or the grid will reflow.\n`
    );
  }
  for (const [stem] of [...present].sort()) {
    console.log(
      `UPDATE public.products SET image_url = '${productImagePath(stem)}'\n  WHERE lower(sku) = '${stem}';\n`
    );
  }
  console.log('---------------------------------------------------------------------------\n');
} else {
  console.log('\nNo photos yet — nothing to apply. The generated tiles stay in place.\n');
}
