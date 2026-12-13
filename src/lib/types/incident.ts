import type { Feature, MultiPolygon, Polygon } from "geojson";
import type { ImpactAssessment } from "@/lib/live/impact/impactTypes";

export type HazardType =
  | "banjir"
  | "banjir_bandang"
  | "lahar_dingin"
  | "longsor"
  | "gempa"
  | "tsunami"
  | "likuifaksi"
  | "erupsi"
  | "cuaca_ekstrem"
  | "gelombang_ekstrem"
  | "kekeringan"
  | "karhutla";

export type IncidentSourceType =
  | "BMKG"
  | "USGS"
  | "BNPB"
  | "PVMBG"
  | "VAAC"
  | "KEMANUSIAAN"
  | "BERITA"
  | "RELAWAN"
  | "OSINT"
  | "SIMULASI";

export type IncidentAuthorityCode =
  | "BMKG"
  | "USGS"
  | "BNPB"
  | "PVMBG"
  | "VAAC"
  | "GDACS"
  | "RELIEFWEB"
  | "MEDIA"
  | "RELAWAN"
  | "OSINT";

export type LivePeriodFilter = "LIVE" | "6H" | "24H" | "7D" | "30D";

export type TrustTier =
  | "TIER_1_OTORITAS"
  | "TIER_2_TERKONFIRMASI"
  | "TIER_3_PERLU_VERIFIKASI";

export type GeoPrecision =
  | "kalurahan"
  | "kabupaten"
  | "provinsi"
  | "nasional";

export type LifecycleStatus =
  | "AKTIF_TERKONFIRMASI"
  | "PERLU_VERIFIKASI"
  | "PEMANTAUAN_LANJUTAN"
  | "SELESAI_ARSIP"
  | "DITOLAK_NON_KEJADIAN";

export type NewsRejectCode =
  | "DITOLAK_MITIGASI_PENCEGAHAN"
  | "DITOLAK_TANPA_BUKTI_KEJADIAN"
  | "DITOLAK_LUAR_NEGERI"
  | "DITOLAK_LOKASI_TIDAK_DIKENAL"
  | "DITOLAK_NON_KEJADIAN"
  | "DITOLAK_USANG";

export type CrossCheckResult =
  | "CONFIRMED_ACTIVE"
  | "RESOLVED"
  | "UNCONFIRMED_STALE"
  | "WITHIN_FRESHNESS";

export interface CrossCheckMeta {
  checkedAt: string;
  checkedSources: string[];
  result: CrossCheckResult;
  summary: string;
  freshnessWindowHours?: number;
  ageHours?: number;
  confirmedBy?: string[];
  resolvedBy?: string[];
}

export interface NewsFilterAudit {
  accepted: boolean;
  rejectCode?: NewsRejectCode | null;
  cleanedTitle?: string;
  geoMatched?: {
    region: IncidentRegionScope;
    provinceName: string;
    kabupatenNames: string[];
  } | null;
  score: number;
  reason: string;
  hasResolutionSignal: boolean;
  matchedBlockedDomains: string[];
  matchedHardRejects: string[];
  matchedSoftPenalties: string[];
  matchedEventVerbs: string[];
  matchedImpactCues: string[];
  matchedHazardCues: string[];
  matchedResolutionCues: string[];
}

export interface CorroboratingSource {
  sourceName: string;
  sourceType: IncidentSourceType;
  sourceUrl?: string;
  title: string;
  publishedAt: string;
  authority?: IncidentAuthorityCode;
}

export type IncidentVerificationStatus =
  | "TERVERIFIKASI"
  | "PERLU_VERIFIKASI"
  | "SIMULASI";

export type OsintPlatform =
  | "X/Twitter"
  | "Instagram"
  | "TikTok"
  | "WhatsApp Grup"
  | "RSS Komunitas";

export type OsintVerificationState =
  | "BELUM_DIVERIFIKASI"
  | "TERVERIFIKASI"
  | "HOAKS";

export interface IncidentVulnerableBreakdown {
  lansia: number;
  balita: number;
  ibuHamil: number;
  disabilitas: number;
}

export type IncidentRegionScope = "DIY" | "NASIONAL";

