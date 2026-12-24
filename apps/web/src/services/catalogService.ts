import { supabase } from '@/lib/supabase';
import {
  CatalogFacets,
  CatalogFilters,
  CatalogSort,
  CatalogStats,
  ProductResearch,
  ProductSpecifications,
  SteelCategory,
  SteelCategoryMeta,
  SteelProduct,
} from '@/types/steel';
import { Database, Json } from '@/types/supabase';

/**
 * Catalogue data access.
 *
 * The live database is Supabase Postgres with a flat, snake_case `products`
 * table (see packages/database/migrations/README.md). This module maps those
 * rows onto the app's `SteelProduct` type and applies catalogue filters.
 * Includes MOCK_PRODUCTS fallback so roofing accessories & fasteners are
 * immediately available offline or prior to full database seeding.
 */

export const CATEGORY_LABELS: Record<SteelCategory, string> = {
  PROFILE_SHEET: 'Profile / Roofing Sheets',
  GI_SHEET: 'GI Sheets',
  PPGL_COIL: 'PPGL Coils',
  GALVALUME_COIL: 'Galvalume Coils',
  HR_COIL: 'HR Coils',
  CR_COIL: 'CR Coils',
  TMT_BAR: 'TMT Bars',
  ANGLE_CHANNEL: 'Angles & Channels',
  ROOFING_ACCESSORY: 'Roofing Accessories & Fasteners',
  PLATE: 'Plates (Chequered / SS / Aluminium)',
  DAYLIGHT_SHEET: 'Daylight & Plastic Sheets',
  INSULATED_PANEL: 'Insulated Panels (PUF / PIR)',
  METAL_CRAFT: 'Metal Craft & Fabrication',
  WIRE_ROD: 'Wire Rods & Binding Wire',
  PIPE_TUBE: 'MS / GI Pipes & Tubes',
  PEB_SYSTEMS: 'PEB & Mezzanine Systems',
  SOLAR_STRUCTURE: 'Solar Mounting Structures',
  HIGHWAY_SAFETY: 'Highway Safety Steel',
  SCAFFOLDING: 'Scaffolding & Shuttering',
  FENCING: 'Fencing & Wire Mesh',
  PIG_IRON: 'Pig Iron & Billets',
};

const CATEGORY_ORDER: SteelCategory[] = [
  'PROFILE_SHEET',
  'GI_SHEET',
  'PPGL_COIL',
  'GALVALUME_COIL',
  'HR_COIL',
  'CR_COIL',
  'TMT_BAR',
  'ANGLE_CHANNEL',
  'ROOFING_ACCESSORY',
  'PLATE',
  'DAYLIGHT_SHEET',
  'INSULATED_PANEL',
  'WIRE_ROD',
  'PIPE_TUBE',
  'PEB_SYSTEMS',
  'SOLAR_STRUCTURE',
  'HIGHWAY_SAFETY',
  'SCAFFOLDING',
  'FENCING',
  'PIG_IRON',
  'METAL_CRAFT',
];

