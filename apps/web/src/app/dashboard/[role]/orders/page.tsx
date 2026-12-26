import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import Link from 'next/link';
import { getCurrentProfile } from '@/services/userService';
import {
  ORDER_PIPELINE,
  ORDER_STATUS_LABEL,
  getMyOrders,
} from '@/services/orderService';
import { buildWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';
import { formatInr } from '@/lib/format';
import { MessageCircle, PackageCheck, ShieldCheck, Truck, XCircle } from 'lucide-react';

/**
 * `/dashboard/[role]/orders` — buyer order tracker.
 *
 * Shows each of the buyer's own orders (owner RLS), the controlled pipeline
 * position, and the full audit trail from `order_status_events`. It states
 * plainly that the platform does not hold payment or guarantee delivery — the
 * desk settles offline and confirms each handoff.
 */

export const instant = false;

function statusTone(status: string): string {
  if (status === 'COMPLETED') return 'border-emerald-300 bg-emerald-50 text-emerald-700';
  if (status === 'CANCELLED') return 'border-rose-300 bg-rose-50 text-rose-700';
  if (status === 'DISPATCHED') return 'border-blue-300 bg-blue-50 text-blue-700';
  return 'border-ss-line bg-ss-light text-ss-muted';
}

export default async function BuyerOrdersPage({
  params,
}: {
  params: Promise<{ role: string }>;
}) {
  await connection();

  const { role: roleParam } = await params;
  const profile = await getCurrentProfile();
  if (!profile) redirect('/user-login?next=/dashboard');

  // Same segment the layout already validated. The two links below used to be
  // hard-coded to `/dashboard/buyer/...`, which bounced a seller through the
  // buyer tree (and back) on every click.
  const role = roleParam === 'seller' ? 'seller' : 'buyer';

  const orders = await getMyOrders();

  return (
    <div className="ss-container py-8 sm:py-10">
      <header>
        <div className="inline-flex items-center gap-2 rounded-full border border-ss-line bg-white px-3 py-1 text-[11px] font-semibold text-ss-blue">
          <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" /> Module 2 · Orders
        </div>
        <h1 className="ss-h2 mt-3 text-xl text-ss-text sm:text-2xl">My orders</h1>
        <p className="mt-2 max-w-2xl text-[0.85rem] text-ss-muted">
          Track every order raised against a quotation, with the full status history. Each step is recorded by the
          platform; the trade desk confirms seller assignment and dispatch on each handoff.
        </p>
      </header>

      <div className="mt-4 flex items-start gap-2 rounded-2xl border border-ss-line bg-white p-4 text-[11px] leading-relaxed text-ss-muted">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ss-blue" aria-hidden="true" />
        <span>
          Steelsetu does not hold payment and does not guarantee delivery. Orders record the agreed requirement and its
          controlled status; billing, freight and settlement happen directly with the desk and are confirmed before
          dispatch.
        </span>
      </div>

      {orders.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-ss-line bg-white px-6 py-12 text-center">
          <Truck className="mx-auto h-8 w-8 text-ss-muted" aria-hidden="true" />
          <h2 className="mt-3 text-sm font-semibold text-ss-text">No orders yet</h2>
          <p className="mx-auto mt-1 max-w-sm text-xs text-ss-muted">
            Accept a quotation and place an order from your quotations page.
          </p>
          <Link href={`/dashboard/${role}/quotes`} className="mt-4 inline-block text-xs font-semibold text-ss-blue hover:underline">
            View my quotations →
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {orders.map((order) => {
            const cancelled = order.status === 'CANCELLED';
            const placedIndex = ORDER_PIPELINE.indexOf(order.status);
            const waHref = buildWhatsAppUrl(
              getWhatsAppNumber(),
              `Hi Singhi Trade Desk, regarding order ${order.orderRef} (${ORDER_STATUS_LABEL[order.status]}). Please share the latest dispatch status.`
            );

            return (
              <article key={order.id} className="rounded-2xl border border-ss-line bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-mono text-base font-bold text-ss-text">{order.orderRef}</h2>
                    <p className="mt-1 text-[11px] text-ss-muted">
                      Placed {new Date(order.placedAt).toLocaleDateString('en-IN')}
                      {/* The mill is deliberately not named to a buyer — the desk
                          coordinates supply. Say that, rather than a blank. */}
                      {' · coordinated by the Singhi trade desk'}
                    </p>
                  </div>
                  <span className={`rounded-full border px-3 py-1 text-[11px] font-bold ${statusTone(order.status)}`}>
                    {ORDER_STATUS_LABEL[order.status] ?? order.status}
                  </span>
                </div>

                {/* Controlled pipeline rail */}
                {cancelled ? (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> This order was cancelled.
                  </div>
                ) : (
                  <ol className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-2">
                    {ORDER_PIPELINE.map((step, i) => {
                      const done = placedIndex >= 0 && i <= placedIndex;
                      return (
                        <li key={step} className="flex items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
                              done
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 bg-slate-50 text-slate-400'
                            }`}
                          >
                            {ORDER_STATUS_LABEL[step]}
                          </span>
                          {i < ORDER_PIPELINE.length - 1 && (
                            <span className={`h-px w-4 ${done ? 'bg-emerald-700' : 'bg-slate-200'}`} aria-hidden="true" />
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}

                <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-4">
                  <Field label="Quantity" value={order.quantityTons != null ? `${order.quantityTons} MT` : '—'} />
                  <Field label="Locked total" value={order.totalInr != null ? formatInr(order.totalInr) : '—'} />
                  <Field
                    label="Dispatched"
                    value={order.dispatchedAt ? new Date(order.dispatchedAt).toLocaleDateString('en-IN') : '—'}
                  />
                  <Field
                    label="Completed"
                    value={order.completedAt ? new Date(order.completedAt).toLocaleDateString('en-IN') : '—'}
                  />
                </dl>

                {/* Audit trail */}
                <div className="mt-4">
                  <h3 className="text-[10px] font-bold uppercase tracking-wide text-ss-muted">Status history</h3>
                  <ul className="mt-2 space-y-1.5">
                    {order.events.length === 0 ? (
                      <li className="text-[11px] text-ss-muted">No status events recorded yet.</li>
                    ) : (
                      order.events.map((e, i) => (
                        <li key={i} className="flex flex-wrap items-baseline gap-2 text-[11px] text-ss-muted">
                          <span className="font-mono text-ss-text">
                            {e.fromStatus ? `${e.fromStatus} → ` : ''}
                            {e.toStatus}
                          </span>
                          <span className="rounded border border-ss-line px-1.5 py-0.5 text-[9px] uppercase tracking-wide">
                            {e.actorRole}
                          </span>
                          <span>{new Date(e.createdAt).toLocaleString('en-IN')}</span>
                          {e.note && <span className="text-ss-text">· {e.note}</span>}
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ss-tap inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3 py-2 text-[11px] font-bold text-white hover:bg-emerald-500"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /> WhatsApp the desk (+91 98830 51500)
                  </a>
                  {order.quoteId && (
                    <Link
                      href={`/dashboard/${role}/quotes`}
                      className="ss-tap inline-flex items-center gap-2 rounded-xl border border-ss-line px-3 py-2 text-[11px] font-semibold text-ss-text hover:border-ss-blue"
                    >
                      Source quotation
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wide text-ss-muted">{label}</dt>
      <dd className="mt-0.5 font-mono text-ss-text">{value}</dd>
    </div>
  );
}
