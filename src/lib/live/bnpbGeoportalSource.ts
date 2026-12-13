import { createHash } from "node:crypto";
import { attachStructuredImpact } from "@/lib/live/impact/impactIncident";
import type { StructuredImpactItem } from "@/lib/live/impact/impactAssessment";
import {
  classifyHazardFromText,
  estimatePreliminaryLiveImpact,
  geocodeIndonesiaText,
  isCoordinatesInDiyBox,
  isCoordinatesInIndonesiaBox,
  makeIncidentCirclePolygon,
} from "@/lib/live/indonesiaGeocoder";
import {
  fetchSourceWithConditionalCache,
  type LiveSourceStatusEntry,
} from "@/lib/live/singleFlight";
import type {
  HazardType,
  IncidentRecord,
  IncidentRegionScope,
} from "@/lib/types/incident";

export const BNPB_GEOPORTAL_URL =
  "https://gis.bnpb.go.id/server/rest/services/thematic/Kejadian_Bencana/FeatureServer/0/query?where=1%3D1&outFields=*&orderByFields=OBJECTID+DESC&resultRecordCount=30&f=json";

const BNPB_TIMEOUT_MS = 6000;

interface RawBnpbFeature {
  attributes?: Record<string, unknown>;
  geometry?: {
    x?: number;
    y?: number;
  };
}

interface RawBnpbPayload {
  features?: RawBnpbFeature[];
}

