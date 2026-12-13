import { listOpenFollowUps } from "@/lib/meeting/store";
import { createHash } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import {
  auditLogs,
  lazismuDistributions,
  lazismuDonations,
  sitrepReports,
  type SitrepReportRow,
} from "@/db/schema";
import { ROLE_MAP, isValidRoleId } from "@/lib/auth/roles";
import { submitReportUp, type ReportUpDto } from "@/lib/engines/lanes";
import { getMealAndHoaxSnapshot } from "@/lib/engines/meal";
import { getPoskoSnapshot } from "@/lib/engines/posko";
import { getAssessmentsSnapshot } from "@/lib/engines/assessment";
import { getWorldOperationalFacts } from "@/lib/world/facts";
import { hhmmToIso, hhmmToMinutes } from "@/lib/time";
import { SITREP_WA_MAX_CHARS } from "@/lib/constants/ops";

export { SITREP_WA_MAX_CHARS };

export const SITREP_SECTION_KEYS = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
] as const;

export type SitrepSectionCode = (typeof SITREP_SECTION_KEYS)[number];

export const SITREP_WATERMARK = "DRAF · SIMULASI" as const;

export interface SitrepSection {
  code: SitrepSectionCode;
  title: string;
  body: string;
  bullets?: string[];
}

export interface SitrepMetrics {
  worldTime: string;
  hhmm: string;
  seed: number;
  fingerprint: string;
  activeResponseClass: "PANTAU" | "C" | "B" | "A";
  kabupatenList: string[];
  totalKalurahan: number;
  totalAffected: number;
  totalAffectedLow: number;
  totalAffectedHigh: number;
  totalDisplaced: number;
  totalDisplacedLow: number;
  totalDisplacedHigh: number;
  totalInjured: number;
  totalAreaKm2: number;
  poskorCount: number;
  posyanCount: number;
  volunteersActiveCount: number;
  volunteersByPosko: Array<{ poskoName: string; count: number }>;
  spmBeneficiaries: {
    panganPorsiPerHari: number;
    kesehatanTargetJiwa: number;
    hunianSqm: number;
    airLitersPerDay: number;
    jambanUnits: number;
  };
  lazismuCashIdr: number;
  lazismuNaturaPackages: number;
  unknownCapacityCount: number;
}

export interface SitrepDraftDto {
  id: string;
  sitrepNumber: number;
  title: string;
  status: "draf" | "disahkan";
  sections: SitrepSection[];
  waText: string;
  waCharCount: number;
  metrics: SitrepMetrics;
  reportUpId: string | null;
  createdByRole: string;
  approvedByRole: string | null;
  approvedByJabatan: string | null;
  createdAtWorldTime: string;
  approvedAtWorldTime: string | null;
  watermark: typeof SITREP_WATERMARK;
  source: "preview" | "world" | "user";
  dataStatus: "SIMULASI";
}

function fmtId(n: number): string {
  return n.toLocaleString("id-ID");
}

function fmtIdr(n: number): string {
  return `Rp ${n.toLocaleString("id-ID")}`;
}

function deterministicId(prefix: string, seedText: string): string {
  const digest = createHash("sha256").update(seedText).digest("hex").slice(0, 12);
  return `${prefix}_${digest}`;
}

function clampWaText(raw: string, maxChars = SITREP_WA_MAX_CHARS): string {
  const trimmed = raw.trim();
  if (trimmed.length <= maxChars) {
    return trimmed;
  }
  const suffix = "\n[Ringkas · SIMULASI]";
  const budget = Math.max(20, maxChars - suffix.length);
  return `${trimmed.slice(0, budget).trimEnd()}${suffix}`;
}

