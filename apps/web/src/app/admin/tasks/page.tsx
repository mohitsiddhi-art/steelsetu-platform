import { connection } from 'next/server';
import Navbar from '@/components/layout/Navbar';
import { requireAdminRole } from '@/services/adminGuard';
import AdminShell, { PlannedPanel } from '@/components/admin/AdminShell';

export const instant = false;

export const metadata = {
  title: 'Tasks & follow-ups — Planned',
  robots: { index: false, follow: false },
};

/**
 * `/admin/tasks` — a **slot**, not a feature.
 *
 * Nothing is read and nothing is written. It exists so the console's shape is
 * visible, and it says plainly that no task workflow exists yet rather than
 * showing an empty board that looks like a broken one.
 */
export default async function AdminTasksPage() {
  // Reads the env-credential cookie, so the render is request-time.
  await connection();
  const role = await requireAdminRole(['admin']);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <Navbar />
      <AdminShell
        role={role}
        title="Tasks & follow-ups"
        subtitle="A planned slot in the console. No workflow is attached to it yet."
      >
        <PlannedPanel
          label="Tasks & follow-ups"
          icon="tasks"
          detail="A follow-up queue would let the desk park an inquiry, a quote or a payment reminder against an owner and a due date. It is deliberately not built yet: the schema has no task table, and inventing a board with sample rows would misrepresent the desk's actual workload."
        />
      </AdminShell>
    </div>
  );
}
