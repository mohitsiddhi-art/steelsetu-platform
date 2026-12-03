import Link from 'next/link';
import { connection } from 'next/server';
import Navbar from '@/components/layout/Navbar';
import AdminLogoutButton from '@/components/layout/AdminLogoutButton';
import ErpAuditClient from '@/components/admin/ErpAuditClient';
import { requireAdminRole } from '@/services/adminGuard';
import { getStaffIdentity } from '@/services/authService';
import { getStaffAuditSnapshot } from '@/services/auditService';
import { ArrowLeft, Lock, ScrollText } from 'lucide-react';

export const instant = false;

/**
 * `/admin/erp-audit` — Staff ERP Audit Trail & Integrity Desk (Module 4, M4-B).
 *
 * Read-only, and gated twice, because the data spans every tenant:
 *
 *   1. `requireAdminRole(['admin'])` — the env-credential `/admin` cookie (the
 *      proxy enforces it for every `/admin/*` path as well).
 *   2. `getStaffIdentity()` — a verified **Supabase** session whose token
 *      carries `app_metadata.staff = true`. This is the lock that matters for
 *      the data: every read runs on the session-bound client, so RLS decides
 *      what comes back. Without it the page renders a sign-in prompt and never
 *      calls the service.
 *
 * A non-staff visitor gets no data at all — not an empty table, no payload.
 */
export default async function ErpAuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Reads the admin cookie and the Supabase session (both of which consult the
  // clock), so the render is request-time by definition. `connection()` moves
  // it into Next.js's dynamic stage, where those reads are legal instead of an
  // "unstable value Date.now()" prerender error.
  await connection();

  await requireAdminRole(['admin']);

  const staff = await getStaffIdentity();

  if (!staff) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col">
        <Navbar />
        <div className="ss-container py-10">
          <div className="max-w-xl rounded-2xl border border-amber-900/60 bg-amber-950/30 p-6">
            <div className="flex items-center gap-2 text-amber-300">
              <Lock className="h-5 w-5" />
              <h1 className="text-lg font-bold">Staff sign-in required</h1>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              The audit desk reads every tenant&apos;s ledger and stock trails through row-level security, which requires
              a signed-in Supabase staff account (<span className="font-mono">app_metadata.staff = true</span>). Your
              admin cookie alone is not enough, and nothing is read until this lock passes.
            </p>
            <Link
              href="/login?next=/admin/erp-audit"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-ss-orange px-4 py-2.5 text-sm font-bold text-white hover:bg-ss-orange-2"
            >
              Sign in as staff
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // The paging cursor is the ONLY thing taken from the URL, and it is validated
  // before it reaches a query. PostgREST serialises a timestamptz with an offset
  // (`2026-12-03T01:51:33.123456+00:00`), so `Z` alone is not enough — an ISO
  // timestamp with either form is accepted, and anything else is dropped rather
  // than passed to PostgREST.
  const params = await searchParams;
  const rawBefore = Array.isArray(params.before) ? params.before[0] : params.before;
  const before =
    rawBefore && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(rawBefore)
      ? rawBefore
      : undefined;

  const snapshot = await getStaffAuditSnapshot({ before });

  // `getStaffAuditSnapshot` re-checks the same identity; a null here would mean
  // the session evaporated between the two calls, so fail closed rather than
  // render a half-built desk.
  if (!snapshot) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col">
        <Navbar />
        <div className="ss-container py-10">
          <p className="text-sm text-slate-300">Could not verify the staff session. Reload, or sign in again.</p>
        </div>
      </div>
    );
  }

  const findings = snapshot.integrity.ledger.issues.length + snapshot.integrity.stock.issues.length;

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <Navbar />
      <div className="ss-container py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
            >
              <ArrowLeft size={13} /> Back to cockpit
            </Link>
            <h1 className="mt-2 flex items-center gap-2 text-3xl font-extrabold">
              <ScrollText className="h-8 w-8 text-ss-orange" /> ERP Audit Trail &amp; Integrity
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Who changed what, when — across the document-status, order-status, stock and ledger trails, with a
              per-tenant roll-up and a double-entry and stock-balance check over the last{' '}
              <span className="font-mono text-slate-300">{snapshot.window}</span> rows of each.
            </p>
          </div>
          <AdminLogoutButton />
        </div>

        <div className="flex flex-wrap gap-3 text-xs">
          <span
            className={`rounded-xl border px-3 py-2 ${
              findings === 0 ? 'border-emerald-900/60 bg-emerald-950/20 text-emerald-300' : 'border-amber-900/60 bg-amber-950/20 text-amber-300'
            }`}
          >
            {findings === 0 ? 'Ledger & stock reconcile' : `${findings} integrity finding${findings === 1 ? '' : 's'}`}
          </span>
          <span className="rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-slate-300">
            <span className="font-mono">{snapshot.totals.total}</span> audit events in view
          </span>
          <span className="rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-slate-300">
            Read-only desk · append-only trails
          </span>
        </div>

        <ErpAuditClient snapshot={snapshot} />
      </div>
    </div>
  );
}
