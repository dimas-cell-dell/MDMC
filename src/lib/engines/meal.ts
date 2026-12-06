import { createHash } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import {
  auditLogs,
  hoaxReports,
  lazismuDistributions,
  mealFeedbacks,
  worldState,
  type HoaxReportRow,
  type MealFeedbackRow,
} from "@/db/schema";
import { ROLE_MAP, isValidRoleId } from "@/lib/auth/roles";
import { loadReferenceCorpus } from "@/lib/engines/rules";
import { getWorldOperationalFacts } from "@/lib/world/facts";
import { computeScenarioImpactsAt } from "@/lib/world/scenario";
import { WORLD_START_ISO, hhmmToIso, hhmmToMinutes, isoToHhmm } from "@/lib/time";

export const FIKIH_QUOTE_REF = "FIKIH-RENTAN" as const;

export type HoaxFactStatus =
  | "HOAKS"
  | "BELUM_TERKONFIRMASI"
  | "KLARIFIKASI_TERBIT";

export type FeedbackCategory = "keluhan" | "saran" | "apresiasi";
export type FeedbackStatus = "masuk" | "diproses" | "selesai";

export interface FikihCitationInfo {
  docId: string;
  docTitle: string;
  refId: string;
  citation: string;
  quoteText: string;
  disclaimer: string;
}

export interface HoaxReportDto {
  id: string;
  rumorTitle: string;
  channel: string;
  rumorExcerpt: string;
  factStatus: HoaxFactStatus;
  verificationRef: string;
  clarificationDraft: string;
  publishedClarification: string | null;
  publishedByRole: string | null;
  publishedByJabatan: string | null;
  publishedAtWorldTime: string | null;
  detectedAtWorldTime: string;
  source: "user" | "world";
  dataStatus: "SIMULASI";
}

export interface MealFeedbackDto {
  id: string;
  posyanName: string;
  kabupaten: string;
  category: FeedbackCategory;
  reporterLabel: string;
  topic: string;
  detail: string;
  vulnerableGroups: string[];
  fikihRef: string;
  needsAdjustment: string | null;
  status: FeedbackStatus;
  responseNote: string | null;
  handledByRole: string | null;
  handledByJabatan: string | null;
  handledAtWorldTime: string | null;
  submittedAtWorldTime: string;
  source: "user" | "world";
  dataStatus: "SIMULASI";
}

export interface DistributionMonitoringDto {
  id: string;
  posyanName: string;
  kabupaten: string;
  spmSector: string;
  itemName: string;
  quantity: number;
  unit: string;
  beneficiariesCount: number;
  vulnerablePrioritized: boolean;
  distributedAtWorldTime: string;
  source: "user" | "world";
  dataStatus: "SIMULASI";
}

export interface MealAndHoaxSnapshot {
  worldTime: string;
  hhmm: string;
  fikihCitation: FikihCitationInfo;
  vulnerableSummary: {
    available: boolean;
    totalAnak: number;
    balita: number;
    lansia: number;
    ibuHamilMenyusui: number;
    disabilitas: number;
    totalRentan: number;
  };
  hoaxItems: HoaxReportDto[];
  feedbackQueue: MealFeedbackDto[];
  distributionMonitoring: DistributionMonitoringDto[];
  stats: {
    hoaxTotal: number;
    hoaxClarified: number;
    feedbackMasuk: number;
    feedbackDiproses: number;
    feedbackSelesai: number;
    distributionsMonitored: number;
  };
  dataStatus: "SIMULASI";
}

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

