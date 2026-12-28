'use client';

import { useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { uploadProductPhotoAction, type PhotoUploadResult } from '@/app/actions/productImageActions';

export interface SkuOption {
  sku: string;
  name: string;
  /** Already has a photo in the bucket or on disk. */
  hasPhoto: boolean;
}

/**
 * Upload a product photo.
 *
 * The server action does the deciding — staff session, magic-byte type check,
 * size ceiling, re-encode, upload, and the row update. This component's only job
 * is to keep the operator's file and SKU in state so **retrying is one click**,
 * and to report the outcome honestly.
 *
 * Two states it must never blur together, because the action distinguishes them
 * and the difference matters:
 *
 *   - the upload failed outright, and nothing changed; and
 *   - the object reached Storage but `products.image_url` did not move — the
 *     catalogue will keep showing the generated tile. That is a partial success
 *     and is rendered as a warning with its own wording, never as a tick.
 */
export default function ProductPhotoUploader({ skus }: { skus: SkuOption[] }) {
  const [sku, setSku] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PhotoUploadResult | null>(null);

  // Keep the last attempt so a retry reuses exactly the same inputs.
  const attempt = { sku, file };
  const canSubmit = Boolean(attempt.sku) && Boolean(attempt.file) && !busy;

  async function submit() {
    if (!attempt.file || !attempt.sku) return;
    setBusy(true);
    setResult(null);
    const formData = new FormData();
    formData.set('sku', attempt.sku);
    formData.set('file', attempt.file);
    try {
      setResult(await uploadProductPhotoAction(formData));
    } catch (err) {
      // A throw here is a transport/runtime failure, not a refusal by the rules.
      setResult({
        ok: false,
        reason:
          `The request did not complete (${err instanceof Error ? err.message : 'network error'}). ` +
          'Nothing changed. Your file and SKU are still selected — retry when you are ready.',
      });
    } finally {
      setBusy(false);
    }
  }

  const failed = result !== null && !result.ok;
  // The action returns a `path` on the partial case: object stored, row not updated.
  const partial = failed && Boolean((result as { path?: string }).path);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-mono text-slate-400 mb-1">Product SKU</label>
          <select
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            disabled={busy}
            className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none disabled:opacity-60"
          >
            <option value="">Choose a SKU…</option>
            {skus.map((option) => (
              <option key={option.sku} value={option.sku}>
                {option.sku}
                {option.hasPhoto ? ' — has a photo' : ''}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-[11px] text-slate-500 font-mono">
            The object path is derived from the SKU, so uploading again replaces the same photo.
          </p>
        </div>

        <div>
          <label className="block text-xs font-mono text-slate-400 mb-1">Photo file</label>
          <label
            className={`flex items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-sm cursor-pointer transition-colors ${
              busy
                ? 'border-slate-800 text-slate-500'
                : 'border-slate-700 text-slate-300 hover:border-blue-500'
            }`}
          >
            <Camera className="w-4 h-4 text-blue-400 shrink-0" />
            <span className="font-mono text-xs truncate">
              {file ? file.name : 'Choose a PNG, JPEG, WebP or AVIF'}
            </span>
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.avif,image/png,image/jpeg,image/webp,image/avif"
              disabled={busy}
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null;
                setFile(picked);
                setResult(null);
              }}
              className="sr-only"
            />
          </label>
          <p className="mt-1.5 text-[11px] text-slate-500 font-mono">
            Type is checked against the file&apos;s header, not its name. EXIF (including GPS) is stripped.
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={submit}
        disabled={!canSubmit}
        className="inline-flex items-center gap-2 rounded-xl bg-ss-orange px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" /> Uploading…
          </>
        ) : failed ? (
          <>
            <RefreshCw className="w-4 h-4" /> Retry upload
          </>
        ) : (
          <>
            <Camera className="w-4 h-4" /> Upload photo
          </>
        )}
      </button>

      {result?.ok && (
        <div className="rounded-xl border border-emerald-800 bg-emerald-950/50 p-4 space-y-1.5">
          <p className="flex items-center gap-2 text-sm font-bold text-white">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> Photo uploaded and the
            catalogue row updated
          </p>
          <p className="text-xs text-slate-300 font-mono break-all">Catalogue path: {result.path}</p>
          <p className="text-xs text-slate-400 font-mono break-all">Bucket URL: {result.url}</p>
          {result.note && (
            <p className="text-xs text-amber-200/90 leading-relaxed pt-1">
              Advisory (not blocking): {result.note}
            </p>
          )}
        </div>
      )}

      {failed && (
        <div
          className={`rounded-xl border p-4 space-y-1.5 ${
            partial ? 'border-amber-800 bg-amber-950/40' : 'border-red-900 bg-red-950/40'
          }`}
        >
          <p className="flex items-center gap-2 text-sm font-bold text-white">
            <AlertTriangle className={`w-4 h-4 shrink-0 ${partial ? 'text-amber-400' : 'text-red-400'}`} />
            {partial ? 'Uploaded, but the catalogue row was not updated' : 'Nothing was changed'}
          </p>
          <p className="text-xs text-slate-200 leading-relaxed">{(result as { reason: string }).reason}</p>
          {partial && <p className="text-xs text-slate-400 font-mono">Object path: {(result as { path: string }).path}</p>}
        </div>
      )}
    </div>
  );
}
