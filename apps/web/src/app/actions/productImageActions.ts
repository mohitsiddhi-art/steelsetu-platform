'use server';

import sharp from 'sharp';
import { getStaffIdentity } from '@/services/authService';
import { createSupabaseServerClient } from '@/lib/supabaseServer';
import { productImageFilename, productImagePath } from '@/lib/storefront';
import {
  ALLOWED_MIME,
  BUCKET_MAX_BYTES,
  auditPhoto,
  readImageSize,
  sniffMime,
  type ImageSize,
} from '@/lib/imageIntake';

/**
 * Staff-only product-photo upload.
 *
 * Replaces the workflow this project has used so far — drop a `.webp` into
 * `apps/web/public/images/products/` by hand, run `verify-product-images.ts`,
 * then hand-apply an `UPDATE products SET image_url = …`. That path worked, but
 * it needed a shell and it left every future photo to whoever had one.
 *
 * Three things are enforced here, in this order, and each is a refusal rather
 * than a warning:
 *
 *   1. **A staff session.** `app_metadata.staff = true`, the same claim the rest
 *      of the desk actions verify. The env-credential `/admin` cookie is a
 *      different lock and does not authorise this on its own. The bucket's RLS
 *      policies (migration 044) re-check the same claim on `storage.objects`, so
 *      this is belt and braces: the action can only ask, the database decides.
 *   2. **The file is what it claims to be.** Type is sniffed from the **magic
 *      bytes**, never the filename or the browser's `File.type` — both are
 *      attacker-controlled labels. A JPEG renamed `.png` dies here.
 *   3. **It fits the shelf.** The bucket's `file_size_limit` is 512 KB, so an
 *      oversized file is refused with a number the operator can act on, instead
 *      of failing later with a storage error nobody can read.
 *
 * The dimensions/size/aspect checks are **advisory**, not refusals. They are the
 * ones the CLI has always warned about, they are unchanged, and they are
 * reported through `note` — because the re-encode below fixes the weight anyway,
 * and a 900px photo of a genuinely obscure SKU is better in the catalogue than
 * no photo. Silently dropping it would be the worse outcome.
 *
 * EXIF is stripped by construction: `sharp` discards metadata unless
 * `withMetadata()` is called, so the GPS in a phone photo never reaches Storage.
 * Orientation is applied first via `.rotate()`, otherwise a portrait phone photo
 * would be stripped of the flag that told the browser to turn it upright.
 */

const BUCKET = 'product-images';
const TARGET_WIDTH = 1600;
const WEBP_QUALITY = 82;

export type PhotoUploadResult =
  | { ok: true; path: string; url: string; note?: string }
  | {
      ok: false;
      reason: string;
      /**
       * Present only when the object reached Storage but the catalogue row was
       * NOT updated. The two are separate facts and the UI must be able to say
       * "the file uploaded, the row did not change" rather than pick one.
       */
      path?: string;
    };

/** A staff-readable refusal. Never a silent failure. */
function refuse(reason: string, path?: string): PhotoUploadResult {
  return path ? { ok: false, reason, path } : { ok: false, reason };
}

