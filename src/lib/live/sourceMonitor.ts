/**
 * Pemantau kesehatan & mutu sumber data Live (N20-5) — LOGIKA MURNI.
 *
 * Tanpa DB, tanpa jaringan, tanpa `Date.now()`: semua waktu disuntikkan pemanggil, sehingga seluruh ambang dapat diuji
 * deterministik. Modul penyimpanan (`sourceMonitorStore.ts`) hanya menyusun masukan dari DB lalu memanggil fungsi-fungsi
 * di sini; `newsScraper.ts` memakai tipe `NewsSourceCycle` untuk melaporkan hasil tiap butir feed.
 *
 * Prinsip:
 *  - Peringatan bersifat informatif bagi manusia (banner + audit log). Tidak ada peringatan yang mengubah Status
 *    Resmi BMKG/PVMBG/BNPB/BPBD atau Tingkat Siaga/Kelas Respons internal MDMC (AGENTS.md §4.1).
 *  - Jaringan lokal yang mati BUKAN kesalahan sumber: peringatan "tidak terjangkau" dan jeda otomatis hanya berlaku
 *    bila ada sumber LAIN yang baru saja berhasil (`isNetworkUp`). Aplikasi tetap normal saat luring (§4.7).
 *  - Jeda otomatis konservatif dan hanya untuk feed berita/siaran pers; adaptor otoritas (BMKG, BNPB, PVMBG, USGS,
 *    GDACS, ReliefWeb, VAAC) tidak pernah dijeda otomatis.
 */

import { NEWS_FEEDBACK_REASONS, isRejectingReason } from "@/lib/live/newsFeedbackReasons";
import type { LiveSourceHealthStatus } from "@/lib/live/singleFlight";

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
const MINUTE_MS = 60_000;

/** Ambang pemantau. Nilai L2 (24 jam, 0,8, 10) dipertahankan; sisanya adalah bawaan konservatif (DEVIATIONS N20-5). */
export const SOURCE_MONITOR_CONFIG = {
  /** Jendela hitungan butir diambil/lolos/ditolak. */
  windowDays: 7,
  /** Jendela umpan balik manusia yang dihitung untuk presisi. */
  precisionWindowDays: 30,
  /** Presisi di bawah nilai ini (dengan sampel cukup) memicu peringatan. */
  precisionThreshold: 0.8,
  /** Jumlah insiden yang dinilai manusia minimum sebelum presisi dianggap bermakna. */
  precisionMinJudged: 10,
  /** Ambang "tidak mengirim data berarti" bila registri tidak menetapkan ambang per sumber. */
  defaultQuietHours: 24,
  /** Sumber yang gagal diambil selama ini (sementara sumber lain berfungsi) ⇒ peringatan "tidak terjangkau". */
  fetchDeadHours: 24,
  /** Kegagalan beruntun minimum sebelum jeda otomatis dipertimbangkan. */
  autoPauseMinFailures: 10,
  /** Lama sejak kegagalan pertama (dan sejak sukses terakhir) minimum sebelum jeda otomatis. */
  autoPauseMinDeadHours: 6,
  /** Sumber lain dianggap menandakan "jaringan lokal hidup" bila berhasil dalam jendela ini. */
  networkUpWindowMinutes: 15,
  /** Retensi ledger butir; harus melampaui jendela presisi agar atribusi umpan balik tetap ada. */
  ledgerRetentionDays: 35,
} as const;

/* -------------------------------------------------------------------------------------------------
 * Hasil butir feed (laporan dari `fetchNewsIncidents`)
 * ----------------------------------------------------------------------------------------------- */

/**
 *  - `lolos`     melewati seluruh gerbang (menjadi insiden, atau hanya tertahan batas tampilan);
 *  - `ditolak`   ditolak gerbang relevansi/lokasi/kamus/AI (butir yang SEHARUSNYA dinilai mutu sumbernya);
 *  - `prasaring` dibuang prasaring kosakata bahaya (wajar besar pada feed media umum);
 *  - `usang`     melewati horizon pemantauan;
 *  - `duplikat`  judul identik dengan butir yang sudah diproses (bukan kesalahan sumber).
 */
