import { createHash } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import {
  assessments,
  auditLogs,
  fieldReports,
  fictionalPersonnel,
  worldState,
  type AssessmentRow,
  type FieldReportRow,
} from "@/db/schema";
import { ROLE_MAP, isValidRoleId, type RoleId } from "@/lib/auth/roles";
import { submitReportUp, type ReportUpDto } from "@/lib/engines/lanes";
import { getWorldOperationalFacts } from "@/lib/world/facts";
import { WORLD_START_ISO, hhmmToIso, hhmmToMinutes, isoToHhmm } from "@/lib/time";
import {
  ASSESSMENT_SECTIONS_ORDER,
  evaluateConditionalAlerts,
  type AssessmentSectionKey,
} from "@/lib/constants/ops";

export {
  ASSESSMENT_SECTIONS_ORDER,
  evaluateConditionalAlerts,
  type AssessmentSectionKey,
};

export interface AffectedAreaEntry {
  kalurahan: string;
  kapanewon: string;
  aksesJalan: string;
}

export interface EvacuationSiteEntry {
  namaTitik: string;
  jiwa: number;
  kapasitas: number;
  airDanJamban: string;
}

export interface AumImpactEntry {
  namaAum: string;
  kategori: "sekolah" | "kesehatan" | "masjid" | "gedung_dakwah" | "universitas";
  kondisi: string;
  wargaMuhammadiyahTerdampak: number;
}

export interface AssessmentSectionsPayload {
  I: {
    kejadianTitle: string;
    waktuKejadian: string;
    jenisBencana: string;
    kabupaten: string;
    statusResmiPemerintah: string;
  };
  II: {
    affectedAreas: AffectedAreaEntry[];
  };
  III: {
    lakiLaki: number;
    perempuan: number;
    anakBalita: number;
    lansia: number;
    ibuHamilMenyusui: number;
    disabilitas: number;
    mengungsi: number;
    lukaRingan: number;
    lukaBerat: number;
    meninggal: number;
    hilang: number;
  };
  IV: {
    jembatanRusak: number;
    jalanPutusKm: number;
    listrikPadam: boolean;
    airBersihTerganggu: boolean;
    sinyalSeluler: "normal" | "terganggu" | "putus";
  };
  V: {
    evacuationSites: EvacuationSiteEntry[];
  };
  VI: {
    pangan: string;
    kesehatan: string;
    hunian: string;
    airSanitasi: string;
  };
  VII: {
    pasarTerganggu: boolean;
    puskesmasBeroperasi: boolean;
    sekolahUmumLibur: number;
    catatanEkonomi: string;
  };
  VIII: {
    aumImpacts: AumImpactEntry[];
  };
  IX: {
    relawanLokalAktif: number;
    logistikAwalTersedia: string;
    pdmHasMdmc: boolean;
  };
  X: {
    rekomendasiTindakLanjut: string;
    usulanSkala: string;
  };
}

export interface FieldReportDto {
  id: string;
  clientTempId: string | null;
  kalurahan: string;
  kapanewon: string;
  kabupaten: string;
  hazardType: string;
  reporterName: string;
  reporterUnit: string;
  summary: string;
  severity: "rendah" | "sedang" | "tinggi";
  status: "menunggu_verifikasi" | "terverifikasi";
  verifiedByRole: string | null;
  verifiedByJabatan: string | null;
  verifiedAtWorldTime: string | null;
  submittedByRole: string;
  submittedAtWorldTime: string;
  source: "user" | "world";
  dataStatus: "SIMULASI";
}

export interface AssessmentDto {
  id: string;
  clientTempId: string | null;
  kabupaten: string;
  originUnitId: string;
  hazardType: string;
  windowHours: string;
  sections: AssessmentSectionsPayload;
  conditionalAlerts: string[];
  reportUpId: string | null;
  status: "draf" | "terkirim";
  actorRole: string;
  submittedAtWorldTime: string;
  source: "user" | "world";
  dataStatus: "SIMULASI";
}

export interface SubmitFieldReportInput {
  clientTempId?: string;
  kalurahan: string;
  kapanewon: string;
  kabupaten: string;
  hazardType: string;
  reporterName: string;
  reporterUnit: string;
  summary: string;
  severity?: "rendah" | "sedang" | "tinggi";
  actorRole: string;
  mode?: "live" | "simulation";
}

