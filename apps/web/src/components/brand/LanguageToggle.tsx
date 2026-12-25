'use client';

import { Globe } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

/**
 * The site-wide language toggle — the marketing/product header uses it, and
 * that header is also the `/trade-desk` header.
 *
 * The label keeps **EN first in both languages**. It used to flip to `हि | EN`
 * once हिन्दी was active, so the same control read differently here than on
 * `/dashboard`, whose toggle is always EN-first. The active side is marked with
 * colour instead of by swapping the sides.
 *
 * A phone gets a tighter pill (no globe, less padding) so the header's
 * right-hand actions are not pushed off the screen.
 */
export default function LanguageToggle({ className = '' }: { className?: string }) {
  const { locale, toggleLocale } = useLanguage();

  return (
    <button
      type="button"
      onClick={toggleLocale}
      className={`ss-tap inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-white backdrop-blur-md transition-colors hover:bg-white/10 sm:gap-1.5 sm:px-3 ${className}`}
      aria-label={locale === 'en' ? 'Switch language to Hindi' : 'Switch language to English'}
    >
      {/* The globe is dropped on a phone so the header's actions stop clipping. */}
      <Globe className="hidden h-3.5 w-3.5 shrink-0 text-ss-orange sm:block" />
      <span className={locale === 'en' ? 'text-ss-orange' : 'text-white/60'}>EN</span>
      <span className="text-white/30">|</span>
      <span
        style={{ fontFamily: 'var(--ss-deva)' }}
        className={locale === 'hi' ? 'text-ss-orange' : 'text-white/60'}
      >
        हि
      </span>
    </button>
  );
}
