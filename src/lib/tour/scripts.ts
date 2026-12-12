/**
 * Skrip DSL 20 bab Tur "Satu Hari di MDMC DIY" (N19-4, G10) — data bertipe, bukan kode.
 *
 * Setiap skrip dibuka dengan `setClock` + `world` yang DITURUNKAN dari `TOUR_INDEX` (jam bab
 * tidak diketik lagi), lalu `navigate` ke modul MDIS asli, lalu interaksi/sorotan/caption/
 * jeda. Jumlah `wait` tiap bab dijaga tes terhadap `TOUR_DURASI_BAB_DETIK` (anggaran 7–10
 * menit, G12): total `wait` selalu sedikit di bawah durasi bab, selisihnya diisi pemutar
 * dengan menahan bab sampai durasi virtualnya tercapai.
 *
 * Teks caption ada di `narasiBab.ts` (`caps[cap]`); label sorotan di sini adalah label
 * panggung dan TIDAK boleh memuat angka dinamis (angka hanya lewat narasi/caps berfakta).
 */
import type { RoleId } from "@/lib/auth/roles";
import { requireTourIndexEntry, TOUR_TOTAL_BAB } from "./index";
import type { TourOp, TourOpName, TourPage } from "./types";

export const TOUR_SCRIPT_OP_NAMES: readonly TourOpName[] = [
  "setClock",
  "world",
  "navigate",
  "focus",
  "click",
  "type",
  "ask",
  "scroll",
  "await",
  "wait",
  "caption",
  "story",
];

/* Pembangun ringkas agar skrip mudah dibaca. */
const tid = (id: string): string => `[data-testid="${id}"]`;
const go = (route: string, role: RoleId): TourOp => ({ op: "navigate", route, role });
const at = (sel: string, label: string, fb?: string): TourOp =>
  fb === undefined ? { op: "focus", sel, label } : { op: "focus", sel, label, fb };
const tap = (sel: string, fb?: string): TourOp =>
  fb === undefined ? { op: "click", sel } : { op: "click", sel, fb };
const until = (sel: string, timeoutMs?: number): TourOp =>
  timeoutMs === undefined ? { op: "await", sel } : { op: "await", sel, timeoutMs };
const rest = (ms: number): TourOp => ({ op: "wait", ms });
const cap = (i: number): TourOp => ({ op: "caption", cap: i });
const story = (node: number): TourOp => ({ op: "story", node });

/** Jam bab selalu dari indeks tunggal: tak ada jam yang diketik di skrip. */
function chapterScript(bab: number, body: readonly TourOp[]): readonly TourOp[] {
  const waktu = requireTourIndexEntry(bab).waktu;
  return [{ op: "setClock", time: waktu }, { op: "world", to: waktu }, ...body];
}