export type SubmitFieldReportResult =
  | { ok: true; httpStatus: 201 | 200; report: FieldReportDto; deduplicated: boolean }
  | { ok: false; httpStatus: 403 | 422; code: string; error: string };

export interface VerifyFieldReportInput {
  reportId: string;
  actorRole: string;
}

export type VerifyFieldReportResult =
  | { ok: true; httpStatus: 200; report: FieldReportDto }
  | { ok: false; httpStatus: 403 | 404 | 422; code: string; error: string };

export interface SubmitAssessmentInput {
  clientTempId?: string;
  kabupaten: string;
  originUnitId: string;
  hazardType: string;
  windowHours?: string;
  sections: AssessmentSectionsPayload;
  actorRole: string;
}

export type SubmitAssessmentResult =
  | {
      ok: true;
      httpStatus: 201 | 200;
      assessment: AssessmentDto;
      reportUp: ReportUpDto | null;
      deduplicated: boolean;
    }
  | { ok: false; httpStatus: 403 | 422; code: string; error: string };

const VERIFIER_ROLES: ReadonlySet<RoleId> = new Set<RoleId>([
  "admin_pusat",
  "operator_pusat",
  "ketua_mdmc_diy",
  "operator_diy",
  "operator_sleman",
  "operator_bantul",
  "koordinator_sleman",
]);

async function getCurrentWorldMeta(db: MdisDb): Promise<{
  worldTime: string;
  hhmm: string;
  seed: number;
}> {
  const rows = await db
    .select({ currentTime: worldState.currentTime, seed: worldState.seed })
    .from(worldState)
    .where(eq(worldState.id, 1))
    .limit(1);
  const worldTime = rows[0]?.currentTime ?? WORLD_START_ISO;
  return {
    worldTime,
    hhmm: isoToHhmm(worldTime),
    seed: rows[0]?.seed ?? 2026,
  };
}

function deterministicId(prefix: string, seedText: string): string {
  const digest = createHash("sha256").update(seedText).digest("hex").slice(0, 12);
  return `${prefix}_${digest}`;
}

function mapFieldReportRow(row: FieldReportRow): FieldReportDto {
  const verifiedRole =
    row.verifiedByRole && isValidRoleId(row.verifiedByRole)
      ? ROLE_MAP[row.verifiedByRole].jabatan
      : null;

  return {
    id: row.id,
    clientTempId: row.clientTempId ?? null,
    kalurahan: row.kalurahan,
    kapanewon: row.kapanewon,
    kabupaten: row.kabupaten,
    hazardType: row.hazardType,
    reporterName: row.reporterName,
    reporterUnit: row.reporterUnit,
    summary: row.summary,
    severity:
      row.severity === "rendah" || row.severity === "tinggi"
        ? row.severity
        : "sedang",
    status:
      row.status === "terverifikasi" ? "terverifikasi" : "menunggu_verifikasi",
    verifiedByRole: row.verifiedByRole ?? null,
    verifiedByJabatan: verifiedRole,
    verifiedAtWorldTime: row.verifiedAtWorldTime ?? null,
    submittedByRole: row.submittedByRole,
    submittedAtWorldTime: row.submittedAtWorldTime,
    source: row.source === "world" ? "world" : "user",
    dataStatus: "SIMULASI",
  };
}

function mapAssessmentRow(row: AssessmentRow): AssessmentDto {
  const sections = JSON.parse(row.sectionsJson) as AssessmentSectionsPayload;
  return {
    id: row.id,
    clientTempId: row.clientTempId ?? null,
    kabupaten: row.kabupaten,
    originUnitId: row.originUnitId,
    hazardType: row.hazardType,
    windowHours: row.windowHours,
    sections,
    conditionalAlerts: evaluateConditionalAlerts(sections),
    reportUpId: row.reportUpId ?? null,
    status: row.status === "draf" ? "draf" : "terkirim",
    actorRole: row.actorRole,
    submittedAtWorldTime: row.submittedAtWorldTime,
    source: row.source === "world" ? "world" : "user",
    dataStatus: "SIMULASI",
  };
}

