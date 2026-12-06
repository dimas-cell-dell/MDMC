import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import type { MdisDb } from "@/db";
import {
  computeNeedsProfile,
  loadAvailableCapacityFromDb,
} from "@/lib/engines/needsProfile";
import {
  SURAT_TUGAS_TEMPLATE_NUMBER,
  getPoskoSnapshot,
  type CommandPostDto,
  type VolunteerRequirementStatus,
} from "@/lib/engines/posko";
import { computeQrdPlan } from "@/lib/engines/qrd";
import { rulesFor } from "@/lib/engines/rules";
import { generateSitrepDraft } from "@/lib/engines/sitrep";
import { computeScenarioImpactsAt } from "@/lib/world/scenario";
import { getTourSummary, getWorldOperationalFacts } from "@/lib/world/facts";
import { isoToHhmm } from "@/lib/time";

export const DOC_WATERMARK = "DRAF · SIMULASI" as const;

export type DocKind =
  | "sk_poskor"
  | "surat_tugas"
  | "rencana_operasi"
  | "sitrep"
  | "ringkasan_hari";
export type DocFormat = "docx" | "pdf";

export interface DraftDocumentSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  table?: {
    headers: string[];
    rows: string[][];
  };
}

export interface DraftDocumentModel {
  docKind: DocKind;
  documentTitle: string;
  documentNumber: string;
  subtitle: string;
  watermark: typeof DOC_WATERMARK;
  internalLabel: "Internal MDMC (usulan)";
  worldTime: string;
  hhmm: string;
  seed: number;
  fingerprintShort: string;
  ruleBasisSummary: string;
  sections: DraftDocumentSection[];
  signatoryTitle: string;
  signatoryUnit: string;
  signatoryNote: string;
}

export interface ExportDraftDocumentInput {
  docKind: DocKind;
  format: DocFormat;
  poskoId?: string;
  personnelId?: string;
  postType?: "poskorwil" | "poskorda";
}

export interface ExportDraftDocumentOutput {
  docKind: DocKind;
  format: DocFormat;
  title: string;
  filename: string;
  mimeType: string;
  watermark: typeof DOC_WATERMARK;
  buffer: Uint8Array;
}

/**
 * Normalisasi karakter agar aman pada font standar WinAnsi pdf-lib sambil mempertahankan
 * tanda tengah '·' (U+00B7) pada watermark 'DRAF · SIMULASI'.
 */
function sanitizePdfText(input: string): string {
  return input
    .replace(/→/g, "->")
    .replace(/↔/g, "<->")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/≠/g, "!=")
    .replace(/×/g, "x")
    .replace(/[✓✔]/g, "[OK]")
    .replace(/[✕✖]/g, "[X]")
    .replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014]/g, " ");
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = words[0]!;
  for (let i = 1; i < words.length; i += 1) {
    const word = words[i]!;
    if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  lines.push(current);
  return lines;
}

function selectTargetPoskor(
  poskorList: readonly CommandPostDto[],
  poskoId?: string,
  preferredType?: "poskorwil" | "poskorda"
): CommandPostDto | null {
  if (poskoId) {
    const exact = poskorList.find((p) => p.id === poskoId);
    if (exact) return exact;
  }
  if (preferredType) {
    const byType = poskorList.find((p) => p.postType === preferredType);
    if (byType) return byType;
  }
  return (
    poskorList.find((p) => p.postType === "poskorwil") ??
    poskorList.find((p) => p.postType === "poskorda") ??
    null
  );
}

function selectTargetVolunteer(
  volunteers: readonly VolunteerRequirementStatus[],
  personnelId?: string
): VolunteerRequirementStatus | null {
  if (personnelId) {
    const exact = volunteers.find((v) => v.personnelId === personnelId);
    if (exact) return exact;
  }
  return (
    volunteers.find((v) => v.suratTugasIssued) ??
    volunteers[0] ??
    null
  );
}

