import {
  detectResolutionSignal,
  evaluateNewsRelevance,
  type NewsRelevanceResult,
} from "@/lib/live/newsFilterEngine";
import { isBlockedDomain } from "@/lib/live/newsFilterLexicon";
import type {
  CrossCheckMeta,
  CrossCheckResult,
  HazardType,
  IncidentRecord,
  LifecycleStatus,
} from "@/lib/types/incident";

export const FRESHNESS_HOURS_RAPID = 48;
export const FRESHNESS_HOURS_MEDIUM = 72;
export const FRESHNESS_HOURS_SLOW = 14 * 24; // 336 jam (14 hari)

const HOUR_MS = 3_600_000;
const AFTERSHOCK_WINDOW_HOURS = 48;
const AFTERSHOCK_RADIUS_KM = 100;
const STANDARD_CROSSCHECK_WINDOW_HOURS = 72;
const DROUGHT_CROSSCHECK_WINDOW_HOURS = 14 * 24; // 336 jam

export const LIFECYCLE_STATUS_LABELS: Record<LifecycleStatus, string> = {
  AKTIF_TERKONFIRMASI: "Aktif Terkonfirmasi",
  PERLU_VERIFIKASI: "Perlu Verifikasi",
  PEMANTAUAN_LANJUTAN: "Pemantauan Lanjutan",
  SELESAI_ARSIP: "Selesai / Arsip",
  DITOLAK_NON_KEJADIAN: "Ditolak (Non-Kejadian)",
};

export interface ActivePoskoSignal {
  id: string;
  name: string;
  postType: string;
  kabupaten: string;
  provinceName?: string;
  hazard?: HazardType;
  status: string;
  openedAt?: string;
}

export interface VerifiedVolunteerSignal {
  id: string;
  kabupaten: string;
  provinceName?: string;
  hazard: HazardType;
  summary: string;
  reportedAt: string;
  verified: boolean;
  resolved?: boolean;
}

export interface MagmaVolcanoSignal {
  volcanoName: string;
  kabupatenNames: string[];
  provinceName?: string;
  level: 1 | 2 | 3 | 4;
  reportType?: "VAR" | "VONA" | "STATUS";
  summary: string;
  issuedAt: string;
  sourceName?: string;
}

export interface HotspotSignal {
  sourceName: string;
  kabupatenNames: string[];
  provinceName?: string;
  coordinates?: [number, number];
  hotspotCount: number;
  detectedAt: string;
  summary?: string;
}

export interface DroughtStatusSignal {
  sourceName: string;
  kabupatenNames: string[];
  provinceName?: string;
  statusType: "siaga_darurat" | "tanggap_darurat" | "distribusi_air" | "dicabut";
  summary: string;
  issuedAt: string;
}

export interface TrustedMediaFollowUpSignal {
  sourceName: string;
  title: string;
  description?: string;
  hazard: HazardType;
  kabupatenNames: string[];
  provinceName?: string;
  publishedAt: string;
  sourceUrl?: string;
}

export interface TrustedSignalsSnapshot {
  bmkgQuakes?: IncidentRecord[];
  bmkgNowcasts?: IncidentRecord[];
  usgsQuakes?: IncidentRecord[];
  humanitarianReports?: IncidentRecord[];
  magmaSignals?: MagmaVolcanoSignal[];
  hotspotSignals?: HotspotSignal[];
  droughtSignals?: DroughtStatusSignal[];
  trustedMediaUpdates?: TrustedMediaFollowUpSignal[];
  activePoskos?: ActivePoskoSignal[];
  volunteerReports?: VerifiedVolunteerSignal[];
}

export interface CoordinatorLifecycleOverride {
  status: LifecycleStatus;
  updatedBy?: string;
  updatedAt?: string;
  note?: string;
}

export interface LifecycleEvalOptions {
  nowMs?: number;
  filterResult?: NewsRelevanceResult;
  coordinatorOverride?: CoordinatorLifecycleOverride | null;
}

export interface CrossCheckEvaluation {
  checkedSources: string[];
  confirmedBy: string[];
  resolvedBy: string[];
  hasActiveConfirmation: boolean;
  hasTrustedResolution: boolean;
  hasActiveMdmcPosko: boolean;
  latestActiveAtMs: number | null;
  latestResolutionAtMs: number | null;
}

export interface IncidentLifecycleOutcome {
  lifecycleStatus: LifecycleStatus;
  crossCheckMeta: CrossCheckMeta;
}

