import { and, desc, eq } from "drizzle-orm";
import type { LiveDbHandles, MdisDb } from "@/db";
import { commandPosts, fieldReports, type FieldReportRow } from "@/db/schema";
import { fetchBmkgIncidents } from "@/lib/live/bmkgQuakeSource";
import { fetchBmkgNowcastIncidents } from "@/lib/live/bmkgNowcastSource";
import { fetchUsgsIncidents } from "@/lib/live/usgsSource";
import { fetchBnpbGeoportalIncidents } from "@/lib/live/bnpbGeoportalSource";
import {
  PVMBG_VOLCANO_CATALOG,
  fetchPvmbgVolcanoStatus,
  type PvmbgVolcanoEntry,
} from "@/lib/live/pvmbgVolcanoSource";
import {
  fetchDarwinVaacAdvisories,
  type DarwinVaacAdvisoryRecord,
} from "@/lib/live/darwinVaacSource";
import { fetchHumanitarianIncidents } from "@/lib/live/humanitarianSource";
import type { StructuredImpactItem } from "@/lib/live/impact/impactAssessment";
import { applyStoredCorrections, attachVerifiedStructuredImpact } from "@/lib/live/impact/impactIncident";
import { loadImpactCorrections, persistImpactSnapshots } from "@/lib/live/impact/impactStore";
import { overlayOfficialImports } from "@/lib/live/officialImport/officialImportRead";
import {
  isWithinLivePeriodWindow,
  loadArchivedLiveIncidentsByPeriod,
  normalizeLivePeriodFilter,
  upsertLiveIncidentsAndTimeline,
} from "@/lib/live/livePersistence";
import {
  UNVERIFIED_TIER3_ESTIMATION_LABEL,
  fetchNewsIncidents,
  type RejectedNewsAuditItem,
} from "@/lib/live/newsScraper";
import { listOsintIncidents } from "@/lib/live/osintSource";
import { attachTextImpact } from "@/lib/live/impact/impactIncident";
import { classifyTrustTier } from "@/lib/live/trustEngine";
import {
  applyLifecycleToIncidents,
  type ActivePoskoSignal,
  type MagmaVolcanoSignal,
  type TrustedMediaFollowUpSignal,
  type TrustedSignalsSnapshot,
  type VerifiedVolunteerSignal,
} from "@/lib/live/lifecycleEngine";
import { loadCoordinatorLifecycleOverrides } from "@/lib/live/lifecycleOverride";
import { loadApprovedRejectPhrases } from "@/lib/live/newsFeedbackStore";
import { loadPausedSourceIds, recordSourceCycleSafe } from "@/lib/live/sourceMonitorStore";
import {
  buildCoordinatorCorroboratingEntry,
  loadCoordinatorVerifications,
} from "@/lib/live/verification";
import {
  loadLatestAssignmentsByIncident,
  type VerificationAssignmentDto,
} from "@/lib/live/verificationAssignments";
import {
  classifyHazardFromText,
  classifyIncidentRegionScope,
  geocodeIndonesiaText,
  makeIncidentCirclePolygon,
} from "@/lib/live/indonesiaGeocoder";
import {
  LIVE_FORCE_COOLDOWN_MS,
  LIVE_REFRESH_TTL_MS,
  clearConditionalSourceCache,
  liveSingleFlight,
  type LiveRefreshMeta,
  type LiveSourceHealthStatus,
  type LiveSourceStatusEntry,
} from "@/lib/live/singleFlight";
import type {
  HazardType,
  IncidentRecord,
  IncidentRegionScope,
  LifecycleStatus,
  LivePeriodFilter,
  TrustTier,
} from "@/lib/types/incident";

export {
  LIVE_FORCE_COOLDOWN_MS,
  LIVE_REFRESH_TTL_MS,
  type LiveRefreshMeta,
  type LiveSourceHealthStatus,
  type LiveSourceStatusEntry,
};

interface ExternalFeedCache {
  cycleId: number;
  fetchedAtMs: number;
  bmkgStatus: "live" | "cache" | "snapshot" | "error";
  bmkgNowcastStatus: "live" | "cached" | "offline";
  usgsStatus: "live" | "cached" | "offline";
  bnpbStatus: "live" | "cached" | "offline";
  pvmbgStatus: "live" | "cached" | "offline";
  vaacStatus: "live" | "cached" | "offline";
  kemanusiaanStatus: "live" | "cached" | "offline";
  beritaStatus: "live" | "cached" | "offline";
  bmkgIncidents: IncidentRecord[];
  bmkgNowcastIncidents: IncidentRecord[];
  usgsIncidents: IncidentRecord[];
  bnpbIncidents: IncidentRecord[];
  pvmbgIncidents: IncidentRecord[];
  pvmbgCatalog: PvmbgVolcanoEntry[];
  pvmbgMagmaSignals: MagmaVolcanoSignal[];
  vaacIncidents: IncidentRecord[];
  vaacAdvisories: DarwinVaacAdvisoryRecord[];
  kemanusiaanIncidents: IncidentRecord[];
  beritaIncidents: IncidentRecord[];
  beritaRejected: RejectedNewsAuditItem[];
  sourcesStatus: Record<string, LiveSourceStatusEntry>;
}

let externalCache: ExternalFeedCache | null = null;
let refreshCycleCounter = 0;
let knownActiveIncidentIds: Set<string> | null = null;
let lastTrackedCycleId = 0;
let lastCycleNewIncidentIds: string[] = [];

export function clearLiveAggregatorCache(): void {
  externalCache = null;
  refreshCycleCounter = 0;
  knownActiveIncidentIds = null;
  lastTrackedCycleId = 0;
  lastCycleNewIncidentIds = [];
  liveSingleFlight.clear();
  clearConditionalSourceCache();
}

