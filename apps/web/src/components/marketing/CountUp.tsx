'use client';

import { useEffect, useRef, useState } from 'react';
import useInViewOnce from '@/lib/useInViewOnce';

/**
 * Animate a number from 0 to its target when it scrolls into view.
 *
 * The animation is driven by `requestAnimationFrame` with an ease-out curve,
 * and it uses `tabular-nums` so the digits do not jitter the layout as they
 * change width.
 *
 * `prefers-reduced-motion` is honoured: the final value is written straight
 * to the DOM, with no tweening.
 *
 * THE RENDERED VALUE IS THE REAL VALUE. The counter used to start from a
 * literal `0` in `useState`, which meant the server-rendered HTML — everything
 * a crawler, a link preview or a reader without JavaScript sees — carried
 * `0 Mill & brand references`, `0 Catalogue items`, and so on. A false zero is
 * worse than a missing figure: it asserts the directory is empty. The state now
 * initialises to `value`, so the true number is in the markup, and the tween
 * only rewinds to zero when the section is genuinely below the fold at mount
 * (i.e. when the reader is going to watch it count up anyway).
 */
export default function CountUp({
  value,
  duration = 1800,
  decimals = 0,
  prefix = '',
  suffix = '',
  className = '',
}: {
  value: number;
  duration?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInViewOnce(ref);
  // Start at the real value so the server HTML is truthful.
  const [display, setDisplay] = useState(value);
  const started = useRef(false);
  // Whether the element was already on screen at hydration. Captured in a
  // mount effect that runs before the observer can fire.
  const visibleAtMount = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    visibleAtMount.current = rect.top < window.innerHeight && rect.bottom > 0;
  }, []);

  useEffect(() => {
    if (!inView || started.current) return;
    started.current = true;

    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Already on screen when the page loaded: keep the true number on screen
    // rather than rewinding it to zero and counting back up under the reader.
    if (reduce || visibleAtMount.current) {
      setDisplay(value);
      return;
    }

    let frame = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      // easeOutCubic — fast start, gentle settle.
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(value * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => {
      if (frame) cancelAnimationFrame(frame);
    };
  }, [inView, value, duration]);

  return (
    <span ref={ref} className={`ss-tabular ${className}`}>
      {prefix}
      {display.toFixed(decimals)}
      {suffix}
    </span>
  );
}
