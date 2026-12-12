import { createHash } from "node:crypto";
import type { Feature, Polygon } from "geojson";
import { PVMBG_VOLCANO_CATALOG } from "@/lib/constants/volcanoes";
import {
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
  IncidentRecord,
  IncidentRegionScope,
  VaacAdvisoryMeta,
  VaacPolygonSet,
} from "@/lib/types/incident";

/**
 * Endpoint resmi live Darwin VAAC (Australian Bureau of Meteorology).
 * Menerima POST `page=volcanic-ash-darwin&javascript=1` dan mengembalikan JSON
 * berisi seluruh buletin ICAO aktif 24 jam terakhir beserta poligon OBS/+6/+12/+18 HR & grafik PNG.
 */
export const DARWIN_VAAC_FEED_URL =
  "https://www.bom.gov.au/aviation/php/process.php";

export const DARWIN_VAAC_PUBLIC_PAGE_URL =
  "https://www.bom.gov.au/aviation/volcanic-ash/darwin-va-advisory.shtml";

const VAAC_TIMEOUT_MS = 7000;

export interface DarwinVaacAdvisoryRecord {
  id: string;
  advisoryNumber: string;
  volcanoName: string;
  provinceName: string;
  regionScope: IncidentRegionScope;
  coordinates: [number, number];
  flightLevel: string;
  movementText?: string;
  graphicUrl?: string;
  issuedAt: string;
  noVaExpected: boolean;
  terminated: boolean;
  lifecycleStatus: "AKTIF_TERKONFIRMASI" | "SELESAI_ARSIP";
  rawIcaoText: string;
  polygons: VaacPolygonSet;
  sourceUrl: string;
}

interface RawVaacAdvisoryInput {
  id?: string;
  advisoryNumber?: string;
  advisory_number?: string;
  volcanoName?: string;
  volcano?: string;
  name?: string;
  graphic?: string;
  isBackup?: boolean;
  issuedAt?: string;
  dtg?: string;
  lat?: number;
  lng?: number;
  lon?: number;
  flightLevel?: string;
  flight_level?: string;
  noVaExpected?: boolean;
  no_va_expected?: boolean;
  terminated?: boolean;
  status?: string;
  rawText?: string;
  rawIcaoText?: string;
  text?: string;
  sourceUrl?: string;
  observedPolygon?: Array<[number, number]>;
  forecast6hPolygon?: Array<[number, number]>;
  forecast12hPolygon?: Array<[number, number]>;
  forecast18hPolygon?: Array<[number, number]>;
  polygons?: {
    observed?: Array<[number, number]>;
    forecast6h?: Array<[number, number]>;
    forecast12h?: Array<[number, number]>;
    forecast18h?: Array<[number, number]>;
  };
}

