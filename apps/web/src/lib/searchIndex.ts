/**
 * Universal search — the index.
 *
 * One flat, honest index across the six public families the storefront
 * exposes: catalogue **products**, roofing **accessories** (the
 * `ROOFING_ACCESSORY` category), **calculators/tools**, the **supplier**
 * directory, the **brands** directory and the **community** hubs.
 *
 * Design rules:
 *  - **Pure.** This module takes plain data and touches nothing else — no
 *    Supabase import, no React. The caller (the `/search` page) fetches. That
 *    keeps the ranking testable in isolation and makes it impossible for the
 *    search feature to widen what it can read.
 *  - **Public data only.** Every family here is readable with the anon key
 *    under an existing public SELECT policy. Nothing staff-scoped
 *    (`app_metadata.staff = true`) is queryable by this module, by construction.
 *  - **Derived, never invented.** A row with no copy of its own searches on the
 *    fields it actually has (SKU, grade, coating, city…), and seeded content
 *    says so out loud via `note`.
 */
import type { SteelProduct } from '@/types/steel';
import type { CommunityGroup, SteelBrand, SteelSupplier } from '@/types/platform';
import { CALCULATOR_TOOLS, TOOL_PATHS, toolHref } from '@/lib/tools';

export type SearchEntryType =
  | 'product'
  | 'accessory'
  | 'tool'
  | 'supplier'
  | 'brand'
  | 'community';

export interface SearchEntry {
  id: string;
  type: SearchEntryType;
  title: string;
  subtitle?: string;
  href: string;
  /** Extra words this entry should be findable by, beyond title/subtitle. */
  keywords: string;
  /** An honest qualifier the UI renders as a small badge (e.g. seeded content). */
  note?: string;
}

export interface SearchIndexInput {
  products: SteelProduct[];
  suppliers: SteelSupplier[];
  brands: SteelBrand[];
  communityGroups: CommunityGroup[];
  /** Category code → human label, e.g. `GI_SHEET` → "Galvanised Iron Sheet". */
  categoryLabels?: Record<string, string>;
}

/** The display order and headings of the result families. */
export const SEARCH_TYPE_ORDER: SearchEntryType[] = [
  'product',
  'accessory',
  'tool',
  'supplier',
  'brand',
  'community',
];

export const SEARCH_TYPE_LABELS: Record<SearchEntryType, string> = {
  product: 'Catalogue products',
  accessory: 'Roofing accessories & fasteners',
  tool: 'Calculators & tools',
  supplier: 'Supplier directory',
  brand: 'Brands & mills',
  community: 'Community hubs',
};

/** Join the parts of a searchable string, dropping anything empty. */
const join = (...parts: (string | number | undefined | null)[]) =>
  parts.filter((p) => p !== undefined && p !== null && `${p}`.trim() !== '').join(' ');

