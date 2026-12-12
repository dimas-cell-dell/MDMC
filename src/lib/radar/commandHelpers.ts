import type { Feature, FeatureCollection, LineString } from "geojson";
import type { GlobalAppMode } from "@/contexts/AppModeContext";
import { computeQuadraticBezierArc } from "@/lib/map/logisticArcs";
import type {
  HazardType,
  IncidentRecord,
  LifecycleStatus,
  TrustTier,
} from "@/lib/types/incident";
import type {
  HazardCategory,
  HazardProfileMeta,
  NeedRow,
  NeedsProfileResult,
} from "@/lib/engines/needsProfile";

export const HAZARD_LABELS_ID: Record<HazardType, string> = {
  banjir: "Banjir",
  banjir_bandang: "Banjir Bandang",
  lahar_dingin: "Lahar Dingin",
  longsor: "Tanah Longsor",
  gempa: "Gempa Bumi",
  tsunami: "Tsunami",
  likuifaksi: "Likuifaksi",
  erupsi: "Erupsi Gunung Api",
  cuaca_ekstrem: "Cuaca Ekstrem",
  gelombang_ekstrem: "Gelombang Ekstrem",
  kekeringan: "Kekeringan",
  karhutla: "Karhutla & Asap",
};

export const SEVERITY_BADGE_MAP: Record<
  "waspada" | "siaga" | "awas",
  { label: string; className: string; dotColor: string }
> = {
  waspada: {
    label: "WASPADA (Kuning)",
    className: "siaga-badge-waspada",
    dotColor: "#eab308",
  },
  siaga: {
    label: "SIAGA (Oranye)",
    className: "siaga-badge-siaga",
    dotColor: "#f97316",
  },
  awas: {
    label: "AWAS (Merah)",
    className: "siaga-badge-awas",
    dotColor: "#ef4444",
  },
};

/**
 * Menu `Tur 20 Bab` HANYA dirender pada Mode Simulasi (tersembunyi total di DOM saat Mode Live).
 */
export function shouldShowTourNavItem(mode: GlobalAppMode): boolean {
  return mode === "simulation";
}

export interface TourRouteGuardInput {
  mode: GlobalAppMode;
  pathname: string;
  autoplayParam: boolean;
  tourStageParam: boolean;
  urlModeParam: string | null;
  hasExplicitSavedLive: boolean;
}

/**
 * Menentukan apakah akses langsung ke `/tur` atau `/tur/[bab]` perlu menampilkan
 * kartu transisi ramah Mode Simulasi alih-alih menjalankan tur.
 * - Jika `mode === 'simulation'` atau ada `?autoplay=1` / `?tourStage=1`: tidak diblokir.
 * - Jika `?mode=live` eksplisit: selalu diblokir (tampilkan kartu transisi).
 * - Jika akses langsung `/tur` saat `mode === 'live'`: tampilkan kartu transisi.
 * - Jika akses deep-link `/tur/[bab]` saat `mode === 'live'`: tampilkan kartu transisi
 *   bila pengguna secara eksplisit memilih Mode Live (`hasExplicitSavedLive === true`);
 *   deep-link langsung pada konteks bersih (mis. presentasi/E2E) otomatis masuk Simulasi.
 */
export function shouldBlockTourRouteForLiveMode(
  input: TourRouteGuardInput
): boolean {
  if (input.autoplayParam || input.tourStageParam) {
    return false;
  }
  const normalizedUrlMode = input.urlModeParam?.trim().toLowerCase() ?? null;
  if (normalizedUrlMode === "live") {
    return true;
  }
  if (normalizedUrlMode === "simulation" || normalizedUrlMode === "simulasi") {
    return false;
  }
  if (input.mode === "simulation") {
    return false;
  }
  const cleanPath = input.pathname.replace(/\/+$/, "") || "/";
  if (cleanPath === "/tur") {
    return true;
  }
  return input.hasExplicitSavedLive;
}