const TRUSTED_SOURCE_KEYWORDS: readonly string[] = [
  "antara",
  "cnn",
  "bpbd",
  "bnpb",
  "bmkg",
  "pvmbg",
  "magma",
  "bpptkg",
  "mdmc",
  "kompas",
  "detik",
  "tempo",
  "republika",
  "krjogja",
  "kedaulatan rakyat",
  "harian jogja",
  "adinet",
  "reliefweb",
  "gdacs",
  "petabencana",
  "sipongi",
  "firms",
];

function parseIsoMs(iso?: string | null): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeKabupaten(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(kabupaten|kab\.?|kota|daerah|wilayah|sekitarnya)\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeProvince(raw?: string | null): string {
  if (!raw) return "";
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    cleaned === "diy" ||
    cleaned === "d i yogyakarta" ||
    cleaned === "di yogyakarta" ||
    cleaned === "yogyakarta" ||
    cleaned.includes("daerah istimewa yogyakarta")
  ) {
    return "daerah istimewa yogyakarta";
  }
  if (cleaned === "dki jakarta" || cleaned === "jakarta") {
    return "dki jakarta";
  }
  if (cleaned.includes("nasional") || cleaned === "indonesia") {
    return "";
  }
  return cleaned;
}

function isGenericKabupaten(norm: string): boolean {
  return (
    !norm ||
    norm === "indonesia" ||
    norm === "nasional" ||
    norm === "diy" ||
    norm === "daerah istimewa yogyakarta" ||
    norm === "semua"
  );
}

function extractSpecificKabupatenSet(names: readonly string[]): Set<string> {
  const result = new Set<string>();
  for (const name of names) {
    const norm = normalizeKabupaten(name);
    if (!isGenericKabupaten(norm)) {
      result.add(norm);
    }
  }
  return result;
}

function locationsMatch(
  incKabNames: readonly string[],
  incProvince: string | undefined,
  sigKabNames: readonly string[],
  sigProvince?: string
): boolean {
  const incKabs = extractSpecificKabupatenSet(incKabNames);
  const sigKabs = extractSpecificKabupatenSet(sigKabNames);

  // 1. Jika keduanya punya kabupaten spesifik, cocokkan irisan kabupatennya
  if (incKabs.size > 0 && sigKabs.size > 0) {
    for (const k of incKabs) {
      if (sigKabs.has(k)) return true;
    }
    return false;
  }

  // 2. Jika salah satu berada pada level provinsi, cocokkan provinsi
  const normIncProv = normalizeProvince(incProvince);
  const normSigProv = normalizeProvince(sigProvince);
  if (normIncProv && normSigProv && normIncProv === normSigProv) {
    return true;
  }

  return false;
}

function hazardsCompatible(a: HazardType, b: HazardType): boolean {
  if (a === b) return true;
  const groups: ReadonlyArray<ReadonlySet<HazardType>> = [
    new Set<HazardType>(["banjir", "banjir_bandang"]),
    new Set<HazardType>(["gempa", "tsunami", "likuifaksi"]),
    new Set<HazardType>(["erupsi", "lahar_dingin"]),
    new Set<HazardType>(["cuaca_ekstrem", "gelombang_ekstrem"]),
  ];
  return groups.some((g) => g.has(a) && g.has(b));
}

function isTrustedMediaSource(sourceName: string, sourceUrl?: string): boolean {
  if (isBlockedDomain(sourceUrl, sourceName)) return false;
  const lower = sourceName.toLowerCase();
  return TRUSTED_SOURCE_KEYWORDS.some((kw) => lower.includes(kw));
}

/**
 * Menghitung jarak geodesik (Haversine) dalam kilometer antara dua koordinat `[lng, lat]`.
 */
export function haversineDistanceKm(
  coordA: [number, number],
  coordB: [number, number]
): number {
  const [lng1, lat1] = coordA;
  const [lng2, lat2] = coordB;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const a =
    sinLat * sinLat +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return 6371 * c;
}

function extractEarthquakeMagnitude(
  incident: Pick<IncidentRecord, "title" | "summary" | "officialStatus"> & {
    magnitude?: number;
  }
): number | null {
  if (typeof incident.magnitude === "number" && Number.isFinite(incident.magnitude)) {
    return incident.magnitude;
  }
  const combined = `${incident.title} ${incident.officialStatus ?? ""} ${incident.summary ?? ""}`;
  const match = /\b(?:m|magnitudo)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i.exec(combined);
  if (!match?.[1]) return null;
  const val = Number.parseFloat(match[1].replace(",", "."));
  return Number.isFinite(val) ? val : null;
}

function hasSevereQuakeDamage(
  incident: Pick<
    IncidentRecord,
    "title" | "summary" | "severity" | "mmi" | "damagedHouses"
  >
): boolean {
  if ((incident.damagedHouses ?? 0) > 0) return true;
  if (incident.severity === "awas") return true;
  if ((incident.mmi ?? 0) >= 6) return true;
  const text = `${incident.title} ${incident.summary ?? ""}`.toLowerCase();
  return /\b(rusak berat|rumah rusak|roboh|ambruk|korban jiwa|meninggal|tewas|merusak|evakuasi|mengungsi)\b/.test(
    text
  );
}

