import { createHash } from "node:crypto";
import {
  PVMBG_CATALOG_RELEASE_DATE,
  PVMBG_VOLCANO_CATALOG,
  VOLCANO_LEVEL_LABELS,
  type PvmbgVolcanoEntry,
  type VolcanoActivityLevelLabel,
} from "@/lib/constants/volcanoes";
import {
  estimatePreliminaryLiveImpact,
  makeIncidentCirclePolygon,
} from "@/lib/live/indonesiaGeocoder";
import type { MagmaVolcanoSignal } from "@/lib/live/lifecycleEngine";
import {
  fetchSourceWithConditionalCache,
  type LiveSourceStatusEntry,
} from "@/lib/live/singleFlight";
import type { IncidentRecord, VolcanoStatusMeta } from "@/lib/types/incident";

export {
  PVMBG_CATALOG_RELEASE_DATE,
  PVMBG_VOLCANO_CATALOG,
  type PvmbgVolcanoEntry,
  type VolcanoActivityLevelLabel,
};

/**
 * Halaman resmi tingkat aktivitas gunung api MAGMA Indonesia (PVMBG — Kementerian ESDM).
 * Fallback 100% aman ke katalog lokal berlabel jujur `katalog_pvmbg` tanpa timestamp sintetis.
 */
export const PVMBG_MAGMA_STATUS_URL =
  "https://magma.esdm.go.id/v1/gunung-api/tingkat-aktivitas";

const PVMBG_TIMEOUT_MS = 7000;

function parseLevelNumber(rawLevel: unknown): 1 | 2 | 3 | 4 {
  if (typeof rawLevel === "number" && rawLevel >= 1 && rawLevel <= 4) {
    return Math.round(rawLevel) as 1 | 2 | 3 | 4;
  }
  const s = String(rawLevel ?? "").toLowerCase();
  if (s.includes("iv") || s.includes("awas") || s === "4") return 4;
  if (s.includes("iii") || s.includes("siaga") || s === "3") return 3;
  if (s.includes("ii") || s.includes("waspada") || s === "2") return 2;
  return 1;
}

export function volcanoEntryToIncident(entry: PvmbgVolcanoEntry): IncidentRecord {
  const severity: "waspada" | "siaga" | "awas" =
    entry.levelNumber >= 4
      ? "awas"
      : entry.levelNumber === 3
        ? "siaga"
        : "waspada";

  const est = estimatePreliminaryLiveImpact(
    "erupsi",
    severity,
    Math.max(2, entry.dangerRadiusKm)
  );
  const digest = createHash("sha256")
    .update(`pvmbg|${entry.id}|${entry.levelNumber}|${entry.releasedAt.slice(0, 10)}`)
    .digest("hex")
    .slice(0, 10);

  const volcanoMeta: VolcanoStatusMeta = {
    volcanoName: entry.name,
    activityLevel: entry.activityLevel,
    levelNumber: entry.levelNumber,
    dangerRadiusKm: entry.dangerRadiusKm,
    dataOrigin: entry.dataOrigin,
    releasedAt: entry.releasedAt,
    elevationM: entry.elevationM,
  };

  const title = `${entry.name} (${entry.activityLevel}) — ${entry.provinceName}`;

  return {
    id: `live_pvmbg_${digest}`,
    mode: "live",
    regionScope: entry.regionScope,
    title,
    hazard: "erupsi",
    severity,
    officialStatus: entry.officialStatus,
    sourceType: "PVMBG",
    authorityCode: "PVMBG",
    sourceName:
      entry.dataOrigin === "live_magma"
        ? "PVMBG / MAGMA Indonesia (Resmi)"
        : "PVMBG / MAGMA (Katalog Luring)",
    sourceUrl: entry.sourceUrl,
    verificationStatus: "TERVERIFIKASI",
    trustTier: "TIER_1_OTORITAS",
    trustBadgeLabel: "Terverifikasi Otoritas",
    impactVerified: true,
    corroboratingSources: [
      {
        sourceName: "PVMBG / MAGMA Indonesia (Resmi)",
        sourceType: "PVMBG",
        sourceUrl: entry.sourceUrl,
        title,
        publishedAt: entry.releasedAt,
        authority: "PVMBG",
      },
    ],
    geoPrecision: "kabupaten",
    provinceName: entry.provinceName,
    localMention: entry.name,
    occurredAt: entry.releasedAt,
    coordinates: entry.coordinates,
    polygonGeoJson: makeIncidentCirclePolygon(
      entry.coordinates,
      entry.dangerRadiusKm
    ),
    kabupatenCodes: entry.regionScope === "DIY" ? ["3404"] : ["ID"],
    kabupatenNames: entry.kabupatenNames,
    kalurahanNames: [entry.name],
    kalurahanCount: Math.max(2, entry.kabupatenNames.length),
    areaKm2: est.areaKm2,
    corridorKm: entry.dangerRadiusKm,
    affected: est.affected,
    affectedLow: est.affectedLow,
    affectedHigh: est.affectedHigh,
    displaced: est.displaced,
    vulnerable: est.vulnerable,
    volcanoMeta,
    summary: entry.recommendation,
    estimationLabel:
      entry.dataOrigin === "live_magma"
        ? "Status Resmi PVMBG/MAGMA Indonesia; estimasi paparan indikatif berdasarkan radius bahaya kawah."
        : "Katalog rujukan PVMBG luring (bukan timestamp live sintetis).",
  };
}

