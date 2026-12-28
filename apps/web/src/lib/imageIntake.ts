/**
 * Product-photo intake rules — the one place a photo is judged.
 *
 * This module is the shared source of truth for two callers that must never
 * drift apart:
 *
 *   - `scripts/verify-product-images.ts` — the pre-flight check over files that
 *     were dropped into `public/images/products/` by hand; and
 *   - `app/actions/productImageActions.ts` — the staff upload path, which now
 *     writes to the `product-images` Storage bucket.
 *
 * If the floors lived in both places, someone could loosen the upload path
 * without noticing the CLI still blessed a file the storefront cannot use — or
 * tighten the CLI while uploads kept sailing past it.
 *
 * The header reader (`readImageSize`) is deliberately **dependency-free**: it
 * reads dimensions out of the file header so the CLI stays runnable without an
 * image library. The upload action gets dimensions from `sharp` instead — which
 * also understands AVIF, a format this header walker cannot decode — and both
 * then hand the result to the same `auditPhoto`.
 *
 * Nothing here uses a session, a network or a filesystem, so it is safe to
 * import from anywhere on the server side.
 */

/** Below this width a photo looks soft on a 3-up desktop grid. */
export const MIN_WIDTH = 1200;
/** Above this we warn — the README asks for ≤200 KB. */
export const MAX_BYTES = 400 * 1024;
/** The card frame is ~16:7; anything wildly off reflows the grid. */
export const ASPECT_MIN = 1.8;
export const ASPECT_MAX = 2.9;
export const ASPECT_IDEAL = 16 / 7;

/**
 * The hard ceiling, and it is not a preference: this is the `file_size_limit`
 * set on the `product-images` bucket in migration 044. Storage refuses anything
 * larger, so the action must refuse it first and say why, rather than let the
 * upload fail with a bucket error the operator cannot act on.
 */
export const BUCKET_MAX_BYTES = 512 * 1024;

/** What the bucket accepts — kept in step with `allowed_mime_types` in 044. */
export const ALLOWED_MIME = ['image/webp', 'image/jpeg', 'image/png', 'image/avif'] as const;
export type AllowedMime = (typeof ALLOWED_MIME)[number];

export interface ImageSize {
  width: number;
  height: number;
  /** The container format we detected. */
  format: 'png' | 'jpeg' | 'webp' | 'unknown';
}

/**
 * Read the pixel dimensions straight out of the file header.
 *
 * Handles PNG (IHDR), JPEG (SOFn), and WebP in all three flavours — lossy
 * (VP8), lossless (VP8L) and extended (VP8X), which is what most exporters
 * write for WebP. Returns `null` when nothing parseable is found; callers treat
 * that as "could not read", never as a pass.
 */
export function readImageSize(buf: Buffer): ImageSize | null {
  // ---- PNG ---------------------------------------------------------------
  if (
    buf.length > 24 &&
    buf[0] === 0x89 &&
    buf.toString('latin1', 1, 4) === 'PNG' &&
    buf.toString('latin1', 12, 16) === 'IHDR'
  ) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), format: 'png' };
  }

  // ---- JPEG --------------------------------------------------------------
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buf[offset + 1];
      // SOF0–SOF3, SOF5–SOF7, SOF9–SOF11, SOF13–SOF15 carry the frame size.
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof) {
        return {
          width: buf.readUInt16BE(offset + 7),
          height: buf.readUInt16BE(offset + 5),
          format: 'jpeg',
        };
      }
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd9)) {
        offset += 2;
        continue;
      }
      const segmentLength = buf.readUInt16BE(offset + 2);
      if (segmentLength < 2) break;
      offset += 2 + segmentLength;
    }
    return null;
  }

  // ---- WebP --------------------------------------------------------------
  if (
    buf.length > 30 &&
    buf.toString('latin1', 0, 4) === 'RIFF' &&
    buf.toString('latin1', 8, 12) === 'WEBP'
  ) {
    const chunk = buf.toString('latin1', 12, 16);

    if (chunk === 'VP8X') {
      // Extended: 1 byte flags, 3 bytes reserved, then width-1 / height-1 as
      // 24-bit little-endian values.
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { width, height, format: 'webp' };
    }

    if (chunk === 'VP8L') {
      // Lossless: 0x2F signature, then 14 bits of width-1 and 14 bits of
      // height-1 packed into 4 little-endian bytes.
      const bits = buf.readUInt32LE(21);
      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
        format: 'webp',
      };
    }

    if (chunk === 'VP8 ') {
      // Lossy: skip the 3-byte frame tag and the 3-byte start code, then read
      // two 16-bit little-endian values, each masked to 14 bits.
      return {
        width: buf.readUInt16LE(26) & 0x3fff,
        height: buf.readUInt16LE(28) & 0x3fff,
        format: 'webp',
      };
    }

    return null;
  }

  // ---- anything else (e.g. AVIF, which needs a full ISOBMFF walk) ---------
  return null;
}

/**
 * Identify a file by its **magic bytes**, never by its name or the MIME type the
 * browser claimed.
 *
 * On the upload path the browser's `File.type` is attacker-controlled and the
 * extension is a label, so both are worthless as a security decision. A JPEG
 * renamed to `.png` must be caught here. Returns `null` for anything we do not
 * accept — including AVIF whose `ftyp` brand we do not recognise.
 */
export function sniffMime(buf: Buffer): AllowedMime | null {
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length > 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // WebP: "RIFF" ???? "WEBP"
  if (
    buf.length > 12 &&
    buf.toString('latin1', 0, 4) === 'RIFF' &&
    buf.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  // AVIF: ISO-BMFF — "ftyp" at byte 4, brand "avif"/"avis" at byte 8.
  if (buf.length > 12 && buf.toString('latin1', 4, 8) === 'ftyp') {
    const brand = buf.toString('latin1', 8, 12);
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
  }

  return null;
}

/**
 * Judge a photo that is present. Returns human-readable issues, empty when the
 * file passes every check. Never throws.
 */
export function auditPhoto(size: ImageSize | null, bytes: number): string[] {
  const issues: string[] = [];

  if (!size) {
    issues.push('could not read dimensions (unrecognised or corrupt header) — check the file opens');
  } else {
    if (size.width < MIN_WIDTH) {
      issues.push(`only ${size.width}px wide — ≥${MIN_WIDTH}px recommended for the 3-up grid`);
    }
    const aspect = size.width / size.height;
    if (size.width <= size.height) {
      issues.push(`portrait/square (${size.width}×${size.height}) — the card frame is landscape ~16:7`);
    } else if (aspect < ASPECT_MIN || aspect > ASPECT_MAX) {
      issues.push(
        `aspect ${aspect.toFixed(2)} is outside ${ASPECT_MIN}–${ASPECT_MAX} (16:7 ≈ ${ASPECT_IDEAL.toFixed(2)}) — the grid may reflow`
      );
    }
  }

  if (bytes > MAX_BYTES) {
    issues.push(`${Math.round(bytes / 1024)} KB is heavy — resize toward ≤200 KB`);
  }

  return issues;
}
