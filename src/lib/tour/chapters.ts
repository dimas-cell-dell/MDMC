import type { RoleId } from "@/lib/auth/roles";
import { requireTourIndexEntry, tourBabUntukModul, type TourModulId } from "./index";
import { getNarasi } from "./narasiBab";
import { fillLines, splitNarrationSentences, type TourFacts, type TourNarasi } from "./narration";
import { compilePages, getTourScript } from "./scripts";
import type { TourOp, TourPage } from "./types";

/** `formatFactValue` kini hidup di `narration.ts`; diekspor ulang agar impor lama tetap berlaku. */
export { formatFactValue } from "./narration";

export const TOUR_BROADCAST_CHANNEL = "mdis-tour-presenter-v1" as const;

export interface TourModuleNode {
  id: TourModulId;
  label: string;
  shortLabel: string;
  route: string;
  /** Posisi persentase/koordinat SVG pada kanvas 360x180 */
  x: number;
  y: number;
  chapters: readonly number[];
}

export const TOUR_MODULES_14: readonly TourModuleNode[] = [
  { id: "peta", label: "Peta DIY & Sungai", shortLabel: "Peta", route: "/", x: 34, y: 36, chapters: tourBabUntukModul("peta") },
  { id: "siaga", label: "Tingkat Siaga BMKG", shortLabel: "Siaga", route: "/siaga", x: 94, y: 24, chapters: tourBabUntukModul("siaga") },
  { id: "aturan", label: "Pustaka Aturan", shortLabel: "Aturan", route: "/aturan", x: 158, y: 24, chapters: tourBabUntukModul("aturan") },
  { id: "jalur", label: "Dua Jalur & Eskalasi", shortLabel: "Jalur", route: "/jalur", x: 222, y: 24, chapters: tourBabUntukModul("jalur") },
  { id: "field", label: "Laporan Lapangan", shortLabel: "Field", route: "/field", x: 286, y: 36, chapters: tourBabUntukModul("field") },
  { id: "asesmen", label: "Asesmen I–X", shortLabel: "Asesmen", route: "/asesmen", x: 326, y: 82, chapters: tourBabUntukModul("asesmen") },
  { id: "dampak", label: "Dampak & Bahaya", shortLabel: "Dampak", route: "/dampak", x: 268, y: 92, chapters: tourBabUntukModul("dampak") },
  { id: "kebutuhan", label: "Kebutuhan 7 Bencana", shortLabel: "Kebutuhan", route: "/kebutuhan", x: 204, y: 92, chapters: tourBabUntukModul("kebutuhan") },
  { id: "kelas", label: "Kelas Respons C/B/A", shortLabel: "Kelas", route: "/kelas-respons", x: 140, y: 92, chapters: tourBabUntukModul("kelas") },
  { id: "qrd", label: "QRD & Sinyal Putus", shortLabel: "QRD", route: "/qrd", x: 76, y: 92, chapters: tourBabUntukModul("qrd") },
  { id: "posko", label: "Poskor/Posyan/Relawan", shortLabel: "Posko", route: "/posko", x: 42, y: 148, chapters: tourBabUntukModul("posko") },
  { id: "lazismu", label: "Lazismu & Logistik", shortLabel: "Lazismu", route: "/lazismu", x: 128, y: 156, chapters: tourBabUntukModul("lazismu") },
  { id: "meal", label: "Hoaks & MEAL (FIKIH)", shortLabel: "MEAL", route: "/meal", x: 214, y: 156, chapters: tourBabUntukModul("meal") },
  { id: "sitrep", label: "Rapat & SITREP A–L", shortLabel: "SITREP", route: "/sitrep", x: 300, y: 148, chapters: tourBabUntukModul("sitrep") },
] as const;