export async function uploadProductPhotoAction(formData: FormData): Promise<PhotoUploadResult> {
  // ---- 1. who is asking ----------------------------------------------------
  const staff = await getStaffIdentity();
  if (!staff) {
    return refuse('Staff sign-in required. Sign in as staff and try again.');
  }

  const sku = String(formData.get('sku') ?? '').trim();
  const file = formData.get('file');

  if (!sku) return refuse('Choose the product this photo belongs to.');
  if (!(file instanceof File) || file.size === 0) {
    return refuse('Choose an image file to upload.');
  }

  const supabase = await createSupabaseServerClient();

  // ---- 2. the SKU must be real, so no object is ever orphaned --------------
  const { data: product, error: lookupError } = await supabase
    .from('products')
    .select('id, sku')
    .eq('sku', sku)
    .maybeSingle();

  if (lookupError) {
    return refuse(`Could not look up the SKU (${lookupError.message}). Nothing was uploaded.`);
  }
  if (!product) {
    return refuse(`No product carries the SKU ${sku}. Nothing was uploaded.`);
  }

  // ---- 3. it must fit the shelf -------------------------------------------
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length > BUCKET_MAX_BYTES) {
    return refuse(
      `That file is ${Math.round(bytes.length / 1024)} KB and the photo bucket tops out at ` +
        `${Math.round(BUCKET_MAX_BYTES / 1024)} KB. Nothing was uploaded.`
    );
  }

  // ---- 4. it must be what it says it is ------------------------------------
  const mime = sniffMime(bytes);
  if (!mime) {
    return refuse(
      'That file is not a PNG, JPEG, WebP or AVIF — its header does not match any of them. ' +
        'A renamed file is still the wrong file. Nothing was uploaded.'
    );
  }
  if (!(ALLOWED_MIME as readonly string[]).includes(mime)) {
    return refuse(`${mime} is not accepted by the photo bucket. Nothing was uploaded.`);
  }

  // ---- 5. read + re-encode -------------------------------------------------
  // `sharp` also understands AVIF, which the dependency-free header reader in
  // lib/imageIntake.ts cannot; fall back to the header reader only if sharp
  // reports no dimensions.
  let size: ImageSize | null;
  let encoded: Buffer;
  try {
    const meta = await sharp(bytes).metadata();
    size =
      meta.width && meta.height
        ? {
            width: meta.width,
            height: meta.height,
            format:
              meta.format === 'png' || meta.format === 'jpeg' || meta.format === 'webp'
                ? meta.format
                : 'unknown',
          }
        : readImageSize(bytes);

    encoded = await sharp(bytes)
      .rotate() // bake in EXIF orientation BEFORE metadata is dropped
      .resize({ width: TARGET_WIDTH, withoutEnlargement: true, fit: 'inside' })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
  } catch (err) {
    return refuse(
      `That image could not be decoded (${err instanceof Error ? err.message : 'unknown error'}). ` +
        'Nothing was uploaded.'
    );
  }

  if (encoded.length > BUCKET_MAX_BYTES) {
    return refuse(
      `Re-encoding still came to ${Math.round(encoded.length / 1024)} KB, over the bucket's ` +
        `${Math.round(BUCKET_MAX_BYTES / 1024)} KB ceiling. Nothing was uploaded.`
    );
  }

  const note = auditPhoto(size, bytes.length).join(' · ') || undefined;

  // ---- 6. put it where the storefront already looks ------------------------
  // The path is derived from the SKU, so a re-shoot overwrites the same object
  // and a retry after a network failure is idempotent rather than accumulating
  // `-v2`, `-v3` copies nobody will ever clean up.
  const filename = productImageFilename(sku);
  const objectPath = `products/${filename}`;

  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(objectPath, encoded, {
    contentType: 'image/webp',
    upsert: true,
    cacheControl: '3600',
  });

  if (uploadError) {
    return refuse(`The upload failed (${uploadError.message}). Nothing changed.`);
  }

  // ---- 7. verify it actually landed ---------------------------------------
  // A resolved promise is not an object in a bucket. Read it back.
  const { data: listed, error: listError } = await supabase.storage
    .from(BUCKET)
    .list('products', { search: filename, limit: 1 });

  if (listError || !listed?.some((entry) => entry.name === filename)) {
    return refuse(
      'The upload reported success but the object is not in the bucket. Nothing may have been stored — ' +
        'check the bucket before relying on this photo.'
    );
  }

  // ---- 8. point the catalogue row at it -----------------------------------
  const publicUrl = supabase.storage.from(BUCKET).getPublicUrl(objectPath).data.publicUrl;
  const imagePath = productImagePath(sku);

  // `.select()` matters: it turns a silent no-op into a countable result. There
  // is currently NO staff UPDATE policy on `products` (only a public SELECT), so
  // this update returns zero rows and no error — and the caller must be told
  // that rather than shown a tick.
  const { data: updated, error: updateError } = await supabase
    .from('products')
    .update({ image_url: imagePath })
    .eq('id', product.id)
    .select('id');

  if (updateError) {
    return refuse(
      `The photo is in the bucket but products.image_url was not updated (${updateError.message}). ` +
        'Re-running is safe — the object path is fixed by the SKU.',
      imagePath
    );
  }

  if (!updated || updated.length === 0) {
    return refuse(
      'The photo is in the bucket, but the catalogue row was NOT updated: the products table ' +
        'currently has no staff UPDATE policy, so a staff session cannot change image_url. ' +
        'The storefront will keep showing the generated tile until that policy exists.',
      imagePath
    );
  }

  return { ok: true, path: imagePath, url: publicUrl, note };
}
