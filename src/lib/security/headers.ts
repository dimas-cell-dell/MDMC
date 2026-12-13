/**
 * N24-2 - header keamanan HTTP untuk seluruh rute (dipasang oleh `next.config.ts`).
 *
 * CSP sengaja HANYA memuat arahan yang tidak merusak aplikasi (kerangka, objek, base, form). `script-src`/`style-src`
 * ketat belum dipasang karena Next menyisipkan skrip inline dan peta memuat ubin dari beberapa asal; dicatat sebagai
 * keterbatasan di `docs/LIMITATIONS.md` dan `docs/DEVIATIONS.md` (N24-2).
 * `X-Frame-Options: SAMEORIGIN` + `frame-ancestors 'self'`: Tur dan Cerita Modul memakai iframe sesama-asal.
 * Mikrofon/lokasi diizinkan hanya untuk asal sendiri (laporan warga suara/lokasi); kamera dan lainnya dimatikan.
 */
export interface SecurityHeader {
  key: string;
  value: string;
}

export const SECURITY_HEADERS: readonly SecurityHeader[] = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(self), payment=(), usb=(), interest-cohort=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'" },
];
