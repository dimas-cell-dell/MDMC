/**
 * Serah-terima Ambil alih ⇄ Kembali ke tur (N19-5, G13/G18).
 *
 * Tombol "Penuh" pada panggung tur membuka rute modul dengan `?from=tur-N&role=…&focus=…`;
 * halaman modul menampilkan pil "Kembali ke tur · Bab N" (→ `/tur/N?resume=1`) dan menyorot
 * elemen `focus` sebentar. Tautan "Coba sendiri" pada layar Ringkasan memakai `?from=tur-ringkasan`
 * (pil "Kembali ke Ringkasan" → `/tur/ringkasan`). Fungsi di sini murni (tanpa React/Next) dan hanya
 * menerima nilai yang lolos daftar putih — `focus` selalu sebuah id `data-testid` yang aman, bukan
 * selector bebas, supaya tidak bisa dipakai menyuntik selector/markup lewat URL.
 */

import { HANDOFF_FROM_RE, HANDOFF_FROM_RINGKASAN } from "./handoffFrom";
import { TOUR_TOTAL_BAB } from "./index";
import type { TourFlagSource } from "./tourFlags";

/** id `data-testid` yang aman: alfanumerik + `_`/`-`, diawali alfanumerik, ≤ 80 karakter. */
const FOCUS_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
/** Hanya selector bentuk `[data-testid="x"]` / `[data-testid='x']` (tanpa tambahan apa pun). */
const FOCUS_SELECTOR_RE = /^\[data-testid=(?:"([^"]*)"|'([^']*)')\]$/;
const ROLE_ID_RE = /^[A-Za-z0-9_-]{1,60}$/;

export interface HandoffTarget {
  /** Bab tur asal (1–20). */
  bab: number;
  /** Peran tur — dibawa agar halaman modul tampil dari sudut pandang yang sama. */
  roleId?: string | null;
  /** id `data-testid` yang disorot setelah halaman terbuka. */
  focus?: string | null;
}

export interface ParsedHandoff {
  /** Bab tur asal; untuk asal Ringkasan berisi bab terakhir (hanya sebagai cadangan, lihat `returnHref`). */
  bab: number;
  focus: string | null;
  /** Hanya ada (`true`) bila asalnya layar Ringkasan ("Coba sendiri"); kembali ke `/tur/ringkasan`. */
  ringkasan?: true;
}

export function isSafeFocusId(value: string): boolean {
  return FOCUS_ID_RE.test(value);
}

/** Mengambil id dari selector `[data-testid="…"]`; selector lain/berbahaya → null. */
export function focusIdFromSelector(selector: string | null | undefined): string | null {
  if (!selector) return null;
  const match = FOCUS_SELECTOR_RE.exec(selector.trim());
  if (!match) return null;
  const id = match[1] ?? match[2] ?? "";
  return isSafeFocusId(id) ? id : null;
}

function isBab(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= TOUR_TOTAL_BAB;
}

/**
 * Menambahkan `from=tur-N`, `role`, dan `focus` ke rute modul. Query bawaan rute dipertahankan;
 * `from`/`focus`/`role` lama diganti. Bab di luar 1–20 → rute dikembalikan apa adanya.
 */
export function buildHandoffHref(route: string, target: HandoffTarget): string {
  if (!isBab(target.bab)) return route;
  const url = new URL(route, "http://mdis.local");
  url.searchParams.delete("from");
  url.searchParams.delete("role");
  url.searchParams.delete("focus");
  url.searchParams.set("from", `tur-${target.bab}`);
  if (target.roleId && ROLE_ID_RE.test(target.roleId)) {
    url.searchParams.set("role", target.roleId);
  }
  if (target.focus && isSafeFocusId(target.focus)) {
    url.searchParams.set("focus", target.focus);
  }
  return serialize(url);
}

/**
 * Tautan "Coba sendiri" pada Ringkasan: rute modul + `from=tur-ringkasan`. Tanpa `role`/`focus`:
 * pengunjung memakai peran sendiri dan menjelajah bebas; modul dibuka dalam Mode Simulasi pada
 * jam dunia hari tur (22:00). Query bawaan rute dipertahankan, `from`/`focus` lama dibuang.
 */
export function buildSummaryHandoffHref(route: string): string {
  const url = new URL(route, "http://mdis.local");
  url.searchParams.delete("from");
  url.searchParams.delete("focus");
  url.searchParams.set("from", HANDOFF_FROM_RINGKASAN);
  return serialize(url);
}

function serialize(url: URL): string {
  const search = url.searchParams.toString();
  return `${url.pathname}${search ? `?${search}` : ""}${url.hash}`;
}

function toGetter(input: TourFlagSource): (name: string) => string | null {
  if (input === null || input === undefined) return () => null;
  if (typeof input === "string") {
    const params = new URLSearchParams(input.startsWith("?") ? input.slice(1) : input);
    return (name) => params.get(name);
  }
  return (name) => input.get(name);
}

/** Membaca `?from=tur-N` / `?from=tur-ringkasan` dan `focus`; tidak valid → null, `focus` berbahaya dibuang. */
export function parseHandoff(input: TourFlagSource): ParsedHandoff | null {
  const get = toGetter(input);
  const from = get("from");
  if (from === null) return null;
  const focusRaw = get("focus");
  const focus = focusRaw !== null && isSafeFocusId(focusRaw) ? focusRaw : null;
  if (from === HANDOFF_FROM_RINGKASAN) {
    return { bab: TOUR_TOTAL_BAB, focus, ringkasan: true };
  }
  const match = HANDOFF_FROM_RE.exec(from);
  if (!match) return null;
  const bab = Number(match[1]);
  if (!isBab(bab)) return null;
  return { bab, focus };
}

/** Tujuan tombol "Kembali ke tur": bab asal dengan `?resume=1`, atau pembuka tur. */
export function resumeHref(bab: number): string {
  return isBab(bab) ? `/tur/${bab}?resume=1` : "/tur";
}

/** Tujuan pil kembali: layar Ringkasan bila asalnya Ringkasan, selain itu bab asal (`resume=1`). */
export function returnHref(handoff: ParsedHandoff): string {
  return handoff.ringkasan === true ? "/tur/ringkasan" : resumeHref(handoff.bab);
}

/** Teks pil kembali yang sesuai asal serah-terima. */
export function returnLabel(handoff: ParsedHandoff): string {
  return handoff.ringkasan === true ? "Kembali ke Ringkasan" : `Kembali ke tur · Bab ${handoff.bab}`;
}
