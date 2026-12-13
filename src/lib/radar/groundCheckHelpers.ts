import type { QrdPlanResult } from "@/lib/engines/qrd";
import { PWM_38_LIST } from "@/lib/live/pwm-roadmap";
import {
  HAZARD_LABELS_ID,
  formatIncidentTimeShort,
} from "@/lib/radar/commandHelpers";
import type {
  HazardType,
  IncidentRecord,
} from "@/lib/types/incident";

export type GroundCheckAssignmentStatus =
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "CONFIRMED_DISASTER"
  | "CONFIRMED_SAFE"
  | "EXPIRED";

export type GroundCheckConfirmedSource = "RELAWAN" | "BERITA_RESMI" | "OTORITAS";

export interface GroundCheckAssignmentClientDto {
  id: string;
  incidentId: string;
  incidentTitle: string;
  regionName: string;
  hazardType: string;
  assignedUnit: string;
  assigneeName: string;
  assigneeContact: string | null;
  deadlineMinutes: number;
  checklist: string[];
  notes: string | null;
  status: GroundCheckAssignmentStatus;
  resultSummary: string | null;
  confirmedHazardType: string | null;
  confirmedAffected: number | null;
  confirmedDisplaced: number | null;
  confirmedSource: GroundCheckConfirmedSource | null;
  createdAt: string;
  updatedAt: string;
  fieldReportUrl: string;
  whatsappMessage: string;
  radioScript: string;
  /** N21-3: `true` bila server menyamarkan nama/kontak/catatan petugas karena penampil tidak berwenang. */
  personalDataRedacted?: boolean;
}

/** Nama unit + (nama petugas) untuk teks status; nama petugas dihilangkan bila disamarkan server (N21-3). */
export function describeGroundCheckAssignee(
  assignment: Pick<GroundCheckAssignmentClientDto, "assignedUnit" | "assigneeName" | "personalDataRedacted">
): string {
  return assignment.personalDataRedacted
    ? assignment.assignedUnit
    : `${assignment.assignedUnit} (${assignment.assigneeName})`;
}

export const DEFAULT_GROUND_CHECK_CHECKLIST = [
  "genangan_banjir",
  "longsor_pohon_tumbang",
  "kerusakan_rumah_akses",
  "korban_pengungsi",
  "foto_dan_gps",
] as const;

export const GROUND_CHECK_CHECKLIST_ITEMS: ReadonlyArray<{
  key: (typeof DEFAULT_GROUND_CHECK_CHECKLIST)[number];
  label: string;
}> = [
  {
    key: "genangan_banjir",
    label: "Cek genangan / luapan air / banjir bandang",
  },
  {
    key: "longsor_pohon_tumbang",
    label: "Cek tebing longsor / pohon tumbang",
  },
  {
    key: "kerusakan_rumah_akses",
    label: "Cek kerusakan rumah warga, jembatan, & akses jalan",
  },
  {
    key: "korban_pengungsi",
    label: "Cek ada/tidaknya korban jiwa, luka, & warga mengungsi",
  },
  {
    key: "foto_dan_gps",
    label: "Kirim foto kondisi lapangan & titik GPS via /field",
  },
];

export const GROUND_CHECK_CHECKLIST_LABELS: Record<string, string> =
  Object.fromEntries(
    GROUND_CHECK_CHECKLIST_ITEMS.map((item) => [item.key, item.label])
  );

export const GROUND_CHECK_DEADLINE_OPTIONS = [30, 45, 60] as const;

export const ALL_12_HAZARD_OPTIONS: ReadonlyArray<{
  value: HazardType;
  label: string;
}> = (Object.keys(HAZARD_LABELS_ID) as HazardType[]).map((key) => ({
  value: key,
  label: HAZARD_LABELS_ID[key],
}));

export type GroundCheckUiState =
  | "UNASSIGNED"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "CONFIRMED_DISASTER"
  | "CONFIRMED_BY_NEWS"
  | "CONFIRMED_SAFE"
  | "NOT_APPLICABLE";

export interface GroundCheckUiResolution {
  state: GroundCheckUiState;
  isNowcast: boolean;
  showCard: boolean;
  needsConfirmationBeforeQrd: boolean;
  headerBadgeLabel: string | null;
  headerBadgeClassName: string | null;
  impactSectionSubheader: string | null;
  primaryFooterAction: "ground-check" | "qrd-dispatch";
  primaryFooterLabel: string;
}

