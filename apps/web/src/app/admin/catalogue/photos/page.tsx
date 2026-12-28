import { connection } from 'next/server';
import Navbar from '@/components/layout/Navbar';
import { requireAdminRole } from '@/services/adminGuard';
import AdminShell from '@/components/admin/AdminShell';
import ProductPhotoUploader, { type SkuOption } from '@/components/admin/ProductPhotoUploader';
import { createSupabaseServerClient } from '@/lib/supabaseServer';

export const instant = false;

export const metadata = {
  title: 'Product photos — Admin console',
  robots: { index: false, follow: false },
};

/**
 * `/admin/catalogue/photos` — replace the hand-drop photo workflow.
 *
 * Until now the only way to give a SKU a photo was to copy a `.webp` into
 * `public/images/products/` and hand-apply an `UPDATE`. This page is the console
 * front door to the upload path that replaces it.
 *
 * **Two locks, and they are not the same lock.** `requireAdminRole` checks the
 * env-credential `/admin` cookie. The upload itself needs a **Supabase staff
 * session** as well, because the bucket's RLS policies (migration 044) evaluate
 * `app_metadata.staff` on the request — so a signed-out operator reaching this
 * page can select a file and will be refused by name when they submit. The page
 * says so up front rather than letting them find out from a red box.
 *
 * The SKU list is read straight from `products` (public SELECT, no session
 * needed) rather than through a filtered catalogue service, because every SKU
 * must be reachable here — archived rows included. A photo for a merged SKU is
 * still a photo someone may want to set.
 */
export default async function AdminProductPhotosPage() {
  // The env-credential cookie makes this render request-time.
  await connection();
  const role = await requireAdminRole(['admin']);

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('products')
    .select('sku, name, image_url')
    .order('sku', { ascending: true });

  const skus: SkuOption[] = (data ?? []).map((row) => ({
    sku: String(row.sku),
    name: String(row.name ?? ''),
    hasPhoto: Boolean(row.image_url),
  }));

  const withPhoto = skus.filter((s) => s.hasPhoto).length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <Navbar />
      <AdminShell
        role={role}
        title="Product photos"
        subtitle="Upload a photo against a SKU. It is validated, re-encoded to WebP and stored in the product-images bucket."
      >
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <p className="text-xs text-slate-300 leading-relaxed">
              The photo is checked against the file&apos;s own header (not its extension), capped at the
              bucket&apos;s 512 KB ceiling, stripped of EXIF, resized to at most 1600 px wide and written as
              WebP. The object path is derived from the SKU, so re-uploading replaces the same photo rather
              than piling up copies.
            </p>
            <p className="mt-2 text-xs text-amber-200/90 leading-relaxed">
              This needs a <strong className="text-white">Supabase staff sign-in</strong>, not just the admin
              console cookie — the bucket&apos;s RLS policies check the staff claim on the request. If you are
              signed in as staff, the upload proceeds; otherwise the action will say so by name.
            </p>
          </div>

          {error ? (
            <div className="rounded-2xl border border-red-900 bg-red-950/40 p-4">
              <p className="text-sm font-bold text-white">The SKU list could not be read</p>
              <p className="mt-1 text-xs text-slate-200 font-mono">{error.message}</p>
              <p className="mt-1 text-xs text-slate-400">
                Uploading is disabled until the catalogue can be listed — a SKU that cannot be verified must
                not receive a photo.
              </p>
            </div>
          ) : (
            <>
              <p className="text-xs font-mono text-slate-400">
                {withPhoto} of {skus.length} products carry a photo. The rest render a generated tile.
              </p>
              <ProductPhotoUploader skus={skus} />
            </>
          )}
        </div>
      </AdminShell>
    </div>
  );
}
