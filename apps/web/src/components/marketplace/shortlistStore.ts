'use client';

/**
 * Guest shortlist — a no-login, per-browser saved list of products/suppliers.
 *
 * Stored in `localStorage` so it survives reloads without an account. A custom
 * window event keeps every mounted add-button and the drawer in sync, and the
 * native `storage` event covers other open tabs.
 */

export interface ShortlistItem {
  /** Product id, SKU, or supplier slug — unique within the list. */
  id: string;
  kind: 'product' | 'supplier';
  name: string;
  /** Secondary line: SKU / role / city. */
  meta?: string;
  /** Where "open" navigates. */
  href?: string;
  /** Indicative per-ton price, when the item is a product. */
  pricePerTonInr?: number;
  /** Buyer-entered tonnage for this line, when set. */
  tons?: number;
}

const KEY = 'ss.shortlist.v1';
export const SHORTLIST_EVENT = 'ss-shortlist-changed';
/** The drawer is designed around a 3–5 item list. */
export const SHORTLIST_MIN = 3;
export const SHORTLIST_MAX = 5;

function read(): ShortlistItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as ShortlistItem[]) : [];
  } catch {
    return [];
  }
}

function write(items: ShortlistItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // Storage may be unavailable (private mode / quota).
  }
  window.dispatchEvent(new Event(SHORTLIST_EVENT));
}

export function getShortlist(): ShortlistItem[] {
  return read();
}

export function shortlistCount(): number {
  return read().length;
}

export function isShortlisted(id: string): boolean {
  return read().some((i) => i.id === id);
}

/** Add an item. Returns why it was refused, if it was. */
export function addToShortlist(item: ShortlistItem): { ok: boolean; reason?: string } {
  const items = read();
  if (items.some((i) => i.id === item.id)) return { ok: false, reason: 'Already in your shortlist.' };
  if (items.length >= SHORTLIST_MAX) {
    return { ok: false, reason: `Shortlist is full (${SHORTLIST_MAX} max). Remove one first.` };
  }
  write([...items, item]);
  return { ok: true };
}

export function removeFromShortlist(id: string): void {
  write(read().filter((i) => i.id !== id));
}

export function updateShortlistTons(id: string, tons: number): void {
  write(read().map((i) => (i.id === id ? { ...i, tons } : i)));
}

export function clearShortlist(): void {
  write([]);
}