export const NEWS_ITEM_OUTCOMES = ["lolos", "ditolak", "prasaring", "usang", "duplikat"] as const;
export type NewsItemOutcome = (typeof NEWS_ITEM_OUTCOMES)[number];

export function isNewsItemOutcome(value: unknown): value is NewsItemOutcome {
  return typeof value === "string" && (NEWS_ITEM_OUTCOMES as readonly string[]).includes(value);
}

export interface NewsSourceItemRecord {
  /** Kunci stabil butir pada sumbernya (hash tautan/judul); dasar de-duplikasi ledger antar-siklus. */
  itemKey: string;
  outcome: NewsItemOutcome;
  /** Id insiden produksi untuk butir `lolos` yang benar-benar menjadi insiden (dasar atribusi umpan balik). */
  incidentId?: string;
}

export interface NewsSourceCycle {
  sourceId: string;
  /** Jumlah butir yang berhasil diurai dari feed pada siklus ini. */
  itemCount: number;
  /** Tanggal terbit terbaru (ms) di antara butir bertanggal valid, dibatasi jam acuan; `null` bila tak ada. */
  newestPubMs: number | null;
  items: NewsSourceItemRecord[];
}

/* -------------------------------------------------------------------------------------------------
 * Hitungan jendela
 * ----------------------------------------------------------------------------------------------- */

export interface WindowCounts {
  /** Seluruh butir berbeda yang pertama terlihat dalam jendela. */
  fetched: number;
  passed: number;
  rejected: number;
  /** prasaring + usang + duplikat. */
  filteredEarly: number;
  byOutcome: Record<NewsItemOutcome, number>;
}

export function summarizeOutcomeCounts(
  rows: ReadonlyArray<{ outcome: string; count: number }>
): WindowCounts {
  const byOutcome: Record<NewsItemOutcome, number> = {
    lolos: 0,
    ditolak: 0,
    prasaring: 0,
    usang: 0,
    duplikat: 0,
  };
  for (const row of rows) {
    if (!isNewsItemOutcome(row.outcome)) continue;
    const n = Number(row.count);
    if (!Number.isFinite(n) || n < 0) continue;
    byOutcome[row.outcome] += Math.trunc(n);
  }
  const filteredEarly = byOutcome.prasaring + byOutcome.usang + byOutcome.duplikat;
  return {
    fetched: byOutcome.lolos + byOutcome.ditolak + filteredEarly,
    passed: byOutcome.lolos,
    rejected: byOutcome.ditolak,
    filteredEarly,
    byOutcome,
  };
}

/* -------------------------------------------------------------------------------------------------
 * Presisi dari umpan balik manusia
 * ----------------------------------------------------------------------------------------------- */

export type FeedbackVerdict = "benar" | "salah";

/**
 * Penilaian satu insiden dari seluruh alasan umpan balik yang masuk (satu per peran). Selaras penolakan otomatis
 * N20-3: SATU alasan menolak dari peran mana pun ⇒ insiden dinilai "salah"; hanya "sudah benar" ⇒ "benar".
 */
export function judgeIncidentFeedback(reasons: readonly string[]): FeedbackVerdict | null {
  const known = reasons.filter((reason) => (NEWS_FEEDBACK_REASONS as readonly string[]).includes(reason));
  if (known.length === 0) return null;
  return known.some((reason) => isRejectingReason(reason)) ? "salah" : "benar";
}

export interface PrecisionStat {
  judged: number;
  correct: number;
  wrong: number;
  /** `benar / dinilai`; `null` bila belum ada penilaian. */
  value: number | null;
  threshold: number;
  minJudged: number;
  /** `true` hanya bila sampel cukup (≥ minJudged) DAN presisi < ambang (ketat). */
  belowThreshold: boolean;
}

