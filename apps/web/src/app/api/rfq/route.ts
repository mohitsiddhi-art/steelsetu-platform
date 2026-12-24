import { NextResponse } from 'next/server';
import { addRfq, getAllRfqs } from '@/services/rfqService';
import { getProductById } from '@/services/catalogService';
import { getStaffIdentity } from '@/services/authService';
import { createSupabaseServerClient } from '@/lib/supabaseServer';
import { RATE_LIMITS, checkRateLimit, clientIpFromHeaders } from '@/lib/rateLimit';
import { formatVariant, sanitizeVariant, variantFieldsFor } from '@/lib/variantConfig';

/**
 * Resolve the signed-in buyer's `auth.users.id`, if there is one.
 *
 * The public RFQ form posts without a session, and the anonymous path must
 * keep working — so this returns `null` for an anonymous caller rather than
 * rejecting the request. The id comes from the *verified* token claims, so
 * it cannot be forged by a caller putting a `user_id` in the body.
 */
async function resolveSessionUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data?.claims) return null;
    return data.claims.sub ?? null;
  } catch {
    return null;
  }
}

/**
 * The inquiry feed.
 *
 * Reads the same buyer details the trade desk ledger shows, so it is
 * staff-only. The proxy already rejects anonymous callers with a 401; this
 * check is the second lock on the same door, and it fails closed.
 */
export async function GET() {
  const staff = await getStaffIdentity();

  if (!staff) {
    return NextResponse.json(
      { error: 'Authentication required' },
      { status: 401 }
    );
  }

  const inquiries = await getAllRfqs();
  return NextResponse.json({ success: true, data: inquiries });
}

export async function POST(request: Request) {
  // The inquiry form is public, so cap the submissions one address can make.
  // Unlike the sign-in buckets this one is deliberately NOT cleared on
  // success: the point is to bound how many rows one address can add, not to
  // forgive a typo. See `lib/rateLimit` for the in-memory caveat.
  const throttleKey = `rfq:${clientIpFromHeaders(request.headers)}`;
  const verdict = checkRateLimit(throttleKey, RATE_LIMITS.rfq);

  if (!verdict.ok) {
    return NextResponse.json(
      { error: 'Too many inquiries from this connection. Please try again later.' },
      {
        status: 429,
        headers: { 'Retry-After': String(verdict.retryAfterSeconds ?? 60) },
      }
    );
  }

  try {
    const body = await request.json();
    const { buyerName, companyName, gstNumber, tons, productId, pincode, customSpecs, variant } = body;

    if (!buyerName || !companyName || !gstNumber || !tons || !productId || !pincode) {
      return NextResponse.json(
        { error: 'Missing mandatory fields' },
        { status: 400 }
      );
    }

    const gst = String(gstNumber).trim().toUpperCase();
    if (gst.length !== 15) {
      return NextResponse.json(
        { error: 'GSTIN must be exactly 15 characters' },
        { status: 400 }
      );
    }

    const quantity = Number(tons);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return NextResponse.json(
        { error: 'Quantity must be a positive number of metric tons' },
        { status: 400 }
      );
    }

    // Resolve the product against the live catalogue so the trade desk shows a
    // real name and we can reject inquiries for products that don't exist.
    const product = await getProductById(String(productId));
    if (!product) {
      return NextResponse.json(
        { error: 'Unknown product reference' },
        { status: 404 }
      );
    }

    // Only enforce a minimum order the row actually publishes. A NULL MOQ is an
    // absent answer, not a minimum of zero — so it enforces nothing.
    if (product.minimumOrderTons !== undefined && quantity < product.minimumOrderTons) {
      return NextResponse.json(
        { error: `Minimum order quantity for this SKU is ${product.minimumOrderTons} MT` },
        { status: 400 }
      );
    }

    if (quantity > product.inventoryTons) {
      return NextResponse.json(
        { error: `Only ${product.inventoryTons} MT available in spot stock` },
        { status: 400 }
      );
    }

    const inquiryReference = `RFQ-${Date.now().toString(36).toUpperCase()}`;

    // Optional structured variant (the category-aware configurator). A non-object
    // is rejected outright; anything else is reduced to safe leaves and appended
    // to the free-text custom specs — no schema change, no unit conversion.
    let variantText = '';
    if (variant !== undefined && variant !== null) {
      if (typeof variant !== 'object' || Array.isArray(variant)) {
        return NextResponse.json({ error: 'variant must be an object' }, { status: 400 });
      }
      variantText = formatVariant(sanitizeVariant(variant), variantFieldsFor(product.category));
    }

    const composedSpecs = [customSpecs ? String(customSpecs).trim() : '', variantText]
      .filter(Boolean)
      .join(' | ');

    // A signed-in buyer's request is linked to their account so it shows up
    // in their portal's "My RFQs". An anonymous request is logged exactly as
    // before.
    const sessionUserId = await resolveSessionUserId();

    const stored = await addRfq({
      referenceId: inquiryReference,
      buyerName: String(buyerName).trim(),
      companyName: String(companyName).trim(),
      gstNumber: gst,
      tons: quantity,
      productId: product.id,
      productName: product.name,
      pincode: String(pincode).trim(),
      customSpecs: composedSpecs || null,
      status: 'PENDING',
      userId: sessionUserId,
    });

    if (!stored) {
      return NextResponse.json(
        { error: 'Could not register the inquiry. Please try again.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Inquiry registered into trade desk pipeline',
      data: stored,
    });
  } catch {
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
