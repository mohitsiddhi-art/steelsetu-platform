/**
 * Product-photo audit rules — reading and judging a dropped-in image.
 *
 * Kept separate from the CLI (`verify-product-images.ts`) so the rules can be
 * exercised directly by a harness, and so nothing here has side effects on
 * import. Deliberately **dependency-free**: the dimensions are read from the
 * file header, which keeps the review step runnable anywhere without pulling an
 * image library into the repo.
 */

/** The catalogue this repo seeds — used only for reporting. */
export const EXPECTED_SKUS = [
  'ACC-FRP-CORR-DAYLIGHT',
  'ACC-GI-BINDING-WIRE',
  'ACC-GI-PLAIN-RIDGE',
  'ACC-MOUNT-SDS-12x25',
  'ACC-MOUNT-SDS-12x55',
  'ACC-POLY-MULTIWALL-20',
  'ACC-PPGL-CORNER-GABLE',
  'ACC-PPGL-DONGA-VALLEY',
  'ACC-PPGL-RIDGE-050',
  'ACC-TURBO-VENT-24',
  'CR-CL-060-IS513',
  'CR-CL-100-IS513',
  'CR-SHUTTER-PATTI-18G',
  'GI-040-120GSM-REG',
  'GI-047-080GSM',
  'GI-PLAIN-060-120GSM',
  'GI-PRF-050-120GSM',
  'GL-COIL-045-AZ70',
  'GL-COIL-060-AZ150',
  'HR-CL-016-E350',
  'HR-CL-025-E250',
  'HR-CL-030-E250',
  'MS-ANG-50-50-6',
  'MS-CH-100-50',
  'MS-SQ-025-6',
  'PPGL-047-AZ150-GRY',
  'PPGL-050-AZ150-BLU',
  'PPGL-060-AZ150-RED',
  'PPGL-CL-035-AZ70',
  'PPGL-CL-047-AZ150',
  'PRD-001',
  'PRD-002',
  'PRD-003',
  'PRD-004',
  'PRD-005',
  'PRD-006',
  'PRD-007',
  'PRD-008',
  'PRD-009',
  'PRD-010',
  'PRD-011',
  'PRD-012',
  'PRD-013',
  'PRD-014',
  'PRD-015',
  'PRD-016',
  'PRD-017',
  'PRD-018',
  'PRD-019',
  'PRD-020',
  'PRD-021',
  'PRD-022',
  'PRD-023',
  'PRD-024',
  'PRD-025',
  'PRD-026',
  'PRD-027',
  'PRD-028',
  'PRD-029',
  'PRD-030',
  'PRD-031',
  'PRD-032',
  'PRD-033',
  'PRD-034',
  'PRD-035',
  'PRD-036',
  'PRD-037',
  'PRD-038',
  'PRD-039',
  'PRD-040',
  'PRD-041',
  'PRD-042',
  'PRD-043',
  'PRD-044',
  'PRD-045',
  'PRD-046',
  'PRD-047',
  'PRD-048',
  'PRD-049',
  'PRD-050',
  'PROD-PUF-ROOF-PANEL',
  'TMT-012-FE500D',
  'TMT-016-FE550D',
];

/** Below this width a photo looks soft on a 3-up desktop grid. */
export const MIN_WIDTH = 1200;
/** Above this we warn — the README asks for ≤200 KB. */
export const MAX_BYTES = 400 * 1024;
/** The card frame is ~16:7; anything wildly off reflows the grid. */
export const ASPECT_MIN = 1.8;
export const ASPECT_MAX = 2.9;
export const ASPECT_IDEAL = 16 / 7;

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
