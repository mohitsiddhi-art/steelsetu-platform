import type { SteelCategory, SteelProduct } from '@/types/steel';

/**
 * Storefront presentation maths — pure, dependency-free, fixture-testable.
 *
 * Two jobs live here:
 *
 *   1. **Deterministic product tiles.** The catalogue has no photography
 *      (`products.image_url` is NULL for every row), so a card with no visual
 *      is a wall of text. Instead of shipping binary assets, each SKU gets a
 *      stable, generated "steel" tile: the same SKU always renders the same
 *      palette, pattern and angle, so a buyer recognises a product across the
 *      card, the detail page and any marketing strip. Determinism is the whole
 *      point — a random tile would look like a different product every render
 *      and would break hydration.
 *
 *   2. **A deterministic "trending" ranking.** No counters, no analytics, no
 *      schema change: it ranks only on fields the catalogue already carries, in
 *      an order that a human can read and predict.
 *
 * Nothing here reads the database or the clock, and nothing mutates its input.
 */

/* --------------------------------------------------------------------- tiles --- */

/** The six palettes a tile can use. All drawn from the site's steel language. */
export interface TilePalette {
  /** Panel gradient endpoints. */
  from: string;
  to: string;
  /** The accent used for the profile pattern and the glyph. */
  accent: string;
  /** A dimmer companion for the second pattern layer. */
  accentDim: string;
}

export const TILE_PALETTES: readonly TilePalette[] = [
  { from: '#0B132B', to: '#1E293B', accent: '#38BDF8', accentDim: '#0EA5E9' }, // cool steel / blue
  { from: '#140C07', to: '#3A1A0C', accent: '#F97316', accentDim: '#C2410C' }, // molten / orange
  { from: '#071226', to: '#0F2350', accent: '#2563EB', accentDim: '#1D4ED8' }, // deep blue
  { from: '#04140F', to: '#0B2E22', accent: '#34D399', accentDim: '#059669' }, // galvanised / emerald
  { from: '#17120A', to: '#33240C', accent: '#FBBF24', accentDim: '#D97706' }, // amber / coated
  { from: '#120B1F', to: '#241243', accent: '#A78BFA', accentDim: '#7C3AED' }, // violet / profile
] as const;

/** The profile motif drawn behind the glyph, chosen by steel family. */
export type TilePattern = 'ribbed' | 'coil' | 'sheet' | 'section';

/** The small emblem that stands in for the product's shape. */
export type TileGlyph = 'bar' | 'coil' | 'sheet' | 'section' | 'fixing';

export interface TileTheme {
  palette: TilePalette;
  pattern: TilePattern;
  glyph: TileGlyph;
  /** A subtle, deterministic rotation (−10°…+10°) so tiles never look stamped. */
  angle: number;
  /** Deterministic stripe pitch, in px. */
  pitch: number;
}

/**
 * A stable 32-bit hash of a string (djb2).
 *
 * Deliberately tiny and dependency-free: it only has to be *stable and evenly
 * spread* for cosmetic choices, not cryptographically anything.
 */
