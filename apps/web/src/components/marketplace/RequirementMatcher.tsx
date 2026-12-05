'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, Sparkles, MessageCircle, Scale, ArrowRight } from 'lucide-react';
import { SteelProduct } from '@/types/steel';
import { MatchResult, matchProducts, weightConversion } from '@/lib/requirementParser';
import { buildWhatsAppUrl, getWhatsAppNumber } from '@/lib/whatsapp';
import { formatInr } from '@/lib/format';
import AddToShortlistButton from './AddToShortlistButton';

export interface MatcherSupplier {
  slug: string;
  name: string;
  supplierType: string;
  city: string;
}

const SAMPLES = [
  '20 MT TMT 12mm Fe500D for Durgapur',
  '500 sheets PPGL 0.50mm AZ150 profile',
  'MS pipe 114.3 OD 4.9mm wall 6m',
  'GI binding wire 20G 25 MT Howrah',
];

/**
 * Natural-Language Requirement Matcher.
 *
 * Reads a free-text requirement, extracts category / grade / size / quantity /
 * hub, then ranks the catalogue with a plain "Why this fits" list and a
 * theoretical steel-math weight conversion. It reasons only over the products
 * it is given — no stock is invented and no price is guaranteed.
 */
export default function RequirementMatcher({
  products,
  suppliers = [],
  heading = 'Describe your requirement in one line',
  subheading = 'We will rank the closest catalogue matches, with the reasoning shown.',
}: {
  products: SteelProduct[];
  suppliers?: MatcherSupplier[];
  heading?: string;
  subheading?: string;
}) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [ranOn, setRanOn] = useState('');

  const hubSuppliers = useMemo(() => {
    const hub = result?.parsed.location;
    if (!hub) return [];
    return suppliers.filter((s) => s.city?.toLowerCase() === hub.toLowerCase()).slice(0, 4);
  }, [result, suppliers]);

  function run(text: string) {
    const q = text.trim();
    if (!q) return;
    setRanOn(q);
    setResult(matchProducts(q, products));
  }

  const parsed = result?.parsed;

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-blue-300">
          <Sparkles size={14} className="text-amber-400" /> Requirement Matcher
        </div>
        <h2 className="mt-2 text-xl font-extrabold text-white sm:text-2xl">{heading}</h2>
        <p className="mt-1 text-sm text-slate-400">{subheading}</p>
      </div>

      <div className="rounded-2xl border border-slate-700 bg-slate-900/70 p-4 shadow-xl shadow-black/20">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-3.5 text-slate-500" size={16} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') run(query);
              }}
              placeholder="e.g. 20 MT TMT 12mm Fe500D delivered to Durgapur"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-3 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => run(query)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-3 text-sm font-bold text-white hover:from-blue-500 hover:to-blue-400"
          >
            <Sparkles size={15} /> Match
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {SAMPLES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setQuery(s);
                run(s);
              }}
              className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-[11px] text-slate-300 hover:border-blue-500 hover:text-white"
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {result && (
        <div className="space-y-5">
          {/* Parsed signals */}
          {parsed && (
            <div className="flex flex-wrap gap-2 text-[11px]">
              <Signal label="Category" value={parsed.category?.replace(/_/g, ' ') ?? 'any'} />
              {parsed.grade && <Signal label="Grade" value={parsed.grade} />}
              {parsed.sizeMm !== undefined && (
                <Signal label={parsed.sizeIsDiameter ? 'Diameter' : 'Thickness'} value={`${parsed.sizeMm} mm`} />
              )}
              {parsed.quantityTons !== undefined && <Signal label="Qty" value={`${parsed.quantityTons} MT`} />}
              {parsed.quantityKg !== undefined && <Signal label="Qty" value={`${parsed.quantityKg} kg`} />}
              {parsed.location && <Signal label="Hub" value={parsed.location} />}
            </div>
          )}

          {result.matches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-10 text-center">
              <p className="text-sm font-semibold text-slate-300">No catalogue line matched that exact spec.</p>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                We do not invent stock — but the desk sources on-demand. Send the requirement and we will quote
                what the mills can roll.
              </p>
              <a
                href={buildWhatsAppUrl(getWhatsAppNumber(), `Hi Singhi Trade Desk, requirement: ${ranOn}`)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-500"
              >
                <MessageCircle size={15} /> Ask the desk on WhatsApp
              </a>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                {result.matches.length} closest match{result.matches.length > 1 ? 'es' : ''} for “{ranOn}” — ranked by
                category, size, grade and hub.
              </p>
              {result.matches.map((m) => {
                const weight = parsed ? weightConversion(parsed, m.product) : null;
                return (
                  <article key={m.product.id} className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={`/products/${m.product.slug ?? m.product.id}`} className="text-sm font-bold text-white hover:text-blue-300">
                          {m.product.name}
                        </Link>
                        <p className="mt-0.5 font-mono text-[10px] uppercase text-slate-500">
                          {m.product.sku} · {m.product.brand ?? 'Steelsetu verified'} · {m.product.city ?? '—'}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="inline-flex items-center gap-1 rounded-full border border-emerald-800 bg-emerald-950/50 px-2.5 py-1 text-[10px] font-bold text-emerald-300">
                          Fit score {m.score}
                        </div>
                        <p className="mt-1 font-mono text-xs text-slate-300">
                          {m.product.pricePerTonInr > 0 ? `${formatInr(m.product.pricePerTonInr)}/MT*` : 'Rate on call'}
                        </p>
                      </div>
                    </div>

                    <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                      {m.reasons.map((r, i) => (
                        <li key={i} className="flex items-start gap-1.5 text-[11px] text-slate-400">
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-blue-400" />
                          {r}
                        </li>
                      ))}
                    </ul>

                    {weight && (
                      <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950 p-3">
                        <div className="mb-2 flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-amber-300">
                          <Scale size={12} /> Steel-math weight conversion
                        </div>
                        <div className="flex flex-wrap gap-4">
                          {weight.tiles.map((t) => (
                            <div key={t.label}>
                              <span className="block text-[10px] text-slate-500">{t.label}</span>
                              <span className="font-mono text-xs font-bold text-white">{t.value}</span>
                            </div>
                          ))}
                        </div>
                        <p className="mt-2 text-[10px] text-slate-500">{weight.note}</p>
                      </div>
                    )}

                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <AddToShortlistButton
                        item={{
                          id: m.product.id,
                          kind: 'product',
                          name: m.product.name,
                          meta: m.product.sku,
                          href: `/products/${m.product.slug ?? m.product.id}`,
                          pricePerTonInr: m.product.pricePerTonInr,
                        }}
                        label="Add to shortlist"
                      />
                      <a
                        href={buildWhatsAppUrl(
                          getWhatsAppNumber(),
                          `Hi Singhi Trade Desk, quote for ${m.product.name} (${m.product.sku})${parsed?.quantityTons ? ` — ${parsed.quantityTons} MT` : ''}${parsed?.location ? ` to ${parsed.location}` : ''}. Requirement: ${ranOn}`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/70"
                      >
                        <MessageCircle size={14} /> WhatsApp
                      </a>
                    </div>
                  </article>
                );
              })}
              <p className="text-[10px] text-slate-500">
                * Indicative ex-mill rate, exclusive of GST &amp; freight — confirm before order. Weight is
                theoretical (7.85 g/cm³).
              </p>
            </div>
          )}

          {hubSuppliers.length > 0 && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-300">
                Verified intermediaries near {parsed?.location}
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {hubSuppliers.map((s) => (
                  <Link
                    key={s.slug}
                    href={`/suppliers`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-[11px] text-slate-200 hover:border-blue-500"
                  >
                    {s.name} <span className="font-mono text-[9px] text-slate-500">{s.supplierType}</span>
                    <ArrowRight size={11} />
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Signal({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1">
      <span className="uppercase tracking-wide text-slate-500">{label}</span>
      <span className="font-mono font-bold text-blue-300">{value}</span>
    </span>
  );
}
