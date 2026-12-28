'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import {
  Camera,
  Database,
  Inbox,
  ListTodo,
  ScrollText,
  Shield,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { adminNavFor, type AdminNavIcon, type AdminRoleName } from '@/lib/adminNav';

/**
 * Shared chrome for the admin/staff console.
 *
 * One navigation for every console page — the registry in `lib/adminNav.ts` is
 * the only place a route is declared. Off by default: a slot (`enabled: false`)
 * renders as a non-clickable entry with a "Planned" chip, so the console never
 * looks more finished than it is.
 *
 * This is a client component (for the active-path highlight) that wraps
 * server-rendered children — the pages keep their own `<Navbar />`.
 */

const ICONS: Record<AdminNavIcon, typeof Shield> = {
  shield: Shield,
  desk: Inbox,
  scroll: ScrollText,
  moderation: ShieldAlert,
  tasks: ListTodo,
  analytics: Database,
  staff: Users,
  photo: Camera,
};

export default function AdminShell({
  role,
  title,
  subtitle,
  actions,
  children,
}: {
  role: AdminRoleName;
  title: string;
  subtitle: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const items = adminNavFor(role);

  return (
    <div className="ss-container py-8">
      <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
        <nav
          aria-label="Console"
          className="lg:w-64 lg:shrink-0"
        >
          <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {role === 'admin' ? 'Admin console' : 'Staff console'}
          </p>
          {/* Mobile: one horizontally-scrollable row (no wrapping pills).
              lg: the vertical sidebar. */}
          <ul className="mt-2 -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0 lg:pb-0">
            {items.map((item) => {
              const Icon = ICONS[item.icon];
              const active = pathname === item.href;

              if (!item.enabled) {
                return (
                  <li key={item.href}>
                    <span
                      aria-disabled="true"
                      className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/40 px-3 py-2 text-xs text-slate-500"
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span className="font-semibold">{item.label}</span>
                      <span className="ml-auto rounded-md border border-slate-700 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                        Planned
                      </span>
                    </span>
                  </li>
                );
              }

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-semibold transition-colors lg:w-full ${
                      active
                        ? 'border-ss-orange/60 bg-ss-orange/15 text-white'
                        : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="min-w-0 flex-1 space-y-6">
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold text-white sm:text-3xl">{title}</h1>
              <p className="mt-1 max-w-3xl text-sm text-slate-400">{subtitle}</p>
            </div>
            {actions}
          </header>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Shared "Planned" card for a slot page — no numbers, no fake controls. */
export function PlannedPanel({
  label,
  icon = 'tasks',
  detail,
}: {
  label: string;
  icon?: AdminNavIcon;
  detail: string;
}) {
  const Icon = ICONS[icon];
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
      <div className="flex items-center gap-2 text-slate-300">
        <Icon className="h-5 w-5 text-slate-400" aria-hidden="true" />
        <h2 className="text-lg font-bold text-white">{label}</h2>
        <span className="rounded-md border border-slate-700 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          Planned
        </span>
      </div>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-400">{detail}</p>
      <p className="mt-3 max-w-2xl text-xs leading-relaxed text-slate-500">
        This page exists so the console&apos;s shape is visible and stable. It holds no workflow, reads no rows and
        shows no figure — when the feature is built, it will be filled in here rather than bolted on elsewhere.
      </p>
    </div>
  );
}
