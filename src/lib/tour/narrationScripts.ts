import { TOUR_RINGKASAN, TOUR_TOTAL_BAB, requireTourIndexEntry } from "./index";
import { getNarasi } from "./narasiBab";
import { placeholderKeys, splitNarrationSentences } from "./narration";

/** `splitNarrationSentences` kini hidup di `narration.ts`; diekspor ulang agar impor lama tetap berlaku. */
export { splitNarrationSentences } from "./narration";

export type TourNarrationKey = number | "summary";

export interface TourNarrationEntry {
  key: TourNarrationKey;
  timeLabel: string;
  title: string;
  sentences: readonly string[];
}

/** Judul dan jam bab selalu dari `TOUR_INDEX` (N19-1); berkas ini hanya memegang kalimat narasi. */
function buildEntry(bab: number, sentences: readonly string[]): TourNarrationEntry {
  const entry = requireTourIndexEntry(bab);
  return { key: bab, timeLabel: `${entry.waktu} WIB`, title: entry.judul, sentences };
}

function buildSummaryEntry(sentences: readonly string[]): TourNarrationEntry {
  return {
    key: "summary",
    timeLabel: `${TOUR_RINGKASAN.waktu} WIB`,
    title: TOUR_RINGKASAN.judul,
    sentences,
  };
}

/**
 * Kalimat "aman-poster" sebuah bab: kalimat `body` narasi berfakta (`narasiBab.ts`) yang
 * TIDAK memuat placeholder. Dipakai poster, suara, dan subtitel saat fakta belum tersedia —
 * sehingga hanya ada SATU sumber teks (N19-4); tak ada naskah statis kedua yang bisa menyimpang.
 */
function posterSentences(bab: number): readonly string[] {
  return splitNarrationSentences(getNarasi(bab).body).filter(
    (sentence) => placeholderKeys(sentence).length === 0
  );
}

function buildChapterScripts(): Record<number, TourNarrationEntry> {
  const out: Record<number, TourNarrationEntry> = {};
  for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
    out[bab] = buildEntry(bab, posterSentences(bab));
  }
  return out;
}

/**
 * Naskah Narasi Suara Otomatis (TTS id-ID) untuk 20 Bab (diturunkan dari narasi berfakta)
 * + Ringkasan 22:00 (naskah statis; ditulis ulang pada kartu N19-5). Tak ada angka dinamis
 * yang diketik di sini (AGENTS.md §4.5): angka hanya tampil lewat `narasiBab.ts` + `facts.ts`.
 */
export const TOUR_NARRATION_SCRIPTS: Readonly<
  Record<TourNarrationKey, TourNarrationEntry>
> = {
  ...buildChapterScripts(),
  summary: buildSummaryEntry([
    "Pukul sepuluh malam. Seluruh dua puluh bab simulasi satu hari di MDMC DIY telah selesai dijalankan secara deterministik.",
    "Seluruh angka di layar, laporan SITREP, dan dokumen PDF dua halaman berasal dari satu sumber fakta terpusat dengan sidik jejak terverifikasi, siap menjadi pijakan pilot DIY menuju tiga puluh delapan PWM di seluruh Indonesia.",
  ]),
};

export function getTourNarration(key: TourNarrationKey): TourNarrationEntry {
  if (key === "summary") {
    return TOUR_NARRATION_SCRIPTS.summary;
  }
  const clamped = Math.max(1, Math.min(20, Math.trunc(key)));
  return TOUR_NARRATION_SCRIPTS[clamped] ?? TOUR_NARRATION_SCRIPTS[1]!;
}

export function getFullNarrationText(key: TourNarrationKey): string {
  return getTourNarration(key).sentences.join(" ");
}
