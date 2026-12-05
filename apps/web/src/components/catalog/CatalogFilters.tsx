'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState, useTransition } from 'react';
import { CatalogFacets, CatalogSort, SteelCategoryMeta } from '@/types/steel';
import { Search, SlidersHorizontal, X } from 'lucide-react';

interface CatalogFiltersProps {
  categories: SteelCategoryMeta[];
  brands: string[];
  /** Option lists (with counts) for the grade / thickness / GSM / city facets. */
  facets: CatalogFacets;
  activeCategory?: string;
  activeBrand?: string;
  activeGrade?: string;
  activeThickness?: string;
  activeGsm?: string;
  activeCity?: string;
  activeSearch?: string;
  activeSort?: string;
  resultCount: number;
}

const SORT_OPTIONS: Array<{ value: CatalogSort; label: string }> = [
  { value: 'name_asc', label: 'Name (A–Z)' },
  { value: 'price_asc', label: 'Rate: Low → High' },
  { value: 'price_desc', label: 'Rate: High → Low' },
  { value: 'stock_desc', label: 'Stock: High → Low' },
];

/**
 * Catalogue facets.
 *
 * Every facet is a URL query parameter — `category`, `brand`, `grade`,
 * `thickness`, `gsm`, `city`, `q`, `sort` — so a filtered view is shareable,
 * survives a reload, works with the back button, and the server renders the
 * already-filtered grid. Selecting the active value again clears that facet.
 */
export default function CatalogFilters({
  categories,
  brands,
  facets,
  activeCategory,
  activeBrand,
  activeGrade,
  activeThickness,
  activeGsm,
  activeCity,
  activeSearch,
  activeSort,
  resultCount,
}: CatalogFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [term, setTerm] = useState(activeSearch ?? '');
  const [showFilters, setShowFilters] = useState(false);

  // Keep the input in sync when the URL changes (back/forward, link clicks).
  useEffect(() => {
    setTerm(activeSearch ?? '');
  }, [activeSearch]);

  const applyParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      params.delete('page');
      const qs = params.toString();
      startTransition(() => {
        router.push(qs ? `/products?${qs}` : '/products');
      });
    },
    [router, searchParams]
  );

  /** Set one facet parameter, or clear it when the value is empty. */
  const setParam = useCallback(
    (key: string, value?: string) => {
      applyParams((p) => {
        if (value) p.set(key, value);
        else p.delete(key);
      });
    },
    [applyParams]
  );

  const submitSearch = (value: string) => {
    applyParams((p) => {
      if (value.trim()) p.set('q', value.trim());
      else p.delete('q');
    });
  };

  const clearAll = () => {
    startTransition(() => router.push('/products'));
  };

  /** One chip per active facet, each carrying its own clear action. */
  const activeFacets: Array<{ key: string; label: string; onClear: () => void }> = [];
  if (activeCategory) {
    activeFacets.push({
      key: 'category',
      label: categories.find((c) => c.code === activeCategory)?.label ?? activeCategory,
      onClear: () => setParam('category'),
    });
  }
  if (activeBrand) {
    activeFacets.push({ key: 'brand', label: activeBrand, onClear: () => setParam('brand') });
  }
  if (activeGrade) {
    activeFacets.push({ key: 'grade', label: activeGrade, onClear: () => setParam('grade') });
  }
  if (activeThickness) {
    activeFacets.push({
      key: 'thickness',
      label: facets.thicknesses.find((o) => o.value === activeThickness)?.label ?? activeThickness,
      onClear: () => setParam('thickness'),
    });
  }
  if (activeGsm) {
    activeFacets.push({
      key: 'gsm',
      label: facets.gsm.find((o) => o.value === activeGsm)?.label ?? `${activeGsm} GSM`,
      onClear: () => setParam('gsm'),
    });
  }
  if (activeCity) {
    activeFacets.push({ key: 'city', label: activeCity, onClear: () => setParam('city') });
  }

  const hasActiveFilters = activeFacets.length > 0 || Boolean(activeSearch);
  const totalCount = categories.reduce((acc, c) => acc + c.productCount, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Search */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitSearch(term);
          }}
          className="relative flex-1 sm:max-w-sm"
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Search SKU, material, brand, grade..."
            aria-label="Search catalogue"
            className="w-full rounded-lg border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
          />
        </form>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-controls="ss-catalog-facets"
            className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-slate-600 hover:text-white lg:hidden"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
            {hasActiveFilters && (
              <span className="h-1.5 w-1.5 rounded-full bg-blue-400" aria-hidden />
            )}
          </button>

          <label className="flex items-center gap-2 text-xs text-slate-400">
            <span className="hidden sm:inline">Sort</span>
            <select
              value={activeSort ?? 'name_asc'}
              onChange={(e) =>
                setParam('sort', e.target.value === 'name_asc' ? undefined : e.target.value)
              }
              className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Active filter chips */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-2">
          {activeFacets.map((f) => (
            <FilterChip key={f.key} label={f.label} onClear={f.onClear} />
          ))}
          {activeSearch && (
            <FilterChip label={`"${activeSearch}"`} onClear={() => submitSearch('')} />
          )}
          <button
            onClick={clearAll}
            className="text-[11px] text-slate-500 underline-offset-2 hover:text-slate-300 hover:underline"
          >
            Clear all
          </button>
        </div>
      )}

      {/* The mobile Filters button reveals this block; it is always open on lg. */}
      <div id="ss-catalog-facets" className={`${showFilters ? 'block' : 'hidden'} lg:block`}>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <FacetGroup
            title="Category"
            allLabel="All Categories"
            allCount={totalCount}
            options={categories.map((c) => ({
              value: c.code,
              label: c.label,
              count: c.productCount,
            }))}
            active={activeCategory}
            onSelect={(v) => setParam('category', v)}
          />
          <FacetGroup
            title="Mill / Brand"
            allLabel="All Mills"
            allCount={totalCount}
            options={brands.map((b) => ({ value: b, label: b }))}
            active={activeBrand}
            onSelect={(v) => setParam('brand', v)}
          />
          <FacetGroup
            title="Grade"
            allLabel="All Grades"
            allCount={totalCount}
            options={facets.grades}
            active={activeGrade}
            onSelect={(v) => setParam('grade', v)}
          />
          <FacetGroup
            title="Thickness"
            allLabel="All Thicknesses"
            allCount={totalCount}
            options={facets.thicknesses}
            active={activeThickness}
            onSelect={(v) => setParam('thickness', v)}
          />
          <FacetGroup
            title="Zinc GSM"
            allLabel="All GSM"
            allCount={totalCount}
            options={facets.gsm}
            active={activeGsm}
            onSelect={(v) => setParam('gsm', v)}
          />
          <FacetGroup
            title="Dispatch City"
            allLabel="All Cities"
            allCount={totalCount}
            options={facets.cities}
            active={activeCity}
            onSelect={(v) => setParam('city', v)}
          />
        </div>

        <p
          className={`mt-4 text-right text-xs text-slate-400 ${isPending ? 'opacity-50' : ''}`}
          aria-live="polite"
        >
          <span className="font-mono font-semibold text-white">{resultCount}</span>{' '}
          {totalCount !== resultCount
            ? `of ${totalCount} products listed`
            : resultCount === 1
              ? 'product listed'
              : 'products listed'}
        </p>
      </div>
    </div>
  );
}

