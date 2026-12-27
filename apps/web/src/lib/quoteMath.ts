/**
 * The one place quotation arithmetic lives.
 *
 * Extracted from `quoteService.createQuote` so the buyer-facing quote and the
 * confidential supplier offer cannot drift apart: both price a set of lines the
 * same way, and a landed total means the same thing on both sides of the desk.
 * The expressions below are the ones `createQuote` already shipped — this is a
 * move, not a change.
 *
 * Money rule (unchanged): GST is charged on **subtotal + freight**, not on the
 * line subtotal alone, because freight is part of the taxable value of a
 * delivered sale. Getting this backwards would undercharge tax on every
 * delivered quote.
 */

/** One priced line, in the shape both sides already use. */
export interface PricedLine {
  quantityTons: number;
  ratePerTonInr: number;
}

export interface QuoteTotals {
  subtotal: number;
  freight: number;
  gstPct: number;
  gstAmount: number;
  total: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A single line's value. Rounded identically to the stored `line_total_inr`. */
export function lineTotal(line: PricedLine): number {
  return round2(Number(line.quantityTons) * Number(line.ratePerTonInr || 0));
}

/**
 * Subtotal, freight, GST and total for a set of lines.
 *
 * `gstPct` is clamped to 0–28 (the top GST slab on steel) and freight to ≥ 0, so
 * a hostile or fat-fingered value cannot produce a negative or 40%-GST quote.
 */
export function computeQuoteTotals(input: {
  lines: PricedLine[];
  freightInr: number;
  gstPct: number;
}): QuoteTotals {
  const subtotal = round2(input.lines.reduce((sum, l) => sum + lineTotal(l), 0));
  const freight = round2(Math.max(0, Number(input.freightInr) || 0));
  const gstPct = Math.min(28, Math.max(0, Number(input.gstPct) || 0));
  const gstAmount = round2(((subtotal + freight) * gstPct) / 100);
  const total = round2(subtotal + freight + gstAmount);

  return { subtotal, freight, gstPct, gstAmount, total };
}