export async function buildDocumentModel(
  db: MdisDb,
  input: Omit<ExportDraftDocumentInput, "format">
): Promise<DraftDocumentModel> {
  const [poskoSnap, tourSummary, rulesPosko] = await Promise.all([
    getPoskoSnapshot(db),
    getTourSummary(db),
    rulesFor(db, { decision: "posko" }),
  ]);

  const hhmm = isoToHhmm(poskoSnap.worldTime);
  const impacts = computeScenarioImpactsAt(
    hhmm < "09:00" ? "09:00" : hhmm,
    poskoSnap.seed
  );
  const combined = impacts.combined;

  const ruleBasisSummary = rulesPosko.hasApprovedRules
    ? rulesPosko.rules
        .slice(0, 3)
        .map((r) => `${r.code} (${r.citation})`)
        .join("; ")
    : "Belum ada aturan yang disahkan — dokumen ini bersifat demo (rujukan korpus PDB2019 & Qaidah UPP Ps. 7)";

  const fingerprintShort = tourSummary.fingerprint.slice(0, 16);

  if (input.docKind === "sk_poskor") {
    const targetPoskor = selectTargetPoskor(
      poskoSnap.poskorList,
      input.poskoId,
      input.postType
    );
    const isWilayah =
      (targetPoskor?.postType ?? input.postType ?? "poskorda") === "poskorwil";
    const postName =
      targetPoskor?.name ??
      (isWilayah ? "Poskorwil MDMC PWM DIY" : "Poskorda MDMC PDM Sleman");
    const assetName =
      targetPoskor?.assetName ??
      (isWilayah
        ? (poskoSnap.recommendedPoskorwilAsset?.name ??
          "Gedung Dakwah Muhammadiyah PWM DIY")
        : (poskoSnap.recommendedPoskordaAsset?.name ??
          "Gedung Dakwah Muhammadiyah Sleman"));
    const lokasiRingkas = targetPoskor
      ? `${targetPoskor.kalurahan}, ${targetPoskor.kapanewon}, ${targetPoskor.kabupaten} (jarak aman ${targetPoskor.distanceToHazardKm} km di luar poligon zona bahaya)`
      : "Aset AUM terverifikasi di luar poligon zona bahaya (SIMULASI)";
    const skNumber =
      targetPoskor?.skNumber ??
      (isWilayah
        ? "002/SK-POSKOR/III.0/H/2026"
        : "001/SK-POSKOR/III.0/H/2026");

    const structureRows = (targetPoskor?.structure ?? []).map((s, idx) => [
      String(idx + 1),
      s.role,
      s.unit,
      s.reference,
    ]);

    return {
      docKind: "sk_poskor",
      documentTitle: isWilayah
        ? "SURAT KEPUTUSAN PEMBENTUKAN POS KOORDINASI WILAYAH (POSKORWIL)"
        : "SURAT KEPUTUSAN PEMBENTUKAN POS KOORDINASI DAERAH (POSKORDA)",
      documentNumber: `Nomor: ${skNumber} (${DOC_WATERMARK})`,
      subtitle: `${postName} · Skala ${isWilayah ? "Wilayah (Kelas B)" : "Daerah (Kelas C)"} · Internal MDMC (usulan)`,
      watermark: DOC_WATERMARK,
      internalLabel: "Internal MDMC (usulan)",
      worldTime: poskoSnap.worldTime,
      hhmm,
      seed: poskoSnap.seed,
      fingerprintShort,
      ruleBasisSummary,
      sections: [
        {
          heading: "1. Menimbang & Situasi Terkini (Satu Sumber Fakta Dunia)",
          paragraphs: [
            `Berdasarkan pemantauan dunia simulasi MDIS (7 Desember 2026 pukul ${hhmm} WIB, seed ${poskoSnap.seed}, sidik jejak ${fingerprintShort}), tercatat ${combined?.kalurahanCount ?? 5} kalurahan terdampak dengan estimasi ${(combined?.affectedPeople ?? 2185).toLocaleString("id-ID")} jiwa terdampak (rentang ${(combined?.affectedRange.low ?? 1748).toLocaleString("id-ID")}–${(combined?.affectedRange.high ?? 2622).toLocaleString("id-ID")}) dan ${(combined?.displacedPeople ?? 656).toLocaleString("id-ID")} pengungsi (SIMULASI).`,
            "Seluruh klasifikasi Tingkat Siaga dan Kelas Respons dalam dokumen ini adalah Internal MDMC (usulan) dan terpisah penuh dari Status Resmi BMKG/PVMBG/BNPB/BPBD.",
          ],
        },
        {
          heading: "2. Mengingat (Dasar Aturan Persyarikatan)",
          bullets: [
            `Dasar aturan aktif: ${ruleBasisSummary}.`,
            "SK PP Muhammadiyah No. 264/KEP/I.0/B/2012 & Qaidah UPP No. 01/QDH/I.0/B/2013 Ps. 7(2): Lembaga tidak menerbitkan instruksi; pembentukan Poskor ditetapkan oleh Pimpinan Persyarikatan.",
            isWilayah
              ? "Pedoman Penanganan Darurat Bencana MDMC 2019 (PDB2019) hlm. 16 mengenai pembentukan Poskorwil skala Wilayah (Kelas B)."
              : "Pedoman Penanganan Darurat Bencana MDMC 2019 (PDB2019) hlm. 24 mengenai pembentukan Poskorda skala Daerah (Kelas C) di lokasi AUM aman di luar zona bahaya.",
          ],
        },
        {
          heading: "3. Penetapan Lokasi Poskor Terverifikasi Aman",
          bullets: [
            `Nama Pos Komando: ${postName}`,
            `Lokasi Aset AUM: ${assetName}`,
            `Wilayah & Verifikasi Spasial Turf.js: ${lokasiRingkas}`,
            `Status Keamanan Zona Bahaya: AMAN (Di luar poligon bahaya aktif)`,
          ],
        },
        {
          heading: "4. Struktur Organisasi Poskor (Tanpa Nama Orang Nyata)",
          table: {
            headers: ["No", "Jabatan Struktur", "Unit Penanggung Jawab", "Rujukan"],
            rows:
              structureRows.length > 0
                ? structureRows
                : [
                    ["1", "Koordinator Poskor", "MDMC setempat", "PDB2019 hlm. 16/24"],
                    ["2", "Unit Operasi & Logistik", "MDMC + Ortom + Lazismu", "PDB2019 hlm. 16/24"],
                  ],
          },
        },
      ],
      signatoryTitle: isWilayah
        ? "Ketua Pimpinan Wilayah Muhammadiyah DIY (Demo)"
        : "Ketua Pimpinan Daerah Muhammadiyah Sleman (Demo)",
      signatoryUnit: isWilayah ? "PWM DIY" : "PDM Sleman",
      signatoryNote: `${DOC_WATERMARK} — Pengesahan demo, bukan naskah resmi MDMC / PP Muhammadiyah. Tanpa nama orang nyata.`,
    };
  }

  if (input.docKind === "surat_tugas") {
    const vol = selectTargetVolunteer(poskoSnap.volunteers, input.personnelId);
    const nomor = vol?.suratTugasNumber ?? SURAT_TUGAS_TEMPLATE_NUMBER;

    return {
      docKind: "surat_tugas",
      documentTitle: "SURAT TUGAS RELAWAN TANGGAP DARURAT MDMC",
      documentNumber: `Nomor: ${nomor} (${DOC_WATERMARK})`,
      subtitle: `Format Standar ${SURAT_TUGAS_TEMPLATE_NUMBER} · Data Relawan Fiktif (SIMULASI)`,
      watermark: DOC_WATERMARK,
      internalLabel: "Internal MDMC (usulan)",
      worldTime: poskoSnap.worldTime,
      hhmm,
      seed: poskoSnap.seed,
      fingerprintShort,
      ruleBasisSummary,
      sections: [
        {
          heading: "1. Identitas Relawan Ditugaskan (Nama Fiktif — SIMULASI)",
          table: {
            headers: ["Atribut", "Keterangan (SIMULASI)"],
            rows: [
              ["Nomor Surat Tugas", nomor],
              ["Nama Relawan (Fiktif)", vol?.name ?? "Relawan Simulasi MDMC"],
              ["Unit / Ortom Asal", vol?.orgUnitName ?? "MDMC PDM Sleman"],
              ["Kabupaten Asal", vol?.kabupaten ?? "Sleman"],
              [
                "Kompetensi Inti (PDB2019 hlm. 36)",
                vol?.competencies.join(", ") || "kaji_cepat, sar",
              ],
              ["Kontak Fiktif", vol?.phoneFiktif ?? "0800-SIMULASI-1001"],
              ["Posko Penugasan", vol?.poskoName ?? "Poskorda MDMC PDM Sleman"],
            ],
          },
        },
        {
          heading: "2. Verifikasi Tiga Syarat Relawan Bertugas (PDB2019 hlm. 34 & 37)",
          table: {
            headers: ["Syarat Wajib", "Status Verifikasi"],
            rows: [
              [
                "1. Surat Tugas Resmi Diterbitkan",
                vol?.suratTugasIssued ? "TERPENUHI" : "BELUM (Draf)",
              ],
              [
                "2. Pemeriksaan Kesehatan Relawan",
                vol?.healthChecked ? "TERPENUHI" : "BELUM",
              ],
              [
                "3. Orientasi Penugasan & Keselamatan",
                vol?.oriented ? "TERPENUHI" : "BELUM",
              ],
              [
                "Status Penugasan Saat Ini",
                (vol?.status ?? "draf_tugas").toUpperCase(),
              ],
            ],
          },
        },
        {
          heading: "3. Ketentuan Penugasan Lapangan",
          bullets: [
            "Relawan baru berstatus BERTUGAS di zona operasi apabila seluruh 3 syarat di atas telah terpenuhi dan tercatat di Poskor.",
            "Wajib mematuhi prinsip martabat penyintas & prioritas kelompok rentan (Fikih Kebencanaan Munas Tarjih XXIX).",
            "Wajib melapor secara berkala kepada Koordinator Poskor/Posyan dan mematuhi batas keselamatan zona bahaya.",
          ],
        },
      ],
      signatoryTitle: "Ketua MDMC PWM DIY / Koordinator Poskor (Demo)",
      signatoryUnit: "MDMC PWM DIY (diketahui Pimpinan Persyarikatan)",
      signatoryNote: `${DOC_WATERMARK} — Contoh draf Surat Tugas relawan fiktif tanpa nama orang nyata & tanpa nomor HP nyata.`,
    };
  }

  if (input.docKind === "sitrep") {
    const [sitrep, sitrepRules] = await Promise.all([
      generateSitrepDraft(db),
      rulesFor(db, { decision: "sitrep" }),
    ]);

    const sitrepRuleSummary = sitrepRules.hasApprovedRules
      ? sitrepRules.rules
          .slice(0, 3)
          .map((r) => `${r.code} (${r.citation})`)
          .join("; ")
      : "Belum ada aturan yang disahkan — dokumen ini bersifat demo (rujukan korpus PDB2019 hlm. 41)";

    return {
      docKind: "sitrep",
      documentTitle: `LAPORAN SITUASI (SITREP) #${sitrep.sitrepNumber} — FORMAT MDMC BAGIAN A–L`,
      documentNumber: `Nomor: 00${sitrep.sitrepNumber}/SITREP/MDMC-DIY/XII/2026 (${DOC_WATERMARK})`,
      subtitle: `Satu Sumber Fakta Dunia (${sitrep.metrics.hhmm} WIB · Seed ${sitrep.metrics.seed}) · Internal MDMC (usulan)`,
      watermark: DOC_WATERMARK,
      internalLabel: "Internal MDMC (usulan)",
      worldTime: sitrep.metrics.worldTime,
      hhmm: sitrep.metrics.hhmm,
      seed: sitrep.metrics.seed,
      fingerprintShort: sitrep.metrics.fingerprint.slice(0, 16),
      ruleBasisSummary: sitrepRuleSummary,
      sections: [
        ...sitrep.sections.map((sec) => ({
          heading: `Bagian ${sec.code}. ${sec.title}`,
          paragraphs: [sec.body],
          bullets: sec.bullets,
        })),
        {
          heading: `Lampiran: Versi WhatsApp Ringkas (${sitrep.waCharCount} / 1.500 karakter)`,
          paragraphs: [sitrep.waText],
        },
      ],
      signatoryTitle: "Ketua MDMC PWM DIY / Disahkan Ketua PWM DIY (Demo)",
      signatoryUnit: "Poskorwil MDMC PWM DIY (Lapor Naik ke PWM & MDMC PP)",
      signatoryNote: `${DOC_WATERMARK} — SITREP A–L & versi WA dihasilkan otomatis dari satu sumber fakta dunia (facts.ts).`,
    };
  }

  if (input.docKind === "ringkasan_hari") {
    const [opFacts, summary] = await Promise.all([
      getWorldOperationalFacts(db),
      getTourSummary(db),
    ]);
    const comb = opFacts.combinedImpact;
    const sleman = opFacts.slemanImpact;
    const bantul = opFacts.bantulImpact;

    return {
      docKind: "ringkasan_hari",
      documentTitle: 'RINGKASAN HARI INI DI MDMC DIY ("SATU HARI DI MDMC DIY")',
      documentNumber: `Nomor: 001/RINGKASAN-HARI/MDMC-DIY/XII/2026 (${DOC_WATERMARK})`,
      subtitle: `Satu Sumber Fakta Dunia (${opFacts.hhmm} WIB · Seed ${opFacts.seed} · ${summary.chaptersCompleted}/${summary.totalChapters} Bab)`,
      watermark: DOC_WATERMARK,
      internalLabel: "Internal MDMC (usulan)",
      worldTime: opFacts.worldTime,
      hhmm: opFacts.hhmm,
      seed: opFacts.seed,
      fingerprintShort: opFacts.fingerprint.slice(0, 16),
      ruleBasisSummary,
      sections: [
        {
          heading: "1. Dampak Gabungan & Eskalasi Skala Respons (SIMULASI)",
          paragraphs: [
            `Total dampak gabungan DIY: ${comb ? `${comb.kalurahanCount} kalurahan di ${comb.kabupatenList.join(" & ")}, ${comb.affectedPeople.toLocaleString("id-ID")} jiwa terdampak (rentang ${comb.affectedLow.toLocaleString("id-ID")}–${comb.affectedHigh.toLocaleString("id-ID")}), ${comb.displacedPeople.toLocaleString("id-ID")} pengungsi, ${comb.injuredPeople} luka, luas ${comb.areaKm2} km².` : "Belum tercatat dampak di jam dunia aktif."}`,
            `Rincian wilayah: Sleman ${sleman ? `${sleman.kalurahanCount} kalurahan / ${sleman.affectedPeople.toLocaleString("id-ID")} terdampak / ${sleman.displacedPeople.toLocaleString("id-ID")} pengungsi` : "belum tercatat"}; Bantul ${bantul ? `${bantul.kalurahanCount} kalurahan / ${bantul.affectedPeople.toLocaleString("id-ID")} terdampak / ${bantul.displacedPeople.toLocaleString("id-ID")} pengungsi` : "belum tercatat"}.`,
            `Kelas Respons aktif: Kelas ${opFacts.activeResponseClass} (Internal MDMC (usulan)) — terpisah penuh dari Status Resmi BMKG/PVMBG/BNPB/BPBD.`,
          ],
        },
        {
          heading: "2. Kebutuhan 7 Bencana, Posko, QRD, & Lazismu–MEAL",
          bullets: [
            `Kebutuhan & Sphere 2018 (BERSUMBER): ${opFacts.needs ? `${opFacts.needs.posyanNeeded} Posyan, ${opFacts.needs.totalKompetensiRelawan} kompetensi relawan, ${opFacts.needs.waterLitersPerDay.toLocaleString("id-ID")} L air/hari, ${opFacts.needs.shelterSqm.toLocaleString("id-ID")} m² hunian, ${opFacts.needs.latrinesNeeded} jamban (${opFacts.unknownCapacityCount} unit unknown tidak dihitung tersedia).` : "Menunggu pemutakhiran."}`,
            `Lazismu OMOR (SIMULASI): ${opFacts.lazismu ? `Rp ${opFacts.lazismu.donasiCashIdr.toLocaleString("id-ID")} + ${opFacts.lazismu.donasiNaturaPackages} paket natura via ${opFacts.lazismu.rekeningFiktif} (Diaudit LPPK: ${opFacts.lazismu.auditLppkStatus}, tembusan MDMC PP & Lazismu PP).` : "Belum tercatat."}`,
            `MEAL, Hoaks, SITREP, & Gempa Malam: ${opFacts.sitrep ? `SITREP #${opFacts.sitrep.sitrepNumber} (${opFacts.sitrep.sections.length} bagian A–L & WA <= 1.500 kar)` : "SITREP belum diterbitkan"}; ${opFacts.quake ? `Gempa M${opFacts.quake.magnitude} Bantul -> QRD <= 5 dtk + Mode Sinyal Putus (radio ORARI/RAPI).` : "Belum ada gempa malam."}`,
          ],
        },
        {
          heading: "3. Permohonan Persetujuan Pilot 3 Bulan DIY -> 38 PWM",
          bullets: [
            "Validasi konsep integrasi pemantauan, kebutuhan 7 bencana, QRD, dan Dua Jalur Persyarikatan (SK PP 264/2012 & Qaidah UPP Ps. 7).",
            "Persetujuan pilot 3 bulan di MDMC Wilayah DIY (ekspor SICARA PCM/PRM, impor kapasitas 5 PDM, SK parameter pimpinan, & 1 latihan gabungan).",
            "Mandat peta jalan replikasi Region Pack ke 38 PWM seluruh Indonesia.",
          ],
        },
      ],
      signatoryTitle: "Ketua MDMC PWM DIY / Disampaikan kepada Pimpinan MDMC PP (Demo)",
      signatoryUnit: "Poskorwil MDMC PWM DIY",
      signatoryNote: `${DOC_WATERMARK} — Sidik jejak lengkap SHA-256: ${opFacts.fingerprint}. Tanpa nama orang nyata.`,
    };
  }

  // rencana_operasi (36–72 jam)
  const activeKabList = combined?.kabupatenList ?? ["Sleman"];
  const capSummary = await loadAvailableCapacityFromDb(db, activeKabList);
  const needs = computeNeedsProfile({
    hazardType: combined && activeKabList.length >= 2 ? "banjir" : "lahar_dingin",
    affectedPeople: combined?.affectedPeople ?? 2185,
    displacedPeople: combined?.displacedPeople ?? 656,
    injuredPeople: combined?.injuredPeople ?? 9,
    householdsAffected: combined?.householdsAffected ?? 685,
    childrenCount: combined?.vulnerable.totalAnak ?? 655,
    kalurahanCount: combined?.kalurahanCount ?? 5,
    kabupatenList: activeKabList,
    capacitySummary: capSummary,
  });
  const qrdPlan = await computeQrdPlan(db, {
    scenarioKey: hhmm >= "21:30" ? "gempa_bantul" : activeKabList.length >= 2 ? "banjir_bantul" : "lahar_sleman",
  });

  const spmRows = needs.rows
    .filter((r) => r.group === "spm")
    .map((r) => [
      r.label,
      `${r.required.toLocaleString("id-ID")} ${r.unit}`,
      r.dataStatus,
      r.sourceRef,
    ]);

  const qrdRows = qrdPlan.selectedUnits.slice(0, 5).map((u, idx) => [
    String(idx + 1),
    u.name,
    u.categoryLabel,
    `${u.distanceKm} km / ${u.estimatedMinutes} mnt`,
    u.availableSummary,
  ]);

  const posyanRows = poskoSnap.posyanList.map((p, idx) => [
    String(idx + 1),
    p.name,
    p.servedKalurahan.join(", "),
    `${p.psychosocialTeamSize ?? 8} relawan`,
    p.safeFromHazard ? `Aman (${p.distanceToHazardKm} km)` : "Waspada",
  ]);

  return {
    docKind: "rencana_operasi",
    documentTitle: "RENCANA OPERASI TANGGAP DARURAT 36–72 JAM",
    documentNumber: `Nomor: 001/RENOPS-72J/MDMC-DIY/XII/2026 (${DOC_WATERMARK})`,
    subtitle: `Periode Operasi 36–72 Jam · Satu Sumber Fakta Dunia (${hhmm} WIB · Seed ${poskoSnap.seed})`,
    watermark: DOC_WATERMARK,
    internalLabel: "Internal MDMC (usulan)",
    worldTime: poskoSnap.worldTime,
    hhmm,
    seed: poskoSnap.seed,
    fingerprintShort,
    ruleBasisSummary,
    sections: [
      {
        heading: "1. Ringkasan Situasi & Angka Dampak (SIMULASI)",
        paragraphs: [
          `Wilayah terdampak: ${activeKabList.join(", ")} (${combined?.kalurahanCount ?? 5} kalurahan). Estimasi jiwa terdampak: ${(combined?.affectedPeople ?? 2185).toLocaleString("id-ID")} jiwa (rentang ${(combined?.affectedRange.low ?? 1748).toLocaleString("id-ID")}–${(combined?.affectedRange.high ?? 2622).toLocaleString("id-ID")}), pengungsi ${(combined?.displacedPeople ?? 656).toLocaleString("id-ID")} jiwa, luka ${(combined?.injuredPeople ?? 9)} jiwa.`,
          capSummary.unknownWarning
            ? `Catatan kejujuran kapasitas: ${capSummary.unknownWarning} — unit unknown tidak dihitung sebagai tersedia.`
            : "Seluruh unit terdampak memiliki catatan kapasitas.",
        ],
      },
      {
        heading: "2. Prioritas 4 Standar Pelayanan Minimal (SPM) & Standar Sphere 2018",
        table: {
          headers: ["Sektor SPM", "Target 36–72 Jam", "Status Data", "Rujukan"],
          rows: spmRows,
        },
      },
      {
        heading: "3. Pengerahan Unit Cepat (QRD) Terdekat",
        table: {
          headers: ["No", "Unit Persyarikatan", "Kategori", "Jarak / ETA", "Kapasitas"],
          rows: qrdRows,
        },
      },
      {
        heading: "4. Jaringan Poskor & Posyan Aktif (Batas Maks 2 Kalurahan/Posyan)",
        table: {
          headers: ["No", "Pos Pelayanan", "Kalurahan Dilayani (<=2)", "Tim Psikososial", "Lokasi"],
          rows:
            posyanRows.length > 0
              ? posyanRows
              : [["1", "Belum ada Posyan aktif pada jam ini", "-", "8–20 relawan", "Menunggu pembukaan"]],
        },
      },
      {
        heading: "5. Protokol Komunikasi Cadangan (Mode Sinyal Putus 36–72 Jam)",
        bullets: [
          "Kanal primer: Jaringan koordinasi Pusdalops MDMC PWM DIY & Dua Jalur Persyarikatan (Koordinasi MDMC vs. Instruksi Pimpinan).",
          "Kanal darurat sinyal putus: Siaran radio amatir ORARI/RAPI VHF 145.000 MHz (SIMULASI) untuk pelaporan kondisi RS PKU, Poskor, dan Posyan.",
          "Evaluasi operasi dilaksanakan pada rapat koordinasi harian pukul 19:00 WIB dengan penerbitan SITREP A–L & versi WA (<= 1.500 karakter).",
        ],
      },
    ],
    signatoryTitle: "Ketua Poskorwil / Ketua MDMC PWM DIY (Demo)",
    signatoryUnit: "MDMC PWM DIY (atas persetujuan PWM DIY)",
    signatoryNote: `${DOC_WATERMARK} — Rencana Operasi 36–72 jam prototipe MDIS. Seluruh angka berasal dari dunia simulasi deterministik.`,
  };
}

