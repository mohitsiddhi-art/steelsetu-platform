'use server';

import { revalidatePath } from 'next/cache';
import { markAllNotificationsRead, markNotificationRead } from '@/services/notificationService';

/**
 * Notification writes are server actions so the client never talks to
 * `public.notifications` directly — the column-level UPDATE(read_at) grant and
 * the `notifications_guard` trigger still apply underneath.
 */

export async function markNotificationReadAction(id: string): Promise<boolean> {
  const ok = await markNotificationRead(id);
  revalidatePath('/dashboard', 'layout');
  return ok;
}

export async function markAllNotificationsReadAction(): Promise<number> {
  const moved = await markAllNotificationsRead();
  revalidatePath('/dashboard', 'layout');
  return moved;
}
