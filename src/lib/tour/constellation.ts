/**
 * Konstelasi 14 modul (N19-3, G9/G16) — murni.
 *
 * Modul menyala kumulatif: sebuah modul menyala setelah bab pertama yang menjalankannya
 * dimulai; layar Ringkasan menyalakan seluruh 14 modul. Daftar urut mengikuti kemunculan
 * pertama pada indeks tunggal, sehingga chip ponsel "k/14 modul", dock desktop, dan teks
 * padanan pembaca layar membaca angka yang sama.
 */

import { TOUR_INDEX, TOUR_MODUL_IDS, type TourModulId } from "./index";

export function litModuleIds(bab: number, summary: boolean): TourModulId[] {
  if (summary) return [...TOUR_MODUL_IDS];
  const lit: TourModulId[] = [];
  for (const entry of TOUR_INDEX) {
    if (entry.bab > bab) break;
    for (const id of entry.modul) {
      if (!lit.includes(id)) lit.push(id);
    }
  }
  return lit;
}

export function litModuleCount(bab: number, summary: boolean): number {
  return litModuleIds(bab, summary).length;
}

/** Padanan teks untuk pembaca layar: "k dari 14 modul sudah tampil". */
export function constellationAnnouncement(count: number): string {
  return `${count} dari ${TOUR_MODUL_IDS.length} modul sudah tampil`;
}
