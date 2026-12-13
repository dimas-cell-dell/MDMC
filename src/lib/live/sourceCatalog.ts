/**
 * Katalog & helper Dashboard Transparansi Sumber Data (`/sumber-data`) — N20-4.
 *
 * Dipisah dari `directoryHelpers.ts` supaya bundel klien rute lain (`/kejadian`, `/gunung-api`) yang hanya memerlukan
 * helper direktori TIDAK ikut membawa registri sumber (±40 KB sumber teks). Hanya panel `/sumber-data` dan
 * `GET /api/v1/live/sources` yang mengimpor modul ini. Seluruh isi DITURUNKAN dari `sourceRegistry.ts` (sumber tunggal).
 */
import type {
  LiveSourceHealthStatus,
  LiveSourceStatusEntry,
} from "@/lib/live/singleFlight";
import {
  getAvailableSources,
  getUnavailableSources,
  type LiveSourceCategory,
  type LiveSourceGroup,
} from "@/lib/live/sourceRegistry";

// ============================================================================
// Dashboard Transparansi Sumber Data (/sumber-data) Helpers
// ============================================================================

// N20-4: kategori, daftar sumber, dan metadata katalog kini DITURUNKAN dari registri sumber tunggal
// (`sourceRegistry.ts`) — tidak ada lagi daftar manual kedua yang bisa menyimpang. Teks sumber lama (nama, penyedia,
// label tier, kadens, deskripsi) dan urutannya dipertahankan persis; sumber `tidak_tersedia` TIDAK masuk katalog
// (tidak ikut hitungan ringkasan kesehatan) dan ditampilkan terpisah oleh panel.
export type { LiveSourceCategory } from "@/lib/live/sourceRegistry";

export interface LiveSourceCatalogDef {
  key: string;
  name: string;
  provider: string;
  category: LiveSourceCategory;
  trustTierLabel: string;
  endpointUrl: string;
  refreshCadence: string;
  description: string;
  /** Kelompok sumber pada registri (media lokal DIY, media nasional, otoritas, Persyarikatan, tambahan). */
  group?: LiveSourceGroup;
  /** Atribusi penerbit/penyedia yang ditampilkan di panel. */
  attribution?: string;
  /** Tanggal (YYYY-MM-DD) probe respons nyata yang membuktikan sumber dapat diakses tanpa kunci. */
  verifiedAt?: string;
}

export const MDIS_LIVE_SOURCE_CATALOG: readonly LiveSourceCatalogDef[] = getAvailableSources().map((s) => ({
  key: s.id,
  name: s.name,
  provider: s.provider,
  category: s.category,
  trustTierLabel: s.trustTierLabel,
  endpointUrl: s.displayUrl ?? s.url,
  refreshCadence: s.refreshCadence,
  description: s.description,
  group: s.group,
  attribution: s.attribution,
  verifiedAt: s.verifiedAt,
}));

/**
 * Kandidat sumber yang DIPERIKSA tetapi tidak dapat dipakai (HTTP 403/404, koneksi gagal, tanpa feed, izin belum
 * terverifikasi). Dicatat jujur dan ditampilkan terpisah — TIDAK termasuk katalog/ringkasan kesehatan di atas dan
 * tidak pernah diambil. Murni (diturunkan dari registri), aman dirender di server maupun klien.
 */
export interface UnavailableSourceViewItem {
  key: string;
  name: string;
  provider: string;
  group: LiveSourceGroup;
  category: LiveSourceCategory;
  /** URL yang diperiksa saat verifikasi (rujukan; bukan endpoint yang diambil). */
  probedUrl: string;
  reason: string;
  verifiedAt: string;
}

export function listUnavailableSources(): UnavailableSourceViewItem[] {
  return getUnavailableSources().map((s) => ({
    key: s.id,
    name: s.name,
    provider: s.provider,
    group: s.group,
    category: s.category,
    probedUrl: s.url,
    reason: s.unavailableReason ?? "Tidak tersedia.",
    verifiedAt: s.verifiedAt ?? "",
  }));
}

/** Nama kelompok sumber untuk tampilan. */
export const LIVE_SOURCE_GROUP_LABELS: Readonly<Record<LiveSourceGroup, string>> = {
  otoritas: "Otoritas & Siaran Pers",
  media_lokal_diy: "Media Lokal DIY",
  media_nasional: "Media Nasional",
  persyarikatan: "Persyarikatan",
  tambahan: "Tambahan",
};

export interface LiveSourceHealthViewItem extends LiveSourceCatalogDef {
  status: LiveSourceHealthStatus;
  lastSuccessAt: string | null;
  nextRetryAt: string | null;
}

export function mergeLiveSourceHealthEntries(
  sourcesStatus: Record<string, LiveSourceStatusEntry>
): LiveSourceHealthViewItem[] {
  const knownKeys = new Set<string>();
  const list: LiveSourceHealthViewItem[] = MDIS_LIVE_SOURCE_CATALOG.map((def) => {
    knownKeys.add(def.key);
    const live = sourcesStatus[def.key];
    return {
      ...def,
      status: live?.status ?? "offline",
      lastSuccessAt: live?.lastSuccessAt ?? null,
      nextRetryAt: live?.nextRetryAt ?? null,
    };
  });

  // Sertakan juga sumber tambahan dinamis jika ada di sourcesStatus
  for (const [key, entry] of Object.entries(sourcesStatus)) {
    if (knownKeys.has(key)) continue;
    list.push({
      key,
      name: key,
      provider: "Eksternal",
      category: "Media Kredibel Terverifikasi",
      trustTierLabel: "Feed Live",
      endpointUrl: "",
      refreshCadence: "60 detik (ETag/304)",
      description: "Sumber feed dinamis terdaftar pada mesin Single-Flight MDIS.",
      status: entry.status,
      lastSuccessAt: entry.lastSuccessAt,
      nextRetryAt: entry.nextRetryAt,
    });
  }

  return list;
}

export interface LiveSourceHealthSummary {
  total: number;
  ok: number;
  cached304: number;
  backoff: number;
  offline: number;
}

export function summarizeSourceHealth(
  items: readonly LiveSourceHealthViewItem[]
): LiveSourceHealthSummary {
  let ok = 0;
  let cached304 = 0;
  let backoff = 0;
  let offline = 0;

  for (const item of items) {
    if (item.status === "ok") ok += 1;
    else if (item.status === "cached_304") cached304 += 1;
    else if (item.status === "backoff") backoff += 1;
    else offline += 1;
  }

  return {
    total: items.length,
    ok,
    cached304,
    backoff,
    offline,
  };
}

export function getSourceStatusBadgeMeta(status: LiveSourceHealthStatus): {
  label: string;
  className: string;
  dotClass: string;
} {
  switch (status) {
    case "ok":
      return {
        label: "OK (Aktif)",
        className: "border border-emerald-300 bg-emerald-100 text-emerald-950",
        dotClass: "bg-emerald-500",
      };
    case "cached_304":
      return {
        label: "Cached 304",
        className: "border border-sky-300 bg-sky-100 text-sky-950",
        dotClass: "bg-sky-500",
      };
    case "backoff":
      return {
        label: "Backoff",
        className: "border border-amber-400 bg-amber-100 text-amber-950",
        dotClass: "bg-amber-500",
      };
    default:
      return {
        label: "Offline / Siaga Luring",
        className: "border border-slate-300 bg-slate-100 text-slate-700",
        dotClass: "bg-slate-400",
      };
  }
}
