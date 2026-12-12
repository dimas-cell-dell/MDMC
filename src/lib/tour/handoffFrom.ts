/**
 * Pola nilai `?from=tur-N` / `?from=tur-ringkasan` pada serah-terima Ambil alih ⇄ Kembali ke tur
 * (N19-5, G13/G18).
 *
 * Berkas daun tanpa impor: konteks mode aplikasi (bundel tata letak yang dimuat semua halaman)
 * cukup mengenali "ini serah-terima dari tur" tanpa menarik indeks tur ke JS awal beranda.
 * Penegakan batas bab 1–20 ada di `parseHandoff` (`handoff.ts`).
 */
export const HANDOFF_FROM_RE = /^tur-([1-9][0-9]?)$/;

/** Nilai `from` untuk tautan "Coba sendiri" pada layar Ringkasan (bukan bab tertentu). */
export const HANDOFF_FROM_RINGKASAN = "tur-ringkasan";

/**
 * `true` bila nilai `from` berbentuk `tur-N` (N bilangan bulat 1–99 tanpa nol di depan) atau
 * tepat `tur-ringkasan`. Keduanya membuka modul dalam Mode Simulasi pada jam dunia hari tur.
 */
export function isTourHandoffFrom(value: string | null | undefined): boolean {
  return (
    typeof value === "string" && (HANDOFF_FROM_RE.test(value) || value === HANDOFF_FROM_RINGKASAN)
  );
}