export function isBmkgNowcastIncident(
  inc: Pick<
    IncidentRecord,
    | "id"
    | "mode"
    | "sourceType"
    | "authorityCode"
    | "sourceName"
    | "officialStatus"
    | "capMeta"
  >
): boolean {
  if (inc.mode !== "live") return false;
  if (inc.capMeta?.isNowcast) return true;
  if (inc.id.toLowerCase().includes("nowcast")) return true;
  if (inc.sourceName.toLowerCase().includes("nowcast")) return true;
  if (inc.officialStatus?.toLowerCase().includes("nowcast")) return true;
  return false;
}

export function resolveGroundCheckUiState(
  inc: IncidentRecord,
  assignment: GroundCheckAssignmentClientDto | null
): GroundCheckUiResolution {
  if (inc.mode !== "live") {
    return {
      state: "NOT_APPLICABLE",
      isNowcast: false,
      showCard: false,
      needsConfirmationBeforeQrd: false,
      headerBadgeLabel: null,
      headerBadgeClassName: null,
      impactSectionSubheader: null,
      primaryFooterAction: "qrd-dispatch",
      primaryFooterLabel: "Kerahkan Relawan (QRD) & Terbitkan Surat Tugas",
    };
  }

  const isNowcast = isBmkgNowcastIncident(inc);

  if (
    assignment?.status === "CONFIRMED_DISASTER" ||
    inc.confirmationState === "CONFIRMED_BY_VOLUNTEER"
  ) {
    return {
      state: "CONFIRMED_DISASTER",
      isNowcast,
      showCard: true,
      needsConfirmationBeforeQrd: false,
      headerBadgeLabel: "Bencana Terkonfirmasi",
      headerBadgeClassName:
        "border border-emerald-500 bg-emerald-100 text-emerald-950",
      impactSectionSubheader:
        "Dampak Terkonfirmasi Lapangan (Relawan MDMC)",
      primaryFooterAction: "qrd-dispatch",
      primaryFooterLabel: "Kerahkan Relawan (QRD) & Terbitkan Surat Tugas",
    };
  }

  if (
    assignment?.status === "CONFIRMED_SAFE" ||
    inc.confirmationState === "CONFIRMED_SAFE"
  ) {
    return {
      state: "CONFIRMED_SAFE",
      isNowcast,
      showCard: true,
      needsConfirmationBeforeQrd: true,
      headerBadgeLabel: "Terkonfirmasi Aman (Pantau Cuaca)",
      headerBadgeClassName:
        "border border-emerald-400 bg-emerald-50 text-emerald-900",
      impactSectionSubheader:
        "Potensi Paparan Indikatif Awal (Kondisi Lapangan Terkonfirmasi Aman)",
      primaryFooterAction: "ground-check",
      primaryFooterLabel:
        "Tugaskan Relawan Konfirmasi Lapangan (Ground Check)",
    };
  }

  if (inc.confirmationState === "CONFIRMED_BY_NEWS") {
    return {
      state: "CONFIRMED_BY_NEWS",
      isNowcast,
      showCard: true,
      needsConfirmationBeforeQrd: false,
      headerBadgeLabel: "Bencana Terkonfirmasi",
      headerBadgeClassName:
        "border border-emerald-500 bg-emerald-100 text-emerald-950",
      impactSectionSubheader: isNowcast
        ? "Dampak Terkonfirmasi (Fusi BMKG × Berita Resmi)"
        : null,
      primaryFooterAction: "qrd-dispatch",
      primaryFooterLabel: "Kerahkan Relawan (QRD) & Terbitkan Surat Tugas",
    };
  }

  if (
    assignment?.status === "IN_PROGRESS" ||
    inc.confirmationState === "IN_PROGRESS"
  ) {
    return {
      state: "IN_PROGRESS",
      isNowcast,
      showCard: true,
      needsConfirmationBeforeQrd: true,
      headerBadgeLabel: "Peringatan Dini · Relawan Ditugaskan",
      headerBadgeClassName:
        "border border-sky-400 bg-amber-300 text-slate-950",
      impactSectionSubheader:
        "Potensi Paparan Indikatif (Menunggu Konfirmasi Lapangan)",
      primaryFooterAction: "ground-check",
      primaryFooterLabel:
        "Input Hasil Konfirmasi Relawan (Ground Check)",
    };
  }

  if (
    assignment?.status === "ASSIGNED" ||
    inc.confirmationState === "ASSIGNED"
  ) {
    return {
      state: "ASSIGNED",
      isNowcast,
      showCard: true,
      needsConfirmationBeforeQrd: true,
      headerBadgeLabel: "Peringatan Dini · Relawan Ditugaskan",
      headerBadgeClassName:
        "border border-amber-400 bg-amber-300 text-slate-950",
      impactSectionSubheader:
        "Potensi Paparan Indikatif (Menunggu Konfirmasi Lapangan)",
      primaryFooterAction: "ground-check",
      primaryFooterLabel:
        "Input Hasil Konfirmasi Relawan (Ground Check)",
    };
  }

  if (isNowcast || inc.confirmationState === "UNCONFIRMED_EARLY_WARNING") {
    return {
      state: "UNASSIGNED",
      isNowcast,
      showCard: true,
      needsConfirmationBeforeQrd: true,
      headerBadgeLabel: "Peringatan Dini · Perlu Konfirmasi",
      headerBadgeClassName:
        "border border-amber-400 bg-amber-300 text-slate-950",
      impactSectionSubheader:
        "Potensi Paparan Indikatif (Menunggu Konfirmasi Lapangan)",
      primaryFooterAction: "ground-check",
      primaryFooterLabel:
        "Tugaskan Relawan Konfirmasi Lapangan (Ground Check)",
    };
  }

  return {
    state: "NOT_APPLICABLE",
    isNowcast: false,
    showCard: Boolean(assignment),
    needsConfirmationBeforeQrd: false,
    headerBadgeLabel: null,
    headerBadgeClassName: null,
    impactSectionSubheader: null,
    primaryFooterAction: "qrd-dispatch",
    primaryFooterLabel: "Kerahkan Relawan (QRD) & Terbitkan Surat Tugas",
  };
}

