'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2, Shield, ShieldCheck, Users } from 'lucide-react';
import { loadMembers, type ErpMember } from '@/services/crmService';

/**
 * Tenant members & roles.
 *
 * Reads the signed-in merchant's own membership rows from the database — there
 * is no browser storage and no hardcoded operator identity, so one merchant
 * never sees another's team. Granular per-permission toggles are deliberately
 * not shown: the database models access with membership roles
 * (`merchant_members.role`), so the role is what actually grants access.
 */
export default function StaffPermissionsClient() {
  const [members, setMembers] = useState<ErpMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await loadMembers();
        if (!cancelled) setMembers(data);
      } catch {
        if (!cancelled) setError('Could not load your team. Please reload.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-8 px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-6">
        <div>
          <Link
            href="/trade-desk"
            className="mb-2 inline-flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Trade Desk CRM
          </Link>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white md:text-3xl">
            <Shield className="h-6 w-6 text-blue-500" /> Team & Access
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Members of your own merchant. Roles are enforced by the database, so a role change is a real access change.
          </p>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-[11px] leading-relaxed text-slate-400">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
        <span>
          This list comes from your tenant&rsquo;s membership records only. Nothing about your team is stored in the
          browser, and no other merchant can see these members.
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-red-800 bg-red-950/60 px-3 py-2 text-xs text-red-300">{error}</div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/50">
        <table className="w-full text-left text-sm text-slate-300">
          <thead className="border-b border-slate-800 bg-slate-900 text-xs uppercase text-slate-400">
            <tr>
              <th className="px-6 py-4">Member</th>
              <th className="px-6 py-4">Role</th>
              <th className="px-6 py-4">Added</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-xs">
            {loading ? (
              <tr>
                <td colSpan={3} className="px-6 py-8 text-center text-slate-500">
                  <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                </td>
              </tr>
            ) : members.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-6 py-8 text-center text-slate-500">
                  <Users className="mx-auto mb-2 h-5 w-5 text-slate-600" />
                  <span className="font-semibold text-slate-400">No members to show.</span> A tenant is
                  created the first time a <span className="text-slate-300">merchant</span> account opens the
                  trade desk, with that account as its owner. A <span className="text-slate-300">staff</span>{' '}
                  console session never creates one — the ERP service refuses to mint a tenant for a staff
                  login — so a staff visit always shows an empty team here.
                </td>
              </tr>
            ) : (
              members.map((member) => (
                <tr key={member.userId} className="hover:bg-slate-800/40">
                  <td className="px-6 py-4 font-mono text-[11px] text-slate-400">
                    {member.userId.slice(0, 8)}…{member.userId.slice(-4)}
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold ${
                        member.role === 'owner'
                          ? 'border-purple-800 bg-purple-950 text-purple-400'
                          : 'border-blue-800 bg-blue-950 text-blue-400'
                      }`}
                    >
                      {member.role.toUpperCase()}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-slate-400">
                    {new Date(member.createdAt).toLocaleDateString('en-IN')}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="text-[10px] text-slate-500">
        Inviting a teammate by email needs a Supabase account first — that invite flow is a later step, not a fake form.
      </p>
    </main>
  );
}
