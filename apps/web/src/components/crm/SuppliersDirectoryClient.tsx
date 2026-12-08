'use client';

import { useMemo, useState } from 'react';
import {
  Building2,
  Store,
  Users,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  Scale,
  Truck,
} from 'lucide-react';
import Link from 'next/link';
import DisputeLedgerModal from '@/components/crm/DisputeLedgerModal';

interface Supplier {
  id: string;
  name: string;
  supplierType: string;
  city: string;
  state: string;
  gstin?: string;
  isVerified: boolean;
}

/**
 * Human labels for the supplier types the directory can actually contain.
 *
 * The type chips used to be a fixed list of six (`All Intermediaries`,
 * Stockists, Wholesale Traders, Authorized Dealers, Retailers, Brokers) even
 * though the live table holds only `stockist` and `trader` rows after mills are
 * excluded — so four of the six chips matched nothing and clicking them emptied
 * the grid. The tabs are now derived from the rows on hand and print their own
 * count, so a chip can never promise a set that does not exist.
 */
const TYPE_LABELS: Record<string, string> = {
  stockist: 'Stockists & Yard Owners',
  distributor: 'Dealers & Distributors',
  trader: 'Wholesale Traders',
  retailer: 'Retailers & Hardware',
  broker: 'Commission Agents / Brokers',
  authorized_dealer: 'Authorized Dealers',
};

export default function SuppliersDirectoryClient({ initialSuppliers }: { initialSuppliers: Supplier[] }) {
  const [activeTab, setActiveTab] = useState('all');
  const [disputeTarget, setDisputeTarget] = useState<string | null>(null);

  // Mills are the catalogue's mill *references* and live on /brands, so the
  // directory shows the trade intermediaries only.
  const intermediaries = useMemo(
    () => initialSuppliers.filter((s) => s.supplierType !== 'mill'),
    [initialSuppliers]
  );

  const tabs = useMemo(() => {
    const byType = new Map<string, number>();
    for (const s of intermediaries) {
      byType.set(s.supplierType, (byType.get(s.supplierType) ?? 0) + 1);
    }
    const present = [...byType.entries()].sort((a, b) => b[1] - a[1]);
    return [
      { key: 'all', label: 'All intermediaries', icon: Building2, count: intermediaries.length },
      ...present.map(([type, count]) => ({
        key: type,
        label: TYPE_LABELS[type] ?? type,
        icon: type === 'stockist' ? Store : type === 'broker' ? Truck : type === 'retailer' ? Users : Building2,
        count,
      })),
    ];
  }, [intermediaries]);

  const filteredSuppliers =
    activeTab === 'all' ? intermediaries : intermediaries.filter((s) => s.supplierType === activeTab);

  return (
    <div className="space-y-8">
      {/* --- The directory comes first: filters, then listings. --- */}
      <div className="flex flex-wrap gap-2 pb-4 border-b border-slate-800">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-mono font-semibold transition-all ${
                isActive
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20 border border-blue-500'
                  : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white hover:border-slate-700'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
              <span className={`text-[10px] ${isActive ? 'text-blue-100' : 'text-slate-500'}`}>{tab.count}</span>
            </button>
          );
        })}
      </div>

      {filteredSuppliers.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-12 text-center">
          <p className="text-sm text-slate-300">No listings under this trade type yet.</p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredSuppliers.map((sup) => (
            <div
              key={sup.id}
              className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl relative overflow-hidden group hover:border-blue-500/50 transition-all flex flex-col justify-between h-full"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  {/* The badge consults the row's own `is_verified` column. It used
                      to be a constant on every card regardless of the column. */}
                  {sup.isVerified ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-950 text-[10px] font-mono font-semibold text-emerald-400 border border-emerald-800">
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" /> Verified — GSTIN on record
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-800 text-[10px] font-mono font-semibold text-slate-300 border border-slate-700">
                      <AlertTriangle className="w-3 h-3 text-amber-400" /> Not yet verified
                    </span>
                  )}
                  <span className="text-[10px] text-slate-500 font-mono uppercase tracking-wider shrink-0">
                    {(TYPE_LABELS[sup.supplierType] ?? sup.supplierType).split(' ')[0]}
                  </span>
                </div>

                <h3 className="text-lg font-bold text-white group-hover:text-blue-400 transition-colors">
                  {sup.name}
                </h3>
                <p className="mt-1 text-xs text-slate-400 font-mono">
                  {sup.gstin ? (
                    <>
                      GSTIN: <span className="text-slate-200">{sup.gstin}</span>
                    </>
                  ) : (
                    // Never fabricate a GSTIN for a row that has none — the card
                    // previously fell back to a hard-coded GSTIN belonging to
                    // another entity entirely.
                    <span className="text-slate-500">GSTIN on request</span>
                  )}
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400 flex items-center gap-1 font-mono">
                  <MapPin className="w-3.5 h-3.5 text-ss-orange" /> {sup.city}, {sup.state}
                </span>
                <Link
                  href="/trade-desk"
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold transition-colors shadow-md"
                >
                  Enquire
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* --- Trust & grievance, at the foot of the page. ---
          The dispute banner used to be the first thing on /suppliers, above the
          filters and the listings, with a per-card "Complain Box" button on
          every listing. Complaint framing now sits below the directory the
          visitor came for. */}
      <section
        id="disputes"
        className="scroll-mt-28 rounded-3xl border border-slate-800 bg-slate-900/80 p-6 md:p-8"
      >
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-xs font-mono mb-3">
          <Scale className="w-3.5 h-3.5 text-ss-orange" /> Trust &amp; Grievance
        </div>
        <h2 className="text-xl sm:text-2xl font-bold text-white font-display tracking-tight">
          Disputes &amp; Trade Grievances
        </h2>
        <p className="mt-2 max-w-3xl text-sm text-slate-300 leading-relaxed">
          No dispute is recorded against any listing in this directory today. If a trade goes wrong,
          the grievance is logged with the desk here — with the documentary proof the desk asks for
          (invoice, weighbridge slip, mill test certificate) — and the outcome is recorded against the
          listing. The desk is run by Singhi Enterprises, Burrabazar, Kolkata.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            onClick={() => setDisputeTarget('Recorded disputes — Burrabazar trade desk')}
            className="px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-200 text-xs font-mono font-semibold transition-all flex items-center gap-2"
          >
            <ShieldCheck className="w-4 h-4 text-blue-400" /> View recorded disputes
          </button>
          <button
            onClick={() => setDisputeTarget('Burrabazar trade desk — grievance')}
            className="px-4 py-2.5 rounded-xl border border-amber-800/60 bg-amber-950/30 hover:bg-amber-950/50 text-amber-200 text-xs font-mono font-semibold transition-all flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-amber-400" /> File a trade dispute
          </button>
          <Link
            href="/trust"
            className="px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-200 text-xs font-mono font-semibold transition-all inline-flex items-center gap-2"
          >
            Supplier trust scoreboard
          </Link>
        </div>
      </section>

      {disputeTarget && (
        <DisputeLedgerModal
          supplierName={disputeTarget}
          isOpen={true}
          onClose={() => setDisputeTarget(null)}
        />
      )}
    </div>
  );
}