/**
 * Menentukan jendela segar awal (*Freshness Window*) berdasarkan karakter onset (§3.1):
 * - Rapid-onset (48 jam): `cuaca_ekstrem`, `gelombang_ekstrem`, `gempa` (M < 5,5 tanpa kerusakan berat)
 * - Medium-onset (72 jam): `banjir`, `banjir_bandang`, `longsor`, `lahar_dingin`,
 *   `gempa` (M >= 5,5 atau merusak), `tsunami`, `likuifaksi`
 * - Slow-onset (14 hari / 336 jam): `kekeringan`, `karhutla`, `erupsi`
 */
export function getFreshnessWindowHours(
  incident: Pick<
    IncidentRecord,
    | "hazard"
    | "title"
    | "summary"
    | "officialStatus"
    | "severity"
    | "mmi"
    | "damagedHouses"
  > & { magnitude?: number }
): number {
  switch (incident.hazard) {
    case "cuaca_ekstrem":
    case "gelombang_ekstrem":
      return FRESHNESS_HOURS_RAPID;

    case "gempa": {
      const mag = extractEarthquakeMagnitude(incident);
      if ((mag !== null && mag >= 5.5) || hasSevereQuakeDamage(incident)) {
        return FRESHNESS_HOURS_MEDIUM;
      }
      return FRESHNESS_HOURS_RAPID;
    }

    case "banjir":
    case "banjir_bandang":
    case "longsor":
    case "lahar_dingin":
    case "tsunami":
    case "likuifaksi":
      return FRESHNESS_HOURS_MEDIUM;

    case "kekeringan":
    case "karhutla":
    case "erupsi":
      return FRESHNESS_HOURS_SLOW;
  }
}

function getCheckedSourcesForHazard(hazard: HazardType): string[] {
  switch (hazard) {
    case "gempa":
    case "tsunami":
    case "likuifaksi":
      return ["BMKG TEWS", "USGS", "ADINet/ReliefWeb", "Posko/Relawan MDMC"];
    case "erupsi":
    case "lahar_dingin":
      return ["PVMBG/MAGMA/BPPTKG", "BMKG Nowcast CAP", "Posko/Relawan MDMC"];
    case "karhutla":
      return ["SiPongi+/NASA FIRMS", "Rilis BPBD/ANTARA", "Posko/Relawan MDMC"];
    case "kekeringan":
      return [
        "BPBD/BMKG Status Kekeringan",
        "Media Trusted (BPBD/ANTARA)",
        "Posko/Relawan MDMC",
      ];
    case "banjir":
    case "banjir_bandang":
    case "longsor":
    case "cuaca_ekstrem":
    case "gelombang_ekstrem":
      return [
        "BMKG Nowcast CAP",
        "Media Trusted (ANTARA/CNN/BPBD)",
        "Posko/Relawan MDMC",
      ];
  }
}

/**
 * Melakukan *cross-check* status aktif insiden terhadap kumpulan sinyal *trusted* (§3.2).
 */
