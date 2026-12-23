/**
 * Category-aware variant definitions for the catalogue configurator.
 *
 * Pure and I/O-free. One field list drives all three consumers — the client
 * configurator, the RFQ body formatter (server) and the WhatsApp message
 * builder — so a variant means the same thing everywhere and a label cannot
 * drift between surfaces.
 *
 * Nothing here writes to the database, converts units, or changes `price_basis`.
 * Cut-to-size is carried as structured spec **text** only; the row's own
 * `price_basis` (MT vs unit) is left exactly as it is.
 */

import type { SteelCategory, SteelProduct } from '@/types/steel';

export type VariantFieldKind = 'select' | 'text' | 'number';

export interface VariantField {
  key: string;
  label: string;
  kind: VariantFieldKind;
  /** Allowed values, for a `select`. */
  options?: string[];
  /** Unit suffix shown in the summary — e.g. `mm`. */
  unit?: string;
  placeholder?: string;
  optional?: boolean;
}

export type VariantValue = string | number | boolean | undefined;
export type VariantSelection = Record<string, VariantValue>;

/**
 * Sentinel for the brand `select` that reveals the free-text "Custom / Any
 * Mill" input. Kept out of the real brand list so it can never collide with a
 * master brand name.
 */
export const CUSTOM_BRAND = '__custom__';

/** Options offered for a `select`, chosen to match the catalogue's own values. */
const COATING_OPTIONS = ['NONE', '80GSM', '120GSM', '275GSM', 'AZ70', 'AZ150'];
const TMT_GRADES = ['Fe 500', 'Fe 500D', 'Fe 550', 'Fe 550D'];
const POLY_PROFILES = ['Multiwall', 'Solid', 'Corrugated', 'Profile'];
const PIPE_TYPES = [
  'GI Pipe',
  'MS/ERW Black Pipe',
  'SHS',
  'RHS',
  'HSS / Round Tube',
  'Scaffolding Tube',
  'Solar Torque Tube',
];
const PIPE_CLASSES = ['A', 'B', 'C', 'Light', 'Medium', 'Heavy'];
const PIPE_FINISHES = ['Black', 'GI (Galvanized)', 'Painted', 'Epoxy', 'NONE'];
const PIPE_ENDS = ['Plain', 'Threaded', 'Beveled', 'Grooved'];

/* ---- field builders -------------------------------------------------- */

const thickness = (placeholder = 'e.g. 0.50'): VariantField => ({
  key: 'thicknessMm',
  label: 'Thickness',
  kind: 'number',
  unit: 'mm',
  placeholder,
});

const grade = (placeholder = 'e.g. Fe 500D, IS 277'): VariantField => ({
  key: 'grade',
  label: 'Grade',
  kind: 'text',
  placeholder,
});

const coating = (): VariantField => ({
  key: 'coating',
  label: 'Coating (GSM / AZ)',
  kind: 'select',
  options: COATING_OPTIONS,
});

/**
 * Brand picker: the master brands plus a free-text "Custom / Any Mill" option.
 * `brandOptions` is passed in at runtime (the 78 masters) so this module stays
 * pure and never imports a service.
 */
function brandFields(brandOptions: string[]): VariantField[] {
  return [
    {
      key: 'brand',
      label: 'Brand',
      kind: 'select',
      options: [...brandOptions, CUSTOM_BRAND],
      optional: true,
    },
    {
      key: 'customBrand',
      label: 'Custom / Any Mill brand',
      kind: 'text',
      placeholder: 'e.g. any mill / import / specify',
      optional: true,
    },
  ];
}

const cutSize = (): VariantField[] => [
  { key: 'cutLengthMm', label: 'Cut length', kind: 'number', unit: 'mm', placeholder: 'e.g. 2500', optional: true },
  { key: 'cutWidthMm', label: 'Cut width', kind: 'number', unit: 'mm', placeholder: 'e.g. 1060', optional: true },
];

