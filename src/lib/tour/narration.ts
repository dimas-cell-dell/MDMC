/**
 * Narasi berfakta Tur 20 Bab (N19-1): tipe `{ title, body, happened[], caps[] }`
 * beserta `hasFacts` / `fillText` (pola `narration-load.ts` GAMADA, ditulis ulang).
 *
 * ATURAN MUTLAK (AGENTS.md §4.5 — Satu Dunia, Satu Angka):
 * - Placeholder `{kunci}` atau `{{kunci}}` hanya diisi dari fakta `facts.ts`.
 * - Placeholder yang nilainya hilang, `undefined`, `null`, `NaN`, tak hingga, string
 *   kosong, atau penanda `...` / `…` TIDAK PERNAH tampil. Berbeda dari GAMADA yang
 *   mencetak `…`, MDIS menahan seluruh baris/kalimat itu (`fillText` → `null`).
 * - Angka `0` yang sungguh-sungguh diberikan oleh fakta tetap tampil (itu data, bukan
 *   pengganti nilai hilang).
 *
 * Berkas ini murni (tanpa impor) sehingga aman dipakai di klien dan server.
 */

export type TourFactValue = string | number | boolean | readonly string[];

/** Kumpulan fakta bab (bentuk keluaran `getChapterFacts().facts`, nilai hilang boleh `undefined`). */
export type TourFacts = Readonly<Record<string, TourFactValue | null | undefined>>;

/** Narasi satu bab; `body` ≤ 60 kata (dijaga tes `n19-narration` pada N19-4). */
export interface TourNarasi {
  title: string;
  body: string;
  /** "Yang terjadi": 2–3 butir. */
  happened: readonly string[];
  /** Teks langkah panggung yang tersinkron dengan langkah DSL. */
  caps: readonly string[];
}

export interface TourNarasiTerisi {
  title: string;
  body: string;
  /**
   * Kalimat `body` yang sudah terisi (kosong bila `waiting`). Dipakai suara dan subtitel:
   * `body` TIDAK boleh dipecah ulang karena angka berformat id-ID memuat titik ribuan.
   */
  sentences: string[];
  happened: string[];
  caps: string[];
  /** Jumlah kalimat/butir/caption yang ditahan karena fakta belum tersedia. */
  withheld: number;
  /** `true` bila seluruh `body` tertahan dan `body` berisi `NARASI_MENUNGGU`. */
  waiting: boolean;
}

export const NARASI_MENUNGGU = "Ringkasan bab tampil setelah data simulasi tersedia." as const;

/** `{{kunci}}` (kunci boleh bertitik/berstrip) atau `{kunci}` (huruf, angka, garis bawah). */
const PLACEHOLDER_SOURCE = String.raw`\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}|\{(\w+)\}`;

function placeholderRegex(): RegExp {
  return new RegExp(PLACEHOLDER_SOURCE, "g");
}

const PENANDA_KOSONG = new Set(["...", "…", "undefined", "nan", "null"]);

/** Daftar kunci placeholder (berurutan, dapat berulang) pada sebuah teks. */
export function placeholderKeys(text: string): string[] {
  const keys: string[] = [];
  for (const m of text.matchAll(placeholderRegex())) {
    keys.push(m[1] ?? m[2] ?? "");
  }
  return keys;
}

/** Apakah nilai fakta layak ditampilkan (bukan hilang/NaN/kosong/penanda). */
export function isUsableFactValue(value: unknown): value is TourFactValue {
  if (value === undefined || value === null) return false;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "boolean") return true;
  if (typeof value === "string") {
    const t = value.trim();
    return t.length > 0 && !PENANDA_KOSONG.has(t.toLowerCase());
  }
  if (Array.isArray(value)) {
    return value.length > 0 && value.every((x) => typeof x === "string" && x.trim().length > 0);
  }
  return false;
}