export function computePrecision(counts: { correct: number; wrong: number }): PrecisionStat {
  const correct = Math.max(0, Math.trunc(counts.correct));
  const wrong = Math.max(0, Math.trunc(counts.wrong));
  const judged = correct + wrong;
  const value = judged === 0 ? null : correct / judged;
  const { precisionThreshold: threshold, precisionMinJudged: minJudged } = SOURCE_MONITOR_CONFIG;
  return {
    judged,
    correct,
    wrong,
    value,
    threshold,
    minJudged,
    belowThreshold: value !== null && judged >= minJudged && value < threshold,
  };
}

/* -------------------------------------------------------------------------------------------------
 * Format teks
 * ----------------------------------------------------------------------------------------------- */

/** "30 menit", "3 jam", "47 jam", "5 hari" — ringkas, untuk pesan peringatan. */
export function formatDurationId(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < HOUR_MS) return `${Math.max(1, Math.round(safe / MINUTE_MS))} menit`;
  if (safe < 48 * HOUR_MS) return `${Math.round(safe / HOUR_MS)} jam`;
  return `${Math.round(safe / DAY_MS)} hari`;
}

/* -------------------------------------------------------------------------------------------------
 * Jaringan lokal
 * ----------------------------------------------------------------------------------------------- */

/**
 * `true` bila ada sumber LAIN yang berhasil diambil dalam jendela terakhir. Penjaga utama agar laptop yang luring
 * tidak memicu peringatan massal atau menjeda seluruh sumber.
 */
export function isNetworkUp(otherSourcesLastSuccessMs: ReadonlyArray<number | null>, nowMs: number): boolean {
  const windowMs = SOURCE_MONITOR_CONFIG.networkUpWindowMinutes * MINUTE_MS;
  return otherSourcesLastSuccessMs.some(
    (ms) => ms !== null && Number.isFinite(ms) && nowMs - ms >= 0 && nowMs - ms <= windowMs
  );
}

/* -------------------------------------------------------------------------------------------------
 * Peringatan
 * ----------------------------------------------------------------------------------------------- */

export type SourceKind = "feed" | "adaptor";

export const SOURCE_ALERT_CODES = [
  "TANPA_DATA_BARU",
  "TIDAK_TERJANGKAU",
  "PRESISI_RENDAH",
  "DIJEDA_OTOMATIS",
] as const;
export type SourceAlertCode = (typeof SOURCE_ALERT_CODES)[number];

export const SOURCE_ALERT_TITLES: Readonly<Record<SourceAlertCode, string>> = {
  TANPA_DATA_BARU: "Tanpa data baru",
  TIDAK_TERJANGKAU: "Tidak terjangkau",
  PRESISI_RENDAH: "Presisi rendah",
  DIJEDA_OTOMATIS: "Dijeda otomatis",
};

export interface SourceAlert {
  sourceId: string;
  code: SourceAlertCode;
  severity: "peringatan" | "info";
  message: string;
  /** Saat kondisi mulai berlaku (ms), bila dapat ditentukan. */
  sinceMs: number | null;
  detail: Record<string, string | number | boolean | null>;
}

export interface AlertInput {
  sourceId: string;
  sourceName: string;
  kind: SourceKind;
  nowMs: number;
  /** Status terakhir yang diketahui (langsung atau tersimpan); `null` bila belum pernah tercatat. */
  status: LiveSourceHealthStatus | null;
  lastSuccessMs: number | null;
  /** Saat sumber pertama kali dipantau; dasar bila belum pernah berhasil. */
  firstTrackedMs: number | null;
  newestItemMs: number | null;
  quietThresholdHours: number;
  precision: PrecisionStat | null;
  paused: boolean;
  pausedReason: string | null;
  pausedAtMs: number | null;
  networkUp: boolean;
}

function isResponding(status: LiveSourceHealthStatus | null): boolean {
  return status === "ok" || status === "cached_304";
}

function isFailing(status: LiveSourceHealthStatus | null): boolean {
  return status === "backoff" || status === "offline";
}