const note = (): VariantField => ({
  key: 'note',
  label: 'Custom note',
  kind: 'text',
  placeholder: 'Any other requirement',
  optional: true,
});

/* ---- the category → fields matrix ------------------------------------ */

/**
 * The variant fields a category accepts. Every branch ends with a brand picker
 * and a free-text note, so no category can produce an empty form.
 */
export function variantFieldsFor(category: SteelCategory, brandOptions: string[] = []): VariantField[] {
  switch (category) {
    // Sheets — GP / GC / CR / HR / Profile.
    case 'GI_SHEET':
    case 'PROFILE_SHEET':
      return [thickness(), grade(), coating(), ...brandFields(brandOptions), ...cutSize(), note()];

    // Coils — thickness, grade, coating, slit width.
    case 'PPGL_COIL':
    case 'HR_COIL':
    case 'CR_COIL':
    case 'GALVALUME_COIL':
      return [
        thickness('e.g. 0.45'),
        grade('e.g. IS 277, DX51D'),
        coating(),
        ...brandFields(brandOptions),
        { key: 'cutWidthMm', label: 'Slit / cut width', kind: 'number', unit: 'mm', placeholder: 'e.g. 1250', optional: true },
        note(),
      ];

    // TMT reinforcement bars.
    case 'TMT_BAR':
      return [
        { key: 'diameterMm', label: 'Diameter', kind: 'number', unit: 'mm', placeholder: 'e.g. 12' },
        { key: 'grade', label: 'Grade', kind: 'select', options: TMT_GRADES },
        ...brandFields(brandOptions),
        { key: 'cutLengthMm', label: 'Length', kind: 'number', unit: 'mm', placeholder: 'e.g. 12000', optional: true },
        note(),
      ];

    // Polycarbonate / FRP daylight sheets.
    case 'DAYLIGHT_SHEET':
      return [
        thickness('e.g. 1.2'),
        { key: 'profile', label: 'Profile', kind: 'select', options: POLY_PROFILES },
        { key: 'colour', label: 'Colour', kind: 'text', placeholder: 'e.g. Clear / Opal' },
        ...brandFields(brandOptions),
        ...cutSize(),
        note(),
      ];

    // Structural — angles, channels, PEB, solar.
    case 'ANGLE_CHANNEL':
    case 'PEB_SYSTEMS':
    case 'SOLAR_STRUCTURE':
      return [
        { key: 'sectionSize', label: 'Section size', kind: 'text', placeholder: 'e.g. 50×50×5 / 100 NB' },
        grade('e.g. IS 2062 E250'),
        ...brandFields(brandOptions),
        { key: 'cutLengthMm', label: 'Length', kind: 'number', unit: 'mm', placeholder: 'e.g. 6000', optional: true },
        note(),
      ];

    // Pipes & tubes — its own branch: shape/type, size, class, finish, length & end.
    case 'PIPE_TUBE':
      return [
        { key: 'pipeType', label: 'Type / Shape', kind: 'select', options: PIPE_TYPES },
        { key: 'size', label: 'Size (NB / SHS / RHS)', kind: 'text', placeholder: 'e.g. 50 NB / 100×50×3' },
        { key: 'pipeClass', label: 'Class', kind: 'select', options: PIPE_CLASSES, optional: true },
        { key: 'thicknessMm', label: 'Thickness', kind: 'number', unit: 'mm', placeholder: 'e.g. 3.2', optional: true },
        { key: 'finish', label: 'Finish', kind: 'select', options: PIPE_FINISHES, optional: true },
        { key: 'cutLengthMm', label: 'Length', kind: 'number', unit: 'mm', placeholder: 'e.g. 6000', optional: true },
        { key: 'endFinish', label: 'End', kind: 'select', options: PIPE_ENDS, optional: true },
        ...brandFields(brandOptions),
        note(),
      ];

    // Screws / accessories / fasteners.
    case 'ROOFING_ACCESSORY':
      return [
        { key: 'size', label: 'Size', kind: 'text', placeholder: 'e.g. 12×55 SDS' },
        { key: 'material', label: 'Material / finish', kind: 'text', placeholder: 'e.g. GI / SS 304' },
        { key: 'packQty', label: 'Pack quantity', kind: 'number', placeholder: 'e.g. 100', optional: true },
        ...brandFields(brandOptions),
        note(),
      ];

    // Fallback for every other category — never an empty form.
    default:
      return [
        { key: 'size', label: 'Size / thickness', kind: 'text', placeholder: 'e.g. 2.0mm / 40×40' },
        grade(),
        ...brandFields(brandOptions),
        { key: 'cutSize', label: 'Cut-to-size', kind: 'text', placeholder: 'e.g. 2500×1250', optional: true },
        note(),
      ];
  }
}