export async function generateSitrepDraft(
  db: MdisDb,
  opts?: { sitrepNumber?: number }
): Promise<SitrepDraftDto> {
  const [facts, poskoSnap, mealSnap, asmSnap, userDonations, userDistributions] =
    await Promise.all([
      getWorldOperationalFacts(db),
      getPoskoSnapshot(db),
      getMealAndHoaxSnapshot(db),
      getAssessmentsSnapshot(db),
      db.select().from(lazismuDonations),
      db.select().from(lazismuDistributions),
    ]);

  // N23-2: tindak lanjut rapat harian yang sudah DISAHKAN (butir USULAN tidak berlaku). Kosong => bagian L tidak berubah.
  const meetingActions = await listOpenFollowUps(db, "simulation");
  const meetingActionsText =
    meetingActions.length > 0
      ? ` Tindak lanjut rapat harian (disahkan, belum selesai): ${meetingActions
          .slice(0, 5)
          .map((entry) => `${entry.text} — ${entry.ownerTitle ?? "jabatan belum ditentukan"}${entry.dueDate ? `, tenggat ${entry.dueDate}` : ""}`)
          .join("; ")}.`
      : "";

  const sitrepNumber = opts?.sitrepNumber ?? facts.sitrep?.sitrepNumber ?? 1;
  const combined = facts.combinedImpact;
  const sleman = facts.slemanImpact;
  const bantul = facts.bantulImpact;

  const totalKalurahan = combined?.kalurahanCount ?? 0;
  const totalAffected = combined?.affectedPeople ?? 0;
  const totalAffectedLow = combined?.affectedLow ?? 0;
  const totalAffectedHigh = combined?.affectedHigh ?? 0;
  const totalDisplaced = combined?.displacedPeople ?? 0;
  const totalDisplacedLow = combined?.displacedLow ?? 0;
  const totalDisplacedHigh = combined?.displacedHigh ?? 0;
  const totalInjured = combined?.injuredPeople ?? 0;
  const totalAreaKm2 = combined?.areaKm2 ?? 0;
  const kabupatenList = combined?.kabupatenList ?? [];

  // Relawan aktif per pos (dari poskoSnap)
  const byPoskoMap = new Map<string, number>();
  let activeVolunteerTotal = 0;
  for (const vol of poskoSnap.volunteers) {
    if (vol.status === "bertugas" || vol.status === "draf_tugas") {
      activeVolunteerTotal += 1;
      const key = vol.poskoName ?? "Cadangan Poskor Wilayah DIY";
      byPoskoMap.set(key, (byPoskoMap.get(key) ?? 0) + 1);
    }
  }
  const volunteersByPosko = Array.from(byPoskoMap.entries()).map(
    ([poskoName, count]) => ({ poskoName, count })
  );

  // Penerima manfaat per 4 SPM (mengacu Sphere 2018 BERSUMBER & PDB2019 hlm. 9)
  const spmBeneficiaries = {
    panganPorsiPerHari: totalDisplaced * 3,
    kesehatanTargetJiwa: totalDisplaced + totalInjured,
    hunianSqm: Math.ceil(totalDisplaced * 3.5),
    airLitersPerDay: totalDisplaced * 15,
    jambanUnits: totalDisplaced > 0 ? Math.ceil(totalDisplaced / 20) : 0,
  };

  // Total Lazismu = proyeksi dunia (facts.ts) + donasi user tambahan
  const extraCashIdr = userDonations
    .filter((d) => d.donationType === "uang")
    .reduce((acc, d) => acc + d.amountIdr, 0);
  const extraNatura = userDonations
    .filter((d) => d.donationType === "natura")
    .reduce((acc, d) => acc + d.quantity, 0);
  const lazismuCashIdr = (facts.lazismu?.donasiCashIdr ?? 0) + extraCashIdr;
  const lazismuNaturaPackages =
    (facts.lazismu?.donasiNaturaPackages ?? 0) + extraNatura;
  const totalDistCount =
    mealSnap.distributionMonitoring.length +
    Math.max(0, userDistributions.length - mealSnap.distributionMonitoring.filter((d) => d.source === "user").length);

  const fpShort = facts.fingerprint.slice(0, 12);
  const aumCount = asmSnap.items.reduce(
    (sum, a) => sum + a.sections.VIII.aumImpacts.length,
    0
  );

  const kelasLabel =
    facts.activeResponseClass === "B"
      ? "Kelas B (Skala Wilayah DIY — Poskorwil)"
      : facts.activeResponseClass === "C"
        ? "Kelas C (Skala Daerah Sleman — Poskorda)"
        : facts.activeResponseClass === "A"
          ? "Kelas A (Skala Nasional — Poskornas)"
          : "PANTAU (Pra-Penetapan Kelas)";

  const impactAvailable = Boolean(combined);
  const impactSentence = impactAvailable
    ? `Wilayah terdampak mencakup ${kabupatenList.join(" & ")} (${totalKalurahan} kalurahan, luas ±${totalAreaKm2} km²). Estimasi jiwa terdampak ${fmtId(totalAffected)} jiwa (rentang ±20%: ${fmtId(totalAffectedLow)}–${fmtId(totalAffectedHigh)}), pengungsi ${fmtId(totalDisplaced)} jiwa (rentang ${fmtId(totalDisplacedLow)}–${fmtId(totalDisplacedHigh)}), serta ${fmtId(totalInjured)} korban luka (SIMULASI).`
    : "Belum ada kejadian berdampak yang tercatat pada jam simulasi saat ini (fase pra-kejadian / pemantauan dini).";

  const slemanLine = sleman
    ? `Sleman (Lahar Dingin Kali Gendol & Boyong): ${sleman.kalurahanCount} kalurahan, ${fmtId(sleman.affectedPeople)} terdampak, ${fmtId(sleman.displacedPeople)} pengungsi, ${fmtId(sleman.injuredPeople)} luka.`
    : "Sleman: dalam pemantauan pra-kejadian.";
  const bantulLine = bantul
    ? `Bantul (Banjir Kali Opak & Oyo): ${bantul.kalurahanCount} kalurahan, ${fmtId(bantul.affectedPeople)} terdampak, ${fmtId(bantul.displacedPeople)} pengungsi, ${fmtId(bantul.injuredPeople)} luka.`
    : "Bantul: dalam pemantauan kesiapsiagaan.";

  const poskoLines = [
    ...poskoSnap.poskorList.map(
      (p) =>
        `${p.name} (${p.postType.toUpperCase()} Kelas ${p.kelas}) di ${p.assetName}, ${p.kabupaten} — jarak aman ${p.distanceToHazardKm} km di luar poligon bahaya.`
    ),
    ...poskoSnap.posyanList.map(
      (p) =>
        `${p.name} di ${p.assetName} melayani ${p.servedKalurahan.join(", ")} (<= 2 kalurahan/Posyan), tim psikososial ${p.psychosocialTeamSize ?? 8} relawan.`
    ),
  ];

  const volunteerLines =
    volunteersByPosko.length > 0
      ? volunteersByPosko.map(
          (v) => `${v.poskoName}: ${v.count} relawan penugasan aktif/draf tugas`
        )
      : ["Belum ada penugasan relawan aktif pada jam simulasi ini."];

  const sections: SitrepSection[] = [
    {
      code: "A",
      title: "Ringkasan Eksekutif & Status Operasi",
      body: `Laporan Situasi (SITREP) #${sitrepNumber} MDMC PWM DIY — Senin, 7 Desember 2026 pukul ${facts.hhmm} WIB (Seed ${facts.seed} · Sidik Jejak ${fpShort}). Skala aktif: ${kelasLabel} — Internal MDMC (usulan). Status Resmi BMKG/PVMBG/BNPB/BPBD dikelola pada kolom terpisah dan tidak pernah diisi otomatis oleh mesin (SIMULASI).`,
      bullets: [
        `Status Internal MDMC (usulan): ${kelasLabel}`,
        `Total peristiwa dunia tercatat: ${facts.totalEvents} event · Beat terakhir: ${facts.lastBeat}`,
        "Status Resmi Pemerintah: Terpisah penuh dari klasifikasi internal MDMC.",
      ],
    },
    {
      code: "B",
      title: "Kronologi & Perkembangan Ancaman Bahaya",
      body: `Pemantauan dimulai pukul 05:30 WIB saat curah hujan lereng Merapi meningkat menuju puncak 44 mm/jam. Model lahar konseptual (mdis-lahar-0.1, probability_validated=false) memetakan aliran Kali Gendol & Boyong pukul 08:10 WIB, diikuti banjir Kali Opak & Oyo di Bantul pukul 13:00 WIB${facts.quake?.detected ? `, serta gempa malam M${facts.quake.magnitude} (${facts.quake.epicenterLabel}) pukul 21:30 WIB dengan aktivasi Mode Sinyal Putus` : ""}.`,
      bullets: [
        "05:30–05:45 WIB: Hujan lereng Merapi -> Siaga Sleman (Oranye) & Waspada Bantul (Kuning).",
        "06:05–06:51 WIB: Koordinasi MDMC PP -> DIY; Instruksi PWM -> PDM -> PCM -> PRM & eskalasi >= 30 mnt.",
        "08:10–13:20 WIB: Lahar Sleman (Kelas C) meluas ke Banjir Opak Bantul -> eskalasi Kelas B (Poskorwil DIY).",
      ],
    },
    {
      code: "C",
      title: "Wilayah & Jiwa Terdampak (Satu Sumber Fakta Dunia)",
      body: impactSentence,
      bullets: [
        slemanLine,
        bantulLine,
        combined
          ? `Kelompok rentan terestimasi: ${fmtId(combined.vulnerableTotal)} jiwa (termasuk ${fmtId(combined.childrenCount)} anak — SIMULASI).`
          : "Estimasi kelompok rentan menunggu kejadian berdampak.",
      ],
    },
    {
      code: "D",
      title: "Kondisi Pengungsian & Sebaran Titik Evakuasi",
      body: impactAvailable
        ? `Tercatat estimasi ${fmtId(totalDisplaced)} pengungsi (rentang ${fmtId(totalDisplacedLow)}–${fmtId(totalDisplacedHigh)} jiwa) yang dilayani di titik pengungsian amal usaha Muhammadiyah (SD Muhammadiyah Cangkringan, Masjid Muhammadiyah Pakem, dan SD Muhammadiyah Pundong) di luar zona bahaya (SIMULASI).`
        : "Belum terdapat pembukaan titik pengungsian pada jam simulasi saat ini.",
    },
    {
      code: "E",
      title: "Kondisi Amal Usaha Muhammadiyah (AUM) & Warga Persyarikatan",
      body: `Berdasarkan ${asmSnap.totalSubmitted} formulir Asesmen I–X (Bagian VIII) dan pemetaan ${facts.aumAssetsCount} aset AUM DIY, tercatat ${aumCount} catatan kondisi AUM terdampak/siaga (termasuk RS PKU Muhammadiyah Yogyakarta/Gamping/Bantul, Klinik Cangkringan, SD Muhammadiyah, dan Gedung Dakwah Muhammadiyah). Aset AUM di luar poligon bahaya dimanfaatkan sebagai Poskor dan Posyan.`,
    },
    {
      code: "F",
      title: "Pos Komando (Poskor) & Pos Pelayanan (Posyan) Aktif",
      body: `Operasi dikoordinasikan oleh ${poskoSnap.poskorList.length} Poskor aktif dan ${poskoSnap.posyanList.length} Posyan aktif (seluruh Poskor terverifikasi spasial Turf.js berada di luar zona bahaya dan seluruh Posyan mematuhi batas maksimal 2 kalurahan per Posyan sesuai PDB2019 hlm. 31).`,
      bullets:
        poskoLines.length > 0
          ? poskoLines
          : ["Belum ada Poskor/Posyan aktif pada jam simulasi saat ini."],
    },
    {
      code: "G",
      title: "Pengerahan Relawan Aktif per Pos & 10 Kompetensi",
      body: `Tercatat ${activeVolunteerTotal} relawan lintas PDM & 8 Ortom Muhammadiyah dalam penugasan/draf tugas dari ${poskoSnap.volunteers.length} personil fiktif terdata. Sesuai PDB2019 hlm. 34 & 37, status BERTUGAS hanya diberikan setelah 3 syarat terpenuhi (Surat Tugas 000/TGS/III.0/H/2026, cek kesehatan, dan orientasi).`,
      bullets: volunteerLines,
    },
    {
      code: "H",
      title: "Penerima Manfaat per 4 Sektor SPM (Rujukan Sphere 2018)",
      body: impactAvailable
        ? `Target layanan 4 Standar Pelayanan Minimal (SPM, PDB2019 hlm. 9) mencakup: (1) Pangan ${fmtId(spmBeneficiaries.panganPorsiPerHari)} porsi/hari, (2) Kesehatan darurat ${fmtId(spmBeneficiaries.kesehatanTargetJiwa)} jiwa (pengungsi + luka), (3) Hunian ${fmtId(spmBeneficiaries.hunianSqm)} m² (3,5 m²/org, BERSUMBER Sphere 2018), serta (4) Air bersih ${fmtId(spmBeneficiaries.airLitersPerDay)} L/hari (15 L/org/hari, BERSUMBER Sphere 2018) & ${fmtId(spmBeneficiaries.jambanUnits)} jamban (1/20 org, BERSUMBER Sphere 2018).`
        : "Target penerima manfaat 4 SPM akan terhitung otomatis begitu estimasi pengungsi tersedia.",
    },
    {
      code: "I",
      title: "Dukungan Lazismu, Penghimpunan Dana, & Logistik OMOR",
      body: `Sesuai SE PP No. 02/EDR/I.0/C/2013, penghimpunan dana satu pintu melalui rekening fiktif ${facts.lazismu?.rekeningFiktif ?? "BSI 7000-0000-2026 (SIMULASI Lazismu DIY)"}. Total tercatat: ${fmtIdr(lazismuCashIdr)} uang donasi & ${fmtId(lazismuNaturaPackages)} paket natura (SIMULASI), dengan ${totalDistCount} penyaluran logistik terpantau ke Posyan. Status Audit LPPK: ${facts.lazismu?.auditLppkStatus ?? "Belum"}.`,
    },
    {
      code: "J",
      title: "Akuntabilitas MEAL, Umpan Balik Warga, & Klarifikasi Hoaks",
      body: `Bagian Data-Informasi mencatat ${mealSnap.stats.hoaxTotal} laporan hoaks (${mealSnap.stats.hoaxClarified} klarifikasi diterbitkan). Antrean akuntabilitas MEAL memuat ${mealSnap.feedbackQueue.length} umpan balik warga (masuk: ${mealSnap.stats.feedbackMasuk}, diproses: ${mealSnap.stats.feedbackDiproses}, selesai: ${mealSnap.stats.feedbackSelesai}) dengan prioritas kelompok rentan merujuk Fikih Kebencanaan Munas Tarjih XXIX (${mealSnap.fikihCitation.refId}).`,
    },
    {
      code: "K",
      title: "Kendala Lapangan, Kejujuran Kapasitas Unknown, & Kebutuhan Mendesak",
      body: `Tercatat ${facts.unknownCapacityCount} unit/aset berstatus kapasitas 'unknown' di wilayah DIY — unit unknown tidak pernah dihitung sebagai kapasitas tersedia dan tidak menurunkan Kelas Respons. Kendala utama meliputi akses jembatan tertimbun pasir di hulu Gendol, genangan bantaran Opak, serta kesiapsiagaan Mode Sinyal Putus (kanal radio ORARI/RAPI VHF 145.000 MHz SIMULASI).`,
    },
    {
      code: "L",
      title: "Rencana Operasi 24–72 Jam, Lapor Naik, & Penanggung Jawab",
      body: `Rencana tindak lanjut: stabilisasi layanan 4 SPM di Posyan Sleman & Bantul, distribusi lanjutan Lazismu, penuntasan umpan balik air bersih/lansia, dan pengiriman Lapor Naik berjenjang kepada PWM DIY serta MDMC / LRB Pimpinan Pusat (PDB2019 hlm. 41). Penanggung jawab: Ketua MDMC PWM DIY & Ketua PWM DIY (Demo — tanpa nama orang nyata).${meetingActionsText}`,
    },
  ];

  // Bangun versi WhatsApp ringkas yang DIJAMIN <= 1.500 karakter & angka identik
  const waRaw = [
    `*SITREP #${sitrepNumber} MDMC PWM DIY [SIMULASI]*`,
    `Waktu Dunia: 7 Des 2026 ${facts.hhmm} WIB | Seed ${facts.seed}`,
    `Status: *${kelasLabel}* · Internal MDMC (usulan)`,
    `Status Resmi Pemerintah: Kolom terpisah (BMKG/PVMBG/BPBD)`,
    ``,
    `*1. Dampak (Satu Fakta Dunia)*`,
    impactAvailable
      ? `- Wilayah: ${kabupatenList.join(" & ")} (${totalKalurahan} kalurahan, ${totalAreaKm2} km²)`
      : `- Wilayah: Pemantauan pra-kejadian DIY`,
    impactAvailable
      ? `- Terdampak: ${fmtId(totalAffected)} jiwa (${fmtId(totalAffectedLow)}–${fmtId(totalAffectedHigh)})`
      : `- Terdampak: Menunggu data kejadian`,
    impactAvailable
      ? `- Pengungsi: ${fmtId(totalDisplaced)} jiwa | Luka: ${fmtId(totalInjured)} jiwa`
      : `- Pengungsi: Menunggu data kejadian`,
    ``,
    `*2. Posko, Relawan & 4 SPM (Sphere 2018)*`,
    `- Poskor aktif: ${poskoSnap.poskorList.length} | Posyan aktif: ${poskoSnap.posyanList.length} (maks 2 kal/Posyan)`,
    `- Relawan penugasan: ${activeVolunteerTotal} org (3 syarat bertugas)`,
    `- SPM: Pangan ${fmtId(spmBeneficiaries.panganPorsiPerHari)} porsi/hr | Air ${fmtId(spmBeneficiaries.airLitersPerDay)} L/hr | Hunian ${fmtId(spmBeneficiaries.hunianSqm)} m² | Jamban ${fmtId(spmBeneficiaries.jambanUnits)}`,
    ``,
    `*3. Lazismu, MEAL & Hoaks*`,
    `- Lazismu (fiktif): ${fmtIdr(lazismuCashIdr)} & ${fmtId(lazismuNaturaPackages)} paket natura | LPPK: Belum`,
    `- Hoaks terpantau: ${mealSnap.stats.hoaxTotal} | Antrean MEAL: ${mealSnap.feedbackQueue.length} (FIKIH-RENTAN)`,
    `- Catatan jujur: ${facts.unknownCapacityCount} unit kapasitas unknown tidak dihitung tersedia`,
    ``,
    `Tembusan: PWM DIY & MDMC PP | Sidik Jejak: ${fpShort}`,
    `_${SITREP_WATERMARK} — Tanpa nama orang nyata_`,
  ].join("\n");

  const waText = clampWaText(waRaw, SITREP_WA_MAX_CHARS);

  const metrics: SitrepMetrics = {
    worldTime: facts.worldTime,
    hhmm: facts.hhmm,
    seed: facts.seed,
    fingerprint: facts.fingerprint,
    activeResponseClass: facts.activeResponseClass,
    kabupatenList,
    totalKalurahan,
    totalAffected,
    totalAffectedLow,
    totalAffectedHigh,
    totalDisplaced,
    totalDisplacedLow,
    totalDisplacedHigh,
    totalInjured,
    totalAreaKm2,
    poskorCount: poskoSnap.poskorList.length,
    posyanCount: poskoSnap.posyanList.length,
    volunteersActiveCount: activeVolunteerTotal,
    volunteersByPosko,
    spmBeneficiaries,
    lazismuCashIdr,
    lazismuNaturaPackages,
    unknownCapacityCount: facts.unknownCapacityCount,
  };

  return {
    id: `preview_sitrep_${sitrepNumber}_${facts.hhmm.replace(":", "")}`,
    sitrepNumber,
    title: `SITREP #${sitrepNumber} Tanggap Darurat MDMC PWM DIY (7 Desember 2026 · ${facts.hhmm} WIB)`,
    status: "draf",
    sections,
    waText,
    waCharCount: waText.length,
    metrics,
    reportUpId: null,
    createdByRole: "ketua_mdmc_diy",
    approvedByRole: null,
    approvedByJabatan: null,
    createdAtWorldTime: facts.worldTime,
    approvedAtWorldTime: null,
    watermark: SITREP_WATERMARK,
    source: "preview",
    dataStatus: "SIMULASI",
  };
}