/**
 * One facet column: an "All …" row that clears the facet, then every value with
 * the number of products it would leave. Clicking the active value clears it,
 * matching the chips. The list scrolls rather than pushing the grid down.
 */
function FacetGroup({
  title,
  allLabel,
  allCount,
  options,
  active,
  onSelect,
}: {
  title: string;
  allLabel: string;
  allCount: number;
  options: Array<{ value: string; label: string; count?: number }>;
  active?: string;
  onSelect: (value: string | undefined) => void;
}) {
  return (
    <div>
      <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        {title}
      </h3>
      <div className="max-h-56 space-y-0.5 overflow-y-auto pr-1">
        <FilterOption
          label={allLabel}
          count={allCount}
          active={!active}
          onClick={() => onSelect(undefined)}
        />
        {options.map((o) => (
          <FilterOption
            key={o.value}
            label={o.label}
            count={o.count}
            active={active === o.value}
            onClick={() => onSelect(active === o.value ? undefined : o.value)}
          />
        ))}
      </div>
    </div>
  );
}

function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-800 bg-blue-950/50 px-2.5 py-1 text-[11px] font-medium text-blue-300">
      {label}
      <button
        onClick={onClear}
        aria-label={`Remove filter ${label}`}
        className="rounded-full p-0.5 transition-colors hover:bg-blue-900/60 hover:text-white"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

function FilterOption({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
        active
          ? 'bg-blue-600/15 font-medium text-blue-300'
          : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
      }`}
    >
      <span className="truncate">{label}</span>
      {count !== undefined && (
        <span className="shrink-0 font-mono text-[10px] text-slate-600">{count}</span>
      )}
    </button>
  );
}
