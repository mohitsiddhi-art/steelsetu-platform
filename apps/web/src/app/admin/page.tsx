import Navbar from '@/components/layout/Navbar';
import AdminLogoutButton from '@/components/layout/AdminLogoutButton';
import Link from 'next/link';
import { connection } from 'next/server';
import { requireAdminRole } from '@/services/adminGuard';
import NotificationBell from '@/components/notifications/NotificationBell';
import AdminShell from '@/components/admin/AdminShell';
import { getStaffIdentity } from '@/services/authService';
import { getBrands, getCommunityGroups, getSuppliers } from '@/services/platformService';
import { getAllRfqs } from '@/services/rfqService';
import { getModerationQueues } from '@/services/moderationService';
import {
  getMyNotifications,
  getUnreadNotificationCount,
} from '@/services/notificationService';
import { ArrowRight, ScrollText, ShieldAlert } from 'lucide-react';

export const instant = false;

/**
 * `/admin` — Super Admin cockpit.
 *
 * Every number on this page is counted from live rows at request time, and each
 * tile names the table it came from. There are deliberately **no** placeholder
 * figures: an ops screen that invents a KYC backlog or a lead count is worse than
 * one that admits the workflow does not exist yet.
 *
 * The counts split in two:
 *   * directory reads (suppliers, brands, community groups) are public tables,
 *     so the admin cookie alone is enough;
 *   * cross-tenant reads (buyer inquiries, moderation queues) run on the
 *     session-bound client and need a Supabase **staff** session. Without one the
 *     page shows a sign-in hint instead of a zero that only means "not visible".
 */
