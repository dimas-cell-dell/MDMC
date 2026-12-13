/**
 * N25-10 - inti MURNI impor laporan resmi: tipe baris tersimpan, label sumber, pencocokan ke insiden yang ada (klaster
 * kejadian N25-2), pembuatan insiden baru dari baris yang disahkan, dan penerapan baris DISAHKAN sebagai bidang `RESMI`.
 *
 * Penting (AGENTS.md §4.1): angka dampak dari laporan resmi yang diinput MANUAL oleh manusia berwenang adalah data dampak
 * berbasis `RESMI`, BUKAN Status Resmi (Tingkat Siaga/status BMKG-PVMBG-BNPB-BPBD). `officialStatus` insiden tidak pernah
 * diisi/diubah modul ini. Ini bukan umpan otomatis (BNPB menolak klien otomatis; tidak dielakkan).
 */
import { createHash } from "node:crypto";
import { applyImpactAssessment, impactOptions } from "@/lib/live/impact/impactIncident";
import {
  buildImpactAssessment,
  mergeImpactAssessments,
  type ImpactSourceInput,
  type StructuredImpactItem,
} from "@/lib/live/impact/impactAssessment";
import type { ImpactField } from "@/lib/live/impact/impactTypes";
import { makeIncidentCirclePolygon } from "@/lib/live/indonesiaGeocoder";
import { findRegencyMentions } from "@/lib/live/regencyGazetteer";
import type { IncidentRecord } from "@/lib/types/incident";
import {
  OFFICIAL_MANUAL_NOTICE,
  OFFICIAL_RATIFY_BANNER,
  type OfficialImportRow,
  type OfficialRowStatus,
} from "@/lib/live/officialImport/officialImportTypes";

export { OFFICIAL_MANUAL_NOTICE, OFFICIAL_RATIFY_BANNER };
export type { OfficialImportRow, OfficialRowStatus };

/** Jendela pencocokan waktu baris laporan ke insiden (laporan penanganan bersifat kumulatif beberapa hari). */
export const OFFICIAL_MATCH_WINDOW_MS = 7 * 24 * 3_600_000;

export function officialSourceLabel(publisher: string | null | undefined): string {
  const text = (publisher ?? "").trim();
  if (/^BPBD\b/i.test(text) && text.length > 4) return `${text} (diinput manual)`;
  return "BNPB (diinput manual)";
}

/** Waktu-berlaku angka: tanggal dokumen (tengah hari UTC) bila ada, selain itu waktu impor. */
export function officialRowAsOf(row: Pick<OfficialImportRow, "docDate" | "createdAt">): string {
  return row.docDate && /^\d{4}-\d{2}-\d{2}$/.test(row.docDate) ? `${row.docDate}T12:00:00.000Z` : row.createdAt;
}

export function structuredItemsOf(row: Pick<OfficialImportRow, "values" | "regency">): StructuredImpactItem[] {
  return (Object.entries(row.values) as Array<[ImpactField, number | undefined]>)
    .filter((entry): entry is [ImpactField, number] => typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] > 0)
    .map(([field, value]) => ({
      field,
      min: value,
      max: value,
      scope: row.regency,
      phase: "TAK_DIKETAHUI" as const,
      span: `Laporan resmi ${row.regency}: ${field} ${value}`,
    }));
}

function sourceInputOf(row: OfficialImportRow): ImpactSourceInput | null {
  const structured = structuredItemsOf(row);
  if (structured.length === 0) return null;
  return {
    sourceId: `impor:${row.id}`,
    sourceName: row.sourceLabel,
    tier: "RESMI",
    publishedAt: officialRowAsOf(row),
    structured,
  };
}

/**
 * Menempelkan baris DISAHKAN sebagai kandidat `RESMI` pada penilaian insiden (fusi tunggal yang sama). Baris bukan DISAHKAN
 * atau tanpa angka tidak mengubah apa pun (objek yang sama dikembalikan).
 */
export function applyOfficialRowsToIncident(
  incident: IncidentRecord,
  rows: readonly OfficialImportRow[],
  nowMs: number
): IncidentRecord {
  const sources = rows
    .filter((row) => row.status === "DISAHKAN")
    .map(sourceInputOf)
    .filter((source): source is ImpactSourceInput => source !== null);
  if (sources.length === 0) return incident;
  const options = impactOptions(incident, nowMs);
  const built = buildImpactAssessment(sources, options);
  return applyImpactAssessment(incident, mergeImpactAssessments([incident.impactAssessment, built], options));
}

// ---- pencocokan ---------------------------------------------------------------------------------------------------------

export interface MatchCandidate {
  id: string;
  hazard: string;
  regency: string;
  province: string;
  eventTime: string;
}

function hazardFamily(hazard: string): string {
  return hazard === "banjir_bandang" ? "banjir" : hazard;
}