export const TOUR_CONSTELLATION_EDGES: ReadonlyArray<readonly [TourModulId, TourModulId]> = [
  ["peta", "siaga"],
  ["siaga", "aturan"],
  ["aturan", "jalur"],
  ["jalur", "field"],
  ["field", "asesmen"],
  ["asesmen", "dampak"],
  ["dampak", "kebutuhan"],
  ["kebutuhan", "kelas"],
  ["kelas", "qrd"],
  ["qrd", "posko"],
  ["posko", "lazismu"],
  ["lazismu", "meal"],
  ["meal", "sitrep"],
  ["kelas", "posko"],
  ["dampak", "peta"],
  ["sitrep", "qrd"],
] as const;

export interface TourStageStep {
  /** Rute halaman MDIS asli (tanpa tourStage & role, ditambahkan otomatis oleh Stage.tsx) */
  route: string;
  roleId: RoleId;
  /** Klik opsional sebelum menyorot elemen (mis. membuka tab tertentu) — diturunkan dari skrip DSL. */
  clickSelectors?: readonly string[];
  /** Selector target pertama untuk Spotlight.tsx — fokus pertama skrip DSL. */
  spotlightSelector: string;
  spotlightLabel: string;
  /** Scroll target opsional */
  scrollSelector?: string;
  /** Seluruh op halaman ini (skrip DSL N19-4) yang dijalankan panggung secara berurutan. */
  ops?: readonly TourOp[];
}

export interface TourFactPillSpec {
  key: string;
  label: string;
  suffix?: string;
  format?: "number" | "idr" | "pct" | "text";
}

export interface TourMobileSplitConfig {
  presetId: "lahar_gendol" | "banjir_code" | "longsor_menoreh" | "gempa_bantul";
  offlineSignalMode?: boolean;
}

export interface TourChapterConfig {
  bab: number;
  /** Jam dunia bab; diturunkan dari `TOUR_INDEX` (jangan diketik di sini). */
  targetTime: string;
  /** Judul bab; diturunkan dari `TOUR_INDEX` (jangan diketik di sini). */
  title: string;
  roleId: RoleId;
  secondaryRoleId?: RoleId;
  screenLabel: string;
  moduleIds: readonly TourModulId[];
  /** Skrip DSL bab (N19-4): sumber tunggal langkah panggung. */
  script: readonly TourOp[];
  /** Halaman skrip yang diturunkan: rute + peran + sorotan pertama + op halaman. */
  steps: readonly TourStageStep[];
  /** Narasi berfakta (`narasiBab.ts`): body, happened[], caps[]. */
  narasi: TourNarasi;
  /**
   * Kalimat body narasi (templat berfakta dari src/lib/world/facts.ts), diturunkan dari
   * `narasi.body`. DILARANG mengetik angka dinamis secara statis (AGENTS.md §4.5).
   */
  narrativeTemplates: readonly string[];
  factPills: readonly TourFactPillSpec[];
  keyTakeaway: string;
  mobileSplit?: TourMobileSplitConfig;
}

/** Badan bab: isi bab selain yang diturunkan dari `TOUR_INDEX`, skrip DSL, dan narasi. */
type TourChapterBody = Omit<
  TourChapterConfig,
  "targetTime" | "title" | "moduleIds" | "script" | "steps" | "narasi" | "narrativeTemplates"
>;