function buildDocxTable(headers: string[], rows: string[][]): Table {
  const colWidthPct = Math.floor(100 / Math.max(1, headers.length));

  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map(
      (h) =>
        new TableCell({
          width: { size: colWidthPct, type: WidthType.PERCENTAGE },
          shading: {
            type: ShadingType.CLEAR,
            fill: "E2E8F0",
            color: "auto",
          },
          children: [
            new Paragraph({
              children: [new TextRun({ text: h, bold: true, size: 18 })],
            }),
          ],
        })
    ),
  });

  const bodyRows = rows.map(
    (cells) =>
      new TableRow({
        children: cells.map(
          (val) =>
            new TableCell({
              width: { size: colWidthPct, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  children: [new TextRun({ text: val, size: 18 })],
                }),
              ],
            })
        ),
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...bodyRows],
  });
}

export async function generateDraftDocx(
  model: DraftDocumentModel
): Promise<Uint8Array> {
  const children: Array<Paragraph | Table> = [
    // Banner Watermark tegas di bagian atas dokumen
    new Paragraph({
      alignment: AlignmentType.CENTER,
      shading: {
        type: ShadingType.CLEAR,
        fill: "FEF3C7",
        color: "auto",
      },
      border: {
        top: { style: BorderStyle.SINGLE, size: 6, color: "D97706" },
        bottom: { style: BorderStyle.SINGLE, size: 6, color: "D97706" },
        left: { style: BorderStyle.SINGLE, size: 6, color: "D97706" },
        right: { style: BorderStyle.SINGLE, size: 6, color: "D97706" },
      },
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `${model.watermark} — DOKUMEN PROTOTIPE MDIS (${model.internalLabel})`,
          bold: true,
          color: "92400E",
          size: 20,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: model.documentTitle,
          bold: true,
          size: 28,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: model.documentNumber,
          bold: true,
          size: 20,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `${model.subtitle} | Waktu Simulasi: ${model.worldTime} | Sidik Jejak: ${model.fingerprintShort}`,
          italics: true,
          size: 18,
          color: "475569",
        }),
      ],
    }),
  ];

  for (const section of model.sections) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 100 },
        children: [
          new TextRun({
            text: section.heading,
            bold: true,
            size: 22,
          }),
        ],
      })
    );

    if (section.paragraphs) {
      for (const p of section.paragraphs) {
        children.push(
          new Paragraph({
            spacing: { after: 100 },
            children: [new TextRun({ text: p, size: 20 })],
          })
        );
      }
    }

    if (section.bullets) {
      for (const b of section.bullets) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 60 },
            children: [new TextRun({ text: b, size: 20 })],
          })
        );
      }
    }

    if (section.table) {
      children.push(buildDocxTable(section.table.headers, section.table.rows));
      children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
    }
  }

  // Blok tanda tangan jabatan (tanpa nama orang nyata)
  children.push(
    new Paragraph({
      spacing: { before: 300, after: 60 },
      children: [
        new TextRun({
          text: `Yogyakarta (Simulasi), 7 Desember 2026 · ${model.hhmm} WIB`,
          size: 20,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 320 },
      children: [
        new TextRun({
          text: `${model.signatoryTitle} — ${model.signatoryUnit}`,
          bold: true,
          size: 20,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: `[ ${model.watermark} — Tanda Tangan Jabatan Demo ]`,
          bold: true,
          color: "B45309",
          size: 18,
        }),
      ],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: model.signatoryNote,
          italics: true,
          size: 16,
          color: "64748B",
        }),
      ],
    })
  );

  const doc = new Document({
    title: model.documentTitle,
    description: `${model.watermark} — MDIS Prototype Document`,
    creator: "MDIS (MDMC Disaster Intelligence System)",
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${model.watermark} | ${model.internalLabel} | MDIS`,
                    bold: true,
                    color: "B45309",
                    size: 16,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `${model.watermark} — Tanpa Nama Orang Nyata — Sidik Jejak Dunia ${model.fingerprintShort}`,
                    color: "64748B",
                    size: 16,
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  return new Uint8Array(buffer);
}

export async function generateDraftPdf(
  model: DraftDocumentModel
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(sanitizePdfText(`${model.watermark} - ${model.documentTitle}`));
  pdfDoc.setSubject(sanitizePdfText(`${model.watermark} - MDIS Prototype`));
  pdfDoc.setAuthor("MDIS (MDMC Disaster Intelligence System)");

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const marginX = 48;
  const topStartY = pageHeight - 66;
  const minY = 64;

  const drawPageChrome = (page: ReturnType<typeof pdfDoc.addPage>, pageNum: number) => {
    // Watermark diagonal besar 'DRAF · SIMULASI'
    page.drawText(sanitizePdfText(model.watermark), {
      x: 105,
      y: 280,
      size: 48,
      font: fontBold,
      color: rgb(0.92, 0.72, 0.45),
      opacity: 0.25,
      rotate: degrees(38),
    });

    // Header watermark
    page.drawText(
      sanitizePdfText(`${model.watermark} | ${model.internalLabel} | MDIS`),
      {
        x: marginX,
        y: pageHeight - 32,
        size: 8.5,
        font: fontBold,
        color: rgb(0.68, 0.35, 0.04),
      }
    );

    // Footer watermark
    page.drawText(
      sanitizePdfText(
        `${model.watermark} | Sidik Jejak ${model.fingerprintShort} | Hal. ${pageNum}`
      ),
      {
        x: marginX,
        y: 26,
        size: 8,
        font: fontRegular,
        color: rgb(0.4, 0.45, 0.52),
      }
    );
  };

  let pageNumber = 1;
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  drawPageChrome(page, pageNumber);
  let y = topStartY;

  const ensureSpace = (needed: number) => {
    if (y - needed < minY) {
      pageNumber += 1;
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      drawPageChrome(page, pageNumber);
      y = topStartY;
    }
  };

  const writeWrapped = (
    text: string,
    opts: {
      size?: number;
      bold?: boolean;
      indent?: number;
      color?: ReturnType<typeof rgb>;
      gapAfter?: number;
      maxChars?: number;
    } = {}
  ) => {
    const size = opts.size ?? 9.5;
    const font = opts.bold ? fontBold : fontRegular;
    const indent = opts.indent ?? 0;
    const maxChars = opts.maxChars ?? Math.floor((pageWidth - marginX * 2 - indent) / (size * 0.54));
    const lines = wrapLines(sanitizePdfText(text), Math.max(25, maxChars));
    const lineHeight = size + 4;

    for (const line of lines) {
      ensureSpace(lineHeight + 2);
      page.drawText(line, {
        x: marginX + indent,
        y,
        size,
        font,
        color: opts.color ?? rgb(0.1, 0.14, 0.2),
      });
      y -= lineHeight;
    }
    y -= opts.gapAfter ?? 4;
  };

  // Title banner
  page.drawRectangle({
    x: marginX,
    y: y - 16,
    width: pageWidth - marginX * 2,
    height: 22,
    color: rgb(0.99, 0.95, 0.8),
    borderColor: rgb(0.85, 0.52, 0.08),
    borderWidth: 1,
  });
  page.drawText(
    sanitizePdfText(`${model.watermark} — DOKUMEN DRAF PROTOTIPE MDIS`),
    {
      x: marginX + 10,
      y: y - 9,
      size: 9.5,
      font: fontBold,
      color: rgb(0.57, 0.25, 0.05),
    }
  );
  y -= 34;

  writeWrapped(model.documentTitle, { size: 13.5, bold: true, gapAfter: 3 });
  writeWrapped(model.documentNumber, { size: 10, bold: true, gapAfter: 2 });
  writeWrapped(
    `${model.subtitle} | Waktu Dunia: ${model.worldTime} | Seed ${model.seed}`,
    { size: 8.5, color: rgb(0.35, 0.4, 0.48), gapAfter: 10 }
  );

  for (const section of model.sections) {
    ensureSpace(26);
    writeWrapped(section.heading, {
      size: 11,
      bold: true,
      color: rgb(0.06, 0.35, 0.24),
      gapAfter: 4,
    });

    if (section.paragraphs) {
      for (const p of section.paragraphs) {
        writeWrapped(p, { size: 9.5, gapAfter: 5 });
      }
    }

    if (section.bullets) {
      for (const b of section.bullets) {
        writeWrapped(`- ${b}`, { size: 9.2, indent: 8, gapAfter: 3 });
      }
    }

    if (section.table) {
      writeWrapped(section.table.headers.join(" | "), {
        size: 8.8,
        bold: true,
        indent: 4,
        color: rgb(0.15, 0.22, 0.3),
        gapAfter: 2,
      });
      for (const row of section.table.rows) {
        writeWrapped(row.join(" | "), {
          size: 8.5,
          indent: 4,
          gapAfter: 2,
        });
      }
      y -= 4;
    }
  }

  // Signatory block
  ensureSpace(72);
  y -= 10;
  writeWrapped(`Yogyakarta (Simulasi), 7 Desember 2026 - ${model.hhmm} WIB`, {
    size: 9.5,
    gapAfter: 2,
  });
  writeWrapped(`${model.signatoryTitle} (${model.signatoryUnit})`, {
    size: 9.5,
    bold: true,
    gapAfter: 16,
  });
  writeWrapped(`[ ${model.watermark} - Tanda Tangan Jabatan Demo ]`, {
    size: 9,
    bold: true,
    color: rgb(0.7, 0.33, 0.04),
    gapAfter: 3,
  });
  writeWrapped(model.signatoryNote, {
    size: 8,
    color: rgb(0.4, 0.45, 0.52),
  });

  return pdfDoc.save();
}

export async function generateRingkasanHariTwoPagePdf(
  db: MdisDb
): Promise<Uint8Array> {
  const [opFacts, summary] = await Promise.all([
    getWorldOperationalFacts(db),
    getTourSummary(db),
  ]);

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(
    sanitizePdfText(`${DOC_WATERMARK} - Ringkasan Hari Ini di MDMC DIY (2 Halaman)`)
  );
  pdfDoc.setSubject(sanitizePdfText(`${DOC_WATERMARK} - MDIS Satu Hari di MDMC DIY`));
  pdfDoc.setAuthor("MDIS (MDMC Disaster Intelligence System)");

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const marginX = 44;
  const contentWidth = pageWidth - marginX * 2;
  const fpShort = opFacts.fingerprint.slice(0, 16);

  const drawChrome = (page: ReturnType<typeof pdfDoc.addPage>, pageNum: 1 | 2) => {
    page.drawText(sanitizePdfText(DOC_WATERMARK), {
      x: 115,
      y: 280,
      size: 46,
      font: fontBold,
      color: rgb(0.92, 0.72, 0.45),
      opacity: 0.22,
      rotate: degrees(38),
    });
    page.drawText(
      sanitizePdfText(`${DOC_WATERMARK} | Internal MDMC (usulan) | MDIS Pilot DIY`),
      {
        x: marginX,
        y: pageHeight - 28,
        size: 8.5,
        font: fontBold,
        color: rgb(0.68, 0.35, 0.04),
      }
    );
    page.drawText(
      sanitizePdfText(
        `${DOC_WATERMARK} | Seed ${opFacts.seed} | Sidik Jejak ${fpShort} | Hal. ${pageNum} / 2`
      ),
      {
        x: marginX,
        y: 24,
        size: 8,
        font: fontRegular,
        color: rgb(0.4, 0.45, 0.52),
      }
    );
  };

  const drawParagraph = (
    page: ReturnType<typeof pdfDoc.addPage>,
    yStart: number,
    text: string,
    opts: {
      size?: number;
      bold?: boolean;
      indent?: number;
      color?: ReturnType<typeof rgb>;
      gapAfter?: number;
    } = {}
  ): number => {
    const size = opts.size ?? 9.2;
    const font = opts.bold ? fontBold : fontRegular;
    const indent = opts.indent ?? 0;
    const maxChars = Math.floor((contentWidth - indent) / (size * 0.54));
    const lines = wrapLines(sanitizePdfText(text), Math.max(30, maxChars));
    const lineHeight = size + 3.4;
    let y = yStart;
    for (const line of lines) {
      page.drawText(line, {
        x: marginX + indent,
        y,
        size,
        font,
        color: opts.color ?? rgb(0.11, 0.15, 0.22),
      });
      y -= lineHeight;
    }
    return y - (opts.gapAfter ?? 4);
  };

  const comb = opFacts.combinedImpact;
  const sleman = opFacts.slemanImpact;
  const bantul = opFacts.bantulImpact;

  // ===================== HALAMAN 1 =====================
  const page1 = pdfDoc.addPage([pageWidth, pageHeight]);
  drawChrome(page1, 1);

  let y1 = pageHeight - 54;
  page1.drawRectangle({
    x: marginX,
    y: y1 - 18,
    width: contentWidth,
    height: 24,
    color: rgb(0.99, 0.95, 0.8),
    borderColor: rgb(0.85, 0.52, 0.08),
    borderWidth: 1,
  });
  page1.drawText(
    sanitizePdfText(
      `${DOC_WATERMARK} - RINGKASAN EKSEKUTIF 2 HALAMAN (SATU SUMBER FAKTA DUNIA)`
    ),
    {
      x: marginX + 10,
      y: y1 - 10,
      size: 9,
      font: fontBold,
      color: rgb(0.57, 0.25, 0.05),
    }
  );
  y1 -= 36;

  y1 = drawParagraph(page1, y1, 'RINGKASAN "HARI INI DI MDMC DIY" (05:30 - 22:00 WIB)', {
    size: 14,
    bold: true,
    color: rgb(0.04, 0.28, 0.2),
    gapAfter: 2,
  });
  y1 = drawParagraph(
    page1,
    y1,
    `Senin, 7 Desember 2026 (SIMULASI) | Jam Dunia: ${opFacts.hhmm} WIB | Seed: ${opFacts.seed} | Bab Selesai: ${summary.chaptersCompleted}/${summary.totalChapters} | Total Peristiwa: ${opFacts.totalEvents}`,
    { size: 8.5, color: rgb(0.35, 0.4, 0.48), gapAfter: 4 }
  );
  y1 = drawParagraph(
    page1,
    y1,
    `Sidik Jejak Dunia (SHA-256): ${opFacts.fingerprint}`,
    { size: 7.8, bold: true, color: rgb(0.2, 0.25, 0.33), gapAfter: 10 }
  );

  // Kotak KPI 4 kolom Halaman 1
  const kpiCards = [
    {
      title: "TERDAMPAK GABUNGAN",
      value: comb ? `${comb.affectedPeople.toLocaleString("id-ID")} jiwa` : "Belum tercatat",
      sub: comb ? `${comb.kalurahanCount} kalurahan (${comb.areaKm2} km2)` : "SIMULASI",
    },
    {
      title: "PENGUNGSI GABUNGAN",
      value: comb ? `${comb.displacedPeople.toLocaleString("id-ID")} jiwa` : "Belum tercatat",
      sub: comb ? `Luka ${comb.injuredPeople} | Rentan ${comb.vulnerableTotal.toLocaleString("id-ID")}` : "SIMULASI",
    },
    {
      title: "KELAS RESPONS MDMC",
      value: `KELAS ${opFacts.activeResponseClass}`,
      sub: "Internal MDMC (usulan)",
    },
    {
      title: "DONASI LAZISMU DIY",
      value: opFacts.lazismu
        ? `Rp ${opFacts.lazismu.donasiCashIdr.toLocaleString("id-ID")}`
        : "Belum tercatat",
      sub: opFacts.lazismu
        ? `${opFacts.lazismu.donasiNaturaPackages} paket | LPPK: ${opFacts.lazismu.auditLppkStatus}`
        : "SIMULASI",
    },
  ];

  const cardGap = 8;
  const cardW = (contentWidth - cardGap * 3) / 4;
  const cardH = 54;
  kpiCards.forEach((card, idx) => {
    const cx = marginX + idx * (cardW + cardGap);
    page1.drawRectangle({
      x: cx,
      y: y1 - cardH,
      width: cardW,
      height: cardH,
      color: rgb(0.96, 0.98, 0.99),
      borderColor: rgb(0.78, 0.84, 0.9),
      borderWidth: 0.8,
    });
    page1.drawText(sanitizePdfText(card.title), {
      x: cx + 6,
      y: y1 - 14,
      size: 6.8,
      font: fontBold,
      color: rgb(0.35, 0.42, 0.5),
    });
    page1.drawText(sanitizePdfText(card.value), {
      x: cx + 6,
      y: y1 - 30,
      size: 10.5,
      font: fontBold,
      color: rgb(0.06, 0.14, 0.24),
    });
    page1.drawText(sanitizePdfText(card.sub), {
      x: cx + 6,
      y: y1 - 44,
      size: 7,
      font: fontRegular,
      color: rgb(0.35, 0.42, 0.5),
    });
  });
  y1 -= cardH + 14;

  y1 = drawParagraph(page1, y1, "1. PEMISAHAN STATUS INTERNAL VS STATUS RESMI & DAMPAK WILAYAH", {
    size: 10.5,
    bold: true,
    color: rgb(0.05, 0.34, 0.24),
    gapAfter: 4,
  });
  y1 = drawParagraph(
    page1,
    y1,
    "- Tingkat Siaga (4 warna RGB Perban BMKG No. 9/2022) dan Kelas Respons (C/B/A) selalu berlabel Internal MDMC (usulan). Kolom Status Resmi BMKG/PVMBG/BNPB/BPBD terpisah penuh dan tidak pernah diisi otomatis oleh mesin.",
    { indent: 4, gapAfter: 4 }
  );
  y1 = drawParagraph(
    page1,
    y1,
    `- Tahap 1 (09:00 Sleman - Lahar Dingin mdis-lahar-0.1, probability_validated=false): ${
      sleman
        ? `${sleman.kalurahanCount} kalurahan (${sleman.kalurahanList.join(", ")}), ${sleman.affectedPeople.toLocaleString("id-ID")} terdampak (rentang ${sleman.affectedLow.toLocaleString("id-ID")}-${sleman.affectedHigh.toLocaleString("id-ID")}), ${sleman.displacedPeople.toLocaleString("id-ID")} pengungsi, ${sleman.injuredPeople} luka, luas ${sleman.areaKm2} km2.`
        : "Belum terjadi pada jam dunia ini."
    }`,
    { indent: 4, gapAfter: 4 }
  );
  y1 = drawParagraph(
    page1,
    y1,
    `- Tahap 2 (13:00 Bantul - Banjir Kali Opak & Oyo): ${
      bantul
        ? `${bantul.kalurahanCount} kalurahan (${bantul.kalurahanList.join(", ")}), ${bantul.affectedPeople.toLocaleString("id-ID")} terdampak (rentang ${bantul.affectedLow.toLocaleString("id-ID")}-${bantul.affectedHigh.toLocaleString("id-ID")}), ${bantul.displacedPeople.toLocaleString("id-ID")} pengungsi, ${bantul.injuredPeople} luka, luas ${bantul.areaKm2} km2.`
        : "Belum terjadi pada jam dunia ini."
    }`,
    { indent: 4, gapAfter: 8 }
  );

  y1 = drawParagraph(page1, y1, "2. KEBUTUHAN 7 BENCANA, SPHERE 2018 (BERSUMBER), & KEJUJURAN KAPASITAS", {
    size: 10.5,
    bold: true,
    color: rgb(0.05, 0.34, 0.24),
    gapAfter: 4,
  });
  y1 = drawParagraph(
    page1,
    y1,
    opFacts.needs
      ? `- Kebutuhan terhitung (Sleman 09:00): ${opFacts.needs.totalKompetensiRelawan} kompetensi relawan (10 kompetensi PDB2019 hlm. 36), ${opFacts.needs.tenagaMedisTotal} tenaga medis, dan ${opFacts.needs.posyanNeeded} Posyan (batas maks 2 kalurahan/Posyan, psikososial 8-20 relawan).`
      : "- Perhitungan kebutuhan belum dipicu pada jam dunia ini.",
    { indent: 4, gapAfter: 4 }
  );
  y1 = drawParagraph(
    page1,
    y1,
    opFacts.needs
      ? `- 3 Standar Sphere 2018 (BERSUMBER): Air bersih ${opFacts.needs.waterLitersPerDay.toLocaleString("id-ID")} L/hari (15 L/org/hari), ruang hunian ${opFacts.needs.shelterSqm.toLocaleString("id-ID")} m2 (3,5 m2/org), jamban ${opFacts.needs.latrinesNeeded} unit (1/20 org).`
      : "- Standar Sphere 2018 (BERSUMBER): 15 L/org/hari, 3,5 m2/org, 1 jamban/20 org.",
    { indent: 4, gapAfter: 4 }
  );
  y1 = drawParagraph(
    page1,
    y1,
    `- Kejujuran kapasitas: dari ${opFacts.orgUnitsCount} unit organisasi & ${opFacts.aumAssetsCount} aset AUM DIY, terdapat ${opFacts.unknownCapacityCount} unit berstatus unknown yang TIDAK PERNAH dihitung sebagai kapasitas tersedia.`,
    { indent: 4, gapAfter: 8 }
  );

  y1 = drawParagraph(page1, y1, "3. TATA KELOLA PERSYARIKATAN, DUA JALUR, & QRD + MODE SINYAL PUTUS", {
    size: 10.5,
    bold: true,
    color: rgb(0.05, 0.34, 0.24),
    gapAfter: 4,
  });
  y1 = drawParagraph(
    page1,
    y1,
    "- Pustaka Aturan (20 aturan korpus USULAN) wajib lolos verifikasi kutipan dan cek KONFLIK tata urutan SK PP 264/2012 sebelum disahkan secara demo oleh pimpinan berwenang.",
    { indent: 4, gapAfter: 4 }
  );
  y1 = drawParagraph(
    page1,
    y1,
    "- Dua Jalur Persyarikatan: MDMC hanya mengirim Koordinasi (PP <-> PWM <-> PDM); Instruksi hanya diterbitkan Pimpinan (PWM -> PDM -> PCM -> PRM). Upaya lembaga menerbitkan instruksi ditolak HTTP 422. Keterlambatan tanda terima >= 30 menit dieksalasi otomatis ke induk penerima.",
    { indent: 4, gapAfter: 4 }
  );
  y1 = drawParagraph(
    page1,
    y1,
    `- Eskalasi Skala: 09:30 Kelas C (Daerah Sleman, rasio daerah 93% -> Poskorda disetujui PDM Sleman) naik 13:20 menjadi Kelas B (Wilayah DIY, 2 kabupaten, rasio daerah 75%, rasio wilayah 100% -> Poskorwil disetujui PWM DIY + koordinasi tawaran asistensi ke MDMC PP).`,
    { indent: 4, gapAfter: 4 }
  );
  drawParagraph(
    page1,
    y1,
    `- QRD & Gempa Malam: ${
      opFacts.quake
        ? `Gempa M${opFacts.quake.magnitude} kedalaman ${opFacts.quake.depthKm} km (${opFacts.quake.epicenterLabel}) ditangani QRD <= 5 detik dengan Mode Sinyal Putus & naskah siaran radio ORARI/RAPI.`
        : "QRD memilih unit terdekat MDMC/RS PKU/AUM/Ortom <= 5 detik beserta panel Mengapa unit ini?."
    }`,
    { indent: 4, gapAfter: 4 }
  );

  // ===================== HALAMAN 2 =====================
  const page2 = pdfDoc.addPage([pageWidth, pageHeight]);
  drawChrome(page2, 2);

  let y2 = pageHeight - 54;
  y2 = drawParagraph(page2, y2, "4. LAZISMU (OMOR), MEAL (FIKIH KEBENCANAAN), HOAKS, & SITREP #1", {
    size: 10.5,
    bold: true,
    color: rgb(0.05, 0.34, 0.24),
    gapAfter: 4,
  });
  y2 = drawParagraph(
    page2,
    y2,
    opFacts.lazismu
      ? `- Penghimpunan dana & natura (SE PP 02/2013): Rekening fiktif ${opFacts.lazismu.rekeningFiktif}, penerimaan Rp ${opFacts.lazismu.donasiCashIdr.toLocaleString("id-ID")} dan ${opFacts.lazismu.donasiNaturaPackages} paket natura. Laporan publik harian terbit dengan penanda "Diaudit LPPK: ${opFacts.lazismu.auditLppkStatus}" dan pertanggungjawaban bertembusan MDMC PP & Lazismu Pusat.`
      : "- Modul Lazismu menggunakan rekening fiktif berlabel SIMULASI dan penanda Diaudit LPPK: Belum.",
    { indent: 4, gapAfter: 4 }
  );
  y2 = drawParagraph(
    page2,
    y2,
    `- Pengendalian Informasi & MEAL: ${
      opFacts.hoax
        ? `Hoaks "${opFacts.hoax.rumorTitle}" ditangani draf klarifikasi Data-Informasi.`
        : "Panel Data-Informasi menyiapkan klarifikasi hoaks."
    } ${
      opFacts.feedback
        ? `Umpan balik warga (${opFacts.feedback.posyan}: ${opFacts.feedback.topic}) masuk antrean MEAL merujuk ${opFacts.feedback.fikihRef} (Fikih Kebencanaan Munas Tarjih XXIX).`
        : ""
    }`,
    { indent: 4, gapAfter: 4 }
  );
  y2 = drawParagraph(
    page2,
    y2,
    opFacts.sitrep
      ? `- Rapat Harian & SITREP #${opFacts.sitrep.sitrepNumber} (19:00): Tersusun lengkap ${opFacts.sitrep.sections.length} bagian (${opFacts.sitrep.sections.join(", ")}) + versi WhatsApp ringkas <= 1.500 karakter dengan angka 100% identik layar & PDF ini, dilaporkan naik ke PWM DIY dan MDMC PP.`
      : "- Rapat harian 19:00 menghasilkan draf SITREP A-L dan versi WA <= 1.500 karakter.",
    { indent: 4, gapAfter: 10 }
  );

  y2 = drawParagraph(page2, y2, "5. KRONOLOGI RINGKAS 20 BAB OPERASI (05:30 - 22:00 WIB)", {
    size: 10.5,
    bold: true,
    color: rgb(0.05, 0.34, 0.24),
    gapAfter: 5,
  });

  const chronologyLines = [
    "05:30 Bab 1 Hujan lereng Merapi -> 05:50 Bab 2 Siaga Internal MDMC (Sleman Oranye, Bantul Kuning)",
    "06:05 Bab 3 Pustaka Aturan & Koordinasi PP->DIY -> 06:20 Bab 4 Instruksi PWM->PDM->PCM->PRM",
    "06:51 Bab 5 Eskalasi tanda terima >= 30 mnt -> 08:10 Bab 6 Lahar Kali Gendol/Boyong & Laporan Lapangan",
    "08:30 Bab 7 Asesmen I-X (Bag. VIII AUM) & Lapor Naik -> 09:00 Bab 8 Estimasi Dampak Sleman (±20%)",
    "09:15 Bab 9 Kebutuhan 7 Bencana (10 Kompetensi, 4 SPM, Fasilitas) -> 09:30 Bab 10 Kelas C & Poskorda",
    "10:00 Bab 11 QRD unit terdekat <= 5 dtk -> 10:40 Bab 12 Klarifikasi Hoaks Merapi Data-Informasi",
    "11:30 Bab 13 Posyan di AUM aman (<= 2 kalurahan, psikososial 8-20) -> 13:00 Bab 14 Banjir Opak Bantul",
    "13:20 Bab 15 Kelas B PWM DIY, Poskorwil, & Asistensi PP -> 14:00 Bab 16 Relawan Lintas PDM/Ortom (3 syarat)",
    "15:00 Bab 17 Lazismu OMOR & Laporan Publik Harian -> 16:30 Bab 18 Suara Warga MEAL & Fikih Kebencanaan",
    "19:00 Bab 19 Rapat Harian & SITREP #1 A-L/WA -> 21:30 Bab 20 Gempa M5,9 Bantul & Mode Sinyal Putus (Radio)",
  ];
  for (const row of chronologyLines) {
    y2 = drawParagraph(page2, y2, `- ${row}`, { size: 8.5, indent: 4, gapAfter: 2.5 });
  }
  y2 -= 6;

  y2 = drawParagraph(page2, y2, "6. USULAN KEPUTUSAN PILOT 3 BULAN DIY & PETA JALAN NASIONAL (38 PWM)", {
    size: 10.5,
    bold: true,
    color: rgb(0.05, 0.34, 0.24),
    gapAfter: 4,
  });
  y2 = drawParagraph(
    page2,
    y2,
    "1) Validasi Konsep Arsitektur MDIS: Pemisahan Status Internal vs Status Resmi, Dua Jalur Persyarikatan (SK PP 264/2012), Mesin Kebutuhan 7 Bencana, QRD <= 5 detik, dan ketahanan 100% luring.",
    { indent: 4, gapAfter: 3 }
  );
  y2 = drawParagraph(
    page2,
    y2,
    "2) Persetujuan Pilot 3 Bulan di MDMC Wilayah DIY (5 PDM: Bantul, Sleman, Kota Yogyakarta, Gunungkidul, Kulon Progo) dengan 3 prasyarat data nyata: (a) ekspor direktori PCM/PRM SICARA, (b) impor data kapasitas riil 5 PDM DIY untuk menutup celah unknown, dan (c) penetapan parameter ambang Siaga/Kelas via SK Pimpinan.",
    { indent: 4, gapAfter: 3 }
  );
  y2 = drawParagraph(
    page2,
    y2,
    "3) Mandat Peta Jalan Nasional (38 PWM): Menjadikan Region Pack DIY sebagai standar replikasi modular untuk 37 PWM lainnya (siap migrasi skema ke PostgreSQL/PostGIS).",
    { indent: 4, gapAfter: 8 }
  );

  // Kotak Transparansi & Tanda Tangan Jabatan Demo
  page2.drawRectangle({
    x: marginX,
    y: y2 - 74,
    width: contentWidth,
    height: 74,
    color: rgb(0.98, 0.98, 0.99),
    borderColor: rgb(0.8, 0.84, 0.88),
    borderWidth: 0.8,
  });
  let yt = y2 - 14;
  yt = drawParagraph(
    page2,
    yt,
    "CATATAN TRANSPARANSI & PRIVASI (AGENTS.md §4.8):",
    { size: 8.5, bold: true, indent: 8, color: rgb(0.55, 0.24, 0.04), gapAfter: 2 }
  );
  yt = drawParagraph(
    page2,
    yt,
    "Seluruh angka populasi, dampak, kapasitas, sensor, dan donasi adalah SIMULASI (kecuali 3 standar Sphere 2018 BERSUMBER). Tidak ada nama orang nyata, nomor HP nyata, atau rekening bank nyata. Model bahaya bersifat konseptual (probability_validated = false).",
    { size: 8, indent: 8, color: rgb(0.28, 0.34, 0.42), gapAfter: 6 }
  );
  drawParagraph(
    page2,
    yt,
    `Disiapkan oleh: Ketua MDMC PWM DIY (Demo) untuk Pimpinan MDMC PP | [${DOC_WATERMARK}]`,
    { size: 8.2, bold: true, indent: 8, color: rgb(0.1, 0.16, 0.24), gapAfter: 0 }
  );

  return pdfDoc.save();
}

