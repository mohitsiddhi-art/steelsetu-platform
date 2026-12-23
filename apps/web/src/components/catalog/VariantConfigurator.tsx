'use client';

import { useMemo, useState } from 'react';
import type { SteelProduct } from '@/types/steel';
import {
  CUSTOM_BRAND,
  formatVariant,
  seedSelection,
  variantFieldsFor,
  type VariantField,
  type VariantSelection,
} from '@/lib/variantConfig';
import ProductDetailRfq from '@/components/catalog/ProductDetailRfq';
import WhatsAppButton from '@/components/catalog/WhatsAppButton';
import { ChevronDown } from 'lucide-react';

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-blue-500 focus:outline-none';
const LABEL_CLASS = 'mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500';

interface VariantConfiguratorProps {
  product: SteelProduct;
  brandOptions?: string[];
  /**
   * Controlled selection. When supplied the panel stops owning its own state, so
   * the mobile sticky bar and the desktop sidebar can share one selection.
   */
  variant?: VariantSelection;
  onVariantChange?: (next: VariantSelection) => void;
  /** Collapse the fields behind a toggle, keeping the summary visible. */
  collapsible?: boolean;
  /** Externally driven open state (used by the mobile "Configure spec" button). */
  expanded?: boolean;
  onToggleExpanded?: () => void;
}

/**
 * Category-aware variant panel for the product detail sidebar.
 *
 * Owns the buyer's variant selection in local state — or accepts one from a
 * parent — and feeds it to BOTH conversion paths, the RFQ modal
 * (`ProductDetailRfq`) and the WhatsApp deep link (`WhatsAppButton`), so the
 * same specification travels whichever way the buyer goes. It is presentational
 * only: nothing here writes to the database, and `price_basis` is untouched
 * (cut-to-size is carried as spec text).
 */
export default function VariantConfigurator({
  product,
  brandOptions = [],
  variant: controlledVariant,
  onVariantChange,
  collapsible = false,
  expanded: controlledExpanded,
  onToggleExpanded,
}: VariantConfiguratorProps) {
  const fields = useMemo(
    () => variantFieldsFor(product.category, brandOptions),
    [product.category, brandOptions]
  );
  const [internalVariant, setInternalVariant] = useState<VariantSelection>(() =>
    seedSelection(product, fields)
  );
  const [internalExpanded, setInternalExpanded] = useState(false);

  const variant = controlledVariant ?? internalVariant;
  const expanded = controlledExpanded ?? internalExpanded;
  // A non-collapsible panel is always open, exactly as before.
  const showFields = !collapsible || expanded;

  function setField(key: string, value: string) {
    const next = { ...variant, [key]: value };
    if (onVariantChange) onVariantChange(next);
    else setInternalVariant(next);
  }

  function toggleExpanded() {
    if (onToggleExpanded) onToggleExpanded();
    else setInternalExpanded((v) => !v);
  }

  const brandField = fields.find((f) => f.key === 'brand');
  const summary = formatVariant(variant, fields);

  function optionLabel(field: VariantField, option: string): string {
    if (field.key === 'brand' && option === CUSTOM_BRAND) return 'Custom / Any Mill…';
    return option;
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Configure your requirement
            </h2>
            <p className="mt-1 text-[10px] leading-tight text-slate-500">
              Optional — pick the variant you need. It is attached to your quotation and
              WhatsApp enquiry. Rates remain indicative, exclusive of GST and freight.
            </p>
          </div>

          {collapsible && (
            <button
              type="button"
              onClick={toggleExpanded}
              aria-expanded={expanded}
              aria-controls="variant-fields"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[10px] font-semibold text-slate-300 transition-colors hover:text-white"
            >
              {expanded ? 'Hide' : 'Configure'}
              <ChevronDown
                className={`h-3 w-3 transition-transform ${expanded ? 'rotate-180' : ''}`}
              />
            </button>
          )}
        </div>

        {showFields && (
          <div id="variant-fields" className="mt-3 space-y-2.5">
            {fields.map((field) => {
              const value = variant[field.key];
              const valueStr = value === undefined || value === null ? '' : String(value);
              const isCustomBrandInput =
                field.key === 'customBrand' && variant.brand === CUSTOM_BRAND;

              // The custom-brand input only appears once "Custom / Any Mill" is picked.
              if (field.key === 'customBrand' && !isCustomBrandInput) return null;

              return (
                <div key={field.key}>
                  <label className={LABEL_CLASS} htmlFor={`variant-${field.key}`}>
                    {field.label}
                    {field.unit ? <span className="ml-1 text-slate-600">({field.unit})</span> : null}
                  </label>

                  {field.kind === 'select' ? (
                    <select
                      id={`variant-${field.key}`}
                      value={valueStr}
                      onChange={(e) => setField(field.key, e.target.value)}
                      className={INPUT_CLASS}
                    >
                      <option value="">Any</option>
                      {field.options?.map((opt) => (
                        <option key={opt} value={opt}>
                          {optionLabel(field, opt)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={`variant-${field.key}`}
                      type={field.kind === 'number' ? 'number' : 'text'}
                      inputMode={field.kind === 'number' ? 'decimal' : undefined}
                      placeholder={field.placeholder}
                      value={valueStr}
                      onChange={(e) => setField(field.key, e.target.value)}
                      className={INPUT_CLASS}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* The summary stays visible even while the fields are collapsed, so a
            buyer who has already configured a variant never loses sight of it. */}
        {summary && (
          <p className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-[10px] leading-relaxed text-slate-400">
            <span className="font-semibold text-slate-300">Your specification: </span>
            {summary}
          </p>
        )}
      </div>

      {/* Both conversion paths receive the same variant. */}
      <ProductDetailRfq product={product} variant={variant} />

      <WhatsAppButton
        product={product}
        variant={variant}
        size="lg"
        label="Inquire on WhatsApp for Best Rate"
        className="mt-3"
      />

      {/* The brand select is the only field whose label depends on runtime masters. */}
      {brandField && brandOptions.length === 0 && (
        <p className="text-[10px] leading-tight text-slate-600">
          Master brand list unavailable — enter your brand under “Custom / Any Mill brand”.
        </p>
      )}
    </div>
  );
}