const TOUR_CHAPTER_BODIES: readonly TourChapterBody[] = [
  {
    bab: 1,
    roleId: "operator_diy",
    screenLabel: "Peta DIY + Pemantauan Koridor",
    factPills: [
      { key: "rainCurrentMm", label: "Hujan Awal Merapi", suffix: " mm/jam" },
      { key: "rainPeakMm", label: "Puncak Proyeksi", suffix: " mm/jam" },
      { key: "probSlemanPct", label: "Peluang 6 Jam Sleman", format: "pct" },
    ],
    keyTakeaway: "Wilayah dan sungainya nyata, sedangkan angka sensor diberi label SIMULASI secara jujur.",
  },
  {
    bab: 2,
    roleId: "ketua_mdmc_diy",
    screenLabel: "/siaga",
    factPills: [
      { key: "slemanSiagaLevel", label: "Siaga Sleman (Internal)", format: "text" },
      { key: "slemanRiskIndex", label: "Indeks Risiko Sleman" },
      { key: "bantulSiagaLevel", label: "Siaga Bantul (Internal)", format: "text" },
    ],
    keyTakeaway: "MDIS tidak pernah mencampur atau mengklaim diri sebagai status resmi pemerintah.",
  },
  {
    bab: 3,
    roleId: "admin_pusat",
    secondaryRoleId: "operator_pusat",
    screenLabel: "/aturan → /jalur",
    factPills: [
      { key: "rulesTotalCount", label: "Aturan Korpus" },
      { key: "coordKind", label: "Jenis Kiriman MDMC", format: "text" },
      { key: "coordToUnit", label: "Tujuan Koordinasi", format: "text" },
    ],
    keyTakeaway: "Sistem tidak mengarang kewenangan; kiriman MDMC PP ke MDMC PWM adalah koordinasi, bukan perintah.",
  },
  {
    bab: 4,
    roleId: "pimpinan_pwm",
    screenLabel: "/jalur",
    factPills: [
      { key: "instFromUnit", label: "Penerbit Instruksi", format: "text" },
      { key: "instTargetCount", label: "Simpul Penerima" },
      { key: "instAckDeadlineMinutes", label: "Tenggat Tanda Terima", suffix: " menit" },
    ],
    keyTakeaway: "Sistem menjaga disiplin garis persyarikatan, bukan mengambil jalan pintas.",
  },
  {
    bab: 5,
    roleId: "prm_glagaharjo",
    screenLabel: "/jalur",
    factPills: [
      { key: "ackElapsedMinutes", label: "Waktu Berlalu", suffix: " menit" },
      { key: "ackOverdueUnit", label: "Unit Terlambat", format: "text" },
      { key: "ackEscalatedParent", label: "Eskalasi ke Induk", format: "text" },
    ],
    keyTakeaway: "Tidak ada cabang atau ranting yang terlewat diam-diam di masa kritis.",
  },
  {
    bab: 6,
    roleId: "relawan_sleman",
    secondaryRoleId: "koordinator_sleman",
    screenLabel: "/field",
    factPills: [
      { key: "laharModelName", label: "Model Bahaya", format: "text" },
      { key: "laharAreaKm2", label: "Luas Zona Lahar", suffix: " km²" },
      { key: "laharReachKm", label: "Panjang Aliran", suffix: " km" },
    ],
    keyTakeaway: "Alur verifikasi berjenjang mencegah data mentah langsung memicu pengerahan salah sasaran.",
  },
  {
    bab: 7,
    roleId: "operator_sleman",
    screenLabel: "/asesmen",
    factPills: [
      { key: "asesmenSectionCount", label: "Bagian Terisi", suffix: " bagian (I–X)" },
      { key: "asesmenRouteCount", label: "Jenjang Lapor Naik", suffix: " tingkat" },
      { key: "asesmenKabupaten", label: "Wilayah Kaji Cepat", format: "text" },
    ],
    keyTakeaway: "Pimpinan Pusat mendapat visibilitas kaji cepat secara berjenjang dan terstruktur.",
  },
  {
    bab: 8,
    roleId: "operator_sleman",
    screenLabel: "/dampak",
    factPills: [
      { key: "slemanKalurahanCount", label: "Kalurahan Sleman" },
      { key: "slemanAffected", label: "Terdampak Sleman", suffix: " jiwa" },
      { key: "slemanDisplaced", label: "Pengungsi Sleman", suffix: " jiwa" },
      { key: "slemanAreaKm2", label: "Luas Dampak", suffix: " km²" },
    ],
    keyTakeaway: "Transparansi ketidakpastian data untuk mendukung keputusan pimpinan.",
  },
  {
    bab: 9,
    roleId: "operator_sleman",
    screenLabel: "/kebutuhan (3 Tab)",
    factPills: [
      { key: "needsPosyanCount", label: "Posyan Dibutuhkan" },
      { key: "needsRelawanTotal", label: "Kompetensi Relawan" },
      { key: "needsWaterLiters", label: "Air Bersih (Sphere)", suffix: " L/hari" },
      { key: "needsUnknownUnits", label: "Unit Unknown (Tidak Dihitung)" },
    ],
    keyTakeaway: "Setiap angka kebutuhan dapat diaudit rumusnya dan jujur terhadap kekosongan data.",
  },
  {
    bab: 10,
    roleId: "pimpinan_pdm_sleman",
    screenLabel: "/kelas-respons",
    factPills: [
      { key: "kelasCName", label: "Kelas Respons", format: "text" },
      { key: "kelasCRasioDaerahPct", label: "Rasio Cukup Daerah", format: "pct" },
      { key: "kelasCPoskorType", label: "Pos Komando", format: "text" },
    ],
    keyTakeaway: "Penentuan skala objektif dan langsung menghasilkan dokumen administratif siap tanda tangan.",
  },
  {
    bab: 11,
    roleId: "operator_sleman",
    screenLabel: "/qrd",
    factPills: [
      { key: "qrdUnitCount", label: "Unit Terpilih QRD" },
      { key: "qrdElapsedMs", label: "Waktu Hitung QRD", suffix: " ms" },
    ],
    keyTakeaway: "Bantuan diterjunkan paling cepat dan efisien dengan rekam jejak tugas yang jelas.",
  },
  {
    bab: 12,
    roleId: "operator_sleman",
    screenLabel: "/meal (Data-Informasi)",
    factPills: [
      { key: "hoaxFactStatus", label: "Status Verifikasi", format: "text" },
      { key: "hoaxUnit", label: "Unit Klarifikasi", format: "text" },
    ],
    keyTakeaway: "Pengendalian informasi di lapangan menjadi bagian dari sistem komando.",
  },
  {
    bab: 13,
    roleId: "operator_sleman",
    screenLabel: "/posko (Posyan)",
    factPills: [
      { key: "needsPosyanCount", label: "Target Posyan" },
      { key: "kelasCPoskorType", label: "Induk Koordinasi", format: "text" },
    ],
    keyTakeaway: "Standar layanan Pedoman dijaga langsung oleh validasi sistem.",
  },
  {
    bab: 14,
    roleId: "operator_bantul",
    screenLabel: "/dampak (Peta & Gabungan DIY)",
    factPills: [
      { key: "combinedKabupatenCount", label: "Kabupaten Terdampak" },
      { key: "combinedKalurahanCount", label: "Total Kalurahan" },
      { key: "combinedAffected", label: "Total Terdampak", suffix: " jiwa" },
      { key: "combinedDisplaced", label: "Total Pengungsi", suffix: " jiwa" },
    ],
    keyTakeaway: "Eskalasi skala berjalan dinamis saat situasi lapangan memburuk.",
  },
  {
    bab: 15,
    roleId: "pimpinan_pwm",
    screenLabel: "/kelas-respons → /jalur",
    factPills: [
      { key: "kelasBName", label: "Kelas Aktif", format: "text" },
      { key: "kelasBKabupatenCount", label: "Kabupaten Terdampak" },
      { key: "kelasBRasioDaerahPct", label: "Rasio Cukup Daerah", format: "pct" },
      { key: "kelasBRasioWilayahPct", label: "Rasio Cukup Wilayah", format: "pct" },
    ],
    keyTakeaway: "Kenaikan kewenangan dari Daerah ke Wilayah hingga koordinasi ke Pusat berjalan mulus.",
  },
  {
    bab: 16,
    roleId: "ketua_mdmc_diy",
    screenLabel: "/posko (Relawan)",
    factPills: [
      { key: "supportingUnitsCount", label: "Unit Pendukung Lintas PDM/Ortom" },
      { key: "targetKabupatenCount", label: "Kabupaten Tujuan" },
    ],
    keyTakeaway: "Keselamatan dan kesiapan relawan terlindungi sebelum masuk zona bencana.",
  },
  {
    bab: 17,
    roleId: "lazismu_diy",
    secondaryRoleId: "logistik_bantul",
    screenLabel: "/lazismu",
    factPills: [
      { key: "lazismuCashIdr", label: "Donasi Uang (SIMULASI)", format: "idr" },
      { key: "lazismuNaturaPackages", label: "Paket Natura", suffix: " paket" },
      { key: "lazismuAuditLppk", label: "Diaudit LPPK", format: "text" },
    ],
    keyTakeaway: "Transparansi keuangan One Muhammadiyah One Response (OMOR) terjaga sejak hari pertama.",
  },
  {
    bab: 18,
    roleId: "koordinator_sleman",
    screenLabel: "/meal",
    factPills: [
      { key: "mealPosyan", label: "Sumber Posyan", format: "text" },
      { key: "mealFikihRef", label: "Rujukan Fikih", format: "text" },
    ],
    keyTakeaway: "Respons berorientasi pada martabat penyintas, bukan sekadar distribusi barang.",
  },
  {
    bab: 19,
    roleId: "ketua_mdmc_diy",
    secondaryRoleId: "pimpinan_pwm",
    screenLabel: "/sitrep",
    factPills: [
      { key: "sitrepNumber", label: "Nomor SITREP", suffix: " (A–L)" },
      { key: "combinedAffected", label: "Terdampak (SITREP)", suffix: " jiwa" },
      { key: "combinedDisplaced", label: "Pengungsi (SITREP)", suffix: " jiwa" },
      { key: "sitrepWaMaxChars", label: "Batas Versi WA", suffix: " kar" },
    ],
    keyTakeaway: "Menghemat jam kerja relawan data-informasi tanpa mengorbankan konsistensi angka.",
  },
  {
    bab: 20,
    roleId: "operator_diy",
    screenLabel: "/qrd (Mode Sinyal Putus & Radio)",
    factPills: [
      { key: "quakeMagnitude", label: "Magnitudo Gempa", suffix: " M" },
      { key: "qrdQuakeElapsedMs", label: "Respons QRD", suffix: " ms" },
      { key: "radioChannel", label: "Kanal Radio", format: "text" },
    ],
    keyTakeaway: "Sistem tetap berguna di kondisi darurat paling ekstrem saat internet padam.",
  },
] as const;