export function getFikihCitation(): FikihCitationInfo {
  const corpus = loadReferenceCorpus();
  const doc = corpus.documents.find((d) => d.docId === "FIKIH");
  const passage = doc?.passages.find((p) => p.refId === FIKIH_QUOTE_REF);

  return {
    docId: doc?.docId ?? "FIKIH",
    docTitle:
      doc?.title ??
      "Fikih Kebencanaan — Musyawarah Nasional Tarjih XXIX Muhammadiyah",
    refId: passage?.refId ?? FIKIH_QUOTE_REF,
    citation:
      passage?.citation ??
      "Fikih Kebencanaan Munas Tarjih XXIX Bab Pelayanan Penyintas",
    quoteText:
      passage?.text ??
      "Penanggulangan bencana merupakan wujud ibadah kemanusiaan yang wajib menjaga martabat penyintas tanpa diskriminasi serta mendahulukan perlindungan dan akses layanan bagi kelompok rentan: lansia, penyandang disabilitas, ibu hamil dan menyusui, serta anak-anak.",
    disclaimer:
      doc?.disclaimer ??
      "Ringkasan rujukan demo — verifikasi terhadap naskah resmi PP Muhammadiyah",
  };
}

function mapHoaxRow(row: HoaxReportRow): HoaxReportDto {
  const pubJabatan =
    row.publishedByRole && isValidRoleId(row.publishedByRole)
      ? ROLE_MAP[row.publishedByRole].jabatan
      : null;

  return {
    id: row.id,
    rumorTitle: row.rumorTitle,
    channel: row.channel,
    rumorExcerpt: row.rumorExcerpt,
    factStatus:
      row.factStatus === "KLARIFIKASI_TERBIT" ||
      row.factStatus === "BELUM_TERKONFIRMASI"
        ? row.factStatus
        : "HOAKS",
    verificationRef: row.verificationRef,
    clarificationDraft: row.clarificationDraft,
    publishedClarification: row.publishedClarification ?? null,
    publishedByRole: row.publishedByRole ?? null,
    publishedByJabatan: pubJabatan,
    publishedAtWorldTime: row.publishedAtWorldTime ?? null,
    detectedAtWorldTime: row.detectedAtWorldTime,
    source: row.source === "world" ? "world" : "user",
    dataStatus: "SIMULASI",
  };
}

function mapFeedbackRow(row: MealFeedbackRow): MealFeedbackDto {
  let groups: string[] = [];
  try {
    const parsed = JSON.parse(row.vulnerableGroupsJson);
    if (Array.isArray(parsed)) {
      groups = parsed.map(String);
    }
  } catch {
    groups = [];
  }

  const handledJabatan =
    row.handledByRole && isValidRoleId(row.handledByRole)
      ? ROLE_MAP[row.handledByRole].jabatan
      : null;

  return {
    id: row.id,
    posyanName: row.posyanName,
    kabupaten: row.kabupaten,
    category:
      row.category === "saran" || row.category === "apresiasi"
        ? row.category
        : "keluhan",
    reporterLabel: row.reporterLabel,
    topic: row.topic,
    detail: row.detail,
    vulnerableGroups: groups,
    fikihRef: row.fikihRef || FIKIH_QUOTE_REF,
    needsAdjustment: row.needsAdjustment ?? null,
    status:
      row.status === "diproses" || row.status === "selesai"
        ? row.status
        : "masuk",
    responseNote: row.responseNote ?? null,
    handledByRole: row.handledByRole ?? null,
    handledByJabatan: handledJabatan,
    handledAtWorldTime: row.handledAtWorldTime ?? null,
    submittedAtWorldTime: row.submittedAtWorldTime,
    source: row.source === "world" ? "world" : "user",
    dataStatus: "SIMULASI",
  };
}