/** "Kar? " → "kar" — quotes, punctuation and the Bangla/Devanagari question mark. */
const normalise = (s: string) =>
  s
    .toLowerCase()
    .replace(/[?!।\u0964]/g, ' ')
    .replace(/[^a-z0-9+/.\- ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokenise = (q: string) => normalise(q).split(' ').filter(Boolean);

/**
 * The searchable text of an entry: title and subtitle count for more in the
 * ranking, so they are kept separately as well as together in `haystack`.
 */
const haystackOf = (e: SearchEntry) =>
  normalise(`${e.title} ${e.subtitle ?? ''} ${e.keywords} ${e.note ?? ''}`);

function productSubtitle(p: SteelProduct, labels?: Record<string, string>): string {
  const specs = p.specifications
    ? Object.values(p.specifications).filter((v) => typeof v === 'string' || typeof v === 'number')
    : [];
  return join(
    labels?.[p.category] ?? p.category,
    p.grade,
    p.thicknessMm ? `${p.thicknessMm} mm` : undefined,
    p.colour,
    specs.length ? specs.slice(0, 3).join(' ') : undefined,
  );
}

/** Build the index. Products in the accessory category are indexed as accessories. */
export function buildSearchIndex(input: SearchIndexInput): SearchEntry[] {
  const { products, suppliers, brands, communityGroups, categoryLabels } = input;
  const entries: SearchEntry[] = [];

  for (const p of products) {
    const isAccessory = p.category === 'ROOFING_ACCESSORY';
    entries.push({
      id: `product:${p.id}`,
      type: isAccessory ? 'accessory' : 'product',
      title: p.name,
      subtitle: productSubtitle(p, categoryLabels),
      href: `/products/${p.slug ?? p.id}`,
      keywords: join(
        p.sku,
        p.category,
        p.brand,
        p.millName,
        p.supplierName,
        p.city,
        p.grade,
        p.coating,
        p.hsnCode,
        p.uom,
        p.description,
      ),
    });
  }

  // The calculator suite: the 10 tabs, deep-linked to their own tab, plus the
  // bill generator, which is its own page.
  for (const tool of CALCULATOR_TOOLS) {
    entries.push({
      id: `tool:${tool.id}`,
      type: 'tool',
      title: tool.label,
      subtitle: tool.blurb,
      href: toolHref(tool.id),
      keywords: join('calculator tool free', tool.id),
    });
  }
  entries.push({
    id: 'tool:bill-generator',
    type: 'tool',
    title: 'GST Bill / Proforma Generator',
    subtitle: 'Line items, HSN codes and the GST split, printable and shareable on WhatsApp.',
    href: TOOL_PATHS.billGenerator,
    keywords: 'invoice bill proforma gst hsn quotation tax document',
  });

  for (const s of suppliers) {
    entries.push({
      id: `supplier:${s.id}`,
      type: 'supplier',
      title: s.name,
      subtitle: join(s.supplierType, s.city, s.state, s.brandName),
      href: '/suppliers',
      keywords: join(s.specialties?.join(' '), s.description, s.isVerified ? 'verified' : ''),
    });
  }

  for (const b of brands) {
    entries.push({
      id: `brand:${b.id}`,
      type: 'brand',
      title: b.name,
      subtitle: join(b.origin, b.categoryGroup, b.tagline, b.headquarters),
      href: `/brands/${b.slug}`,
      keywords: join(
        b.shortName,
        b.description,
        b.productLines?.join(' '),
        b.millLocations?.join(' '),
        b.certifications?.join(' '),
      ),
    });
  }

  for (const g of communityGroups) {
    entries.push({
      id: `community:${g.id}`,
      type: 'community',
      title: g.name,
      subtitle: join(g.category, g.description),
      href: `/community#${g.slug}`,
      keywords: join(g.slug, g.category, 'community group hub discussion'),
      // The member counts come from the platform seed, not from real
      // sign-ups, so the badge says so rather than implying live traffic.
      note: 'Seeded content',
    });
  }

  return entries;
}

/**
 * Rank the index against a query.
 *
 * Every token must match (AND), so "gi sheet" cannot return a bare coil. The
 * score rewards an exact phrase in the title above scattered token hits, so
 * typing a product name puts that product first.
 */
export function searchEntries(entries: SearchEntry[], query: string, limit = 80): SearchEntry[] {
  const tokens = tokenise(query);
  if (tokens.length === 0) return [];

  const phrase = tokens.join(' ');

  const scored: { entry: SearchEntry; score: number }[] = [];

  for (const entry of entries) {
    const title = normalise(entry.title);
    const subtitle = normalise(entry.subtitle ?? '');
    const hay = haystackOf(entry);

    let score = 0;
    let matchedAll = true;

    for (const token of tokens) {
      let tokenScore = 0;
      if (title.includes(token)) tokenScore += 6;
      if (subtitle.includes(token)) tokenScore += 3;
      if (!tokenScore && hay.includes(token)) tokenScore += 1;

      if (tokenScore === 0) {
        matchedAll = false;
        break;
      }
      score += tokenScore;
    }

    if (!matchedAll) continue;

    // A whole-phrase hit in the title is worth more than its parts.
    if (tokens.length > 1 && title.includes(phrase)) score += 8;
    // Titles that *start* with the query are almost always what was meant.
    if (title.startsWith(tokens[0])) score += 4;

    scored.push({ entry, score });
  }

  scored.sort((a, b) =>
    b.score - a.score || a.entry.title.localeCompare(b.entry.title),
  );

  return scored.slice(0, limit).map((s) => s.entry);
}

export interface SearchGroup {
  type: SearchEntryType;
  label: string;
  items: SearchEntry[];
}

/** Bucket results into the display families, in the fixed order, empty ones dropped. */
export function groupResults(entries: SearchEntry[]): SearchGroup[] {
  return SEARCH_TYPE_ORDER.map((type) => ({
    type,
    label: SEARCH_TYPE_LABELS[type],
    items: entries.filter((e) => e.type === type),
  })).filter((g) => g.items.length > 0);
}

/** Total counts per family for the "N products · M tools …" summary line. */
export function countByType(entries: SearchEntry[]): Record<SearchEntryType, number> {
  const counts = Object.fromEntries(SEARCH_TYPE_ORDER.map((t) => [t, 0])) as Record<
    SearchEntryType,
    number
  >;
  for (const e of entries) counts[e.type] += 1;
  return counts;
}
