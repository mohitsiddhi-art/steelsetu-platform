import { SteelCategory, SteelProduct } from '@/types/steel';
import { estimateFreightPerTon, ROUND_BAR_DIVISOR, STEEL_DENSITY } from '@/lib/steelCalculator';

/**
 * Natural-language requirement parsing + product matching.
 *
 * A buyer writes a requirement the way they would speak it — "20 MT TMT 12mm
 * Fe500D for Durgapur" — and we pull out the category, grade, size, quantity
 * and hub, then rank the catalogue against it with a plain-language reason
 * list.
 *
 * This module is pure and deterministic: it only reasons over the products it
 * is handed. It never invents stock, and any figure it produces is a
 * *theoretical* weight from `steelCalculator` (density 7.85 g/cm³) — never a
 * guaranteed price.
 */

export interface ParsedRequirement {
  raw: string;
  category?: SteelCategory;
  grade?: string;
  /** Thickness (sheets/plates/coils) or diameter (bars/pipes), in mm. */
  sizeMm?: number;
  /** True when the number reads as a bar diameter rather than a sheet gauge. */
  sizeIsDiameter: boolean;
  quantityTons?: number;
  quantityKg?: number;
  quantityPieces?: number;
  location?: string;
  keywords: string[];
}

export interface MatchedProduct {
  product: SteelProduct;
  score: number;
  reasons: string[];
}

export interface MatchResult {
  parsed: ParsedRequirement;
  matches: MatchedProduct[];
}

/** Hub names we resolve a free-text location against. */
export const HUBS = [
  'Burrabazar',
  'Kolkata',
  'Howrah',
  'Durgapur',
  'Raipur',
  'Jamshedpur',
  'Delhi',
  'Mumbai',
  'Chennai',
  'Bengaluru',
  'Hyderabad',
  'Ahmedabad',
  'Pune',
] as const;

const CATEGORY_SYNONYMS: Array<[RegExp, SteelCategory]> = [
  [/\b(tmt|rebar|re-bar|reinforcement|fe\s?500|fe\s?415|fe\s?550)\b/, 'TMT_BAR'],
  // Accessories first — "ridge" / "flashing" / "gutter" are accessory lines in
  // this catalogue, not profiled sheets.
  [/\b(screw|sds|fastener|washer|ventilator|turbo\s?vent|daylight|frp|polycarbonate|ridge|flashing|gutter|donga)\b/, 'ROOFING_ACCESSORY'],
  // Coating codes like AZ150 are ambiguous, so a "profile/roofing/sheet" word
  // decides the category before any coating token can.
  [/\b(profile|roofing|cladding|roof\s?sheet|corrugat|puf|sandwich)\b/, 'PROFILE_SHEET'],
  [/\b(ppgl|colour\s?coat|color\s?coat|pre-?paint|prepaint)\b/, 'PPGL_COIL'],
  [/\b(galvalume|bare\s+galvalume)\b/, 'GALVALUME_COIL'],
  [/\b(hr\s?coil|hot\s?roll)/, 'HR_COIL'],
  [/\b(cr\s?coil|cold\s?roll|shutter\s?patti|slat)/, 'CR_COIL'],
  [/\b(gi\s?sheet|galvani[sz]|plain\s?ridge|binding\s?wire)\b/, 'GI_SHEET'],
  [/\b(angle|channel|ismb|i-?beam|h-?beam|beam|joist|structural|ms\s?pipe|square\s?bar|round\s?bar)\b/, 'ANGLE_CHANNEL'],
];

const GRADE_PATTERNS = [
  /\bis\s?-?\s?\d{3,5}(?:\s?-?\s?(?:e|fe)\s?\d{3}[a-z]{0,2})?/,
  /\bfe\s?-?\s?\d{3}[a-z]{0,2}/,
  /\be\s?-?\s?\d{3}[a-z]{0,2}/,
];

/** "0.50mm" / "12 mm" / "12mm" / "0.50" — a gauge. */
const SIZE_MM = /(\d+(?:\.\d+)?)\s*mm\b/;
/** Bare decimals such as "0.50" read as a sheet thickness. */
const BARE_DECIMAL = /\b(0?\.\d{2})\b/;
const QUANTITY_TONS = /(\d+(?:\.\d+)?)\s*(mt|m\.t|tons?|tonnes?|t)\b/;
const QUANTITY_KG = /(\d+(?:\.\d+)?)\s*(kg|kgs|kilo)\b/;
const QUANTITY_PIECES = /(\d+)\s*(nos?|pieces?|pcs?|sheets?|bars?|lengths?)\b/;

