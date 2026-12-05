'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, X } from 'lucide-react';
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from '@/app/actions/notificationActions';
import {
  NOTIFICATION_KIND_DIRECTION,
  NOTIFICATION_KIND_LABEL,
  isMoneyNotification,
  type AppNotification,
} from '@/types/notification';
import { formatInr } from '@/lib/format';
import { getMoneyConfirmWhatsAppUrl } from '@/lib/whatsapp';

/**
 * The dashboard / staff notification bell.
 *
 * Rows come from the server (already RLS-filtered to the caller's own feed).
 * Opening the panel marks the visible rows read; the guard trigger allows only
 * `read_at` to move, so no other field can be altered from here.
 */
export default function NotificationBell({
  items,
  unread,
}: {
  items: AppNotification[];
  unread: number;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [localUnread, setLocalUnread] = useState(unread);

  function openPanel() {
    const next = !open;
    setOpen(next);
    if (next && localUnread > 0) {
      setLocalUnread(0);
      startTransition(async () => {
        await markAllNotificationsReadAction();
      });
    }
  }

  function onRowClick(id: string) {
    if (items.find((i) => i.id === id)?.readAt) return;
    startTransition(async () => {
      await markNotificationReadAction(id);
    });
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={openPanel}
        aria-label={localUnread > 0 ? `Notifications (${localUnread} unread)` : 'Notifications'}
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-300 transition-colors hover:border-white/20 hover:text-white"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {localUnread > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-ss-orange px-1 text-[10px] font-bold text-slate-950">
            {localUnread > 9 ? '9+' : localUnread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 z-50 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/10 bg-ss-graphite/95 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
            <p className="text-[0.78rem] font-bold uppercase tracking-wider text-slate-300">
              Notifications
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close notifications"
              className="rounded-full p-1 text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-[0.78rem] leading-relaxed text-slate-500">
              No notifications yet. Receipts and payments posted on the trade desk
              will appear here.
            </p>
          ) : (
            <ul className="max-h-80 divide-y divide-white/5 overflow-y-auto">
              {items.map((n) => {
                const direction = NOTIFICATION_KIND_DIRECTION[n.kind] ?? 'none';
                const tone =
                  direction === 'in'
                    ? 'text-emerald-400'
                    : direction === 'out'
                      ? 'text-rose-400'
                      : 'text-slate-400';
                const Row = (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[0.78rem] font-semibold text-white">{n.title}</span>
                      {n.amountInr !== null && (
                        <span className={`shrink-0 font-mono text-[0.72rem] ${tone}`}>
                          {formatInr(n.amountInr)}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.68rem] text-slate-500">
                      <span className="rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 font-semibold uppercase tracking-wide">
                        {NOTIFICATION_KIND_LABEL[n.kind] ?? 'Update'}
                      </span>
                      {n.voucherRef && <span className="font-mono">{n.voucherRef}</span>}
                      <span>{new Date(n.createdAt).toLocaleString('en-IN')}</span>
                    </div>
                  </>
                );

                return (
                  <li key={n.id} className="px-4 py-3">
                    {n.href ? (
                      <Link href={n.href} onClick={() => onRowClick(n.id)} className="block">
                        {Row}
                      </Link>
                    ) : (
                      <div onClick={() => onRowClick(n.id)}>{Row}</div>
                    )}

                    {isMoneyNotification(n.kind) && n.amountInr !== null && (
                      <a
                        href={getMoneyConfirmWhatsAppUrl({
                          label: NOTIFICATION_KIND_LABEL[n.kind],
                          amountInr: n.amountInr,
                          voucherRef: n.voucherRef ?? '',
                          partyName: n.partyName ?? '',
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-[0.68rem] font-semibold text-emerald-400 hover:underline"
                      >
                        <CheckCheck className="h-3 w-3" aria-hidden="true" />
                        Send WhatsApp confirmation
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {pending && (
            <p className="border-t border-white/5 px-4 py-1.5 text-[0.62rem] text-slate-500">
              Saving…
            </p>
          )}
        </div>
      )}
    </div>
  );
}