export function crossCheckIncidentStatus(
  incident: IncidentRecord,
  signals: TrustedSignalsSnapshot,
  options: LifecycleEvalOptions = {}
): CrossCheckEvaluation {
  const nowMs = options.nowMs ?? Date.now();
  const occurredMs = parseIsoMs(incident.occurredAt) ?? nowMs;
  const checkedSources = getCheckedSourcesForHazard(incident.hazard);

  const confirmedBy: string[] = [];
  const resolvedBy: string[] = [];
  let hasActiveMdmcPosko = false;
  let latestActiveAtMs: number | null = null;
  let latestResolutionAtMs: number | null = null;

  const pushConfirm = (label: string, tsMs: number | null): void => {
    if (!confirmedBy.includes(label)) {
      confirmedBy.push(label);
    }
    if (tsMs !== null && (latestActiveAtMs === null || tsMs > latestActiveAtMs)) {
      latestActiveAtMs = tsMs;
    }
  };

  const pushResolve = (label: string, tsMs: number | null): void => {
    if (!resolvedBy.includes(label)) {
      resolvedBy.push(label);
    }
    if (
      tsMs !== null &&
      (latestResolutionAtMs === null || tsMs > latestResolutionAtMs)
    ) {
      latestResolutionAtMs = tsMs;
    }
  };

  // -------------------------------------------------------------------------
  // 1. Jalur Internal MDMC (berlaku untuk SEMUA 12 jenis bencana)
  // -------------------------------------------------------------------------
  for (const posko of signals.activePoskos ?? []) {
    if (posko.status.toLowerCase() !== "aktif") continue;
    const locOk = locationsMatch(
      incident.kabupatenNames,
      incident.provinceName,
      [posko.kabupaten],
      posko.provinceName
    );
    const hazardOk =
      !posko.hazard || hazardsCompatible(incident.hazard, posko.hazard);
    if (locOk && hazardOk) {
      hasActiveMdmcPosko = true;
      pushConfirm(posko.name, parseIsoMs(posko.openedAt) ?? nowMs);
    }
  }

  for (const rep of signals.volunteerReports ?? []) {
    if (!rep.verified) continue;
    const locOk = locationsMatch(
      incident.kabupatenNames,
      incident.provinceName,
      [rep.kabupaten],
      rep.provinceName
    );
    if (!locOk || !hazardsCompatible(incident.hazard, rep.hazard)) continue;

    const tsMs = parseIsoMs(rep.reportedAt) ?? nowMs;
    const ageHours = Math.max(0, (nowMs - tsMs) / HOUR_MS);
    const maxAgeHours =
      incident.hazard === "kekeringan"
        ? DROUGHT_CROSSCHECK_WINDOW_HOURS
        : STANDARD_CROSSCHECK_WINDOW_HOURS;

    const resSig = detectResolutionSignal(rep.summary);
    if ((rep.resolved || resSig.hasResolutionSignal) && tsMs >= occurredMs) {
      pushResolve(`Relawan MDMC (${rep.kabupaten})`, tsMs);
    } else if (ageHours <= maxAgeHours) {
      pushConfirm(`Laporan Relawan Terverifikasi (${rep.kabupaten})`, tsMs);
    }
  }

  // -------------------------------------------------------------------------
  // 2. Cross-Check Khusus per Jenis Bencana (§3.2)
  // -------------------------------------------------------------------------

  // A. Gempa / Tsunami / Likuifaksi: gempa susulan BMKG/USGS <= 48 jam radius <= 100 km
  if (
    incident.hazard === "gempa" ||
    incident.hazard === "tsunami" ||
    incident.hazard === "likuifaksi"
  ) {
    const quakeFeeds = [
      ...(signals.bmkgQuakes ?? []),
      ...(signals.usgsQuakes ?? []),
    ];
    for (const q of quakeFeeds) {
      if (q.id === incident.id) continue;
      const qMs = parseIsoMs(q.occurredAt);
      if (qMs === null) continue;
      const ageHours = (nowMs - qMs) / HOUR_MS;
      if (ageHours < 0 || ageHours > AFTERSHOCK_WINDOW_HOURS) continue;

      const distKm = haversineDistanceKm(incident.coordinates, q.coordinates);
      if (distKm <= AFTERSHOCK_RADIUS_KM) {
        pushConfirm(`${q.sourceName} (radius ${Math.round(distKm)} km)`, qMs);
      }
    }
  }

  // B. Erupsi / Lahar Dingin: PVMBG/MAGMA/BPPTKG (Level >= III atau VAR/VONA <= 72 jam) + BMKG Nowcast hulu
  if (incident.hazard === "erupsi" || incident.hazard === "lahar_dingin") {
    for (const magma of signals.magmaSignals ?? []) {
      const locOk = locationsMatch(
        incident.kabupatenNames,
        incident.provinceName,
        magma.kabupatenNames,
        magma.provinceName
      );
      if (!locOk) continue;

      const mMs = parseIsoMs(magma.issuedAt);
      const ageHours = mMs !== null ? (nowMs - mMs) / HOUR_MS : 0;
      const resSig = detectResolutionSignal(magma.summary);
      const label = magma.sourceName ?? `PVMBG/MAGMA (${magma.volcanoName})`;

      if (resSig.hasResolutionSignal && (mMs === null || mMs >= occurredMs)) {
        pushResolve(label, mMs ?? nowMs);
      } else if (
        magma.level >= 3 ||
        ((magma.reportType === "VAR" || magma.reportType === "VONA") &&
          ageHours <= STANDARD_CROSSCHECK_WINDOW_HOURS)
      ) {
        pushConfirm(`${label} Level ${magma.level}`, mMs ?? nowMs);
      }
    }

    for (const nowcast of signals.bmkgNowcasts ?? []) {
      const nMs = parseIsoMs(nowcast.occurredAt);
      if (nMs !== null && (nowMs - nMs) / HOUR_MS > STANDARD_CROSSCHECK_WINDOW_HOURS) {
        continue;
      }
      const locOk = locationsMatch(
        incident.kabupatenNames,
        incident.provinceName,
        nowcast.kabupatenNames,
        nowcast.provinceName
      );
      if (locOk) {
        pushConfirm(nowcast.sourceName || "BMKG Nowcast CAP", nMs ?? nowMs);
      }
    }
  }

  // C. Banjir / Bandang / Longsor / Cuaca Ekstrem / Gelombang: BMKG Nowcast CAP
  if (
    incident.hazard === "banjir" ||
    incident.hazard === "banjir_bandang" ||
    incident.hazard === "longsor" ||
    incident.hazard === "cuaca_ekstrem" ||
    incident.hazard === "gelombang_ekstrem"
  ) {
    for (const nowcast of signals.bmkgNowcasts ?? []) {
      if (nowcast.id === incident.id) continue;
      const nMs = parseIsoMs(nowcast.occurredAt);
      if (nMs !== null && (nowMs - nMs) / HOUR_MS > STANDARD_CROSSCHECK_WINDOW_HOURS) {
        continue;
      }
      const locOk = locationsMatch(
        incident.kabupatenNames,
        incident.provinceName,
        nowcast.kabupatenNames,
        nowcast.provinceName
      );
      if (locOk) {
        pushConfirm(nowcast.sourceName || "BMKG Nowcast CAP", nMs ?? nowMs);
      }
    }
  }

  // D. Karhutla: Hotspot SiPongi+ / NASA FIRMS <= 72 jam
  if (incident.hazard === "karhutla") {
    for (const hs of signals.hotspotSignals ?? []) {
      if (hs.hotspotCount <= 0) continue;
      const hsMs = parseIsoMs(hs.detectedAt);
      if (hsMs !== null && (nowMs - hsMs) / HOUR_MS > STANDARD_CROSSCHECK_WINDOW_HOURS) {
        continue;
      }
      const locOk =
        locationsMatch(
          incident.kabupatenNames,
          incident.provinceName,
          hs.kabupatenNames,
          hs.provinceName
        ) ||
        (hs.coordinates !== undefined &&
          haversineDistanceKm(incident.coordinates, hs.coordinates) <=
            AFTERSHOCK_RADIUS_KM);
      if (locOk) {
        pushConfirm(`${hs.sourceName} (${hs.hotspotCount} titik panas)`, hsMs ?? nowMs);
      }
    }
  }

  // E. Kekeringan: Status Siaga/Tanggap Darurat BPBD/BMKG atau distribusi air <= 14 hari
  if (incident.hazard === "kekeringan") {
    for (const ds of signals.droughtSignals ?? []) {
      const locOk = locationsMatch(
        incident.kabupatenNames,
        incident.provinceName,
        ds.kabupatenNames,
        ds.provinceName
      );
      if (!locOk) continue;

      const dMs = parseIsoMs(ds.issuedAt);
      const ageHours = dMs !== null ? (nowMs - dMs) / HOUR_MS : 0;
      const resSig = detectResolutionSignal(ds.summary);

      if (
        (ds.statusType === "dicabut" || resSig.hasResolutionSignal) &&
        (dMs === null || dMs >= occurredMs)
      ) {
        pushResolve(ds.sourceName, dMs ?? nowMs);
      } else if (ageHours <= DROUGHT_CROSSCHECK_WINDOW_HOURS) {
        pushConfirm(`${ds.sourceName} (${ds.statusType})`, dMs ?? nowMs);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. Laporan Kemanusiaan (ADINet / GDACS / ReliefWeb) & Media Trusted
  // -------------------------------------------------------------------------
  const maxFollowUpHours =
    incident.hazard === "kekeringan"
      ? DROUGHT_CROSSCHECK_WINDOW_HOURS
      : STANDARD_CROSSCHECK_WINDOW_HOURS;

  for (const hum of signals.humanitarianReports ?? []) {
    if (hum.id === incident.id) continue;
    if (!hazardsCompatible(incident.hazard, hum.hazard)) continue;
    const locOk = locationsMatch(
      incident.kabupatenNames,
      incident.provinceName,
      hum.kabupatenNames,
      hum.provinceName
    );
    if (!locOk) continue;

    const hMs = parseIsoMs(hum.occurredAt);
    const ageHours = hMs !== null ? (nowMs - hMs) / HOUR_MS : 0;
    const resSig = detectResolutionSignal(`${hum.title} ${hum.summary}`);
    if (resSig.hasResolutionSignal && (hMs === null || hMs >= occurredMs)) {
      pushResolve(hum.sourceName, hMs ?? nowMs);
    } else if (ageHours <= maxFollowUpHours) {
      pushConfirm(hum.sourceName, hMs ?? nowMs);
    }
  }

  for (const update of signals.trustedMediaUpdates ?? []) {
    if (!isTrustedMediaSource(update.sourceName, update.sourceUrl)) continue;
    if (!hazardsCompatible(incident.hazard, update.hazard)) continue;
    const locOk = locationsMatch(
      incident.kabupatenNames,
      incident.provinceName,
      update.kabupatenNames,
      update.provinceName
    );
    if (!locOk) continue;

    const uMs = parseIsoMs(update.publishedAt);
    const ageHours = uMs !== null ? (nowMs - uMs) / HOUR_MS : 0;
    const combinedText = `${update.title} ${update.description ?? ""}`;
    const resSig = detectResolutionSignal(combinedText);

    if (resSig.hasResolutionSignal && (uMs === null || uMs >= occurredMs)) {
      pushResolve(update.sourceName, uMs ?? nowMs);
    } else if (ageHours <= maxFollowUpHours) {
      const rel = evaluateNewsRelevance({
        title: update.title,
        description: update.description,
        sourceUrl: update.sourceUrl,
        publisher: update.sourceName,
      });
      if (rel.accepted) {
        pushConfirm(update.sourceName, uMs ?? nowMs);
      }
    }
  }

  return {
    checkedSources,
    confirmedBy,
    resolvedBy,
    hasActiveConfirmation: confirmedBy.length > 0,
    hasTrustedResolution: resolvedBy.length > 0,
    hasActiveMdmcPosko,
    latestActiveAtMs,
    latestResolutionAtMs,
  };
}

/**
 * Mengevaluasi status siklus hidup akhir (`lifecycleStatus` + `crossCheckMeta`)
 * sesuai aturan transisi §3.3.
 */
export function evaluateIncidentLifecycle(
  incident: IncidentRecord,
  signals: TrustedSignalsSnapshot = {},
  options: LifecycleEvalOptions = {}
): IncidentLifecycleOutcome {
  const nowMs = options.nowMs ?? Date.now();
  const checkedAt = new Date(nowMs).toISOString();
  const freshnessWindowHours = getFreshnessWindowHours(incident);
  const occurredMs = parseIsoMs(incident.occurredAt);
  const ageHours =
    occurredMs !== null
      ? Math.max(0, Number(((nowMs - occurredMs) / HOUR_MS).toFixed(1)))
      : 0;

  // 0. Override manual eksplisit oleh Koordinator MDMC (untuk N13-3 PATCH status)
  if (options.coordinatorOverride) {
    const ov = options.coordinatorOverride;
    const actor = ov.updatedBy ?? "Koordinator MDMC";
    const result: CrossCheckResult =
      ov.status === "SELESAI_ARSIP"
        ? "RESOLVED"
        : ov.status === "AKTIF_TERKONFIRMASI"
          ? "CONFIRMED_ACTIVE"
          : "UNCONFIRMED_STALE";
    return {
      lifecycleStatus: ov.status,
      crossCheckMeta: {
        checkedAt: ov.updatedAt ?? checkedAt,
        checkedSources: ["Override Koordinator MDMC"],
        result,
      summary:
        ov.note ||
        (ov.status === "SELESAI_ARSIP"
          ? `Ditandai selesai / surut oleh ${actor}.`
          : ov.status === "DITOLAK_NON_KEJADIAN"
            ? `Ditandai bukan bencana (ditolak) oleh ${actor}.`
            : ov.status === "PERLU_VERIFIKASI"
              ? `Dikembalikan ke antrean verifikasi oleh ${actor}.`
              : `Dikonfirmasi masih aktif oleh ${actor}.`),
        freshnessWindowHours,
        ageHours,
        confirmedBy: ov.status === "AKTIF_TERKONFIRMASI" ? [actor] : [],
        resolvedBy: ov.status === "SELESAI_ARSIP" ? [actor] : [],
      },
    };
  }

  // 1. Gagal filter Hard Reject / skor negatif -> DITOLAK_NON_KEJADIAN
  if (options.filterResult && !options.filterResult.accepted && !options.filterResult.hasResolutionSignal) {
    return {
      lifecycleStatus: "DITOLAK_NON_KEJADIAN",
      crossCheckMeta: {
        checkedAt,
        checkedSources: ["NewsFilterEngine"],
        result: "UNCONFIRMED_STALE",
        summary: options.filterResult.reason,
        freshnessWindowHours,
        ageHours,
        confirmedBy: [],
        resolvedBy: [],
      },
    };
  }

  // 1b. ANTI-BUG #2 DARWIN VAAC: Buletin ADVISORY TERMINATED / noVaExpected === true WAJIB SELESAI_ARSIP
  if (incident.vaacMeta?.terminated || incident.vaacMeta?.noVaExpected) {
    return {
      lifecycleStatus: "SELESAI_ARSIP",
      crossCheckMeta: {
        checkedAt,
        checkedSources: ["Darwin VAAC (ICAO Volcanic Ash Advisory)"],
        result: "RESOLVED",
        summary: `Selesai / Arsip — buletin Darwin VAAC ${incident.vaacMeta.advisoryNumber ?? ""} berakhir (ADVISORY TERMINATED / NO VA EXP).`,
        freshnessWindowHours,
        ageHours,
        confirmedBy: [],
        resolvedBy: ["Darwin VAAC / BoM (Resmi)"],
      },
    };
  }

  // Jalankan pengecekan Resolution Cues (pada teks insiden sendiri maupun sinyal trusted)
  const selfResolution = detectResolutionSignal(
    `${incident.title} ${incident.summary ?? ""}`
  );
  const crossCheck = crossCheckIncidentStatus(incident, signals, { nowMs });

  const resolutionFromTrusted = crossCheck.hasTrustedResolution;
  const effectiveResolutionAtMs =
    crossCheck.latestResolutionAtMs !== null &&
    selfResolution.hasResolutionSignal &&
    occurredMs !== null
      ? Math.max(crossCheck.latestResolutionAtMs, occurredMs)
      : crossCheck.latestResolutionAtMs ??
        (selfResolution.hasResolutionSignal ? (occurredMs ?? nowMs) : null);

  const resolutionDominates =
    (selfResolution.hasResolutionSignal || resolutionFromTrusted) &&
    !crossCheck.hasActiveMdmcPosko &&
    (crossCheck.latestActiveAtMs === null ||
      (effectiveResolutionAtMs !== null &&
        effectiveResolutionAtMs >= crossCheck.latestActiveAtMs));

  // 2. Ada Resolution Cues (surut / padam / tanggap darurat dicabut) -> SELESAI_ARSIP
  if (resolutionDominates) {
    const resolvers =
      crossCheck.resolvedBy.length > 0
        ? crossCheck.resolvedBy
        : [incident.sourceName];
    const cuesLabel =
      selfResolution.matchedResolutionCues.length > 0
        ? ` (${selfResolution.matchedResolutionCues.join(", ")})`
        : "";
    return {
      lifecycleStatus: "SELESAI_ARSIP",
      crossCheckMeta: {
        checkedAt,
        checkedSources: crossCheck.checkedSources,
        result: "RESOLVED",
        summary: `Selesai / Arsip — terkonfirmasi selesai oleh ${resolvers.join(", ")}${cuesLabel}.`,
        freshnessWindowHours,
        ageHours,
        confirmedBy: crossCheck.confirmedBy,
        resolvedBy: resolvers,
      },
    };
  }

  // 2b. GUARD TIER 3: Berita media tunggal / OSINT / relawan belum diverifikasi (Tier 3)
  //     TIDAK BOLEH pernah berstatus AKTIF_TERKONFIRMASI secara otomatis hanya karena baru terbit!
  //     Statusnya wajib PERLU_VERIFIKASI sampai diverifikasi koordinator / multi-sumber / Posko MDMC aktif.
  const isUnverifiedTier3Signal =
    incident.mode === "live" &&
    incident.trustTier === "TIER_3_PERLU_VERIFIKASI" &&
    incident.verificationStatus !== "TERVERIFIKASI";

  if (isUnverifiedTier3Signal) {
    if (crossCheck.hasActiveMdmcPosko) {
      return {
        lifecycleStatus: "AKTIF_TERKONFIRMASI",
        crossCheckMeta: {
          checkedAt,
          checkedSources: crossCheck.checkedSources,
          result: "CONFIRMED_ACTIVE",
          summary: `Terkonfirmasi aktif lewat Posko MDMC lapangan (${crossCheck.confirmedBy.join(", ")}).`,
          freshnessWindowHours,
          ageHours,
          confirmedBy: crossCheck.confirmedBy,
          resolvedBy: [],
        },
      };
    }

    if (ageHours <= freshnessWindowHours) {
      return {
        lifecycleStatus: "PERLU_VERIFIKASI",
        crossCheckMeta: {
          checkedAt,
          checkedSources: crossCheck.checkedSources,
          result: "WITHIN_FRESHNESS",
          summary: `Sinyal awal Tier 3 (${ageHours} jam lalu) — belum diverifikasi; menunggu kaji cepat relawan atau konfirmasi koordinator/otoritas.`,
          freshnessWindowHours,
          ageHours,
          confirmedBy: [],
          resolvedBy: [],
        },
      };
    }

    if (ageHours > freshnessWindowHours * 2) {
      return {
        lifecycleStatus: "SELESAI_ARSIP",
        crossCheckMeta: {
          checkedAt,
          checkedSources: crossCheck.checkedSources,
          result: "UNCONFIRMED_STALE",
          summary: `Diarsipkan otomatis — sinyal awal Tier 3 melewati 2× jendela segar (${freshnessWindowHours * 2} jam) tanpa konfirmasi.`,
          freshnessWindowHours,
          ageHours,
          confirmedBy: [],
          resolvedBy: [],
        },
      };
    }

    return {
      lifecycleStatus: "PEMANTAUAN_LANJUTAN",
      crossCheckMeta: {
        checkedAt,
        checkedSources: crossCheck.checkedSources,
        result: "UNCONFIRMED_STALE",
        summary: `Pemantauan lanjutan — melewati jendela segar ${freshnessWindowHours} jam (${ageHours} jam lalu) tanpa sinyal lanjutan baru maupun keterangan surut; menunggu konfirmasi relawan/koordinator.`,
        freshnessWindowHours,
        ageHours,
        confirmedBy: [],
        resolvedBy: [],
      },
    };
  }

  // 3. Masih dalam jendela segar awal (tanpa Resolution Cues) -> AKTIF_TERKONFIRMASI
  if (ageHours <= freshnessWindowHours) {
    return {
      lifecycleStatus: "AKTIF_TERKONFIRMASI",
      crossCheckMeta: {
        checkedAt,
        checkedSources: crossCheck.checkedSources,
        result: "WITHIN_FRESHNESS",
        summary: `Aktif — masih dalam jendela segar ${freshnessWindowHours} jam (${ageHours} jam lalu).`,
        freshnessWindowHours,
        ageHours,
        confirmedBy: crossCheck.confirmedBy,
        resolvedBy: [],
      },
    };
  }

  // 4. Melewati jendela segar, namun cross-check menemukan >= 1 sumber trusted aktif -> AKTIF_TERKONFIRMASI
  if (crossCheck.hasActiveConfirmation) {
    return {
      lifecycleStatus: "AKTIF_TERKONFIRMASI",
      crossCheckMeta: {
        checkedAt,
        checkedSources: crossCheck.checkedSources,
        result: "CONFIRMED_ACTIVE",
        summary: `Terkonfirmasi aktif lewat cross-check ${crossCheck.confirmedBy.join(", ")}.`,
        freshnessWindowHours,
        ageHours,
        confirmedBy: crossCheck.confirmedBy,
        resolvedBy: [],
      },
    };
  }

  // 5. Melewati 2 x freshnessWindow dengan cross-check negatif di semua sumber trusted -> SELESAI_ARSIP
  if (ageHours > freshnessWindowHours * 2) {
    return {
      lifecycleStatus: "SELESAI_ARSIP",
      crossCheckMeta: {
        checkedAt,
        checkedSources: crossCheck.checkedSources,
        result: "UNCONFIRMED_STALE",
        summary: `Diarsipkan otomatis — melewati 2× jendela segar (${freshnessWindowHours * 2} jam) tanpa sinyal aktif di sumber trusted.`,
        freshnessWindowHours,
        ageHours,
        confirmedBy: [],
        resolvedBy: [],
      },
    };
  }

  // 6. Melewati jendela segar (<= 2x), belum ada Resolution Cues & belum ada sinyal baru -> PEMANTAUAN_LANJUTAN
  return {
    lifecycleStatus: "PEMANTAUAN_LANJUTAN",
    crossCheckMeta: {
      checkedAt,
      checkedSources: crossCheck.checkedSources,
      result: "UNCONFIRMED_STALE",
      summary: `Pemantauan lanjutan — melewati jendela segar ${freshnessWindowHours} jam (${ageHours} jam lalu) tanpa sinyal lanjutan baru maupun keterangan surut; menunggu konfirmasi relawan/koordinator.`,
      freshnessWindowHours,
      ageHours,
      confirmedBy: [],
      resolvedBy: [],
    },
  };
}

/**
 * Helper batch untuk memperkaya daftar `IncidentRecord` dengan `lifecycleStatus` dan `crossCheckMeta`.
 */
export function applyLifecycleToIncidents(
  incidents: readonly IncidentRecord[],
  signals: TrustedSignalsSnapshot,
  options: {
    nowMs?: number;
    overridesById?: ReadonlyMap<string, CoordinatorLifecycleOverride>;
  } = {}
): IncidentRecord[] {
  return incidents.map((inc) => {
    const outcome = evaluateIncidentLifecycle(inc, signals, {
      nowMs: options.nowMs,
      coordinatorOverride: options.overridesById?.get(inc.id) ?? null,
    });
    return {
      ...inc,
      lifecycleStatus: outcome.lifecycleStatus,
      crossCheckMeta: outcome.crossCheckMeta,
    };
  });
}