export default async function AdminOverviewPage() {
  // Reads the env-credential cookie (a synchronous clock read inside
  // `verifyAdminSession`), so the render must be dynamic — `connection()` moves
  // it out of prerender and avoids the "unstable value Date.now()" error.
  await connection();

  // Second lock: even if the proxy guard were bypassed, the page refuses to
  // render without a valid signed session for the `admin` role.
  const role = await requireAdminRole(['admin']);

  const staffSession = Boolean(await getStaffIdentity());

  const [notificationItems, notificationUnread, suppliers, brands, groups] = await Promise.all([
    getMyNotifications(8),
    getUnreadNotificationCount(),
    getSuppliers(),
    getBrands(),
    getCommunityGroups(),
  ]);

  // Row-scoped counts: only asked for when a staff session exists, because RLS
  // would otherwise answer with an empty list that reads as a real zero.
  let inquiryCount: number | null = null;
  let moderationCount: number | null = null;

  if (staffSession) {
    try {
      inquiryCount = (await getAllRfqs()).length;
      const queues = await getModerationQueues();
      moderationCount =
        queues.complaints.length +
        queues.reports.length +
        queues.claims.length +
        queues.questions.length +
        queues.buyRequirements.length;
    } catch (err) {
      console.error('[admin] staff-scoped counts failed:', err);
    }
  }

  // Every tile links to the surface that shows the rows behind the count, so the
  // cockpit is a launcher rather than a dead dashboard.
  const directoryTiles = [
    { label: 'Directory suppliers', value: suppliers.length, source: 'suppliers', href: '/suppliers' },
    { label: 'Brand references', value: brands.length, source: 'brands', href: '/brands' },
    { label: 'Community groups', value: groups.length, source: 'community_groups', href: '/community' },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <Navbar />
      <div className="ss-container flex items-center justify-end pt-6">
        <NotificationBell items={notificationItems} unread={notificationUnread} />
      </div>

      <AdminShell
        role={role}
        title="Super Admin cockpit"
        subtitle="Platform counts read from live rows. Every tile names its source table; nothing here is a placeholder figure."
        actions={<AdminLogoutButton />}
      >
        {/* Counted, read-scoped tiles */}
        <div className="grid gap-4 sm:grid-cols-3">
          {directoryTiles.map((tile) => (
            <Link
              key={tile.label}
              href={tile.href}
              className="group rounded-2xl border border-slate-800 bg-slate-900 p-5 transition-colors hover:border-slate-600 hover:bg-slate-900/70"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-mono text-xs uppercase text-slate-400">{tile.label}</p>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-600 group-hover:text-slate-200" />
              </div>
              <p className="mt-2 text-3xl font-extrabold text-blue-400">{tile.value}</p>
              <p className="mt-1 text-[10px] text-slate-500">
                counted from <span className="font-mono">{tile.source}</span>
              </p>
            </Link>
          ))}
        </div>

        {/* Cross-tenant counts — staff session only */}
        {staffSession ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Link
              href="/trade-desk"
              className="group rounded-2xl border border-slate-800 bg-slate-900 p-5 transition-colors hover:border-slate-600 hover:bg-slate-900/70"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-mono text-xs uppercase text-slate-400">Buyer inquiries (all tenants)</p>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-600 group-hover:text-slate-200" />
              </div>
              <p className="mt-2 text-3xl font-extrabold text-amber-400">{inquiryCount ?? '—'}</p>
              <p className="mt-1 text-[10px] text-slate-500">
                counted from <span className="font-mono">rfq_inquiries</span> · open the Trade Desk RFQ inbox
              </p>
            </Link>
            <Link
              href="/admin/moderation"
              className="group rounded-2xl border border-slate-800 bg-slate-900 p-5 transition-colors hover:border-slate-600 hover:bg-slate-900/70"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-mono text-xs uppercase text-slate-400">Items awaiting moderation</p>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-600 group-hover:text-slate-200" />
              </div>
              <p className="mt-2 text-3xl font-extrabold text-emerald-400">{moderationCount ?? '—'}</p>
              <p className="mt-1 text-[10px] text-slate-500">
                complaints + reports + claims + community items, counted from the moderation queues
              </p>
            </Link>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
            <p className="text-sm font-semibold text-slate-200">
              Cross-tenant counts are hidden without a staff session
            </p>
            <p className="mt-2 max-w-3xl text-xs leading-relaxed text-slate-400">
              Buyer inquiries and the moderation queues span every tenant and are read through row-level security,
              which needs a signed-in Supabase staff account (
              <span className="font-mono">app_metadata.staff = true</span>). Your admin cookie alone is not enough.
              Rather than print a zero that only means &ldquo;not visible to this session&rdquo;, nothing is printed.
            </p>
            <Link
              href="/login?next=/admin"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-ss-orange px-4 py-2.5 text-xs font-bold text-white hover:bg-ss-orange-2"
            >
              Sign in as staff
            </Link>
          </div>
        )}

        {/* Desks that exist */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Link
            href="/admin/erp-audit"
            className="group rounded-2xl border border-slate-800 bg-slate-900/60 p-5 hover:border-slate-700"
          >
            <div className="flex items-center gap-2 text-white">
              <ScrollText className="h-5 w-5 text-ss-orange" />
              <span className="text-sm font-bold">ERP audit &amp; integrity</span>
              <ArrowRight className="ml-auto h-4 w-4 text-slate-500 group-hover:text-slate-300" />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Document-status, order-status, stock and ledger trails with a per-tenant roll-up and a double-entry
              check.
            </p>
          </Link>

          <Link
            href="/admin/moderation"
            className="group rounded-2xl border border-slate-800 bg-slate-900/60 p-5 hover:border-slate-700"
          >
            <div className="flex items-center gap-2 text-white">
              <ShieldAlert className="h-5 w-5 text-ss-orange" />
              <span className="text-sm font-bold">Moderation triage</span>
              <ArrowRight className="ml-auto h-4 w-4 text-slate-500 group-hover:text-slate-300" />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Complaints, abuse reports, quality claims and community content, with reporter details kept private.
            </p>
          </Link>
        </div>

        {/* Honestly absent workflows */}
        <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5">
          <h2 className="text-sm font-bold text-white">Not tracked yet</h2>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-400">
            <li>
              <span className="font-semibold text-slate-300">Supplier KYC verification</span> — there is no KYC
              workflow or table in the schema, so no verification queue is listed here. An earlier version of this
              page showed two invented mills with made-up GSTINs; that has been removed.
            </li>
            <li>
              <span className="font-semibold text-slate-300">Disputes &amp; claims</span> — quality claims and abuse
              reports are real and live in{' '}
              <Link href="/admin/moderation" className="text-blue-300 hover:underline">
                Moderation triage
              </Link>
              , counted above. There is no separate claims desk.
            </li>
            <li>
              <span className="font-semibold text-slate-300">Tasks &amp; analytics</span> — planned slots, kept
              out of the main navigation until they hold a real workflow. The pages exist at{' '}
              <Link href="/admin/tasks" className="text-blue-300 hover:underline">
                Tasks &amp; follow-ups
              </Link>{' '}
              and{' '}
              <Link href="/admin/analytics" className="text-blue-300 hover:underline">
                Database analytics
              </Link>{' '}
              and say plainly that nothing is computed yet.
              <span className="ml-2 inline-block rounded-md border border-slate-700 px-1.5 py-0.5 align-middle text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                Planned
              </span>
            </li>
          </ul>
        </div>
      </AdminShell>
    </div>
  );
}
