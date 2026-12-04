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
        <SteelsetuLogo tone="dark" variant="full" size={38} />
        <nav className="ss-no-scrollbar flex items-center gap-4 overflow-x-auto text-sm text-slate-300 md:gap-6">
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
        <div className="flex items-center gap-3">
          <LanguageToggle />
          {staff ? (
            <>
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-300 border border-emerald-900/70 bg-emerald-950/40 px-2.5 py-1 rounded-md">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                {staff.email ?? 'Staff'}
              </span>
              <form action={signOutAction}>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 bg-slate-800 text-slate-300 border border-slate-700 rounded-md hover:bg-slate-700 hover:text-white transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Log out
                </button>
              </form>
            </>
          ) : (
            <>
              <span className="text-xs px-2.5 py-1 bg-slate-800 text-slate-400 border border-slate-700 rounded-md">
                B2B Trade Portal
              </span>
              <Link
                href="/login"
                className="text-xs px-2.5 py-1 bg-blue-600/90 text-white border border-blue-500 rounded-md hover:bg-blue-500 transition-colors"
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