const DIY_KAB_UNITS: ReadonlyArray<{ match: RegExp; kab: string; unit: string }> = [
  { match: /\bsleman\b/i, kab: "Sleman", unit: "TRC MDMC PDM Sleman" },
  { match: /\bbantul\b/i, kab: "Bantul", unit: "TRC MDMC PDM Bantul" },
  {
    match: /\b(?:kota\s+yogyakarta|kota\s+jogja|yogyakarta)\b/i,
    kab: "Kota Yogyakarta",
    unit: "TRC MDMC PDM Kota Yogyakarta",
  },
  {
    match: /\bkulon\s*progo\b/i,
    kab: "Kulon Progo",
    unit: "TRC MDMC PDM Kulon Progo",
  },
  {
    match: /\bgunung\s*kidul\b/i,
    kab: "Gunungkidul",
    unit: "TRC MDMC PDM Gunungkidul",
  },
];

function normalizeRegionText(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .toLowerCase()
    .replace(/\bpwm\b/g, "")
    .replace(/\bsumatera\b/g, "sumatra")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function recommendVerificationUnitClient(
  inc: Pick<
    IncidentRecord,
    "regionScope" | "provinceName" | "kabupatenNames" | "title"
  >
): {
  unit: string;
  regionName: string;
  defaultAssigneeName: string;
} {
  const combined = [
    inc.provinceName ?? "",
    ...(inc.kabupatenNames ?? []),
    inc.title,
  ]
    .filter(Boolean)
    .join(" ");

  const isDiy =
    inc.regionScope === "DIY" ||
    /\b(daerah istimewa yogyakarta|d\.?i\.?\s*yogyakarta|sleman|bantul|kulon\s*progo|gunung\s*kidul)\b/i.test(
      inc.provinceName ?? combined
    );

  if (isDiy) {
    for (const item of DIY_KAB_UNITS) {
      if (item.match.test(combined)) {
        return {
          unit: item.unit,
          regionName: `${item.kab}, DIY`,
          defaultAssigneeName: `Koordinator TRC ${item.kab} (Fiktif)`,
        };
      }
    }
    return {
      unit: "TRC MDMC PWM DIY",
      regionName: "Daerah Istimewa Yogyakarta",
      defaultAssigneeName: "Koordinator TRC PWM DIY (Fiktif)",
    };
  }

  const normProv = normalizeRegionText(inc.provinceName);
  const normCombined = normalizeRegionText(combined);
  let matchedPwmName: string | null = null;

  for (const pwm of PWM_38_LIST) {
    if (pwm.code === "ID-YO") continue;
    const pwmNorm = normalizeRegionText(pwm.name);
    if (
      (normProv && (normProv === pwmNorm || normProv.includes(pwmNorm))) ||
      normCombined.includes(pwmNorm)
    ) {
      matchedPwmName = pwm.name;
      break;
    }
  }

  const cleanProvince =
    matchedPwmName?.replace(/^PWM\s+/i, "").trim() ||
    inc.provinceName?.trim() ||
    inc.kabupatenNames[0]?.trim() ||
    "Wilayah Setempat";

  const firstSpecificKab = inc.kabupatenNames.find(
    (k) =>
      k.trim().length > 0 &&
      normalizeRegionText(k) !== normalizeRegionText(cleanProvince) &&
      !/^nasional|indonesia$/i.test(k.trim())
  );

  const regionName = firstSpecificKab
    ? `${firstSpecificKab}, ${cleanProvince}`
    : cleanProvince;

  const unit = matchedPwmName
    ? `TRC MDMC ${matchedPwmName}`
    : `TRC MDMC PWM ${cleanProvince}`;

  return {
    unit,
    regionName,
    defaultAssigneeName: `Koordinator TRC ${cleanProvince} (Fiktif)`,
  };
}

export function formatGroundCheckCountdown(
  createdAtIso: string,
  deadlineMinutes: number,
  nowMs: number
): {
  label: string;
  expired: boolean;
  remainingSec: number;
} {
  const createdMs = Date.parse(createdAtIso);
  if (!Number.isFinite(createdMs)) {
    return {
      label: `Batas lapor ${deadlineMinutes} menit`,
      expired: false,
      remainingSec: deadlineMinutes * 60,
    };
  }
  const deadlineMs = createdMs + Math.max(1, deadlineMinutes) * 60_000;
  const remainingMs = deadlineMs - nowMs;
  if (remainingMs <= 0) {
    return {
      label: "Melewati batas waktu lapor",
      expired: true,
      remainingSec: 0,
    };
  }
  const remainingSec = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return {
    label: `Sisa ${mins} mnt ${String(secs).padStart(2, "0")} dtk (batas ${deadlineMinutes} mnt)`,
    expired: false,
    remainingSec,
  };
}

export interface BmkgCapDisplayInfo {
  isNowcast: true;
  sentWib: string;
  effectiveWib: string | null;
  expiresWib: string | null;
  urgency: string | null;
  capSeverity: string | null;
  certainty: string | null;
  areaDesc: string | null;
  primaryOfficialUrl: string | null;
  rawCapXmlUrl: string | null;
}

function isValidHttpUrl(raw?: string | null): raw is string {
  return Boolean(raw && /^https?:\/\//i.test(raw.trim()));
}

export function resolveBmkgCapDisplay(
  inc: IncidentRecord
): BmkgCapDisplayInfo | null {
  if (!isBmkgNowcastIncident(inc)) return null;
  const meta = inc.capMeta;

  const sentWib =
    meta?.sentWib ||
    (meta?.sentIso ? formatIncidentTimeShort(meta.sentIso) : null) ||
    formatIncidentTimeShort(inc.occurredAt);
  const effectiveWib =
    meta?.effectiveWib ||
    (meta?.effectiveIso ? formatIncidentTimeShort(meta.effectiveIso) : null);
  const expiresWib =
    meta?.expiresWib ||
    (meta?.expiresIso ? formatIncidentTimeShort(meta.expiresIso) : null);

  const webUrl = isValidHttpUrl(meta?.webUrl) ? meta.webUrl.trim() : null;
  const rawCapUrl = isValidHttpUrl(meta?.rawCapUrl)
    ? meta.rawCapUrl.trim()
    : null;
  const fallbackSourceUrl = isValidHttpUrl(inc.sourceUrl)
    ? inc.sourceUrl.trim()
    : null;

  const primaryOfficialUrl = webUrl ?? fallbackSourceUrl ?? rawCapUrl;
  const rawCapXmlUrl =
    rawCapUrl && rawCapUrl !== primaryOfficialUrl
      ? rawCapUrl
      : rawCapUrl ?? (fallbackSourceUrl?.endsWith(".xml") ? fallbackSourceUrl : null);

  return {
    isNowcast: true,
    sentWib,
    effectiveWib,
    expiresWib,
    urgency: meta?.urgency ?? null,
    capSeverity: meta?.capSeverity ?? null,
    certainty: meta?.certainty ?? null,
    areaDesc: meta?.areaDesc ?? null,
    primaryOfficialUrl,
    rawCapXmlUrl,
  };
}

export function formatFooterQrdStatusSummary(
  qrdPlan: QrdPlanResult | null,
  qrdLoading: boolean,
  activeRoleJabatan: string
): {
  isNational: boolean;
  coordinationLabel: string | null;
  text: string;
} {
  if (qrdLoading) {
    return {
      isNational: false,
      coordinationLabel: null,
      text: "Menyiapkan koordinasi unit QRD...",
    };
  }

  if (qrdPlan?.routingScope === "national_pwm" && qrdPlan.nationalRouting) {
    const label = qrdPlan.nationalRouting.coordinationLabel;
    return {
      isNational: true,
      coordinationLabel: label,
      text: `${label} · ${activeRoleJabatan}`,
    };
  }

  const topUnits = (qrdPlan?.selectedUnits ?? []).slice(0, 5);
  if (topUnits[0]) {
    return {
      isNational: false,
      coordinationLabel: null,
      text: `QRD Siap: ${topUnits.length} unit (ETA ±${topUnits[0].estimatedMinutes} mnt) · ${activeRoleJabatan}`,
    };
  }

  return {
    isNational: false,
    coordinationLabel: null,
    text: `Peran aktif: ${activeRoleJabatan}`,
  };
}

export interface FieldAssignmentPrefill {
  kabupaten: string;
  kapanewon: string;
  kalurahan: string;
  hazardType: string;
  reporterName: string;
  reporterUnit: string;
  summaryPlaceholder: string;
}

const VALID_HAZARD_SET: ReadonlySet<string> = new Set(
  Object.keys(HAZARD_LABELS_ID)
);

export function resolveFieldFormPrefillFromAssignment(
  assignment: GroundCheckAssignmentClientDto
): FieldAssignmentPrefill {
  const parts = assignment.regionName
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

  let kabupaten = assignment.regionName.trim() || "Sleman";
  let kapanewon = "-";
  let kalurahan = parts[0] || kabupaten;

  // Normalisasi nama kabupaten DIY jika regionName berbentuk "Sleman, DIY"
  if (parts.length >= 2 && /^(?:diy|daerah istimewa yogyakarta)$/i.test(parts[1]!)) {
    kabupaten = parts[0]!;
    kalurahan = parts[0]!;
    kapanewon = parts[0]!;
  } else if (parts.length >= 2) {
    kabupaten = assignment.regionName.trim();
    kapanewon = parts[0]!;
    kalurahan = parts[0]!;
  } else {
    kabupaten = assignment.regionName.trim();
    kapanewon = assignment.regionName.trim();
    kalurahan = assignment.regionName.trim();
  }

  const hazardType = VALID_HAZARD_SET.has(assignment.hazardType)
    ? assignment.hazardType
    : "cuaca_ekstrem";

  return {
    kabupaten,
    kapanewon,
    kalurahan,
    hazardType,
    // N21-3: bila nama petugas disamarkan server, jangan menyalin label samaran — pelapor mengisi namanya sendiri.
    reporterName: assignment.personalDataRedacted ? "" : assignment.assigneeName || "Relawan TRC Fiktif MDMC",
    reporterUnit: assignment.assignedUnit || "TRC MDMC Wilayah",
    summaryPlaceholder: `Laporkan hasil konfirmasi lapangan untuk "${assignment.incidentTitle}" di ${assignment.regionName}...`,
  };
}