/* ---- seeding, sanitising, formatting ---------------------------------- */

/** Pre-fill a selection from the row's own values, so the form starts sane. */
export function seedSelection(product: SteelProduct, fields: VariantField[]): VariantSelection {
  const sel: VariantSelection = {};
  for (const f of fields) {
    if (f.key === 'thicknessMm' && Number.isFinite(product.thicknessMm) && product.thicknessMm > 0) {
      sel[f.key] = product.thicknessMm;
    } else if (f.key === 'grade' && product.grade) {
      sel[f.key] = product.grade;
    } else if (f.key === 'coating' && product.coating && f.options?.includes(product.coating)) {
      sel[f.key] = product.coating;
    } else if (f.key === 'brand' && product.brand && f.options?.includes(product.brand)) {
      sel[f.key] = product.brand;
    }
  }
  return sel;
}

/**
 * Reduce an untrusted selection to safe leaves: string/number/boolean only,
 * trimmed, empties dropped, capped in count and length. Used both by the client
 * (before POSTing) and by the API route (before formatting), so a forged body
 * cannot smuggle anything into `custom_specs`.
 */
export function sanitizeVariant(input: unknown): VariantSelection {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out: VariantSelection = {};
  const entries = Object.entries(input as Record<string, unknown>).slice(0, 24);
  for (const [key, value] of entries) {
    if (!/^[A-Za-z0-9_]{1,40}$/.test(key)) continue;
    if (typeof value === 'string') {
      const v = value.trim().slice(0, 200);
      if (v) out[key] = v;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      out[key] = value;
    } else if (typeof value === 'boolean') {
      out[key] = value;
    }
  }
  return out;
}

/** A single field's display value, or `null` when it carries nothing. */
function displayValue(field: VariantField, selection: VariantSelection): string | null {
  let value = selection[field.key];

  if (field.key === 'brand') {
    if (value === CUSTOM_BRAND) {
      const custom = selection.customBrand;
      return typeof custom === 'string' && custom.trim()
        ? `Custom — ${custom.trim()}`
        : 'Custom / Any Mill';
    }
  }
  if (field.key === 'customBrand' && selection.brand === CUSTOM_BRAND) return null;

  if (value === undefined || value === null || value === '') return null;
  const text = String(value).trim();
  if (!text) return null;
  return field.unit ? `${text}${field.unit}` : text;
}

/**
 * A human, `·`-joined one-liner of the filled fields — e.g.
 * `Thickness: 0.5mm · Grade: Fe 500D · Brand: Custom — any mill`.
 * Empty fields are dropped, so a bare selection yields an empty string.
 */
export function formatVariant(selection: VariantSelection, fields: VariantField[]): string {
  const parts: string[] = [];
  for (const f of fields) {
    const v = displayValue(f, selection);
    if (v) parts.push(`${f.label}: ${v}`);
  }
  return parts.join(' · ');
}

/**
 * The same selection as individual lines, for an offline WhatsApp message.
 * Returns `[]` when nothing is filled, so callers add nothing.
 */
export function variantWhatsAppLine(selection: VariantSelection, fields: VariantField[]): string[] {
  const formatted = formatVariant(selection, fields);
  return formatted ? formatted.split(' · ') : [];
}