async function buildProjectedWorldFieldReports(
  db: MdisDb,
  hhmm: string
): Promise<FieldReportDto[]> {
  const mins = hhmmToMinutes(hhmm);
  const items: FieldReportDto[] = [];

  if (mins >= hhmmToMinutes("08:10")) {
    const sampleVol = await db
      .select({ name: fictionalPersonnel.name })
      .from(fictionalPersonnel)
      .where(eq(fictionalPersonnel.kabupaten, "Sleman"))
      .limit(1);
    const reporterName = sampleVol[0]?.name
      ? `${sampleVol[0].name} (Relawan Fiktif)`
      : "Relawan Fiktif PRM Glagaharjo";

    const verified = mins >= hhmmToMinutes("08:15");
    items.push({
      id: "world_field_0815_glagaharjo",
      clientTempId: null,
      kalurahan: "Glagaharjo",
      kapanewon: "Cangkringan",
      kabupaten: "Sleman",
      hazardType: "lahar_dingin",
      reporterName,
      reporterUnit: "PRM Glagaharjo / Relawan MDMC Sleman",
      summary:
        "Jembatan dusun hulu Kali Gendol tertimbun material pasir lahar dingin; warga dusun sisi timur mulai bergerak ke titik kumpul SD Muhammadiyah Cangkringan (SIMULASI).",
      severity: "tinggi",
      status: verified ? "terverifikasi" : "menunggu_verifikasi",
      verifiedByRole: verified ? "koordinator_sleman" : null,
      verifiedByJabatan: verified
        ? ROLE_MAP.koordinator_sleman.jabatan
        : null,
      verifiedAtWorldTime: verified ? hhmmToIso("08:15") : null,
      submittedByRole: "relawan_sleman",
      submittedAtWorldTime: hhmmToIso("08:10"),
      source: "world",
      dataStatus: "SIMULASI",
    });
  }

  if (mins >= hhmmToMinutes("13:00")) {
    const sampleBantul = await db
      .select({ name: fictionalPersonnel.name })
      .from(fictionalPersonnel)
      .where(eq(fictionalPersonnel.kabupaten, "Bantul"))
      .limit(1);
    const reporterBantul = sampleBantul[0]?.name
      ? `${sampleBantul[0].name} (Relawan Fiktif)`
      : "Relawan Fiktif MDMC Bantul";

    items.push({
      id: "world_field_1300_srihardono",
      clientTempId: null,
      kalurahan: "Srihardono",
      kapanewon: "Pundong",
      kabupaten: "Bantul",
      hazardType: "banjir",
      reporterName: reporterBantul,
      reporterUnit: "PCM Pundong / MDMC PDM Bantul",
      summary:
        "Luapan Kali Opak dan Kali Oyo merendam permukiman bantaran Pundong–Imogiri setinggi 60–110 cm; dibutuhkan perahu karet untuk evakuasi lansia (SIMULASI).",
      severity: "tinggi",
      status: "terverifikasi",
      verifiedByRole: "operator_bantul",
      verifiedByJabatan: ROLE_MAP.operator_bantul.jabatan,
      verifiedAtWorldTime: hhmmToIso("13:05"),
      submittedByRole: "operator_bantul",
      submittedAtWorldTime: hhmmToIso("13:00"),
      source: "world",
      dataStatus: "SIMULASI",
    });
  }

  return items;
}

