/**
 * Sesi tur di `sessionStorage` (N19-2; diperluas di N19-5 untuk Ambil alih ⇄ Kembali ke tur).
 *
 * Bentuk: `{ seen: number[]; bab: number | null; rate: number | null }`.
 * - `seen`: bab yang sudah tampil (tanda ✓ pada laci).
 * - `bab`/`rate`: posisi & laju terakhir (dipakai `?resume=1` pada N19-5).
 * Fungsi inti murni; pembungkus `read/write` menelan galat penyimpanan (mode privat, dll.).
 */

import { TOUR_TOTAL_BAB } from "./index";
import { TOUR_RATE_MAX, TOUR_RATE_MIN } from "./tourFlags";

export const TOUR_SESSION_KEY = "mdis_tour_session_v1" as const;

export interface TourSession {
  seen: number[];
  bab: number | null;
  rate: number | null;
}

export function emptyTourSession(): TourSession {
  return { seen: [], bab: null, rate: null };
}

function isBab(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= TOUR_TOTAL_BAB
  );
}

export function parseTourSession(raw: string | null | undefined): TourSession {
  if (!raw) return emptyTourSession();
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return emptyTourSession();
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return emptyTourSession();
  }
  const record = data as Record<string, unknown>;

  const seen = Array.isArray(record.seen)
    ? [...new Set(record.seen.filter(isBab))].sort((a, b) => a - b)
    : [];

  const bab = isBab(record.bab) ? record.bab : null;

  let rate: number | null = null;
  if (typeof record.rate === "number" && Number.isFinite(record.rate) && record.rate > 0) {
    rate = Math.min(TOUR_RATE_MAX, Math.max(TOUR_RATE_MIN, record.rate));
  }

  return { seen, bab, rate };
}

export function serializeTourSession(session: TourSession): string {
  return JSON.stringify({ seen: session.seen, bab: session.bab, rate: session.rate });
}

/** Menandai bab sebagai sudah tampil (idempoten; bab tidak valid diabaikan). */
export function markSeen(session: TourSession, bab: number): TourSession {
  if (!isBab(bab)) return session;
  if (session.seen.includes(bab)) return session;
  return { ...session, seen: [...session.seen, bab].sort((a, b) => a - b) };
}

/**
 * Menyimpan posisi & laju terakhir (N19-5) tanpa menghapus `seen`.
 * Bab tak valid → null; laju dijepit ke 0,75–16; NaN/≤0 → null.
 */
export function withPosition(
  session: TourSession,
  bab: number | null,
  rate: number | null
): TourSession {
  const nextBab = bab !== null && isBab(bab) ? bab : null;
  const nextRate =
    rate !== null && Number.isFinite(rate) && rate > 0
      ? Math.min(TOUR_RATE_MAX, Math.max(TOUR_RATE_MIN, rate))
      : null;
  return { ...session, bab: nextBab, rate: nextRate };
}

export function readTourSession(): TourSession {
  if (typeof window === "undefined") return emptyTourSession();
  try {
    return parseTourSession(window.sessionStorage.getItem(TOUR_SESSION_KEY));
  } catch {
    return emptyTourSession();
  }
}

export function writeTourSession(session: TourSession): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(TOUR_SESSION_KEY, serializeTourSession(session));
  } catch {
    // Penyimpanan tidak tersedia — tanda ✓ hanya berlaku selama halaman terbuka.
  }
}
