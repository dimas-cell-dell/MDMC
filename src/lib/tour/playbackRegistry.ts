/**
 * Registri sumber daya putar (N19-3, G10): setiap pewaktu, loop `requestAnimationFrame`, atau
 * pendengar yang hanya berguna saat tur MEMUTAR mendaftar di sini dan melepas dirinya saat
 * jeda/unmount. Metrik uji `window.__MDIS_TOUR_METRICS__.playbackResources` membaca jumlahnya;
 * saat jeda wajib 0 sehingga "pause ⇒ 0 pendengar tur" dapat dibuktikan, bukan diasumsikan.
 *
 * Modul-tingkat tunggal di sisi klien (efek React hanya berjalan di peramban); aman diimpor
 * di server karena tidak menyentuh DOM.
 */

const registry = new Map<number, string>();
let nextId = 1;

/** Daftarkan satu sumber daya; kembalikan fungsi pelepas (idempoten). */
export function registerPlaybackResource(kind: string): () => void {
  const id = nextId;
  nextId += 1;
  registry.set(id, kind);
  return () => {
    registry.delete(id);
  };
}

export function playbackResourceCount(): number {
  return registry.size;
}

/** Jenis unik sumber daya yang sedang aktif, terurut abjad. */
export function playbackResourceKinds(): string[] {
  return [...new Set(registry.values())].sort();
}

/** Hanya untuk uji dan pemasangan ulang pemutar. */
export function resetPlaybackRegistry(): void {
  registry.clear();
}