async function buildProjectedHoaxItems(
  db: MdisDb,
  hhmm: string
): Promise<HoaxReportDto[]> {
  if (hhmmToMinutes(hhmm) < hhmmToMinutes("10:40")) {
    return [];
  }
  const facts = await getWorldOperationalFacts(db);
  return [
    {
      id: "world_hoax_1040_merapi",
      rumorTitle:
        facts.hoax?.rumorTitle ||
        "Pesan berantai 'Merapi erupsi besar siang ini'",
      channel:
        facts.hoax?.channel || "Grup percakapan warga & relawan (SIMULASI)",
      rumorExcerpt:
        "Beredar pesan suara dan teks tidak berverifikasi yang mengklaim puncak Merapi meletus besar dan seluruh Sleman diminta mengungsi massal.",
      factStatus: "HOAKS",
      verificationRef:
        facts.hoax?.verificationRef ||
        "Laporan lapangan Poskorda Sleman & status resmi PVMBG belum berubah; kejadian aktif adalah banjir lahar dingin di Kali Gendol & Boyong.",
      clarificationDraft:
        facts.hoax?.draftBody ||
        "KLARIFIKASI SIMULASI: Informasi erupsi besar Merapi tidak benar. Kejadian yang berlangsung adalah aliran lahar dingin di alur Kali Gendol dan Kali Boyong. Ikuti status resmi PVMBG/BMKG serta kanal resmi Poskor MDMC.",
      publishedClarification: null,
      publishedByRole: null,
      publishedByJabatan: null,
      publishedAtWorldTime: null,
      detectedAtWorldTime: hhmmToIso("10:40"),
      source: "world",
      dataStatus: "SIMULASI",
    },
  ];
}

async function buildProjectedMealFeedbacks(
  db: MdisDb,
  hhmm: string
): Promise<MealFeedbackDto[]> {
  if (hhmmToMinutes(hhmm) < hhmmToMinutes("16:30")) {
    return [];
  }
  const facts = await getWorldOperationalFacts(db);
  return [
    {
      id: "world_meal_1630_air_lansia",
      posyanName:
        facts.feedback?.posyan || "Posyan SD Muhammadiyah Cangkringan",
      kabupaten: "Sleman",
      category: "keluhan",
      reporterLabel: "Perwakilan Warga Penyintas Fiktif (Dusun Glagaharjo)",
      topic:
        facts.feedback?.topic ||
        "Distribusi air bersih & prioritas akses lansia/disabilitas",
      detail:
        "Pengisian tandon air bersih di blok pengungsian barat sempat terlambat 2 jam dan antrean lansia/penyandang disabilitas belum memiliki jalur prioritas duduk.",
      vulnerableGroups: ["lansia", "disabilitas", "ibu_hamil_menyusui"],
      fikihRef: facts.feedback?.fikihRef || FIKIH_QUOTE_REF,
      needsAdjustment:
        "Tambah jadwal tangki air 15 L/orang/hari (Sphere 2018) dan buka loket layanan prioritas lansia & disabilitas.",
      status: "masuk",
      responseNote: null,
      handledByRole: null,
      handledByJabatan: null,
      handledAtWorldTime: null,
      submittedAtWorldTime: hhmmToIso("16:30"),
      source: "world",
      dataStatus: "SIMULASI",
    },
  ];
}

function buildProjectedDistributions(hhmm: string): DistributionMonitoringDto[] {
  if (hhmmToMinutes(hhmm) < hhmmToMinutes("15:00")) {
    return [];
  }
  return [
    {
      id: "world_dist_1515_cangkringan",
      posyanName: "Posyan SD Muhammadiyah Cangkringan",
      kabupaten: "Sleman",
      spmSector: "pangan",
      itemName: "Paket Sembako & Makanan Siap Saji (SIMULASI)",
      quantity: 85,
      unit: "paket",
      beneficiariesCount: 340,
      vulnerablePrioritized: true,
      distributedAtWorldTime: hhmmToIso("15:15"),
      source: "world",
      dataStatus: "SIMULASI",
    },
    {
      id: "world_dist_1530_pundong",
      posyanName: "Posyan SD Muhammadiyah Pundong",
      kabupaten: "Bantul",
      spmSector: "air_sanitasi",
      itemName: "Paket Air Bersih & Hygiene Kit Keluarga (SIMULASI)",
      quantity: 75,
      unit: "paket",
      beneficiariesCount: 300,
      vulnerablePrioritized: true,
      distributedAtWorldTime: hhmmToIso("15:30"),
      source: "world",
      dataStatus: "SIMULASI",
    },
  ];
}