const MOCK_PRODUCTS: SteelProduct[] = [
  // 1. Mount SDS Screws 12x55
  {
    id: 'acc-mount-sds-12x55',
    sku: 'ACC-MOUNT-SDS-12x55',
    name: 'Mount Self-Drilling Screws (SDS) 12x55mm with EPDM Washer',
    category: 'ROOFING_ACCESSORY',
    thicknessMm: 5.5,
    widthMm: 12,
    lengthMm: 55,
    coating: 'CUSTOM',
    pricePerTonInr: 1420,
    minimumOrderTons: 1,
    inventoryTons: 600,
    isInStock: true,
    brand: 'Mount',
    millName: 'Mount Fasteners & Hardware',
    grade: 'Class 3 Anti-Corrosion',
    hsnCode: '7318.14',
    description: 'Mount Self-Drilling Screws (SDS) 12x55mm with EPDM Washer — Box of 1,000 pcs for secure roofing sheet installation.',
    uom: 'Box',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  // 2. Mount SDS Screws 12x25
  {
    id: 'acc-mount-sds-12x25',
    sku: 'ACC-MOUNT-SDS-12x25',
    name: 'Mount Self-Drilling Screws (SDS) 12x25mm for Stitching',
    category: 'ROOFING_ACCESSORY',
    thicknessMm: 5.5,
    widthMm: 12,
    lengthMm: 25,
    coating: 'CUSTOM',
    pricePerTonInr: 1180,
    minimumOrderTons: 1,
    inventoryTons: 750,
    isInStock: true,
    brand: 'Mount',
    millName: 'Mount Fasteners & Hardware',
    grade: 'Class 3 Anti-Corrosion',
    hsnCode: '7318.14',
    description: 'Mount Self-Drilling Screws (SDS) 12x25mm for lap stitching and accessory fastening — Box of 1,000 pcs.',
    uom: 'Box',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  // 3. PPGL Plain Ridge Flashing
  {
    id: 'acc-ppgl-ridge-050',
    sku: 'ACC-PPGL-RIDGE-050',
    name: 'PPGL Plain Ridge Flashing (0.50mm / 8ft length)',
    category: 'ROOFING_ACCESSORY',
    thicknessMm: 0.5,
    widthMm: 300,
    lengthMm: 2440,
    coating: 'AZ150',
    pricePerTonInr: 320,
    minimumOrderTons: 10,
    inventoryTons: 350,
    isInStock: true,
    brand: 'Tata Steel / JSW',
    millName: 'Tata Steel Kalinganagar',
    grade: 'IS 277',
    hsnCode: '7210.41',
    description: 'PPGL Plain Ridge Flashing (0.50mm / 8ft length) color matched for apex roof sealing.',
    uom: 'Pc',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  // 4. GI Plain Ridge
  {
    id: 'acc-gi-plain-ridge',
    sku: 'ACC-GI-PLAIN-RIDGE',
    name: 'Galvanized (GI) Plain Ridge (0.45mm / 8ft length)',
    category: 'ROOFING_ACCESSORY',
    thicknessMm: 0.45,
    widthMm: 300,
    lengthMm: 2440,
    coating: '120GSM',
    pricePerTonInr: 260,
    minimumOrderTons: 10,
    inventoryTons: 400,
    isInStock: true,
    brand: 'Local Mandi Rolling',
    millName: 'Burrabazar Local Rolling',
    grade: 'IS 277',
    hsnCode: '7210.41',
    description: 'Galvanized (GI) Plain Ridge (0.45mm / 8ft length) economical ridge capping.',
    uom: 'Pc',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  // 5. PPGL Rainwater Donga / Valley Gutter
  {
    id: 'acc-ppgl-donga-gutter',
    sku: 'ACC-PPGL-DONGA-VALLEY',
    name: 'PPGL Rainwater Donga / Valley Gutter (Custom Girth / 0.50mm)',
    category: 'ROOFING_ACCESSORY',
    thicknessMm: 0.5,
    widthMm: 450,
    lengthMm: 3000,
    coating: 'AZ150',
    pricePerTonInr: 410,
    minimumOrderTons: 5,
    inventoryTons: 280,
    isInStock: true,
    brand: 'Singhi Fabricators',
    millName: 'Singhi Sheet Metal Works',
    grade: 'IS 277',
    hsnCode: '7210.41',
    description: 'PPGL Rainwater Donga / Valley Gutter (Custom Girth / 0.50mm) for industrial drainage.',
    uom: 'Pc',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  // 6. PPGL Corner / Gable Flashing
  {
    id: 'acc-ppgl-corner-gable',
    sku: 'ACC-PPGL-CORNER-GABLE',
    name: 'PPGL Corner / Gable Flashing (8ft length)',
    category: 'ROOFING_ACCESSORY',
    thicknessMm: 0.5,
    widthMm: 300,
    lengthMm: 2440,
    coating: 'AZ150',
    pricePerTonInr: 290,
    minimumOrderTons: 5,
    inventoryTons: 220,
    isInStock: true,
    brand: 'Singhi Fabricators',
    millName: 'Singhi Sheet Metal Works',
    grade: 'IS 277',
    hsnCode: '7210.41',
    description: 'PPGL Corner / Gable Flashing (8ft length) for clean building side termination.',
    uom: 'Pc',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  // 7. FRP Corrugated Daylight Sheet
  {
    id: 'acc-frp-daylight',
    sku: 'ACC-FRP-CORR-DAYLIGHT',
    name: 'FRP Corrugated Daylight Profile Sheet (1.5mm UV Coated)',
    category: 'ROOFING_ACCESSORY',
    thicknessMm: 1.5,
    widthMm: 1060,
    lengthMm: 3000,
    coating: 'NONE',
    pricePerTonInr: 165,
    minimumOrderTons: 5,
    inventoryTons: 180,
    isInStock: true,
    brand: 'FibreTech',
    millName: 'FibreTech Polymers',
    grade: 'UV Stabilized FRP',
    hsnCode: '3921.90',
    description: 'FRP Corrugated Daylight Profile Sheet (1.5mm UV Coated) for translucent roof lighting.',
    uom: 'Running Ft',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  // 8. Polycarbonate Multiwall / Profile Sheet
  {
    id: 'acc-poly-multiwall',
    sku: 'ACC-POLY-MULTIWALL-20',
    name: 'Polycarbonate Multiwall / Profile Sheet (2.0mm Clear Embossed)',
    category: 'ROOFING_ACCESSORY',
    thicknessMm: 2.0,
    widthMm: 1220,
    lengthMm: 3660,
    coating: 'NONE',
    pricePerTonInr: 880,
    minimumOrderTons: 3,
    inventoryTons: 140,
    isInStock: true,
    brand: 'Palram',
    millName: 'Polycarb Extrusion Works',
    grade: 'Clear Embossed UV Protected',
    hsnCode: '3920.61',
    description: 'Polycarbonate Multiwall / Profile Sheet (2.0mm Clear Embossed) with superior impact resistance.',
    uom: 'Running Ft',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  // 9. PUF Insulated Roofing Panel
  {
    id: 'prod-puf-panel',
    sku: 'PROD-PUF-ROOF-PANEL',
    name: 'PUF Insulated Roofing Panel / Sandwich Sheet (30mm/50mm Core)',
    category: 'PROFILE_SHEET',
    thicknessMm: 50,
    widthMm: 1000,
    lengthMm: 6000,
    // A PUR/PIR insulated panel has no AZ-150 steel surface to declare; the
    // coating code was asserting one and the badge then repeated the claim.
    coating: 'NONE',
    pricePerTonInr: 1150,
    minimumOrderTons: 5,
    inventoryTons: 110,
    isInStock: true,
    brand: 'Jindal Mectec',
    millName: 'Jindal Mectec Sandwich Panels',
    grade: 'PUR / PIR 40kg/m3',
    hsnCode: '7308.90',
    description: 'PUF Insulated Roofing Panel / Sandwich Sheet (30mm/50mm Core) for thermal insulation in PEB warehouses.',
    uom: 'Sq Mtr',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  // 10. Industrial Rolling Shutter Patti / Slats
  {
    id: 'prod-shutter-patti',
    sku: 'CR-SHUTTER-PATTI-18G',
    name: 'Industrial Rolling Shutter Patti / Slats (18G / 20G Cold Rolled)',
    category: 'CR_COIL',
    thicknessMm: 1.2,
    widthMm: 75,
    lengthMm: 3000,
    coating: 'NONE',
    pricePerTonInr: 68,
    minimumOrderTons: 2,
    inventoryTons: 320,
    isInStock: true,
    brand: 'Burrabazar Local Rolling',
    millName: 'Burrabazar Shutter Mills',
    grade: 'IS 513 CR',
    hsnCode: '7308.30',
    description: 'Industrial Rolling Shutter Patti / Slats (18G / 20G Cold Rolled) for commercial storefronts.',
    uom: 'Kg',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  // 11. 24-Inch Wind Turbo Ventilator
  {
    id: 'acc-turbo-vent-24',
    sku: 'ACC-TURBO-VENT-24',
    name: '24-Inch Wind Turbo Ventilator with Aluminum Base',
    category: 'ROOFING_ACCESSORY',
    thicknessMm: 1.2,
    widthMm: 600,
    lengthMm: 600,
    coating: 'CUSTOM',
    pricePerTonInr: 3850,
    minimumOrderTons: 2,
    inventoryTons: 95,
    isInStock: true,
    brand: 'Aeroflow',
    millName: 'Ventilation Dynamics',
    grade: 'Aluminum / Stainless Bearings',
    hsnCode: '8414.59',
    description: '24-Inch Wind Turbo Ventilator with Aluminum Base. Zero electricity roof ventilation.',
    uom: 'Unit',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  // 12. Galvanized GI Binding Wire
  {
    id: 'acc-gi-binding-wire',
    sku: 'ACC-GI-BINDING-WIRE',
    name: 'Galvanized GI Binding Wire (20G Soft Annealed)',
    category: 'ROOFING_ACCESSORY',
    thicknessMm: 1.2,
    widthMm: 0,
    lengthMm: 0,
    coating: '120GSM',
    pricePerTonInr: 74,
    minimumOrderTons: 25,
    inventoryTons: 450,
    isInStock: true,
    brand: 'Tata Wiron',
    millName: 'Tata Steel Wire Division',
    grade: 'Soft Annealed',
    hsnCode: '7217.20',
    description: 'Galvanized GI Binding Wire (20G Soft Annealed, 25kg bundles) for rebar tying.',
    uom: 'Kg',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  // Standard profile sheet
  {
    id: 'prod-ppgl-050-blu',
    sku: 'PPGL-050-AZ150-BLU',
    name: 'PPGL Profile Sheet 0.50mm AZ150 (Castle Blue)',
    category: 'PROFILE_SHEET',
    thicknessMm: 0.5,
    widthMm: 1060,
    lengthMm: 3660,
    coating: 'AZ150',
    pricePerTonInr: 78500,
    minimumOrderTons: 2.5,
    inventoryTons: 45,
    isInStock: true,
    brand: 'Tata Steel',
    millName: 'Tata Steel Kalinganagar',
    grade: 'IS 277',
    hsnCode: '7210.41',
    description: 'Pre-painted galvalume profiled roofing sheet in Castle Blue.',
    uom: 'MT',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  },
  {
    id: 'prod-tmt-012',
    sku: 'TMT-012-FE500D',
    name: 'TMT Bar 12mm IS 1786 Fe500D',
    category: 'TMT_BAR',
    thicknessMm: 12,
    widthMm: 12,
    lengthMm: 12000,
    coating: 'NONE',
    pricePerTonInr: 59000,
    minimumOrderTons: 10,
    inventoryTons: 165,
    isInStock: true,
    brand: 'Tata Steel',
    millName: 'Tata Steel Jamshedpur',
    grade: 'IS 1786 Fe500D',
    hsnCode: '7214.20',
    description: 'High-strength TMT reinforcement bar with ductility class D.',
    uom: 'MT',
    city: 'Kolkata',
    supplierName: 'Singhi Enterprises — Burrabazar',
    isFeatured: true,
    isVerified: true,
  }
];

type ProductRow = Database['public']['Tables']['products']['Row'];

/**
 * `slug` and `research` arrive with migration 027, which is newer than the
 * generated `Database` types — so they are declared here rather than by
 * regenerating (that would sweep in unrelated churn). Delete this intersection
 * the next time `types/supabase.ts` is regenerated.
 */
type ProductRowExt = ProductRow & {
  slug?: string | null;
  research?: Json | null;
};

/** Keeps only a plain object, so a malformed research cell cannot break a page. */
function toResearch(value: Json | null | undefined): ProductResearch | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return value as ProductResearch;
}

const num = (v: number | string | null | undefined, fallback = 0): number => {
  if (v === null || v === undefined || v === '') return fallback;
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
};

function toSpecs(value: Json | null): ProductSpecifications {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: ProductSpecifications = {};
  for (const [key, v] of Object.entries(value)) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      out[key] = v;
    }
  }
  return out;
}

function toProduct(row: ProductRowExt): SteelProduct {
  const specs = toSpecs(row.specifications);
  const yieldStrength = specs.yield_strength_mpa;

  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category as SteelCategory,
    thicknessMm: num(row.thickness_mm),
    widthMm: num(row.width_mm),
    lengthMm: row.length_mm === null || row.length_mm === undefined ? undefined : num(row.length_mm),
    coating: (row.coating ?? 'NONE') as SteelProduct['coating'],
    yieldStrengthMpa:
      typeof yieldStrength === 'number' ? yieldStrength : undefined,
    pricePerTonInr: num(row.price_per_ton_inr),
    minimumOrderTons:
      row.minimum_order_tons === null || row.minimum_order_tons === undefined
        ? undefined
        : num(row.minimum_order_tons),
    inventoryTons: num(row.inventory_tons),
    isInStock: row.is_in_stock ?? num(row.inventory_tons) > 0,
    brand: row.brand ?? undefined,
    millName: row.mill_name ?? undefined,
    grade: row.grade ?? undefined,
    hsnCode: row.hsn_code ?? undefined,
    description: row.description ?? undefined,
    imageUrl: row.image_url ?? undefined,
    uom: row.uom ?? undefined,
    // How the rate is quoted. `price_basis` is the row's own declaration:
    // `'MT'` (per tonne — the default, and what all 71 pre-existing rows carry)
    // or `'unit'` (per the row's own `uom`, e.g. /Box, /Pc, /Kg). Falling back
    // to `'MT'` keeps every row that predates the column exactly as it was.
    //
    // Deriving this from `uom` instead would be wrong: 25 existing rows carry
    // `uom = 'PCS'` (MS angles/channels, GI sheets, TMT, PPGL) and are
    // deliberately tonnage-priced with `PCS` only as the dispatch unit.
    priceBasis: row.price_basis === 'unit' ? 'unit' : 'MT',
    specifications: specs,
    stockUpdatedAt: row.stock_updated_at ?? undefined,
    brandId: row.brand_id ?? undefined,
    slug: row.slug ?? undefined,
    isActive: row.is_active ?? true,
    mergedIntoSku: row.merged_into_sku ?? undefined,
    research: toResearch(row.research),
    // A null price/stock is a real state for the master-catalogue items (the
    // source publishes no rate), so it is flagged rather than flattened to 0.
    rateOnRequest:
      row.price_per_ton_inr === null || row.price_per_ton_inr === undefined,
    stockOnRequest:
      row.inventory_tons === null || row.inventory_tons === undefined,
    city: row.city ?? undefined,
    supplierName: row.supplier_name ?? undefined,
    colour: row.colour ?? undefined,
    isFeatured: row.is_featured,
    isVerified: row.is_verified,
    priceRangeMinPerTonInr:
      row.price_range_min_per_ton_inr === null ||
      row.price_range_min_per_ton_inr === undefined
        ? undefined
        : num(row.price_range_min_per_ton_inr),
    priceRangeMaxPerTonInr:
      row.price_range_max_per_ton_inr === null ||
      row.price_range_max_per_ton_inr === undefined
        ? undefined
        : num(row.price_range_max_per_ton_inr),
    leadTimeDays:
      row.lead_time_days === null || row.lead_time_days === undefined
        ? undefined
        : num(row.lead_time_days),
  };
}

const SEARCH_SYNONYMS: Record<string, string[]> = {
  // What buyers actually type versus what the catalogue spells out.
  gc: ['galvanized corrugated', 'galvanised corrugated', 'g.c.'],
  gi: ['galvanized', 'galvanised'],
  gp: ['galvanized plain', 'galvanised plain', 'g.p.'],
  ppgl: ['pre-painted', 'pre painted', 'galvalume'],
  ppgi: ['pre-painted', 'pre painted', 'galvanized'],
  gl: ['galvalume'],
  tmt: ['tmt', 'reinforcement'],
  ms: ['mild steel'],
  cr: ['cold rolled'],
  hr: ['hot rolled'],
  ss: ['stainless'],
  gsm: ['gsm', 'zinc'],
};

function comparator(sort: CatalogSort | undefined) {
  // Rate-on-request rows carry no price. Treated as ₹0 they would float to the
  // top of "Rate: Low → High" and read as free, so they always sort last and
  // fall back to name order among themselves.
  const byRate = (dir: 1 | -1) => (a: SteelProduct, b: SteelProduct) => {
    const aPriced = a.pricePerTonInr > 0;
    const bPriced = b.pricePerTonInr > 0;
    if (aPriced !== bPriced) return aPriced ? -1 : 1;
    if (!aPriced) return a.name.localeCompare(b.name);
    return (a.pricePerTonInr - b.pricePerTonInr) * dir;
  };

  switch (sort) {
    case 'price_asc':
      return byRate(1);
    case 'price_desc':
      return byRate(-1);
    case 'stock_desc':
      return (a: SteelProduct, b: SteelProduct) => {
        const aHeld = !a.stockOnRequest;
        const bHeld = !b.stockOnRequest;
        if (aHeld !== bHeld) return aHeld ? -1 : 1;
        return b.inventoryTons - a.inventoryTons;
      };
    case 'name_asc':
      return (a: SteelProduct, b: SteelProduct) => a.name.localeCompare(b.name);
    default:
      return (a: SteelProduct, b: SteelProduct) => a.name.localeCompare(b.name);
  }
}

/**
 * The zinc coating mass a `coating` code declares, in GSM — `"120GSM"` → 120.
 *
 * Returns `undefined` for the Al-Zn codes (`AZ150` / `AZ70`) and for `NONE` /
 * `CUSTOM`, which state no zinc mass. Kept here (rather than reusing the display
 * helper) so the filter never depends on presentation code.
 */
export function coatingZincMass(coating: string | undefined): number | undefined {
  const m = /^(\d{1,4})\s*GSM$/i.exec((coating ?? '').trim());
  return m ? Number(m[1]) : undefined;
}

export async function getProducts(filters: CatalogFilters = {}): Promise<SteelProduct[]> {
  let dbProducts: SteelProduct[] = [];
  // Phase 2 (Option B): only the 25 canonical hubs are listed. The 62 merged
  // SKUs are soft-archived (`is_active = false`), stay in the table, and are
  // reachable through their hub's "Also available in this family" block.
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('is_active', true)
    .limit(500);
  if (!error && data && data.length > 0) {
    dbProducts = data.map(toProduct);
  }

  // The legacy hand-seeded rows below share SKUs with catalogue rows, so a
  // merged SKU could otherwise re-enter the listing through MOCK_PRODUCTS.
  const { data: mergedRows } = await supabase
    .from('products')
    .select('sku')
    .eq('is_active', false)
    .limit(500);
  const mergedSkus = new Set((mergedRows ?? []).map((r) => r.sku));

  const map = new Map<string, SteelProduct>();
  for (const p of MOCK_PRODUCTS) {
    if (mergedSkus.has(p.sku)) continue;
    map.set(p.sku, p);
  }
  for (const p of dbProducts) {
    map.set(p.sku, p);
  }
  const allProducts = Array.from(map.values());

  let filtered = allProducts.filter((p) => {
    if (filters.category && p.category !== filters.category) return false;
    if (filters.brand && p.brand !== filters.brand) return false;
    if (filters.inStockOnly && !p.isInStock) return false;
    if (filters.grade && (p.grade ?? '') !== filters.grade) return false;
    if (filters.city && (p.city ?? '') !== filters.city) return false;
    if (
      filters.thicknessMm !== undefined &&
      Math.abs(p.thicknessMm - filters.thicknessMm) > 0.005
    ) {
      return false;
    }
    if (filters.gsm !== undefined && coatingZincMass(p.coating) !== filters.gsm) return false;
    if (filters.search?.trim()) {
      const terms = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const matchesAll = terms.every((term) => {
        // One haystack: the row's own fields plus the master-catalogue research
        // text and the slug, so a search for "galvanized" or "solar" reaches the
        // 027 rows whose names alone do not carry every keyword.
        const hay = [
          p.name,
          p.sku,
          p.brand ?? '',
          p.category,
          p.grade ?? '',
          p.slug ?? '',
          p.description ?? '',
          typeof p.research?.specs_text === 'string' ? p.research.specs_text : '',
          typeof p.research?.pdf_category === 'string' ? p.research.pdf_category : '',
          typeof p.research?.origin_source === 'string' ? p.research.origin_source : '',
        ]
          .join(' ')
          .toLowerCase();

        if (hay.includes(term)) return true;
        // Buyers type trade abbreviations (GC sheet, GI, PPGL, TMT); expand the
        // common ones rather than missing the match.
        return (SEARCH_SYNONYMS[term] ?? []).some((alt) => hay.includes(alt));
      });
      if (!matchesAll) return false;
    }
    return true;
  });

  return filtered.sort(comparator(filters.sort));
}

export async function getProductById(id: string): Promise<SteelProduct | null> {
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!error && data) {
    return toProduct(data);
  }
  return MOCK_PRODUCTS.find((p) => p.id === id) || null;
}

/**
 * The SKUs merged into a hub — read WITHOUT the `is_active` filter, because an
 * archived row is exactly what this returns.
 *
 * Feeds the hub page's "Also available in this family" block, which is what keeps
 * the live rates on the merged rows visible after they stop being standalone
 * pages (17 of the 62 merged SKUs carry a rate).
 */
export async function getFamilySiblings(hubSku: string): Promise<SteelProduct[]> {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(hubSku)) return [];
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('merged_into_sku', hubSku)
    .order('name', { ascending: true });
  if (error || !data) return [];
  return data.map(toProduct);
}

export async function getProductBySku(sku: string): Promise<SteelProduct | null> {
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('sku', sku)
    .maybeSingle();

  if (!error && data) {
    return toProduct(data);
  }
  return MOCK_PRODUCTS.find((p) => p.sku === sku) || null;
}

/**
 * Resolves `/products/[id]` from a pretty slug (`gc-sheet`), a SKU
 * (`PRD-001`) or the row id — all three in one query, so the UUID links that
 * predate migration 027 keep working alongside the new slug URLs.
 */
export async function getProductBySlugOrId(term: string): Promise<SteelProduct | null> {
  // PostgREST takes an unescaped filter string in `or=`, so the term is
  // restricted to what a slug, SKU or UUID can legally contain instead of
  // being interpolated blindly.
  if (/^[A-Za-z0-9_-]{1,80}$/.test(term)) {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .or(`id.eq.${term},slug.eq.${term},sku.eq.${term}`)
      .limit(1);

    if (!error && data && data.length > 0) return toProduct(data[0]);
  }
  return (
    MOCK_PRODUCTS.find((p) => p.id === term || p.sku === term || p.slug === term) || null
  );
}

export async function getCategories(): Promise<SteelCategoryMeta[]> {
  const all = await getProducts({});
  const buckets = new Map<
    SteelCategory,
    { count: number; priced: number; min: number; max: number; stock: number }
  >();

  for (const p of all) {
    const code = p.category;
    const stock = p.inventoryTons;
    const b = buckets.get(code) ?? { count: 0, priced: 0, min: Infinity, max: -Infinity, stock: 0 };
    b.count += 1;
    // Only rows that actually publish a rate contribute to the rate band. A row
    // whose source publishes no price reaches here as `0`, and folding that zero
    // in made the band read "₹0–₹84,000".
    if (!p.rateOnRequest && p.pricePerTonInr > 0) {
      b.priced += 1;
      b.min = Math.min(b.min, p.pricePerTonInr);
      b.max = Math.max(b.max, p.pricePerTonInr);
    }
    b.stock += stock;
    buckets.set(code, b);
  }

  return CATEGORY_ORDER.filter((code) => buckets.has(code)).map((code) => {
    const b = buckets.get(code)!;
    return {
      code,
      label: CATEGORY_LABELS[code] ?? code,
      productCount: b.count,
      minPricePerTonInr: b.priced > 0 ? b.min : null,
      maxPricePerTonInr: b.priced > 0 ? b.max : null,
      totalStockTons: b.stock,
    };
  });
}

export async function getBrands(): Promise<string[]> {
  const all = await getProducts({});
  const brands = new Set<string>();
  for (const p of all) {
    if (p.brand) brands.add(p.brand);
  }
  return Array.from(brands).sort((a, b) => a.localeCompare(b));
}

/**
 * The option lists behind the grade / thickness / GSM / city facets, each value
 * carrying the number of catalogue rows it would leave.
 *
 * Derived from the same merged catalogue the grid renders, so an option's count
 * is exactly what selecting it returns — and a single `getProducts({})` call
 * feeds all four lists (the page previously fetched the catalogue once per
 * facet helper).
 */
export async function getCatalogFacets(): Promise<CatalogFacets> {
  const all = await getProducts({});

  /** Tally rows by a key, skipping rows where the attribute is absent. */
  const tally = (pick: (p: SteelProduct) => string | undefined) => {
    const counts = new Map<string, number>();
    for (const p of all) {
      const value = pick(p);
      if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return counts;
  };

  const toOptions = (counts: Map<string, number>): CatalogFacets['grades'] =>
    Array.from(counts, ([value, count]) => ({ value, label: value, count }));

  const grades = toOptions(tally((p) => p.grade)).sort((a, b) => a.label.localeCompare(b.label));

  // Thickness: one option per distinct millimetre value, low to high. The label
  // is the plain number so 0.4 reads "0.4 mm" and 50 reads "50 mm".
  const thicknessCounts = new Map<string, number>();
  for (const p of all) {
    // The master-catalogue rows carry no single thickness (the source states a
    // range), so `String(undefined)` would otherwise invent a "0 mm" bucket
    // holding 50 items. Absent means absent.
    if (!p.thicknessMm) continue;
    const value = String(p.thicknessMm);
    thicknessCounts.set(value, (thicknessCounts.get(value) ?? 0) + 1);
  }
  const thicknesses = Array.from(thicknessCounts, ([value, count]) => ({
    value,
    label: `${value} mm`,
    count,
  })).sort((a, b) => Number(a.value) - Number(b.value));

  // GSM: only the codes that actually declare a zinc mass (80GSM / 120GSM here),
  // never the Al-Zn codes.
  const gsm = Array.from(
    tally((p) => {
      const mass = coatingZincMass(p.coating);
      return mass === undefined ? undefined : String(mass);
    }),
    ([value, count]) => ({ value, label: `${value} GSM`, count }),
  ).sort((a, b) => Number(a.value) - Number(b.value));

  const cities = toOptions(tally((p) => p.city)).sort((a, b) => a.label.localeCompare(b.label));

  return { grades, thicknesses, gsm, cities };
}

export async function getCatalogStats(): Promise<CatalogStats> {
  const all = await getProducts({});
  if (all.length === 0) {
    return {
      totalProducts: 0,
      totalStockTons: 0,
      categoryCount: 0,
      brandCount: 0,
      minPricePerTonInr: null,
      maxPricePerTonInr: null,
      averagePricePerTonInr: null,
      pricedProductCount: 0,
    };
  }

  const categories = new Set<string>();
  const brands = new Set<string>();
  let totalStock = 0;
  let priced = 0;
  let min = Infinity;
  let max = -Infinity;
  let weightedSum = 0;
  let weight = 0;

  for (const p of all) {
    categories.add(p.category);
    if (p.brand) brands.add(p.brand);
    totalStock += p.inventoryTons;
    // Unpriced rows are excluded from the band rather than folded in as zeros:
    // they are counted in `totalProducts` but not in `pricedProductCount`.
    if (p.rateOnRequest || !(p.pricePerTonInr > 0)) continue;
    priced += 1;
    min = Math.min(min, p.pricePerTonInr);
    max = Math.max(max, p.pricePerTonInr);
    weightedSum += p.pricePerTonInr * p.inventoryTons;
    weight += p.inventoryTons;
  }

  return {
    totalProducts: all.length,
    totalStockTons: totalStock,
    categoryCount: categories.size,
    brandCount: brands.size,
    minPricePerTonInr: priced > 0 ? min : null,
    maxPricePerTonInr: priced > 0 ? max : null,
    averagePricePerTonInr: weight > 0 ? weightedSum / weight : null,
    pricedProductCount: priced,
  };
}

export async function getFeaturedProducts(limit = 6): Promise<SteelProduct[]> {
  const all = await getProducts({ inStockOnly: true });
  const featured = all.filter((p) => p.isFeatured);
  if (featured.length >= limit) return featured.slice(0, limit);

  const seen = new Set(featured.map((p) => p.id));
  const extras = all.filter((p) => !seen.has(p.id)).slice(0, limit - featured.length);

  return [...featured, ...extras];
}
