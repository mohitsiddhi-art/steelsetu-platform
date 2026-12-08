/** Display formatting helpers shared across the catalogue UI. */

const INR = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

const INR_PRECISE = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});

/**
 * Measurements keep up to two decimals but drop trailing zeroes.
 * Sheet gauges are fractional (0.47mm, 0.60mm, 1.2mm), so rounding them to
 * whole numbers would misstate the product.
 */
const DECIMAL = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
});

/**
 * What an absent value renders as.
 *
 * A missing figure is the *absence of an answer*, and `0` asserts the opposite —
 * that the answer is known and is nothing. Every formatter below returns this
 * (or `RATE_ON_REQUEST`) rather than a zero, and the services must not flatten a
 * null to `0` on the way here.
 */
export const ABSENT = '—';

/** What a row with no published rate renders as. */
export const RATE_ON_REQUEST = 'On request';

/** Format a rupee amount without decimals — ₹1,45,000. A null renders as `—`. */
export function formatInr(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return ABSENT;
  return `₹${INR.format(Math.round(value))}`;
}

/** Format a rupee amount with paise — ₹1,45,000.00. A null renders as `—`. */
export function formatInrPrecise(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return ABSENT;
  return `₹${INR_PRECISE.format(value)}`;
}

/**
 * A published **rate**, or "On request".
 *
 * This is the formatter for a price a *buyer reads off a listing*. It exists
 * because `formatInr(0)` used to print `₹0` for the master-catalogue rows whose
 * source publishes no rate — one surface (the detail page) honoured the row's
 * own `rateOnRequest` flag while the cards beside it printed a zero. Pass the
 * row's flag; a non-positive or missing value is treated as "no rate published".
 *
 * Not for arithmetic results: a calculator's `0` freight is a real zero. Those
 * callers keep using `formatInr`.
 */
export function formatRate(
  value: number | null | undefined,
  onRequest = false
): string {
  if (onRequest) return RATE_ON_REQUEST;
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return RATE_ON_REQUEST;
  }
  return formatInr(value);
}

/**
 * Format a metric ton quantity, trimming trailing zeroes — 45 / 82.5.
 *
 * Sub-tonne figures keep more decimals: a single 12 m bar weighs 0.0107 MT,
 * and rounding that to one decimal would print a flat "0.0".
 *
 * A tonnage of `0` is a real quantity (nothing in stock), so it is *not*
 * replaced by the absent marker.
 */
export function formatTons(value: number): string {
  if (!Number.isFinite(value)) return ABSENT;
  if (Number.isInteger(value)) return String(value);

  const decimals = Math.abs(value) < 1 ? 4 : 1;
  return String(Number(value.toFixed(decimals)));
}

/**
 * Format a dimension in mm as a friendly string — 1060mm, 0.6mm.
 *
 * A missing dimension, or a `0` (which no real section has — there is no
 * 0 mm thick sheet), renders as `—`. Before this, a null coerced to `0` in the
 * mapper printed `0mm` in 87 cells on `/products`.
 */
export function formatMm(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return ABSENT;
  }
  return `${DECIMAL.format(value)}mm`;
}

/**
 * Join dimension parts for a compact "0.6mm × 1060mm" cell, dropping the parts
 * the row does not carry and falling back to `—` when it carries none.
 */
export function formatDims(...values: (number | null | undefined)[]): string {
  const parts = values
    .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v) && v > 0)
    .map((v) => `${DECIMAL.format(v)}mm`);
  return parts.length > 0 ? parts.join(' × ') : ABSENT;
}

/**
 * Format an ISO timestamp for a table cell — "21 Oct 2026, 14:05".
 *
 * The locale is left to the runtime so a reader who has set their browser to
 * हिन्दी gets Devanagari month names without a second date library. An
 * unparseable value returns an empty string rather than "Invalid Date",
 * because a blank cell is calmer than a broken-looking one.
 */
export function formatDateTime(iso: string | undefined | null): string {
  if (!iso) return '';

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Human label for a `specifications` key.
 * `yield_strength_mpa` -> `Yield Strength`, `coating_weight_g_m2` -> `Coating Weight`.
 */
export function humanizeSpecKey(key: string): string {
  const overrides: Record<string, string> = {
    yield_strength_mpa: 'Yield Strength',
    elongation_pct: 'Elongation',
    carbon_content_pct: 'Carbon Content',
    coating_weight_g_m2: 'Coating Weight',
    paint_thickness_micron: 'Paint Thickness',
    zinc_aluminium: 'Zn / Al Alloy',
    surface_finish: 'Surface Finish',
    surface_treatment: 'Surface Treatment',
    thickness_tolerance_mm: 'Thickness Tolerance',
    section: 'Section',
    section_weight_kg_per_m: 'Section Weight',
    brand_mark: 'Brand Mark',
    rib_pattern: 'Rib Pattern',
    coil_inner_diameter_mm: 'Coil ID',
    profile: 'Profile',
    colour: 'Colour',
    color: 'Colour',
    application: 'Application',
    temper: 'Temper',
  };

  if (overrides[key]) return overrides[key];

  return key
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** Append the right unit to a specification value based on its key. */
export function formatSpecValue(key: string, value: string | number | boolean): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';

  const unitMap: Record<string, string> = {
    yield_strength_mpa: ' MPa',
    elongation_pct: '%',
    carbon_content_pct: '%',
    coating_weight_g_m2: ' g/m²',
    paint_thickness_micron: ' µm',
    thickness_tolerance_mm: ' mm',
    section_weight_kg_per_m: ' kg/m',
    coil_inner_diameter_mm: ' mm',
  };

  const unit = unitMap[key];
  if (!unit) return String(value);
  return `${value}${unit}`;
}
