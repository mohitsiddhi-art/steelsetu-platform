import type { SteelProduct } from '@/types/steel';

/**
 * Storefront display rules for a catalogue row — badge wording and the unit a
 * number is quoted in.
 *
 * Both exist because the earlier versions read the wrong thing: the badge was
 * inferred from substrings of the product *name*, so any row with "Sheet" in it
 * was advertised as "AZ-150 Color Coated Profile"; and the rate was printed as
 * `price_per_ton_inr` followed by `uom`, so a per-tonne figure was labelled
 * `/PCS`. Everything here reads the **row** (`category`, `coating`, `colour`,
 * `grade`, `specifications`, `uom`, `priceBasis`) so the label cannot drift from
 * the data.
 *
 * Pure and dependency-free, so it can be exercised directly by a fixture
 * harness.
 */

export interface ProductBadge {
  /** The wording shown on the card. */
  text: string;
  /** Tailwind classes for the badge strip. */
  tone: string;
}

const TONE = {
  zincGalv: 'bg-emerald-950/80 border-emerald-800/80 text-emerald-300',
  azColour: 'bg-purple-950/80 border-purple-800/80 text-purple-300',
  azBare: 'bg-cyan-950/80 border-cyan-800/80 text-cyan-300',
  tmt: 'bg-amber-950/80 border-amber-800/80 text-amber-300',
  structural: 'bg-slate-800 border-slate-700 text-slate-200',
  mill: 'bg-blue-950/80 border-blue-800/80 text-blue-300',
} as const;

/** A specification value as a string, or '' when absent. */
function specOf(product: SteelProduct, key: string): string {
  const value = product.specifications?.[key];
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
}

/** `'120GSM'` → `'120 GSM'`; null for anything that is not a zinc mass. */
function zincMass(coating: string): string | null {
  const match = /^(\d{1,4})GSM$/i.exec(coating.trim());
  return match ? `${match[1]} GSM` : null;
}

/**
 * The badge for a product, derived from the row.
 *
 * Coating chemistry drives it: an Al-Zn product (AZ70/AZ150) is only called
 * "Colour Coated" when `surface_finish` actually says so; a pure-zinc galvanised
 * sheet is labelled by its GSM mass; HR/CR/structural/TMT rows are labelled by
 * category and grade. Never by the product name.
 */
export function productBadge(product: SteelProduct): ProductBadge {
  const coating = (product.coating ?? 'NONE').trim().toUpperCase();
  const finish = specOf(product, 'surface_finish');
  const grade = (product.grade ?? '').toLowerCase();
  const category = product.category;

  // Accessories first: a ridge, a gasket or a PUF panel is not a coated coil or
  // sheet, whatever coating code the fixture happens to carry. Checking this
  // before the coating branches keeps a fastener from being advertised as an
  // "AZ-150 Al-Zn Coated Profile".
  if (category === 'ROOFING_ACCESSORY') {
    return { text: 'Roofing Accessory & Fastener', tone: TONE.mill };
  }

  // Insulated sandwich panels (PUR/PIR cored) — the row's grade says what it is,
  // so it is never badged by a coating code: there is no coated steel surface to
  // claim here.
  if (/pur|pir|sandwich|insulat/i.test(grade) || /pur|pir|sandwich|insulat/i.test(finish)) {
    return { text: 'Insulated Sandwich Panel', tone: TONE.mill };
  }

  // Reinforcement bar — the grade carries the Fe number.
  if (category === 'TMT_BAR') {
    if (/fe\s*550/i.test(grade)) return { text: 'Fe 550D Ribbed Rebar', tone: TONE.tmt };
    if (/fe\s*500/i.test(grade)) return { text: 'Fe 500D Ribbed Rebar', tone: TONE.tmt };
    return { text: 'TMT Reinforcement Bar', tone: TONE.tmt };
  }

  // Structural sections — mill-scale angle / channel / square bar.
  if (category === 'ANGLE_CHANNEL') {
    return /is\s*2062/i.test(grade)
      ? { text: 'IS 2062 Structural Grade', tone: TONE.structural }
      : { text: 'Structural Steel Section', tone: TONE.structural };
  }

  // Al-Zn coated (AZ70 / AZ150) — colour-coated only when the finish says so.
  if (coating === 'AZ70' || coating === 'AZ150') {
    const az = coating === 'AZ150' ? 'AZ-150' : 'AZ-70';
    const family = category === 'PPGL_COIL' || category === 'GALVALUME_COIL' ? 'Coil' : 'Profile';
    const isColourCoated = /colour\s*coated/i.test(finish);
    const isBareGalvalume = /galvalume/i.test(finish) || /galvalume/i.test(product.colour ?? '');

    if (isColourCoated) return { text: `${az} Colour Coated ${family}`, tone: TONE.azColour };
    if (isBareGalvalume) return { text: `${az} Bare Galvalume ${family}`, tone: TONE.azBare };
    return { text: `${az} Al-Zn Coated ${family}`, tone: TONE.azBare };
  }

  // Pure-zinc galvanised (80 / 120 / 275 g/m²) — labelled by its mass.
  const mass = zincMass(coating);
  if (mass) {
    return {
      text: category === 'PROFILE_SHEET' ? `${mass} Zinc Galvanised Profile` : `${mass} Zinc Galvanised`,
      tone: TONE.zincGalv,
    };
  }

  if (category === 'HR_COIL') {
    return /is\s*2062/i.test(grade)
      ? { text: 'IS 2062 HR Coil', tone: TONE.mill }
      : { text: 'HR Mill-Edge Coil', tone: TONE.mill };
  }

  if (category === 'CR_COIL') return { text: 'CR Bright Annealed', tone: TONE.mill };

  // A row that matched no coating or grade branch is a mill reference, not a
  // certified product. The old fallback stamped every such row "ISI Certified
  // Mill Stock" — a status label the row's own columns never carried.
  return { text: 'Mill Stock', tone: TONE.mill };
}

/**
 * True when the row's price and its tonnage fields are quoted **per tonne**.
 *
 * Rows read from the `products` table are (`catalogService.toProduct` sets
 * `priceBasis: 'MT'`): `price_per_ton_inr`, `inventory_tons` and
 * `minimum_order_tons` are all tonnage. The hand-written `MOCK_PRODUCTS`
 * accessories are priced per dispatch unit instead and leave `priceBasis`
 * unset, so they keep their `/Box`, `/Pc`, `/Kg` labels.
 */
export function isTonnagePriced(product: SteelProduct): boolean {
  return (product.priceBasis ?? 'unit') === 'MT';
}

/**
 * The unit a price or a stocked quantity is quoted in. This is what belongs
 * next to the rate — `'MT'` for a tonnage row (never the dispatch unit, which
 * would read as "₹74,200/PCS" for a per-tonne rate), otherwise the product's own
 * `uom`.
 */
export function unitLabel(product: SteelProduct): string {
  if (isTonnagePriced(product)) return 'MT';
  return product.uom?.trim() || 'MT';
}

/**
 * The dispatch unit — how the material is actually counted out, e.g. `PCS` for
 * sheets and bars, `Box` for fasteners. Shown as its own spec line, separately
 * from the rate.
 */
export function dispatchUnit(product: SteelProduct): string | null {
  return product.uom?.trim() || null;
}
