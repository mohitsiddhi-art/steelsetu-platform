import Link from 'next/link';
import { LogOut, ShieldCheck } from 'lucide-react';
import { signOutAction } from '@/app/actions/auth';
import { getStaffIdentity } from '@/services/authService';
import SteelsetuLogo from '@/components/brand/SteelsetuLogo';
import LanguageToggle from '@/components/brand/LanguageToggle';
import { PRODUCT_NAV_ITEMS } from '@/lib/nav';

/**
 * The site header.
 *
 * The staff block on the right is only rendered when a valid staff session is
 * present. The check is server-side and reads the *verified* claims, so the
 * link is not merely cosmetic: an anonymous visitor never sees a logout button
 * because there is no session to log out of.
 */
export default async function Navbar() {
  const staff = await getStaffIdentity();

  return (
    <header className="w-full border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
        {/* Mark only on a phone — the full lockup is ~200px and would squeeze
            the actions off the right edge. */}
        <SteelsetuLogo tone="dark" variant="icon" size={32} className="shrink-0 sm:hidden" />
        <SteelsetuLogo tone="dark" variant="full" size={38} className="shrink-0 max-sm:hidden" />
        <nav className="ss-no-scrollbar flex min-w-0 items-center gap-4 overflow-x-auto text-sm text-slate-300 md:gap-6">
          {/*
            The same shared list the marketing header renders — this header is a
            server component, so the grouped Tools entry collapses to a plain
            link to the hub (`/tools`), which is where the group's own landing
            page lives.
          */}
          {PRODUCT_NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="whitespace-nowrap transition-colors hover:text-white"
            >
              {item.label}
            </Link>
          ))}
          <Link
            href="/trade-desk"
            className="flex items-center gap-1.5 whitespace-nowrap transition-colors hover:text-white"
          >
            Trade Desk
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
          </Link>
        </nav>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <LanguageToggle />
          {staff ? (
            <>
              {/* The account chip must never be squeezed by the scrollable nav, so
                  it is `shrink-0` and clipping-free: the full address only appears
                  from `md` up, and a short word stands in below that. */}
              <span
                title={staff.email ?? 'Staff session'}
                className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-emerald-900/70 bg-emerald-950/40 px-2.5 py-1 text-xs text-slate-300 sm:inline-flex"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="md:hidden">Staff</span>
                <span className="hidden md:inline">{staff.email ?? 'Staff'}</span>
              </span>
              <form action={signOutAction}>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 bg-slate-800 text-slate-300 border border-slate-700 rounded-md hover:bg-slate-700 hover:text-white transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Log out</span>
                  <span className="sr-only sm:hidden">Log out</span>
                </button>
              </form>
            </>
          ) : (
            <>
              <span className="hidden whitespace-nowrap rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-400 md:inline-flex">
                B2B Trade Portal
              </span>
              <Link
                href="/login"
                className="whitespace-nowrap rounded-md border border-blue-500 bg-blue-600/90 px-2.5 py-1 text-xs text-white transition-colors hover:bg-blue-500"
              >
                Staff Login
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
