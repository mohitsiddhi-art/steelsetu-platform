import Navbar from '@/components/layout/Navbar';
import StaffPermissionsClient from '@/components/crm/StaffPermissionsClient';
import NotificationBell from '@/components/notifications/NotificationBell';
import { requireAdminRole } from '@/services/adminGuard';
import {
  getMyNotifications,
  getUnreadNotificationCount,
} from '@/services/notificationService';

export const instant = false;

export default async function StaffPermissionsPage() {
  // Second lock: `/staff` is reachable by either the `admin` or the `staff`
  // role; a visitor with neither (or no session) is redirected to sign in.
  await requireAdminRole(['admin', 'staff']);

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
      <div className="ss-container flex items-center justify-between py-5">
        <p className="text-sm font-semibold text-slate-300">Staff console</p>
        <NotificationBell items={notificationItems} unread={notificationUnread} />
      </div>
      <StaffPermissionsClient />
    </div>
  );
}