export interface QrdRouteUnitInput {
  unitId: string;
  name: string;
  categoryLabel: string;
  lat: number;
  lng: number;
  distanceKm: number;
  estimatedMinutes: number;
}

/**
 * Membangun koleksi rute kurva Bezier GeoJSON LineString untuk layer `qrd-routes-layer`
 * pada MapLibre dari posisi tiap unit Muhammadiyah menuju koordinat insiden terpilih.
 */
export function buildQrdRouteGeoJson(
  targetCoordinates: [number, number],
  units: readonly QrdRouteUnitInput[]
): FeatureCollection<LineString> {
  const features: Feature<LineString>[] = units.map((unit, idx) => {
    const bendSign: 1 | -1 = idx % 2 === 0 ? 1 : -1;
    const curvature = 0.18 + (idx % 3) * 0.06;
    const coordinates = computeQuadraticBezierArc(
      [unit.lng, unit.lat],
      targetCoordinates,
      {
        steps: 24,
        curvature,
        bendSign,
      }
    );
    const arcColor =
      unit.categoryLabel.toLowerCase().includes("lazismu")
        ? "#10B981"
        : unit.categoryLabel.toLowerCase().includes("posko")
          ? "#34D399"
          : "#06B6D4";

    return {
      type: "Feature",
      id: `qrd-route-${unit.unitId}`,
      properties: {
        unitId: unit.unitId,
        unitName: unit.name,
        categoryLabel: unit.categoryLabel,
        distanceKm: unit.distanceKm,
        estimatedMinutes: unit.estimatedMinutes,
        arcColor,
      },
      geometry: {
        type: "LineString",
        coordinates,
      },
    };
  });

  return {
    type: "FeatureCollection",
    features,
  };
}

