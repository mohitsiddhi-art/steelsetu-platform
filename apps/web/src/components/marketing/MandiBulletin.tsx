import { MapPin, Ruler, ScrollText, ShieldCheck } from 'lucide-react';

/**
 * Section — "Where the Desk Buys" + "Before You Pay for a Load".
 *
 * This replaced a bulletin board and a "live trader requirements" list that were
 * entirely invented: a Seva Samity meeting date, a ₹500/MT price-rise alert, a
 * 250 MT spot load, and two buyer requirements quoting 40 MT and 120 MT with a
 * target price — each stamped with a fake "2h ago / 4h ago / 5h ago" to look
 * live, behind buttons that had no handler at all.
 *
 * Nothing here pretends to be a live feed. The left panel names the lanes the
 * desk actually buys from; the right panel is a buying checklist that stays true
 * whatever the market is doing.
 */
const LANES = [
  {
    place: 'Burrabazar & Canning Street, Kolkata',
    detail:
      'Where the desk is controlled — the counters on which sheet, structural and hardware trade clears.',
  },
  {
    place: 'Howrah & Salkia',
    detail: 'Mill depots and stockist yards that load for the eastern and north-eastern belt.',
  },
  {
    place: 'Durgapur & Asansol',
    detail: 'TMT, structural and plate supply out of the Bengal industrial corridor.',
  },
  {
    place: 'Jamshedpur & Adityapur',
    detail: 'Long-product and secondary-mill supply for rebar, wire and sections.',
  },
];

const CHECKS = [
  {
    title: 'Mill test certificate, not a photocopy',
    body: 'Match the heat number on the certificate against the bundle tag. A brand page here is a mill reference only — the certificate governs the dispatch.',
  },
  {
    title: 'IS code and grade against the order',
    body: 'Fe 500D is not Fe 550D, and IS 277 is not IS 513. Whatever grade you agree is what should appear on the invoice, in the same form.',
  },
  {
    title: 'Gauge with your own instrument',
    body: 'Carry a micrometer or gauge. Under-gauge stock is the commonest dispute on roofing sheets and patti.',
  },
  {
    title: 'Net weight against the bill',
    body: 'Verify the loading slip and the weighment before signing. Rates here are indicative and exclude GST and freight — the invoice is the number that counts.',
  },
];

export default function MandiBulletin() {
  return (
    <section className="ss-container py-12" aria-labelledby="desk-lanes-heading">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div className="ss-glass rounded-2xl p-6">
          <h3
            id="desk-lanes-heading"
            className="mb-6 flex items-center gap-2 text-sm font-bold text-white"
          >
            <MapPin size={18} className="text-ss-orange" aria-hidden="true" />
            Where the Desk Buys
          </h3>
          <div className="space-y-4">
            {LANES.map((lane) => (
              <div
                key={lane.place}
                className="rounded-xl border border-white/5 bg-white/5 p-3 transition-colors hover:border-white/10"
              >
                <p className="text-xs font-semibold text-slate-200">{lane.place}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{lane.detail}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 text-[10px] leading-relaxed text-slate-500">
            Trade lanes, not a live bulletin. For today&apos;s availability, send the specification
            to the desk on WhatsApp +91 98830 51500.
          </p>
        </div>

        <div className="ss-glass rounded-2xl p-6">
          <h3 className="mb-6 flex items-center gap-2 text-sm font-bold text-white">
            <ShieldCheck size={18} className="text-ss-blue" aria-hidden="true" />
            Before You Pay for a Load
          </h3>
          <div className="space-y-4">
            {CHECKS.map((check) => (
              <div
                key={check.title}
                className="rounded-xl border border-blue-500/20 bg-blue-600/10 p-3"
              >
                <p className="flex items-start gap-2 text-xs font-bold text-slate-200">
                  <Ruler size={14} className="mt-0.5 shrink-0 text-blue-400" aria-hidden="true" />
                  {check.title}
                </p>
                <p className="mt-1 pl-[22px] text-[11px] leading-relaxed text-slate-400">
                  {check.body}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-5 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500">
            <ScrollText size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
            General trade practice, not an inspection service. Specifications on this site are
            confirmed against the mill test certificate before dispatch.
          </p>
        </div>
      </div>
    </section>
  );
}
