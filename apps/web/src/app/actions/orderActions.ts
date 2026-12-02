'use server';

import {
  AdvanceResult,
  OrderStatus,
  PlaceOrderResult,
  advanceOrderStatus,
  placeOrderFromQuote,
} from '@/services/orderService';

/**
 * Order server actions — Module 2, Part B.
 *
 * `placeOrderAction` is token-authorised (the private quote link), so a buyer
 * without an account can convert an accepted quote into an order. The staff
 * action is re-verified against the staff claim, and the database's
 * `validate_order_status_transition()` trigger is the final authority on which
 * transitions are legal.
 */

export async function placeOrderAction(token: string, note: string): Promise<PlaceOrderResult> {
  if (note && note.length > 800) {
    return { ok: false, error: 'Please keep the note under 800 characters.' };
  }
  return placeOrderFromQuote(token, note);
}

export async function advanceOrderStatusAction(
  orderId: string,
  next: OrderStatus,
  note: string
): Promise<AdvanceResult> {
  if (note && note.length > 800) {
    return { ok: false, error: 'Please keep the note under 800 characters.' };
  }
  return advanceOrderStatus(orderId, next, note);
}