/** Halaman skrip → langkah panggung: klik sebelum fokus pertama, sorotan pertama, gulir pertama. */
function pageToStep(bab: number, page: TourPage): TourStageStep {
  const focusOp = page.ops.find((op): op is Extract<TourOp, { op: "focus" }> => op.op === "focus");
  if (!focusOp) {
    throw new Error(`Bab ${bab}: halaman ${page.route} tidak punya op \`focus\` (wajib minimal satu).`);
  }
  const clicks: string[] = [];
  for (const op of page.ops) {
    if (op.op === "focus") break;
    if (op.op === "click") clicks.push(op.sel);
  }
  const scrollOp = page.ops.find((op): op is Extract<TourOp, { op: "scroll" }> => op.op === "scroll");
  return {
    route: page.route,
    roleId: page.roleId,
    ...(clicks.length > 0 ? { clickSelectors: clicks } : {}),
    spotlightSelector: focusOp.sel,
    spotlightLabel: focusOp.label,
    ...(scrollOp ? { scrollSelector: scrollOp.sel } : {}),
    ops: page.ops,
  };
}

/**
 * Bab tur utuh: badan bab (peran, pil fakta) digabung dengan judul/jam/modul dari indeks
 * tunggal `TOUR_INDEX` (N19-1), skrip DSL (`scripts.ts`), dan narasi berfakta
 * (`narasiBab.ts`) — N19-4. Langkah panggung (`steps`) dan templat narasi diturunkan,
 * bukan diketik ulang, sehingga tak ada sumber ganda.
 */