const VALID_HAZARDS: ReadonlySet<string> = new Set([
  "banjir",
  "banjir_bandang",
  "lahar_dingin",
  "longsor",
  "gempa",
  "tsunami",
  "likuifaksi",
  "erupsi",
  "cuaca_ekstrem",
  "gelombang_ekstrem",
  "kekeringan",
  "karhutla",
]);

/** Diekspor untuk pengujian (N21-3): memetakan laporan relawan Live menjadi insiden tanpa membocorkan nama pelapor. */
export function mapLiveVolunteerReportToIncident(row: FieldReportRow): IncidentRecord {
  const geo = geocodeIndonesiaText(
    `${row.kalurahan} ${row.kapanewon} ${row.kabupaten} ${row.summary}`
  );
  const hazard: HazardType = VALID_HAZARDS.has(row.hazardType)
    ? (row.hazardType as HazardType)
    : classifyHazardFromText(row.summary);
  const severity: "waspada" | "siaga" | "awas" =
    row.severity === "tinggi"
      ? "awas"
      : row.severity === "rendah"
        ? "waspada"
        : "siaga";
  const isVerified = row.status === "terverifikasi";
  const title = `Laporan Relawan: ${row.kalurahan}, ${row.kabupaten}`;
  // N21-3 (minimisasi): umpan Live bersifat publik — sumber hanya UNIT pelapor, tanpa nama perorangan.
  const sourceName = row.reporterUnit;

  const record: IncidentRecord = {
    id: `live_vol_${row.id}`,
    mode: "live",
    regionScope: geo.region,
    title,
    hazard,
    severity,
    officialStatus: null,
    sourceType: "RELAWAN",
    authorityCode: "RELAWAN",
    sourceName,
    verificationStatus: isVerified ? "TERVERIFIKASI" : "PERLU_VERIFIKASI",
    impactVerified: isVerified,
    geoPrecision: geo.geoPrecision,
    provinceName: geo.provinceName,
    occurredAt: row.submittedAtWorldTime,
    coordinates: geo.coordinates,
    polygonGeoJson: makeIncidentCirclePolygon(geo.coordinates, 1.2),
    kabupatenCodes: geo.kabupatenCodes,
    kabupatenNames: row.kabupaten ? [row.kabupaten] : geo.kabupatenNames,
    kalurahanNames: row.kalurahan ? [row.kalurahan] : geo.kalurahanNames,
    kalurahanCount: 1,
    areaKm2: 0,
    corridorKm: geo.corridorKm,
    affected: 0,
    affectedLow: 0,
    affectedHigh: 0,
    displaced: 0,
    vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
    summary: row.summary,
    estimationLabel: isVerified
      ? "TERVERIFIKASI RELAWAN MDMC"
      : UNVERIFIED_TIER3_ESTIMATION_LABEL,
  };
  // N25-5: angka yang ditulis relawan di laporannya = DILAPORKAN (terverifikasi bila statusnya terverifikasi);
  // tidak ada lagi estimasi kepadatan otomatis untuk laporan terverifikasi.
  return attachTextImpact(
    record,
    { tier: isVerified ? "TERVERIFIKASI" : "MEDIA", text: row.summary, reliability: isVerified ? 1 : 0.7 },
    Date.parse(row.submittedAtWorldTime) || 0
  );
}

async function loadLiveVolunteerIncidents(db: MdisDb): Promise<IncidentRecord[]> {
  // ISOLASI KETAT: Hanya memuat laporan relawan Mode Live (dataStatus === 'LIVE')
  const rows = await db
    .select()
    .from(fieldReports)
    .where(eq(fieldReports.dataStatus, "LIVE"))
    .orderBy(desc(fieldReports.submittedAtWorldTime));

  return rows.map(mapLiveVolunteerReportToIncident);
}

async function loadLiveActivePoskos(db: MdisDb): Promise<ActivePoskoSignal[]> {
  // ISOLASI KETAT: Hanya membaca Poskor/Posyan Mode LIVE (dataStatus === 'LIVE' & status === 'aktif')
  // Posko simulasi 7 Desember tidak pernah boleh bocor ke Mode Live!
  const rows = await db
    .select()
    .from(commandPosts)
    .where(
      and(eq(commandPosts.dataStatus, "LIVE"), eq(commandPosts.status, "aktif"))
    );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    postType: row.postType,
    kabupaten: row.kabupaten,
    provinceName: "Daerah Istimewa Yogyakarta",
    status: row.status,
    openedAt: row.openedAtWorldTime,
  }));
}

export interface LiveIncidentsResponse {
  ok: true;
  mode: "live";
  period: LivePeriodFilter;
  connectionStatus: "online" | "partial" | "offline";
  fetchedAt: string;
  nextRefreshAt: string;
  refreshIntervalSec: number;
  newIncidentIds: string[];
  sourcesStatus: Record<string, LiveSourceStatusEntry>;
  refreshMeta: LiveRefreshMeta;
  sources: {
    bmkg: { status: "live" | "cache" | "snapshot" | "error"; count: number };
    bmkgNowcast: { status: "live" | "cached" | "offline"; count: number };
    usgs: { status: "live" | "cached" | "offline"; count: number };
    bnpb: { status: "live" | "cached" | "offline"; count: number };
    pvmbg: { status: "live" | "cached" | "offline"; count: number };
    vaac: { status: "live" | "cached" | "offline"; count: number };
    kemanusiaan: { status: "live" | "cached" | "offline"; count: number };
    berita: { status: "live" | "cached" | "offline"; count: number };
    relawan: { status: "db"; count: number };
    osint: { status: "db"; count: number };
  };
  vaacAdvisories: DarwinVaacAdvisoryRecord[];
  pvmbgCatalog?: PvmbgVolcanoEntry[];
  regionCounts: {
    diy: number;
    nasional: number;
  };
  tierCounts: {
    tier1: number;
    tier2: number;
    tier3: number;
  };
  lifecycleCounts: {
    aktif: number;
    perluVerifikasi: number;
    pemantauan: number;
    selesai: number;
    ditolak: number;
  };
  incidents: IncidentRecord[];
  rejectedAudit?: RejectedNewsAuditItem[];
}

