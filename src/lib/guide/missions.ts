/**
 * N23-4 - Misi Terpandu: 3-5 misi per modul dengan deteksi selesai OTOMATIS dari keadaan nyata. Murni.
 *
 * Dua jenis sinyal: `visit` (halaman modul sudah dibuka di perangkat ini) dan `state` (keadaan nyata di basis data,
 * mis. rapat sudah diekstrak). Misi tidak pernah memblokir pemakaian: setiap misi juga dapat ditandai manual.
 */
export type GuideStateKey = "meetingExtracted" | "meetingRatified" | "citizenReportSent" | "coordinationSent";

export const GUIDE_STATE_KEYS: readonly GuideStateKey[] = ["meetingExtracted", "meetingRatified", "citizenReportSent", "coordinationSent"];

/** `true`/`false` = terdeteksi; `null` = tidak dapat dideteksi pada mode ini (misi tetap dapat ditandai manual). */
export type GuideSignals = Record<GuideStateKey, boolean | null>;

export type MissionSignal = { readonly kind: "visit"; readonly path: string } | { readonly kind: "state"; readonly key: GuideStateKey };

export interface Mission {
  readonly id: string;
  readonly title: string;
  readonly hint: string;
  /** Rute tempat misi dikerjakan. */
  readonly route: string;
  readonly signal: MissionSignal;
}

export interface MissionModule {
  readonly id: string;
  readonly title: string;
  readonly missions: readonly Mission[];
}

const visit = (path: string): MissionSignal => ({ kind: "visit", path });
const state = (key: GuideStateKey): MissionSignal => ({ kind: "state", key });

export const MISSION_MODULES: readonly MissionModule[] = [
  {
    id: "radar",
    title: "Peta Radar, Kejadian, & Kelas Respons",
    missions: [
      { id: "radar-1", title: "Buka Peta Radar", hint: "Lihat insiden aktif dan status mode (Live atau Simulasi) di beranda.", route: "/", signal: visit("/") },
      { id: "radar-2", title: "Telusuri Direktori Kejadian", hint: "Temukan satu insiden lalu buka rincian dan linimasanya.", route: "/kejadian", signal: visit("/kejadian") },
      { id: "radar-3", title: "Cek Kelas Respons", hint: "Perhatikan lencana Kelas Respons dan lencana Internal MDMC (usulan).", route: "/kelas-respons", signal: visit("/kelas-respons") },
      { id: "radar-4", title: "Baca SITREP", hint: "Bandingkan angka SITREP dengan angka di layar; keduanya satu sumber.", route: "/sitrep", signal: visit("/sitrep") },
    ],
  },
  {
    id: "aturan",
    title: "Aturan & Dua Jalur Komunikasi",
    missions: [
      { id: "aturan-1", title: "Buka Pustaka Aturan", hint: "Lihat aturan, kutipan pasal, dan status USULAN atau DISAHKAN.", route: "/aturan", signal: visit("/aturan") },
      { id: "aturan-2", title: "Pahami Dua Jalur", hint: "Bedakan jalur Koordinasi MDMC dan jalur Instruksi Pimpinan.", route: "/jalur", signal: visit("/jalur") },
      { id: "aturan-3", title: "Kirim satu Koordinasi", hint: "Kirim Koordinasi (bukan instruksi) dengan dasar persetujuan; hanya peran MDMC.", route: "/jalur", signal: state("coordinationSent") },
    ],
  },
  {
    id: "briefing",
    title: "Briefing Pagi & Tingkat Siaga",
    missions: [
      { id: "briefing-1", title: "Buka Briefing Pagi", hint: "Baca butir bersumber; bagian tanpa data ditahan secara jujur.", route: "/briefing", signal: visit("/briefing") },
      { id: "briefing-2", title: "Bandingkan Siaga Internal dan Status Resmi", hint: "Dua kolom terpisah; nilai internal tidak pernah disalin ke status resmi.", route: "/siaga", signal: visit("/siaga") },
      { id: "briefing-3", title: "Tinjau Privasi & Retensi", hint: "Lihat bagaimana data pribadi diklasifikasi dan masa simpannya.", route: "/privasi", signal: visit("/privasi") },
    ],
  },
  {
    id: "rapat",
    title: "Rapat Harian",
    missions: [
      { id: "rapat-1", title: "Buka Rapat Harian", hint: "Di Simulasi, tersedia skrip contoh fiktif.", route: "/rapat", signal: visit("/rapat") },
      { id: "rapat-2", title: "Ekstrak butir dari hasil rapat", hint: "Aturan baku memilah Keputusan, Tindak lanjut, dan Disposisi (semua USULAN).", route: "/rapat", signal: state("meetingExtracted") },
      { id: "rapat-3", title: "Sahkan satu butir (demo)", hint: "Hanya Pimpinan PWM atau Admin Pusat; spanduk pengesahan demo tampil.", route: "/rapat?role=pimpinan_pwm", signal: state("meetingRatified") },
    ],
  },
  {
    id: "warga",
    title: "Laporan Warga & Hoaks",
    missions: [
      { id: "warga-1", title: "Buka formulir Laporan Warga", hint: "Formulir publik ramah ponsel; dapat dipakai luring.", route: "/laporan-warga", signal: visit("/laporan-warga") },
      { id: "warga-2", title: "Kirim satu laporan warga", hint: "Laporan menjadi tiket Belum diverifikasi; centang persetujuan lebih dulu.", route: "/laporan-warga", signal: state("citizenReportSent") },
      { id: "warga-3", title: "Periksa Panel Hoaks", hint: "Klarifikasi isu di MEAL & Hoaks; laporan warga tidak pernah otomatis terkonfirmasi.", route: "/meal", signal: visit("/meal") },
    ],
  },
];

