'use client';

import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  MessageCircle,
  PackageCheck,
} from 'lucide-react';
import {
  ORDER_STATUS_LABEL,
  type OrderStatus,
  type OrderSummary,
  nextStates,
} from '@/lib/orderStatus';
import { advanceOrderStatusAction } from '@/app/actions/orderActions';
import { buildWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';
import { formatInr } from '@/lib/format';

/**
 * Staff order control — advances an order along the controlled lifecycle.
 *
 * Only the legal next states are offered (mirrored from the DB trigger, which
 * remains the authority and refuses anything else). Every change is written to
 * `order_status_events` by the database, so the trail cannot be skipped.
 */
export default function OrderControl({ orders }: { orders: OrderSummary[] }) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [choice, setChoice] = useState<Record<string, OrderStatus | ''>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [local, setLocal] = useState(orders);
  // SSR-safe: an empty order book starts collapsed (nothing to act on yet).
  const [open, setOpen] = useState(orders.length > 0);

  async function advance(order: OrderSummary) {
    const target = choice[order.id];
    if (!target) {
      setBanner({ ok: false, text: 'Pick the next status first.' });
      return;
    }
    setBusyId(order.id);
    setBanner(null);
    const res = await advanceOrderStatusAction(order.id, target, note[order.id] ?? '');
    setBusyId(null);

    if (!res.ok) {
      setBanner({ ok: false, text: res.error ?? 'Could not update the order.' });
      return;
    }

    setLocal((prev) =>
      prev.map((o) =>
        o.id === order.id
          ? {
              ...o,
              status: target,
              notes: note[order.id] ? `${o.notes ? `${o.notes}\n` : ''}Desk: ${note[order.id]}` : o.notes,
              events: [
                ...o.events,
                {
                  fromStatus: o.status,
                  toStatus: target,
                  note: note[order.id] || null,
                  actorRole: 'staff',
                  createdAt: new Date().toISOString(),
                },
              ],
            }
          : o
      )
    );
    setChoice((p) => ({ ...p, [order.id]: '' }));
    setNote((p) => ({ ...p, [order.id]: '' }));
    setBanner({ ok: true, text: `${order.orderRef} → ${ORDER_STATUS_LABEL[target]}.` });
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="order-control-body"
        className="group flex w-full items-start justify-between gap-3 text-left"
      >
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-blue-300">
            <PackageCheck size={14} /> Order Control
            {!open && (
              <span className="rounded-full border border-slate-700 px-2 py-0.5 normal-case tracking-normal text-slate-400">
                {local.length === 0 ? 'empty' : `${local.length} order${local.length === 1 ? '' : 's'}`}
              </span>
            )}
          </span>
          <span className="mt-1 block text-base font-bold text-white">Controlled order lifecycle</span>
        </span>
        <ChevronDown
          className={`mt-0.5 h-4 w-4 shrink-0 text-slate-500 transition-transform group-hover:text-slate-300 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      <p className="mt-1 text-xs text-slate-400">
        Only legal next states are offered. The database trigger rejects anything else and records every change in the
        audit trail.
      </p>

      {open && (
      <div id="order-control-body">

      {banner && (
        <div
          className={`mt-4 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
            banner.ok
              ? 'border-emerald-800 bg-emerald-950/50 text-emerald-300'
              : 'border-red-800 bg-red-950/60 text-red-300'
          }`}
        >
          {banner.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
          <span>{banner.text}</span>
        </div>
      )}

      {local.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-800 px-4 py-8 text-center text-xs text-slate-500">
          No orders yet.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {local.map((order) => {
            const options = nextStates(order.status);
            return (
              <div key={order.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-bold text-white">{order.orderRef}</p>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      {order.buyerCompany || order.buyerName || 'Buyer'} · {order.supplierName ?? 'unassigned'} ·{' '}
                      {order.quantityTons ?? 0} MT
                    </p>
                  </div>
                  <span className="rounded-full border border-slate-700 px-2.5 py-1 text-[10px] font-bold text-slate-200">
                    {ORDER_STATUS_LABEL[order.status]}
                  </span>
                </div>

                <p className="mt-2 font-mono text-[10px] text-slate-400">
                  Locked total {order.totalInr != null ? formatInr(order.totalInr) : '—'}
                </p>

                {options.length === 0 ? (
                  <p className="mt-3 text-[11px] font-semibold text-slate-500">
                    Terminal state — no further transitions.
                  </p>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <select
                      value={choice[order.id] ?? ''}
                      onChange={(e) => setChoice((p) => ({ ...p, [order.id]: e.target.value as OrderStatus }))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                    >
                      <option value="">— next status —</option>
                      {options.map((s) => (
                        <option key={s} value={s}>
                          {ORDER_STATUS_LABEL[s]}
                        </option>
                      ))}
                    </select>
                    <input
                      placeholder="Note (optional)"
                      value={note[order.id] ?? ''}
                      onChange={(e) => setNote((p) => ({ ...p, [order.id]: e.target.value }))}
                      className="min-w-[160px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => advance(order)}
                      disabled={busyId === order.id}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-60"
                    >
                      {busyId === order.id ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                      Update
                    </button>
                    <a
                      href={buildWhatsAppUrl(
                        getWhatsAppNumber(),
                        `Hi, order ${order.orderRef} is now ${ORDER_STATUS_LABEL[order.status]}. Please confirm the next step.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/50"
                    >
                      <MessageCircle size={13} /> Share
                    </a>
                  </div>
                )}

                {order.events.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-slate-800 pt-2">
                    {order.events.map((e, i) => (
                      <li key={i} className="flex flex-wrap items-baseline gap-2 text-[10px] text-slate-500">
                        <span className="font-mono text-slate-300">
                          {e.fromStatus ? `${e.fromStatus} → ` : ''}
                          {e.toStatus}
                        </span>
                        <span className="uppercase tracking-wide">{e.actorRole}</span>
                        <span>{new Date(e.createdAt).toLocaleString('en-IN')}</span>
                        {e.note && <span className="text-slate-400">· {e.note}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
      </div>
      )}
    </section>
  );
}
