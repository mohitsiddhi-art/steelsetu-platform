/**
 * Slug-manifest generator — BUILD-TIME ONLY, never part of the bundled app code.
 *
 * Run from `apps/web` (it is wired into the `build` script):
 *
 *   npx tsx scripts/generate-slug-manifest.ts
 *
 * It writes `src/generated/slugManifest.ts`, which `src/proxy.ts` imports to
 * answer an unknown `/products/<x>` or `/brands/<x>` with a 404 **before** the
 * route renders. That is needed because `cacheComponents` commits the route's
 * PPR shell — already carrying a 200 — before the page's `notFound()` can run.
 *
 * The generated file is gitignored: it is a build artefact that mirrors the live
 * catalogue, and committing it would leave a stale snapshot that silently 404s
 * real products.
 *
 * FAIL-OPEN BY DESIGN. If the catalogue cannot be read the sets are written
 * empty and the proxy skips the guard entirely, so a database hiccup during a
 * build can never 404 the whole catalogue.
 *
 * It reads Supabase directly over REST rather than importing the app services,
 * so it has no dependency on Next's path aliases or on a bundler.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const OUT = resolve(process.cwd(), 'src/generated/slugManifest.ts');

/** Minimal .env reader — a standalone script does not get Next's env loading. */
function loadEnv(): void {
  for (const file of ['.env.local', '.env', '/opt/data/.env']) {
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const rawLine of text.split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      const value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (!process.env[key]) process.env[key] = value;
    }
  }
}

interface Row {
  id?: string;
  slug?: string | null;
  sku?: string | null;
}

async function fetchRows(path: string): Promise<Row[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY missing');

  const res = await fetch(`${url}/rest/v1/${path}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}`);
  return (await res.json()) as Row[];
}

function emit(ids: string[], slugs: string[], skus: string[], brands: string[], note: string) {
  const body = `/**
 * GENERATED — do not edit, do not commit (see .gitignore).
 *
 * Produced by scripts/generate-slug-manifest.ts at build time from the live
 * catalogue. Consumed by src/proxy.ts to 404 an unknown /products/<x> or
 * /brands/<x> before the route renders.
 *
 * ${note}
 */
export const PRODUCT_IDS: ReadonlySet<string> = new Set(${JSON.stringify(ids)});
export const PRODUCT_SLUGS: ReadonlySet<string> = new Set(${JSON.stringify(slugs)});
export const PRODUCT_SKUS: ReadonlySet<string> = new Set(${JSON.stringify(skus)});
export const BRAND_SLUGS: ReadonlySet<string> = new Set(${JSON.stringify(brands)});
export const MANIFEST_BUILT_AT = ${JSON.stringify(new Date().toISOString())};
`;
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, body);
}

async function main() {
  loadEnv();
  try {
    // `is_active=eq.true` only: the 62 soft-archived (merged) rows must drop out
    // of the guard, or their SKU/id forms would keep answering 200 while their
    // slug 301s to the hub.
    const products = await fetchRows('products?select=id,slug,sku&is_active=eq.true&limit=2000');
    const brands = await fetchRows('brands?select=slug&limit=2000');

    const ids = products.map((p) => p.id).filter((v): v is string => Boolean(v));
    const slugs = products
      .map((p) => p.slug)
      .filter((v): v is string => Boolean(v))
      .map((v) => v.toLowerCase());
    const skus = products
      .map((p) => p.sku)
      .filter((v): v is string => Boolean(v))
      .map((v) => v.toUpperCase());
    const brandSlugs = brands
      .map((b) => b.slug)
      .filter((v): v is string => Boolean(v))
      .map((v) => v.toLowerCase());

    // Fail-open: an empty catalogue means "do not guard", never "reject everything".
    if (ids.length === 0 && slugs.length === 0) {
      emit([], [], [], [], 'EMPTY — the guard is disabled and everything is allowed.');
      console.log('slug manifest: EMPTY (guard disabled, fail-open)');
      return;
    }

    emit(ids, slugs, skus, brandSlugs, `${ids.length} products, ${brandSlugs.length} brands.`);
    console.log(
      `slug manifest: ${ids.length} ids, ${slugs.length} slugs, ${skus.length} skus, ${brandSlugs.length} brand slugs`
    );
  } catch (error) {
    emit([], [], [], [], `EMPTY — generation failed (fail-open): ${String(error)}`);
    console.log(`slug manifest: FAILED — wrote an empty (fail-open) manifest: ${String(error)}`);
  }
}

void main();
