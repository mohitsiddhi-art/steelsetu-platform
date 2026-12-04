import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  Building,
  Calculator,
  Clock,
  FileSpreadsheet,
  IndianRupee,
  Percent,
  Ruler,
  Scale,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import MarketingHeader from '@/components/layout/MarketingHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import Reveal from '@/components/marketing/Reveal';
import { CALCULATOR_TOOLS, TOOL_PATHS } from '@/lib/tools';

export const metadata: Metadata = {
  title: 'Steel Tools Hub — Calculators, Bill Generator & Weight Converter | Steelsetu',
  description:
    'Every Steelsetu steel tool in one place: IS 1786 weight calculator, GST proforma, landed cost, gauge converter, udhaar interest, roofing estimator, profit margin, break-even, truck dispatch, inventory reorder point and the GST bill generator.',
  alternates: { canonical: '/tools' },
  openGraph: {
    title: 'Steel Tools Hub | Steelsetu',
    description:
      'The full B2B steel toolset — calculators for weight, GST, landed cost, roofing and logistics, plus the bill generator.',
  },
};

/** Icon per tool id — JSX, so it lives here rather than in `lib/tools`. */
const TOOL_ICONS: Record<string, typeof Scale> = {
  weight: Scale,
  gst: Percent,
  landed: IndianRupee,
  gauge: Ruler,
  udhaar: Clock,
  roofing: Building,
  margin: Calculator,
  breakeven: FileSpreadsheet,
  dispatch: Truck,
  inventory: ShieldCheck,
};

export default function ToolsHubPage() {
  return (
    <div data-layer="marketing" className="relative min-h-screen ss-industrial-grid text-slate-100">
      <MarketingHeader />

      <main className="ss-aurora pt-36 pb-24 md:pt-40">
        {/* --- Hero --- */}
        <section className="pb-12">
          <div className="ss-container">
            <Reveal className="mx-auto max-w-3xl text-center">
              <p className="ss-eyebrow text-ss-orange">Free Tools</p>
              <h1 className="ss-h1 mt-4 text-4xl leading-[1.05] text-white sm:text-5xl">
                Steel Tools
                <br />
                <span className="ss-text-forge">Hub</span>
              </h1>
              <p className="mx-auto mt-6 max-w-2xl text-[0.98rem] leading-relaxed text-slate-300">
                Ten working calculators and a GST bill generator, all grounded in Burrabazar
                trade practice. Every figure is indicative and excludes GST and freight unless
                you enter them.
              </p>

              <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link
                  href={TOOL_PATHS.calculators}
                  className="ss-molten inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-8 text-sm font-semibold text-white sm:w-auto"
                >
                  Open the calculators suite
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href={TOOL_PATHS.billGenerator}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-8 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/10 sm:w-auto"
                >
                  Bill / invoice generator
                </Link>
              </div>
            </Reveal>
          </div>
        </section>

        {/* --- The calculators, deep-linked to their tab --- */}
        <section className="ss-container" aria-labelledby="tools-grid-heading">
          <Reveal>
            <h2 id="tools-grid-heading" className="ss-h2 text-2xl text-white sm:text-3xl">
              Calculators
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Each card opens that calculator directly on the suite page.
            </p>
          </Reveal>

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {CALCULATOR_TOOLS.map((tool, i) => {
              const Icon = TOOL_ICONS[tool.id] ?? Calculator;
              return (
                <Reveal key={tool.id} delay={i * 40}>
                  <Link
                    href={`/calculators#${tool.id}`}
                    className="ss-glass group flex h-full flex-col rounded-2xl p-6 transition-colors hover:border-ss-orange/40"
                  >
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-ss-orange transition-colors group-hover:border-ss-orange/40">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-[1rem] font-semibold text-white">{tool.label}</h3>
                    <p className="mt-2 flex-1 text-[0.85rem] leading-relaxed text-slate-400">
                      {tool.blurb}
                    </p>
                    <span className="mt-5 inline-flex items-center gap-1.5 text-[0.8rem] font-semibold text-ss-orange">
                      Open tool
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </span>
                  </Link>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* --- Documents --- */}
        <section className="ss-container mt-16" aria-labelledby="tools-docs-heading">
          <Reveal>
            <h2 id="tools-docs-heading" className="ss-h2 text-2xl text-white sm:text-3xl">
              Documents
            </h2>
          </Reveal>

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <Reveal>
              <Link
                href={TOOL_PATHS.billGenerator}
                className="ss-glass group flex h-full flex-col rounded-2xl p-6 transition-colors hover:border-ss-blue/50"
              >
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-ss-blue transition-colors group-hover:border-ss-blue/50">
                  <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-[1rem] font-semibold text-white">
                  GST Bill / Proforma Generator
                </h3>
                <p className="mt-2 flex-1 text-[0.85rem] leading-relaxed text-slate-400">
                  Line items, HSN codes, GST split and a printable sheet — then share it on
                  WhatsApp or print it to PDF.
                </p>
                <span className="mt-5 inline-flex items-center gap-1.5 text-[0.8rem] font-semibold text-ss-blue">
                  Open generator
                  <ArrowRight
                    className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            </Reveal>
          </div>
        </section>
      </main>

      <SiteFooter tone="dark" />
    </div>
  );
}