export async function exportDraftDocument(
  db: MdisDb,
  input: ExportDraftDocumentInput
): Promise<ExportDraftDocumentOutput> {
  if (input.docKind === "ringkasan_hari" && input.format === "pdf") {
    const buffer = await generateRingkasanHariTwoPagePdf(db);
    return {
      docKind: "ringkasan_hari",
      format: "pdf",
      title: 'RINGKASAN "HARI INI DI MDMC DIY" (2 Halaman)',
      filename: "Ringkasan-Hari-Ini-MDMC-DIY-2-Halaman-DRAF-SIMULASI.pdf",
      mimeType: "application/pdf",
      watermark: DOC_WATERMARK,
      buffer,
    };
  }

  const model = await buildDocumentModel(db, {
    docKind: input.docKind,
    poskoId: input.poskoId,
    personnelId: input.personnelId,
    postType: input.postType,
  });

  const baseName =
    input.docKind === "sk_poskor"
      ? "SK-Poskor-MDMC-DIY-DRAF-SIMULASI"
      : input.docKind === "surat_tugas"
        ? "Surat-Tugas-Relawan-MDMC-DRAF-SIMULASI"
        : input.docKind === "sitrep"
          ? "SITREP-A-L-MDMC-DIY-DRAF-SIMULASI"
          : input.docKind === "ringkasan_hari"
            ? "Ringkasan-Hari-Ini-MDMC-DIY-DRAF-SIMULASI"
            : "Rencana-Operasi-36-72-Jam-MDMC-DRAF-SIMULASI";

  if (input.format === "docx") {
    const buffer = await generateDraftDocx(model);
    return {
      docKind: input.docKind,
      format: "docx",
      title: model.documentTitle,
      filename: `${baseName}.docx`,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      watermark: DOC_WATERMARK,
      buffer,
    };
  }

  const buffer = await generateDraftPdf(model);
  return {
    docKind: input.docKind,
    format: "pdf",
    title: model.documentTitle,
    filename: `${baseName}.pdf`,
    mimeType: "application/pdf",
    watermark: DOC_WATERMARK,
    buffer,
  };
}