export async function getMealAndHoaxSnapshot(
  db: MdisDb
): Promise<MealAndHoaxSnapshot> {
  const meta = await getCurrentWorldMeta(db);
  const [
    projectedHoax,
    userHoaxRows,
    projectedFb,
    userFbRows,
    userDistRows,
  ] = await Promise.all([
    buildProjectedHoaxItems(db, meta.hhmm),
    db.select().from(hoaxReports).orderBy(desc(hoaxReports.detectedAtWorldTime)),
    buildProjectedMealFeedbacks(db, meta.hhmm),
    db
      .select()
      .from(mealFeedbacks)
      .orderBy(desc(mealFeedbacks.submittedAtWorldTime)),
    db
      .select()
      .from(lazismuDistributions)
      .orderBy(desc(lazismuDistributions.distributedAtWorldTime)),
  ]);

  const userHoax = userHoaxRows.map(mapHoaxRow);
  const userHoaxIds = new Set(userHoax.map((h) => h.id));
  const hoaxItems = [
    ...userHoax,
    ...projectedHoax.filter((h) => !userHoaxIds.has(h.id)),
  ];

  const userFb = userFbRows.map(mapFeedbackRow);
  const userFbIds = new Set(userFb.map((f) => f.id));
  const feedbackQueue = [
    ...userFb,
    ...projectedFb.filter((f) => !userFbIds.has(f.id)),
  ];

  const userDists: DistributionMonitoringDto[] = userDistRows.map((d) => ({
    id: d.id,
    posyanName: d.posyanName,
    kabupaten: d.kabupaten,
    spmSector: d.spmSector,
    itemName: d.itemName,
    quantity: d.quantity,
    unit: d.unit,
    beneficiariesCount: d.beneficiariesCount,
    vulnerablePrioritized: Boolean(d.vulnerablePrioritized),
    distributedAtWorldTime: d.distributedAtWorldTime,
    source: d.source === "world" ? "world" : "user",
    dataStatus: "SIMULASI",
  }));
  const userDistIds = new Set(userDists.map((d) => d.id));
  const distributionMonitoring = [
    ...userDists,
    ...buildProjectedDistributions(meta.hhmm).filter(
      (d) => !userDistIds.has(d.id)
    ),
  ];

  const impacts = computeScenarioImpactsAt(meta.hhmm, meta.seed);
  const vuln = impacts.combined?.vulnerable;

  return {
    worldTime: meta.worldTime,
    hhmm: meta.hhmm,
    fikihCitation: getFikihCitation(),
    vulnerableSummary: vuln
      ? {
          available: true,
          totalAnak: vuln.totalAnak,
          balita: vuln.balita,
          lansia: vuln.lansia,
          ibuHamilMenyusui: vuln.ibuHamil,
          disabilitas: vuln.disabilitas,
          totalRentan: vuln.totalRentan,
        }
      : {
          available: false,
          totalAnak: 0,
          balita: 0,
          lansia: 0,
          ibuHamilMenyusui: 0,
          disabilitas: 0,
          totalRentan: 0,
        },
    hoaxItems,
    feedbackQueue,
    distributionMonitoring,
    stats: {
      hoaxTotal: hoaxItems.length,
      hoaxClarified: hoaxItems.filter(
        (h) => h.factStatus === "KLARIFIKASI_TERBIT"
      ).length,
      feedbackMasuk: feedbackQueue.filter((f) => f.status === "masuk").length,
      feedbackDiproses: feedbackQueue.filter((f) => f.status === "diproses")
        .length,
      feedbackSelesai: feedbackQueue.filter((f) => f.status === "selesai")
        .length,
      distributionsMonitored: distributionMonitoring.length,
    },
    dataStatus: "SIMULASI",
  };
}

