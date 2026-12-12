/**
 * Tipe DSL langkah Tur 20 Bab (N19-4, G10) — murni data, aman di klien dan server.
 *
 * Setiap bab punya satu skrip: daftar `TourOp` berurutan. Dua op pertama (`setClock`, `world`)
 * dipegang pemutar (jam label bab dan `prepareThrough`); `navigate` membagi skrip menjadi
 * halaman; op sisanya dijalankan panggung pada halaman itu oleh `opRunner`.
 *
 * Kata kerja (G10):
 * - `setClock` / `world`  — jam label bab dan dunia dimajukan ke jam bab (diturunkan dari indeks).
 * - `navigate`            — muat rute modul MDIS asli di iframe same-origin dengan peran tertentu.
 * - `focus`               — sorot satu elemen (`sel`) dengan label; `fb` = selector cadangan.
 * - `click` / `type`      — interaksi layar; `ask` = `type` ke kolom + `click` tombol kirim
 *                           (dipakai kartu N23-1; belum dipakai 20 skrip bab).
 * - `scroll` / `await`    — posisikan / tunggu elemen muncul.
 * - `wait`                — jeda pacing (ms virtual, dilipat `rate`, membeku saat jeda).
 * - `caption`             — tampilkan caption ke-`cap` dari `narasi.caps`.
 * - `story`               — benang cerita mencapai simpul `node` pada Jejak Data.
 *
 * `fb` (fallback): bila `sel` tidak ditemukan, op dicoba ulang dengan `fb`; pemakaian `fb`
 * TETAP dihitung sebagai fallback (Tur harus selesai dengan `fallbacks === 0`).
 */
import type { RoleId } from "@/lib/auth/roles";

export type TourOp =
  | { readonly op: "setClock"; readonly time: string }
  | { readonly op: "world"; readonly to: string }
  | { readonly op: "navigate"; readonly route: string; readonly role: RoleId }
  | { readonly op: "focus"; readonly sel: string; readonly label: string; readonly fb?: string }
  | { readonly op: "click"; readonly sel: string; readonly fb?: string }
  | { readonly op: "type"; readonly sel: string; readonly text: string; readonly fb?: string }
  | {
      readonly op: "ask";
      readonly sel: string;
      readonly text: string;
      /** Selector tombol kirim yang diklik setelah teks diketik. */
      readonly submit: string;
      readonly fb?: string;
    }
  | { readonly op: "scroll"; readonly sel: string; readonly fb?: string }
  | { readonly op: "await"; readonly sel: string; readonly timeoutMs?: number; readonly fb?: string }
  | { readonly op: "wait"; readonly ms: number }
  | { readonly op: "caption"; readonly cap: number }
  | { readonly op: "story"; readonly node: number };

export type TourOpName = TourOp["op"];

/** Satu halaman skrip: rute + peran + op yang dijalankan panggung pada halaman itu. */
export interface TourPage {
  readonly route: string;
  readonly roleId: RoleId;
  readonly ops: readonly TourOp[];
}

/** Entri log metrik uji (G21). */
export interface TourFillLogEntry {
  readonly bab: number;
  readonly key: string;
  readonly value: string;
}

export interface TourDoneLogEntry {
  readonly bab: number;
  readonly fallbacks: number;
}

export interface TourFallbackLogEntry {
  readonly bab: number;
  readonly detail: string;
}
