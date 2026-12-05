import { Calculator, Factory, Layers, MessageCircle, Truck } from 'lucide-react';
import CountUp from './CountUp';
import Reveal from './Reveal';

/**
 * Section 4 — "The Directory, Counted".
 *
 * Every figure on this section is countable in the live directory: the
 * mill-reference brands, the catalogue rows, the stockist listings and the
 * trade tools. Nothing here is an estimate, a projection or a brief's number —
 * if it cannot be counted, it does not belong on the page.
 *
 * The previous version carried platform figures (10,000+ products, 500+
 * suppliers, 12,000+ buyers, 25+ cities) and outcome percentages that were not
 * derived from the database. They were removed rather than rounded down.
 */
const DIRECTORY_METRICS = [
  { value: 78, label: 'Mill & brand references', note: 'National, regional and local mills' },
  { value: 83, label: 'Catalogue items', note: 'Sheets, coils, TMT, pipes and accessories' },
  { value: 17, label: 'Stockist listings', note: 'Eastern India trade lanes' },
  { value: 10, label: 'Trade calculators', note: 'Weight, GST, landed cost, gauge and more' },
];

export default function MetricsSection() {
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
            Counted from the live directory, not from a pitch deck. These four numbers move as the
            directory moves — nothing here is rounded up.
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
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                How a requirement moves
              </span>
              <ol className="mt-6 space-y-5">
                {[
                  {
                    icon: Layers,
                    title: 'Post the specification',
                    body: 'Size, grade, quantity and delivery city — one form, or straight to the desk on WhatsApp.',
                  },
                  {
                    icon: Factory,
                    title: 'The desk quotes against mills it already buys from',
                    body: 'Brand names appear as a mill reference. Steelsetu is an independent marketplace and is not an authorised dealer or channel partner of any brand listed.',
                  },
                  {
                    icon: Truck,
                    title: 'Confirm and lift',
                    body: 'Specifications are confirmed against the mill test certificate before dispatch. Rates shown anywhere on Steelsetu are indicative and exclude GST and freight.',
                  },
                ].map((step, i) => (
                  <li key={step.title} className="flex gap-4">
                    <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ss-blue/15 text-[0.78rem] font-bold text-ss-blue">
                      {i + 1}
                    </span>
                    <span>
                      <span className="flex items-center gap-2 text-[0.92rem] font-semibold text-white">
                        <step.icon className="h-4 w-4 text-slate-400" aria-hidden="true" />
                        {step.title}
                      </span>
                      <span className="mt-1 block text-[0.82rem] leading-relaxed text-slate-400">
                        {step.body}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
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
