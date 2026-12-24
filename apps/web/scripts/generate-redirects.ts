/**
 * Product-redirect generator — BUILD-TIME ONLY, never part of the bundled app.
 *
 * Run from `apps/web` (wired into the `build` script ahead of `next build`):
 *
 *   npx tsx scripts/generate-redirects.ts
 *
 * Phase 2 / Option B merges 62 catalogue SKUs into 25 canonical "hub" rows
 * (`products.merged_into_sku`). This reads the soft-archived rows and writes
 * `src/generated/productRedirects.json`, which `next.config.ts` turns into
 * `redirects()` rules.
 *
 * WHY GENERATED, NOT A HAND-KEPT LIST
 * -----------------------------------
 * The merge lives in the database, so the redirect map and the hub page's
 * "Also available in this family" block are derived from the same column. A
 * static list in the config would drift the moment another SKU is merged.
 *
 * WHY A JSON FILE, NOT A TS MODULE
 * --------------------------------
 * `next.config.ts` is loaded before anything else and must never throw. A
 * missing module would break every build; a JSON file read in a `try/catch` can
 * only degrade to "no redirects" — in which case the archived slugs fall through
 * to `src/proxy.ts`, which 404s them off the slug manifest. Fail-open, never
 * fatal.
 *
 * THREE RULES PER ARCHIVED SKU
 * ----------------------------
 * `/products/<x>` resolves by slug, by SKU **and** by row id, so a slug-only map
 * would leave `/products/PRD-001` and `/products/<uuid>` answering 200 for a
 * merged row. Each archived SKU therefore emits all three sources.
 *
 * STATUS CODE 301
 * ---------------
 * The rule pins `statusCode: 301`: Next emits **308** for `permanent: true`, and
 * the consolidation is a permanent move that crawlers may cache.
 *
 * FAIL-OPEN BY DESIGN. If the catalogue cannot be read, an empty rule list is
 * written and the guard is skipped — a database hiccup during a build can never
 * 404 or mis-redirect the whole catalogue.
 *
 * It reads Supabase over REST rather than importing the app services, so it has
 * no dependency on Next's path aliases or on a bundler.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const OUT = resolve(process.cwd(), 'src/generated/productRedirects.json');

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

interface ArchivedRow {
  id?: string | null;
  slug?: string | null;
  sku?: string | null;
  merged_into_sku?: string | null;
}

interface ActiveRow {
  sku?: string | null;
  slug?: string | null;
}

async function fetchRows(path: string): Promise<unknown[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY missing');

  const res = await fetch(`${url}/rest/v1/${path}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}`);
  return (await res.json()) as unknown[];
}

function write(rules: { source: string; destination: string }[], note: string): void {
  const body = {
    note,
    builtAt: new Date().toISOString(),
    rules,
  };
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(body, null, 1));
}

/** A path segment we are willing to put in a redirect rule. */
const SAFE = /^[A-Za-z0-9_-]{1,80}$/;

async function main() {
  loadEnv();
  try {
    const archived = (await fetchRows(
      'products?select=id,slug,sku,merged_into_sku&is_active=eq.false&limit=2000'
    )) as ArchivedRow[];
    const active = (await fetchRows('products?select=sku,slug&is_active=eq.true&limit=2000')) as ActiveRow[];

    // hub SKU -> its page URL
    const hubSlug = new Map<string, string>();
    for (const row of active) {
      if (row.sku && row.slug && SAFE.test(row.slug)) hubSlug.set(row.sku, row.slug);
    }

    const rules: { source: string; destination: string }[] = [];
    let skipped = 0;
    for (const row of archived) {
      const target = row.merged_into_sku ? hubSlug.get(row.merged_into_sku) : undefined;
      if (!target) {
        skipped += 1;
        continue;
      }
      const destination = `/products/${target}`;
      const sources = [row.slug, row.sku, row.id]
        .filter((v): v is string => typeof v === 'string' && v.length > 0)
        .filter((v) => SAFE.test(v))
        .map((v) => `/products/${v}`);
      for (const source of new Set(sources)) {
        if (source !== destination) rules.push({ source, destination });
      }
    }

    if (rules.length === 0) {
      write([], 'EMPTY — no archived rows resolved, so no redirects are emitted.');
      console.log('product redirects: EMPTY (0 rules)');
      return;
    }

    // Deterministic order so the generated file is diffable.
    rules.sort((a, b) => a.source.localeCompare(b.source));
    write(rules, `${archived.length} archived SKUs -> ${rules.length} rules (slug + SKU + id).`);
    console.log(
      `product redirects: ${rules.length} rules from ${archived.length} archived SKUs ` +
        `(${hubSlug.size} hubs)${skipped ? `, ${skipped} skipped (no hub slug)` : ''}`
    );
  } catch (error) {
    write([], `EMPTY — generation failed (fail-open): ${String(error)}`);
    console.log(`product redirects: FAILED — wrote an empty (fail-open) rule list: ${String(error)}`);
  }
}

void main();
