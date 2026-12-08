import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  LayoutDashboard,
  MessageSquare,
  Search,
  Send,
  Store,
  UserCog,
  Users,
} from 'lucide-react';
import Reveal from './Reveal';

/**
 * "What Steelsetu is" — the section a first-time visitor reads.
 *
 * The homepage previously opened straight into the search box and then ran
 * through product strips, a ticker and an orbit diagram without ever saying,
 * in one place, what the platform does or what a visitor gets. This section
 * answers all three in a single screen:
 *
 *   1. the three-step journey (Discover → Request quotes → Track)
 *   2. the four pillars, each linking to the surface that delivers it
 *   3. what buyers, suppliers and staff get after signing in
 *
 * Every count-free claim here is a description of a surface that exists and
 * is linked beside it. Nothing on this section asserts a business figure —
 * the counted figures live in the Directory section, above the fold of which
 * the source of truth is named. Rates are described as indicative throughout,
 * and the brand references are described as mill references, not dealership
 * claims, in line with the site-wide neutrality wording.
 */
const JOURNEY = [
  {
    Icon: Search,
    title: 'Discover',
    body: 'Search the catalogue by grade, size or city — TMT, coils and sheets, structural sections, pipes and roofing accessories.',
    href: '/products',
    cta: 'Browse the catalogue',
  },
  {
    Icon: Send,
    title: 'Request quotes',
    body: 'Post one requirement and the desk quotes against the mills and stockists it already buys from. No ten separate calls.',
    href: '/user-login?intent=post',
    cta: 'Post a requirement',
  },
  {
    Icon: LayoutDashboard,
    title: 'Track it',
    body: 'Follow the quotation, allocation and dispatch in your dashboard — or straight on WhatsApp with the trade desk.',
    href: '/user-login',
    cta: 'Open the portal',
  },
];

const PILLARS = [
  {
    Icon: Store,
    title: 'Business Directory',
    body: 'Trade intermediaries and mill references, with the verification scope stated plainly on each card.',
    href: '/suppliers',
    cta: 'Open the directory',
  },
  {
    Icon: Search,
    title: 'B2B Marketplace & RFQ',
    body: 'The live catalogue and a one-form RFQ that reaches the trade desk. Indicative rates, ex-mill reference.',
    href: '/products',
    cta: 'Enter the marketplace',
  },
  {
    Icon: LayoutDashboard,
    title: 'CRM Dashboards',
    body: 'Buyers and suppliers get a portal with quotes, wishlists and order tracking — after signing in.',
    href: '/user-login',
    cta: 'Sign in to the portal',
  },
  {
    Icon: MessageSquare,
    title: 'Community',
    body: 'A public exchange for mandi sentiment, buy requirements, technical Q&A and freight notes.',
    href: '/community',
    cta: 'Visit the community',
  },
];

const AFTER_LOGIN = [
  {
    Icon: Building2,
    role: 'Buyers',
    points: [
      'Post and track your requirements',
      'Quotations and order status in one place',
      'Wishlist and re-order from saved specs',
    ],
    href: '/user-login',
    cta: 'Buyer sign-in',
  },
  {
    Icon: Users,
    role: 'Suppliers & stockists',
    points: [
      'A listing in the trade directory',
      'Incoming requirements matched to your material',
      'Quote against the desk’s live demand',
    ],
    href: '/user-login',
    cta: 'Supplier sign-in',
  },
  {
    Icon: UserCog,
    role: 'Staff & admin',
    points: [
      'Trade desk CRM and document registers',
      'Moderation and complaint queues',
      'Reporting and CA export, after a staff sign-in',
    ],
    href: '/login',
    cta: 'Staff sign-in',
  },
];

