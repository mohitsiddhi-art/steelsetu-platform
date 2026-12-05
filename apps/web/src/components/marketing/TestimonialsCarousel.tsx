'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Layers,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import Reveal from './Reveal';

/**
 * Section 7 — "Why Buyers Use the Desk".
 *
 * This replaced a testimonial carousel whose quotes and people were invented
 * (three named buyers in Hyderabad, Raipur and Pune, plus a five-star rating).
 * Rather than dress up invented praise, the section now states what the desk
 * actually provides — each claim is checkable elsewhere on the site — and says
 * plainly that there are no testimonials yet.
 *
 * The carousel mechanics are unchanged: pointer drag, arrow buttons and
 * keyboard support.
 */
interface Capability {
  icon: LucideIcon;
  title: string;
  body: string;
}

const CAPABILITIES: Capability[] = [
  {
    icon: Layers,
    title: 'One requirement, one place',
    body: 'Compare grades side by side — Fe 500D against Fe 550D, IS 277 against IS 513 — with the mill reference and specification attached to each listing. No more carrying four supplier chats in your head.',
  },
  {
    icon: BadgeCheck,
    title: 'Rates that say what they are',
    body: 'Every figure on Steelsetu is indicative and excludes GST and freight, and the catalogue now shows "rate on request" where no rate is published rather than printing a zero. Confirm before you commit to a load.',
  },
  {
    icon: Truck,
    title: 'Built for the Burrabazar lane',
    body: 'The desk works the Bengal trade lines — Kolkata, Howrah, Durgapur, Jamshedpur — and the brand pages are a mill reference, not a dealership claim.',
  },
  {
    icon: Calculator,
    title: 'Tools before you enquire',
    body: 'Weight, GST, landed cost, gauge, margin and dispatch calculators are open without a login, so you can build the number before the first call.',
  },
];

export default function TestimonialsCarousel() {
  const [index, setIndex] = useState(0);
  const [drag, setDrag] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pointerStart = useRef<{ x: number; index: number } | null>(null);

  const go = useCallback((delta: number) => {
    setIndex((prev) => (prev + delta + CAPABILITIES.length) % CAPABILITIES.length);
  }, []);

  // Keyboard support when the slider has focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  const onPointerDown = (e: React.PointerEvent) => {
    pointerStart.current = { x: e.clientX, index };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointerStart.current) return;
    setDrag(e.clientX - pointerStart.current.x);
  };

  const onPointerUp = () => {
    if (!pointerStart.current) return;
    const threshold = 60;
    if (drag < -threshold) go(1);
    else if (drag > threshold) go(-1);
    pointerStart.current = null;
    setDrag(0);
  };

  return (
    <section
      data-layer="marketing"
      className="relative py-24"
      aria-labelledby="testimonials-heading"
    >
      <div className="ss-container">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="ss-eyebrow text-ss-orange">The Desk</p>
          <h2
            id="testimonials-heading"
            className="ss-h2 mt-3 text-3xl text-white sm:text-4xl"
          >
            Why Buyers Use the Desk
          </h2>
          <p className="mt-4 text-[0.9rem] leading-relaxed text-slate-400">
            No testimonials yet — as a young desk we would rather show you the directory and the
            tools than dress up invented praise. These four things are checkable on this site
            today.
          </p>
        </Reveal>

        <Reveal delay={80} className="mt-12">
          <div
            className="relative mx-auto max-w-3xl"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
            style={{ cursor: 'grab' }}
          >
            <div
              ref={trackRef}
              className="overflow-hidden"
              style={{ touchAction: 'pan-y' }}
            >
              <div
                className="flex transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
                style={{
                  transform: `translate3d(calc(${-index * 100}% + ${drag}px), 0, 0)`,
                }}
              >
                {CAPABILITIES.map((c) => (
                  <figure key={c.title} className="w-full shrink-0 px-1">
                    <div className="ss-glass ss-hairline relative min-h-[19rem] rounded-3xl p-8 sm:p-11">
                      <c.icon
                        className="absolute right-9 top-8 h-16 w-16 text-white/[0.05]"
                        aria-hidden="true"
                      />

                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-ss-blue/15">
                        <c.icon className="h-5 w-5 text-ss-blue" aria-hidden="true" />
                      </span>

                      <h3 className="mt-5 text-[1.05rem] font-semibold text-white sm:text-[1.15rem]">
                        {c.title}
                      </h3>
                      <p className="mt-3 text-[0.94rem] leading-relaxed text-slate-300">
                        {c.body}
                      </p>
                    </div>
                  </figure>
                ))}
              </div>
            </div>

            {/* Arrows */}
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Previous"
              className="ss-tap absolute -left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-ss-graphite/80 text-white backdrop-blur-md transition-colors hover:bg-ss-graphite sm:-left-5"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Next"
              className="ss-tap absolute -right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-ss-graphite/80 text-white backdrop-blur-md transition-colors hover:bg-ss-graphite sm:-right-5"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Dots */}
          <div
            className="mt-8 flex items-center justify-center gap-2"
            role="tablist"
            aria-label="Choose a slide"
          >
            {CAPABILITIES.map((c, i) => (
              <button
                key={c.title}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={c.title}
                onClick={() => setIndex(i)}
                className={`h-2 rounded-full transition-all duration-300 ${
                  i === index
                    ? 'w-7 bg-ss-orange'
                    : 'w-2 bg-white/20 hover:bg-white/40'
                }`}
              />
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