interface RawLiveVolcanoItem {
  name?: string;
  ga_nama_gapi?: string;
  provinceName?: string;
  ga_prov_gapi?: string;
  levelNumber?: number | string;
  ga_status?: string;
  activityLevel?: string;
  dangerRadiusKm?: number;
  releasedAt?: string;
  updated_at?: string;
  summary?: string;
  recommendation?: string;
  sourceUrl?: string;
  lat?: number;
  lng?: number;
}

export interface PvmbgParsedResult {
  catalog: PvmbgVolcanoEntry[];
  incidents: IncidentRecord[];
  magmaSignals: MagmaVolcanoSignal[];
}

/**
 * Mengurai tabel HTML resmi `https://magma.esdm.go.id/v1/gunung-api/tingkat-aktivitas`
 * menjadi daftar item live terstruktur dengan tautan laporan resmi MAGMA per gunung api.
 */
export function parsePvmbgMagmaHtml(
  html: string,
  observedReleasedAtIso?: string
): PvmbgParsedResult {
  const tbodyMatch = /<tbody[^>]*>([\s\S]*?)<\/tbody>/i.exec(html);
  const scope = tbodyMatch ? tbodyMatch[1] : html;
  const rows = scope.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) ?? [];

  let currentLevel: 1 | 2 | 3 | 4 | null = null;
  const items: RawLiveVolcanoItem[] = [];

  for (const rowHtml of rows) {
    if (/Level\s+IV\s*\(Awas\)/i.test(rowHtml)) {
      currentLevel = 4;
    } else if (/Level\s+III\s*\(Siaga\)/i.test(rowHtml)) {
      currentLevel = 3;
    } else if (/Level\s+II\s*\(Waspada\)/i.test(rowHtml)) {
      currentLevel = 2;
    } else if (/Level\s+I\s*\(Normal\)/i.test(rowHtml)) {
      currentLevel = 1;
    }

    if (!currentLevel) continue;
    if (/Tidak ada gunung api/i.test(rowHtml)) continue;

    // Ekstrak baris gunung api: "Merapi - Daerah Istimewa Yogyakarta dan Jawa Tengah <a href="...">Lihat laporan</a>"
    const linkMatch = /href="(https:\/\/magma\.esdm\.go\.id\/v1\/gunung-api\/laporan\/[^"]+)"/i.exec(
      rowHtml
    );
    if (!linkMatch) continue;

    const cleanText = rowHtml
      .replace(/<a[\s\S]*?<\/a>/gi, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/\s+/g, " ")
      .trim();

    const dashIdx = cleanText.indexOf(" - ");
    if (dashIdx <= 0) continue;
    const rawName = cleanText.slice(0, dashIdx).trim();
    const rawProvince = cleanText.slice(dashIdx + 3).trim();
    if (!rawName || rawName.length < 2) continue;

    items.push({
      name: rawName,
      provinceName: rawProvince || "Indonesia",
      levelNumber: currentLevel,
      activityLevel: VOLCANO_LEVEL_LABELS[currentLevel],
      releasedAt: observedReleasedAtIso,
      sourceUrl: linkMatch[1],
    });
  }

  return parsePvmbgLivePayload(items);
}