export const TOUR_CHAPTERS: readonly TourChapterConfig[] = TOUR_CHAPTER_BODIES.map((body) => {
  const entry = requireTourIndexEntry(body.bab);
  const script = getTourScript(body.bab);
  const narasi = getNarasi(body.bab);
  return {
    ...body,
    targetTime: entry.waktu,
    title: entry.judul,
    moduleIds: entry.modul,
    script,
    steps: compilePages(script).map((page) => pageToStep(body.bab, page)),
    narasi,
    narrativeTemplates: splitNarrationSentences(narasi.body),
  };
});

export const TOUR_MOBILE_SPLIT_CHAPTERS: Readonly<
  Record<number, TourMobileSplitConfig>
> = {
  6: { presetId: "lahar_gendol", offlineSignalMode: false },
  7: { presetId: "lahar_gendol", offlineSignalMode: false },
  20: { presetId: "gempa_bantul", offlineSignalMode: true },
};

export function getTourChapter(bab: number): TourChapterConfig | undefined {
  return TOUR_CHAPTERS.find((c) => c.bab === bab);
}

/**
 * Merender templat narasi dari facts.ts (AGENTS.md §4.5 — Satu Dunia, Satu Angka).
 * ATURAN MUTLAK:
 * - Placeholder yang nilainya tidak tersedia, undefined, NaN, atau string kosong
 *   TIDAK BOLEH tampil sebagai 0, NaN, undefined, atau "..."; seluruh baris ditahan.
 * Sejak N19-1 mesin penahanannya satu: `fillLines` pada `narration.ts`.
 */
