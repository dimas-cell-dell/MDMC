/**
 * N23-3 - sanitasi foto warga di sisi server. Klien memperkecil foto lewat kanvas (yang sendirinya membuang EXIF);
 * server tetap membuang SELURUH segmen metadata JPEG (APP1-APP15 termasuk EXIF/GPS/XMP, serta komentar) sebagai
 * pertahanan berlapis, dan menolak apa pun yang bukan JPEG sah atau terlalu besar.
 */
import { MAX_PHOTO_BYTES } from "./types";

const DATA_URL = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/;

/** Membuang segmen APP1..APP15 (0xE1..0xEF) dan COM (0xFE); APP0 (JFIF) dan segmen citra dipertahankan. */
export function stripJpegMetadata(input: Uint8Array): Uint8Array | null {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) return null;
  const out: number[] = [0xff, 0xd8];
  let i = 2;
  while (i < input.length) {
    if (input[i] !== 0xff) return null;
    let marker = input[i + 1];
    while (marker === 0xff && i + 2 < input.length) {
      i += 1;
      marker = input[i + 1];
    }
    if (marker === undefined) return null;
    if (marker === 0xd9) {
      out.push(0xff, 0xd9);
      return Uint8Array.from(out);
    }
    if (marker === 0xda) {
      // Mulai data pindai: salin sisanya apa adanya (sampai EOI).
      for (let k = i; k < input.length; k += 1) out.push(input[k]);
      return out[out.length - 2] === 0xff && out[out.length - 1] === 0xd9 ? Uint8Array.from(out) : null;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      out.push(0xff, marker);
      i += 2;
      continue;
    }
    if (i + 3 >= input.length) return null;
    const length = (input[i + 2] << 8) | input[i + 3];
    if (length < 2 || i + 2 + length > input.length) return null;
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!drop) for (let k = i; k < i + 2 + length; k += 1) out.push(input[k]);
    i += 2 + length;
  }
  return null;
}

export interface SanitizedPhoto {
  b64: string;
  bytes: number;
}

/** `null` bila bukan JPEG sah, rusak, atau melebihi batas ukuran. */
export function sanitizePhotoDataUrl(dataUrl: unknown): SanitizedPhoto | null {
  if (typeof dataUrl !== "string" || dataUrl.length > Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 64) return null;
  const match = DATA_URL.exec(dataUrl);
  if (!match) return null;
  const raw = Uint8Array.from(Buffer.from(match[1], "base64"));
  if (raw.length === 0 || raw.length > MAX_PHOTO_BYTES) return null;
  const clean = stripJpegMetadata(raw);
  if (!clean || clean.length > MAX_PHOTO_BYTES) return null;
  return { b64: Buffer.from(clean).toString("base64"), bytes: clean.length };
}

/** Ilustrasi SVG berlabel SIMULASI untuk foto contoh Simulasi (tanpa wajah/orang nyata). */
export function simulationIllustrationSvg(label: string): string {
  const safe = label.replace(/[^\p{L}\p{N} ,.\-]/gu, " ").slice(0, 60);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" role="img" aria-label="Ilustrasi SIMULASI: ${safe}"><rect width="320" height="200" fill="#e2e8f0"/><path d="M0 150 Q80 110 160 150 T320 140 V200 H0Z" fill="#93c5fd"/><path d="M40 150 L120 70 L200 150Z" fill="#94a3b8"/><text x="160" y="40" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="700" fill="#0f172a">ILUSTRASI · SIMULASI</text><text x="160" y="62" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#334155">${safe}</text></svg>`;
}