export function parsePvmbgLivePayload(payload: unknown): PvmbgParsedResult {
  const rawList: RawLiveVolcanoItem[] = Array.isArray(payload)
    ? (payload as RawLiveVolcanoItem[])
    : payload &&
        typeof payload === "object" &&
        Array.isArray((payload as { data?: unknown[] }).data)
      ? ((payload as { data: RawLiveVolcanoItem[] }).data ?? [])
      : [];

  const byKey = new Map<string, PvmbgVolcanoEntry>();
  for (const entry of PVMBG_VOLCANO_CATALOG) {
    byKey.set(entry.name.toLowerCase().replace(/^gunung\s+/i, "").trim(), {
      ...entry,
    });
  }

  const liveUpdatedEntries: PvmbgVolcanoEntry[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const rawName = String(item.name ?? item.ga_nama_gapi ?? "").trim();
    if (!rawName) continue;
    const normKey = rawName
      .toLowerCase()
      .replace(/^gunung\s+/i, "")
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const existing =
      byKey.get(normKey) ??
      Array.from(byKey.entries()).find(
        ([k]) => k === normKey || k.startsWith(`${normKey} `) || normKey.startsWith(`${k} `)
      )?.[1];

    const levelNumber = parseLevelNumber(
      item.levelNumber ?? item.activityLevel ?? item.ga_status ?? existing?.levelNumber ?? 1
    );
    const activityLevel = VOLCANO_LEVEL_LABELS[levelNumber];

    const rawReleased = String(item.releasedAt ?? item.updated_at ?? "").trim();
    const releasedAt =
      rawReleased && Number.isFinite(Date.parse(rawReleased))
        ? rawReleased
        : existing?.releasedAt ?? PVMBG_CATALOG_RELEASE_DATE;

    const dangerRadiusKm =
      typeof item.dangerRadiusKm === "number" &&
      Number.isFinite(item.dangerRadiusKm) &&
      item.dangerRadiusKm > 0
        ? item.dangerRadiusKm
        : existing?.dangerRadiusKm ?? (levelNumber >= 3 ? 5 : 2);

    const displayName =
      existing?.name ??
      (rawName.toLowerCase().startsWith("gunung ") ? rawName : `Gunung ${rawName}`);
    const provinceName =
      existing?.provinceName ??
      String(item.provinceName ?? item.ga_prov_gapi ?? "Indonesia").trim();
    const coords: [number, number] =
      existing?.coordinates ??
      (typeof item.lng === "number" && typeof item.lat === "number"
        ? [item.lng, item.lat]
        : [110.4457, -7.5407]);

    const merged: PvmbgVolcanoEntry = {
      id: existing?.id ?? `pvmbg_${normKey.replace(/[^a-z0-9]+/g, "-")}`,
      name: displayName,
      provinceName,
      kabupatenNames: existing?.kabupatenNames ?? [provinceName],
      regionScope: existing?.regionScope ?? "NASIONAL",
      coordinates: coords,
      elevationM: existing?.elevationM ?? 2000,
      levelNumber,
      activityLevel,
      dangerRadiusKm,
      officialStatus: `PVMBG/MAGMA (Resmi): ${displayName} — ${activityLevel} (Radius Bahaya ${dangerRadiusKm} km)`,
      recommendation:
        String(item.summary ?? item.recommendation ?? "").trim() ||
        existing?.recommendation ||
        `Status resmi PVMBG ${activityLevel}.`,
      dataOrigin: "live_magma",
      releasedAt,
      sourceUrl:
        item.sourceUrl ??
        existing?.sourceUrl ??
        PVMBG_MAGMA_STATUS_URL,
    };

    const mapKey = existing
      ? existing.name.toLowerCase().replace(/^gunung\s+/i, "").trim()
      : normKey;
    byKey.set(mapKey, merged);
    liveUpdatedEntries.push(merged);
  }

  const catalog = Array.from(byKey.values());
  const activeElevated = liveUpdatedEntries.filter((e) => e.levelNumber >= 3);
  const incidents = activeElevated.map(volcanoEntryToIncident);
  const magmaSignals: MagmaVolcanoSignal[] = liveUpdatedEntries.map((e) => ({
    volcanoName: e.name,
    kabupatenNames: e.kabupatenNames,
    provinceName: e.provinceName,
    level: e.levelNumber,
    reportType: "STATUS",
    summary: e.recommendation,
    issuedAt: e.releasedAt,
    sourceName: `PVMBG/MAGMA (${e.name})`,
  }));

  return { catalog, incidents, magmaSignals };
}

export interface PvmbgSourceResult {
  status: "live" | "cached" | "offline";
  catalog: PvmbgVolcanoEntry[];
  incidents: IncidentRecord[];
  magmaSignals: MagmaVolcanoSignal[];
  sourceStatus: LiveSourceStatusEntry;
}

export async function fetchPvmbgVolcanoStatus(options: {
  fetchFn?: typeof fetch;
  nowMs?: () => number;
} = {}): Promise<PvmbgSourceResult> {
  const result = await fetchSourceWithConditionalCache<PvmbgParsedResult>({
    sourceKey: "pvmbg_magma",
    url: PVMBG_MAGMA_STATUS_URL,
    headers: {
      accept: "application/json, text/html;q=0.9, */*;q=0.8",
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) MDIS-MDMC/1.0",
    },
    timeoutMs: PVMBG_TIMEOUT_MS,
    fetchFn: options.fetchFn,
    nowMs: options.nowMs,
    parseResponse: async (res) => {
      const text = await res.text();
      const trimmed = text.trim();
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        return parsePvmbgLivePayload(JSON.parse(trimmed));
      }
      const headerDate = res.headers.get("last-modified") ?? res.headers.get("date");
      const releasedIso =
        headerDate && Number.isFinite(Date.parse(headerDate))
          ? new Date(headerDate).toISOString()
          : undefined;
      return parsePvmbgMagmaHtml(trimmed, releasedIso);
    },
  });

  if (!result.ok) {
    return {
      status: "offline",
      catalog: result.value?.catalog ?? [...PVMBG_VOLCANO_CATALOG],
      incidents: result.value?.incidents ?? [],
      magmaSignals: result.value?.magmaSignals ?? [],
      sourceStatus: result.health,
    };
  }

  return {
    status: result.notModified ? "cached" : "live",
    catalog: result.value?.catalog ?? [...PVMBG_VOLCANO_CATALOG],
    incidents: result.value?.incidents ?? [],
    magmaSignals: result.value?.magmaSignals ?? [],
    sourceStatus: result.health,
  };
}