export default function PlatformPillars() {
  return (
    <section
      data-layer="marketing"
      className="relative border-y border-white/[0.07] bg-ss-graphite/30 py-20"
      aria-labelledby="pillars-heading"
    >
      <div className="ss-container">
        <Reveal className="mx-auto max-w-3xl text-center">
          <p className="ss-eyebrow text-ss-blue">What Steelsetu Is</p>
          <h2 id="pillars-heading" className="ss-h2 mt-3 text-3xl text-white sm:text-4xl">
            One desk, four things you can use
          </h2>
          <p className="mt-4 text-[0.95rem] leading-relaxed text-slate-400">
            Steelsetu is a B2B steel trading platform run from Burrabazar, Kolkata. Search the
            catalogue, post a requirement and the desk quotes it — or use the directory, the CRM
            dashboards and the community on their own.
          </p>
        </Reveal>

        {/* 1 — The three-step journey */}
        <Reveal delay={60} className="mt-14">
          <ol className="grid gap-4 md:grid-cols-3">
            {JOURNEY.map((step, i) => (
              <li key={step.title} className="ss-glass ss-hairline relative flex h-full flex-col rounded-2xl p-6">
                <span className="absolute right-5 top-5 text-[2.6rem] font-black leading-none text-white/[0.06]">
                  {i + 1}
                </span>
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-ss-blue/15 text-ss-blue">
                  <step.Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-[1rem] font-semibold text-white">{step.title}</h3>
                <p className="mt-2 flex-1 text-[0.85rem] leading-relaxed text-slate-400">{step.body}</p>
                <Link
                  href={step.href}
                  className="mt-4 inline-flex items-center gap-1.5 text-[0.8rem] font-semibold text-ss-blue transition-colors hover:text-ss-orange"
                >
                  {step.cta}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ol>
        </Reveal>

        {/* 2 — The four pillars */}
        <Reveal delay={100} className="mt-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PILLARS.map((pillar) => (
              <Link
                key={pillar.title}
                href={pillar.href}
                className="ss-glass group flex h-full flex-col rounded-2xl border border-white/10 p-6 transition-colors hover:border-ss-blue/40"
              >
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-ss-blue transition-colors group-hover:border-ss-blue/40 group-hover:text-ss-orange">
                  <pillar.Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-[0.95rem] font-semibold text-white">{pillar.title}</h3>
                <p className="mt-2 flex-1 text-[0.82rem] leading-relaxed text-slate-400">{pillar.body}</p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-[0.78rem] font-semibold text-ss-blue transition-colors group-hover:text-ss-orange">
                  {pillar.cta}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </Reveal>

        {/* 3 — What you get after signing in */}
        <Reveal delay={140} className="mt-6">
          <div className="ss-brushed rounded-3xl p-7 sm:p-9">
            <h3 className="text-[1.05rem] font-semibold text-white">After you sign in</h3>
            <div className="mt-6 grid gap-6 md:grid-cols-3">
              {AFTER_LOGIN.map((col) => (
                <div key={col.role}>
                  <p className="flex items-center gap-2 text-[0.86rem] font-semibold text-slate-200">
                    <col.Icon className="h-4 w-4 text-ss-blue" aria-hidden="true" />
                    {col.role}
                  </p>
                  <ul className="mt-3 space-y-1.5">
                    {col.points.map((point) => (
                      <li key={point} className="flex gap-2 text-[0.82rem] leading-relaxed text-slate-400">
                        <span className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-ss-orange" aria-hidden="true" />
                        {point}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={col.href}
                    className="mt-3 inline-flex items-center gap-1.5 text-[0.78rem] font-semibold text-ss-blue transition-colors hover:text-ss-orange"
                  >
                    {col.cta}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </Reveal>

        <p className="mx-auto mt-8 max-w-3xl text-center text-[0.72rem] leading-relaxed text-slate-500">
          Brand names on Steelsetu appear as a mill reference. Steelsetu is an independent
          marketplace and is not an authorised dealer or channel partner of any brand listed. Rates
          shown anywhere on the site are indicative and exclude GST and freight.
        </p>
      </div>
    </section>
  );
}
