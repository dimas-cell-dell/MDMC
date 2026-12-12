/**
 * Bendera URL Tur 20 Bab (N19-2): satu-satunya tempat yang membaca `?play`, `?autoplay`,
 * `?e2e`, `?resume`, `?present`, `?rate`, `?dwellMs`, `?tourDegrade`, `?static`/`?off`.
 *
 * Murni (tanpa React/Next) agar mudah diuji. Bendera dibaca SEKALI saat komponen dipasang
 * dan dibekukan; sinkronisasi URL pemutar hanya mempertahankan bendera perilaku
 * (`preservedTourQuery`), bukan `play`/`autoplay`/`resume` — sehingga memuat ulang
 * `/tur/<n>` kembali ke poster dingin.
 */

import { isTourModulId, type TourModulId } from "./index";

/** Batas laju jam virtual (G10): 0,75× sampai 16×. */
export const TOUR_RATE_MIN = 0.75;
export const TOUR_RATE_MAX = 16;

/** Tahan per langkah pada 1× (ms) — dasar penurunan `rate` → `dwellMs`. */
export const TOUR_DWELL_DASAR_MS = 4000;
export const TOUR_DWELL_MIN_MS = 150;
export const TOUR_DWELL_MAX_MS = 15000;

export type TourFlagSource =
  | string
  | { get(name: string): string | null }
  | null
  | undefined;

export interface TourFlags {
  /** `?play=1` — lewati pembuka/poster, pemutar langsung dipasang (tanpa memutar otomatis). */
  play: boolean;
  /** `?autoplay=1` (lama) — lewati pembuka/poster dan putar otomatis. */
  autoplay: boolean;
  /** `?e2e=1` — mode uji: lewati pembuka/poster, putar otomatis (kecuali `play=1`), kait uji aktif. */
  e2e: boolean;
  /** `?resume=1` — lanjutkan bab dari tombol "Kembali ke tur" (N19-5). */
  resume: boolean;
  /** `?present=1` — tampilan presenter (N19-5). */
  present: boolean;
  /** `?static=1` atau `?off=tourCinematics` — pembuka langsung ke keadaan akhir. */
  staticCinematics: boolean;
  /** `?rate=` — laju jam virtual 0,75–16 (null bila tidak valid/tidak ada). */
  rate: number | null;
  /** `?dwellMs=` — tahan per langkah 150–15000 ms (null bila tidak ada). */
  dwellMs: number | null;
  /** `?tourDegrade=<modul|semua>` — hanya efektif bersama `?e2e=1`. */
  degrade: TourModulId | "semua" | null;
}

function toGetter(input: TourFlagSource): (name: string) => string | null {
  if (input === null || input === undefined) return () => null;
  if (typeof input === "string") {
    const params = new URLSearchParams(input.startsWith("?") ? input.slice(1) : input);
    return (name) => params.get(name);
  }
  return (name) => input.get(name);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function parseTourFlags(input: TourFlagSource): TourFlags {
  const get = toGetter(input);
  const on = (name: string): boolean => get(name) === "1";

  const e2e = on("e2e");

  const rateRaw = get("rate");
  let rate: number | null = null;
  if (rateRaw !== null && rateRaw.trim() !== "") {
    const parsed = Number(rateRaw);
    if (Number.isFinite(parsed) && parsed > 0) {
      rate = clamp(parsed, TOUR_RATE_MIN, TOUR_RATE_MAX);
    }
  }

  const dwellRaw = get("dwellMs");
  let dwellMs: number | null = null;
  if (dwellRaw !== null) {
    const parsed = Number.parseInt(dwellRaw, 10);
    if (!Number.isNaN(parsed)) {
      dwellMs = clamp(parsed, TOUR_DWELL_MIN_MS, TOUR_DWELL_MAX_MS);
    }
  }

  let degrade: TourFlags["degrade"] = null;
  const degradeRaw = get("tourDegrade")?.trim() ?? "";
  if (e2e && degradeRaw !== "") {
    if (degradeRaw === "semua") degrade = "semua";
    else if (isTourModulId(degradeRaw)) degrade = degradeRaw;
  }

  const off = (get("off") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  return {
    play: on("play"),
    autoplay: on("autoplay"),
    e2e,
    resume: on("resume"),
    present: on("present"),
    staticCinematics: on("static") || off.includes("tourCinematics"),
    rate,
    dwellMs,
    degrade,
  };
}

/** Pembuka (`/tur`) dan poster (`/tur/<n>`) dilewati; pemutar langsung dipasang. */
export function shouldSkipTourEntry(flags: TourFlags): boolean {
  return flags.play || flags.autoplay || flags.e2e || flags.resume;
}

/** Pemutar langsung memutar saat dipasang. */
export function tourAutoStart(flags: TourFlags): boolean {
  return flags.autoplay || flags.resume || (flags.e2e && !flags.play);
}

/** Tahan per langkah (ms): `dwellMs` menang, lalu diturunkan dari `rate`, selain itu null. */
export function tourDwellOverrideMs(flags: TourFlags): number | null {
  if (flags.dwellMs !== null) return flags.dwellMs;
  if (flags.rate !== null) {
    return clamp(Math.round(TOUR_DWELL_DASAR_MS / flags.rate), TOUR_DWELL_MIN_MS, TOUR_DWELL_MAX_MS);
  }
  return null;
}

/**
 * Query (tanpa `?`) yang dipertahankan saat pemutar menyinkronkan URL ke `/tur/<n>`.
 * Urutan tetap: e2e, rate, dwellMs, tourDegrade, present, static.
 */
export function preservedTourQuery(flags: TourFlags): string {
  const params = new URLSearchParams();
  if (flags.e2e) params.set("e2e", "1");
  if (flags.rate !== null) params.set("rate", String(flags.rate));
  if (flags.dwellMs !== null) params.set("dwellMs", String(flags.dwellMs));
  if (flags.degrade !== null) params.set("tourDegrade", flags.degrade);
  if (flags.present) params.set("present", "1");
  if (flags.staticCinematics) params.set("static", "1");
  return params.toString();
}

/** Apakah bab dengan modul ini diputar sebagai poster (mode terdegradasi, G19)? */
export function isChapterDegraded(
  moduleIds: readonly string[],
  degrade: TourFlags["degrade"] | string | null
): boolean {
  if (degrade === null) return false;
  if (degrade === "semua") return true;
  return moduleIds.includes(degrade);
}