async function buildProjectedWorldAssessments(
  db: MdisDb,
  hhmm: string
): Promise<AssessmentDto[]> {
  const mins = hhmmToMinutes(hhmm);
  if (mins < hhmmToMinutes("08:30")) {
    return [];
  }

  const facts = await getWorldOperationalFacts(db);
  const slemanAffected = facts.slemanImpact?.affectedPeople ?? 2185;
  const slemanDisplaced = facts.slemanImpact?.displacedPeople ?? 656;
  const slemanInjured = facts.slemanImpact?.injuredPeople ?? 9;
  const slemanChildren = facts.slemanImpact?.childrenCount ?? 655;
  const slemanKalList =
    facts.slemanImpact?.kalurahanList.length
      ? facts.slemanImpact.kalurahanList
      : ["Glagaharjo", "Kepuharjo", "Umbulharjo", "Argomulyo", "Hargobinangun"];

  const sections: AssessmentSectionsPayload = {
    I: {
      kejadianTitle: "Kaji Cepat 3–12 Jam Lahar Dingin Koridor Merapi (Sleman)",
      waktuKejadian: "2026-12-07T08:10:00+07:00",
      jenisBencana: "lahar_dingin",
      kabupaten: "Sleman",
      statusResmiPemerintah:
        "Belum diinput manual (Status Resmi BMKG/PVMBG/BPBD terpisah dari Internal MDMC)",
    },
    II: {
      affectedAreas: slemanKalList.slice(0, 5).map((kal) => ({
        kalurahan: kal,
        kapanewon: kal === "Hargobinangun" ? "Pakem" : "Cangkringan",
        aksesJalan:
          kal === "Glagaharjo"
            ? "Jembatan dusun tertimbun pasir lahar"
            : "Terbatas — lalu lintas dialihkan",
      })),
    },
    III: {
      lakiLaki: Math.round(slemanDisplaced * 0.49),
      perempuan: slemanDisplaced - Math.round(slemanDisplaced * 0.49),
      anakBalita: Math.round(slemanChildren * 0.3),
      lansia: Math.round(slemanDisplaced * 0.14),
      ibuHamilMenyusui: Math.round(slemanDisplaced * 0.04),
      disabilitas: Math.round(slemanDisplaced * 0.025),
      mengungsi: slemanDisplaced,
      lukaRingan: Math.max(1, slemanInjured - 2),
      lukaBerat: Math.min(2, slemanInjured),
      meninggal: 0,
      hilang: 0,
    },
    IV: {
      jembatanRusak: 2,
      jalanPutusKm: 1.8,
      listrikPadam: false,
      airBersihTerganggu: true,
      sinyalSeluler: "terganggu",
    },
    V: {
      evacuationSites: [
        {
          namaTitik: "SD Muhammadiyah Cangkringan (SIMULASI)",
          jiwa: Math.round(slemanDisplaced * 0.55),
          kapasitas: 450,
          airDanJamban: "Tersedia awal, perlu tambahan tandon air 15 L/org/hari",
        },
        {
          namaTitik: "Masjid Muhammadiyah Pakem (SIMULASI)",
          jiwa: slemanDisplaced - Math.round(slemanDisplaced * 0.55),
          kapasitas: 350,
          airDanJamban: "Memadai untuk 24 jam pertama",
        },
      ],
    },
    VI: {
      pangan: `${(slemanDisplaced * 3).toLocaleString("id-ID")} porsi/hari dapur umum`,
      kesehatan: `Layanan medis untuk ${slemanInjured} korban luka & pos kesehatan pengungsi`,
      hunian: `${Math.ceil(slemanDisplaced * 3.5).toLocaleString("id-ID")} m² ruang hunian (Sphere 2018 BERSUMBER)`,
      airSanitasi: `${(slemanDisplaced * 15).toLocaleString("id-ID")} L/hari air bersih & ${Math.ceil(slemanDisplaced / 20)} jamban`,
    },
    VII: {
      pasarTerganggu: true,
      puskesmasBeroperasi: true,
      sekolahUmumLibur: 4,
      catatanEkonomi: `Estimasi ${slemanAffected.toLocaleString("id-ID")} jiwa terdampak di koridor penambangan pasir dan pertanian lereng Merapi.`,
    },
    VIII: {
      aumImpacts: [
        {
          namaAum: "SD Muhammadiyah Cangkringan",
          kategori: "sekolah",
          kondisi: "Aman di luar zona bahaya — siap difungsikan sebagai Posyan",
          wargaMuhammadiyahTerdampak: 140,
        },
        {
          namaAum: "Klinik Pratama Muhammadiyah Cangkringan",
          kategori: "kesehatan",
          kondisi: "Beroperasi penuh — titik triase awal & ambulans",
          wargaMuhammadiyahTerdampak: 18,
        },
        {
          namaAum: "Gedung Dakwah Muhammadiyah Sleman",
          kategori: "gedung_dakwah",
          kondisi: "Aman di luar poligon bahaya — rekomendasi lokasi Poskorda",
          wargaMuhammadiyahTerdampak: 0,
        },
      ],
    },
    IX: {
      relawanLokalAktif: 84,
      logistikAwalTersedia: "120 paket sembako, 2 dapur umum, 5 ambulans Sleman",
      pdmHasMdmc: true,
    },
    X: {
      rekomendasiTindakLanjut:
        "Usulkan penetapan Kelas Respons C (Skala Daerah Sleman) kepada PDM Sleman, buka Poskorda di GDM Sleman, dan teruskan Lapor Naik ke PWM DIY & MDMC PP.",
      usulanSkala: "Kelas C (Daerah Sleman) — Internal MDMC (usulan)",
    },
  };

  return [
    {
      id: "world_asesmen_0830_sleman",
      clientTempId: null,
      kabupaten: "Sleman",
      originUnitId: "mdmc_pdm_sleman",
      hazardType: "lahar_dingin",
      windowHours: "3-12 jam",
      sections,
      conditionalAlerts: evaluateConditionalAlerts(sections),
      reportUpId: "world_rep_0830_kajicepat",
      status: "terkirim",
      actorRole: "operator_sleman",
      submittedAtWorldTime: hhmmToIso("08:30"),
      source: "world",
      dataStatus: "SIMULASI",
    },
  ];
}

