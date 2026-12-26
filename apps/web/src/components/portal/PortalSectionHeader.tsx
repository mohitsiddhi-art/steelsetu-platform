'use client';

import { usePathname } from 'next/navigation';
import { usePortalLang } from '@/components/portal/PortalLangProvider';
import { sectionCopy } from '@/lib/portalCopy';
import type { DashboardSection } from '@/types/platform';

/**
 * The heading block that opens every dashboard section.
 *
 * The title and description come from `SECTION_COPY` so the eight sections
 * read consistently, and the description is what tells a first-time user
 * what the section is actually for.
 */
export default function PortalSectionHeader({
  section,
  role,
  children,
}: {
  section: DashboardSection;
  /** Optional; otherwise derived from the URL. */
  role?: 'buyer' | 'seller';
  children?: React.ReactNode;
}) {
  const { t } = usePortalLang();
  const pathname = usePathname();

  // `/dashboard/[role]/…`. The role layout already refuses a URL whose segment
  // disagrees with the signed-in account, so the URL is a safe source here — and
  // deriving it keeps the eight call sites unchanged.
  const effectiveRole =
    role ?? (pathname?.startsWith('/dashboard/seller') ? 'seller' : 'buyer');

  const copy = sectionCopy(section, effectiveRole);

  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="ss-h2 text-2xl text-ss-text sm:text-[1.75rem]">
          {t(copy.title.en, copy.title.hi)}
        </h1>
        <p className="mt-2 max-w-2xl text-[0.88rem] leading-relaxed text-ss-muted">
          {t(copy.description.en, copy.description.hi)}
        </p>
      </div>
      {children}
    </div>
  );
}