/** Peringatan satu sumber pada satu saat. Urutan stabil: TANPA_DATA_BARU, TIDAK_TERJANGKAU, PRESISI_RENDAH, DIJEDA_OTOMATIS. */
export function evaluateSourceAlerts(input: AlertInput): SourceAlert[] {
  const alerts: SourceAlert[] = [];
  const { nowMs } = input;

  // 1. Feed merespons, tetapi tidak menerbitkan butir baru lebih lama daripada ambang "sepi yang wajar" sumber ini.
  if (
    input.kind === "feed" &&
    !input.paused &&
    isResponding(input.status) &&
    input.newestItemMs !== null
  ) {
    const thresholdMs = input.quietThresholdHours * HOUR_MS;
    const silentMs = nowMs - input.newestItemMs;
    if (silentMs >= thresholdMs) {
      alerts.push({
        sourceId: input.sourceId,
        code: "TANPA_DATA_BARU",
        severity: "peringatan",
        message: `${input.sourceName}: umpan aktif tetapi item terbarunya berumur ${formatDurationId(silentMs)} (ambang ${formatDurationId(thresholdMs)}).`,
        sinceMs: input.newestItemMs + thresholdMs,
        detail: {
          silentHours: Math.floor(silentMs / HOUR_MS),
          thresholdHours: input.quietThresholdHours,
        },
      });
    }
  }

  // 2. Gagal diambil ≥ 24 jam padahal jaringan lokal hidup (sumber lain berhasil) ⇒ masalahnya ada pada sumber ini.
  if (!input.paused && input.networkUp && isFailing(input.status)) {
    const reference = input.lastSuccessMs ?? input.firstTrackedMs;
    if (reference !== null) {
      const deadMs = nowMs - reference;
      if (deadMs >= SOURCE_MONITOR_CONFIG.fetchDeadHours * HOUR_MS) {
        alerts.push({
          sourceId: input.sourceId,
          code: "TIDAK_TERJANGKAU",
          severity: "peringatan",
          message: `${input.sourceName}: tidak ada pengambilan berhasil selama ${formatDurationId(deadMs)} sementara sumber lain berfungsi.`,
          sinceMs: reference + SOURCE_MONITOR_CONFIG.fetchDeadHours * HOUR_MS,
          detail: {
            deadHours: Math.floor(deadMs / HOUR_MS),
            networkUp: true,
            neverSucceeded: input.lastSuccessMs === null,
          },
        });
      }
    }
  }

  // 3. Presisi terukur dari umpan balik manusia terlalu rendah (sampel cukup).
  if (input.precision?.belowThreshold && input.precision.value !== null) {
    const pct = Math.round(input.precision.value * 100);
    alerts.push({
      sourceId: input.sourceId,
      code: "PRESISI_RENDAH",
      severity: "peringatan",
      message: `${input.sourceName}: presisi ${pct}% dari ${input.precision.judged} insiden yang dinilai manusia (ambang ${Math.round(input.precision.threshold * 100)}%).`,
      sinceMs: null,
      detail: {
        judged: input.precision.judged,
        correct: input.precision.correct,
        wrong: input.precision.wrong,
        precisionPct: pct,
      },
    });
  }

  // 4. Dijeda otomatis (informasi keadaan; aksi pemulihan manual oleh Administrator MDMC PP).
  if (input.paused) {
    alerts.push({
      sourceId: input.sourceId,
      code: "DIJEDA_OTOMATIS",
      severity: "peringatan",
      message: `${input.sourceName}: dijeda otomatis${input.pausedReason ? ` — ${input.pausedReason}` : ""} Hanya Administrator MDMC PP yang dapat mengaktifkannya kembali.`,
      sinceMs: input.pausedAtMs,
      detail: { reason: input.pausedReason },
    });
  }

  return alerts;
}