export function renderNarrativeLines(
  templates: readonly string[],
  facts: TourFacts
): string[] {
  return fillLines(templates, facts).lines;
}

/** Protokol pesan postMessage antara Stage.tsx (parent) dan TourStageBridge (iframe) */
export type StageToIframeMessage =
  | { type: "stage:ping" }
  | {
      type: "spotlight:focus";
      requestId: string;
      selector: string;
      timeoutMs?: number;
    }
  | { type: "spotlight:clear" }
  | {
      type: "step:click";
      requestId: string;
      selector: string;
      timeoutMs?: number;
    }
  | {
      type: "step:type";
      requestId: string;
      selector: string;
      text: string;
      timeoutMs?: number;
    }
  | {
      type: "step:exists";
      requestId: string;
      selector: string;
      timeoutMs?: number;
    }
  | {
      type: "step:scroll";
      requestId: string;
      selector?: string;
      top?: number;
      timeoutMs?: number;
    }
  /** Presenter (N19-5): sembunyikan/tampilkan kursor di dalam iframe panggung. */
  | { type: "stage:cursor"; hidden: boolean };

export interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export type IframeToStageMessage =
  | {
      type: "stage:ready";
      path: string;
      search: string;
      role: string;
    }
  | {
      type: "spotlight:rect";
      requestId: string;
      found: boolean;
      selector: string;
      rect?: SpotlightRect;
      viewport?: { width: number; height: number };
    }
  | {
      type: "step:ack";
      requestId: string;
      action: "click" | "scroll" | "type" | "exists";
      ok: boolean;
      selector?: string;
    }
  /** Sentuhan pengunjung (pointerdown tepercaya) di dalam panggung → tur dijeda (N19-5, G13). */
  | { type: "stage:interact" }
  /** Aktivitas pointer di dalam panggung (dibatasi laju) → kursor presenter muncul lagi (G15). */
  | { type: "stage:activity" };

/** Protokol BroadcastChannel antara Player.tsx dan Notes.tsx */
export type PresenterChannelMessage =
  | {
      type: "tour:state";
      view: "chapter" | "summary";
      bab: number;
      title: string;
      targetTime: string;
      worldTime: string;
      hhmm: string;
      roleId: RoleId;
      playing: boolean;
      speed: 0.75 | 1 | 1.5;
      takeover: boolean;
      fallbacks: number;
      fingerprint: string;
      facts: Record<string, string | number | boolean | string[]>;
    }
  | { type: "notes:hello" }
  | {
      type: "notes:command";
      action: "prev" | "next" | "togglePlay" | "goto" | "summary" | "replay";
      bab?: number;
    };