export interface AggregateLiveOptions {
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  forceRefresh?: boolean;
  sourceFilter?: string | null;
  regionFilter?: string | null;
  tierFilter?: string | null;
  lifecycleFilter?: string | null;
  periodFilter?: string | null;
  includeAudit?: boolean;
}

const VALID_TIERS: ReadonlySet<string> = new Set<TrustTier>([
  "TIER_1_OTORITAS",
  "TIER_2_TERKONFIRMASI",
  "TIER_3_PERLU_VERIFIKASI",
]);

const VALID_LIFECYCLES: ReadonlySet<string> = new Set<LifecycleStatus>([
  "AKTIF_TERKONFIRMASI",
  "PERLU_VERIFIKASI",
  "PEMANTAUAN_LANJUTAN",
  "SELESAI_ARSIP",
]);

/**
 * `dbs.sim` hanya dipakai untuk tabel yang dibagi dengan mesin simulasi (laporan relawan & posko ber-`dataStatus` LIVE);
 * semua tabel Live lain (insiden tersimpan, OSINT, verifikasi, umpan balik, pemantau, cache) ada di `dbs.ops` (N21-1).
 */
export async function aggregateLiveIncidents(
  dbs: LiveDbHandles,
  options: AggregateLiveOptions = {}
): Promise<LiveIncidentsResponse> {
  const now = (options.nowMs ?? (() => Date.now()))();
  const fetchFn = options.fetchFn ?? globalThis.fetch;

  const isCacheReusable = (cache: ExternalFeedCache | null): boolean => {
    if (!cache) return false;
    const ageMs = now - cache.fetchedAtMs;
    if (ageMs < 0) return false;
    if (options.forceRefresh) {
      // Pelindung cooldown 15 detik untuk ?force=1 agar klik berulang tidak memicu spam
      return ageMs < LIVE_FORCE_COOLDOWN_MS;
    }
    return ageMs < LIVE_REFRESH_TTL_MS;
  };

  const toCachedResult = (cache: ExternalFeedCache) => {
    const cachedStatus = (
      s: "live" | "cached" | "offline"
    ): "live" | "cached" | "offline" => (s === "live" ? "cached" : s);
    return {
      cycleId: cache.cycleId,
      fetchedAtMs: cache.fetchedAtMs,
      bmkgStatus: cache.bmkgStatus,
      bmkgNowcastStatus: cachedStatus(cache.bmkgNowcastStatus),
      usgsStatus: cachedStatus(cache.usgsStatus),
      bnpbStatus: cachedStatus(cache.bnpbStatus),
      pvmbgStatus: cachedStatus(cache.pvmbgStatus),
      vaacStatus: cachedStatus(cache.vaacStatus),
      kemanusiaanStatus: cachedStatus(cache.kemanusiaanStatus),
      beritaStatus: cachedStatus(cache.beritaStatus),
      bmkgIncidents: cache.bmkgIncidents,
      bmkgNowcastIncidents: cache.bmkgNowcastIncidents,
      usgsIncidents: cache.usgsIncidents,
      bnpbIncidents: cache.bnpbIncidents,
      pvmbgIncidents: cache.pvmbgIncidents,
      pvmbgCatalog: cache.pvmbgCatalog,
      pvmbgMagmaSignals: cache.pvmbgMagmaSignals,
      vaacIncidents: cache.vaacIncidents,
      vaacAdvisories: cache.vaacAdvisories,
      kemanusiaanIncidents: cache.kemanusiaanIncidents,
      beritaIncidents: cache.beritaIncidents,
      beritaRejected: cache.beritaRejected,
      sourcesStatus: cache.sourcesStatus,
      fetchedAt: new Date(cache.fetchedAtMs).toISOString(),
    };
  };

  const [
    externalRes,
    volunteerRes,
    osintRes,
    verifyRes,
    poskoRes,
    lifecycleOverrideRes,
    assignmentRes,
  ] = await Promise.allSettled([
    (async () => {
      if (isCacheReusable(externalCache) && externalCache) {
        return toCachedResult(externalCache);
      }

      // Single-Flight Lock: 5 request bersamaan hanya menjalankan 1 siklus fetch ke sumber eksternal
      return liveSingleFlight.run("live_incidents_external", async () => {
        if (isCacheReusable(externalCache) && externalCache) {
          return toCachedResult(externalCache);
        }

        // N20-3: frasa kamus berstatus DISAHKAN (keputusan manusia). Kamus hanya MENAMBAH penolakan, jadi bila DB
        // gagal dibaca daftar dianggap kosong (fail-open) — pemantauan Live tidak boleh macet karenanya.
        const approvedRejectPhrases = await loadApprovedRejectPhrases(dbs.ops).catch((): string[] => []);
        // N20-5: sumber feed yang dijeda otomatis pemantau tidak diambil (dipulihkan manual oleh admin_pusat).
        // Fail-open: bila DB tak terbaca, tidak ada sumber yang dikecualikan.
        const pausedSourceIds = await loadPausedSourceIds(dbs.ops).catch((): string[] => []);

        const [
          bmkgSettled,
          nowcastSettled,
          usgsSettled,
          bnpbSettled,
          pvmbgSettled,
          vaacSettled,
          humanitarianSettled,
          newsSettled,
        ] = await Promise.allSettled([
          fetchBmkgIncidents({
            fetchFn,
            nowMs: () => now,
            forceRefresh: true,
            ttlMs: LIVE_REFRESH_TTL_MS,
            useConditionalCache: true,
          }),
          fetchBmkgNowcastIncidents({ fetchFn, nowMs: () => now }),
          fetchUsgsIncidents({ fetchFn, nowMs: () => now }),
          fetchBnpbGeoportalIncidents({ fetchFn, nowMs: () => now }),
          fetchPvmbgVolcanoStatus({ fetchFn, nowMs: () => now }),
          fetchDarwinVaacAdvisories({ fetchFn, nowMs: () => now }),
          fetchHumanitarianIncidents({ fetchFn, nowMs: () => now }),
          fetchNewsIncidents({ fetchFn, nowMs: () => now, approvedRejectPhrases, pausedSourceIds }),
        ]);

        const bmkgStatus: "live" | "cache" | "snapshot" | "error" =
          bmkgSettled.status === "fulfilled" ? bmkgSettled.value.status : "error";
        const bmkgIncidents =
          bmkgSettled.status === "fulfilled" ? bmkgSettled.value.incidents : [];

        const bmkgNowcastStatus: "live" | "cached" | "offline" =
          nowcastSettled.status === "fulfilled"
            ? nowcastSettled.value.status
            : "offline";
        const bmkgNowcastIncidents =
          nowcastSettled.status === "fulfilled"
            ? nowcastSettled.value.incidents
            : [];

        const usgsStatus: "live" | "cached" | "offline" =
          usgsSettled.status === "fulfilled" ? usgsSettled.value.status : "offline";
        const usgsIncidents =
          usgsSettled.status === "fulfilled" ? usgsSettled.value.incidents : [];

        const bnpbStatus: "live" | "cached" | "offline" =
          bnpbSettled.status === "fulfilled" ? bnpbSettled.value.status : "offline";
        const bnpbIncidents =
          bnpbSettled.status === "fulfilled" ? bnpbSettled.value.incidents : [];

        const pvmbgStatus: "live" | "cached" | "offline" =
          pvmbgSettled.status === "fulfilled" ? pvmbgSettled.value.status : "offline";
        const pvmbgIncidents =
          pvmbgSettled.status === "fulfilled" ? pvmbgSettled.value.incidents : [];
        const pvmbgCatalog =
          pvmbgSettled.status === "fulfilled" && pvmbgSettled.value.catalog.length > 0
            ? pvmbgSettled.value.catalog
            : [...PVMBG_VOLCANO_CATALOG];
        const pvmbgMagmaSignals =
          pvmbgSettled.status === "fulfilled" ? pvmbgSettled.value.magmaSignals : [];

        const vaacStatus: "live" | "cached" | "offline" =
          vaacSettled.status === "fulfilled" ? vaacSettled.value.status : "offline";
        const vaacIncidents =
          vaacSettled.status === "fulfilled" ? vaacSettled.value.incidents : [];
        const vaacAdvisories =
          vaacSettled.status === "fulfilled" ? vaacSettled.value.advisories : [];

        const kemanusiaanStatus: "live" | "cached" | "offline" =
          humanitarianSettled.status === "fulfilled"
            ? humanitarianSettled.value.status
            : "offline";
        const kemanusiaanIncidents =
          humanitarianSettled.status === "fulfilled"
            ? humanitarianSettled.value.incidents
            : [];

        const beritaStatus: "live" | "cached" | "offline" =
          newsSettled.status === "fulfilled" ? newsSettled.value.status : "offline";
        const beritaIncidents =
          newsSettled.status === "fulfilled" ? newsSettled.value.incidents : [];
        const beritaRejected =
          newsSettled.status === "fulfilled"
            ? newsSettled.value.rejectedItems
            : [];

        const sourcesStatus: Record<string, LiveSourceStatusEntry> = {
          ...(bmkgSettled.status === "fulfilled" && bmkgSettled.value.sourcesStatus
            ? bmkgSettled.value.sourcesStatus
            : {
                bmkg_autogempa: {
                  status: "offline",
                  lastSuccessAt: null,
                  nextRetryAt: null,
                },
                bmkg_dirasakan: {
                  status: "offline",
                  lastSuccessAt: null,
                  nextRetryAt: null,
                },
              }),
          bmkg_nowcast:
            nowcastSettled.status === "fulfilled"
              ? nowcastSettled.value.sourceStatus
              : { status: "offline", lastSuccessAt: null, nextRetryAt: null },
          usgs:
            usgsSettled.status === "fulfilled"
              ? usgsSettled.value.sourceStatus
              : { status: "offline", lastSuccessAt: null, nextRetryAt: null },
          bnpb_geoportal:
            bnpbSettled.status === "fulfilled"
              ? bnpbSettled.value.sourceStatus
              : { status: "offline", lastSuccessAt: null, nextRetryAt: null },
          pvmbg_magma:
            pvmbgSettled.status === "fulfilled"
              ? pvmbgSettled.value.sourceStatus
              : { status: "offline", lastSuccessAt: null, nextRetryAt: null },
          darwin_vaac:
            vaacSettled.status === "fulfilled"
              ? vaacSettled.value.sourceStatus
              : { status: "offline", lastSuccessAt: null, nextRetryAt: null },
          ...(humanitarianSettled.status === "fulfilled"
            ? humanitarianSettled.value.sourcesStatus
            : {
                gdacs: {
                  status: "offline",
                  lastSuccessAt: null,
                  nextRetryAt: null,
                },
                reliefweb: {
                  status: "offline",
                  lastSuccessAt: null,
                  nextRetryAt: null,
                },
              }),
          ...(newsSettled.status === "fulfilled"
            ? newsSettled.value.sourcesStatus
            : {}),
        };

        // N20-5: pemantau kesehatan & mutu sumber — mencatat status, butir 7 hari, peringatan, dan jeda otomatis.
        // Fail-open (`null` bila gagal): pemantau tidak pernah mengganggu siklus Live; hanya menulis tabel pemantau
        // dan audit log mode "live" (bukan `world_events`, bukan Status Resmi).
        await recordSourceCycleSafe(dbs.ops, {
          nowMs: now,
          sourcesStatus,
          perSource: newsSettled.status === "fulfilled" ? newsSettled.value.perSource : undefined,
        });

        refreshCycleCounter += 1;
        const cycleId = refreshCycleCounter;

        externalCache = {
          cycleId,
          fetchedAtMs: now,
          bmkgStatus,
          bmkgNowcastStatus,
          usgsStatus,
          bnpbStatus,
          pvmbgStatus,
          vaacStatus,
          kemanusiaanStatus,
          beritaStatus,
          bmkgIncidents,
          bmkgNowcastIncidents,
          usgsIncidents,
          bnpbIncidents,
          pvmbgIncidents,
          pvmbgCatalog,
          pvmbgMagmaSignals,
          vaacIncidents,
          vaacAdvisories,
          kemanusiaanIncidents,
          beritaIncidents,
          beritaRejected,
          sourcesStatus,
        };

        return {
          cycleId,
          fetchedAtMs: now,
          bmkgStatus,
          bmkgNowcastStatus,
          usgsStatus,
          bnpbStatus,
          pvmbgStatus,
          vaacStatus,
          kemanusiaanStatus,
          beritaStatus,
          bmkgIncidents,
          bmkgNowcastIncidents,
          usgsIncidents,
          bnpbIncidents,
          pvmbgIncidents,
          pvmbgCatalog,
          pvmbgMagmaSignals,
          vaacIncidents,
          vaacAdvisories,
          kemanusiaanIncidents,
          beritaIncidents,
          beritaRejected,
          sourcesStatus,
          fetchedAt: new Date(now).toISOString(),
        };
      });
    })(),
    loadLiveVolunteerIncidents(dbs.sim),
    listOsintIncidents(dbs.ops),
    loadCoordinatorVerifications(dbs.ops),
    loadLiveActivePoskos(dbs.sim),
    loadCoordinatorLifecycleOverrides(dbs.ops),
    loadLatestAssignmentsByIncident(dbs.ops),
  ]);

  const ext =
    externalRes.status === "fulfilled"
      ? externalRes.value
      : {
          cycleId: refreshCycleCounter,
          fetchedAtMs: now,
          bmkgStatus: "error" as const,
          bmkgNowcastStatus: "offline" as const,
          usgsStatus: "offline" as const,
          bnpbStatus: "offline" as const,
          pvmbgStatus: "offline" as const,
          vaacStatus: "offline" as const,
          kemanusiaanStatus: "offline" as const,
          beritaStatus: "offline" as const,
          bmkgIncidents: [] as IncidentRecord[],
          bmkgNowcastIncidents: [] as IncidentRecord[],
          usgsIncidents: [] as IncidentRecord[],
          bnpbIncidents: [] as IncidentRecord[],
          pvmbgIncidents: [] as IncidentRecord[],
          pvmbgCatalog: [...PVMBG_VOLCANO_CATALOG],
          pvmbgMagmaSignals: [] as MagmaVolcanoSignal[],
          vaacIncidents: [] as IncidentRecord[],
          vaacAdvisories: [] as DarwinVaacAdvisoryRecord[],
          kemanusiaanIncidents: [] as IncidentRecord[],
          beritaIncidents: [] as IncidentRecord[],
          beritaRejected: [] as RejectedNewsAuditItem[],
          sourcesStatus: {} as Record<string, LiveSourceStatusEntry>,
          fetchedAt: new Date(now).toISOString(),
        };

  const relawanIncidents =
    volunteerRes.status === "fulfilled" ? volunteerRes.value : [];
  const osintIncidents = osintRes.status === "fulfilled" ? osintRes.value : [];
  const coordinatorVerifications =
    verifyRes.status === "fulfilled" ? verifyRes.value : new Map();
  const activePoskos: ActivePoskoSignal[] =
    poskoRes.status === "fulfilled" ? poskoRes.value : [];
  const lifecycleOverrides =
    lifecycleOverrideRes.status === "fulfilled"
      ? lifecycleOverrideRes.value
      : new Map();
  const assignmentsByIncident: Map<string, VerificationAssignmentDto> =
    assignmentRes.status === "fulfilled" ? assignmentRes.value : new Map();

  // Pisahkan berita aktif vs berita penutupan (Resolution Cues) agar berita penutupan
  // tidak di-merge ke dalam klaster berita aktif oleh Trust Engine.
  const activeNewsCandidates = ext.beritaIncidents.filter(
    (b) => !b.filterAudit?.hasResolutionSignal
  );
  const resolutionNewsItems = ext.beritaIncidents
    .filter((b) => Boolean(b.filterAudit?.hasResolutionSignal))
    .map((inc) => ({
      ...inc,
      regionScope: inc.regionScope ?? classifyIncidentRegionScope(inc),
      authorityCode: "MEDIA" as const,
      officialStatus: null,
      trustTier: inc.trustTier ?? ("TIER_3_PERLU_VERIFIKASI" as const),
    }));

  const rawCombined: IncidentRecord[] = [
    ...ext.bmkgIncidents,
    ...ext.bmkgNowcastIncidents,
    ...ext.usgsIncidents,
    ...ext.bnpbIncidents,
    ...ext.pvmbgIncidents,
    ...ext.vaacIncidents,
    ...ext.kemanusiaanIncidents,
    ...activeNewsCandidates,
    ...relawanIncidents,
    ...osintIncidents,
  ].map((inc) => ({
    ...inc,
    regionScope: inc.regionScope ?? classifyIncidentRegionScope(inc),
  }));

  // 1. Lewatkan insiden operasional ke Mesin Trust Tier 3 Lapis (termasuk corroboration multi-media <= 24 jam)
  const trustClassified = [
    ...classifyTrustTier(rawCombined),
    ...resolutionNewsItems,
  ].map((inc) => {
    const coordRec = coordinatorVerifications.get(inc.id);
    if (!coordRec || inc.trustTier === "TIER_1_OTORITAS") {
      return inc;
    }
    const existingSources = inc.corroboratingSources ?? [];
    const coordEntry = buildCoordinatorCorroboratingEntry(coordRec);
    const alreadyPresent = existingSources.some(
      (s) => s.sourceName === coordEntry.sourceName
    );
    // N25-5: verifikasi koordinator mengonfirmasi/menyetujui insiden; angka dampak TIDAK lagi ditimpa rumus kepadatan
    // dari radius. Angka berasal dari `impactAssessment` (laporan yang tertulis); koreksi manusia diatur N25-7.
    return {
      ...inc,
      officialStatus: null, // Verifikasi koordinator tidak pernah memicu Status Resmi pemerintah
      verificationStatus: "TERVERIFIKASI" as const,
      trustTier: "TIER_2_TERKONFIRMASI" as const,
      trustBadgeLabel: "Terkonfirmasi Koordinator MDMC",
      impactVerified: true,
      estimationLabel:
        "TERKONFIRMASI KOORDINATOR MDMC — ESTIMASI AWAL PERLU KAJI CEPAT",
      corroboratingSources: alreadyPresent
        ? existingSources
        : [...existingSources, coordEntry],
    };
  });

  // 2. Bangun TrustedSignalsSnapshot dari seluruh sumber terpercaya pada siklus agregasi yang sama
  const trustedMediaUpdates: TrustedMediaFollowUpSignal[] =
    ext.beritaIncidents.map((item) => ({
      sourceName: item.sourceName,
      title: item.title,
      description: item.summary,
      hazard: item.hazard,
      kabupatenNames: item.kabupatenNames,
      provinceName: item.provinceName,
      publishedAt: item.occurredAt,
      sourceUrl: item.sourceUrl,
    }));

  const volunteerSignals: VerifiedVolunteerSignal[] = relawanIncidents
    .filter((v) => v.verificationStatus === "TERVERIFIKASI")
    .map((v) => ({
      id: v.id,
      kabupaten: v.kabupatenNames[0] ?? "DIY",
      provinceName: v.provinceName,
      hazard: v.hazard,
      summary: v.summary,
      reportedAt: v.occurredAt,
      verified: true,
    }));

  const trustedSignals: TrustedSignalsSnapshot = {
    bmkgQuakes: ext.bmkgIncidents,
    bmkgNowcasts: ext.bmkgNowcastIncidents,
    usgsQuakes: ext.usgsIncidents,
    humanitarianReports: [...ext.kemanusiaanIncidents, ...ext.bnpbIncidents],
    magmaSignals: ext.pvmbgMagmaSignals,
    trustedMediaUpdates,
    activePoskos,
    volunteerReports: volunteerSignals,
  };

  // 3. Evaluasi siklus hidup & cross-check sumber trusted (N13-2 + Fail-Closed Tier 3)
  const lifecycleEvaluated = applyLifecycleToIncidents(
    trustClassified,
    trustedSignals,
    {
      nowMs: now,
      overridesById: lifecycleOverrides,
    }
  );

  // Item yang ditandai "Bukan Bencana (Tolak)" oleh Koordinator dipindah ke Log Saringan
  const coordinatorRejectedItems: RejectedNewsAuditItem[] = lifecycleEvaluated
    .filter((inc) => inc.lifecycleStatus === "DITOLAK_NON_KEJADIAN")
    .map((inc) => ({
      id: inc.id,
      title: inc.title,
      sourceName: inc.sourceName,
      sourceUrl: inc.sourceUrl,
      publishedAt: inc.occurredAt,
      regionScope: inc.regionScope ?? "NASIONAL",
      hazard: inc.hazard,
      kabupatenNames: inc.kabupatenNames,
      provinceName: inc.provinceName,
      summary: inc.summary,
      lifecycleStatus: "DITOLAK_NON_KEJADIAN" as const,
      filterAudit: {
        ...(inc.filterAudit ?? {
          score: 0,
          hasResolutionSignal: false,
          matchedBlockedDomains: [],
          matchedHardRejects: [],
          matchedSoftPenalties: [],
          matchedEventVerbs: [],
          matchedImpactCues: [],
          matchedHazardCues: [],
          matchedResolutionCues: [],
        }),
        accepted: false,
        rejectCode: "DITOLAK_NON_KEJADIAN" as const,
        reason:
          inc.crossCheckMeta?.summary ||
          "Ditandai bukan bencana (ditolak) oleh Koordinator MDMC.",
      },
    }));

  let classified = lifecycleEvaluated
    .filter((inc) => inc.lifecycleStatus !== "DITOLAK_NON_KEJADIAN")
    .map((inc) => {
      const ticket = assignmentsByIncident.get(inc.id);
      if (!ticket) return inc;

      if (ticket.status === "CONFIRMED_DISASTER") {
        const nextHazard: HazardType =
          ticket.confirmedHazardType && VALID_HAZARDS.has(ticket.confirmedHazardType)
            ? (ticket.confirmedHazardType as HazardType)
            : inc.hazard;
        const nextAffected =
          typeof ticket.confirmedAffected === "number" && ticket.confirmedAffected > 0
            ? ticket.confirmedAffected
            : inc.affected;
        const nextDisplaced =
          typeof ticket.confirmedDisplaced === "number" && ticket.confirmedDisplaced >= 0
            ? ticket.confirmedDisplaced
            : inc.displaced;
        const groundItems: StructuredImpactItem[] = [];
        if (typeof ticket.confirmedAffected === "number" && ticket.confirmedAffected > 0) {
          groundItems.push({ field: "jiwaTerdampak", min: ticket.confirmedAffected, max: ticket.confirmedAffected });
        }
        if (typeof ticket.confirmedDisplaced === "number" && ticket.confirmedDisplaced > 0) {
          groundItems.push({ field: "mengungsiJiwa", min: ticket.confirmedDisplaced, max: ticket.confirmedDisplaced });
        }
        const withGroundCheck = attachVerifiedStructuredImpact(
          inc,
          groundItems,
          { sourceId: `groundcheck:${inc.id}`, sourceName: "Ground check relawan MDMC" },
          now
        );
        return {
          ...withGroundCheck,
          hazard: nextHazard,
          affected: nextAffected,
          affectedLow: Math.round(nextAffected * 0.85),
          affectedHigh: Math.round(nextAffected * 1.15),
          displaced: nextDisplaced,
          verificationStatus: "TERVERIFIKASI" as const,
          confirmationState: "CONFIRMED_BY_VOLUNTEER" as const,
          impactVerified: true,
          summary: ticket.resultSummary || inc.summary,
          // officialStatus TIDAK pernah diubah oleh konfirmasi relawan
        };
      }

      if (ticket.status === "CONFIRMED_SAFE") {
        return {
          ...inc,
          confirmationState: "CONFIRMED_SAFE" as const,
          summary: ticket.resultSummary || inc.summary,
        };
      }

      if (ticket.status === "IN_PROGRESS") {
        return {
          ...inc,
          confirmationState: "IN_PROGRESS" as const,
        };
      }

      if (ticket.status === "ASSIGNED") {
        return {
          ...inc,
          confirmationState: "ASSIGNED" as const,
        };
      }

      return inc;
    });

  // 3a. N25-10: baris laporan resmi (BNPB/BPBD) yang DISAHKAN manusia menjadi bidang RESMI pada insiden terkait; insiden yang
  // dibuat impor ikut tampil walau tidak ada pada umpan. Input manual, bukan umpan otomatis; fail-open.
  classified = await overlayOfficialImports(dbs.ops, classified, now);

  // 3b. N25-7: koreksi koordinator tersimpan (setujui/koreksi/tolak) diterapkan di atas penilaian dampak; gagal baca = fail-open.
  try {
    const liveIds = classified.filter((inc) => inc.impactAssessment).map((inc) => inc.id);
    const storedCorrections = await loadImpactCorrections(dbs.ops, liveIds);
    if (storedCorrections.size > 0) {
      classified = classified.map((inc) => applyStoredCorrections(inc, storedCorrections.get(inc.id), now));
    }
  } catch {
    // Tanpa koreksi bila tabel belum tersedia; angka sumber tetap tampil.
  }

  // 4. Persistensi deterministik ke live_incidents & live_incident_timeline (100% terisolasi dari world_events)
  try {
    await upsertLiveIncidentsAndTimeline(dbs.ops, classified, {
      nowIso: new Date(now).toISOString(),
    });
  } catch {
    // Non-blocking bila SQLite sementara sibuk
  }
  // 4a. N25-7: riwayat dampak puncak-sekarang (hanya bila berubah bermakna); tidak menyentuh simDb/world_events.
  try {
    await persistImpactSnapshots(dbs.ops, classified, { nowIso: new Date(now).toISOString() });
  } catch {
    // Riwayat dampak adalah tambahan; kegagalan tulis tidak boleh mengganggu siklus Live.
  }

  // 4b. Dukungan filter periode (LIVE | 6H | 24H | 7D | 30D): gabungkan arsip historis live_incidents bila period !== "LIVE"
  const period = normalizeLivePeriodFilter(options.periodFilter);
  if (period !== "LIVE") {
    try {
      const archived = await loadArchivedLiveIncidentsByPeriod(dbs.ops, period, now);
      const mergedById = new Map<string, IncidentRecord>();
      for (const item of archived) {
        if (isWithinLivePeriodWindow(item.occurredAt, period, now)) {
          mergedById.set(item.id, item);
        }
      }
      for (const item of classified) {
        if (isWithinLivePeriodWindow(item.occurredAt, period, now)) {
          mergedById.set(item.id, item);
        }
      }
      classified = Array.from(mergedById.values()).sort(
        (a, b) => (Date.parse(b.occurredAt) || 0) - (Date.parse(a.occurredAt) || 0)
      );
    } catch {
      classified = classified.filter((inc) =>
        isWithinLivePeriodWindow(inc.occurredAt, period, now)
      );
    }
  }

  // Deteksi ID kejadian AKTIF_TERKONFIRMASI baru dibanding siklus sebelumnya
  const currentActiveIds = new Set(
    classified
      .filter((inc) => inc.lifecycleStatus === "AKTIF_TERKONFIRMASI")
      .map((inc) => inc.id)
  );
  if (knownActiveIncidentIds === null) {
    knownActiveIncidentIds = new Set(currentActiveIds);
    lastTrackedCycleId = ext.cycleId;
    lastCycleNewIncidentIds = [];
  } else if (ext.cycleId !== lastTrackedCycleId) {
    const newlyDetected = Array.from(currentActiveIds).filter(
      (id) => !knownActiveIncidentIds!.has(id)
    );
    knownActiveIncidentIds = new Set(currentActiveIds);
    lastTrackedCycleId = ext.cycleId;
    lastCycleNewIncidentIds = newlyDetected;
  }

  const combinedRejected: RejectedNewsAuditItem[] = [
    ...coordinatorRejectedItems,
    ...ext.beritaRejected,
  ];

  const diyCount = classified.filter((i) => i.regionScope === "DIY").length;
  const nasionalCount = classified.filter((i) => i.regionScope === "NASIONAL").length;

  const tierCounts = {
    tier1: classified.filter((i) => i.trustTier === "TIER_1_OTORITAS").length,
    tier2: classified.filter((i) => i.trustTier === "TIER_2_TERKONFIRMASI").length,
    tier3: classified.filter((i) => i.trustTier === "TIER_3_PERLU_VERIFIKASI").length,
  };

  const lifecycleCounts = {
    aktif: classified.filter((i) => i.lifecycleStatus === "AKTIF_TERKONFIRMASI")
      .length,
    perluVerifikasi: classified.filter(
      (i) => i.lifecycleStatus === "PERLU_VERIFIKASI"
    ).length,
    pemantauan: classified.filter(
      (i) => i.lifecycleStatus === "PEMANTAUAN_LANJUTAN"
    ).length,
    selesai: classified.filter((i) => i.lifecycleStatus === "SELESAI_ARSIP")
      .length,
    ditolak: combinedRejected.length,
  };

  let rejectedAuditList = combinedRejected;

  const regionUpper = (options.regionFilter ?? "").trim().toUpperCase();
  if (regionUpper === "DIY" || regionUpper === "NASIONAL") {
    const targetRegion: IncidentRegionScope = regionUpper;
    classified = classified.filter((i) => i.regionScope === targetRegion);
    rejectedAuditList = rejectedAuditList.filter(
      (r) => r.regionScope === targetRegion
    );
  }

  const tierUpper = (options.tierFilter ?? "").trim().toUpperCase();
  if (VALID_TIERS.has(tierUpper)) {
    classified = classified.filter((i) => i.trustTier === tierUpper);
  }

  const lifecycleUpper = (options.lifecycleFilter ?? "").trim().toUpperCase();
  if (VALID_LIFECYCLES.has(lifecycleUpper)) {
    classified = classified.filter((i) => i.lifecycleStatus === lifecycleUpper);
  }

  const filterUpper = (options.sourceFilter ?? "").trim().toUpperCase();
  if (filterUpper === "OTORITAS") {
    classified = classified.filter(
      (i) =>
        i.sourceType === "BMKG" ||
        i.sourceType === "USGS" ||
        i.sourceType === "BNPB" ||
        i.sourceType === "PVMBG" ||
        i.sourceType === "VAAC"
    );
  } else if (
    filterUpper === "BMKG" ||
    filterUpper === "USGS" ||
    filterUpper === "BNPB" ||
    filterUpper === "PVMBG" ||
    filterUpper === "VAAC" ||
    filterUpper === "KEMANUSIAAN" ||
    filterUpper === "BERITA" ||
    filterUpper === "RELAWAN" ||
    filterUpper === "OSINT"
  ) {
    classified = classified.filter((i) => i.sourceType === filterUpper);
  }

  const bmkgOnline =
    ext.bmkgStatus === "live" ||
    ext.bmkgNowcastStatus === "live" ||
    ext.bmkgNowcastStatus === "cached" ||
    ext.usgsStatus === "live" ||
    ext.usgsStatus === "cached" ||
    ext.bnpbStatus === "live" ||
    ext.bnpbStatus === "cached" ||
    ext.pvmbgStatus === "live" ||
    ext.pvmbgStatus === "cached" ||
    ext.vaacStatus === "live" ||
    ext.vaacStatus === "cached";
  const beritaOnline =
    ext.beritaStatus === "live" ||
    ext.beritaStatus === "cached" ||
    ext.kemanusiaanStatus === "live" ||
    ext.kemanusiaanStatus === "cached";
  const connectionStatus: "online" | "partial" | "offline" =
    bmkgOnline && beritaOnline
      ? "online"
      : bmkgOnline || beritaOnline
        ? "partial"
        : "offline";

  const visibleIds = new Set(classified.map((i) => i.id));
  const visibleNewIncidentIds = lastCycleNewIncidentIds.filter((id) =>
    visibleIds.has(id)
  );
  const nextRefreshAt = new Date(
    ext.fetchedAtMs + LIVE_REFRESH_TTL_MS
  ).toISOString();
  const refreshIntervalSec = Math.floor(LIVE_REFRESH_TTL_MS / 1000);
  const refreshMeta: LiveRefreshMeta = {
    fetchedAt: ext.fetchedAt,
    nextRefreshAt,
    refreshIntervalSec,
    newIncidentIds: visibleNewIncidentIds,
    sourcesStatus: ext.sourcesStatus,
  };

  const response: LiveIncidentsResponse = {
    ok: true,
    mode: "live",
    period,
    connectionStatus,
    fetchedAt: ext.fetchedAt,
    nextRefreshAt,
    refreshIntervalSec,
    newIncidentIds: visibleNewIncidentIds,
    sourcesStatus: ext.sourcesStatus,
    refreshMeta,
    sources: {
      bmkg: { status: ext.bmkgStatus, count: ext.bmkgIncidents.length },
      bmkgNowcast: {
        status: ext.bmkgNowcastStatus,
        count: ext.bmkgNowcastIncidents.length,
      },
      usgs: { status: ext.usgsStatus, count: ext.usgsIncidents.length },
      bnpb: { status: ext.bnpbStatus, count: ext.bnpbIncidents.length },
      pvmbg: { status: ext.pvmbgStatus, count: ext.pvmbgIncidents.length },
      vaac: { status: ext.vaacStatus, count: ext.vaacIncidents.length },
      kemanusiaan: {
        status: ext.kemanusiaanStatus,
        count: ext.kemanusiaanIncidents.length,
      },
      berita: { status: ext.beritaStatus, count: ext.beritaIncidents.length },
      relawan: { status: "db", count: relawanIncidents.length },
      osint: { status: "db", count: osintIncidents.length },
    },
    vaacAdvisories: ext.vaacAdvisories,
    pvmbgCatalog: ext.pvmbgCatalog,
    regionCounts: {
      diy: diyCount,
      nasional: nasionalCount,
    },
    tierCounts,
    lifecycleCounts,
    incidents: classified,
  };

  if (options.includeAudit) {
    response.rejectedAudit = rejectedAuditList;
  }

  return response;
}
