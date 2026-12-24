export type SteelCategory =
  | 'GI_SHEET'       // Galvanized Iron
  | 'PPGL_COIL'      // Pre-Painted Galvalume
  | 'HR_COIL'        // Hot Rolled
  | 'CR_COIL'        // Cold Rolled
  | 'PROFILE_SHEET'  // Roofing / Cladding
  | 'GALVALUME_COIL' // Bare Galvalume
  | 'TMT_BAR'        // Reinforcement bars
  | 'ANGLE_CHANNEL'  // Structural sections
  | 'ROOFING_ACCESSORY' // Roofing Accessories & Fasteners
  | 'PLATE'            // Chequered / stainless / aluminium plates
  | 'DAYLIGHT_SHEET'   // FRP, polycarbonate & plastic daylight sheets
  | 'INSULATED_PANEL'  // PUF / PIR insulated panels
  | 'METAL_CRAFT'      // Decorative fabricated steel (jhaler, gates)
  | 'WIRE_ROD'         // Wire rods & binding wire
  | 'PIPE_TUBE'        // MS / GI pipes and tubes
  | 'PEB_SYSTEMS'      // PEB, purlins, decking, LGSF, standing seam
  | 'SOLAR_STRUCTURE'  // Solar mounting structures & torque tubes
  | 'HIGHWAY_SAFETY'   // Crash barriers and highway safety steel
  | 'SCAFFOLDING'      // Couplers, cuplock, props and shuttering
  | 'FENCING'          // Welded mesh, chain link, barbed wire, gabions
  | 'PIG_IRON';        // Pig iron and billets

export type CoatingStandard = 'AZ70' | 'AZ150' | '120GSM' | '275GSM' | '80GSM' | 'NONE' | 'CUSTOM';

/** Free-form catalogue attributes, stored as JSONB on the `products` table. */
export type ProductSpecifications = Record<string, string | number | boolean>;

/**
 * Structured reference block carried on `products.research` for the 50 items
 * seeded from the master product catalogue. Reference-only: nothing here is a
 * Steelsetu certification, and `rate_note` is what governs the displayed rate.
 */
export interface ProductResearch {
  /** The master catalogue's own category text, before mapping to a SteelCategory. */
  pdf_category?: string;
  /** Where the item comes from, e.g. a mill or import source. */
  origin_source?: string;
  /** Demand / trend status recorded in the master catalogue. */
  demand?: string;
  /** Key specs, thickness and grades exactly as the source states them. */
  specs_text?: string;
  /** The trading units the source lists, before canonicalisation. */
  uom_source?: string;
  /** Seed status recorded against the row. */
  seed_status?: string;
  /** Provenance, e.g. "produ.pdf v1.0 (2026-11-22)". */
  source?: string;
  /** Rate wording that must accompany any figure, or its absence. */
  rate_note?: string;
  note?: string;
  [key: string]: unknown;
}

export interface SteelProduct {
  id: string;
  sku: string;
  name: string;
  category: SteelCategory;
  thicknessMm: number;    // e.g., 0.35 - 2.0 mm
  widthMm: number;        // e.g., 900 - 1250 mm
  lengthMm?: number;      // Optional for coils, mandatory for cut sheets
  coating: CoatingStandard;
  yieldStrengthMpa?: number;
  pricePerTonInr: number;
  minimumOrderTons?: number; // absent when the row publishes no MOQ

  /**
   * Catalogue consolidation (migration 037). `false` = this row was merged into
   * another SKU: it is not listed, and its URL 301s to `mergedIntoSku`'s page.
   * Absent on the legacy `MOCK_PRODUCTS` accessories, which are always live.
   */
  isActive?: boolean;
  /** The canonical hub SKU this row was merged into. */
  mergedIntoSku?: string;
  inventoryTons: number;
  isInStock: boolean;

  // --- Catalogue metadata (added 2026-10-20) ---
  brand?: string;
  millName?: string;
  grade?: string;
  hsnCode?: string;
  description?: string;
  imageUrl?: string;
  uom?: string;
  /**
   * What the price and tonnage fields are quoted in. Rows read from the
   * `products` table set `'MT'` (every one of them prices per tonne); the
   * fixture accessories leave it unset and are priced per dispatch unit.
   * Display code must use `unitLabel()` from `lib/productDisplay` rather than
   * printing `uom` beside a rate.
   */
  priceBasis?: 'MT' | 'unit';
  specifications?: ProductSpecifications;
  stockUpdatedAt?: string;