export type IncidentConfirmationState =
  | "UNCONFIRMED_EARLY_WARNING"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "CONFIRMED_BY_VOLUNTEER"
  | "CONFIRMED_BY_NEWS"
  | "CONFIRMED_SAFE";

export interface BmkgCapMeta {
  isNowcast: boolean;
  webUrl?: string;
  rawCapUrl?: string;
  sentIso?: string;
  sentWib?: string;
  effectiveIso?: string;
  effectiveWib?: string;
  expiresIso?: string;
  expiresWib?: string;
  urgency?: string;
  capSeverity?: string;
  certainty?: string;
  areaDesc?: string;
}

export interface VaacPolygonSet {
  observed?: Feature<Polygon | MultiPolygon> | null;
  forecast6h?: Feature<Polygon | MultiPolygon> | null;
  forecast12h?: Feature<Polygon | MultiPolygon> | null;
  forecast18h?: Feature<Polygon | MultiPolygon> | null;
}

export interface VaacAdvisoryMeta {
  advisoryNumber?: string;
  volcanoName: string;
  flightLevel?: string;
  movementText?: string;
  graphicUrl?: string;
  issuedAt: string;
  noVaExpected: boolean;
  terminated: boolean;
  rawIcaoText: string;
  polygons: VaacPolygonSet;
}

export interface VolcanoStatusMeta {
  volcanoName: string;
  activityLevel:
    | "Level I Normal"
    | "Level II Waspada"
    | "Level III Siaga"
    | "Level IV Awas";
  levelNumber: 1 | 2 | 3 | 4;
  dangerRadiusKm: number;
  dataOrigin: "live_magma" | "katalog_pvmbg";
  releasedAt: string;
  elevationM?: number;
}

export interface IncidentRecord {
  id: string;
  mode: "live" | "simulation";
  regionScope?: IncidentRegionScope;
  title: string;
  hazard: HazardType;
  severity: "waspada" | "siaga" | "awas"; // warna resmi BMKG (internal MDMC usulan)
  officialStatus: string | null; // terpisah, hanya dari BMKG/BPBD resmi atau input manusia
  sourceType: IncidentSourceType;
  sourceName: string;
  sourceUrl?: string;
  verificationStatus: IncidentVerificationStatus;
  confirmationState?: IncidentConfirmationState;
  capMeta?: BmkgCapMeta;
  localMention?: string;
  occurredAt: string;
  coordinates: [number, number]; // [lng, lat]
  polygonGeoJson: Feature<Polygon | MultiPolygon>;
  kabupatenCodes: string[];
  kabupatenNames: string[];
  kalurahanNames: string[];
  kalurahanCount: number;
  areaKm2: number;
  corridorKm: number;
  affected: number;
  affectedLow: number;
  affectedHigh: number;
  displaced: number;
  vulnerable: IncidentVulnerableBreakdown;
  summary: string;
  estimationLabel?: string;
  /**
   * N25-5: Penilaian Dampak per bidang (dasar, sumber, fase, keyakinan). INTERNAL MDMC (usulan); `affected*` dan
   * `displaced` di atas diisi dari `impactAssessment.headline` (kompatibel mundur). Tidak pernah salinan status resmi.
   */
  impactAssessment?: ImpactAssessment;
  impactVerified?: boolean;
  mmi?: number;
  damagedHouses?: number;
  submergedHouses?: number | null;
  waterLevelCm?: number | null;
  shakemapUrl?: string | null;
  feltReport?: string | null;
  vaacMeta?: VaacAdvisoryMeta;
  volcanoMeta?: VolcanoStatusMeta;
  specialNote?: string;
  trustTier?: TrustTier;
  trustBadgeLabel?: string;
  corroboratingSources?: CorroboratingSource[];
  geoPrecision?: GeoPrecision;
  provinceName?: string;
  authorityCode?: IncidentAuthorityCode;
  lifecycleStatus?: LifecycleStatus;
  crossCheckMeta?: CrossCheckMeta;
  filterAudit?: NewsFilterAudit;
  osintMeta?: {
    platform: OsintPlatform;
    osintStatus: OsintVerificationState;
  };
}