export const TOUR_SCRIPTS: Readonly<Record<number, readonly TourOp[]>> = {
  // 1 · Hujan lebat di lereng Merapi — Peta DIY
  1: chapterScript(1, [
    go("/?mode=simulasi", "operator_diy"),
    cap(0),
    at(tid("map-diy-card"), "Peta Wilayah DIY Luring — Koridor Merapi dan Sungai Utama"),
    rest(7000),
    cap(1),
    rest(7000),
    cap(2),
    rest(6000),
  ]),

  // 2 · Tingkat Siaga MDMC naik — /siaga
  2: chapterScript(2, [
    go("/siaga", "ketua_mdmc_diy"),
    cap(0),
    at(tid("siaga-badge-sleman"), "Tingkat Siaga Internal MDMC — Terpisah dari Status Resmi"),
    rest(6500),
    cap(1),
    at(tid("siaga-internal-badge"), "Lencana Internal MDMC (usulan) — bukan status resmi"),
    rest(6500),
    cap(2),
    rest(6500),
  ]),

  // 3 · Aturan disahkan, Pusat mengabari Wilayah — /aturan → /jalur
  3: chapterScript(3, [
    go("/aturan", "admin_pusat"),
    cap(0),
    at(tid("demo-ratification-banner"), "Pustaka Aturan — Verifikasi Kutipan dan Pengesahan Demo Manusia"),
    rest(7500),
    cap(1),
    rest(5000),
    go("/jalur", "operator_pusat"),
    cap(2),
    at(tid("lane-koordinasi-column"), "Jalur Kiri: Koordinasi MDMC Pusat ke MDMC Wilayah DIY"),
    rest(9000),
  ]),

  // 4 · Instruksi siaga lewat jalur pimpinan — /jalur
  4: chapterScript(4, [
    go("/jalur", "pimpinan_pwm"),
    cap(0),
    at(tid("lane-instruksi-column"), "Jalur Kanan: Instruksi Berjenjang dari Pimpinan Persyarikatan"),
    rest(7000),
    cap(1),
    rest(7000),
    cap(2),
    rest(6000),
  ]),

  // 5 · Ranting bersiap, satu belum menjawab — /jalur
  5: chapterScript(5, [
    go("/jalur", "prm_glagaharjo"),
    cap(0),
    at(tid("lanes-escalated-count"), "Eskalasi Otomatis Tanda Terima yang Terlambat"),
    rest(8000),
    cap(1),
    rest(9000),
  ]),

  // 6 · Lahar dingin menerjang — /field (HP relawan)
  6: chapterScript(6, [
    go("/field", "relawan_sleman"),
    cap(0),
    story(1),
    at(tid("toggle-field-offline"), "Laporan Lapangan Luring dan Verifikasi Berjenjang Koordinator"),
    rest(8000),
    cap(1),
    rest(8000),
    cap(2),
    rest(7000),
  ]),

  // 7 · Kaji cepat — /asesmen bagian VIII
  7: chapterScript(7, [
    go("/asesmen?tab=VIII", "operator_sleman"),
    tap(tid("asesmen-tab-VIII")),
    until(tid("asesmen-section-viii")),
    cap(0),
    at(tid("asesmen-section-viii"), "Formulir Asesmen — Bagian Kondisi Amal Usaha dan Lapor Naik"),
    story(3),
    rest(7000),
    cap(1),
    rest(7000),
    cap(2),
    rest(5000),
  ]),

  // 8 · Berapa yang terdampak — /dampak
  8: chapterScript(8, [
    go("/dampak", "operator_sleman"),
    cap(0),
    at(tid("impact-affected"), "Estimasi Warga Terdampak Sleman dalam Rentang Ketidakpastian"),
    story(4),
    rest(6500),
    cap(1),
    at(tid("impact-displaced"), "Estimasi Pengungsi Sleman dalam Rentang Ketidakpastian"),
    rest(6500),
    cap(2),
    at(tid("impact-area-km2"), "Luas Zona Dampak dari Interseksi Spasial"),
    rest(6000),
  ]),

  // 9 · Kebutuhan — /kebutuhan
  9: chapterScript(9, [
    go("/kebutuhan", "operator_sleman"),
    tap(tid("needs-tab-spm")),
    cap(0),
    at(tid("unknown-capacity-warning"), "Kebutuhan Standar Sphere dan Kejujuran Kapasitas Tidak Diketahui"),
    story(5),
    rest(7500),
    cap(1),
    rest(7500),
    cap(2),
    rest(6000),
  ]),

  // 10 · Kelas Respons C — /kelas-respons
  10: chapterScript(10, [
    go("/kelas-respons", "pimpinan_pdm_sleman"),
    cap(0),
    at(tid("kelas-respons-badge"), "Kelas Respons Daerah — Gaya Visual Terpisah dari Warna Siaga"),
    story(6),
    rest(7000),
    cap(1),
    rest(7000),
    cap(2),
    rest(6000),
  ]),

  // 11 · Unit terdekat bergerak — /qrd
  11: chapterScript(11, [
    go("/qrd", "operator_sleman"),
    cap(0),
    at(tid("qrd-elapsed-ms"), "Quick Response Dispatch — Waktu Hitung Seleksi Unit"),
    story(7),
    rest(6000),
    cap(1),
    at(tid("qrd-why-panel"), "Panel Mengapa Unit Ini — Jarak, Waktu Tempuh, dan Kapasitas"),
    rest(8000),
    cap(2),
    rest(6000),
  ]),

  // 12 · Hoaks — /meal?tab=hoax
  12: chapterScript(12, [
    go("/meal?tab=hoax", "operator_sleman"),
    tap(tid("meal-tab-hoax")),
    cap(0),
    at(tid("meal-tab-hoax"), "Panel Data-Informasi dan Klarifikasi Hoaks Cepat"),
    rest(6500),
    cap(1),
    rest(6500),
    cap(2),
    rest(5000),
  ]),

  // 13 · Posyan — /posko?tab=posyan
  13: chapterScript(13, [
    go("/posko?tab=posyan", "operator_sleman"),
    tap(tid("posko-tab-posyan")),
    cap(0),
    at(tid("posko-tab-posyan"), "Posyan di Aset Amal Usaha yang Aman dari Zona Bahaya"),
    story(7),
    rest(6500),
    cap(1),
    rest(6500),
    cap(2),
    rest(5000),
  ]),

  // 14 · Banjir Opak meluas ke Bantul — /dampak gabungan
  14: chapterScript(14, [
    go("/dampak", "operator_bantul"),
    cap(0),
    at(tid("impact-affected"), "Dampak Gabungan Sleman dan Bantul dari Satu Sumber Fakta"),
    rest(7000),
    cap(1),
    at(tid("impact-displaced"), "Pengungsi Gabungan dari Satu Sumber Fakta"),
    rest(7000),
    cap(2),
    rest(6000),
  ]),

  // 15 · Kelas B disahkan PWM — /kelas-respons
  15: chapterScript(15, [
    go("/kelas-respons", "pimpinan_pwm"),
    cap(0),
    at(tid("kelas-respons-badge"), "Eskalasi Kelas Respons Skala Wilayah — Disahkan Pimpinan Wilayah"),
    rest(8000),
    cap(1),
    rest(8000),
    cap(2),
    rest(6000),
  ]),

  // 16 · Relawan lintas daerah — /posko?tab=relawan
  16: chapterScript(16, [
    go("/posko?tab=relawan", "ketua_mdmc_diy"),
    tap(tid("posko-tab-relawan")),
    cap(0),
    at(tid("posko-tab-relawan"), "Relawan Lintas PDM dan Ortom — Syarat Wajib Sebelum Bertugas"),
    rest(6500),
    cap(1),
    rest(6500),
    cap(2),
    rest(5000),
  ]),

  // 17 · Lazismu — /lazismu
  17: chapterScript(17, [
    go("/lazismu", "lazismu_diy"),
    cap(0),
    at(tid("lazismu-daily-public-report"), "Laporan Publik Harian Lazismu — Rekening Fiktif Simulasi"),
    rest(6500),
    cap(1),
    at(tid("lazismu-audit-lppk-badge"), "Status Audit LPPK pada Laporan Publik"),
    rest(6500),
    cap(2),
    rest(5000),
  ]),

  // 18 · Suara warga — /meal
  18: chapterScript(18, [
    go("/meal", "koordinator_sleman"),
    cap(0),
    at(tid("meal-fikih-citation"), "Antrean Umpan Balik Warga dan Kutipan Fikih Kebencanaan"),
    rest(6500),
    cap(1),
    rest(6500),
    cap(2),
    rest(5000),
  ]),

  // 19 · Rapat harian dan SITREP + Jejak Data penutup — /sitrep
  19: chapterScript(19, [
    go("/sitrep", "ketua_mdmc_diy"),
    cap(0),
    at(tid("sitrep-metric-affected"), "SITREP Format MDMC — Jiwa Terdampak Sama dengan Layar"),
    rest(4000),
    cap(1),
    at(tid("sitrep-metric-displaced"), "SITREP Format MDMC — Pengungsi Sama dengan Layar"),
    rest(3500),
    cap(2),
    at(tid("sitrep-metric-kalurahan"), "SITREP Format MDMC — Kalurahan Sama dengan Layar"),
    rest(3500),
    cap(3),
    story(1),
    rest(1800),
    story(2),
    rest(1800),
    story(3),
    rest(1800),
    story(4),
    rest(1800),
    story(5),
    rest(1800),
    story(6),
    rest(1800),
    story(7),
    rest(1800),
    story(8),
    rest(1800),
  ]),

  // 20 · Gempa dan sinyal putus — /qrd (naskah radio)
  20: chapterScript(20, [
    go("/qrd?scenario=gempa_bantul&comms=sinyal_putus", "operator_diy"),
    cap(0),
    at(tid("qrd-radio-panel"), "Gempa Simulasi — QRD dan Mode Sinyal Putus (Naskah Radio)"),
    rest(8000),
    cap(1),
    rest(8500),
    cap(2),
    rest(7000),
  ]),
};