function stripHtmlToIcaoText(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function cleanVolcanoDisplayName(rawName: string): string {
  const withoutId = rawName
    .replace(/\b\d{5,7}\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!withoutId) return "";
  const norm = withoutId.toLowerCase().replace(/^gunung\s+/i, "").trim();
  const catalogMatch = PVMBG_VOLCANO_CATALOG.find((v) => {
    const cNorm = v.name.toLowerCase().replace(/^gunung\s+/i, "").trim();
    return cNorm === norm || cNorm.includes(norm) || norm.includes(cNorm);
  });
  if (catalogMatch) return catalogMatch.name;
  const titled = withoutId
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
  return titled.startsWith("Gunung ") ? titled : `Gunung ${titled}`;
}

function parseIcaoDtgIso(rawText: string): string | null {
  const m = /\bDTG:\s*(\d{4})(\d{2})(\d{2})\/(\d{2})(\d{2})Z\b/i.exec(rawText);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00.000Z`;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

function parseIcaoPsnCoords(rawText: string): [number, number] | null {
  const m = /\bPSN:\s*([NS])(\d{2})(\d{2})\s+([EW])(\d{3})(\d{2})\b/i.exec(rawText);
  if (!m) return null;
  const latDeg = Number(m[2]) + Number(m[3]) / 60;
  const lngDeg = Number(m[5]) + Number(m[6]) / 60;
  const lat = m[1].toUpperCase() === "S" ? -latDeg : latDeg;
  const lng = m[4].toUpperCase() === "W" ? -lngDeg : lngDeg;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return [Number(lng.toFixed(4)), Number(lat.toFixed(4))];
}

function extractIcaoSection(rawText: string, startRegex: RegExp): string {
  const match = startRegex.exec(rawText);
  if (!match || match.index === undefined) return "";
  const after = rawText.slice(match.index + match[0].length);
  const stopMatch =
    /\n\s*(?:OBS VA CLD|EST VA CLD|FCST VA CLD \+6\s*HR|FCST VA CLD \+12\s*HR|FCST VA CLD \+18\s*HR|RMK|NXT ADVISORY|AVIATION COLOUR CODE)\s*:/i.exec(
      after
    );
  const section = stopMatch ? after.slice(0, stopMatch.index) : after;
  return section.replace(/\n+/g, " ").replace(/\s+/g, " ").trim();
}

function closeRing(coords: Array<[number, number]>): Array<[number, number]> | null {
  const valid = coords.filter(
    (pt) =>
      Array.isArray(pt) &&
      pt.length >= 2 &&
      Number.isFinite(pt[0]) &&
      Number.isFinite(pt[1])
  );
  if (valid.length < 3) return null;
  const ring = valid.map(([lng, lat]) => [lng, lat] as [number, number]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }
  return ring;
}

function buildPolygonFeature(
  coords: Array<[number, number]> | undefined,
  layerRole: "observed" | "forecast6h" | "forecast12h" | "forecast18h",
  volcanoName: string,
  flightLevel: string,
  movementText?: string
): Feature<Polygon> | null {
  if (!coords || coords.length < 3) return null;
  const ring = closeRing(coords);
  if (!ring) return null;
  return {
    type: "Feature",
    properties: {
      layerRole,
      volcanoName,
      flightLevel,
      movementText: movementText ?? "",
    },
    geometry: {
      type: "Polygon",
      coordinates: [ring],
    },
  };
}

/**
 * Mengurai koordinat format ICAO VAAC (mis. `S0802 E11303 - S0813 E11301`) ke `[lng, lat][]`.
 * Mendukung koordinat terpotong baris baru (`N0101\nE12729`).
 */
export function parseIcaoPolygonCoords(text: string): Array<[number, number]> {
  const normalized = text.replace(/\s+/g, " ");
  const regex = /\b([NS])(\d{2})(\d{2})\s+([EW])(\d{3})(\d{2})\b/gi;
  const coords: Array<[number, number]> = [];
  let match: RegExpExecArray | null = regex.exec(normalized);
  while (match !== null) {
    const latDeg = Number(match[2]) + Number(match[3]) / 60;
    const lngDeg = Number(match[5]) + Number(match[6]) / 60;
    const lat = match[1].toUpperCase() === "S" ? -latDeg : latDeg;
    const lng = match[4].toUpperCase() === "W" ? -lngDeg : lngDeg;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      coords.push([Number(lng.toFixed(4)), Number(lat.toFixed(4))]);
    }
    match = regex.exec(normalized);
  }
  return coords;
}

/**
 * ANTI-BUG #2 DARWIN VAAC:
 * Mendeteksi buletin berakhir (`ADVISORY TERMINATED`, `NO VA EXP`, `noVaExpected === true`)
 * agar tidak pernah tampil sebagai pin darurat kritis aktif.
 */
export function isVaacAdvisoryTerminated(
  rawText: string,
  explicitNoVa?: boolean,
  explicitTerminated?: boolean,
  statusField?: string
): { terminated: boolean; noVaExpected: boolean } {
  const upper = `${rawText} ${statusField ?? ""}`.toUpperCase();
  const hasTerminatedText =
    /\bADVISORY\s+TERMINATED\b/.test(upper) ||
    /\bVA\s+ADVISORY\s+ENDED\b/.test(upper) ||
    /\bTERMINATED\b/.test(upper);
  const hasNoVaText =
    /\bNO\s+VA\s+EXP(?:ECTED)?\b/.test(upper) ||
    /\bNO\s+VOLCANIC\s+ASH\s+EXPECTED\b/.test(upper) ||
    /\bASH\s+DISSIPATED\b/.test(upper);

  const noVaExpected = Boolean(explicitNoVa) || hasNoVaText;
  const terminated = Boolean(explicitTerminated) || hasTerminatedText || noVaExpected;
  return { terminated, noVaExpected };
}

export interface DarwinVaacParsedResult {
  advisories: DarwinVaacAdvisoryRecord[];
  incidents: IncidentRecord[];
}

function extractRawVaacList(payload: unknown): RawVaacAdvisoryInput[] {
  if (Array.isArray(payload)) {
    return payload as RawVaacAdvisoryInput[];
  }
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as { advisories?: unknown };
  if (Array.isArray(obj.advisories)) {
    return obj.advisories as RawVaacAdvisoryInput[];
  }
  if (obj.advisories && typeof obj.advisories === "object") {
    return Object.values(obj.advisories as Record<string, RawVaacAdvisoryInput>);
  }
  return [];
}

export function parseDarwinVaacPayload(
  payload: unknown,
  nowMs: number = Date.now()
): DarwinVaacParsedResult {
  const rawItems = extractRawVaacList(payload);

  const advisories: DarwinVaacAdvisoryRecord[] = [];
  const incidents: IncidentRecord[] = [];

  for (const item of rawItems) {
    if (!item || typeof item !== "object") continue;
    const rawText = stripHtmlToIcaoText(
      String(item.rawText ?? item.rawIcaoText ?? item.text ?? "")
    );

    const icaoVolcanoMatch = /\bVOLCANO:\s*([^\n]+)/i.exec(rawText);
    const rawVolcanoName = String(
      item.volcanoName ??
        item.volcano ??
        item.name ??
        icaoVolcanoMatch?.[1] ??
        ""
    ).trim();
    if (!rawVolcanoName && !rawText) continue;

    // Saring bila buletin eksplisit berada di luar Indonesia (mis. Papua New Guinea / Philippines)
    const areaMatch = /\bAREA:\s*([^\n]+)/i.exec(rawText);
    if (
      areaMatch &&
      !/indonesia|java|sumatra|sulawesi|halmahera|lesser sunda|maluku|bali|sangihe/i.test(
        areaMatch[1]
      )
    ) {
      continue;
    }

    const volcanoName =
      cleanVolcanoDisplayName(rawVolcanoName) || "Gunung Api Indonesia";

    const icaoAdvNrMatch = /\bADVISORY\s+NR:\s*([^\n]+)/i.exec(rawText);
    const advisoryNumber = String(
      item.advisoryNumber ??
        item.advisory_number ??
        icaoAdvNrMatch?.[1] ??
        "VAAC-N/A"
    ).trim();

    const obsSection = extractIcaoSection(rawText, /\b(?:OBS|EST)\s+VA\s+CLD:\s*/i);
    const fcst6Section = extractIcaoSection(
      rawText,
      /\bFCST\s+VA\s+CLD\s+\+6\s*HR:\s*/i
    );
    const fcst12Section = extractIcaoSection(
      rawText,
      /\bFCST\s+VA\s+CLD\s+\+12\s*HR:\s*/i
    );
    const fcst18Section = extractIcaoSection(
      rawText,
      /\bFCST\s+VA\s+CLD\s+\+18\s*HR:\s*/i
    );

    const flMatch = /\b((?:SFC\/)?FL\d{3}(?:\/FL\d{3})?)\b/i.exec(
      `${obsSection} ${rawText}`
    );
    const flightLevel = String(
      item.flightLevel ?? item.flight_level ?? flMatch?.[1] ?? "SFC/FL150"
    ).trim();

    const movMatch = /\bMOV\s+([NESW]{1,3}\s+\d+\s*KT)\b/i.exec(
      `${obsSection} ${rawText}`
    );
    const movementText = movMatch ? `MOV ${movMatch[1].toUpperCase()}` : undefined;

    const issuedAtRaw = String(item.issuedAt ?? item.dtg ?? "").trim();
    const icaoIssued = parseIcaoDtgIso(rawText);
    const issuedAt =
      issuedAtRaw && Number.isFinite(Date.parse(issuedAtRaw))
        ? new Date(issuedAtRaw).toISOString()
        : icaoIssued ?? new Date(nowMs).toISOString();

    const catalogMatch = PVMBG_VOLCANO_CATALOG.find((v) => {
      const a = v.name.toLowerCase().replace(/^gunung\s+/i, "").trim();
      const b = volcanoName.toLowerCase().replace(/^gunung\s+/i, "").trim();
      return a === b || a.includes(b) || b.includes(a);
    });

    const geo = geocodeIndonesiaText(
      `${volcanoName} ${catalogMatch?.provinceName ?? ""} ${rawText}`,
      "NASIONAL"
    );
    const latVal = item.lat;
    const lngVal = item.lng ?? item.lon;
    const psnCoords = parseIcaoPsnCoords(rawText);
    const coordinates: [number, number] =
      typeof latVal === "number" &&
      typeof lngVal === "number" &&
      Number.isFinite(latVal) &&
      Number.isFinite(lngVal)
        ? [lngVal, latVal]
        : psnCoords ?? catalogMatch?.coordinates ?? geo.coordinates;

    // Filter hanya gunung api di wilayah Indonesia
    if (!isCoordinatesInIndonesiaBox(coordinates)) continue;

    const termination = isVaacAdvisoryTerminated(
      rawText,
      item.noVaExpected ?? item.no_va_expected,
      item.terminated,
      item.status
    );

    const obsRawCoords =
      item.observedPolygon ??
      item.polygons?.observed ??
      (!termination.terminated
        ? obsSection
          ? parseIcaoPolygonCoords(obsSection)
          : parseIcaoPolygonCoords(rawText)
        : undefined);

    const fcst6RawCoords =
      item.forecast6hPolygon ??
      item.polygons?.forecast6h ??
      (!termination.terminated && fcst6Section
        ? parseIcaoPolygonCoords(fcst6Section)
        : undefined);

    const fcst12RawCoords =
      item.forecast12hPolygon ??
      item.polygons?.forecast12h ??
      (!termination.terminated && fcst12Section
        ? parseIcaoPolygonCoords(fcst12Section)
        : undefined);

    const fcst18RawCoords =
      item.forecast18hPolygon ??
      item.polygons?.forecast18h ??
      (!termination.terminated && fcst18Section
        ? parseIcaoPolygonCoords(fcst18Section)
        : undefined);

    const polygons: VaacPolygonSet = termination.terminated
      ? {
          observed: null,
          forecast6h: null,
          forecast12h: null,
          forecast18h: null,
        }
      : {
          observed: buildPolygonFeature(
            obsRawCoords,
            "observed",
            volcanoName,
            flightLevel,
            movementText
          ),
          forecast6h: buildPolygonFeature(
            fcst6RawCoords,
            "forecast6h",
            volcanoName,
            flightLevel,
            movementText
          ),
          forecast12h: buildPolygonFeature(
            fcst12RawCoords,
            "forecast12h",
            volcanoName,
            flightLevel,
            movementText
          ),
          forecast18h: buildPolygonFeature(
            fcst18RawCoords,
            "forecast18h",
            volcanoName,
            flightLevel,
            movementText
          ),
        };

    const hasAnyPolygon = Boolean(
      polygons.observed ||
        polygons.forecast6h ||
        polygons.forecast12h ||
        polygons.forecast18h
    );

    const isEnded =
      termination.terminated || termination.noVaExpected || !hasAnyPolygon;
    const lifecycleStatus: "AKTIF_TERKONFIRMASI" | "SELESAI_ARSIP" = isEnded
      ? "SELESAI_ARSIP"
      : "AKTIF_TERKONFIRMASI";

    const isDiy =
      catalogMatch?.regionScope === "DIY" ||
      (geo.matched && geo.region === "DIY") ||
      isCoordinatesInDiyBox(coordinates, false);
    const regionScope: IncidentRegionScope = isDiy ? "DIY" : "NASIONAL";
    const provinceName =
      catalogMatch?.provinceName ??
      (geo.matched
        ? geo.provinceName
        : isDiy
          ? "Daerah Istimewa Yogyakarta"
          : "Indonesia (Nasional)");

    const digest = createHash("sha256")
      .update(`vaac|${advisoryNumber}|${volcanoName}|${issuedAt}`)
      .digest("hex")
      .slice(0, 10);
    const id = `live_vaac_${digest}`;
    const sourceUrl = item.sourceUrl || DARWIN_VAAC_PUBLIC_PAGE_URL;
    const graphicUrl = item.graphic
      ? `https://www.bom.gov.au/fwo/${item.graphic.replace(/^\/+/, "")}`
      : undefined;

    advisories.push({
      id,
      advisoryNumber,
      volcanoName,
      provinceName,
      regionScope,
      coordinates,
      flightLevel,
      movementText,
      graphicUrl,
      issuedAt,
      noVaExpected: termination.noVaExpected || !hasAnyPolygon,
      terminated: isEnded,
      lifecycleStatus,
      rawIcaoText: rawText || `VA ADVISORY ${advisoryNumber} — ${volcanoName}`,
      polygons,
      sourceUrl,
    });

    const vaacMeta: VaacAdvisoryMeta = {
      advisoryNumber,
      volcanoName,
      flightLevel,
      movementText,
      graphicUrl,
      issuedAt,
      noVaExpected: termination.noVaExpected || !hasAnyPolygon,
      terminated: isEnded,
      rawIcaoText: rawText || `VA ADVISORY ${advisoryNumber} — ${volcanoName}`,
      polygons,
    };

    const severity: "waspada" | "siaga" | "awas" = isEnded
      ? "waspada"
      : /FL2\d\d|FL3\d\d|FL4\d\d/i.test(flightLevel)
        ? "awas"
        : "siaga";

    const est = isEnded
      ? {
          areaKm2: 0,
          affected: 0,
          affectedLow: 0,
          affectedHigh: 0,
          displaced: 0,
          vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
        }
      : estimatePreliminaryLiveImpact("erupsi", severity, 8);

    const movSuffix = movementText ? ` · ${movementText}` : "";
    const title = isEnded
      ? `Darwin VAAC (Berakhir): Abu Vulkanik ${volcanoName} — ${advisoryNumber}`
      : `Sebaran Abu Vulkanik ${volcanoName} (${flightLevel}${movSuffix})`;

    incidents.push({
      id,
      mode: "live",
      regionScope,
      title,
      hazard: "erupsi",
      severity,
      officialStatus: isEnded
        ? `Darwin VAAC (Resmi): ADVISORY TERMINATED / NO VA EXP — ${volcanoName} (${advisoryNumber})`
        : `Darwin VAAC (Resmi): Sebaran Abu Vulkanik ${volcanoName} (${flightLevel}${movSuffix}, ${advisoryNumber})`,
      sourceType: "VAAC",
      authorityCode: "VAAC",
      sourceName: "Darwin VAAC / BoM (Resmi)",
      sourceUrl,
      verificationStatus: "TERVERIFIKASI",
      trustTier: "TIER_1_OTORITAS",
      trustBadgeLabel: "Terverifikasi Otoritas",
      lifecycleStatus,
      impactVerified: !isEnded,
      corroboratingSources: [
        {
          sourceName: "Darwin VAAC / BoM (Resmi)",
          sourceType: "VAAC",
          sourceUrl,
          title,
          publishedAt: issuedAt,
          authority: "VAAC",
        },
      ],
      geoPrecision: catalogMatch ? "kabupaten" : geo.matched ? geo.geoPrecision : "provinsi",
      provinceName,
      localMention: volcanoName,
      occurredAt: issuedAt,
      coordinates,
      polygonGeoJson:
        polygons.observed ?? makeIncidentCirclePolygon(coordinates, isEnded ? 1 : 8),
      kabupatenCodes: isDiy ? ["3404"] : geo.matched ? geo.kabupatenCodes : ["ID"],
      kabupatenNames:
        catalogMatch?.kabupatenNames ??
        (geo.matched ? geo.kabupatenNames : [volcanoName]),
      kalurahanNames: [volcanoName],
      kalurahanCount: Math.max(
        1,
        catalogMatch?.kabupatenNames.length ?? geo.kalurahanNames.length
      ),
      areaKm2: est.areaKm2,
      corridorKm: 0,
      affected: est.affected,
      affectedLow: est.affectedLow,
      affectedHigh: est.affectedHigh,
      displaced: est.displaced,
      vulnerable: est.vulnerable,
      vaacMeta,
      summary: isEnded
        ? `Buletin Darwin VAAC ${advisoryNumber} untuk ${volcanoName} telah berakhir (ADVISORY TERMINATED / tidak ada abu vulkanik terdeteksi — diarsipkan).`
        : `Buletin abu vulkanik resmi Darwin VAAC ${advisoryNumber} untuk ${volcanoName} (${flightLevel}${movSuffix}). Poligon aktual & prakiraan +6/+12/+18 jam tersedia di peta. Waspadai hujan abu & siapkan Masker N95.`,
      estimationLabel: isEnded
        ? "Buletin VAAC berakhir (Resolution Cue — SELESAI_ARSIP)."
        : "Data resmi Darwin VAAC (Aviation Volcanic Ash Advisory); poligon observed & prakiraan +6h/+12h/+18h tersedia.",
    });
  }

  return { advisories, incidents };
}

