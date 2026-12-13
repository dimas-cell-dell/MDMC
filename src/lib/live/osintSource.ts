import { createHash } from "node:crypto";
import { desc } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { osintSignals, type OsintSignalRow } from "@/db/schema";
import {
  classifyHazardFromText,
  classifyIncidentRegionScope,
  geocodeIndonesiaText,
  makeIncidentCirclePolygon,
} from "@/lib/live/indonesiaGeocoder";
import { attachTextImpact } from "@/lib/live/impact/impactIncident";
import { UNVERIFIED_TIER3_ESTIMATION_LABEL } from "@/lib/live/newsScraper";
import type {
  HazardType,
  IncidentRecord,
  OsintPlatform,
  OsintVerificationState,
} from "@/lib/types/incident";

const OSINT_VERIFIED_ESTIMATION_LABEL =
  "TERKONFIRMASI KOORDINATOR (OSINT) — ESTIMASI AWAL PERLU KAJI CEPAT";

export interface CreateOsintSignalInput {
  platform: OsintPlatform;
  postUrl?: string;
  title: string;
  summary: string;
  locationText: string;
  hazardType?: HazardType;
  lat?: number;
  lng?: number;
  osintStatus?: OsintVerificationState;
  actorRole?: string;
}

function safeJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map((v) => String(v)) : [];
  } catch {
    return [];
  }
}

export function mapOsintRowToIncident(row: OsintSignalRow): IncidentRecord {
  const hazard = (row.hazardType as HazardType) || "banjir";
  const osintStatus =
    row.osintStatus === "TERVERIFIKASI" || row.osintStatus === "HOAKS"
      ? row.osintStatus
      : "BELUM_DIVERIFIKASI";
  const platform = (row.platform as OsintPlatform) || "X/Twitter";
  const coordinates: [number, number] = [row.lng, row.lat];
  const radiusKm = 1.3;
  const severity: "waspada" | "siaga" | "awas" =
    osintStatus === "HOAKS" ? "waspada" : "siaga";
  const isVerified = osintStatus === "TERVERIFIKASI";
  const kabCodes = safeJsonArray(row.kabupatenCodesJson);
  const kabNames = safeJsonArray(row.kabupatenNamesJson);
  const kalNames = safeJsonArray(row.kalurahanNamesJson);

  const resolvedKabCodes = kabCodes.length > 0 ? kabCodes : ["3471"];
  const resolvedKabNames = kabNames.length > 0 ? kabNames : ["Kota Yogyakarta"];
  const regionScope = classifyIncidentRegionScope({
    coordinates,
    kabupatenCodes: resolvedKabCodes,
    kabupatenNames: resolvedKabNames,
    title: row.title,
    summary: `${row.locationText} ${row.summary}`,
  });

  const trustTier = isVerified
    ? ("TIER_2_TERKONFIRMASI" as const)
    : ("TIER_3_PERLU_VERIFIKASI" as const);
  const trustBadgeLabel = isVerified
    ? "Terkonfirmasi Koordinator MDMC"
    : "Sinyal Awal · Perlu Verifikasi Relawan";

  const record: IncidentRecord = {
    id: row.id,
    mode: "live",
    regionScope,
    title: row.title,
    hazard,
    severity,
    officialStatus: null,
    sourceType: "OSINT",
    authorityCode: "OSINT",
    sourceName: `OSINT · ${platform}`,
    sourceUrl: row.postUrl ?? undefined,
    verificationStatus: isVerified ? "TERVERIFIKASI" : "PERLU_VERIFIKASI",
    trustTier,
    trustBadgeLabel,
    lifecycleStatus: isVerified ? "AKTIF_TERKONFIRMASI" : "PERLU_VERIFIKASI",
    impactVerified: isVerified,
    corroboratingSources: [
      {
        sourceName: `OSINT · ${platform}`,
        sourceType: "OSINT",
        sourceUrl: row.postUrl ?? undefined,
        title: row.title,
        publishedAt: row.createdAt,
        authority: "OSINT",
      },
    ],
    geoPrecision: kalNames.length > 0 ? "kalurahan" : "kabupaten",
    provinceName:
      regionScope === "DIY"
        ? "Daerah Istimewa Yogyakarta"
        : resolvedKabNames[0] ?? "Indonesia (Nasional)",
    occurredAt: row.createdAt,
    coordinates,
    polygonGeoJson: makeIncidentCirclePolygon(coordinates, radiusKm),
    kabupatenCodes: resolvedKabCodes,
    kabupatenNames: resolvedKabNames,
    kalurahanNames: kalNames.length > 0 ? kalNames : [row.locationText],
    kalurahanCount: Math.max(1, kalNames.length),
    areaKm2: 0,
    corridorKm: 0,
    affected: 0,
    affectedLow: 0,
    affectedHigh: 0,
    displaced: 0,
    vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
    summary: row.summary,
    estimationLabel: isVerified
      ? OSINT_VERIFIED_ESTIMATION_LABEL
      : UNVERIFIED_TIER3_ESTIMATION_LABEL,
    osintMeta: {
      platform,
      osintStatus,
    },
  };
  // N25-5: angka dari unggahan OSINT hanya dilaporkan apa adanya (DILAPORKAN, keyakinan rendah); tidak ada estimasi kepadatan.
  return attachTextImpact(
    record,
    { tier: isVerified ? "TERVERIFIKASI" : "MEDIA", text: `${row.title}. ${row.summary}`, reliability: isVerified ? 0.8 : 0.5 },
    Date.parse(row.createdAt) || 0
  );
}

export async function createOsintSignal(
  db: MdisDb,
  input: CreateOsintSignalInput
): Promise<IncidentRecord> {
  const combined = `${input.locationText} ${input.title} ${input.summary}`;
  const geo = geocodeIndonesiaText(combined);
  const hazard = input.hazardType ?? classifyHazardFromText(combined);
  const lat =
    typeof input.lat === "number" && Number.isFinite(input.lat)
      ? input.lat
      : geo.coordinates[1];
  const lng =
    typeof input.lng === "number" && Number.isFinite(input.lng)
      ? input.lng
      : geo.coordinates[0];
  const createdAt = new Date().toISOString();
  const digest = createHash("sha256")
    .update(`${createdAt}|${input.platform}|${input.title}|${input.locationText}`)
    .digest("hex")
    .slice(0, 12);
  const id = `live_osint_${digest}`;

  const inserted = await db
    .insert(osintSignals)
    .values({
      id,
      platform: input.platform,
      postUrl: input.postUrl?.trim() || null,
      title: input.title.trim(),
      summary: input.summary.trim(),
      locationText: input.locationText.trim(),
      hazardType: hazard,
      lat,
      lng,
      kabupatenCodesJson: JSON.stringify(geo.kabupatenCodes),
      kabupatenNamesJson: JSON.stringify(geo.kabupatenNames),
      kalurahanNamesJson: JSON.stringify(geo.kalurahanNames),
      osintStatus: input.osintStatus ?? "BELUM_DIVERIFIKASI",
      actorRole: input.actorRole ?? "operator_diy",
      createdAt,
      mode: "live",
    })
    .returning();

  return mapOsintRowToIncident(inserted[0]);
}

export async function listOsintIncidents(db: MdisDb): Promise<IncidentRecord[]> {
  const rows = await db
    .select()
    .from(osintSignals)
    .orderBy(desc(osintSignals.createdAt));

  return rows.map(mapOsintRowToIncident);
}