export function formatFactValue(
  key: string,
  value: TourFactValue,
  hintFormat?: "number" | "idr" | "pct" | "text"
): string {
  if (Array.isArray(value)) {
    return value.join(", ");
  }
  if (typeof value === "boolean") {
    return value ? "Ya" : "Tidak";
  }
  if (typeof value === "number") {
    if (hintFormat === "idr" || key.toLowerCase().includes("cashidr")) {
      return `Rp ${value.toLocaleString("id-ID")}`;
    }
    if (hintFormat === "pct") {
      return `${value.toLocaleString("id-ID")}%`;
    }
    return value.toLocaleString("id-ID");
  }
  return String(value);
}

function factOf(facts: TourFacts, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(facts, key) ? facts[key] : undefined;
}

/** `true` bila setiap placeholder pada `text` punya nilai fakta yang layak tampil. */
export function hasFacts(text: string, facts: TourFacts): boolean {
  for (const key of placeholderKeys(text)) {
    if (!isUsableFactValue(factOf(facts, key))) return false;
  }
  return true;
}

/**
 * Mengisi placeholder dari fakta. Mengembalikan `null` (baris ditahan) bila ada
 * placeholder yang belum terisi atau hasilnya kosong — tak pernah `0/NaN/undefined/…`.
 */
export function fillText(text: string, facts: TourFacts): string | null {
  if (!hasFacts(text, facts)) return null;
  const out = text.replace(placeholderRegex(), (_m, dbl: string | undefined, single: string | undefined) => {
    const key = dbl ?? single ?? "";
    return formatFactValue(key, factOf(facts, key) as TourFactValue);
  });
  return out.trim().length > 0 ? out : null;
}

/** Mengisi banyak baris; baris tak lengkap ditahan dan dihitung. */
export function fillLines(
  lines: readonly string[],
  facts: TourFacts
): { lines: string[]; withheld: number } {
  const out: string[] = [];
  let withheld = 0;
  for (const line of lines) {
    const filled = fillText(line, facts);
    if (filled === null) withheld += 1;
    else out.push(filled);
  }
  return { lines: out, withheld };
}

/**
 * Memecah teks menjadi kalimat (untuk TTS, subtitel, dan penahanan per kalimat).
 * Isi placeholder `{...}` dilindungi agar titik di dalam kunci tidak memecah kalimat.
 */
export function splitNarrationSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const guarded: string[] = [];
  const masked = normalized.replace(/\{\{[^}]*\}\}|\{[^}]*\}/g, (m) => {
    guarded.push(m);
    return `\u0000${guarded.length - 1}\u0000`;
  });
  const restore = (s: string): string =>
    s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => guarded[Number(i)] ?? "");
  const matches = masked.match(/[^.!?]+[.!?]+|[^.!?]+$/g);
  if (!matches) return [restore(masked)];
  return matches.map((s) => restore(s).trim()).filter((s) => s.length > 0);
}

/**
 * Menyusun narasi bab yang siap tampil: kalimat `body`, butir `happened`, dan
 * `caps` yang placeholder-nya belum terisi ditahan. Bila seluruh `body` tertahan,
 * `body` menjadi `NARASI_MENUNGGU` dan `waiting = true`.
 */
export function renderNarasi(narasi: TourNarasi, facts: TourFacts): TourNarasiTerisi {
  const bodyParts: string[] = [];
  let withheld = 0;
  for (const sentence of splitNarrationSentences(narasi.body)) {
    const filled = fillText(sentence, facts);
    if (filled === null) withheld += 1;
    else bodyParts.push(filled);
  }
  const happened = fillLines(narasi.happened, facts);
  const caps = fillLines(narasi.caps, facts);
  const waiting = bodyParts.length === 0;
  return {
    title: narasi.title,
    body: waiting ? NARASI_MENUNGGU : bodyParts.join(" "),
    sentences: bodyParts,
    happened: happened.lines,
    caps: caps.lines,
    withheld: withheld + happened.withheld + caps.withheld,
    waiting,
  };
}