export function skuHash(value: string): number {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/** Which steel family a category belongs to (drives pattern + glyph). */
export function categoryFamily(category: SteelCategory | string): {
  pattern: TilePattern;
  glyph: TileGlyph;
} {
  switch (category) {
    case 'TMT_BAR':
      return { pattern: 'ribbed', glyph: 'bar' };
    case 'PPGL_COIL':
    case 'HR_COIL':
    case 'CR_COIL':
    case 'GALVALUME_COIL':
      return { pattern: 'coil', glyph: 'coil' };
    case 'GI_SHEET':
    case 'PROFILE_SHEET':
      return { pattern: 'sheet', glyph: 'sheet' };
    case 'ANGLE_CHANNEL':
      return { pattern: 'section', glyph: 'section' };
    case 'ROOFING_ACCESSORY':
      return { pattern: 'sheet', glyph: 'fixing' };
    default:
      return { pattern: 'sheet', glyph: 'sheet' };
  }
}

/**
 * Resolve the tile for a product. Same SKU in, same tile out — always.
 */
export function tileThemeFor(product: Pick<SteelProduct, 'sku' | 'category'>): TileTheme {
  const hash = skuHash(`${product.sku}:${product.category}`);
  const family = categoryFamily(product.category);

  return {
    palette: TILE_PALETTES[hash % TILE_PALETTES.length],
    pattern: family.pattern,
    glyph: family.glyph,
    angle: (hash % 21) - 10,
    pitch: 10 + (hash % 3) * 3, // 10 / 13 / 16
  };
}

/* ------------------------------------------------------------------ images --- */

/**
 * Where real product photography lives once it exists.
 *
 * The catalogue ships with **no** images (`products.image_url` is NULL for every
 * seeded row), so the storefront draws a generated tile instead. These helpers
 * define the one naming contract a dropped-in photo must follow, so the mapping
 * script, the seed data and the component can never disagree about a filename.
 */
export const PRODUCT_IMAGE_DIR = '/images/products';

/** The file extensions we accept, in priority order. */
export const PRODUCT_IMAGE_EXTENSIONS = ['webp', 'jpg', 'jpeg', 'png', 'avif'] as const;

/**
 * The canonical filename for a product's photo — its SKU, slugified.
 *
 * `TMT-012-FE500D` → `tmt-012-fe500d.webp`. Deriving the name from the SKU (and
 * not the display name) means a rename can never orphan a photo.
 */
export function productImageFilename(sku: string, extension = 'webp'): string {
  const stem = sku
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return `${stem}.${extension.replace(/^\./, '')}`;
}

/** The public path for a product's photo, e.g. `/images/products/tmt-012-fe500d.webp`. */
export function productImagePath(sku: string, extension = 'webp'): string {
  return `${PRODUCT_IMAGE_DIR}/${productImageFilename(sku, extension)}`;
}

/**
 * Resolve the image a product should render, or `null` to use the generated tile.
 *
 * Only **local** paths are honoured. A remote URL would need
 * `images.remotePatterns` in `next.config.ts` — a deploy-config decision, not a
 * storefront one — and an unfetchable URL would render a broken box, which is
 * exactly what the tile exists to prevent.
 */
export function productImageSrc(imageUrl?: string | null): string | null {
  const value = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  return null;
}

/* ------------------------------------------------------------------ trending --- */

/**
 * The keys "trending" is ranked on, most significant first.
 *
 * Every key is an existing catalogue field — there are **no counters and no
 * schema change**, by design: a synthetic view counter would need a write path
 * and would be gamed the moment it mattered.
 *
 *   1. `isInStock`     — a trending strip you cannot dispatch is useless.
 *   2. `hasActiveRate` — a live indicative rate is the signal a listing is real.
 *   3. `isFeatured`    — the desk's own promotion wins ties on the tier above.
 *   4. `isVerified`    — desk-verified supplier.
 *   5. `stockUpdatedAt`— recency, newest first (never-updated sorts last).
 *   6. `inventoryTons` — depth of stock, as the availability tie-breaker.
 *   7. `sku`           — total tie-break, so the order never depends on the
 *                        database's return order.
 */
export interface TrendingKeys {
  isInStock: boolean;
  hasActiveRate: boolean;
  isFeatured: boolean;
  isVerified: boolean;
  /** Epoch ms of `stockUpdatedAt`; 0 when the product has never been dated. */
  updatedAt: number;
  inventoryTons: number;
  sku: string;
}

/** Extract the ranking keys from a product, without mutating it. */
export function trendingKeysAt(product: SteelProduct): TrendingKeys {
  const parsed = product.stockUpdatedAt ? Date.parse(product.stockUpdatedAt) : NaN;

  return {
    isInStock: product.isInStock,
    hasActiveRate: Number(product.pricePerTonInr) > 0,
    isFeatured: product.isFeatured === true,
    isVerified: product.isVerified === true,
    updatedAt: Number.isFinite(parsed) ? parsed : 0,
    inventoryTons: Number(product.inventoryTons) || 0,
    sku: product.sku,
  };
}

/** Rank two products for the trending strip. Negative ⇒ `a` first. */
export function compareTrending(a: TrendingKeys, b: TrendingKeys): number {
  // 1–4: booleans, where `true` always ranks first.
  const ordered: [boolean, boolean][] = [
    [a.isInStock, b.isInStock],
    [a.hasActiveRate, b.hasActiveRate],
    [a.isFeatured, b.isFeatured],
    [a.isVerified, b.isVerified],
  ];
  for (const [left, right] of ordered) {
    if (left !== right) return left ? -1 : 1;
  }

  // 5: recency — newest first.
  if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt;
  // 6: stock depth — deeper first.
  if (a.inventoryTons !== b.inventoryTons) return b.inventoryTons - a.inventoryTons;
  // 7: stable total tie-break.
  return a.sku.localeCompare(b.sku);
}

/**
 * The trending line-up: a new array, input untouched, ties resolved the same
 * way on every run.
 */
export function rankTrending(products: readonly SteelProduct[], limit = 6): SteelProduct[] {
  return [...products]
    .sort((a, b) => compareTrending(trendingKeysAt(a), trendingKeysAt(b)))
    .slice(0, Math.max(0, limit));
}