function mapSitrepRow(
  row: SitrepReportRow,
  fallbackMetrics: SitrepMetrics
): SitrepDraftDto {
  const sections = JSON.parse(row.sectionsJson) as SitrepSection[];
  const approvedJabatan =
    row.approvedByRole && isValidRoleId(row.approvedByRole)
      ? ROLE_MAP[row.approvedByRole].jabatan
      : row.approvedByJabatan ?? null;

  return {
    id: row.id,
    sitrepNumber: row.sitrepNumber,
    title: row.title,
    status: row.status === "disahkan" ? "disahkan" : "draf",
    sections,
    waText: row.waText,
    waCharCount: row.waCharCount,
    metrics: {
      ...fallbackMetrics,
      fingerprint: row.fingerprintRef,
    },
    reportUpId: row.reportUpId ?? null,
    createdByRole: row.createdByRole,
    approvedByRole: row.approvedByRole ?? null,
    approvedByJabatan: approvedJabatan,
    createdAtWorldTime: row.createdAtWorldTime,
    approvedAtWorldTime: row.approvedAtWorldTime ?? null,
    watermark: SITREP_WATERMARK,
    source: row.source === "world" ? "world" : "user",
    dataStatus: "SIMULASI",
  };
}

export async function getSitrepSnapshot(db: MdisDb): Promise<{
  worldTime: string;
  hhmm: string;
  meetingClosed: boolean;
  preview: SitrepDraftDto;
  savedReports: SitrepDraftDto[];
  dataStatus: "SIMULASI";
}> {
  const [preview, rows] = await Promise.all([
    generateSitrepDraft(db),
    db
      .select()
      .from(sitrepReports)
      .orderBy(desc(sitrepReports.createdAtWorldTime)),
  ]);

  const savedReports = rows.map((r) => mapSitrepRow(r, preview.metrics));
  const meetingClosed =
    hhmmToMinutes(preview.metrics.hhmm) >= hhmmToMinutes("19:00") ||
    savedReports.length > 0;

  // Jika >= 19:00 dan belum ada SITREP tersimpan manual, proyeksikan draf SITREP #1 19:00 secara deterministik
  const allSaved =
    savedReports.length === 0 &&
    hhmmToMinutes(preview.metrics.hhmm) >= hhmmToMinutes("19:00")
      ? [
          {
            ...preview,
            id: "world_sitrep_1900_01",
            createdAtWorldTime: hhmmToIso("19:00"),
            source: "world" as const,
          },
        ]
      : savedReports;

  return {
    worldTime: preview.metrics.worldTime,
    hhmm: preview.metrics.hhmm,
    meetingClosed,
    preview,
    savedReports: allSaved,
    dataStatus: "SIMULASI",
  };
}

