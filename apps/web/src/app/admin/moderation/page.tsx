import Link from 'next/link';
import { connection } from 'next/server';
import Navbar from '@/components/layout/Navbar';
import AdminLogoutButton from '@/components/layout/AdminLogoutButton';
import AdminShell from '@/components/admin/AdminShell';
import ModerationClient from '@/components/admin/ModerationClient';
import { requireAdminRole } from '@/services/adminGuard';
import { getStaffIdentity } from '@/services/authService';
import { getModerationQueues } from '@/services/moderationService';
import { Lock } from 'lucide-react';

export const instant = false;

/**
 * `/admin/moderation` — Moderation & Reports Triage.
 *
 * Two independent locks, because the data is sensitive and the two auth
 * systems are different:
 *
 *   1. `requireAdminRole(['admin'])` — the env-credential `/admin` cookie
 *      (also enforced by the proxy for every `/admin/*` path).
 *   2. `getStaffIdentity()` — a verified **Supabase** session whose token
 *      carries `app_metadata.staff = true`.
 *
 * The second lock is the one that matters for the data: every read/write here
 * runs on the session-bound client, and the tables' RLS policies are
 * staff-scoped. Without a Supabase staff session the queues come back empty
 * and writes are rejected — so the page shows a sign-in prompt instead of
 * pretending it has data.
 */
export default async function ModerationPage() {
  // This page reads the env-credential cookie and the Supabase session, so it
  // is request-time by definition. `connection()` moves the render into
  // Next.js's dynamic stage, where the synchronous clock reads inside
  // `verifyAdminSession` / the Supabase auth client (JWT expiry checks) are
  // legal rather than an "unstable value Date.now()" prerender error.
  await connection();

  const role = await requireAdminRole(['admin']);

  const staff = await getStaffIdentity();

  if (!staff) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col">
        <Navbar />
        <AdminShell
          role={role}
          title="Moderation & reports triage"
          subtitle="Complaints, abuse reports, quality claims and community content."
        >
          <div className="max-w-xl rounded-2xl border border-amber-900/60 bg-amber-950/30 p-6">
            <div className="flex items-center gap-2 text-amber-300">
              <Lock className="h-5 w-5" />
              <h1 className="text-lg font-bold">Staff sign-in required</h1>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              The moderation desk reads complaints, reports and claims through
              row-level security, which requires a signed-in Supabase staff
              account (<span className="font-mono">app_metadata.staff = true</span>). Your admin
              cookie alone is not enough.
            </p>
            <Link
              href="/login?next=/admin/moderation"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-ss-orange px-4 py-2.5 text-sm font-bold text-white hover:bg-ss-orange-2"
            >
              Sign in as staff
            </Link>
          </div>
        </AdminShell>
      </div>
    );
  }

  const queues = await getModerationQueues();
  const total =
    queues.complaints.length +
    queues.reports.length +
    queues.claims.length +
    queues.questions.length +
    queues.buyRequirements.length;

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <Navbar />
      <AdminShell
        role={role}
        title="Moderation & reports triage"
        subtitle={
          <>
            Complaints, abuse reports, quality claims and community content —{' '}
            <span className="font-mono text-slate-300">{total}</span> items in the queues.
          </>
        }
        actions={<AdminLogoutButton />}
      >
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-xs leading-relaxed text-slate-400">
          Signed in as staff <span className="font-mono text-slate-200">{staff.email ?? staff.id.slice(0, 8)}</span>.
          Reporter names, mobiles and RFQ references shown here are <strong className="text-slate-200">private</strong> —
          they are never exposed on any public page, and every read/write is enforced by the staff-only RLS policies.
        </div>

        <ModerationClient queues={queues} />
      </AdminShell>
    </div>
  );
}