  // --- Platform layer (added 2026-10-21, migration 003) ---
  /** FK to the `brands` directory row. */
  brandId?: string;
  /** URL slug (migration 027). Absent on the pre-2026-11-22 hand-seeded rows. */
  slug?: string;
  /** Structured reference block from the master product catalogue (migration 027). */
  research?: ProductResearch;
  /**
   * True when the row carries no published rate — the master catalogue items
   * have none, so the UI must say "rate on request" instead of printing ₹0.
   */
  rateOnRequest?: boolean;
  /** True when no inventory figure is held, so the UI says "on request". */
  stockOnRequest?: boolean;
  /** Dispatch city, e.g. "Jamshedpur" / "Howrah". */
  city?: string;
  /** The supplier behind this SKU, e.g. "Tata Steel — Jamshedpur Works". */
  supplierName?: string;
  /** Surface colour, e.g. "Grey" / "Bare Galvalume" / "Blue". */
  colour?: string;
  /** True when the SKU is promoted on the homepage showcase. */
  isFeatured?: boolean;
  /** True when the listing has been verified by the Steelsetu desk. */
  isVerified?: boolean;
  /** Low end of the indicative per-ton band, in rupees. */
  priceRangeMinPerTonInr?: number;
  /** High end of the indicative per-ton band, in rupees. */
  priceRangeMaxPerTonInr?: number;
  /** Indicative dispatch lead time, in days. */
  leadTimeDays?: number;
}

/**
 * A product category plus its live catalogue count.
 *
 * `minPricePerTonInr` / `maxPricePerTonInr` are `null` when no row in the
 * category publishes a rate — a null band is the honest answer, not a `0`.
 */
export interface SteelCategoryMeta {
  code: SteelCategory;
  label: string;
  productCount: number;
  minPricePerTonInr: number | null;
  maxPricePerTonInr: number | null;
  totalStockTons: number;
}

export interface TradeInquiry {
  id: string;
  buyerName: string;
  companyName: string;
  gstNumber: string;
  productId: string;
  requestedQuantityTons: number;
  deliveryPincode: string;
  status: 'PENDING' | 'QUOTED' | 'ACCEPTED' | 'FULFILLED' | 'CANCELLED';
  createdAt: string;
}

/** Filters accepted by the /products catalogue page. */
export interface CatalogFilters {
  category?: SteelCategory;
  brand?: string;
  search?: string;
  inStockOnly?: boolean;
  sort?: CatalogSort;
  /** Exact `products.grade`, e.g. "IS 2062 E250". */
  grade?: string;
  /** Exact `products.thickness_mm`, compared with a small float tolerance. */
  thicknessMm?: number;
  /** Zinc coating mass in GSM taken from `products.coating` (`"120GSM"` → 120). */
  gsm?: number;
  /** Exact `products.city` (the dispatch city). */
  city?: string;
}

/** One selectable value in a catalogue facet, with the count it would return. */
export interface CatalogFacetOption {
  /** What goes into the query string. */
  value: string;
  /** What the buyer reads. */
  label: string;
  /** How many catalogue rows this option leaves selected. */
  count: number;
}

/**
 * The option lists behind the grade / thickness / GSM / city facets. Each is
 * derived from the same merged catalogue the grid renders, so an option's
 * `count` is exactly what selecting it returns.
 */
export interface CatalogFacets {
  grades: CatalogFacetOption[];
  thicknesses: CatalogFacetOption[];
  gsm: CatalogFacetOption[];
  cities: CatalogFacetOption[];
}

export type CatalogSort = 'price_asc' | 'price_desc' | 'stock_desc' | 'name_asc';

export interface CatalogStats {
  totalProducts: number;
  totalStockTons: number;
  categoryCount: number;
  brandCount: number;
  /** Lowest published rate across the catalogue; `null` when nothing is priced. */
  minPricePerTonInr: number | null;
  /** Highest published rate across the catalogue; `null` when nothing is priced. */
  maxPricePerTonInr: number | null;
  /**
   * Volume-weighted average rate, computed over the **priced** rows only.
   * `null` when no row publishes a rate. Rows with no rate are excluded from the
   * band entirely rather than folded in as zeros.
   */
  averagePricePerTonInr: number | null;
  /** How many rows the band above was computed from — the coverage count. */
  pricedProductCount: number;
}
