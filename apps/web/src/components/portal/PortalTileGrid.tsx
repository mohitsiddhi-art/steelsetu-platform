'use client';

import Link from 'next/link';
import {
  ArrowUpRight,
  BadgeIndianRupee,
  BarChart3,
  BookOpen,
  Bookmark,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  FileText,
  LifeBuoy,
  Lock,
  MessageCircle,
  Package,
  Search,
  Settings,
  Settings2,
  ShoppingCart,
  Store,
  Users,
} from 'lucide-react';
import { usePortalLang } from '@/components/portal/PortalLangProvider';
import {
  DASHBOARD_COPY,
  PRIVATE_ERP_LINKS,
  dashboardCards,
  dashboardHref,
  erpTabHref,
} from '@/lib/portalCopy';
import { Tag, Target } from 'lucide-react';
import type { DashboardSection, ErpTabKey } from '@/types/platform';

/**
 * The post-login dashboard cards.
 *
 * A buyer sees the single eight-tile grid they always had.
 *
 * Both roles see the same eight, organised into the platform's **two layers**,
 * because a seller has two jobs on one account and they must not be confused:
 *   * **Marketplace — Seller Centre**: how buyers and the desk reach them;
 *   * **My Business ERP — private workspace**: their own khata/documents/stock,
 *     which no other tenant and no buyer can see.
 *
 * The layer is carried by more than a heading — the two halves use different
 * accent families (amber/blue vs emerald/slate), the private half sits on a
 * faint tinted panel, and every private tile carries a `Lock`. A colour change
 * alone would not survive a monochrome or high-contrast display, so the icon and
 * the word "Private" carry it too.
 *
 * Each tile is a real destination: marketplace tiles go through `dashboardHref`
 * (role-aware), private tiles deep-link into `/trade-desk?tab=…`.
 */

const SECTION_ICONS: Record<DashboardSection, typeof Bookmark> = {
  wishlist: Bookmark,
  inquiries: ClipboardList,
  rfqs: FileText,
  chat: MessageCircle,
  community: Users,
  tickets: LifeBuoy,
  searches: Search,
  settings: Settings,
  // Seller-only sections. They are reached from the portal nav, not from this
  // eight-tile grid, but the Record must still name an icon for each key.
  matched: Target,
  offers: Tag,
};

/** Mirrors the ERP's own `TabKey` list, so every deep-link target has an icon. */
const ERP_ICONS: Record<ErpTabKey, typeof BookOpen> = {
  pipeline: ShoppingCart,
  khata: BookOpen,
  documents: ClipboardList,
  stock: Package,
  registers: BadgeIndianRupee,
  ageing: Clock,
  reports: BarChart3,
  ca_export: FileSpreadsheet,
  settings: Settings2,
};