/** Selisih peringatan aktif sebelumnya dengan sekarang ⇒ dasar penulisan audit log (sekali saat muncul/padam). */
export function diffAlerts(
  previousCodes: readonly SourceAlertCode[],
  current: readonly SourceAlert[]
): { raised: SourceAlert[]; cleared: SourceAlertCode[] } {
  const previous = new Set(previousCodes);
  const currentCodes = new Set(current.map((a) => a.code));
  return {
    raised: current.filter((a) => !previous.has(a.code)),
    cleared: previousCodes.filter((code) => !currentCodes.has(code)),
  };
}

/* -------------------------------------------------------------------------------------------------
 * Bentuk laporan (dipakai rute API dan panel `/sumber-data`; tanpa dependensi server)
 * ----------------------------------------------------------------------------------------------- */

export interface SourceWindowStats extends WindowCounts {
  days: number;
  /** Awal pemantauan sumber ini (ISO); bila lebih muda dari `days`, hitungan belum mencakup jendela penuh. */
  observedSince: string | null;
}

export interface SourcePauseInfo {
  paused: boolean;
  pausedAt: string | null;
  reason: string | null;
  resumedAt: string | null;
  resumedByRole: string | null;
}

/** `langsung` = snapshot proses ini; `tersimpan` = keadaan terakhir dari DB (luring / server baru dimulai). */
export type SourceStatusOrigin = "langsung" | "tersimpan";

export interface SourceMonitorEntry {
  sourceId: string;
  kind: SourceKind;
  /** `null` = sumber belum pernah dipantau (tidak ada snapshot langsung maupun tersimpan). */
  status: LiveSourceHealthStatus | null;
  statusOrigin: SourceStatusOrigin;
  lastSuccessAt: string | null;
  consecutiveFailures: number;
  newestItemAt: string | null;
  /** Umur butir terbaru (jam, dibulatkan ke bawah); hanya feed yang punya tanggal terbit terbaca. */
  silentForHours: number | null;
  quietThresholdHours: number;
  window: SourceWindowStats;
  precision: PrecisionStat;
  paused: SourcePauseInfo;
  alerts: SourceAlert[];
}

export interface SourceMonitorReport {
  generatedAt: string;
  windowDays: number;
  /** Ada sumber yang berhasil diambil dalam beberapa menit terakhir (jaringan lokal tampak hidup). */
  networkUp: boolean;
  alerts: SourceAlert[];
  sources: Record<string, SourceMonitorEntry>;
}

/* -------------------------------------------------------------------------------------------------
 * Jeda otomatis
 * ----------------------------------------------------------------------------------------------- */

export interface AutoPauseInput {
  kind: SourceKind;
  paused: boolean;
  consecutiveFailures: number;
  firstFailureMs: number | null;
  lastSuccessMs: number | null;
  nowMs: number;
  networkUp: boolean;
}

/**
 * Jeda otomatis hanya bila SEMUA terpenuhi: feed (bukan adaptor otoritas), belum dijeda, jaringan lokal hidup,
 * ≥ 10 kegagalan beruntun, kegagalan pertama ≥ 6 jam lalu, dan tidak ada sukses dalam 6 jam terakhir. Memulihkan
 * hanya lewat klik manusia (`admin_pusat`).
 */
export function decideAutoPause(input: AutoPauseInput): { pause: boolean; reason: string | null } {
  const none = { pause: false, reason: null };
  if (input.kind !== "feed" || input.paused || !input.networkUp) return none;
  if (input.consecutiveFailures < SOURCE_MONITOR_CONFIG.autoPauseMinFailures) return none;
  if (input.firstFailureMs === null) return none;
  const minDeadMs = SOURCE_MONITOR_CONFIG.autoPauseMinDeadHours * HOUR_MS;
  const failingMs = input.nowMs - input.firstFailureMs;
  if (failingMs < minDeadMs) return none;
  if (input.lastSuccessMs !== null && input.nowMs - input.lastSuccessMs < minDeadMs) return none;
  return {
    pause: true,
    reason: `Gagal ${input.consecutiveFailures} kali berturut-turut selama ${formatDurationId(failingMs)} sementara sumber lain berfungsi.`,
  };
}
