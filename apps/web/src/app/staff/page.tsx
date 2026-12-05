import Navbar from '@/components/layout/Navbar';
import StaffPermissionsClient from '@/components/crm/StaffPermissionsClient';
import NotificationBell from '@/components/notifications/NotificationBell';
import AdminShell from '@/components/admin/AdminShell';
import { requireAdminRole } from '@/services/adminGuard';
import {
  getMyNotifications,
  getUnreadNotificationCount,
} from '@/services/notificationService';

export const instant = false;

/**
 * `/staff` — permission screen.
 *
 * Reachable by either console role. Navigation comes from the shared registry
 * (`lib/adminNav.ts`), so a `staff` session sees only the entries its role may
 * open — the same rule the proxy and each page re-check on their own.
 */
export default async function StaffPermissionsPage() {
  // Second lock: `/staff` is reachable by either the `admin` or the `staff`
  // role; a visitor with neither (or no session) is redirected to sign in.
  const role = await requireAdminRole(['admin', 'staff']);

  // Staff sign in with the env-credential cookie rather than a Supabase session,
  // so this feed is empty until a row is addressed to a staff account. The bell
  // is shown anyway — an empty feed is honest, a missing bell is a surprise.
  const [notificationItems, notificationUnread] = await Promise.all([
    getMyNotifications(8),
    getUnreadNotificationCount(),
  ]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <Navbar />
      <div className="ss-container flex items-center justify-end pt-6">
        <NotificationBell items={notificationItems} unread={notificationUnread} />
      </div>
      <AdminShell
        role={role}
        title="Staff permissions"
        subtitle="Console access for the trade desk. A staff session may open this screen and the desks its role lists — nothing wider."
      >
        <StaffPermissionsClient />
      </AdminShell>
    </div>
  );
}
