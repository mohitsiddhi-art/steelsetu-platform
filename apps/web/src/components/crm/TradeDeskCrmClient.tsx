'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  ClipboardList,
  Loader2,
  Package,
  ScrollText,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { EMPTY_CRM_SNAPSHOT, loadCrmSnapshot, type ErpSnapshot } from '@/services/crmService';

/**
 * Trade-desk CRM shell — Module 3.
 *
 * Reads the signed-in merchant's own tenant from the server on mount. Nothing
 * is cached in the browser, so switching accounts (or signing out) can never
 * surface another merchant's customers, stock, documents or ledger.
 */
export default function TradeDeskCrmClient({ initialRfqs }: { initialRfqs: unknown[] }) {
  const [snapshot, setSnapshot] = useState<ErpSnapshot>(EMPTY_CRM_SNAPSHOT);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await loadCrmSnapshot();
        if (!cancelled) setSnapshot(data);
      } catch {
        if (!cancelled) setError('Could not load your trade desk. Please reload.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const merchant = snapshot.merchant;

  const tiles = [
    { label: 'Customers', value: snapshot.customers.length, icon: Users, href: '/trade-desk' },
    { label: 'Vendors', value: snapshot.vendors.length, icon: Truck, href: '/trade-desk' },
    { label: 'Stock items', value: snapshot.stock.length, icon: Package, href: '/trade-desk' },
    { label: 'Documents', value: snapshot.documents.length, icon: ClipboardList, href: '/trade-desk' },
    { label: 'Ledger entries', value: snapshot.ledger.length, icon: ScrollText, href: '/trade-desk' },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-blue-300">
            <Building2 size={14} /> Trade Desk CRM
          </div>
          <h1 className="mt-1 text-xl font-bold text-white">
            {loading ? 'Loading your workspace…' : merchant?.legalName ?? 'No merchant yet'}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            {merchant?.gstin ? (
              <>
                GSTIN <span className="font-mono">{merchant.gstin}</span>
                {merchant.city ? ` · ${merchant.city}` : ''}
              </>
            ) : (
              'Your own tenant — customers, stock, documents and ledger are scoped to this account only.'
            )}
          </p>
        </div>
        {loading && <Loader2 size={16} className="animate-spin text-slate-500" />}
      </header>

      <div className="flex items-start gap-2 rounded-2xl border border-slate-800 bg-slate-900/50 p-4 text-[11px] leading-relaxed text-slate-400">
        <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-400" />
        <span>
          Every record below belongs to <span className="text-slate-200">{merchant?.legalName ?? 'this merchant'}</span>.
          Reads and writes are scoped by the database itself (tenant membership policies), and nothing is stored in the
          browser — so no other account can see this data.
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-red-800 bg-red-950/60 px-3 py-2 text-xs text-red-300">{error}</div>
      )}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <Link
              key={tile.label}
              href={tile.href}
              className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 transition-colors hover:border-slate-600"
            >
              <div className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                <Icon size={13} className="text-blue-400" />
                {tile.label}
              </div>
              <div className="mt-1.5 font-mono text-xl font-bold text-white">
                {loading ? '—' : tile.value}
              </div>
            </Link>
          );
        })}
      </section>

      <p className="text-[10px] text-slate-500">
        RFQs visible to this session: {initialRfqs.length}. Stock only moves by posting a movement, and the udhaar
        ledger is append-only double entry — corrections are new entries, never edits.
      </p>
    </div>
  );
}