export async function createHoaxReport(
  db: MdisDb,
  input: {
    rumorTitle: string;
    channel: string;
    rumorExcerpt: string;
    verificationRef: string;
    clarificationDraft?: string;
    actorRole: string;
  }
): Promise<
  | { ok: true; httpStatus: 201; hoax: HoaxReportDto }
  | { ok: false; httpStatus: 403 | 422; code: string; error: string }
> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk mencatat isu/hoaks.",
    };
  }
  if (!input.rumorTitle.trim() || input.rumorExcerpt.trim().length < 10) {
    return {
      ok: false,
      httpStatus: 422,
      code: "VALIDATION_ERROR",
      error: "Judul isu dan ringkasan isi pesan berantai wajib diisi.",
    };
  }

  const meta = await getCurrentWorldMeta(db);
  const count = (await db.select({ id: hoaxReports.id }).from(hoaxReports)).length;
  const id = deterministicId(
    "hoax",
    `${meta.worldTime}|${input.rumorTitle}|${count + 1}`
  );

  const draft =
    input.clarificationDraft?.trim() ||
    `KLARIFIKASI SIMULASI DATA-INFORMASI POSKOR: Isu "${input.rumorTitle.trim()}" tidak terverifikasi. Ikuti status resmi BMKG/PVMBG/BPBD dan informasi resmi Poskor MDMC.`;

  const inserted = await db
    .insert(hoaxReports)
    .values({
      id,
      rumorTitle: input.rumorTitle.trim(),
      channel: input.channel.trim() || "Grup pesan warga (SIMULASI)",
      rumorExcerpt: input.rumorExcerpt.trim(),
      factStatus: "HOAKS",
      verificationRef:
        input.verificationRef.trim() ||
        "Verifikasi silang Data-Informasi Poskor MDMC",
      clarificationDraft: draft,
      publishedClarification: null,
      publishedByRole: null,
      publishedAtWorldTime: null,
      detectedAtWorldTime: meta.worldTime,
      source: "user",
      dataStatus: "SIMULASI",
    })
    .returning();

  await db.insert(auditLogs).values({
    worldTime: meta.worldTime,
    actorRole: input.actorRole,
    action: "hoax.reported",
    entityType: "hoax_report",
    entityId: id,
    detailJson: JSON.stringify({ rumorTitle: input.rumorTitle.trim() }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    hoax: mapHoaxRow(inserted[0]!),
  };
}

export async function publishHoaxClarification(
  db: MdisDb,
  input: {
    hoaxId: string;
    clarificationText: string;
    actorRole: string;
  }
): Promise<
  | { ok: true; httpStatus: 200; hoax: HoaxReportDto }
  | { ok: false; httpStatus: 403 | 404 | 422; code: string; error: string }
> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk menerbitkan klarifikasi hoaks.",
    };
  }
  const roleDef = ROLE_MAP[input.actorRole];
  const allowed =
    roleDef.permissions.includes("meal:manage") ||
    roleDef.permissions.includes("koordinasi:send");
  if (!allowed) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${roleDef.jabatan}' tidak berwenang menerbitkan klarifikasi Data-Informasi Poskor.`,
    };
  }
  if (input.clarificationText.trim().length < 15) {
    return {
      ok: false,
      httpStatus: 422,
      code: "VALIDATION_ERROR",
      error: "Naskah klarifikasi minimal 15 karakter.",
    };
  }

  const meta = await getCurrentWorldMeta(db);
  const existing = await db
    .select()
    .from(hoaxReports)
    .where(eq(hoaxReports.id, input.hoaxId))
    .limit(1);

  if (!existing[0]) {
    const projected = await buildProjectedHoaxItems(db, meta.hhmm);
    const found = projected.find((h) => h.id === input.hoaxId);
    if (!found) {
      return {
        ok: false,
        httpStatus: 404,
        code: "NOT_FOUND",
        error: `Laporan hoaks '${input.hoaxId}' tidak ditemukan.`,
      };
    }

    const inserted = await db
      .insert(hoaxReports)
      .values({
        id: found.id,
        rumorTitle: found.rumorTitle,
        channel: found.channel,
        rumorExcerpt: found.rumorExcerpt,
        factStatus: "KLARIFIKASI_TERBIT",
        verificationRef: found.verificationRef,
        clarificationDraft: found.clarificationDraft,
        publishedClarification: input.clarificationText.trim(),
        publishedByRole: input.actorRole,
        publishedAtWorldTime: meta.worldTime,
        detectedAtWorldTime: found.detectedAtWorldTime,
        source: "world",
        dataStatus: "SIMULASI",
      })
      .returning();

    await db.insert(auditLogs).values({
      worldTime: meta.worldTime,
      actorRole: input.actorRole,
      action: "hoax.clarification_published",
      entityType: "hoax_report",
      entityId: found.id,
      detailJson: JSON.stringify({ rumorTitle: found.rumorTitle }),
      mode: "simulasi",
    });

    return { ok: true, httpStatus: 200, hoax: mapHoaxRow(inserted[0]!) };
  }

  const updated = await db
    .update(hoaxReports)
    .set({
      factStatus: "KLARIFIKASI_TERBIT",
      publishedClarification: input.clarificationText.trim(),
      publishedByRole: input.actorRole,
      publishedAtWorldTime: meta.worldTime,
    })
    .where(eq(hoaxReports.id, input.hoaxId))
    .returning();

  await db.insert(auditLogs).values({
    worldTime: meta.worldTime,
    actorRole: input.actorRole,
    action: "hoax.clarification_published",
    entityType: "hoax_report",
    entityId: input.hoaxId,
    detailJson: JSON.stringify({ rumorTitle: existing[0].rumorTitle }),
    mode: "simulasi",
  });

  return { ok: true, httpStatus: 200, hoax: mapHoaxRow(updated[0]!) };
}

