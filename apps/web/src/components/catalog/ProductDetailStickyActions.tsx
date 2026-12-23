'use client';

import { useMemo, useRef, useState } from 'react';
import type { SteelProduct } from '@/types/steel';
import { seedSelection, variantFieldsFor, type VariantSelection } from '@/lib/variantConfig';
import { formatInr } from '@/lib/format';
import { unitLabel } from '@/lib/productDisplay';
import VariantConfigurator from '@/components/catalog/VariantConfigurator';
import ProductDetailRfq from '@/components/catalog/ProductDetailRfq';
import WhatsAppButton from '@/components/catalog/WhatsAppButton';
import { SlidersHorizontal } from 'lucide-react';

/**
 * Product-detail conversion actions.
 *
 * Holds the buyer's variant selection once and shares it between the desktop
 * sidebar (shown at `lg` and up, exactly as before) and a compact bar pinned to
 * the bottom of the viewport on smaller screens — where the sidebar would
 * otherwise sit below every other section and the quotation CTA would never be
 * seen. Both paths get the same specification, so the RFQ modal and the
 * WhatsApp deep link can never disagree.
 *
 * Purely presentational: nothing here writes to the database.
 */
export default function ProductDetailStickyActions({
  product,
  brandOptions = [],
}: {
  product: SteelProduct;
  brandOptions?: string[];
}) {
  const fields = useMemo(
    () => variantFieldsFor(product.category, brandOptions),
    [product.category, brandOptions]
  );
  // Seeded exactly like the standalone configurator, so a row-carried default
  // (e.g. a sheet's thickness/coating) still reaches both paths.
  const [variant, setVariant] = useState<VariantSelection>(() => seedSelection(product, fields));
  const [expanded, setExpanded] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // A null rate must read as "on request", never as ₹0.
  const rateOnRequest = product.rateOnRequest || !(product.pricePerTonInr > 0);

  function toggleSpec() {
    const next = !expanded;
    setExpanded(next);
    if (next) {
      requestAnimationFrame(() =>
        panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      );
    }
  }

  const shared = {
    product,
    brandOptions,
    variant,
    onVariantChange: setVariant,
  };

  return (
    <>
      {/* Desktop sidebar — unchanged placement and behaviour. */}
      <div className="hidden lg:block">
        <VariantConfigurator {...shared} />
      </div>

      {/* Mobile: the expandable configurator (collapsed by default). */}
      <div ref={panelRef} className="lg:hidden">
        <VariantConfigurator
          {...shared}
          collapsible
          expanded={expanded}
          onToggleExpanded={toggleSpec}
        />
      </div>

      {/* Mobile: the always-reachable action bar. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-slate-950/95 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Ex-mill rate</div>
            <div className="truncate font-mono text-sm font-bold text-white">
              {rateOnRequest ? (
                'Rate on request'
              ) : (
                <>
                  {formatInr(product.pricePerTonInr)}
                  <span className="ml-1 text-[10px] font-normal text-slate-500">
                    /{unitLabel(product)}
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={toggleSpec}
            aria-expanded={expanded}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-[10px] font-semibold text-slate-300 transition-colors hover:text-white"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {expanded ? 'Hide spec' : 'Configure spec'}
          </button>

          <div className="w-36 shrink-0">
            <ProductDetailRfq product={product} variant={variant} />
          </div>

          <div className="hidden w-28 shrink-0 sm:block">
            <WhatsAppButton product={product} variant={variant} size="sm" label="WhatsApp" />
          </div>
        </div>
      </div>
    </>
  );
}
