/**
 * Order lifecycle constants + types — client-safe.
 *
 * Kept out of `services/orderService.ts` on purpose: that module is
 * server-only (it imports the cookie-bound Supabase client), so a client
 * component must not pull its runtime values in. This file has no server
 * dependencies and mirrors `validate_order_status_transition()` in the
 * database — the trigger remains the authority.
 */

export type OrderStatus =
  | 'PLACED'
  | 'UNDER_ADMIN_REVIEW'
  | 'ASSIGNED_TO_SELLER'
  | 'DISPATCHED'
  | 'COMPLETED'
  | 'CANCELLED';

/** Mirror of the DB trigger. Terminal states have no outgoing transitions. */
export const LEGAL_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['UNDER_ADMIN_REVIEW', 'CANCELLED'],
  UNDER_ADMIN_REVIEW: ['ASSIGNED_TO_SELLER', 'CANCELLED'],
  ASSIGNED_TO_SELLER: ['DISPATCHED', 'CANCELLED'],
  DISPATCHED: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  UNDER_ADMIN_REVIEW: 'Under admin review',
  ASSIGNED_TO_SELLER: 'Assigned to seller',
  DISPATCHED: 'Dispatched',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

/** The ordered pipeline, for a progress rail. */
export const ORDER_PIPELINE: OrderStatus[] = [
  'PLACED',
  'UNDER_ADMIN_REVIEW',
  'ASSIGNED_TO_SELLER',
  'DISPATCHED',
  'COMPLETED',
];

export function nextStates(status: OrderStatus): OrderStatus[] {
  return LEGAL_TRANSITIONS[status] ?? [];
}

export function isTerminal(status: OrderStatus): boolean {
  return nextStates(status).length === 0;
}

export interface OrderEvent {
  fromStatus: string | null;
  toStatus: string;
  note: string | null;
  actorRole: string;
  createdAt: string;
}

export interface OrderSummary {
  id: string;
  orderRef: string;
  status: OrderStatus;
  buyerName: string | null;
  buyerCompany: string | null;
  supplierName: string | null;
  quantityTons: number | null;
  totalInr: number | null;
  placedAt: string;
  dispatchedAt: string | null;
  completedAt: string | null;
  quoteId: string | null;
  rfqId: string | null;
  notes: string | null;
  events: OrderEvent[];
}

export interface PlaceOrderResult {
  ok: boolean;
  error?: string;
  orderRef?: string;
  status?: OrderStatus;
  id?: string;
  already?: boolean;
}

export interface AdvanceResult {
  ok: boolean;
  error?: string;
  status?: OrderStatus;
}