function GroupHeading({
  id,
  tone,
  icon: Icon,
  title,
  blurb,
}: {
  id: string;
  tone: 'marketplace' | 'erp';
  icon: typeof Store;
  title: string;
  blurb: string;
}) {
  return (
    <div className="mb-3 flex items-start gap-3">
      <span
        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
          tone === 'erp' ? 'bg-emerald-500/10 text-emerald-700' : 'bg-ss-blue/10 text-ss-blue'
        }`}
        aria-hidden="true"
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <h2 id={id} className="text-[0.95rem] font-bold leading-snug text-ss-text">
          {title}
        </h2>
        <p className="mt-0.5 text-[0.78rem] leading-relaxed text-ss-muted">{blurb}</p>
      </div>
    </div>
  );
}

export default function PortalTileGrid({
  role,
  counts,
}: {
  role: 'buyer' | 'seller';
  counts?: Partial<Record<DashboardSection, number>>;
}) {
  const { t } = usePortalLang();

  // The copy is role-specific: the buyer set describes buying, which is
  // somebody else's job on a seller's dashboard.
  const cards = dashboardCards(role);

  const marketplaceGrid = (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = SECTION_ICONS[card.key];
        const count = counts?.[card.key];
        const href = dashboardHref(role, card.key);

        return (
          <li key={card.key}>
            <Link href={href} className="ss-card-light group flex h-full flex-col p-5 focus-visible:outline-none">
              <div className="flex items-start justify-between gap-3">
                <span
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: `${card.accent}14`,
                    color: card.accent,
                  }}
                  aria-hidden="true"
                >
                  <Icon className="h-5 w-5" />
                </span>

                {count !== undefined && (
                  <span className="ss-tabular rounded-full bg-ss-light px-2.5 py-1 text-[0.72rem] font-bold text-ss-text">
                    {count}
                  </span>
                )}
              </div>

              <h3 className="mt-4 text-[0.95rem] font-bold leading-snug text-ss-text">
                {t(card.title, card.titleHi)}
              </h3>

              <p className="mt-1.5 flex-1 text-[0.8rem] leading-relaxed text-ss-muted">
                {t(card.description, card.descriptionHi)}
              </p>

              <span className="mt-4 inline-flex items-center gap-1 text-[0.76rem] font-bold text-ss-blue transition-colors group-hover:text-ss-blue-deep">
                {t('Open', 'खोलें')}
                <ArrowUpRight
                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden="true"
                />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );

  // Both roles get the two layers. A buyer's marketplace is the Buyer Centre and
  // a seller's is the Seller Centre, but the LAYER is the same idea, so the
  // grouping is not a seller-only affordance.
  const centreHeading =
    role === 'seller' ? DASHBOARD_COPY.sellerCentreHeading : DASHBOARD_COPY.buyerCentreHeading;
  const centreBlurb =
    role === 'seller' ? DASHBOARD_COPY.sellerCentreBlurb : DASHBOARD_COPY.buyerCentreBlurb;

  return (
    <div className="space-y-8">
      <section aria-labelledby="ss-layer-marketplace">
        <GroupHeading
          id="ss-layer-marketplace"
          tone="marketplace"
          icon={Store}
          title={t(centreHeading.en, centreHeading.hi)}
          blurb={t(centreBlurb.en, centreBlurb.hi)}
        />
        {marketplaceGrid}
      </section>

      <section aria-labelledby="ss-layer-erp">
        <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/40 p-4">
          <GroupHeading
            id="ss-layer-erp"
            tone="erp"
            icon={Lock}
            title={t(DASHBOARD_COPY.erpHeading.en, DASHBOARD_COPY.erpHeading.hi)}
            blurb={t(DASHBOARD_COPY.erpBlurb.en, DASHBOARD_COPY.erpBlurb.hi)}
          />
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {PRIVATE_ERP_LINKS.map((link) => {
              const Icon = ERP_ICONS[link.tab];
              return (
                <li key={link.tab}>
                  <Link
                    href={erpTabHref(link.tab)}
                    className="ss-card-light group flex h-full flex-col p-5 focus-visible:outline-none"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl"
                        style={{ backgroundColor: `${link.accent}14`, color: link.accent }}
                        aria-hidden="true"
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wide text-emerald-700">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        {t(DASHBOARD_COPY.erpPrivate.en, DASHBOARD_COPY.erpPrivate.hi)}
                      </span>
                    </div>

                    <h3 className="mt-4 text-[0.95rem] font-bold leading-snug text-ss-text">
                      {t(link.title, link.titleHi)}
                    </h3>

                    <p className="mt-1.5 flex-1 text-[0.8rem] leading-relaxed text-ss-muted">
                      {t(link.description, link.descriptionHi)}
                    </p>

                    <span className="mt-4 inline-flex items-center gap-1 text-[0.76rem] font-bold text-emerald-700 transition-colors group-hover:text-emerald-800">
                      {t(DASHBOARD_COPY.erpOpen.en, DASHBOARD_COPY.erpOpen.hi)}
                      <ArrowUpRight
                        className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </div>
  );
}