export async function closeDailyMeetingAndDraftSitrep(
  db: MdisDb,
  input: { actorRole: string; sitrepNumber?: number }
): Promise<
  | { ok: true; httpStatus: 201; sitrep: SitrepDraftDto }
  | { ok: false; httpStatus: 403; code: string; error: string }
> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk menyusun draf SITREP harian.",
    };
  }
  const roleDef = ROLE_MAP[input.actorRole];
  const allowed =
    roleDef.permissions.includes("sitrep:approve") ||
    roleDef.permissions.includes("koordinasi:send");
  if (!allowed) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${roleDef.jabatan}' tidak berwenang menutup rapat harian & menyusun SITREP.`,
    };
  }

  const existingRows = await db.select({ id: sitrepReports.id }).from(sitrepReports);
  const sitrepNumber = input.sitrepNumber ?? existingRows.length + 1;
  const draft = await generateSitrepDraft(db, { sitrepNumber });

  const id = deterministicId(
    "sitrep",
    `${draft.metrics.worldTime}|${sitrepNumber}|${existingRows.length + 1}`
  );

  const inserted = await db
    .insert(sitrepReports)
    .values({
      id,
      sitrepNumber,
      title: draft.title,
      status: "draf",
      sectionsJson: JSON.stringify(draft.sections),
      waText: draft.waText,
      waCharCount: draft.waCharCount,
      fingerprintRef: draft.metrics.fingerprint,
      reportUpId: null,
      createdByRole: input.actorRole,
      approvedByRole: null,
      approvedByJabatan: null,
      createdAtWorldTime: draft.metrics.worldTime,
      approvedAtWorldTime: null,
      watermark: SITREP_WATERMARK,
      source: "user",
      dataStatus: "SIMULASI",
    })
    .returning();

  await db.insert(auditLogs).values({
    worldTime: draft.metrics.worldTime,
    actorRole: input.actorRole,
    action: "sitrep.drafted",
    entityType: "sitrep_report",
    entityId: id,
    detailJson: JSON.stringify({
      sitrepNumber,
      sectionsCount: draft.sections.length,
      waCharCount: draft.waCharCount,
      fingerprint: draft.metrics.fingerprint,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    sitrep: mapSitrepRow(inserted[0]!, draft.metrics),
  };
}

export async function approveSitrep(
  db: MdisDb,
  input: { sitrepId: string; actorRole: string }
): Promise<
  | {
      ok: true;
      httpStatus: 200;
      sitrep: SitrepDraftDto;
      reportUp: ReportUpDto | null;
    }
  | { ok: false; httpStatus: 403 | 404; code: string; error: string }
> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk mengesahkan SITREP.",
    };
  }
  const roleDef = ROLE_MAP[input.actorRole];
  if (!roleDef.permissions.includes("sitrep:approve")) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${roleDef.jabatan}' tidak memiliki izin 'sitrep:approve'. Pengesahan SITREP hanya oleh Ketua MDMC DIY, Ketua PWM DIY, atau Admin MDMC PP.`,
    };
  }

  const preview = await generateSitrepDraft(db);
  const existing = await db
    .select()
    .from(sitrepReports)
    .where(eq(sitrepReports.id, input.sitrepId))
    .limit(1);

  let targetRow = existing[0];
  if (!targetRow && input.sitrepId === "world_sitrep_1900_01") {
    const insertedWorld = await db
      .insert(sitrepReports)
      .values({
        id: "world_sitrep_1900_01",
        sitrepNumber: preview.sitrepNumber,
        title: preview.title,
        status: "draf",
        sectionsJson: JSON.stringify(preview.sections),
        waText: preview.waText,
        waCharCount: preview.waCharCount,
        fingerprintRef: preview.metrics.fingerprint,
        reportUpId: null,
        createdByRole: "ketua_mdmc_diy",
        approvedByRole: null,
        approvedByJabatan: null,
        createdAtWorldTime: hhmmToIso("19:00"),
        approvedAtWorldTime: null,
        watermark: SITREP_WATERMARK,
        source: "world",
        dataStatus: "SIMULASI",
      })
      .returning();
    targetRow = insertedWorld[0];
  }

  if (!targetRow) {
    return {
      ok: false,
      httpStatus: 404,
      code: "NOT_FOUND",
      error: `SITREP '${input.sitrepId}' tidak ditemukan.`,
    };
  }

  // Otomatis Lapor Naik SITREP ke PWM DIY & MDMC PP (PDB2019 hlm. 41)
  const reportUpRes = await submitReportUp(db, {
    reportType: "sitrep_harian",
    originUnitId: "mdmc_pwm_diy",
    subject: `${targetRow.title} — Disahkan ${roleDef.jabatan}`,
    summary: `SITREP #${targetRow.sitrepNumber} (A–L & WA ${targetRow.waCharCount} karakter) telah disahkan dan dikirim berjenjang ke PWM DIY & MDMC PP (Sidik Jejak ${targetRow.fingerprintRef.slice(0, 12)}).`,
    actorRole: input.actorRole,
  });

  const reportUpDto = reportUpRes.ok ? reportUpRes.reportUp : null;

  const updated = await db
    .update(sitrepReports)
    .set({
      status: "disahkan",
      approvedByRole: input.actorRole,
      approvedByJabatan: roleDef.jabatan,
      approvedAtWorldTime: preview.metrics.worldTime,
      reportUpId: reportUpDto?.id ?? targetRow.reportUpId,
    })
    .where(eq(sitrepReports.id, targetRow.id))
    .returning();

  await db.insert(auditLogs).values({
    worldTime: preview.metrics.worldTime,
    actorRole: input.actorRole,
    action: "sitrep.approved",
    entityType: "sitrep_report",
    entityId: targetRow.id,
    detailJson: JSON.stringify({
      sitrepNumber: targetRow.sitrepNumber,
      reportUpId: reportUpDto?.id ?? null,
      reachedPusat: reportUpDto?.reachedPusat ?? true,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 200,
    sitrep: mapSitrepRow(updated[0]!, preview.metrics),
    reportUp: reportUpDto,
  };
}
