import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getCurrentProfile } from '@/services/userService';
import Link from 'next/link';
import NotificationBell from '@/components/notifications/NotificationBell';
import {
  getMyNotifications,
  getUnreadNotificationCount,
} from '@/services/notificationService';

/**
 * The role-scoped shell for the dashboard tree.
 *
 * The `[role]` segment is part of the URL, which means it can be edited by
 * anyone. This layout checks it against the signed-in account's real role
 * and bounces a mismatch back to the account's own tree — a buyer cannot
 * reach a seller's workspace by typing the URL, and vice versa.
 *
 * The check lives in a layout rather than in each of the eight pages so
 * that a new section cannot forget it.
 */
export const instant = false;

export default async function DashboardRoleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ role: string }>;
}) {
  const { role: roleParam } = await params;

  // The role segment is compared against a session-bound profile, so this
  // subtree is request-time by definition. `connection()` also moves the
  // render into Next.js's dynamic stage, where the synchronous clock reads
  // inside the Supabase auth client (JWT expiry checks) are legal rather
  // than a "unstable value" prerender error.
  await connection();

  const profile = await getCurrentProfile();
  if (!profile) {
    redirect('/user-login?next=/dashboard');
  }

  const role = profile.role === 'seller' ? 'seller' : 'buyer';

  if (roleParam !== role) {
    redirect(`/dashboard/${role}`);
  }

  // Only the caller's own rows are visible (RLS); both reads never throw.
  const [notificationItems, notificationUnread] = await Promise.all([
    getMyNotifications(8),
    getUnreadNotificationCount(),
  ]);

  return (
    // Light, like the shell above it (`dashboard/layout.tsx` declares
    // `data-layer="product" bg-ss-light`) and like every page in the tree —
    // which all render `text-ss-text` / `text-ss-muted`, i.e. dark ink. The
    // near-black background this used to carry made those headings
    // dark-on-dark: `--ss-text` on `bg-slate-950` measures 1.08:1.
    // The app bar stays dark on purpose — it is a bar, not the page.
    <div className="flex min-h-screen flex-col bg-ss-light">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-ss-graphite/80 backdrop-blur-xl">
        <div className="ss-container flex h-14 items-center justify-between gap-3">
          <Link
            href={`/dashboard/${role}`}
            className="text-[0.8rem] font-semibold text-slate-300 hover:text-white"
          >
            {role === 'seller' ? 'Seller workspace' : 'Buyer workspace'}
          </Link>
          <NotificationBell items={notificationItems} unread={notificationUnread} />
        </div>
      </header>
      {children}
    </div>
  );
}
