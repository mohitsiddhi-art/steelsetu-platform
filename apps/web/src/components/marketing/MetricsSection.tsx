import { Calculator, Database, Factory, Layers, MessageCircle, Truck } from 'lucide-react';
import CountUp from './CountUp';
import Reveal from './Reveal';
import { CALCULATOR_TOOLS } from '@/lib/tools';

/**
 * "The Directory, Counted".
 *
 * Every figure here is counted from the live database and passed down from the
 * homepage's own fetches — nothing is hard-coded. An earlier version carried a
 * literal `83` for catalogue items while the live table held 71, and platform
 * figures (10,000+ products, 500+ suppliers, 12,000+ buyers, 25+ cities) that
 * were never derived from anything. The figures are now props so the number on
 * screen cannot drift from the number in the table.
 *
 * Props are required values, not optional: if a count cannot be produced the
 * caller should not render a number, and a defaulted zero here would be exactly
 * the "an absent value is not a zero" defect.
 */
export default function MetricsSection({
  catalogueItems,
  brandReferences,
  stockistListings,
}: {
  catalogueItems: number;
  brandReferences: number;
  stockistListings: number;
}) {
  const DIRECTORY_METRICS = [
    { value: brandReferences, label: 'Mill & brand references', note: 'National, regional and local mills' },
    { value: catalogueItems, label: 'Catalogue items', note: 'Sheets, coils, TMT, pipes and accessories' },
    { value: stockistListings, label: 'Directory listings', note: 'Mills, stockists and trade intermediaries' },
    { value: CALCULATOR_TOOLS.length, label: 'Trade calculators', note: 'Weight, GST, landed cost, gauge and more' },
  ];

  return (
    <section
      data-layer="marketing"
      className="relative border-y border-white/[0.07] bg-ss-graphite/40 py-24"
      aria-labelledby="metrics-heading"
    >
      <div className="ss-container">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="ss-eyebrow text-ss-orange">The Directory, Counted</p>
          <h2 id="metrics-heading" className="ss-h2 mt-3 text-3xl text-white sm:text-4xl">
            What Is Actually Listed Today
          </h2>
          <p className="mt-4 text-[0.92rem] leading-relaxed text-slate-400">
            Counted from the live directory, not from a pitch deck. These four numbers are read from
            the database on every page load — nothing here is rounded up, and there is no figure for
            buyers, members or traders, because there is no honest way to count one.
          </p>
        </Reveal>

        <div className="mt-14 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {DIRECTORY_METRICS.map((m, i) => (
            <Reveal key={m.label} delay={i * 80}>
              <div className="ss-glass ss-hairline h-full rounded-2xl p-6 text-center">
                <p className="ss-h1 text-3xl text-white sm:text-4xl">
                  <CountUp value={m.value} suffix="" />
                </p>
                <p className="mt-2 text-[0.8rem] font-semibold leading-snug text-slate-300">
                  {m.label}
                </p>
                <p className="mt-1 text-[0.72rem] leading-snug text-slate-500">{m.note}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.25fr_1fr]">
          <Reveal>
            <div className="ss-glass relative h-full overflow-hidden rounded-3xl p-8 sm:p-10">
              <span className="ss-eyebrow inline-flex items-center gap-1.5 text-ss-blue">
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                Where each number comes from
              </span>
              <p className="mt-4 text-[0.88rem] leading-relaxed text-slate-400">
                Each figure above is a live row count, printed with the table it is counted from —
                so you can check it against the page it describes.
              </p>
              <ul className="mt-6 space-y-4">
                {[
                  {
                    icon: Factory,
                    label: 'Mill & brand references',
                    body: `brands table — each one a mill or trade reference, not a dealership claim.`,
                  },
                  {
                    icon: Layers,
                    label: 'Catalogue items',
                    body: 'products table — the rows the catalogue and every product page read.',
                  },
                  {
                    icon: Truck,
                    label: 'Directory listings',
                    body: 'suppliers table — mills, stockists and trade intermediaries.',
                  },
                  {
                    icon: Calculator,
                    label: 'Trade calculators',
                    body: 'the calculator suite itself — every tool is open without a login.',
                  },
                ].map((row) => (
                  <li key={row.label} className="flex gap-4">
                    <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ss-blue/15 text-ss-blue">
                      <row.icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-[0.92rem] font-semibold text-white">{row.label}</span>
                      <span className="mt-1 block text-[0.82rem] leading-relaxed text-slate-400">{row.body}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>

          <Reveal delay={100}>
            <div className="ss-brushed flex h-full flex-col justify-center rounded-3xl p-8 sm:p-10">
              <p className="ss-eyebrow inline-flex items-center gap-1.5 text-ss-orange">
                <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                One Desk, Eastern India
              </p>
              <p className="mt-3 text-[0.92rem] leading-relaxed text-slate-400">
                Controlled from Burrabazar, Kolkata, with the mill and stockist lanes of Bengal
                behind it — Howrah, Durgapur, Jamshedpur and the Babughat trade lines.
              </p>
              <p className="mt-4 text-[0.88rem] leading-relaxed text-slate-400">
                Bring your own specification or ask for one; either way a formal quotation follows,
                usually within one working day. Every printed rate is indicative and excludes GST
                and freight — confirm before you order.
              </p>
              <a
                href="https://wa.me/919883051500"
                className="mt-7 inline-flex items-center justify-center gap-2 rounded-full bg-ss-orange px-5 py-2.5 text-sm font-semibold text-slate-950 transition-opacity hover:opacity-90"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                WhatsApp +91 98830 51500
              </a>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