export function getTourScript(bab: number): readonly TourOp[] {
  requireTourIndexEntry(bab);
  const script = TOUR_SCRIPTS[bab];
  if (!script) {
    throw new Error(`Skrip DSL bab ${bab} belum ada (harus 1..${TOUR_TOTAL_BAB}).`);
  }
  return script;
}

/** Jumlah `wait` (ms, pada 1×) satu skrip. */
export function totalWaitMs(script: readonly TourOp[]): number {
  let total = 0;
  for (const op of script) if (op.op === "wait") total += op.ms;
  return total;
}

/**
 * Membagi skrip menjadi halaman pada tiap `navigate`. `setClock`/`world` (sebelum navigate
 * pertama) dipegang pemutar dan tidak masuk halaman manapun.
 */
export function compilePages(script: readonly TourOp[]): TourPage[] {
  const pages: Array<{ route: string; roleId: RoleId; ops: TourOp[] }> = [];
  for (const op of script) {
    if (op.op === "navigate") {
      pages.push({ route: op.route, roleId: op.role, ops: [] });
      continue;
    }
    if (op.op === "setClock" || op.op === "world") continue;
    const current = pages[pages.length - 1];
    if (!current) {
      throw new Error("Skrip tur harus memanggil `navigate` sebelum op halaman pertama.");
    }
    current.ops.push(op);
  }
  return pages;
}
