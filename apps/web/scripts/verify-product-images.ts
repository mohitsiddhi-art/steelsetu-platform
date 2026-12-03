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
 * header, flags anything that will look wrong in the grid, and reports what is
 * present and what is still missing.
 *
 * It prints the `UPDATE public.products SET image_url = …` statements **only
 * when no present file is flagged** — i.e. `flagged === 0`. A single dimension,
 * aspect, size or naming problem withholds *all* SQL, so the only statements
 * that ever reach review are the ones backed entirely by clean files.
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

if (present.size === 0) {
  console.log('\nNo photos yet — nothing to apply. The generated tiles stay in place.\n');
} else {
  const flagged = [...present.values()].filter((f) => f.issues.length > 0);

  if (flagged.length > 0) {
    // All-or-nothing: a single flag withholds every statement, so nothing
    // partly-verified can reach review.
    console.log(
      `\nSQL withheld — ${flagged.length} of ${present.size} file(s) are flagged above.\n` +
        'Fix every flag and run this again: the UPDATE statements appear only when\n' +
        'every present file passes (flagged === 0).\n'
    );
    for (const f of flagged) console.log(`  ! ${f.file}`);
    console.log('');
  } else {
    console.log('\n--- SQL to apply (review, then run deliberately) -------------------------\n');
    for (const [, found] of [...present].sort()) {
      // The extension must be the file's real one — a .jpg is served as .jpg,
      // not silently relabelled .webp, or the URL would 404 and fall back.
      const ext = found.file.split('.').pop()!;
      const stem = found.file.slice(0, found.file.length - ext.length - 1).toLowerCase();
      console.log(
        `UPDATE public.products SET image_url = '${productImagePath(stem, ext)}'\n  WHERE lower(sku) = '${stem}';\n`
      );
    }
    console.log('---------------------------------------------------------------------------\n');
  }
}