const WIB_SHORT_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatIncidentTimeShort(iso: string): string {
  if (!iso || !iso.trim()) return iso;
  const trimmed = iso.trim();
  // Konversi akurat ke WIB (Asia/Jakarta) jika timestamp menyertakan offset zona waktu (+07/+08/+09/Z)
  if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed)) {
    const ms = Date.parse(trimmed);
    if (Number.isFinite(ms)) {
      const parts = WIB_SHORT_FORMATTER.formatToParts(new Date(ms));
      const map: Record<string, string> = {};
      for (const p of parts) {
        map[p.type] = p.value;
      }
      const hour = map.hour === "24" ? "00" : (map.hour ?? "00").padStart(2, "0");
      return `${(map.day ?? "01").padStart(2, "0")}/${(map.month ?? "01").padStart(2, "0")}/${map.year ?? "2026"} ${hour}:${(map.minute ?? "00").padStart(2, "0")} WIB`;
    }
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(trimmed);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]} WIB`;
}

export interface IncidentQuickIntel {
  estimatedClass: "C" | "B" | "A";
  posyanCount: number;
  waterLitersPerDay: number;
  estVolunteers: number;
}

/**
 * Ringkasan indikatif cepat (Dampak -> Kebutuhan & Kelas) untuk tooltip hover di peta
 * sebelum insiden diklik dan dihitung lengkap oleh backend (/api/v1/needs & /kelas-respons).
 */
export function estimateIncidentQuickIntel(inc: {
  affected: number;
  displaced: number;
  kalurahanCount: number;
  kabupatenNames: string[];
  hazard: HazardType;
  regionScope?: "DIY" | "NASIONAL";
}): IncidentQuickIntel {
  const posyanCount = Math.max(1, Math.ceil(Math.max(1, inc.kalurahanCount) / 2));
  const waterBase =
    inc.hazard === "kekeringan" || inc.hazard === "karhutla"
      ? inc.affected
      : inc.displaced;
  const waterLitersPerDay = Math.max(0, Math.round(waterBase) * 15);
  const estVolunteers = Math.max(
    12,
    Math.round(posyanCount * 16 + Math.sqrt(Math.max(1, inc.affected)) * 0.65)
  );

  let estimatedClass: "C" | "B" | "A" = "C";
  if (
    inc.regionScope === "NASIONAL" ||
    inc.kabupatenNames.length >= 4 ||
    inc.affected >= 15000
  ) {
    estimatedClass = "A";
  } else if (inc.kabupatenNames.length >= 2 || inc.affected >= 4500) {
    estimatedClass = "B";
  }

  return {
    estimatedClass,
    posyanCount,
    waterLitersPerDay,
    estVolunteers,
  };
}

export type LiveTrustTierFilter = "ALL" | TrustTier;

export interface TrustTierVisualMeta {
  tier: TrustTier;
  shortLabel: string;
  filterLabel: string;
  badgeText: string;
  pinStyle: "solid_pulse" | "amber_count" | "dashed_ring";
  pinColor: string;
  haloColor: string;
  badgeClassName: string;
  chipDotClassName: string;
  description: string;
}

export const TRUST_TIER_VISUALS: Record<TrustTier, TrustTierVisualMeta> = {
  TIER_1_OTORITAS: {
    tier: "TIER_1_OTORITAS",
    shortLabel: "Tier 1 · Otoritas",
    filterLabel: "Tier 1 Otoritas",
    badgeText: "Terverifikasi Otoritas",
    pinStyle: "solid_pulse",
    pinColor: "#059669",
    haloColor: "#10b981",
    badgeClassName:
      "border border-emerald-600 bg-emerald-600 text-white",
    chipDotClassName: "bg-emerald-500 ring-2 ring-emerald-200",
    description: "Langsung dari API resmi BMKG (Gempa/Nowcast CAP) atau USGS",
  },
  TIER_2_TERKONFIRMASI: {
    tier: "TIER_2_TERKONFIRMASI",
    shortLabel: "Tier 2 · Multi-Sumber",
    filterLabel: "Tier 2 Multi-Media",
    badgeText: "Terkonfirmasi Multi-Sumber",
    pinStyle: "amber_count",
    pinColor: "#d97706",
    haloColor: "#f59e0b",
    badgeClassName:
      "border border-amber-500 bg-amber-400 text-slate-950",
    chipDotClassName: "bg-amber-500 ring-2 ring-amber-200",
    description:
      "GDACS/ReliefWeb, >= 2 media kredibel berbeda (<= 24 jam), atau terkonfirmasi koordinator MDMC",
  },
  TIER_3_PERLU_VERIFIKASI: {
    tier: "TIER_3_PERLU_VERIFIKASI",
    shortLabel: "Tier 3 · Sinyal Awal",
    filterLabel: "Tier 3 Sinyal Awal",
    badgeText: "Sinyal Awal · Perlu Verifikasi Relawan",
    pinStyle: "dashed_ring",
    pinColor: "#64748b",
    haloColor: "#94a3b8",
    badgeClassName:
      "border border-dashed border-slate-500 bg-slate-100 text-slate-800",
    chipDotClassName:
      "border border-dashed border-slate-600 bg-slate-200",
    description:
      "1 media tunggal, laporan relawan belum diverifikasi, atau sinyal medsos/OSINT",
  },
};

export function getTrustTierVisualMeta(
  tier?: TrustTier | null
): TrustTierVisualMeta {
  return TRUST_TIER_VISUALS[tier ?? "TIER_3_PERLU_VERIFIKASI"];
}

export function filterLiveIncidentsByTier(
  incidents: readonly IncidentRecord[],
  tierFilter: LiveTrustTierFilter
): IncidentRecord[] {
  if (tierFilter === "ALL") {
    return [...incidents];
  }
  return incidents.filter(
    (inc) => (inc.trustTier ?? "TIER_3_PERLU_VERIFIKASI") === tierFilter
  );
}

export interface LifecycleVisualMeta {
  status: LifecycleStatus;
  label: string;
  shortLabel: string;
  badgeClassName: string;
  dotColor: string;
  description: string;
}

export const LIFECYCLE_VISUALS: Record<LifecycleStatus, LifecycleVisualMeta> = {
  AKTIF_TERKONFIRMASI: {
    status: "AKTIF_TERKONFIRMASI",
    label: "Aktif Terkonfirmasi",
    shortLabel: "Aktif",
    badgeClassName: "border border-emerald-600 bg-emerald-50 text-emerald-950",
    dotColor: "#059669",
    description:
      "Kejadian terverifikasi otoritas (Tier 1) atau multi-sumber/koordinator (Tier 2) yang masih aktif atau terkonfirmasi lewat cross-check Posko MDMC.",
  },
  PERLU_VERIFIKASI: {
    status: "PERLU_VERIFIKASI",
    label: "Perlu Verifikasi",
    shortLabel: "Verifikasi",
    badgeClassName: "border border-dashed border-amber-500 bg-amber-50 text-amber-950",
    dotColor: "#d97706",
    description:
      "Sinyal media tunggal / OSINT (Tier 3) yang belum terkonfirmasi; belum menampilkan estimasi korban, Kelas Respons, maupun QRD hingga diverifikasi.",
  },
  PEMANTAUAN_LANJUTAN: {
    status: "PEMANTAUAN_LANJUTAN",
    label: "Pemantauan Lanjutan",
    shortLabel: "Pantauan",
    badgeClassName: "border border-slate-400 bg-slate-100 text-slate-800",
    dotColor: "#5b7694",
    description:
      "Melewati jendela segar awal tanpa sinyal sensor/berita lanjutan maupun keterangan surut; menunggu konfirmasi relawan atau koordinator.",
  },
  SELESAI_ARSIP: {
    status: "SELESAI_ARSIP",
    label: "Selesai / Arsip",
    shortLabel: "Selesai",
    badgeClassName: "border border-zinc-300 bg-zinc-100 text-zinc-700",
    dotColor: "#71717a",
    description:
      "Terkonfirmasi surut/padam/dicabut oleh sumber trusted atau melewati 2× jendela segar tanpa aktivitas.",
  },
  DITOLAK_NON_KEJADIAN: {
    status: "DITOLAK_NON_KEJADIAN",
    label: "Ditolak (Non-Kejadian)",
    shortLabel: "Ditolak",
    badgeClassName: "border border-rose-300 bg-rose-50 text-rose-900",
    dotColor: "#e11d48",
    description:
      "Disaring otomatis karena domain terblokir, mitigasi/pencegahan, luar negeri, lokasi tidak dikenal, atau tanpa bukti kejadian aktual.",
  },
};

export function getLifecycleVisualMeta(
  status?: LifecycleStatus | null
): LifecycleVisualMeta {
  return LIFECYCLE_VISUALS[status ?? "AKTIF_TERKONFIRMASI"];
}

/**
 * Menentukan apakah sebuah insiden Mode Live merupakan sinyal Tier 3 yang belum diverifikasi
 * (dilarang menampilkan estimasi korban palsu, Kelas Respons C/B/A, maupun tombol QRD).
 */
export function isUnverifiedTier3(
  inc: Pick<
    IncidentRecord,
    "mode" | "trustTier" | "verificationStatus" | "lifecycleStatus" | "impactVerified"
  >
): boolean {
  if (inc.mode !== "live") return false;
  if (inc.verificationStatus === "TERVERIFIKASI") return false;
  if (inc.trustTier === "TIER_1_OTORITAS" || inc.trustTier === "TIER_2_TERKONFIRMASI") {
    return false;
  }
  if (inc.impactVerified === false) return true;
  return (
    inc.lifecycleStatus === "PERLU_VERIFIKASI" ||
    inc.trustTier === "TIER_3_PERLU_VERIFIKASI"
  );
}

/**
 * Memfilter insiden Mode Live untuk ditampilkan sebagai pin di Peta Radar:
 * - Default (`showMonitoring: false`, `showUnverifiedTier3: false`):
 *   HANYA pin Tier 1 (Otoritas) & Tier 2 (Terverifikasi) berstatus `AKTIF_TERKONFIRMASI`.
 *   Sinyal Tier 3 (`PERLU_VERIFIKASI`) tersembunyi dari peta darurat secara default.
 * - Saat `showUnverifiedTier3: true`: sertakan sinyal `PERLU_VERIFIKASI` (Tier 3 belum diverifikasi).
 * - Saat `showMonitoring: true`: sertakan juga `PEMANTAUAN_LANJUTAN`.
 * - `SELESAI_ARSIP` dan `DITOLAK_NON_KEJADIAN` tidak pernah tampil sebagai pin aktif peta.
 */
export function filterLiveIncidentsForMap(
  incidents: readonly IncidentRecord[],
  options: { showMonitoring: boolean; showUnverifiedTier3?: boolean }
): IncidentRecord[] {
  const showUnverified = Boolean(options.showUnverifiedTier3);
  return incidents.filter((inc) => {
    const status = inc.lifecycleStatus ?? "AKTIF_TERKONFIRMASI";
    if (status === "SELESAI_ARSIP" || status === "DITOLAK_NON_KEJADIAN") {
      return false;
    }
    if (status === "PERLU_VERIFIKASI") {
      return showUnverified;
    }
    if (status === "PEMANTAUAN_LANJUTAN") {
      return options.showMonitoring;
    }
    if (status === "AKTIF_TERKONFIRMASI") {
      if (isUnverifiedTier3(inc)) {
        return showUnverified;
      }
      return true;
    }
    return false;
  });
}

export type HazardCategoryFilter = "all" | HazardCategory;

export const HAZARD_CATEGORY_OPTIONS: ReadonlyArray<{
  key: HazardCategoryFilter;
  label: string;
  shortLabel: string;
}> = [
  { key: "all", label: "Semua Bencana", shortLabel: "Semua" },
  { key: "geologi", label: "Geologi", shortLabel: "Geologi" },
  {
    key: "hidrometeorologi_basah",
    label: "Hidrometeorologi Basah",
    shortLabel: "Hidro Basah",
  },
  {
    key: "hidrometeorologi_kering",
    label: "Hidrometeorologi Kering",
    shortLabel: "Hidro Kering",
  },
];

export const HAZARD_CATEGORY_SHORT_LABELS: Record<HazardCategory, string> = {
  geologi: "Geologi",
  hidrometeorologi_basah: "Hidro Basah",
  hidrometeorologi_kering: "Hidro Kering",
};

export function filterHazardProfilesByCategory(
  profiles: readonly HazardProfileMeta[],
  category: HazardCategoryFilter
): HazardProfileMeta[] {
  if (category === "all") {
    return [...profiles];
  }
  return profiles.filter((p) => p.category === category);
}

const SPECIAL_EQUIPMENT_PRIORITY: ReadonlyArray<string> = [
  "peralatan_masker_n95",
  "peralatan_pompa_karhutla",
  "peralatan_oxygen_ispa",
  "peralatan_truk_tangki_air",
  "peralatan_perahu_penyelamat",
  "peralatan_perahu_karet",
  "peralatan_alat_berat",
  "peralatan_gergaji_mesin",
  "peralatan_ambulans",
];

export function extractSpecialEquipmentHighlights(
  profile: NeedsProfileResult
): NeedRow[] {
  const equipRows = profile.rows.filter(
    (r) => r.group === "peralatan" && r.required > 0
  );
  return equipRows.sort((a, b) => {
    const idxA = SPECIAL_EQUIPMENT_PRIORITY.indexOf(a.key);
    const idxB = SPECIAL_EQUIPMENT_PRIORITY.indexOf(b.key);
    const rankA = idxA === -1 ? 99 : idxA;
    const rankB = idxB === -1 ? 99 : idxB;
    return rankA - rankB;
  });
}