const STOPWORDS = new Set([
  'for', 'and', 'the', 'with', 'near', 'at', 'in', 'of', 'to', 'need', 'want',
  'require', 'requirement', 'buy', 'purchase', 'please', 'mt', 'kg', 'mm', 'nos',
]);

function normalise(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function parseRequirement(text: string): ParsedRequirement {
  const raw = text.trim();
  const t = normalise(raw);
  const parsed: ParsedRequirement = { raw, sizeIsDiameter: false, keywords: [] };

  for (const [re, category] of CATEGORY_SYNONYMS) {
    if (re.test(t)) {
      parsed.category = category;
      break;
    }
  }

  for (const re of GRADE_PATTERNS) {
    const m = t.match(re);
    if (m) {
      parsed.grade = m[0].toUpperCase().replace(/\s+/g, ' ').replace(/\s?-\s?/, ' ');
      break;
    }
  }

  const sizeMm = t.match(SIZE_MM);
  if (sizeMm) {
    parsed.sizeMm = parseFloat(sizeMm[1]);
  } else {
    const bare = t.match(BARE_DECIMAL);
    if (bare) parsed.sizeMm = parseFloat(bare[1]);
    else {
      // A bare integer near "tmt/bar/pipe" is a diameter.
      const near = t.match(/\b(\d{1,3})\s*(?:mm)?\b/);
      if (near && /\b(tmt|bar|pipe|rod|rebar)\b/.test(t)) parsed.sizeMm = parseFloat(near[1]);
    }
  }

  parsed.sizeIsDiameter =
    parsed.category === 'TMT_BAR' ||
    parsed.category === 'ANGLE_CHANNEL' ||
    /\b(tmt|bar|pipe|rod|rebar|angle)\b/.test(t);

  const tons = t.match(QUANTITY_TONS);
  if (tons) parsed.quantityTons = parseFloat(tons[1]);
  const kg = t.match(QUANTITY_KG);
  if (kg) parsed.quantityKg = parseFloat(kg[1]);
  const pieces = t.match(QUANTITY_PIECES);
  if (pieces) parsed.quantityPieces = parseInt(pieces[1], 10);

  for (const hub of HUBS) {
    const needle = hub === 'Burrabazar' ? 'burrabazar' : hub.toLowerCase();
    if (t.includes(needle)) {
      parsed.location = hub === 'Burrabazar' ? 'Kolkata' : hub;
      break;
    }
  }
  if (!parsed.location && /\bcalcutta\b/.test(t)) parsed.location = 'Kolkata';

  parsed.keywords = Array.from(
    new Set(
      t
        .split(/[^a-z0-9.]+/)
        .filter((w) => w.length > 2 && !STOPWORDS.has(w) && !/^\d+(?:\.\d+)?$/.test(w))
    )
  );

  return parsed;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function scoreProduct(parsed: ParsedRequirement, product: SteelProduct): MatchedProduct {
  const reasons: string[] = [];
  let score = 0;

  if (parsed.category) {
    if (product.category === parsed.category) {
      score += 40;
      reasons.push(`Category matches your ${parsed.category.replace(/_/g, ' ').toLowerCase()} requirement.`);
    } else {
      return { product, score: 0, reasons: [] };
    }
  }

  if (parsed.sizeMm && product.thicknessMm > 0) {
    const diff = Math.abs(product.thicknessMm - parsed.sizeMm);
    const label = parsed.sizeIsDiameter ? 'Diameter' : 'Thickness';
    if (diff <= 0.02) {
      score += 25;
      reasons.push(`${label} ${product.thicknessMm} mm is an exact match.`);
    } else if (product.thicknessMm > 0 && diff / Math.max(product.thicknessMm, parsed.sizeMm) <= 0.2) {
      score += 12;
      reasons.push(`${label} ${product.thicknessMm} mm is the closest available gauge.`);
    } else {
      reasons.push(`${label} listed at ${product.thicknessMm} mm (you asked ${parsed.sizeMm} mm).`);
    }
  }

  if (parsed.grade && product.grade) {
    const g = parsed.grade.toLowerCase().replace(/\s/g, '');
    const pg = product.grade.toLowerCase().replace(/\s/g, '');
    if (pg.includes(g) || g.includes(pg)) {
      score += 15;
      reasons.push(`Grade ${product.grade} matches ${parsed.grade}.`);
    }
  }

  const haystack = `${product.name} ${product.brand ?? ''} ${product.millName ?? ''} ${product.grade ?? ''} ${product.description ?? ''}`.toLowerCase();
  const hits = parsed.keywords.filter((k) => haystack.includes(k));
  if (hits.length) {
    score += Math.min(10, hits.length * 4);
    reasons.push(`Spec text mentions ${hits.slice(0, 3).join(', ')}.`);
  }

  if (parsed.location && product.city) {
    if (product.city.toLowerCase() === parsed.location.toLowerCase()) {
      score += 10;
      reasons.push(`Dispatch city is ${product.city} — near your ${parsed.location} hub.`);
    }
  }

  if (product.isInStock) {
    score += 3;
    reasons.push('Listed in stock at the desk.');
  }
  if (product.isVerified) {
    score += 2;
    reasons.push('Verified listing (scope per desk).');
  }

  return { product, score: Math.min(100, score), reasons };
}

export function matchProducts(text: string, products: SteelProduct[], limit = 6): MatchResult {
  const parsed = parseRequirement(text);
  const matches = products
    .map((p) => scoreProduct(parsed, p))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || b.product.inventoryTons - a.product.inventoryTons)
    .slice(0, limit);
  return { parsed, matches };
}

export interface WeightTile {
  label: string;
  value: string;
}

export interface WeightConversion {
  tiles: WeightTile[];
  note: string;
}

/**
 * Theoretical weight conversion for a matched product, from `steelCalculator`.
 * Rounds like the trade's own weight tables; explicitly "theoretical".
 */
export function weightConversion(parsed: ParsedRequirement, product: SteelProduct): WeightConversion | null {
  const tiles: WeightTile[] = [];

  // Round bar / TMT — kg/m = d² / 162.2
  if (parsed.sizeIsDiameter && parsed.sizeMm) {
    const kgPerM = round1((parsed.sizeMm * parsed.sizeMm) / ROUND_BAR_DIVISOR);
    tiles.push({ label: 'Section weight', value: `${(parsed.sizeMm ** 2 / ROUND_BAR_DIVISOR).toFixed(3)} kg/m` });
    if (product.lengthMm) {
      const perPiece = round1(kgPerM * (product.lengthMm / 1000));
      tiles.push({ label: `Per ${product.lengthMm / 1000} m bar`, value: `${perPiece} kg` });
      if (parsed.quantityTons) {
        const bars = Math.round((parsed.quantityTons * 1000) / perPiece);
        tiles.push({ label: `${parsed.quantityTons} MT`, value: `≈ ${bars.toLocaleString('en-IN')} bars` });
      }
    }
    return { tiles, note: 'Theoretical weight — density 7.85 g/cm³, confirm with MTC.' };
  }

  // Flat sheet / plate — kg = t × w × l × 7.85e-6
  if (product.thicknessMm > 0 && product.widthMm > 0 && product.lengthMm) {
    const kg = product.thicknessMm * product.widthMm * product.lengthMm * (STEEL_DENSITY / 1_000_000);
    const perSheet = round1(kg);
    tiles.push({ label: 'Per sheet', value: `${perSheet} kg` });
    if (parsed.quantityTons) {
      const sheets = Math.round((parsed.quantityTons * 1000) / perSheet);
      tiles.push({ label: `${parsed.quantityTons} MT`, value: `≈ ${sheets.toLocaleString('en-IN')} sheets` });
    } else if (parsed.quantityPieces) {
      const totalTons = (perSheet * parsed.quantityPieces) / 1000;
      tiles.push({
        label: `${parsed.quantityPieces.toLocaleString('en-IN')} sheets`,
        value: `≈ ${totalTons.toFixed(2)} MT`,
      });
    }
    return { tiles, note: 'Theoretical weight — density 7.85 g/cm³, confirm before order.' };
  }

  if (parsed.quantityTons) {
    tiles.push({ label: 'Quantity', value: `${parsed.quantityTons} MT` });
    return { tiles, note: 'Indicative — the desk confirms weight and rate before order.' };
  }

  return tiles.length ? { tiles, note: 'Indicative only.' } : null;
}

/** Freight band for a distance, surfaced as an indicative line only. */
export function indicativeFreightLine(distanceKm: number): string {
  return `Indicative freight ≈ ₹${estimateFreightPerTon(distanceKm).toLocaleString('en-IN')}/MT (${distanceKm} km band) — confirm on call.`;
}
