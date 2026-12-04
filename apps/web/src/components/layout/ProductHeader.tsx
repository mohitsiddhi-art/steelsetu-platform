'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronDown, Menu, X, Phone } from 'lucide-react';
import SteelsetuLogo from '@/components/brand/SteelsetuLogo';
import LanguageToggle from '@/components/brand/LanguageToggle';
import { PRODUCT_NAV_ITEMS } from '@/lib/nav';

/**
 * The clean product & community layer header.
 *
 * Sticky, solid white, compact. Deliberately a different visual language
 * from the marketing header — no transparency, no glass, no 3D. The product
 * layer is about reading data, so the chrome stays out of the way.
 */

export default function ProductHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [menuOpen]);

  return (
    <>
      <header
        className={`sticky top-0 z-50 border-b bg-white/95 backdrop-blur-md transition-shadow ${
          scrolled ? 'border-ss-line shadow-sm' : 'border-transparent'
        }`}
      >
        <div className="ss-container">
          <div className="flex h-16 items-center justify-between gap-4">
            <SteelsetuLogo tone="light" animated={false} compact />

            <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
              {PRODUCT_NAV_ITEMS.map((item) =>
                item.items ? (
                  <div
                    key={item.href}
                    className="group relative"
                    onMouseEnter={() => setToolsOpen(true)}
                    onMouseLeave={() => setToolsOpen(false)}
                  >
                    <button
                      type="button"
                      onClick={() => setToolsOpen((v) => !v)}
                      aria-expanded={toolsOpen}
                      aria-haspopup="true"
                      className="flex items-center gap-1 rounded-lg px-3 py-2 text-[0.85rem] font-medium text-ss-muted transition-colors hover:bg-ss-light hover:text-ss-text"
                    >
                      {item.label}
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <div
                      className={`${
                        toolsOpen ? 'block' : 'hidden'
                      } absolute left-0 top-full z-50 w-60 pt-2 group-focus-within:block`}
                    >
                      <div className="rounded-2xl border border-ss-line bg-white p-2 shadow-xl">
                        {item.items.map((sub) => (
                          <Link
                            key={sub.href}
                            href={sub.href}
                            onClick={() => setToolsOpen(false)}
                            className="block rounded-lg px-3 py-2 text-[0.85rem] font-medium text-ss-muted transition-colors hover:bg-ss-light hover:text-ss-text"
                          >
                            {sub.label}
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="rounded-lg px-3 py-2 text-[0.85rem] font-medium text-ss-muted transition-colors hover:bg-ss-light hover:text-ss-text"
                  >
                    {item.label}
                  </Link>
                )
              )}
            </nav>

            <div className="flex items-center gap-2.5">
              <LanguageToggle className="hidden md:inline-flex !border-ss-line !bg-ss-light" />

              <a
                href="https://wa.me/919883051500"
                target="_blank"
                rel="noopener noreferrer"
                className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-[0.8rem] font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 sm:inline-flex"
              >
                <Phone className="h-3.5 w-3.5" />
                WhatsApp
              </a>

              <Link
                href="/user-login?intent=post"
                className="hidden rounded-full bg-ss-orange px-4 py-2 text-[0.8rem] font-semibold text-white transition-colors hover:bg-ss-orange-2 md:inline-flex"
              >
                Post Your Requirement
              </Link>

              <Link
                href="/user-login"
                className="rounded-full border border-ss-line bg-white px-4 py-2 text-[0.8rem] font-semibold text-ss-text transition-colors hover:border-ss-blue hover:text-ss-blue"
              >
                Login
              </Link>

              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                className="ss-tap inline-flex items-center justify-center rounded-lg border border-ss-line bg-white text-ss-text lg:hidden"
                aria-label="Open menu"
                aria-expanded={menuOpen}
              >
                <Menu className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-ss-ink/50 backdrop-blur-sm"
          />
          <div className="absolute inset-y-0 right-0 w-[min(20rem,88vw)] overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="mb-8 flex items-center justify-between">
              <SteelsetuLogo tone="light" animated={false} size={34} />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="ss-tap inline-flex items-center justify-center rounded-lg border border-ss-line text-ss-text"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex flex-col gap-1" aria-label="Mobile">
              {PRODUCT_NAV_ITEMS.map((item) =>
                item.items ? (
                  <div key={item.href} className="pt-2">
                    <Link
                      href={item.href}
                      onClick={() => setMenuOpen(false)}
                      className="ss-eyebrow block rounded-lg px-3 py-2 text-ss-muted transition-colors hover:text-ss-text"
                    >
                      {item.label}
                    </Link>
                    <div className="ml-3 flex flex-col gap-1 border-l border-ss-line pl-3">
                      {item.items.map((sub) => (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          onClick={() => setMenuOpen(false)}
                          className="rounded-lg px-3 py-2.5 text-[0.95rem] font-medium text-ss-text transition-colors hover:bg-ss-light"
                        >
                          {sub.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                ) : (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className="rounded-lg px-3 py-3 text-base font-medium text-ss-text transition-colors hover:bg-ss-light"
                  >
                    {item.label}
                  </Link>
                )
              )}
            </nav>

            <div className="mt-6 flex flex-col gap-3">
              <LanguageToggle className="self-start !border-ss-line !bg-ss-light" />
              <Link
                href="/user-login?intent=post"
                onClick={() => setMenuOpen(false)}
                className="rounded-full bg-ss-orange px-5 py-3 text-center text-sm font-semibold text-white"
              >
                Post Your Requirement
              </Link>
              <a
                href="https://wa.me/919883051500"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm font-semibold text-emerald-700"
              >
                <Phone className="h-4 w-4" />
                +91 98830 51500
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
