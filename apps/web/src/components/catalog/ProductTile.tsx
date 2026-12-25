'use client';

import Image from 'next/image';
import { useState } from 'react';
import type { SteelProduct } from '@/types/steel';
import { productImageSrc, tileThemeFor, type TileGlyph } from '@/lib/storefront';

/**
 * The visual for a product.
 *
 * The catalogue carries no photography for every SKU — `products.image_url` is
 * NULL for most rows; **17 of 87** rows carry a real WebP photo (5 of the 25 hub
 * pages, plus 12 merged siblings shown inside a hub's family block) — so this
 * renders a **generated** tile instead of an empty box: a
 * deterministic palette, profile pattern and glyph, keyed off the SKU (see
 * `lib/storefront.ts`). Same SKU ⇒ same tile, on every render and on every page.
 *
 * It is deliberately **asset-free**: CSS gradients plus one inline SVG, so there
 * is nothing to download, nothing to add to `public/`, and no change to the CSP
 * or `next.config.ts`.
 *
 * A real photo wins the moment one exists: a **local** `imageUrl` (`/…`, i.e.
 * `/images/products/<sku>.webp`) is rendered through `next/image`, and if that
 * file is missing or fails to load, the tile takes over again — a product never
 * renders as a broken image. That is why this is a client component: the
 * fallback needs an `onError`.
 *
 * Remote hosts are intentionally not handled; they would need
 * `images.remotePatterns`, which is a deploy-config decision.
 */

interface ProductTileProps {
  product: SteelProduct;
  /** `card` for catalogue cards, `hero` for the detail page, `strip` for marketing. */
  variant?: 'card' | 'hero' | 'strip';
  className?: string;
}

const ASPECT: Record<NonNullable<ProductTileProps['variant']>, string> = {
  card: 'aspect-[16/7]',
  hero: 'aspect-[16/6]',
  strip: 'aspect-[16/6]',
};

const SIZES: Record<NonNullable<ProductTileProps['variant']>, string> = {
  card: '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw',
  hero: '(max-width: 1024px) 100vw, 60vw',
  strip: '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw',
};

/** A single monotone glyph per steel family, drawn with the palette accent. */
function Glyph({ glyph }: { glyph: TileGlyph }) {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.4,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (glyph) {
    case 'bar': // ribbed rebar — a stack of bars with ribs
      return (
        <g {...common}>
          <path d="M6 15h12M6 18.5h12" />
          <path d="M9 4.5v13M13 4.5v13M17 4.5v13" strokeWidth={1.1} />
        </g>
      );
    case 'coil': // a coiled strip, seen end-on
      return (
        <g {...common}>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="5.2" strokeWidth={1.1} />
          <circle cx="12" cy="12" r="2.4" strokeWidth={1.1} />
        </g>
      );
    case 'sheet': // profiled roofing sheet — a wave
      return (
        <g {...common}>
          <path d="M4 9.5c2.6-2.4 5.4 2.4 8 0s5.4 2.4 8 0" />
          <path d="M4 14.5c2.6-2.4 5.4 2.4 8 0s5.4 2.4 8 0" strokeWidth={1.1} />
        </g>
      );
    case 'section': // an I-beam section
      return (
        <g {...common}>
          <path d="M6 5h12M6 19h12M12 5v14" />
        </g>
      );
    case 'fixing': // a fastener
    default:
      return (
        <g {...common}>
          <circle cx="12" cy="12" r="4.6" />
          <path d="M12 3.4v2.6M12 18v2.6M4.6 12h2.4M17 12h2.4M6.8 6.8l1.8 1.8M15.4 15.4l1.8 1.8M17.2 6.8l-1.8 1.8M8.6 15.4l-1.8 1.8" strokeWidth={1.1} />
        </g>
      );
  }
}

export default function ProductTile({
  product,
  variant = 'card',
  className = '',
}: ProductTileProps) {
  // Set when a real photo exists but could not be loaded, so the generated tile
  // takes over rather than leaving a broken-image box in the catalogue.
  const [imageFailed, setImageFailed] = useState(false);

  const aspect = ASPECT[variant];
  const frame = `relative overflow-hidden rounded-xl border border-slate-800/70 bg-slate-950 ${aspect}`;

  const src = productImageSrc(product.imageUrl);

  if (src && !imageFailed) {
    return (
      <div className={`${frame} ${className}`}>
        <Image
          src={src}
          alt={product.name}
          fill
          sizes={SIZES[variant]}
          className="object-cover"
          onError={() => setImageFailed(true)}
        />
      </div>
    );
  }

  const { palette, pattern, glyph, angle, pitch } = tileThemeFor(product);

  // Layered purely with CSS: base panel, the profile motif, and a soft metal
  // sweep. No ids, so two of these on one page can never collide.
  const backgroundImage = [
    `radial-gradient(120% 80% at 12% -10%, ${palette.accent}33, transparent 62%)`,
    `linear-gradient(115deg, transparent 40%, ${palette.accent}1f 50%, transparent 60%)`,
    `repeating-linear-gradient(${angle + 90}deg, ${palette.accentDim}1a 0 ${pattern === 'ribbed' ? 3 : 2}px, transparent ${pattern === 'ribbed' ? 3 : 2}px ${pitch}px)`,
    `linear-gradient(135deg, ${palette.from}, ${palette.to})`,
  ].join(', ');

  const glyphSize = variant === 'hero' ? 'h-24 w-24' : 'h-16 w-16';

  return (
    <div
      className={`${frame} ${className}`}
      style={{ backgroundImage }}
      role="img"
      aria-label={`${product.name} — ${product.sku} visual`}
    >
      {/* Decorative: the label on the container already describes the tile. */}
      <span
        aria-hidden="true"
        className={`absolute right-3 top-1/2 -translate-y-1/2 ${glyphSize}`}
        style={{ color: palette.accent, opacity: 0.55 }}
      >
        <svg viewBox="0 0 24 24" className="h-full w-full">
          <Glyph glyph={glyph} />
        </svg>
      </span>

      <span
        aria-hidden="true"
        className="absolute bottom-2 left-3 font-mono text-[10px] uppercase tracking-wider text-white/55"
      >
        {product.sku}
      </span>

      {variant !== 'card' && (
        <span
          aria-hidden="true"
          className="absolute left-3 top-2 font-mono text-[10px] uppercase tracking-widest text-white/45"
        >
          {pattern}
        </span>
      )}
    </div>
  );
}