export const ALL_MISSIONS: readonly Mission[] = MISSION_MODULES.flatMap((m) => m.missions);

export interface GuideSnapshot {
  /** Jalur halaman (tanpa query) yang sudah dibuka di perangkat ini. */
  readonly visited: readonly string[];
  /** Id misi yang ditandai selesai secara manual. */
  readonly manual: readonly string[];
  /** Keadaan nyata dari server; `null` bila belum termuat. */
  readonly signals: GuideSignals | null;
}

export interface MissionStatus {
  readonly done: boolean;
  readonly source: "otomatis" | "manual" | null;
  /** `false` bila sinyal keadaan tidak dapat dideteksi pada mode ini (hanya manual). */
  readonly detectable: boolean;
}

export function normalizeVisitPath(input: string): string {
  const cut = input.split("#")[0].split("?")[0];
  const trimmed = cut.length > 1 ? cut.replace(/\/+$/, "") : cut;
  return trimmed || "/";
}

export function missionStatus(mission: Mission, snapshot: GuideSnapshot): MissionStatus {
  const signal = mission.signal;
  let auto = false;
  let detectable = true;
  if (signal.kind === "visit") {
    auto = snapshot.visited.includes(normalizeVisitPath(signal.path));
  } else if (snapshot.signals === null) {
    detectable = true;
  } else {
    const value = snapshot.signals[signal.key];
    if (value === null) detectable = false;
    else auto = value;
  }
  if (auto) return { done: true, source: "otomatis", detectable };
  if (snapshot.manual.includes(mission.id)) return { done: true, source: "manual", detectable };
  return { done: false, source: null, detectable };
}

export function moduleProgress(module: MissionModule, snapshot: GuideSnapshot): { done: number; total: number } {
  const done = module.missions.filter((m) => missionStatus(m, snapshot).done).length;
  return { done, total: module.missions.length };
}

export const GUIDE_VISITS_KEY = "mdis_guide_visits_v1";
export const GUIDE_MANUAL_KEY = "mdis_guide_manual_v1";
