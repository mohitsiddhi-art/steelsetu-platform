/**
 * Stock maths — pure functions over `stock_items` and the append-only
 * `stock_movements` ledger.
 *
 * Like `reportMath.ts`, this is deliberately dependency-free (no DB client, no
 * React, no `next/*`) so the numbers can be exercised with fixtures.
 * `erpService.getStockDepth()` fetches the rows and delegates here.
 *
 * The age of stock is derived by replaying movements as FIFO lots: an IN opens a
 * lot on its date, an OUT consumes the oldest lot first. That is the only honest
 * age available, because a movement carries a timestamp and a delta — never a
 * per-lot allocation.
 */

const num = (v: string | number | null | undefined) => {
  const n = typeof v === 'number' ? v : parseFloat(v ?? '');
  return Number.isFinite(n) ? n : 0;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Anything under half a paisa is rounding dust, not a movement. */
const EPSILON_QTY = 0.004;

export interface StockItemRow {
  id: string;
  sku: string;
  description: string;
  grade?: string | null;
  hsn?: string | null;
  uom?: string | null;
  quantity?: number | string | null;
  reorder_level?: number | string | null;
  avg_cost_per_unit?: number | string | null;
}

export interface StockMovementRow {
  id: string;
  stock_item_id: string;
  document_id?: string | null;
  movement_type: string;
  quantity_delta?: number | string | null;
  balance_after?: number | string | null;
  reason?: string | null;
  created_at: string;
}

export interface StockLot {
  /** The date the lot came in (the movement's timestamp, date part). */
  acquiredOn: string;
  quantity: number;
}

export interface StockDepthRow {
  itemId: string;
  sku: string;
  description: string;
  grade: string | null;
  hsn: string | null;
  uom: string;
  quantity: number;
  reorderLevel: number;
  avgCostPerUnit: number;
  /** quantity × avg cost. */
  valueInr: number;
  /** The item is at or below its reorder level (only when a level is set). */
  belowReorder: boolean;
  /** How much to order to get back to the reorder level. */
  shortfallQty: number;
  /** Oldest lot still on hand, FIFO. */
  oldestLotOn: string | null;
  oldestLotAgeDays: number | null;
  lastOutOn: string | null;
  daysSinceLastOut: number | null;
  /** No despatch for `slowDays` (or, if never despatched, stock older than it). */
  slowMoving: boolean;
  movementCount: number;
  lots: StockLot[];
}

export const SLOW_MOVING_DAYS = 30;

const dayOf = (ts: string) => ts.slice(0, 10);

const daysBetween = (fromDate: string, toDate: string) =>
  Math.max(0, Math.floor((Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86_400_000));

/**
 * Replay movements (oldest first) into the lots still on hand. An OUT consumes
 * the oldest lot first; a positive ADJUST opens a lot like an IN.
 */
export function lotsFromMovements(movements: StockMovementRow[]): StockLot[] {
  const lots: StockLot[] = [];
  for (const m of movements) {
    const delta = round2(num(m.quantity_delta));
    if (delta <= EPSILON_QTY && delta >= -EPSILON_QTY) continue;

    if (delta > 0) {
      lots.push({ acquiredOn: dayOf(m.created_at), quantity: delta });
      continue;
    }

    let left = Math.abs(delta);
    while (left > EPSILON_QTY && lots.length > 0) {
      const first = lots[0];
      const used = Math.min(first.quantity, left);
      first.quantity = round2(first.quantity - used);
      left = round2(left - used);
      if (first.quantity <= EPSILON_QTY) lots.shift();
    }
  }
  return lots;
}

/**
 * Per-item depth: value, FIFO age of the oldest unit still held, days since the
 * last despatch, and whether that makes it slow-moving.
 */
export function buildStockDepth(
  items: StockItemRow[],
  movements: StockMovementRow[],
  asOf: string,
  slowDays = SLOW_MOVING_DAYS
): StockDepthRow[] {
  const byItem = new Map<string, StockMovementRow[]>();
  for (const m of movements) {
    const list = byItem.get(m.stock_item_id) ?? [];
    list.push(m);
    byItem.set(m.stock_item_id, list);
  }

  return items.map((it) => {
    const mine = (byItem.get(it.id) ?? []).slice().sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
    const lots = lotsFromMovements(mine);
    const quantity = round2(num(it.quantity));
    const reorderLevel = num(it.reorder_level);
    const avgCostPerUnit = num(it.avg_cost_per_unit);

    const oldestLotOn = lots.length > 0 ? lots[0].acquiredOn : null;
    const oldestLotAgeDays = oldestLotOn ? daysBetween(oldestLotOn, asOf) : null;

    const lastOut = [...mine].reverse().find((m) => round2(num(m.quantity_delta)) < -EPSILON_QTY);
    const lastOutOn = lastOut ? dayOf(lastOut.created_at) : null;
    const daysSinceLastOut = lastOutOn ? daysBetween(lastOutOn, asOf) : null;

    const slowMoving =
      quantity > EPSILON_QTY &&
      (daysSinceLastOut === null
        ? oldestLotAgeDays !== null && oldestLotAgeDays > slowDays
        : daysSinceLastOut > slowDays);

    const belowReorder = reorderLevel > 0 && quantity <= reorderLevel;

    return {
      itemId: it.id,
      sku: it.sku,
      description: it.description,
      grade: it.grade ?? null,
      hsn: it.hsn ?? null,
      uom: it.uom ?? 'MT',
      quantity,
      reorderLevel,
      avgCostPerUnit,
      valueInr: round2(quantity * avgCostPerUnit),
      belowReorder,
      shortfallQty: belowReorder ? round2(Math.max(0, reorderLevel - quantity)) : 0,
      oldestLotOn,
      oldestLotAgeDays,
      lastOutOn,
      daysSinceLastOut,
      slowMoving,
      movementCount: mine.length,
      lots,
    };
  });
}

/** Items at or below their reorder level, most urgent (biggest shortfall %) first. */
export function lowStockWorklist(depth: StockDepthRow[]): StockDepthRow[] {
  return depth
    .filter((d) => d.belowReorder)
    .sort((a, b) => {
      const pa = a.reorderLevel > 0 ? a.quantity / a.reorderLevel : 1;
      const pb = b.reorderLevel > 0 ? b.quantity / b.reorderLevel : 1;
      return pa - pb;
    });
}

/** Items with money tied up that has not moved for a while. */
export function slowMovingWorklist(depth: StockDepthRow[]): StockDepthRow[] {
  return depth.filter((d) => d.slowMoving).sort((a, b) => b.valueInr - a.valueInr);
}

export function stockTotals(depth: StockDepthRow[]) {
  return {
    items: depth.length,
    valueInr: round2(depth.reduce((s, d) => s + d.valueInr, 0)),
    belowReorder: depth.filter((d) => d.belowReorder).length,
    slowMoving: depth.filter((d) => d.slowMoving).length,
  };
}

/**
 * The reversal a guided correction should post: the exact opposite of a
 * movement, as a new ADJUST row (the ledger is append-only, so a mistake is
 * answered with an opposite entry, never an edit).
 */
export function reversalFor(movement: StockMovementRow): { quantityDelta: number; reason: string } {
  const delta = round2(num(movement.quantity_delta));
  return {
    quantityDelta: round2(-delta),
    reason: `Reversal of ${movement.movement_type} ${Math.abs(delta)} on ${dayOf(movement.created_at)}${
      movement.reason ? ` (${movement.reason})` : ''
    }`,
  };
}

/**
 * A reversal would be refused when it takes the item below zero — you cannot
 * un-receive goods that have since been despatched.
 */
export function canReverse(movement: StockMovementRow, currentQuantity: number): { ok: boolean; reason?: string } {
  const { quantityDelta } = reversalFor(movement);
  if (quantityDelta >= 0) return { ok: true };
  const after = round2(currentQuantity + quantityDelta);
  if (after < -EPSILON_QTY) {
    return {
      ok: false,
      reason: `Reversing this would take the item below zero (${after}). Correct it with a fresh movement instead.`,
    };
  }
  return { ok: true };
}
