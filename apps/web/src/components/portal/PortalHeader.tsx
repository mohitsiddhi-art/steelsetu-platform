'use client';

import Link from 'next/link';
import { ArrowLeft, Globe, Lock, LogOut, UserRound } from 'lucide-react';
import { portalSignOutAction } from '@/app/actions/portalAuth';
import { usePortalLang } from '@/components/portal/PortalLangProvider';
import { DASHBOARD_COPY, OVERVIEW_COPY } from '@/lib/portalCopy';
import SteelsetuLogo from '@/components/brand/SteelsetuLogo';

/**
 * The portal's top bar.
 *
 * This is Layer 2 (the clean product layer), so the treatment is white and
 * flat — no glass, no aurora, no 3D. The brand mark is rendered un-animated
 * because a rotating emblem in a work surface is noise.
 *
 * The greeting is the spec's "Hello, [First Name]" — it is the single most
 * prominent element on the page, sitting next to the Logout button so the
 * two ends of the session are in the same line of sight.
 */
export default function PortalHeader({
  firstName,
  role,
}: {
  firstName: string;
  role: 'buyer' | 'seller';
}) {
  const { lang, setLang, t } = usePortalLang();

  return (
    <header className="sticky top-0 z-40 border-b border-ss-line bg-white/90 backdrop-blur-md">
      <div className="ss-container">
        <div className="flex h-16 items-center justify-between gap-3 sm:h-[4.5rem]">
          {/* Brand + back link */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            {/* The logo renders its own link to the home page, so it must not
                be wrapped in another one — nesting anchors is invalid HTML
                and breaks hydration.
                The full lockup is ~200px wide and cannot fit a phone alongside
                the actions, so below `sm` only the mark is shown. */}
            <SteelsetuLogo tone="light" variant="icon" size={32} className="shrink-0 sm:hidden" />
            <SteelsetuLogo
              tone="light"
              animated={false}
              compact
              size={34}
              className="shrink-0 max-sm:hidden"
            />
            <span className="hidden h-6 w-px bg-ss-line sm:block" aria-hidden="true" />
            {/* Only from `lg`: with the logo and the private-ERP button in the same
                cluster there is no room for it earlier, and it used to WRAP to
                three lines instead of yielding (measured 56px tall at ≤768px).
                `nowrap` keeps it one line wherever it does appear. */}
            <Link
              href="/"
              className="ss-tap hidden items-center gap-1.5 whitespace-nowrap text-[0.78rem] font-semibold text-ss-muted transition-colors hover:text-ss-blue lg:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {t(DASHBOARD_COPY.backToSite.en, DASHBOARD_COPY.backToSite.hi)}
            </Link>
            {/* The doorway to the OTHER layer. It says what it is and that it is
                private, because "Trade Desk" read as another marketplace page —
                a seller needs to know they are leaving the Seller Centre for
                their own books. */}
            <Link
              href="/trade-desk"
              title={t(DASHBOARD_COPY.erpPrivateCue.en, DASHBOARD_COPY.erpPrivateCue.hi)}
              aria-label={t(DASHBOARD_COPY.erpPrivateCue.en, DASHBOARD_COPY.erpPrivateCue.hi)}
              className="ss-tap inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-ss-orange/50 bg-ss-orange/10 px-2.5 py-1.5 text-[0.78rem] font-bold text-ss-orange transition-colors hover:bg-ss-orange/20 sm:px-3"
            >
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">{t(DASHBOARD_COPY.erpLinkShort.en, DASHBOARD_COPY.erpLinkShort.hi)}</span>
              <span className="hidden sm:inline">
                {t(DASHBOARD_COPY.erpLink.en, DASHBOARD_COPY.erpLink.hi)}
              </span>
              <span className="hidden rounded-full bg-ss-orange/15 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide lg:inline">
                {t(DASHBOARD_COPY.erpPrivate.en, DASHBOARD_COPY.erpPrivate.hi)}
              </span>
            </Link>
          </div>

          {/* Greeting + role chip + actions.
              On a phone the greeting is dropped: the page body already leads
              with "Hello, <name>", and keeping it here is what used to squeeze
              the actions off the right edge. */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="hidden min-w-0 text-right sm:block">
              <p className="truncate text-[0.92rem] font-bold leading-tight text-ss-text sm:text-[1.05rem]">
                {t(DASHBOARD_COPY.greeting.en, DASHBOARD_COPY.greeting.hi)}{' '}
                {firstName}
              </p>
              <p className="mt-0.5 hidden items-center justify-end gap-1 text-[0.68rem] font-semibold uppercase tracking-wider text-ss-muted sm:flex">
                <UserRound className="h-3 w-3" aria-hidden="true" />
                {role === 'seller'
                  ? t(DASHBOARD_COPY.sellerRole.en, DASHBOARD_COPY.sellerRole.hi)
                  : t(DASHBOARD_COPY.buyerRole.en, DASHBOARD_COPY.buyerRole.hi)}
              </p>
            </div>

            {/* Language toggle — the portal's own, so it stays in the light layer. */}
            <div
              className="inline-flex shrink-0 items-center rounded-full border border-ss-line bg-ss-light p-0.5 text-[0.7rem] font-semibold"
              role="group"
              aria-label="Language / भाषा"
            >
              <Globe className="mx-1.5 hidden h-3.5 w-3.5 text-ss-muted sm:block" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setLang('en')}
                aria-pressed={lang === 'en'}
                className={`rounded-full px-2 py-1 transition-colors sm:px-2.5 ${
                  lang === 'en'
                    ? 'bg-ss-blue text-white'
                    : 'text-ss-muted hover:text-ss-text'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('hi')}
                aria-pressed={lang === 'hi'}
                style={{ fontFamily: 'var(--ss-deva)' }}
                className={`rounded-full px-2 py-1 transition-colors sm:px-2.5 ${
                  lang === 'hi'
                    ? 'bg-ss-blue text-white'
                    : 'text-ss-muted hover:text-ss-text'
                }`}
              >
                {/* Same short label the marketing toggle uses below `sm`, so the
                    two headers read identically on a phone. */}
                <span className="sm:hidden">हि</span>
                <span className="hidden sm:inline">हिंदी</span>
              </button>
            </div>

            {/* Logout — a real form so the server action runs with the session. */}
            <form action={portalSignOutAction} className="shrink-0">
              <button
                type="submit"
                className="ss-tap inline-flex items-center gap-1.5 rounded-full border border-ss-line bg-white px-2.5 py-2 text-[0.78rem] font-semibold text-ss-text transition-colors hover:border-ss-orange hover:text-ss-orange-2 sm:px-4"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {/* The word only above `sm`; on a phone the icon carries it and
                    the label stays available to a screen reader. (Both spans
                    used to render the same text, so the label never hid.) */}
                <span className="hidden sm:inline">
                  {t(DASHBOARD_COPY.logout.en, DASHBOARD_COPY.logout.hi)}
                </span>
                <span className="sr-only sm:hidden">
                  {t(DASHBOARD_COPY.logout.en, DASHBOARD_COPY.logout.hi)}
                </span>
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* The role tagline sits under the bar on wide screens, where there is room. */}
      <p className="sr-only">
        {role === 'seller'
          ? OVERVIEW_COPY.sellerTitle.en
          : OVERVIEW_COPY.buyerTitle.en}
      </p>
    </header>
  );
}