export interface DarwinVaacSourceResult {
  status: "live" | "cached" | "offline";
  advisories: DarwinVaacAdvisoryRecord[];
  incidents: IncidentRecord[];
  sourceStatus: LiveSourceStatusEntry;
}

export async function fetchDarwinVaacAdvisories(options: {
  fetchFn?: typeof fetch;
  nowMs?: () => number;
} = {}): Promise<DarwinVaacSourceResult> {
  const now = (options.nowMs ?? (() => Date.now()))();
  const result = await fetchSourceWithConditionalCache<DarwinVaacParsedResult>({
    sourceKey: "darwin_vaac",
    url: DARWIN_VAAC_FEED_URL,
    method: "POST",
    body: "page=volcanic-ash-darwin&javascript=1",
    headers: {
      accept: "application/json, text/javascript, */*; q=0.01",
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      referer: DARWIN_VAAC_PUBLIC_PAGE_URL,
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) MDIS-MDMC/1.0",
    },
    timeoutMs: VAAC_TIMEOUT_MS,
    fetchFn: options.fetchFn,
    nowMs: () => now,
    parseResponse: async (res) => parseDarwinVaacPayload(await res.json(), now),
  });

  if (!result.ok) {
    return {
      status: "offline",
      advisories: result.value?.advisories ?? [],
      incidents: result.value?.incidents ?? [],
      sourceStatus: result.health,
    };
  }

  return {
    status: result.notModified ? "cached" : "live",
    advisories: result.value?.advisories ?? [],
    incidents: result.value?.incidents ?? [],
    sourceStatus: result.health,
  };
}