export async function getFieldReportsSnapshot(db: MdisDb): Promise<{
  worldTime: string;
  hhmm: string;
  items: FieldReportDto[];
  pendingCount: number;
  verifiedCount: number;
  dataStatus: "SIMULASI";
}> {
  const meta = await getCurrentWorldMeta(db);
  const [projected, userRows] = await Promise.all([
    buildProjectedWorldFieldReports(db, meta.hhmm),
    db
      .select()
      .from(fieldReports)
      .orderBy(desc(fieldReports.submittedAtWorldTime)),
  ]);

  const userItems = userRows
    .filter((row) => row.dataStatus !== "LIVE")
    .map(mapFieldReportRow);
  const userIds = new Set(userItems.map((i) => i.id));
  const merged = [
    ...userItems,
    ...projected.filter((p) => !userIds.has(p.id)),
  ];

  return {
    worldTime: meta.worldTime,
    hhmm: meta.hhmm,
    items: merged,
    pendingCount: merged.filter((i) => i.status === "menunggu_verifikasi").length,
    verifiedCount: merged.filter((i) => i.status === "terverifikasi").length,
    dataStatus: "SIMULASI",
  };
}

export async function submitFieldReport(
  db: MdisDb,
  input: SubmitFieldReportInput
): Promise<SubmitFieldReportResult> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk mengirim laporan lapangan.",
    };
  }

  const roleDef = ROLE_MAP[input.actorRole];
  const allowed =
    roleDef.permissions.includes("field:report") ||
    roleDef.permissions.includes("asesmen:submit") ||
    roleDef.permissions.includes("meal:manage");
  if (!allowed) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${roleDef.jabatan}' tidak memiliki izin mengirim laporan lapangan.`,
    };
  }

  if (
    !input.kalurahan.trim() ||
    !input.kabupaten.trim() ||
    input.summary.trim().length < 10
  ) {
    return {
      ok: false,
      httpStatus: 422,
      code: "VALIDATION_ERROR",
      error:
        "Kalurahan, kabupaten, dan ringkasan kondisi lapangan (min. 10 karakter) wajib diisi.",
    };
  }

  // Idempoten sinkronisasi luring via clientTempId
  if (input.clientTempId && input.clientTempId.trim().length > 0) {
    const existing = await db
      .select()
      .from(fieldReports)
      .where(eq(fieldReports.clientTempId, input.clientTempId.trim()))
      .limit(1);
    if (existing[0]) {
      return {
        ok: true,
        httpStatus: 200,
        report: mapFieldReportRow(existing[0]),
        deduplicated: true,
      };
    }
  }

  const meta = await getCurrentWorldMeta(db);
  const existingCount = (await db.select({ id: fieldReports.id }).from(fieldReports))
    .length;
  const id = deterministicId(
    "fld",
    `${meta.worldTime}|${input.kalurahan}|${input.summary}|${existingCount + 1}`
  );

  const isLiveSubmission = input.mode === "live";

  const inserted = await db
    .insert(fieldReports)
    .values({
      id,
      clientTempId: input.clientTempId?.trim() || null,
      kalurahan: input.kalurahan.trim(),
      kapanewon: input.kapanewon.trim() || "-",
      kabupaten: input.kabupaten.trim(),
      hazardType: input.hazardType.trim() || "lahar_dingin",
      reporterName: input.reporterName.trim() || "Relawan Fiktif MDMC",
      reporterUnit: input.reporterUnit.trim() || roleDef.unit,
      summary: input.summary.trim(),
      severity: input.severity ?? "sedang",
      status: "menunggu_verifikasi",
      verifiedByRole: null,
      verifiedAtWorldTime: null,
      submittedByRole: input.actorRole,
      submittedAtWorldTime: meta.worldTime,
      source: isLiveSubmission ? "live_user" : "user",
      dataStatus: isLiveSubmission ? "LIVE" : "SIMULASI",
    })
    .returning();

  await db.insert(auditLogs).values({
    worldTime: meta.worldTime,
    actorRole: input.actorRole,
    action: "field.report_submitted",
    entityType: "field_report",
    entityId: id,
    detailJson: JSON.stringify({
      kalurahan: input.kalurahan,
      kabupaten: input.kabupaten,
      hazardType: input.hazardType,
      offlineSync: Boolean(input.clientTempId),
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    report: mapFieldReportRow(inserted[0]!),
    deduplicated: false,
  };
}

export async function verifyFieldReport(
  db: MdisDb,
  input: VerifyFieldReportInput
): Promise<VerifyFieldReportResult> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk memverifikasi laporan lapangan.",
    };
  }

  if (!VERIFIER_ROLES.has(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${ROLE_MAP[input.actorRole].jabatan}' tidak berwenang memverifikasi laporan lapangan. Diperlukan Koordinator Lapangan atau Operator MDMC.`,
    };
  }

  const meta = await getCurrentWorldMeta(db);
  const existing = await db
    .select()
    .from(fieldReports)
    .where(eq(fieldReports.id, input.reportId))
    .limit(1);

  if (!existing[0]) {
    // Jika yang diverifikasi adalah proyeksi dunia yang masih menunggu verifikasi
    const projected = await buildProjectedWorldFieldReports(db, meta.hhmm);
    const foundProj = projected.find((p) => p.id === input.reportId);
    if (!foundProj) {
      return {
        ok: false,
        httpStatus: 404,
        code: "NOT_FOUND",
        error: `Laporan lapangan '${input.reportId}' tidak ditemukan.`,
      };
    }

    const inserted = await db
      .insert(fieldReports)
      .values({
        id: foundProj.id,
        clientTempId: null,
        kalurahan: foundProj.kalurahan,
        kapanewon: foundProj.kapanewon,
        kabupaten: foundProj.kabupaten,
        hazardType: foundProj.hazardType,
        reporterName: foundProj.reporterName,
        reporterUnit: foundProj.reporterUnit,
        summary: foundProj.summary,
        severity: foundProj.severity,
        status: "terverifikasi",
        verifiedByRole: input.actorRole,
        verifiedAtWorldTime: meta.worldTime,
        submittedByRole: foundProj.submittedByRole,
        submittedAtWorldTime: foundProj.submittedAtWorldTime,
        source: "world",
        dataStatus: "SIMULASI",
      })
      .returning();

    await db.insert(auditLogs).values({
      worldTime: meta.worldTime,
      actorRole: input.actorRole,
      action: "field.report_verified",
      entityType: "field_report",
      entityId: foundProj.id,
      detailJson: JSON.stringify({
        kalurahan: foundProj.kalurahan,
        kabupaten: foundProj.kabupaten,
      }),
      mode: "simulasi",
    });

    return {
      ok: true,
      httpStatus: 200,
      report: mapFieldReportRow(inserted[0]!),
    };
  }

  const updated = await db
    .update(fieldReports)
    .set({
      status: "terverifikasi",
      verifiedByRole: input.actorRole,
      verifiedAtWorldTime: meta.worldTime,
    })
    .where(eq(fieldReports.id, input.reportId))
    .returning();

  await db.insert(auditLogs).values({
    worldTime: meta.worldTime,
    actorRole: input.actorRole,
    action: "field.report_verified",
    entityType: "field_report",
    entityId: input.reportId,
    detailJson: JSON.stringify({
      kalurahan: existing[0].kalurahan,
      kabupaten: existing[0].kabupaten,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 200,
    report: mapFieldReportRow(updated[0]!),
  };
}

export async function getAssessmentsSnapshot(db: MdisDb): Promise<{
  worldTime: string;
  hhmm: string;
  items: AssessmentDto[];
  totalSubmitted: number;
  dataStatus: "SIMULASI";
}> {
  const meta = await getCurrentWorldMeta(db);
  const [projected, userRows] = await Promise.all([
    buildProjectedWorldAssessments(db, meta.hhmm),
    db
      .select()
      .from(assessments)
      .orderBy(desc(assessments.submittedAtWorldTime)),
  ]);

  const userItems = userRows.map(mapAssessmentRow);
  const userIds = new Set(userItems.map((i) => i.id));
  const merged = [
    ...userItems,
    ...projected.filter((p) => !userIds.has(p.id)),
  ];

  return {
    worldTime: meta.worldTime,
    hhmm: meta.hhmm,
    items: merged,
    totalSubmitted: merged.length,
    dataStatus: "SIMULASI",
  };
}

export async function submitAssessment(
  db: MdisDb,
  input: SubmitAssessmentInput
): Promise<SubmitAssessmentResult> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk mengirim Formulir Asesmen I–X.",
    };
  }

  const roleDef = ROLE_MAP[input.actorRole];
  const allowed =
    roleDef.permissions.includes("asesmen:submit") ||
    roleDef.permissions.includes("koordinasi:send");
  if (!allowed) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${roleDef.jabatan}' tidak memiliki izin mengirim kaji cepat / asesmen.`,
    };
  }

  if (
    !input.sections?.I?.kejadianTitle?.trim() ||
    !input.sections?.II?.affectedAreas?.length ||
    !input.sections?.VIII?.aumImpacts
  ) {
    return {
      ok: false,
      httpStatus: 422,
      code: "INCOMPLETE_SECTIONS",
      error:
        "Formulir Asesmen wajib melengkapi seluruh bagian I–X termasuk Bagian II (lokasi terdampak) dan Bagian VIII (kondisi AUM).",
    };
  }

  // Idempoten sinkronisasi luring via clientTempId
  if (input.clientTempId && input.clientTempId.trim().length > 0) {
    const existing = await db
      .select()
      .from(assessments)
      .where(eq(assessments.clientTempId, input.clientTempId.trim()))
      .limit(1);
    if (existing[0]) {
      return {
        ok: true,
        httpStatus: 200,
        assessment: mapAssessmentRow(existing[0]),
        reportUp: null,
        deduplicated: true,
      };
    }
  }

  const meta = await getCurrentWorldMeta(db);
  const existingCount = (await db.select({ id: assessments.id }).from(assessments))
    .length;
  const id = deterministicId(
    "asm",
    `${meta.worldTime}|${input.kabupaten}|${input.sections.I.kejadianTitle}|${existingCount + 1}`
  );

  // Otomatis memicu Lapor Naik (PDM -> PWM -> PP; atau fallback PWM jika PDM tanpa MDMC)
  const reportOriginUnit = input.sections.IX.pdmHasMdmc
    ? input.originUnitId || "mdmc_pdm_sleman"
    : "pdm_uji_tanpa_mdmc";

  const reportUpRes = await submitReportUp(db, {
    reportType: "asesmen_kaji_cepat",
    originUnitId: reportOriginUnit,
    subject: `Asesmen I–X (${input.windowHours ?? "3-12 jam"}): ${input.sections.I.kejadianTitle}`,
    summary: `Kabupaten ${input.kabupaten} (${input.sections.II.affectedAreas.length} wilayah terdampak, ${input.sections.III.mengungsi} pengungsi, ${input.sections.VIII.aumImpacts.length} catatan AUM). Rekomendasi: ${input.sections.X.rekomendasiTindakLanjut}`,
    actorRole: input.actorRole,
  });

  const reportUpDto = reportUpRes.ok ? reportUpRes.reportUp : null;

  const inserted = await db
    .insert(assessments)
    .values({
      id,
      clientTempId: input.clientTempId?.trim() || null,
      kabupaten: input.kabupaten.trim(),
      originUnitId: reportOriginUnit,
      hazardType: input.hazardType.trim() || "lahar_dingin",
      windowHours: input.windowHours?.trim() || "3-12 jam",
      sectionsJson: JSON.stringify(input.sections),
      reportUpId: reportUpDto?.id ?? null,
      status: "terkirim",
      actorRole: input.actorRole,
      submittedAtWorldTime: meta.worldTime,
      source: "user",
      dataStatus: "SIMULASI",
    })
    .returning();

  await db.insert(auditLogs).values({
    worldTime: meta.worldTime,
    actorRole: input.actorRole,
    action: "asesmen.submitted_ix",
    entityType: "assessment",
    entityId: id,
    detailJson: JSON.stringify({
      kabupaten: input.kabupaten,
      hazardType: input.hazardType,
      sectionsCount: ASSESSMENT_SECTIONS_ORDER.length,
      aumImpactsCount: input.sections.VIII.aumImpacts.length,
      reportUpId: reportUpDto?.id ?? null,
      fallbackTriggered: reportUpDto?.fallbackTriggered ?? false,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    assessment: mapAssessmentRow(inserted[0]!),
    reportUp: reportUpDto,
    deduplicated: false,
  };
}
