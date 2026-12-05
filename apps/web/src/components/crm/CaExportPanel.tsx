'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  UploadCloud,
} from 'lucide-react';

/**
 * Phase F — CA export panel.
 *
 * Two deliverables, in order of what works today:
 *   1. the multi-tab workbook download (no credentials, always available);
 *   2. the Google Sheets push, which stays visibly "not configured" until the
 *      two env names are set — the panel never pretends a sync is running.
 *
 * Everything it offers is one-way: Supabase → file/sheet.
 */

interface ExportMeta {
  generatedAt: string;
  counts: Record<string, number>;
  sheets: { name: string; columns: number; rows: number }[];
  sheetsConfigured: boolean;
}

const SHEET_NOTE: Record<string, string> = {
  Sales: 'Tax-invoice register, straight from v_sales_register.',
  Purchase: 'Purchase register, straight from v_purchase_register.',
  Debtors_Ageing: 'Receivables by due-date bucket. Opening and advance rows stay separate.',
  Creditors_Ageing: 'Payables by due-date bucket. Opening and advance rows stay separate.',
  Margin: 'Per-invoice margin. A blank Margin % means no cost basis — never 0%.',
  Meta: 'How the figures were produced, plus row counts.',
};

function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function CaExportPanel() {
  const [meta, setMeta] = useState<ExportMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pushing, setPushing] = useState(false);
  const [pushMsg, setPushMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ca-export?format=json', { cache: 'no-store' });
      if (res.status === 401) {
        setError('Sign in to export.');
        return;
      }
      if (!res.ok) {
        setError('The export endpoint did not answer.');
        return;
      }
      setMeta((await res.json()) as ExportMeta);
    } catch {
      setError('Could not reach the export endpoint.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function push() {
    setPushing(true);
    setPushMsg(null);
    try {
      const res = await fetch('/api/ca-export', { method: 'POST' });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        pushed?: string[];
        error?: string;
        detail?: string;
      };
      if (body.ok) {
        setPushMsg({ ok: true, text: `Pushed ${body.pushed?.length ?? 0} tab(s) — values only.` });
      } else {
        const reason =
          body.error === 'not_configured'
            ? 'Google Sheets push is not configured on this deployment.'
            : body.error === 'unauthorized'
              ? 'Sign in to push.'
              : `Push failed (${body.error ?? 'unknown'}${body.detail ? `: ${body.detail}` : ''}).`;
        setPushMsg({ ok: false, text: reason });
      }
    } catch {
      setPushMsg({ ok: false, text: 'Could not reach the export endpoint.' });
    } finally {
      setPushing(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-white">
            <FileSpreadsheet className="h-4 w-4 text-emerald-300" /> CA export — one-way
          </h2>
          <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-slate-400">
            Reads the reporting views as your signed-in session, so the file carries exactly what you may read.
            Nothing here writes back to the books, and no figure is recomputed — a blank margin stays blank.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/ca-export"
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-950/40 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900/40"
          >
            <Download className="h-3.5 w-3.5" /> Workbook (.xls, 6 tabs)
          </a>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Refresh
          </button>
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">{error}</p>
      )}

      {loading ? (
        <p className="flex items-center gap-2 py-4 text-[11px] text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading the reporting views…
        </p>
      ) : (
        meta && (
          <>
            <div className="overflow-hidden rounded-2xl border border-slate-800">
              <table className="w-full text-left">
                <thead className="bg-slate-900/70 text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Tab</th>
                    <th className="px-3 py-2">Source view</th>
                    <th className="px-3 py-2 text-right">Columns</th>
                    <th className="px-3 py-2 text-right">Rows</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {meta.sheets.map((s, i) => (
                    <tr key={s.name}>
                      <td className="px-3 py-1.5 text-[11px] font-mono text-slate-200">
                        {String(i + 1).padStart(2, '0')} · {s.name}
                      </td>
                      <td className="px-3 py-1.5 text-[11px] text-slate-400">{SHEET_NOTE[s.name] ?? '—'}</td>
                      <td className="px-3 py-1.5 text-right font-mono text-[11px] text-slate-300">{s.columns}</td>
                      <td className="px-3 py-1.5 text-right font-mono text-[11px] text-slate-300">{s.rows}</td>
                      <td className="px-3 py-1.5 text-right">
                        {s.name !== 'Meta' && (
                          <button
                            type="button"
                            onClick={() => {
                              window.location.href = `/api/ca-export?format=csv&sheet=${encodeURIComponent(s.name)}`;
                            }}
                            className="text-[10px] text-blue-300 hover:text-blue-200"
                            title="Download this tab as CSV"
                          >
                            csv
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-[10px] leading-relaxed text-slate-500">
              Generated {new Date(meta.generatedAt).toLocaleString('en-IN')} · Sales {meta.counts.Sales ?? 0} ·
              Purchase {meta.counts.Purchase ?? 0} · Debtors {meta.counts.Debtors_Ageing ?? 0} · Creditors{' '}
              {meta.counts.Creditors_Ageing ?? 0} · Margin {meta.counts.Margin ?? 0} — counted from the views, not
              asserted.
            </p>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
              <h3 className="flex items-center gap-2 text-[12px] font-bold text-white">
                <UploadCloud className="h-4 w-4 text-blue-300" /> Google Sheets push
              </h3>
              {meta.sheetsConfigured ? (
                <>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Configured. Values only (<span className="font-mono">RAW</span>), write-only — no formulas, no
                    read-back, no write to the books.
                  </p>
                  <button
                    type="button"
                    onClick={() => void push()}
                    disabled={pushing}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-[11px] font-bold text-white hover:bg-blue-500 disabled:opacity-60"
                  >
                    {pushing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
                    Push to Google Sheets
                  </button>
                </>
              ) : (
                <p className="mt-1 flex items-start gap-2 text-[11px] text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    <span className="font-semibold">Not configured.</span> The workbook above needs nothing else; the
                    push switches on when <span className="font-mono">GOOGLE_SERVICE_ACCOUNT_JSON</span> and{' '}
                    <span className="font-mono">GOOGLE_SHEETS_ID</span> are set on the deployment.
                  </span>
                </p>
              )}
              {pushMsg && (
                <p
                  className={`mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                    pushMsg.ok
                      ? 'border-emerald-800/60 bg-emerald-950/30 text-emerald-200'
                      : 'border-amber-800/60 bg-amber-950/30 text-amber-200'
                  }`}
                >
                  {pushMsg.ok && <CheckCircle2 className="h-3.5 w-3.5" />}
                  {pushMsg.text}
                </p>
              )}
            </div>
          </>
        )
      )}

      <p className="text-[10px] leading-relaxed text-slate-500">
        Tabs: Sales · Purchase · Debtors_Ageing · Creditors_Ageing · Margin · Meta. Ageing buckets come from the view
        (due-date based); <span className="font-mono">opening</span> and <span className="font-mono">advance</span>{' '}
        rows are kept out of the buckets. Margin basis is disclosed in the Meta tab.
      </p>
    </div>
  );
}
