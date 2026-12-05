import { connection } from 'next/server';
import Navbar from '@/components/layout/Navbar';
import { requireAdminRole } from '@/services/adminGuard';
import AdminShell, { PlannedPanel } from '@/components/admin/AdminShell';

export const instant = false;

export const metadata = {
  title: 'Database analytics — Planned',
  robots: { index: false, follow: false },
};

/**
 * `/admin/analytics` — a **slot**, not a feature.
 *
 * No query runs on this page. It carries no chart, no sample series and no
 * figure at all, because an analytics screen that shows invented numbers is
 * worse than one that shows nothing.
 */
export default async function AdminAnalyticsPage() {
  await connection();
  const role = await requireAdminRole(['admin']);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <Navbar />
      <AdminShell
        role={role}
        title="Database analytics"
        subtitle="A planned slot in the console. No analytics query runs yet."
      >
        <PlannedPanel
          label="Database analytics"
          icon="analytics"
          detail="This is where cross-tenant roll-ups would live — rate movement, inquiry-to-order conversion, ageing drift, catalogue gaps. Nothing is computed here today, and every figure the console does show is read from live rows and labelled as such."
        />
      </AdminShell>
    </div>
  );
}
