/**
 * Seleksi adil kejadian berita (N25-2, Track G).
 *
 * Sebelumnya batas jumlah (16 DIY / 18 nasional) diterapkan "siapa cepat dia dapat": satu provinsi yang ramai diberitakan
 * (mis. banjir Jakarta) menghabiskan seluruh jatah dan kejadian di provinsi lain hilang (diagnosis D-5). Di sini batas
 * diterapkan secara round-robin per kelompok (provinsi x bahaya): tiap putaran mengambil satu kejadian terbaik dari tiap
 * kelompok. Murni, deterministik, tanpa jam/acak/jaringan.
 */

/** Batas bawaan kejadian berita nasional per siklus (sebelumnya 18). Dapat diatur lewat `MDIS_NEWS_MAX_NATIONAL`. */
export const DEFAULT_MAX_NATIONAL_ITEMS = 80;
export const MAX_NATIONAL_ITEMS_CEILING = 500;

export function readNewsMaxNationalFromEnv(env: Record<string, string | undefined> = process.env): number {
  const raw = env.MDIS_NEWS_MAX_NATIONAL?.trim();
  if (!raw || !/^\d+$/.test(raw)) return DEFAULT_MAX_NATIONAL_ITEMS;
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value <= 0) return DEFAULT_MAX_NATIONAL_ITEMS;
  return Math.min(value, MAX_NATIONAL_ITEMS_CEILING);
}

export interface FairSelectable {
  id: string;
  provinceName?: string | null;
  hazard: string;
  occurredAtMs: number;
  /** Jumlah sumber/artikel yang menguatkan kejadian (>= 1). */
  corroborationCount: number;
}

function compareRank(a: FairSelectable, b: FairSelectable): number {
  return b.occurredAtMs - a.occurredAtMs || b.corroborationCount - a.corroborationCount || a.id.localeCompare(b.id);
}

/**
 * Memilih paling banyak `limit` butir: round-robin antarkelompok (provinsi|bahaya); di dalam kelompok urut terbaru,
 * lalu sumber terbanyak, lalu id; antarkelompok dalam satu putaran urut berdasarkan butir teratas masing-masing.
 * Hasil berurutan menurut pemilihan dan tidak bergantung urutan masukan.
 */
export function selectFairIncidents<T extends FairSelectable>(items: readonly T[], limit: number): T[] {
  if (!Number.isFinite(limit) || limit <= 0 || items.length === 0) return [];
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = `${item.provinceName ?? "(tanpa-provinsi)"}|${item.hazard}`;
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }
  const ordered = [...groups.entries()]
    .map(([key, list]) => ({ key, list: [...list].sort(compareRank) }))
    .sort((a, b) => compareRank(a.list[0], b.list[0]) || a.key.localeCompare(b.key));

  const cap = Math.floor(limit);
  const out: T[] = [];
  for (let round = 0; out.length < cap; round += 1) {
    let any = false;
    for (const group of ordered) {
      if (round >= group.list.length) continue;
      any = true;
      out.push(group.list[round]);
      if (out.length >= cap) break;
    }
    if (!any) break;
  }
  return out;
}
