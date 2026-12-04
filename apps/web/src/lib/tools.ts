/**
 * The steel calculators, in one place.
 *
 * `CALCULATOR_TOOLS` is the source of truth for the tool ids: they are the
 * `#fragment` targets on `/calculators` (the suite selects its tab from the
 * hash), and the labels the Tools hub and the footer link lists render. Adding a
 * tool means adding an entry here and a matching tab body in
 * `components/calculators/BusinessCalculatorsSuite.tsx`.
 */
export interface CalculatorTool {
  /** URL fragment on `/calculators`, e.g. `weight` → `/calculators#weight`. */
  id: string;
  label: string;
  blurb: string;
}

export const CALCULATOR_TOOLS: CalculatorTool[] = [
  {
    id: 'weight',
    label: 'Steel Weight',
    blurb:
      'IS 1786 TMT formula (d²/162.2) plus square, pipe, angle, channel, I-beam and plate sections.',
  },
  {
    id: 'gst',
    label: 'GST & Proforma',
    blurb: 'GST split for a proforma invoice — CGST/SGST versus IGST, on a rate you enter.',
  },
  {
    id: 'landed',
    label: 'Landed Cost',
    blurb: 'Landed cost per MT: ex-mill rate plus freight and unloading.',
  },
  {
    id: 'gauge',
    label: 'Gauge Converter',
    blurb: 'Gauge to millimetre conversion and the sheet thickness it implies.',
  },
  {
    id: 'udhaar',
    label: 'Udhaar Tracker',
    blurb: 'Interest on a delayed trade payment, from invoice amount and credit days.',
  },
  {
    id: 'roofing',
    label: 'Roofing Estimator',
    blurb: 'Sheet count and tonnage for a roof, with overlap allowance.',
  },
  {
    id: 'margin',
    label: 'Profit Margin',
    blurb: 'Trade margin on an ex-mill buy — per MT and on the whole lot.',
  },
  {
    id: 'breakeven',
    label: 'Break-Even Builder',
    blurb: 'Break-even tonnage against fixed cost and contribution per MT.',
  },
  {
    id: 'dispatch',
    label: 'Truck Dispatch',
    blurb: 'Dispatch planner: load weight against vehicle capacity.',
  },
  {
    id: 'inventory',
    label: 'Inventory ROP',
    blurb: 'Reorder point and safety stock from daily sales and lead time.',
  },
];

/** `/calculators#<id>` for a tool. */
export const toolHref = (id: string) => `/calculators#${id}`;

/**
 * The canonical paths the nav, the footer and the Tools hub all link to, so a
 * path is written once and cannot drift between surfaces.
 */
export const TOOL_PATHS = {
  hub: '/tools',
  calculators: '/calculators',
  billGenerator: '/tools/bill-generator',
  weight: toolHref('weight'),
  unitConverter: toolHref('gauge'),
  landedCost: toolHref('landed'),
} as const;