function readStringAttr(
  attrs: Record<string, unknown>,
  keys: readonly string[]
): string {
  for (const key of keys) {
    const val = attrs[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
    const lowerKey = key.toLowerCase();
    for (const [k, v] of Object.entries(attrs)) {
      if (k.toLowerCase() === lowerKey && typeof v === "string" && v.trim().length > 0) {
        return v.trim();
      }
    }
  }
  return "";
}

function readNumberAttr(
  attrs: Record<string, unknown>,
  keys: readonly string[]
): number | null {
  for (const key of keys) {
    const lowerKey = key.toLowerCase();
    for (const [k, v] of Object.entries(attrs)) {
      if (k.toLowerCase() !== lowerKey) continue;
      if (typeof v === "number" && Number.isFinite(v)) {
        return Math.max(0, Math.round(v));
      }
      if (typeof v === "string" && v.trim().length > 0) {
        const parsed = Number(v.replace(/[^\d.-]/g, ""));
        if (Number.isFinite(parsed)) {
          return Math.max(0, Math.round(parsed));
        }
      }
    }
  }
  return null;
}

function parseBnpbEventTime(
  attrs: Record<string, unknown>,
  fallbackMs: number
): string {
  const raw =
    attrs.tanggal ??
    attrs.Tanggal ??
    attrs.tgl_kejadian ??
    attrs.TGL_KEJADIAN ??
    attrs.waktu_kejadian ??
    attrs.event_time;

  if (typeof raw === "number" && Number.isFinite(raw)) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    const d = new Date(ms);
    if (Number.isFinite(d.getTime())) {
      return d.toISOString();
    }
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    const parsed = Date.parse(raw.trim());
    if (Number.isFinite(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date(fallbackMs).toISOString();
}

/**
 * ANTI-BUG #1 BNPB:
 * Hanya mengekstrak tinggi air / genangan jika tertulis EKSPLISIT dengan satuan `cm`, `sentimeter`,
 * `m`, atau `meter` pada teks deskripsi/kronologis.
 * TIDAK PERNAH mengonversi atau mengalikan jumlah rumah terendam (submergedHouses * 10)!
 */
export function extractExplicitWaterLevelCm(text?: string | null): number | null {
  if (!text || text.trim().length === 0) return null;
  const normalized = text.toLowerCase();

  // Pastikan konteks berkaitan dengan tinggi genangan/air/tma/banjir, bukan panjang jalan atau jarak
  const waterContextRegex =
    /(?:tinggi(?:\s+air|\s+genangan|\s+muka\s+air)?|ketinggian(?:\s+air|\s+genangan)?|genangan(?:\s+air)?|tma|kedalaman(?:\s+air|\s+banjir)?|banjir(?:\s+setinggi)?|merendam[^\d]{0,30}setinggi|setinggi)\s*(?:mencapai|sekitar|hingga|kurang\s+lebih|±|~|:|\s)*(\d+(?:[.,]\d+)?)(?:\s*(?:-|s\.?\/?d\.?|hingga|sampai)\s*(\d+(?:[.,]\d+)?))?\s*(cm|sentimeter|meter|m)\b/i;

  const contextual = waterContextRegex.exec(normalized);
  if (contextual) {
    const valStr = contextual[2] ?? contextual[1];
    const unit = (contextual[3] ?? "").toLowerCase();
    const numeric = Number.parseFloat(valStr.replace(",", "."));
    if (Number.isFinite(numeric) && numeric > 0) {
      const cm =
        unit === "m" || unit === "meter"
          ? Math.round(numeric * 100)
          : Math.round(numeric);
      // Guard kewajaran fisik tinggi genangan: 5 cm s.d. 1500 cm (15 m)
      if (cm >= 5 && cm <= 1500) {
        return cm;
      }
    }
  }

  return null;
}

/**
 * ANTI-BUG #3: Memetakan jenis kejadian BNPB ke 12 HazardType MDIS secara akurat.
 * Karhutla TIDAK PERNAH dilabeli banjir/flood.
 */
export function mapBnpbJenisToHazard(
  jenisRaw: string,
  kronologis = ""
): HazardType {
  const lower = jenisRaw.toLowerCase().trim();
  if (
    lower.includes("karhutla") ||
    lower.includes("kebakaran hutan") ||
    lower.includes("kebakaran lahan")
  ) {
    return "karhutla";
  }
  if (lower.includes("banjir bandang")) return "banjir_bandang";
  if (lower.includes("lahar")) return "lahar_dingin";
  if (lower.includes("banjir") || lower.includes("rob")) return "banjir";
  if (lower.includes("longsor") || lower.includes("gerakan tanah")) {
    return "longsor";
  }
  if (lower.includes("tsunami")) return "tsunami";
  if (lower.includes("likuifaksi")) return "likuifaksi";
  if (lower.includes("gempa")) return "gempa";
  if (
    lower.includes("erupsi") ||
    lower.includes("gunung") ||
    lower.includes("letusan")
  ) {
    return "erupsi";
  }
  if (lower.includes("gelombang") || lower.includes("abrasi")) {
    return "gelombang_ekstrem";
  }
  if (lower.includes("kekeringan") || lower.includes("krisis air")) {
    return "kekeringan";
  }
  if (
    lower.includes("angin") ||
    lower.includes("puting beliung") ||
    lower.includes("cuaca ekstrem") ||
    lower.includes("badai")
  ) {
    return "cuaca_ekstrem";
  }
  return classifyHazardFromText(`${jenisRaw} ${kronologis}`);
}

export function parseBnpbGeoportalFeatures(
  payload: unknown,
  nowMs: number = Date.now()
): IncidentRecord[] {
  if (!payload || typeof payload !== "object") return [];
  const raw = payload as RawBnpbPayload;
  if (!Array.isArray(raw.features)) return [];

  const incidents: IncidentRecord[] = [];
  for (const feat of raw.features) {
    const attrs = feat.attributes;
    if (!attrs || typeof attrs !== "object") continue;

    const jenisRaw = readStringAttr(attrs, [
      "kejadian",
      "jenis_bencana",
      "bencana",
      "event",
      "n_bencana",
    ]);
    const provinsi = readStringAttr(attrs, [
      "provinsi",
      "nm_prov",
      "propinsi",
      "province",
    ]);
    const kabupaten = readStringAttr(attrs, [
      "kabupaten",
      "nm_kab",
      "kab_kota",
      "regency",
    ]);
    const kecamatan = readStringAttr(attrs, ["kecamatan", "nm_kec", "lokasi"]);
    const kronologis = readStringAttr(attrs, [
      "kronologis",
      "kronologi",
      "keterangan",
      "penyebab",
      "dampak",
      "summary",
    ]);

    if (!jenisRaw && !kabupaten && !provinsi) continue;

    const hazard = mapBnpbJenisToHazard(jenisRaw || kronologis, kronologis);
    const geoText = geocodeIndonesiaText(
      `${kecamatan} ${kabupaten} ${provinsi} ${kronologis}`,
      "NASIONAL"
    );

    const geomX = feat.geometry?.x;
    const geomY = feat.geometry?.y;
    const hasValidGeom =
      typeof geomX === "number" &&
      typeof geomY === "number" &&
      Number.isFinite(geomX) &&
      Number.isFinite(geomY) &&
      isCoordinatesInIndonesiaBox([geomX, geomY]);

    const coordinates: [number, number] = hasValidGeom
      ? [geomX, geomY]
      : geoText.coordinates;

    if (!isCoordinatesInIndonesiaBox(coordinates)) continue;

    const isDiy =
      (geoText.matched && geoText.region === "DIY") ||
      isCoordinatesInDiyBox(coordinates, false);
    const regionScope: IncidentRegionScope = isDiy ? "DIY" : "NASIONAL";

    // Pisahkan tegas rumah terendam, rumah rusak, dan tinggi genangan (ANTI-BUG #1)
    const submergedHouses = readNumberAttr(attrs, [
      "rumah_terendam",
      "rmh_terendam",
      "terendam",
      "submerged_houses",
    ]);
    const heavyDamaged =
      readNumberAttr(attrs, ["rumah_rusak_berat", "rb", "rusak_berat"]) ?? 0;
    const modDamaged =
      readNumberAttr(attrs, ["rumah_rusak_sedang", "rs", "rusak_sedang"]) ?? 0;
    const lightDamaged =
      readNumberAttr(attrs, ["rumah_rusak_ringan", "rr", "rusak_ringan"]) ?? 0;
    const totalDamagedRaw = readNumberAttr(attrs, ["rumah_rusak", "damaged_houses"]);
    const damagedHouses =
      totalDamagedRaw !== null
        ? totalDamagedRaw
        : heavyDamaged + modDamaged + lightDamaged;

    const waterLevelCm = extractExplicitWaterLevelCm(kronologis);

    const reportedAffected = readNumberAttr(attrs, [
      "terdampak",
      "menderita",
      "jiwa_terdampak",
      "affected",
    ]);
    const reportedDisplaced = readNumberAttr(attrs, [
      "mengungsi",
      "pengungsi",
      "displaced",
    ]);
    const casualties = readNumberAttr(attrs, ["meninggal", "korban_meninggal"]) ?? 0;

    const severity: "waspada" | "siaga" | "awas" =
      casualties > 0 ||
      heavyDamaged >= 20 ||
      (reportedDisplaced ?? 0) >= 500 ||
      (submergedHouses ?? 0) >= 500
        ? "awas"
        : (submergedHouses ?? 0) >= 50 ||
            damagedHouses >= 10 ||
            (reportedAffected ?? 0) >= 200
          ? "siaga"
          : "waspada";

    const radiusKm = isDiy ? 2.5 : 5.0;
    // N25-5: hanya angka yang tertulis pada atribut resmi (RESMI); tanpa rumus kepadatan bila atribut kosong.
    const areaKm2 = estimatePreliminaryLiveImpact(hazard, severity, radiusKm).areaKm2;

    const occurredAt = parseBnpbEventTime(attrs, nowMs);
    const objectId = String(attrs.OBJECTID ?? attrs.objectid ?? attrs.id ?? "");
    const digest = createHash("sha256")
      .update(
        `bnpb|${objectId}|${hazard}|${provinsi}|${kabupaten}|${occurredAt.slice(0, 10)}`
      )
      .digest("hex")
      .slice(0, 10);

    const placeLabel = [kabupaten, provinsi].filter(Boolean).join(", ") || "Indonesia";
    const jenisLabel = jenisRaw || hazard.replace(/_/g, " ").toUpperCase();
    const title = `BNPB: ${jenisLabel} — ${placeLabel}`;
    const officialStatus = `BNPB Geoportal (Resmi): ${jenisLabel} di ${placeLabel}`;

    const summaryParts = [
      kronologis || `Kejadian ${jenisLabel} tercatat di Geoportal BNPB untuk wilayah ${placeLabel}.`,
    ];
    if (submergedHouses !== null && submergedHouses > 0) {
      summaryParts.push(`Rumah terendam: ${submergedHouses} unit.`);
    }
    if (damagedHouses > 0) {
      summaryParts.push(`Rumah rusak: ${damagedHouses} unit.`);
    }
    if (waterLevelCm !== null) {
      summaryParts.push(`Tinggi genangan tercatat: ${waterLevelCm} cm.`);
    }

    const officialItems: StructuredImpactItem[] = [];
    const addOfficial = (field: StructuredImpactItem["field"], value: number | null | undefined): void => {
      if (typeof value === "number" && Number.isFinite(value) && value > 0) officialItems.push({ field, min: value, max: value });
    };
    addOfficial("jiwaTerdampak", reportedAffected);
    addOfficial("mengungsiJiwa", reportedDisplaced);
    addOfficial("meninggal", casualties);
    addOfficial("rumahTerendam", submergedHouses);
    addOfficial("rumahRusakBerat", heavyDamaged);
    addOfficial("rumahRusakSedang", modDamaged);
    addOfficial("rumahRusakRingan", lightDamaged);
    if (heavyDamaged + modDamaged + lightDamaged === 0) addOfficial("rumahRusak", damagedHouses);
    addOfficial("tinggiAirCm", waterLevelCm);

    const incident: IncidentRecord = {
      id: `live_bnpb_${digest}`,
      mode: "live",
      regionScope,
      title,
      hazard,
      severity,
      officialStatus,
      sourceType: "BNPB",
      authorityCode: "BNPB",
      sourceName: "BNPB Geoportal (Resmi)",
      sourceUrl: "https://gis.bnpb.go.id/",
      verificationStatus: "TERVERIFIKASI",
      trustTier: "TIER_1_OTORITAS",
      trustBadgeLabel: "Terverifikasi Otoritas",
      impactVerified: true,
      corroboratingSources: [
        {
          sourceName: "BNPB Geoportal (Resmi)",
          sourceType: "BNPB",
          sourceUrl: "https://gis.bnpb.go.id/",
          title,
          publishedAt: occurredAt,
          authority: "BNPB",
        },
      ],
      geoPrecision: geoText.matched
        ? geoText.geoPrecision
        : kabupaten
          ? "kabupaten"
          : provinsi
            ? "provinsi"
            : "nasional",
      provinceName:
        provinsi || (geoText.matched ? geoText.provinceName : "Indonesia (Nasional)"),
      localMention: kecamatan || kabupaten || undefined,
      occurredAt,
      coordinates,
      polygonGeoJson: makeIncidentCirclePolygon(coordinates, radiusKm),
      kabupatenCodes: geoText.matched ? geoText.kabupatenCodes : isDiy ? ["3404"] : ["ID"],
      kabupatenNames: kabupaten
        ? [kabupaten]
        : geoText.matched
          ? geoText.kabupatenNames
          : [placeLabel],
      kalurahanNames: kecamatan
        ? [kecamatan]
        : geoText.matched
          ? geoText.kalurahanNames
          : [kabupaten || placeLabel],
      kalurahanCount: Math.max(1, geoText.kalurahanNames.length),
      areaKm2,
      corridorKm: 0,
      affected: 0,
      affectedLow: 0,
      affectedHigh: 0,
      displaced: 0,
      vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
      damagedHouses,
      submergedHouses,
      waterLevelCm,
      summary: summaryParts.join(" "),
      estimationLabel:
        "Data resmi BNPB Geoportal ArcGIS; tinggi genangan hanya diisi jika tertulis eksplisit (cm/m).",
    };
    const withImpact = attachStructuredImpact(incident, officialItems, nowMs);
    // Kolom rumah/tinggi air bawaan atribut resmi dipertahankan apa adanya (termasuk 0 dan null).
    incidents.push({ ...withImpact, damagedHouses, submergedHouses, waterLevelCm });
  }

  return incidents;
}

export interface BnpbGeoportalSourceResult {
  status: "live" | "cached" | "offline";
  incidents: IncidentRecord[];
  sourceStatus: LiveSourceStatusEntry;
}

export async function fetchBnpbGeoportalIncidents(options: {
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  maxItems?: number;
} = {}): Promise<BnpbGeoportalSourceResult> {
  const now = (options.nowMs ?? (() => Date.now()))();
  const maxItems = options.maxItems ?? 15;

  const result = await fetchSourceWithConditionalCache<IncidentRecord[]>({
    sourceKey: "bnpb_geoportal",
    url: BNPB_GEOPORTAL_URL,
    headers: {
      accept: "application/json",
      "user-agent": "MDIS-MDMC/0.1 (BnpbGeoportalMonitor)",
    },
    timeoutMs: BNPB_TIMEOUT_MS,
    fetchFn: options.fetchFn,
    nowMs: () => now,
    parseResponse: async (res) => {
      const payload: unknown = await res.json();
      // N25-2 (H-2): ArcGIS menjawab kesalahan layanan dengan HTTP 200 + `{"error":{...}}`. Itu KEGAGALAN sumber,
      // bukan "tidak ada kejadian": dilempar agar status sumber menjadi offline, bukan live-kosong yang menipu.
      if (payload && typeof payload === "object" && "error" in payload && (payload as { error?: unknown }).error) {
        const detail = (payload as { error: { code?: unknown } }).error;
        const code = typeof detail === "object" && detail && "code" in detail ? String(detail.code) : "tidak diketahui";
        throw new Error(`Layanan ArcGIS BNPB menjawab galat (kode ${code})`);
      }
      return parseBnpbGeoportalFeatures(payload, now);
    },
  });

  if (!result.ok) {
    return {
      status: "offline",
      incidents: (result.value ?? []).slice(0, maxItems),
      sourceStatus: result.health,
    };
  }

  return {
    status: result.notModified ? "cached" : "live",
    incidents: (result.value ?? []).slice(0, maxItems),
    sourceStatus: result.health,
  };
}