/** Kode kabupaten/kota (BPS) dari teks wilayah, atau kunci teks ternormalisasi bila tak ada di gazetteer. */
export function regencyKeyOf(text: string, province?: string | null): string {
  const mention = findRegencyMentions(text, province ?? undefined)[0];
  if (mention) return `kode:${mention.regency.kode}`;
  return `teks:${text.toLowerCase().replace(/\b(kabupaten|kab\.?|kota)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim()}`;
}

/**
 * Insiden terkait: wilayah sama (kode kabupaten/kota), keluarga bahaya sama, selisih waktu <= 7 hari; yang terdekat waktunya
 * menang (seri: id terkecil). Tanpa kandidat yang cocok => null (pemanggil membuat insiden baru).
 */
export function matchIncidentForOfficialRow(
  row: Pick<OfficialImportRow, "hazard" | "hazards" | "regency" | "province" | "docDate" | "createdAt">,
  candidates: readonly MatchCandidate[]
): string | null {
  const hazards = new Set<string>([...(row.hazard ? [row.hazard] : []), ...row.hazards].map(hazardFamily));
  if (hazards.size === 0) return null;
  const wanted = regencyKeyOf(row.regency, row.province);
  const target = Date.parse(officialRowAsOf(row));
  let best: { id: string; delta: number } | null = null;
  for (const candidate of candidates) {
    if (!hazards.has(hazardFamily(candidate.hazard))) continue;
    if (regencyKeyOf(candidate.regency, candidate.province) !== wanted) continue;
    const delta = Math.abs((Date.parse(candidate.eventTime) || 0) - target);
    if (delta > OFFICIAL_MATCH_WINDOW_MS) continue;
    if (!best || delta < best.delta || (delta === best.delta && candidate.id < best.id)) best = { id: candidate.id, delta };
  }
  return best?.id ?? null;
}

// ---- insiden baru ---------------------------------------------------------------------------------------------------------

export function officialIncidentId(row: Pick<OfficialImportRow, "regency" | "province" | "hazard" | "docDate" | "createdAt">): string {
  const key = `${regencyKeyOf(row.regency, row.province)}|${hazardFamily(row.hazard || "x")}|${row.docDate ?? row.createdAt.slice(0, 10)}`;
  return `live_impor_${createHash("sha256").update(key).digest("hex").slice(0, 14)}`;
}

export type BuildIncidentResult = { ok: true; incident: IncidentRecord } | { ok: false; code: string; error: string };

/**
 * Insiden Live baru dari baris yang disahkan tanpa insiden cocok. Koordinat = ibu kota kabupaten/kota dari gazetteer
 * (presisi kabupaten; tidak mengarang titik). `officialStatus` selalu null; sumber `BNPB (diinput manual)`.
 */
export function buildIncidentFromOfficialRow(row: OfficialImportRow): BuildIncidentResult {
  if (!row.hazard) {
    return { ok: false, code: "BAHAYA_TIDAK_DIKENALI", error: "Jenis kejadian belum dikenali; pilih jenis bahaya sebelum mengesahkan." };
  }
  const mention = findRegencyMentions(row.regency, row.province ?? undefined)[0];
  if (!mention) {
    return {
      ok: false,
      code: "WILAYAH_TIDAK_DIKENALI",
      error: `Wilayah "${row.regency}" tidak dikenali pada gazetteer dan tidak ada insiden yang cocok; koreksi nama kabupaten/kota atau tolak baris ini.`,
    };
  }
  const regency = mention.regency;
  const coordinates: [number, number] = [regency.lng, regency.lat];
  const occurredAt = officialRowAsOf(row);
  const label = `${row.hazard.replace(/_/g, " ")} ${regency.nama}`;
  const incident: IncidentRecord = {
    id: officialIncidentId(row),
    mode: "live",
    regionScope: "NASIONAL",
    title: `Laporan resmi (diinput manual): ${label}`,
    hazard: row.hazard,
    severity: "waspada",
    officialStatus: null,
    sourceType: "BNPB",
    authorityCode: "BNPB",
    sourceName: row.sourceLabel,
    verificationStatus: "TERVERIFIKASI",
    trustTier: "TIER_2_TERKONFIRMASI",
    trustBadgeLabel: "Laporan resmi diinput manual · disahkan manusia",
    impactVerified: true,
    geoPrecision: "kabupaten",
    provinceName: regency.provinsi,
    occurredAt,
    coordinates,
    polygonGeoJson: makeIncidentCirclePolygon(coordinates, 5),
    kabupatenCodes: [regency.kode],
    kabupatenNames: [regency.nama],
    kalurahanNames: [],
    kalurahanCount: 0,
    areaKm2: 1,
    corridorKm: 0,
    affected: 0,
    affectedLow: 0,
    affectedHigh: 0,
    displaced: 0,
    vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
    summary: `Insiden dibuat dari laporan resmi yang diinput manual oleh manusia berwenang (${row.sourceLabel}); bukan umpan otomatis.`,
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
  };
  return { ok: true, incident };
}