export async function submitMealFeedback(
  db: MdisDb,
  input: {
    posyanName: string;
    kabupaten: string;
    category: FeedbackCategory;
    reporterLabel: string;
    topic: string;
    detail: string;
    vulnerableGroups?: string[];
    needsAdjustment?: string;
    actorRole: string;
  }
): Promise<
  | { ok: true; httpStatus: 201; feedback: MealFeedbackDto }
  | { ok: false; httpStatus: 403 | 422; code: string; error: string }
> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk mencatat umpan balik warga MEAL.",
    };
  }
  if (!input.posyanName.trim() || !input.topic.trim() || input.detail.trim().length < 8) {
    return {
      ok: false,
      httpStatus: 422,
      code: "VALIDATION_ERROR",
      error: "Posyan, topik, dan uraian umpan balik warga wajib diisi.",
    };
  }

  const meta = await getCurrentWorldMeta(db);
  const count = (await db.select({ id: mealFeedbacks.id }).from(mealFeedbacks))
    .length;
  const id = deterministicId(
    "mfb",
    `${meta.worldTime}|${input.posyanName}|${input.topic}|${count + 1}`
  );

  const groups = (input.vulnerableGroups ?? []).filter(
    (g) => g.trim().length > 0
  );

  const inserted = await db
    .insert(mealFeedbacks)
    .values({
      id,
      posyanName: input.posyanName.trim(),
      kabupaten: input.kabupaten.trim() || "Sleman",
      category: input.category,
      reporterLabel: input.reporterLabel.trim() || "Warga Pengungsi Fiktif",
      topic: input.topic.trim(),
      detail: input.detail.trim(),
      vulnerableGroupsJson: JSON.stringify(groups),
      fikihRef: FIKIH_QUOTE_REF,
      needsAdjustment: input.needsAdjustment?.trim() || null,
      status: "masuk",
      responseNote: null,
      handledByRole: null,
      handledAtWorldTime: null,
      submittedAtWorldTime: meta.worldTime,
      source: "user",
      dataStatus: "SIMULASI",
    })
    .returning();

  await db.insert(auditLogs).values({
    worldTime: meta.worldTime,
    actorRole: input.actorRole,
    action: "meal.feedback_submitted",
    entityType: "meal_feedback",
    entityId: id,
    detailJson: JSON.stringify({
      posyanName: input.posyanName.trim(),
      category: input.category,
      vulnerableGroups: groups,
      fikihRef: FIKIH_QUOTE_REF,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    feedback: mapFeedbackRow(inserted[0]!),
  };
}

export async function updateMealFeedbackStatus(
  db: MdisDb,
  input: {
    feedbackId: string;
    status: FeedbackStatus;
    responseNote: string;
    needsAdjustment?: string;
    actorRole: string;
  }
): Promise<
  | { ok: true; httpStatus: 200; feedback: MealFeedbackDto }
  | { ok: false; httpStatus: 403 | 404 | 422; code: string; error: string }
> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk memproses antrean MEAL.",
    };
  }
  const roleDef = ROLE_MAP[input.actorRole];
  if (!roleDef.permissions.includes("meal:manage")) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${roleDef.jabatan}' tidak memiliki izin 'meal:manage' untuk menindaklanjuti umpan balik MEAL.`,
    };
  }
  if (input.responseNote.trim().length < 6) {
    return {
      ok: false,
      httpStatus: 422,
      code: "VALIDATION_ERROR",
      error: "Catatan tindak lanjut minimal 6 karakter.",
    };
  }

  const meta = await getCurrentWorldMeta(db);
  const existing = await db
    .select()
    .from(mealFeedbacks)
    .where(eq(mealFeedbacks.id, input.feedbackId))
    .limit(1);

  if (!existing[0]) {
    const projected = await buildProjectedMealFeedbacks(db, meta.hhmm);
    const found = projected.find((f) => f.id === input.feedbackId);
    if (!found) {
      return {
        ok: false,
        httpStatus: 404,
        code: "NOT_FOUND",
        error: `Umpan balik MEAL '${input.feedbackId}' tidak ditemukan.`,
      };
    }

    const inserted = await db
      .insert(mealFeedbacks)
      .values({
        id: found.id,
        posyanName: found.posyanName,
        kabupaten: found.kabupaten,
        category: found.category,
        reporterLabel: found.reporterLabel,
        topic: found.topic,
        detail: found.detail,
        vulnerableGroupsJson: JSON.stringify(found.vulnerableGroups),
        fikihRef: found.fikihRef,
        needsAdjustment:
          input.needsAdjustment?.trim() || found.needsAdjustment,
        status: input.status,
        responseNote: input.responseNote.trim(),
        handledByRole: input.actorRole,
        handledAtWorldTime: meta.worldTime,
        submittedAtWorldTime: found.submittedAtWorldTime,
        source: "world",
        dataStatus: "SIMULASI",
      })
      .returning();

    await db.insert(auditLogs).values({
      worldTime: meta.worldTime,
      actorRole: input.actorRole,
      action: "meal.feedback_updated",
      entityType: "meal_feedback",
      entityId: found.id,
      detailJson: JSON.stringify({ status: input.status }),
      mode: "simulasi",
    });

    return { ok: true, httpStatus: 200, feedback: mapFeedbackRow(inserted[0]!) };
  }

  const updated = await db
    .update(mealFeedbacks)
    .set({
      status: input.status,
      responseNote: input.responseNote.trim(),
      needsAdjustment:
        input.needsAdjustment?.trim() ?? existing[0].needsAdjustment,
      handledByRole: input.actorRole,
      handledAtWorldTime: meta.worldTime,
    })
    .where(eq(mealFeedbacks.id, input.feedbackId))
    .returning();

  await db.insert(auditLogs).values({
    worldTime: meta.worldTime,
    actorRole: input.actorRole,
    action: "meal.feedback_updated",
    entityType: "meal_feedback",
    entityId: input.feedbackId,
    detailJson: JSON.stringify({ status: input.status }),
    mode: "simulasi",
  });

  return { ok: true, httpStatus: 200, feedback: mapFeedbackRow(updated[0]!) };
}
