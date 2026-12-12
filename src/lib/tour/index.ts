/**
 * Indeks tunggal Tur 20 Bab "Satu Hari di MDMC DIY" (N19-1).
 *
 * SATU-SATUNYA tempat yang boleh mengetik nomor bab, jam dunia, modul, dan judul bab.
 * Pemutar, laci, poster, konstelasi, narasi suara, catatan presenter, fakta bab
 * (`facts.ts`), dan PDF Ringkasan membaca dari sini; tes `n19-tour-index` menolak
 * judul ganda di konsumen kode dan menjaga heading dokumen tetap identik.
 *
 * Berkas ini murni data (tanpa impor): aman dimuat di klien maupun server, dan
 * dihitung sebagai "berkas data" untuk aturan region-agnostic G20 (nama wilayah
 * pada judul bab dipertahankan karena 20 judul adalah kontrak skenario).
 */

/** Ke-14 modul pada konstelasi tur (daftar tunggal; tipe `TourModulId` diturunkan darinya). */
export const TOUR_MODUL_IDS = [
  "peta",
  "siaga",
  "aturan",
  "jalur",
  "field",
  "asesmen",
  "dampak",
  "kebutuhan",
  "kelas",
  "qrd",
  "posko",
  "lazismu",
  "meal",
  "sitrep",
] as const;

export type TourModulId = (typeof TOUR_MODUL_IDS)[number];

export function isTourModulId(value: unknown): value is TourModulId {
  return typeof value === "string" && (TOUR_MODUL_IDS as readonly string[]).includes(value);
}

export interface TourIndexEntry {
  /** Nomor bab 1..20. */
  readonly bab: number;
  /** Jam dunia simulasi (WIB) dengan format `HH:MM`. */
  readonly waktu: string;
  /** Modul MDIS yang dijalankan bab ini (urutan penyorotan). */
  readonly modul: readonly TourModulId[];
  /** Judul kanonik bab. */
  readonly judul: string;
}

export const TOUR_TOTAL_BAB = 20 as const;

export const TOUR_INDEX: readonly TourIndexEntry[] = [
  { bab: 1, waktu: "05:30", modul: ["peta"], judul: "Hujan lebat di lereng Merapi" },
  { bab: 2, waktu: "05:50", modul: ["siaga"], judul: "Tingkat Siaga MDMC naik" },
  { bab: 3, waktu: "06:05", modul: ["aturan", "jalur"], judul: "Aturan disahkan, Pusat mengabari Wilayah" },
  { bab: 4, waktu: "06:20", modul: ["jalur"], judul: "Instruksi siaga lewat jalur pimpinan" },
  { bab: 5, waktu: "06:51", modul: ["jalur"], judul: "Ranting bersiap, satu belum menjawab" },
  { bab: 6, waktu: "08:10", modul: ["field"], judul: "Lahar dingin menerjang" },
  { bab: 7, waktu: "08:30", modul: ["asesmen"], judul: "Kaji cepat 3–12 jam" },
  { bab: 8, waktu: "09:00", modul: ["dampak"], judul: "Berapa yang terdampak" },
  { bab: 9, waktu: "09:15", modul: ["kebutuhan"], judul: "Kebutuhan: dari angka ke orang" },
  { bab: 10, waktu: "09:30", modul: ["kelas", "posko"], judul: "Kelas Respons C, Poskorda dibentuk" },
  { bab: 11, waktu: "10:00", modul: ["qrd"], judul: "Unit terdekat bergerak" },
  { bab: 12, waktu: "10:40", modul: ["meal"], judul: 'Hoaks "Merapi erupsi besar"' },
  { bab: 13, waktu: "11:30", modul: ["posko"], judul: "Posyan dibuka di amal usaha" },
  { bab: 14, waktu: "13:00", modul: ["peta", "dampak"], judul: "Banjir Opak meluas ke Bantul" },
  { bab: 15, waktu: "13:20", modul: ["kelas", "posko", "jalur"], judul: "Kelas B disahkan PWM, Poskorwil" },
  { bab: 16, waktu: "14:00", modul: ["posko"], judul: "Relawan lintas daerah dan ortom" },
  { bab: 17, waktu: "15:00", modul: ["lazismu"], judul: "Lazismu dan logistik" },
  { bab: 18, waktu: "16:30", modul: ["meal"], judul: "Suara warga dan kelompok rentan" },
  { bab: 19, waktu: "19:00", modul: ["sitrep"], judul: "Rapat harian dan SITREP #1" },
  { bab: 20, waktu: "21:30", modul: ["qrd"], judul: "Malam: gempa M5,9 dan sinyal putus" },
];

/** Layar penutup setelah Bab 20 (bukan bab ke-21). */
export const TOUR_RINGKASAN = {
  waktu: "22:00",
  judul: 'Ringkasan "Hari ini di MDMC DIY"',
} as const;

/** Judul kampanye tur (eyebrow/heading pembuka dan dokumen). */
export const TOUR_JUDUL_UTAMA = "Satu Hari di MDMC DIY" as const;

export function getTourIndexEntry(bab: number): TourIndexEntry | undefined {
  if (!Number.isInteger(bab) || bab < 1 || bab > TOUR_TOTAL_BAB) return undefined;
  return TOUR_INDEX[bab - 1];
}

/** Seperti `getTourIndexEntry` tetapi melempar galat jelas bila bab tidak valid. */
export function requireTourIndexEntry(bab: number): TourIndexEntry {
  const entry = getTourIndexEntry(bab);
  if (!entry) {
    throw new Error(`Nomor bab tur tidak valid: ${String(bab)} (harus bilangan bulat 1..${TOUR_TOTAL_BAB}).`);
  }
  return entry;
}

/** Nomor bab (urut naik) yang memuat modul tertentu. */
export function tourBabUntukModul(modulId: string): number[] {
  return TOUR_INDEX.filter((e) => (e.modul as readonly string[]).includes(modulId)).map((e) => e.bab);
}

/** `05:30` → `05.30` (format tampilan catatan presenter dan dokumen). */
export function formatWaktuTitik(waktu: string): string {
  return waktu.replace(":", ".");
}

/**
 * Kronologi ringkas 20 bab untuk PDF Ringkasan: dua bab per baris,
 * `HH:MM Bab n judul -> HH:MM Bab m judul`. Seluruh teks berasal dari `TOUR_INDEX`.
 */
export function tourChronologyLines(): string[] {
  const lines: string[] = [];
  for (let i = 0; i < TOUR_INDEX.length; i += 2) {
    const a = TOUR_INDEX[i];
    const b = TOUR_INDEX[i + 1];
    if (!a) continue;
    const left = `${a.waktu} Bab ${a.bab} ${a.judul}`;
    lines.push(b ? `${left} -> ${b.waktu} Bab ${b.bab} ${b.judul}` : left);
  }
  return lines;
}
