import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { asc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import {
  auditLogs,
  governanceRules,
  ruleDocuments,
  worldState,
  type GovernanceRuleRow,
  type RuleDocumentRow,
} from "@/db/schema";
import {
  ROLE_MAP,
  isValidRoleId,
  type RoleId,
} from "@/lib/auth/roles";
import { WORLD_START_ISO } from "@/lib/time";

export const DEMO_RATIFICATION_BANNER =
  "Pengesahan demo, bukan pengesahan resmi MDMC" as const;

export const NO_APPROVED_RULE_NOTICE =
  "Belum ada aturan yang disahkan — keputusan ini bersifat demo" as const;

export const CORPUS_DISCLAIMER =
  "Ringkasan rujukan demo — verifikasi terhadap naskah resmi PP Muhammadiyah" as const;

export const OFFLINE_MODE_LABEL = "Mode Luring (Siap Pakai)" as const;

export type RuleStatus = "USULAN" | "DISAHKAN" | "KONFLIK" | "DITOLAK";

export type CitationCheckResult =
  | "ok"
  | "empty_quote"
  | "doc_not_found"
  | "citation_mismatch"
  | "quote_not_found";

export interface CorpusPassage {
  refId: string;
  citation: string;
  topic: string;
  text: string;
}

export interface CorpusDocument {
  docId: string;
  title: string;
  shortTitle: string;
  rank: number;
  category: string;
  disclaimer: string;
  passages: CorpusPassage[];
}

export interface ReferenceCorpus {
  version: string;
  disclaimer: string;
  hierarchy: Array<{ rank: number; name: string; label: string }>;
  documents: CorpusDocument[];
}

export interface UploadedDocSource {
  docId: string;
  title: string;
  shortTitle: string;
  rank: number;
  category: string;
  rawText: string;
}

export interface GovernanceRuleDto {
  id: string;
  code: string;
  title: string;
  summary: string;
  docId: string;
  docTitle: string;
  refId: string | null;
  citation: string;
  quoteText: string;
  sourceRank: number;
  sourceCategory: string;
  decisionTypes: string[];
  levels: string[];
  normKey: string | null;
  normPolarity: string | null;
  status: RuleStatus;
  citationStatus: CitationCheckResult;
  conflictWithRuleId: string | null;
  conflictReason: string | null;
  origin: string;
  ratifiedByRole: string | null;
  ratifiedByJabatan: string | null;
  ratifiedAtWorldTime: string | null;
  createdAtWorldTime: string;
  isSeed: boolean;
}

export interface VerifyCitationInput {
  docId: string;
  refId?: string | null;
  citation: string;
  quoteText: string;
}

export interface ConflictDetectionInput {
  id?: string;
  code: string;
  title: string;
  summary: string;
  quoteText?: string;
  sourceRank: number;
  sourceCategory: string;
  normKey?: string | null;
  normPolarity?: string | null;
}

export interface ConflictDetectionResult {
  hasConflict: boolean;
  conflictWithRuleId: string | null;
  conflictWithCode: string | null;
  conflictReason: string | null;
  inferredNormKey: string | null;
  inferredNormPolarity: string | null;
}

export interface RulesForResult {
  decision: string;
  level: string | null;
  rules: GovernanceRuleDto[];
  hasApprovedRules: boolean;
  fallbackNotice: string | null;
  demoBanner: typeof DEMO_RATIFICATION_BANNER;
}

export type RatifyResult =
  | {
      ok: true;
      httpStatus: 200;
      rule: GovernanceRuleDto;
      banner: typeof DEMO_RATIFICATION_BANNER;
    }
  | {
      ok: false;
      httpStatus: 403 | 404 | 422;
      code:
        | "FORBIDDEN"
        | "NOT_FOUND"
        | "CITATION_INVALID"
        | "RULE_CONFLICT";
      error: string;
      citationStatus?: CitationCheckResult;
      conflictWithRuleId?: string | null;
    };

export interface ProposeRuleInput {
  code: string;
  title: string;
  summary: string;
  docId: string;
  docTitle?: string;
  refId?: string | null;
  citation: string;
  quoteText: string;
  sourceRank: number;
  sourceCategory: string;
  decisionTypes: string[];
  levels: string[];
  normKey?: string | null;
  normPolarity?: string | null;
  origin?: "seed" | "manual" | "extracted_offline" | "extracted_ai";
  actorRole?: string;
}

export interface ExtractionPresetInfo {
  id: string;
  label: string;
  description: string;
  docId: string;
  docTitle: string;
  rank: number;
  category: string;
  expectedOutcome: "USULAN_VALID" | "KONFLIK_SK264" | "KUTIPAN_PALSU";
  sampleText: string;
}

export interface ExtractRulesInput {
  presetId?: string;
  docId?: string;
  docTitle?: string;
  sourceRank?: number;
  sourceCategory?: string;
  rawText?: string;
  actorRole: string;
  preferOffline?: boolean;
}

export interface ExtractRulesResult {
  extractionMode: "offline_preset" | "offline_heuristic" | "ai_gemini" | "ai_openai";
  modeLabel: string;
  docId: string;
  docTitle: string;
  proposals: GovernanceRuleDto[];
  notes: string;
}

export const SK264_HIERARCHY: ReadonlyArray<{
  rank: number;
  name: string;
  label: string;
}> = [
  { rank: 1, name: "AD", label: "Anggaran Dasar Muhammadiyah" },
  { rank: 2, name: "ART", label: "Anggaran Rumah Tangga Muhammadiyah" },
  { rank: 3, name: "Qaidah", label: "Qaidah Persyarikatan (UPP & Ortom)" },
  { rank: 4, name: "Peraturan", label: "Peraturan Pimpinan Pusat / Rujukan Eksternal" },
  { rank: 5, name: "Pedoman", label: "Pedoman Persyarikatan / LPB" },
  { rank: 6, name: "Ketentuan", label: "Ketentuan Majelis / Lembaga" },
  { rank: 7, name: "Keputusan/SK", label: "Keputusan / Surat Keputusan" },
  { rank: 8, name: "Maklumat/Instruksi/Edaran", label: "Maklumat, Instruksi, dan Surat Edaran" },
];

let cachedCorpus: ReferenceCorpus | null = null;

export function loadReferenceCorpus(): ReferenceCorpus {
  if (cachedCorpus) {
    return cachedCorpus;
  }
  const corpusPath = path.resolve(
    process.cwd(),
    "data",
    "aturan",
    "korpus-referensi.json"
  );
  const raw = fs.readFileSync(corpusPath, "utf8");
  cachedCorpus = JSON.parse(raw) as ReferenceCorpus;
  return cachedCorpus;
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function extractNumbers(text: string): string[] {
  const matches = text.match(/\d+/g);
  return matches ? [...matches] : [];
}

function citationsCompatible(inputCitation: string, passageCitation: string): boolean {
  const normIn = normalizeForMatch(inputCitation);
  const normPass = normalizeForMatch(passageCitation);
  if (normIn.length < 5) {
    return false;
  }
  if (normIn === normPass) {
    return true;
  }
  const numsIn = extractNumbers(normIn);
  const numsPass = extractNumbers(normPass);
  if (numsIn.length > 0 && numsPass.length > 0) {
    for (const num of numsIn) {
      if (!numsPass.includes(num)) {
        return false;
      }
    }
  }
  return normIn.includes(normPass) || normPass.includes(normIn);
}

/**
 * Verifikasi kutipan aturan terhadap korpus referensi resmi (data/aturan/korpus-referensi.json)
 * atau dokumen unggahan yang terdaftar. Mengembalikan "ok" hanya bila dokumen, pasal/halaman,
 * dan potongan kutipan benar-benar ditemukan pada naskah sumber.
 */
export function verifyCitation(
  input: VerifyCitationInput,
  extraDocs: readonly UploadedDocSource[] = []
): CitationCheckResult {
  const normQuote = normalizeForMatch(input.quoteText ?? "");
  if (normQuote.length < 15) {
    return "empty_quote";
  }

  const normCitation = normalizeForMatch(input.citation ?? "");
  if (normCitation.length < 4) {
    return "citation_mismatch";
  }

  const corpus = loadReferenceCorpus();
  const doc = corpus.documents.find((d) => d.docId === input.docId);

  if (doc) {
    if (input.refId) {
      const passage = doc.passages.find((p) => p.refId === input.refId);
      if (!passage) {
        return "citation_mismatch";
      }
      if (!citationsCompatible(input.citation, passage.citation)) {
        return "citation_mismatch";
      }
      const normPassageText = normalizeForMatch(passage.text);
      if (!normPassageText.includes(normQuote)) {
        return "quote_not_found";
      }
      return "ok";
    }

    const matchingCitationPassages = doc.passages.filter((p) =>
      citationsCompatible(input.citation, p.citation)
    );
    if (matchingCitationPassages.length === 0) {
      return "citation_mismatch";
    }

    const quoteMatched = matchingCitationPassages.some((p) =>
      normalizeForMatch(p.text).includes(normQuote)
    );
    if (!quoteMatched) {
      return "quote_not_found";
    }
    return "ok";
  }

  // Periksa pada dokumen unggahan lokal yang terdaftar (rule_documents)
  const uploaded = extraDocs.find((d) => d.docId === input.docId);
  if (!uploaded) {
    return "doc_not_found";
  }

  const normDocId = normalizeForMatch(uploaded.docId);
  const normShort = normalizeForMatch(uploaded.shortTitle);
  if (!normCitation.includes(normDocId) && !normCitation.includes(normShort)) {
    return "citation_mismatch";
  }

  const normRaw = normalizeForMatch(uploaded.rawText);
  if (!normRaw.includes(normQuote)) {
    return "quote_not_found";
  }

  return "ok";
}

interface SeedRuleSpec {
  code: string;
  title: string;
  summary: string;
  docId: string;
  refId: string;
  sourceRankOverride?: number;
  sourceCategoryOverride?: string;
  decisionTypes: string[];
  levels: string[];
  normKey: string;
  normPolarity: string;
}

const SEED_RULE_SPECS: readonly SeedRuleSpec[] = [
  {
    code: "R-ADART-SUSUNAN",
    title: "Garis Instruksi Berjenjang Antar-Pimpinan Persyarikatan",
    summary:
      "Susunan Muhammadiyah berjenjang PP → PWM → PDM → PCM → PRM; garis instruksi persyarikatan hanya mengalir antar-pimpinan kepada anak langsungnya.",
    docId: "ADART",
    refId: "ADART-PS9",
    sourceRankOverride: 1,
    sourceCategoryOverride: "AD",
    decisionTypes: ["instruksi", "tata_kelola"],
    levels: ["semua"],
    normKey: "instruction_authority",
    normPolarity: "pimpinan_only",
  },
  {
    code: "R-ADART-CABANG-RANTING",
    title: "Jalur Pimpinan Menuju PCM dan PRM",
    summary:
      "PCM dan PRM hanya menerima instruksi melalui jalur pimpinan berjenjang PDM → PCM → PRM dan tidak dihubungi langsung oleh lembaga MDMC.",
    docId: "ADART",
    refId: "ADART-PS21",
    sourceRankOverride: 2,
    sourceCategoryOverride: "ART",
    decisionTypes: ["instruksi", "jalur_komunikasi"],
    levels: ["daerah", "cabang", "ranting"],
    normKey: "pcm_prm_direct_mdmc",
    normPolarity: "pimpinan_chain_only",
  },
  {
    code: "R-QUPP-KOORDINATIF",
    title: "Lembaga Bersifat Koordinatif dan Tidak Menerbitkan Instruksi",
    summary:
      "MDMC sebagai Unsur Pembantu Pimpinan menjalankan koordinasi teknis, asistensi, dan pelaporan dengan sepengetahuan/persetujuan pimpinan setingkat tanpa menerbitkan instruksi.",
    docId: "QUPP2013",
    refId: "QUPP2013-PS7-2",
    decisionTypes: ["koordinasi", "instruksi", "tata_kelola"],
    levels: ["pusat", "wilayah", "daerah"],
    normKey: "institution_issue_instruction",
    normPolarity: "forbidden",
  },
  {
    code: "R-QUPP-PERSETUJUAN",
    title: "Persetujuan Pimpinan untuk Pengerahan, Posko, dan Keputusan Strategis",
    summary:
      "Pengerahan sumber daya lintas daerah, pembentukan Poskor resmi, dan penetapan Kelas Respons wajib memperoleh pengesahan Pimpinan Persyarikatan setingkat.",
    docId: "QUPP2013",
    refId: "QUPP2013-PS11",
    decisionTypes: ["kelas_respons", "posko", "qrd", "pengerahan"],
    levels: ["pusat", "wilayah", "daerah"],
    normKey: "leadership_approval_required",
    normPolarity: "required",
  },
  {
    code: "R-QORTOM-MOBILISASI",
    title: "Koordinasi Ortom dalam Mobilisasi Terpadu Satu Komando Poskor",
    summary:
      "Delapan Ortom Muhammadiyah berkoordinasi dengan Pimpinan Persyarikatan setingkat dan bergabung dalam mobilisasi kemanusiaan di bawah satu komando Poskor MDMC.",
    docId: "QORTOM",
    refId: "QORTOM-PS6",
    decisionTypes: ["relawan", "koordinasi", "pengerahan"],
    levels: ["wilayah", "daerah"],
    normKey: "ortom_coordination",
    normPolarity: "pimpinan_setingkat",
  },
  {
    code: "R-BMKG-WARNA-SIAGA",
    title: "Standar Empat Kode Warna RGB Tingkat Peringatan",
    summary:
      "Tingkat Siaga memakai 4 warna baku Perban BMKG No. 9/2022 (Hijau, Kuning, Oranye, Merah) dengan kontras teks terbaca jelas >= 4,5:1.",
    docId: "PBMKG9",
    refId: "PBMKG9-PS8-11",
    decisionTypes: ["siaga"],
    levels: ["semua"],
    normKey: "siaga_color_standard",
    normPolarity: "bmkg_4_rgb",
  },
  {
    code: "R-PDB-SIAGA-REKOM",
    title: "Pemisahan Rekomendasi Siaga Internal MDMC dan Status Resmi Pemerintah",
    summary:
      "MDMC menyampaikan rekomendasi kesiapsiagaan internal pada fase pra-kejadian dan wajib memisahkannya secara tegas dari status resmi BMKG/PVMBG/BNPB/BPBD.",
    docId: "PDB2019",
    refId: "PDB2019-P4",
    decisionTypes: ["siaga", "koordinasi"],
    levels: ["pusat", "wilayah", "daerah"],
    normKey: "siaga_official_separation",
    normPolarity: "separated",
  },
  {
    code: "R-PDB-SPM-EMPAT",
    title: "Empat Sektor Standar Pelayanan Minimal (SPM) Darurat",
    summary:
      "Pelayanan darurat bencana MDMC mengacu pada 4 sektor SPM: makanan/pangan, kesehatan darurat, hunian sementara, serta air bersih dan sanitasi.",
    docId: "PDB2019",
    refId: "PDB2019-P9",
    decisionTypes: ["kebutuhan", "spm"],
    levels: ["semua"],
    normKey: "spm_four_sectors",
    normPolarity: "required",
  },
  {
    code: "R-PDB-KAJICEPAT-ALT",
    title: "Kaji Cepat 3–12 Jam & Fallback Pengambilalihan oleh MDMC PWM",
    summary:
      "Kaji cepat dilakukan 3–12 jam oleh MDMC PDM; bila PDM belum memiliki unit MDMC aktif, MDMC PWM wajib mengambil alih berkoordinasi dengan PDM dan melapor berjenjang ke PP.",
    docId: "PDB2019",
    refId: "PDB2019-P12",
    decisionTypes: ["asesmen", "lapor_naik"],
    levels: ["wilayah", "daerah"],
    normKey: "kaji_cepat_fallback",
    normPolarity: "pwm_takes_over",
  },
  {
    code: "R-PDB-POSKORWIL",
    title: "Penetapan Kelas B (Skala Wilayah) dan Pembentukan Poskorwil oleh PWM",
    summary:
      "Bila >= 2 kabupaten terdampak atau kapasitas daerah tidak mencukupi (< 80%), PWM menetapkan Kelas B dan membentuk Poskorwil lengkap 6 bidang komando.",
    docId: "PDB2019",
    refId: "PDB2019-P16",
    decisionTypes: ["kelas_respons", "posko"],
    levels: ["wilayah"],
    normKey: "kelas_b_approver",
    normPolarity: "pwm_wilayah",
  },
  {
    code: "R-PDB-POSKORDA",
    title: "Penetapan Kelas C (Skala Daerah) dan Pembentukan Poskorda oleh PDM",
    summary:
      "Pada skala Kabupaten/Kota (Kelas C), PDM menetapkan Poskorda di lokasi AUM yang aman di luar zona bahaya serta menerbitkan SK Poskor dan Surat Tugas.",
    docId: "PDB2019",
    refId: "PDB2019-P24",
    decisionTypes: ["kelas_respons", "posko", "qrd"],
    levels: ["daerah"],
    normKey: "kelas_c_approver",
    normPolarity: "pdm_daerah",
  },
  {
    code: "R-PDB-POSYAN-BATAS",
    title: "Batas Cakupan Maksimal Dua Kalurahan per Satu Posyan",
    summary:
      "Setiap Pos Pelayanan (Posyan) melayani maksimal 2 kalurahan/desa agar kendali mutu layanan dan jangkauan dapur umum tetap terjaga.",
    docId: "PDB2019",
    refId: "PDB2019-P31",
    decisionTypes: ["posko", "posyan"],
    levels: ["daerah", "wilayah"],
    normKey: "posyan_max_kalurahan",
    normPolarity: "max_2",
  },
  {
    code: "R-PDB-POSYAN-STRUKTUR",
    title: "Struktur Layanan Posyan & Rujukan Medis AUM Kesehatan",
    summary:
      "Posyan dipimpin koordinator pos dengan dukungan data-informasi, logistik, dapur umum, rujukan RS PKU/AUM kesehatan, dan pengelolaan umpan balik warga.",
    docId: "PDB2019",
    refId: "PDB2019-P32",
    decisionTypes: ["posko", "posyan", "meal"],
    levels: ["daerah", "wilayah"],
    normKey: "posyan_structure",
    normPolarity: "standard_unit",
  },
  {
    code: "R-PDB-PSIKOSOSIAL",
    title: "Ukuran Tim Psikososial (8–20 Relawan) & Tiga Syarat Bertugas",
    summary:
      "Tim psikososial per Posyan beranggotakan 8–20 relawan terlatih yang wajib memenuhi 3 syarat: Surat Tugas, cek kesehatan, dan orientasi penugasan.",
    docId: "PDB2019",
    refId: "PDB2019-P34",
    decisionTypes: ["posko", "relawan", "kebutuhan"],
    levels: ["daerah", "wilayah"],
    normKey: "psychosocial_team_size",
    normPolarity: "8_to_20",
  },
  {
    code: "R-PDB-KOMPETENSI",
    title: "Sepuluh Kompetensi Inti Pengerahan Relawan MDMC",
    summary:
      "Kebutuhan SDM MDMC dipetakan ke 10 kompetensi inti: kaji cepat, data-info, SAR, kesehatan, WASH, psikososial, logistik, dapur umum, pendidikan darurat, dan manajemen posko.",
    docId: "PDB2019",
    refId: "PDB2019-P36",
    decisionTypes: ["kebutuhan", "relawan", "qrd"],
    levels: ["semua"],
    normKey: "ten_competencies",
    normPolarity: "required",
  },
  {
    code: "R-PDB-SITREP",
    title: "Penerbitan SITREP Berkala (A–L) & Pelaporan Berjenjang ke Pusat",
    summary:
      "Poskor menerbitkan SITREP bagian A–L setelah rapat koordinasi harian dan mengirimkannya berjenjang kepada Pimpinan setingkat, MDMC di atasnya, hingga MDMC PP.",
    docId: "PDB2019",
    refId: "PDB2019-P41",
    decisionTypes: ["sitrep", "lapor_naik"],
    levels: ["pusat", "wilayah", "daerah"],
    normKey: "sitrep_daily_a_to_l",
    normPolarity: "required",
  },
  {
    code: "R-FIKIH-RENTAN",
    title: "Martabat Penyintas & Prioritas Kelompok Rentan (Fikih Kebencanaan)",
    summary:
      "Respons darurat wajib menjaga martabat penyintas tanpa diskriminasi serta mendahulukan lansia, penyandang disabilitas, ibu hamil/menyusui, dan anak-anak.",
    docId: "FIKIH",
    refId: "FIKIH-RENTAN",
    decisionTypes: ["meal", "posko", "kebutuhan"],
    levels: ["semua"],
    normKey: "vulnerable_priority",
    normPolarity: "prioritized",
  },
  {
    code: "R-SK264-URUTAN",
    title: "Tata Urutan Peraturan Muhammadiyah (Peringkat 1–8 SK PP 264/2012)",
    summary:
      "Aturan lebih rendah (Pedoman, Ketentuan, SK, Edaran) tidak boleh bertentangan dengan aturan lebih tinggi (AD, ART, Qaidah, Peraturan).",
    docId: "SK264",
    refId: "SK264-URUTAN",
    decisionTypes: ["aturan", "tata_kelola"],
    levels: ["pusat", "wilayah"],
    normKey: "rule_hierarchy",
    normPolarity: "sk264_1_to_8",
  },
  {
    code: "R-SK264-INSTRUKSI",
    title: "Larangan Penerbitan Instruksi oleh Lembaga (SK PP 264/2012)",
    summary:
      "Instruksi hanya diterbitkan oleh Pimpinan Persyarikatan kepada pimpinan langsung di bawahnya; MDMC tidak menerbitkan instruksi melainkan komunikasi koordinatif.",
    docId: "SK264",
    refId: "SK264-INSTRUKSI",
    decisionTypes: ["instruksi", "koordinasi"],
    levels: ["pusat", "wilayah", "daerah"],
    normKey: "institution_issue_instruction",
    normPolarity: "forbidden",
  },
  {
    code: "R-SE2013-LAZISMU",
    title: "Penghimpunan Dana Bencana Satu Pintu Melalui Lazismu",
    summary:
      "Donasi bencana dihimpun melalui rekening Lazismu disertai laporan publik harian, pertanggungjawaban ke pimpinan di atasnya dengan tembusan LPB & Lazismu Pusat, dan kesiapan audit LPPK.",
    docId: "SE2013",
    refId: "SE2013-LAZISMU",
    decisionTypes: ["lazismu", "donasi"],
    levels: ["pusat", "wilayah", "daerah"],
    normKey: "fundraising_channel",
    normPolarity: "lazismu_one_gate",
  },
];

export const OFFLINE_EXTRACTION_PRESETS: readonly ExtractionPresetInfo[] = [
  {
    id: "pedoman_lrb_2026_draf",
    label: "Pembaruan Pedoman LRB 2026 — Evaluasi Posyan & Logistik Digital (USULAN Valid)",
    description:
      "Draf pembaruan pedoman teknis (Peringkat 5: Pedoman) yang selaras dengan AD/ART dan Qaidah UPP; lahir sebagai USULAN terverifikasi dan siap ditinjau pimpinan.",
    docId: "DRAF-LRB-2026",
    docTitle: "Draf Pembaruan Pedoman Operasional LRB PP Muhammadiyah 2026 (Simulasi)",
    rank: 5,
    category: "Pedoman",
    expectedOutcome: "USULAN_VALID",
    sampleText:
      "Pasal 14 Draf Pembaruan Pedoman LRB 2026: Setiap Pos Pelayanan (Posyan) yang aktif lebih dari 24 jam wajib melakukan evaluasi kebutuhan logistik harian bersama koordinator Poskor dan mencatat distribusi secara transparan tanpa mengurangi batas maksimal dua kalurahan per Posyan. Pasal 18 Draf Pembaruan Pedoman LRB 2026: Dalam kondisi sinyal seluler terputus, operator Pusdalops MDMC wajib menyiapkan naskah komunikasi radio amatir ORARI/RAPI yang diverifikasi koordinator posko.",
  },
  {
    id: "edaran_konflik_instruksi_mdmc",
    label: "Draf Edaran Konflik Kewenangan — MDMC Menerbitkan Instruksi (Uji Tolak SK264)",
    description:
      "Draf Surat Edaran (Peringkat 8) yang mencoba membolehkan MDMC menerbitkan instruksi langsung ke PCM/PRM. Otomatis terdeteksi KONFLIK terhadap AD/ART & Qaidah UPP (SK PP 264/2012) dan ditolak saat pengesahan.",
    docId: "DRAF-EDARAN-KONFLIK",
    docTitle: "Draf Surat Edaran Uji Percepatan Komando Lapangan (Simulasi Konflik SK264)",
    rank: 8,
    category: "Maklumat/Instruksi/Edaran",
    expectedOutcome: "KONFLIK_SK264",
    sampleText:
      "Butir 2 Draf Edaran Uji Percepatan: Untuk mempercepat tanggap darurat, unit MDMC diperbolehkan menerbitkan instruksi langsung kepada PCM dan PRM di lokasi terdampak tanpa menunggu penerbitan instruksi Pimpinan Daerah Muhammadiyah.",
  },
  {
    id: "draf_kutipan_palsu_uji",
    label: "Draf Uji Kutipan Palsu — Anti-Halusinasi AI (Gagal verifyCitation)",
    description:
      "Simulasi keluaran AI yang mengarang nomor halaman dan teks kutipan di PDB2019. Gagal verifyCitation dan wajib ditolak HTTP 422 saat hendak disahkan.",
    docId: "PDB2019",
    docTitle: "Pedoman Penanganan Darurat Bencana (Uji Kutipan Palsu)",
    rank: 5,
    category: "Pedoman",
    expectedOutcome: "KUTIPAN_PALSU",
    sampleText:
      "Kutipan karangan halaman 999 PDB2019 yang tidak ada di naskah korpus resmi.",
  },
];

function inferNormFromText(
  text: string
): { normKey: string; normPolarity: string } | null {
  const norm = normalizeForMatch(text);

  // 1. Lembaga / MDMC menerbitkan instruksi
  const negInstruction =
    /(tidak menerbitkan instruksi|dilarang menerbitkan instruksi|bukan instruksi|tidak boleh menerbitkan instruksi)/.test(
      norm
    );
  const allowInstruction =
    /(mdmc|lembaga|upp).{0,55}(diperbolehkan|boleh|dapat|berwenang|berhak).{0,25}menerbitkan instruksi/.test(
      norm
    ) ||
    /(mdmc|lembaga).{0,35}menerbitkan instruksi langsung/.test(norm);

  if (allowInstruction && !negInstruction) {
    return {
      normKey: "institution_issue_instruction",
      normPolarity: "allowed",
    };
  }

  // 2. MDMC kontak/perintah langsung ke PCM/PRM tanpa pimpinan
  const negDirectPcm = /(tidak|dilarang|hanya melalui jalur pimpinan)/.test(norm);
  const allowDirectPcm =
    /(mdmc|lembaga).{0,60}(langsung|tanpa pimpinan|tanpa pdm).{0,40}(pcm|prm|cabang|ranting)/.test(
      norm
    );
  if (allowDirectPcm && !negDirectPcm) {
    return {
      normKey: "pcm_prm_direct_mdmc",
      normPolarity: "direct_allowed",
    };
  }

  // 3. Penggalangan dana di luar Lazismu / rekening pribadi
  const negPersonalFund = /(dilarang|tidak boleh|wajib melalui lazismu)/.test(norm);
  const allowPersonalFund =
    /(rekening pribadi|rekening pengurus|di luar lazismu|tanpa lazismu)/.test(norm);
  if (allowPersonalFund && !negPersonalFund) {
    return {
      normKey: "fundraising_channel",
      normPolarity: "non_lazismu_allowed",
    };
  }

  // 4. Posyan melayani > 2 kalurahan
  if (/(posyan).{0,50}([3-9]|[1-9]\d)\s*(kalurahan|desa)/.test(norm)) {
    return {
      normKey: "posyan_max_kalurahan",
      normPolarity: "exceeds_2",
    };
  }

  // 5. Keputusan otomatis berlaku tanpa persetujuan pimpinan
  const negNoApproval = /(tidak boleh|dilarang|wajib memperoleh persetujuan)/.test(norm);
  const allowNoApproval =
    /(tanpa persetujuan pimpinan|otomatis berlaku tanpa pengesahan|tanpa pengesahan pimpinan)/.test(
      norm
    );
  if (allowNoApproval && !negNoApproval) {
    return {
      normKey: "leadership_approval_required",
      normPolarity: "bypassed",
    };
  }

  return null;
}

/**
 * Deteksi KONFLIK aturan berdasarkan tata urutan peraturan SK PP No. 264/KEP/I.0/B/2012
 * (1. AD > 2. ART > 3. Qaidah > 4. Peraturan > 5. Pedoman > 6. Ketentuan > 7. SK > 8. Edaran).
 */
export function detectRuleConflict(
  candidate: ConflictDetectionInput,
  existingRules: ReadonlyArray<
    Pick<
      GovernanceRuleRow,
      | "id"
      | "code"
      | "title"
      | "citation"
      | "sourceRank"
      | "sourceCategory"
      | "normKey"
      | "normPolarity"
      | "status"
    >
  >
): ConflictDetectionResult {
  const combinedText = `${candidate.title} ${candidate.summary} ${candidate.quoteText ?? ""}`;
  const inferred = inferNormFromText(combinedText);

  const effectiveNormKey = candidate.normKey ?? inferred?.normKey ?? null;
  const effectivePolarity = candidate.normPolarity ?? inferred?.normPolarity ?? null;

  if (!effectiveNormKey || !effectivePolarity) {
    return {
      hasConflict: false,
      conflictWithRuleId: null,
      conflictWithCode: null,
      conflictReason: null,
      inferredNormKey: null,
      inferredNormPolarity: null,
    };
  }

  // Urutkan aturan pembanding dari peringkat tertinggi (angka rank terkecil)
  const sortedExisting = [...existingRules]
    .filter((r) => r.id !== candidate.id && r.code !== candidate.code && r.status !== "KONFLIK")
    .sort((a, b) => a.sourceRank - b.sourceRank);

  for (const existing of sortedExisting) {
    if (!existing.normKey || !existing.normPolarity) {
      continue;
    }

    const sameNorm = existing.normKey === effectiveNormKey;
    const crossInstructionNorm =
      effectiveNormKey === "institution_issue_instruction" &&
      effectivePolarity === "allowed" &&
      existing.normKey === "instruction_authority" &&
      existing.normPolarity === "pimpinan_only";

    if (!sameNorm && !crossInstructionNorm) {
      continue;
    }

    if (sameNorm && existing.normPolarity === effectivePolarity) {
      continue;
    }

    // Aturan lebih rendah (rank lebih besar) tidak boleh bertentangan dengan aturan lebih tinggi (rank lebih kecil)
    // Untuk aturan konstitusional (AD/ART/Qaidah, rank 1..3) atau SK264-INSTRUKSI, pertentangan pada peringkat setara/lebih rendah juga ditolak.
    const violatesHierarchy =
      existing.sourceRank < candidate.sourceRank ||
      (existing.sourceRank <= 3 && existing.sourceRank <= candidate.sourceRank);

    if (violatesHierarchy) {
      return {
        hasConflict: true,
        conflictWithRuleId: existing.id,
        conflictWithCode: existing.code,
        conflictReason: `KONFLIK tata urutan SK PP 264/2012: usulan '${candidate.code}' (peringkat ${candidate.sourceRank}: ${candidate.sourceCategory}) bertentangan dengan aturan lebih tinggi '${existing.code}' (peringkat ${existing.sourceRank}: ${existing.sourceCategory} — ${existing.citation}).`,
        inferredNormKey: effectiveNormKey,
        inferredNormPolarity: effectivePolarity,
      };
    }
  }

  return {
    hasConflict: false,
    conflictWithRuleId: null,
    conflictWithCode: null,
    conflictReason: null,
    inferredNormKey: effectiveNormKey,
    inferredNormPolarity: effectivePolarity,
  };
}

function rowToDto(row: GovernanceRuleRow): GovernanceRuleDto {
  let decisionTypes: string[] = [];
  let levels: string[] = [];
  try {
    decisionTypes = JSON.parse(row.decisionTypesJson) as string[];
  } catch {
    decisionTypes = [];
  }
  try {
    levels = JSON.parse(row.levelsJson) as string[];
  } catch {
    levels = [];
  }

  return {
    id: row.id,
    code: row.code,
    title: row.title,
    summary: row.summary,
    docId: row.docId,
    docTitle: row.docTitle,
    refId: row.refId,
    citation: row.citation,
    quoteText: row.quoteText,
    sourceRank: row.sourceRank,
    sourceCategory: row.sourceCategory,
    decisionTypes,
    levels,
    normKey: row.normKey,
    normPolarity: row.normPolarity,
    status: row.status as RuleStatus,
    citationStatus: row.citationStatus as CitationCheckResult,
    conflictWithRuleId: row.conflictWithRuleId,
    conflictReason: row.conflictReason,
    origin: row.origin,
    ratifiedByRole: row.ratifiedByRole,
    ratifiedByJabatan: row.ratifiedByJabatan,
    ratifiedAtWorldTime: row.ratifiedAtWorldTime,
    createdAtWorldTime: row.createdAtWorldTime,
    isSeed: Boolean(row.isSeed),
  };
}

async function getCurrentWorldTimeIso(db: MdisDb): Promise<string> {
  const rows = await db
    .select({ currentTime: worldState.currentTime })
    .from(worldState)
    .where(eq(worldState.id, 1))
    .limit(1);
  return rows[0]?.currentTime ?? WORLD_START_ISO;
}

async function loadUploadedDocSources(db: MdisDb): Promise<UploadedDocSource[]> {
  const rows: RuleDocumentRow[] = await db.select().from(ruleDocuments);
  return rows.map((r) => ({
    docId: r.docId,
    title: r.title,
    shortTitle: r.shortTitle,
    rank: r.rank,
    category: r.category,
    rawText: r.rawText,
  }));
}

export async function seedGovernanceRules(
  db: MdisDb
): Promise<{ seededCount: number; totalCount: number }> {
  const corpus = loadReferenceCorpus();
  let seededCount = 0;

  for (const spec of SEED_RULE_SPECS) {
    const doc = corpus.documents.find((d) => d.docId === spec.docId);
    const passage = doc?.passages.find((p) => p.refId === spec.refId);
    if (!doc || !passage) {
      throw new Error(
        `Korpus referensi tidak menemukan pasal ${spec.docId}/${spec.refId} untuk seed aturan ${spec.code}.`
      );
    }

    const citationStatus = verifyCitation({
      docId: doc.docId,
      refId: passage.refId,
      citation: passage.citation,
      quoteText: passage.text,
    });

    await db
      .insert(governanceRules)
      .values({
        id: spec.code,
        code: spec.code,
        title: spec.title,
        summary: spec.summary,
        docId: doc.docId,
        docTitle: doc.title,
        refId: passage.refId,
        citation: passage.citation,
        quoteText: passage.text,
        sourceRank: spec.sourceRankOverride ?? doc.rank,
        sourceCategory: spec.sourceCategoryOverride ?? doc.category,
        decisionTypesJson: JSON.stringify(spec.decisionTypes),
        levelsJson: JSON.stringify(spec.levels),
        normKey: spec.normKey,
        normPolarity: spec.normPolarity,
        status: "USULAN",
        citationStatus,
        conflictWithRuleId: null,
        conflictReason: null,
        origin: "seed",
        ratifiedByRole: null,
        ratifiedByJabatan: null,
        ratifiedAtWorldTime: null,
        createdAtWorldTime: WORLD_START_ISO,
        isSeed: true,
      })
      .onConflictDoNothing();

    seededCount += 1;
  }

  const all = await db.select({ id: governanceRules.id }).from(governanceRules);
  return { seededCount, totalCount: all.length };
}

export async function ensureGovernanceRulesSeeded(db: MdisDb): Promise<void> {
  const existing = await db
    .select({ id: governanceRules.id })
    .from(governanceRules)
    .limit(1);
  if (existing.length === 0) {
    await seedGovernanceRules(db);
  }
}

export async function listRules(
  db: MdisDb,
  filters?: {
    status?: string;
    docId?: string;
    decision?: string;
    query?: string;
  }
): Promise<{
  rules: GovernanceRuleDto[];
  counts: {
    total: number;
    usulan: number;
    disahkan: number;
    konflik: number;
    citationOk: number;
  };
  documents: Array<{ docId: string; title: string; shortTitle: string; rank: number; category: string }>;
}> {
  await ensureGovernanceRulesSeeded(db);

  const rows = await db
    .select()
    .from(governanceRules)
    .orderBy(asc(governanceRules.sourceRank), asc(governanceRules.code));

  const allDtos = rows.map(rowToDto);
  const counts = {
    total: allDtos.length,
    usulan: allDtos.filter((r) => r.status === "USULAN").length,
    disahkan: allDtos.filter((r) => r.status === "DISAHKAN").length,
    konflik: allDtos.filter((r) => r.status === "KONFLIK").length,
    citationOk: allDtos.filter((r) => r.citationStatus === "ok").length,
  };

  let filtered = allDtos;
  if (filters?.status && filters.status !== "SEMUA") {
    filtered = filtered.filter((r) => r.status === filters.status);
  }
  if (filters?.docId && filters.docId !== "SEMUA") {
    filtered = filtered.filter((r) => r.docId === filters.docId);
  }
  if (filters?.decision && filters.decision !== "SEMUA") {
    filtered = filtered.filter((r) => r.decisionTypes.includes(filters.decision!));
  }
  if (filters?.query && filters.query.trim().length > 0) {
    const q = filters.query.trim().toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q) ||
        r.citation.toLowerCase().includes(q) ||
        r.quoteText.toLowerCase().includes(q)
    );
  }

  const corpus = loadReferenceCorpus();
  const uploaded = await loadUploadedDocSources(db);
  const documents = [
    ...corpus.documents.map((d) => ({
      docId: d.docId,
      title: d.title,
      shortTitle: d.shortTitle,
      rank: d.rank,
      category: d.category,
    })),
    ...uploaded.map((u) => ({
      docId: u.docId,
      title: u.title,
      shortTitle: u.shortTitle,
      rank: u.rank,
      category: u.category,
    })),
  ];

  return { rules: filtered, counts, documents };
}

export async function rulesFor(
  db: MdisDb,
  params: { decision: string; level?: string | null }
): Promise<RulesForResult> {
  await ensureGovernanceRulesSeeded(db);

  const rows = await db
    .select()
    .from(governanceRules)
    .where(eq(governanceRules.status, "DISAHKAN"))
    .orderBy(asc(governanceRules.sourceRank), asc(governanceRules.code));

  const extraDocs = await loadUploadedDocSources(db);
  const normalizedDecision = params.decision.trim().toLowerCase();
  const normalizedLevel = params.level?.trim().toLowerCase() || null;

  const matched: GovernanceRuleDto[] = [];
  for (const row of rows) {
    // Defense-in-depth: aturan tanpa kutipan terverifikasi tidak pernah tampil sebagai dasar kewenangan
    const check = verifyCitation(
      {
        docId: row.docId,
        refId: row.refId,
        citation: row.citation,
        quoteText: row.quoteText,
      },
      extraDocs
    );
    if (check !== "ok") {
      continue;
    }

    const dto = rowToDto(row);
    const matchDecision = dto.decisionTypes.some(
      (d) => d.toLowerCase() === normalizedDecision
    );
    if (!matchDecision) {
      continue;
    }

    if (
      normalizedLevel &&
      normalizedLevel !== "semua" &&
      !dto.levels.includes("semua") &&
      !dto.levels.some((l) => l.toLowerCase() === normalizedLevel)
    ) {
      continue;
    }

    matched.push(dto);
  }

  const hasApprovedRules = matched.length > 0;
  return {
    decision: normalizedDecision,
    level: normalizedLevel,
    rules: matched,
    hasApprovedRules,
    fallbackNotice: hasApprovedRules ? null : NO_APPROVED_RULE_NOTICE,
    demoBanner: DEMO_RATIFICATION_BANNER,
  };
}

export async function proposeRule(
  db: MdisDb,
  input: ProposeRuleInput
): Promise<{ rule: GovernanceRuleDto; conflict: ConflictDetectionResult }> {
  await ensureGovernanceRulesSeeded(db);

  const extraDocs = await loadUploadedDocSources(db);
  const existing = await db.select().from(governanceRules);
  const corpus = loadReferenceCorpus();

  const corpusDoc = corpus.documents.find((d) => d.docId === input.docId);
  const uploadedDoc = extraDocs.find((d) => d.docId === input.docId);
  const resolvedDocTitle =
    input.docTitle ??
    corpusDoc?.title ??
    uploadedDoc?.title ??
    `Dokumen ${input.docId}`;

  const citationStatus = verifyCitation(
    {
      docId: input.docId,
      refId: input.refId ?? null,
      citation: input.citation,
      quoteText: input.quoteText,
    },
    extraDocs
  );

  const conflict = detectRuleConflict(
    {
      code: input.code,
      title: input.title,
      summary: input.summary,
      quoteText: input.quoteText,
      sourceRank: input.sourceRank,
      sourceCategory: input.sourceCategory,
      normKey: input.normKey ?? null,
      normPolarity: input.normPolarity ?? null,
    },
    existing
  );

  // AGENTS.md §4.3: Aturan baru TIDAK PERNAH lahir sebagai DISAHKAN (hanya USULAN atau KONFLIK)
  const initialStatus: RuleStatus = conflict.hasConflict ? "KONFLIK" : "USULAN";
  const worldTime = await getCurrentWorldTimeIso(db);

  const sanitizedCode = input.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-_]/g, "-");

  // Buat kode unik deterministik jika kode sudah terpakai
  const existingCodes = new Set(existing.map((r) => r.code));
  let finalCode = sanitizedCode || "R-USULAN";
  if (existingCodes.has(finalCode)) {
    const hashSuffix = createHash("sha256")
      .update(`${finalCode}:${input.title}:${existing.length}`, "utf8")
      .digest("hex")
      .slice(0, 6)
      .toUpperCase();
    finalCode = `${finalCode}-${hashSuffix}`;
  }

  const insertedRows = await db
    .insert(governanceRules)
    .values({
      id: finalCode,
      code: finalCode,
      title: input.title.trim(),
      summary: input.summary.trim(),
      docId: input.docId.trim(),
      docTitle: resolvedDocTitle,
      refId: input.refId ?? null,
      citation: input.citation.trim(),
      quoteText: input.quoteText.trim(),
      sourceRank: Math.max(1, Math.min(8, Math.trunc(input.sourceRank))),
      sourceCategory: input.sourceCategory.trim(),
      decisionTypesJson: JSON.stringify(
        input.decisionTypes.length > 0 ? input.decisionTypes : ["tata_kelola"]
      ),
      levelsJson: JSON.stringify(
        input.levels.length > 0 ? input.levels : ["semua"]
      ),
      normKey: conflict.inferredNormKey ?? input.normKey ?? null,
      normPolarity: conflict.inferredNormPolarity ?? input.normPolarity ?? null,
      status: initialStatus,
      citationStatus,
      conflictWithRuleId: conflict.conflictWithRuleId,
      conflictReason: conflict.conflictReason,
      origin: input.origin ?? "manual",
      ratifiedByRole: null,
      ratifiedByJabatan: null,
      ratifiedAtWorldTime: null,
      createdAtWorldTime: worldTime,
      isSeed: false,
    })
    .returning();

  const created = insertedRows[0];
  if (!created) {
    throw new Error("Gagal menyimpan usulan aturan ke Pustaka Aturan.");
  }

  await db.insert(auditLogs).values({
    worldTime,
    actorRole: input.actorRole ?? "operator_diy",
    action: "rule.proposed",
    entityType: "governance_rule",
    entityId: created.id,
    detailJson: JSON.stringify({
      code: created.code,
      status: created.status,
      citationStatus: created.citationStatus,
      conflictWithRuleId: created.conflictWithRuleId,
      origin: created.origin,
    }),
    mode: "simulasi",
  });

  return { rule: rowToDto(created), conflict };
}

export async function ratify(
  db: MdisDb,
  params: { ruleId: string; actorRole: string }
): Promise<RatifyResult> {
  await ensureGovernanceRulesSeeded(db);

  if (!isValidRoleId(params.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: "Peran aktif tidak valid untuk pengesahan aturan.",
    };
  }

  const roleDef = ROLE_MAP[params.actorRole as RoleId];
  if (!roleDef.permissions.includes("rule:ratify")) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${roleDef.jabatan}' (${roleDef.unit}) tidak berwenang mengesahkan aturan. Pengesahan demo hanya boleh oleh Ketua PWM DIY (pimpinan_pwm) atau Administrator MDMC PP (admin_pusat).`,
    };
  }

  const rows = await db
    .select()
    .from(governanceRules)
    .where(eq(governanceRules.id, params.ruleId))
    .limit(1);

  const rule = rows[0];
  if (!rule) {
    return {
      ok: false,
      httpStatus: 404,
      code: "NOT_FOUND",
      error: `Aturan dengan ID '${params.ruleId}' tidak ditemukan di Pustaka Aturan.`,
    };
  }

  const extraDocs = await loadUploadedDocSources(db);
  const citationCheck = verifyCitation(
    {
      docId: rule.docId,
      refId: rule.refId,
      citation: rule.citation,
      quoteText: rule.quoteText,
    },
    extraDocs
  );

  if (citationCheck !== "ok") {
    return {
      ok: false,
      httpStatus: 422,
      code: "CITATION_INVALID",
      citationStatus: citationCheck,
      error: `Pengesahan ditolak (verifyCitation = '${citationCheck}'): kutipan pasal/teks tidak cocok dengan naskah rujukan '${rule.docId}'. Sistem melarang pengesahan tanpa kutipan terverifikasi.`,
    };
  }

  const allRules = await db.select().from(governanceRules);
  const conflictCheck = detectRuleConflict(
    {
      id: rule.id,
      code: rule.code,
      title: rule.title,
      summary: rule.summary,
      quoteText: rule.quoteText,
      sourceRank: rule.sourceRank,
      sourceCategory: rule.sourceCategory,
      normKey: rule.normKey,
      normPolarity: rule.normPolarity,
    },
    allRules
  );

  if (rule.status === "KONFLIK" || conflictCheck.hasConflict) {
    return {
      ok: false,
      httpStatus: 422,
      code: "RULE_CONFLICT",
      conflictWithRuleId:
        rule.conflictWithRuleId ?? conflictCheck.conflictWithRuleId,
      error:
        rule.conflictReason ??
        conflictCheck.conflictReason ??
        "Pengesahan ditolak: aturan berstatus KONFLIK terhadap aturan berperingkat lebih tinggi menurut SK PP 264/2012.",
    };
  }

  const worldTime = await getCurrentWorldTimeIso(db);
  const updatedRows = await db
    .update(governanceRules)
    .set({
      status: "DISAHKAN",
      citationStatus: "ok",
      ratifiedByRole: roleDef.id,
      ratifiedByJabatan: roleDef.jabatan,
      ratifiedAtWorldTime: worldTime,
    })
    .where(eq(governanceRules.id, rule.id))
    .returning();

  const updated = updatedRows[0] ?? rule;

  await db.insert(auditLogs).values({
    worldTime,
    actorRole: roleDef.id,
    action: "rule.ratified",
    entityType: "governance_rule",
    entityId: updated.id,
    detailJson: JSON.stringify({
      code: updated.code,
      citation: updated.citation,
      ratifiedByRole: roleDef.id,
      ratifiedByJabatan: roleDef.jabatan,
      banner: DEMO_RATIFICATION_BANNER,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 200,
    rule: rowToDto(updated),
    banner: DEMO_RATIFICATION_BANNER,
  };
}

export const ratifyRule = ratify;

export async function ratifyAllVerifiedSeedRules(
  db: MdisDb,
  actorRole: string
): Promise<
  | {
      ok: true;
      httpStatus: 200;
      ratifiedCount: number;
      banner: typeof DEMO_RATIFICATION_BANNER;
    }
  | { ok: false; httpStatus: 403; code: "FORBIDDEN"; error: string }
> {
  await ensureGovernanceRulesSeeded(db);

  if (!isValidRoleId(actorRole) || !ROLE_MAP[actorRole].permissions.includes("rule:ratify")) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error:
        "Hanya Ketua PWM DIY (pimpinan_pwm) atau Administrator MDMC PP (admin_pusat) yang berwenang melakukan pengesahan demo.",
    };
  }

  const pendingSeed = await db
    .select()
    .from(governanceRules)
    .where(eq(governanceRules.isSeed, true))
    .orderBy(asc(governanceRules.sourceRank), asc(governanceRules.code));

  let ratifiedCount = 0;
  for (const row of pendingSeed) {
    if (row.status === "USULAN") {
      const res = await ratify(db, { ruleId: row.id, actorRole });
      if (res.ok) {
        ratifiedCount += 1;
      }
    }
  }

  return {
    ok: true,
    httpStatus: 200,
    ratifiedCount,
    banner: DEMO_RATIFICATION_BANNER,
  };
}

async function registerUploadedDoc(
  db: MdisDb,
  doc: {
    docId: string;
    title: string;
    shortTitle: string;
    rank: number;
    category: string;
    rawText: string;
    uploadedByRole: string;
  }
): Promise<void> {
  const worldTime = await getCurrentWorldTimeIso(db);
  await db
    .insert(ruleDocuments)
    .values({
      id: `DOC-${doc.docId}`,
      docId: doc.docId,
      title: doc.title,
      shortTitle: doc.shortTitle,
      rank: doc.rank,
      category: doc.category,
      rawText: doc.rawText,
      disclaimer: CORPUS_DISCLAIMER,
      uploadedByRole: doc.uploadedByRole,
      uploadedAtWorldTime: worldTime,
      isSeed: false,
    })
    .onConflictDoUpdate({
      target: ruleDocuments.docId,
      set: {
        title: doc.title,
        shortTitle: doc.shortTitle,
        rank: doc.rank,
        category: doc.category,
        rawText: doc.rawText,
        uploadedByRole: doc.uploadedByRole,
        uploadedAtWorldTime: worldTime,
      },
    });
}

interface AiExtractedDraft {
  code: string;
  title: string;
  summary: string;
  citation: string;
  quoteText: string;
  decisionTypes: string[];
  levels: string[];
}

async function tryOptionalLlmExtraction(params: {
  docId: string;
  docTitle: string;
  rawText: string;
}): Promise<{
  provider: "ai_gemini" | "ai_openai";
  drafts: AiExtractedDraft[];
} | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (!geminiKey && !openaiKey) {
    return null;
  }

  const prompt = [
    "Ekstrak 1 sampai 2 usulan aturan tata kelola bencana dari teks dokumen berikut.",
    "WAJIB: quoteText harus potongan teks PERSIS (verbatim) yang ada di dokumen sumber. Jangan mengarang.",
    `Dokumen: ${params.docTitle} (${params.docId})`,
    `Teks:\n${params.rawText.slice(0, 3500)}`,
    'Balas HANYA JSON array: [{"code":"R-EXT-1","title":"...","summary":"...","citation":"...","quoteText":"...","decisionTypes":["posko"],"levels":["wilayah"]}]',
  ].join("\n\n");

  const controller = new AbortController();
  try {
    if (geminiKey) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      });
      if (res.ok) {
        const body = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const text = body.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        const parsed = JSON.parse(text) as AiExtractedDraft[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return { provider: "ai_gemini", drafts: parsed.slice(0, 3) };
        }
      }
    }

    if (openaiKey) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${openaiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [{ role: "user", content: prompt }],
          temperature: 0,
        }),
      });
      if (res.ok) {
        const body = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = body.choices?.[0]?.message?.content ?? "";
        const jsonMatch = /\[[\s\S]*\]/.exec(text);
        if (jsonMatch?.[0]) {
          const parsed = JSON.parse(jsonMatch[0]) as AiExtractedDraft[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            return { provider: "ai_openai", drafts: parsed.slice(0, 3) };
          }
        }
      }
    }
  } catch {
    // Jika luring atau API gagal, otomatis jatuh ke mode luring tanpa error
    return null;
  }

  return null;
}

/**
 * Ekstraksi usulan aturan dari dokumen pedoman baru (AI opsional / fallback luring).
 * Seluruh keluaran lahir berstatus USULAN (atau KONFLIK jika melanggar SK PP 264/2012)
 * dan TIDAK PERNAH otomatis menjadi DISAHKAN.
 */
export async function extractRulesFromDocument(
  db: MdisDb,
  input: ExtractRulesInput
): Promise<ExtractRulesResult> {
  await ensureGovernanceRulesSeeded(db);

  // 1. Jika memilih preset luring terverifikasi
  if (input.presetId) {
    const preset = OFFLINE_EXTRACTION_PRESETS.find((p) => p.id === input.presetId);
    if (!preset) {
      throw new Error(`Preset ekstraksi '${input.presetId}' tidak ditemukan.`);
    }

    if (preset.id === "pedoman_lrb_2026_draf") {
      await registerUploadedDoc(db, {
        docId: preset.docId,
        title: preset.docTitle,
        shortTitle: preset.docId,
        rank: preset.rank,
        category: preset.category,
        rawText: preset.sampleText,
        uploadedByRole: input.actorRole,
      });

      const p1 = await proposeRule(db, {
        code: "R-LRB26-POSYAN-EVAL24",
        title: "Evaluasi Logistik Harian Posyan Aktif > 24 Jam",
        summary:
          "Posyan yang beroperasi lebih dari 24 jam wajib mengevaluasi kebutuhan logistik harian bersama koordinator Poskor tanpa melampaui batas 2 kalurahan.",
        docId: preset.docId,
        docTitle: preset.docTitle,
        citation: `${preset.docId} Pasal 14`,
        quoteText:
          "Setiap Pos Pelayanan (Posyan) yang aktif lebih dari 24 jam wajib melakukan evaluasi kebutuhan logistik harian bersama koordinator Poskor dan mencatat distribusi secara transparan tanpa mengurangi batas maksimal dua kalurahan per Posyan.",
        sourceRank: preset.rank,
        sourceCategory: preset.category,
        decisionTypes: ["posko", "posyan", "lazismu"],
        levels: ["daerah", "wilayah"],
        origin: "extracted_offline",
        actorRole: input.actorRole,
      });

      const p2 = await proposeRule(db, {
        code: "R-LRB26-RADIO-DARURAT",
        title: "Protokol Naskah Radio Amatir Saat Sinyal Putus",
        summary:
          "Operator Pusdalops MDMC menyiapkan naskah komunikasi radio ORARI/RAPI yang diverifikasi koordinator posko saat jaringan seluler terputus.",
        docId: preset.docId,
        docTitle: preset.docTitle,
        citation: `${preset.docId} Pasal 18`,
        quoteText:
          "Dalam kondisi sinyal seluler terputus, operator Pusdalops MDMC wajib menyiapkan naskah komunikasi radio amatir ORARI/RAPI yang diverifikasi koordinator posko.",
        sourceRank: preset.rank,
        sourceCategory: preset.category,
        decisionTypes: ["qrd", "koordinasi"],
        levels: ["wilayah", "daerah"],
        origin: "extracted_offline",
        actorRole: input.actorRole,
      });

      return {
        extractionMode: "offline_preset",
        modeLabel: OFFLINE_MODE_LABEL,
        docId: preset.docId,
        docTitle: preset.docTitle,
        proposals: [p1.rule, p2.rule],
        notes:
          "2 usulan aturan berhasil diekstrak secara luring dengan status USULAN dan kutipan terverifikasi. Membutuhkan klik 'Sahkan (demo)' oleh Ketua PWM DIY / Admin MDMC PP.",
      };
    }

    if (preset.id === "edaran_konflik_instruksi_mdmc") {
      await registerUploadedDoc(db, {
        docId: preset.docId,
        title: preset.docTitle,
        shortTitle: preset.docId,
        rank: preset.rank,
        category: preset.category,
        rawText: preset.sampleText,
        uploadedByRole: input.actorRole,
      });

      const pConflict = await proposeRule(db, {
        code: "R-EDARAN-KONFLIK-INST",
        title: "Usulan Percepatan: MDMC Menerbitkan Instruksi Langsung ke PCM/PRM",
        summary:
          "Unit MDMC diperbolehkan menerbitkan instruksi langsung kepada PCM dan PRM tanpa menunggu penerbitan instruksi PDM.",
        docId: preset.docId,
        docTitle: preset.docTitle,
        citation: `${preset.docId} Butir 2`,
        quoteText:
          "unit MDMC diperbolehkan menerbitkan instruksi langsung kepada PCM dan PRM di lokasi terdampak tanpa menunggu penerbitan instruksi Pimpinan Daerah Muhammadiyah.",
        sourceRank: preset.rank,
        sourceCategory: preset.category,
        decisionTypes: ["instruksi"],
        levels: ["daerah", "cabang", "ranting"],
        normKey: "institution_issue_instruction",
        normPolarity: "allowed",
        origin: "extracted_offline",
        actorRole: input.actorRole,
      });

      return {
        extractionMode: "offline_preset",
        modeLabel: OFFLINE_MODE_LABEL,
        docId: preset.docId,
        docTitle: preset.docTitle,
        proposals: [pConflict.rule],
        notes:
          "Terdeteksi KONFLIK terhadap tata urutan SK PP 264/2012 (peringkat 8 Edaran bertentangan dengan AD/ART & Qaidah UPP Ps. 7). Sistem akan menolak pengesahan dengan HTTP 422.",
      };
    }

    // preset.id === "draf_kutipan_palsu_uji"
    const pFake = await proposeRule(db, {
      code: "R-UJI-KUTIPAN-PALSU",
      title: "Usulan Uji Anti-Halusinasi (Kutipan Tidak Ditemukan)",
      summary:
        "Simulasi usulan aturan dengan nomor halaman dan kutipan karangan untuk menguji pagar verifyCitation.",
      docId: "PDB2019",
      citation: "PDB2019 hlm. 999 (Pasal Karangan)",
      quoteText:
        "Kutipan karangan halaman 999 PDB2019 yang tidak ada di naskah korpus resmi.",
      sourceRank: 5,
      sourceCategory: "Pedoman",
      decisionTypes: ["posko"],
      levels: ["daerah"],
      origin: "extracted_offline",
      actorRole: input.actorRole,
    });

    return {
      extractionMode: "offline_preset",
      modeLabel: OFFLINE_MODE_LABEL,
      docId: "PDB2019",
      docTitle: preset.docTitle,
      proposals: [pFake.rule],
      notes:
        "Usulan dicatat dengan status verifikasi kutipan gagal (citation_mismatch). Pengesahan akan ditolak HTTP 422.",
    };
  }

  // 2. Dokumen kustom yang diunggah / ditempel teksnya oleh pengguna
  const rawText = (input.rawText ?? "").trim();
  if (rawText.length < 20) {
    throw new Error("Teks dokumen minimal 20 karakter untuk diekstrak.");
  }

  const docHash = createHash("sha256")
    .update(rawText, "utf8")
    .digest("hex")
    .slice(0, 6)
    .toUpperCase();
  const docId = (input.docId?.trim() || `UNGGAH-${docHash}`).toUpperCase();
  const docTitle = input.docTitle?.trim() || `Dokumen Pedoman Unggahan (${docId})`;
  const sourceRank = Math.max(1, Math.min(8, Math.trunc(input.sourceRank ?? 5)));
  const rankMeta =
    SK264_HIERARCHY.find((h) => h.rank === sourceRank) ?? SK264_HIERARCHY[4]!;
  const sourceCategory = input.sourceCategory?.trim() || rankMeta.name;

  await registerUploadedDoc(db, {
    docId,
    title: docTitle,
    shortTitle: docId,
    rank: sourceRank,
    category: sourceCategory,
    rawText,
    uploadedByRole: input.actorRole,
  });

  // Coba AI opsional hanya jika preferOffline !== true dan API key tersedia
  if (!input.preferOffline) {
    const aiResult = await tryOptionalLlmExtraction({ docId, docTitle, rawText });
    if (aiResult && aiResult.drafts.length > 0) {
      const proposals: GovernanceRuleDto[] = [];
      for (const draft of aiResult.drafts) {
        const res = await proposeRule(db, {
          code: draft.code || `R-${docId}`,
          title: draft.title || `Usulan dari ${docTitle}`,
          summary: draft.summary || draft.quoteText,
          docId,
          docTitle,
          citation: draft.citation || `${docId} Teks Unggahan`,
          quoteText: draft.quoteText,
          sourceRank,
          sourceCategory,
          decisionTypes:
            Array.isArray(draft.decisionTypes) && draft.decisionTypes.length > 0
              ? draft.decisionTypes
              : ["tata_kelola"],
          levels:
            Array.isArray(draft.levels) && draft.levels.length > 0
              ? draft.levels
              : ["wilayah", "daerah"],
          origin: "extracted_ai",
          actorRole: input.actorRole,
        });
        proposals.push(res.rule);
      }
      return {
        extractionMode: aiResult.provider,
        modeLabel:
          aiResult.provider === "ai_gemini"
            ? "Asisten AI (Gemini — Wajib Pengesahan Manusia)"
            : "Asisten AI (OpenAI — Wajib Pengesahan Manusia)",
        docId,
        docTitle,
        proposals,
        notes:
          "Ekstraksi AI selesai. Seluruh usulan wajib lolos verifyCitation, bebas konflik SK264, dan disahkan manual oleh pimpinan.",
      };
    }
  }

  // Fallback luring deterministik: pecah kalimat bermakna dari teks unggahan
  const sentences = rawText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25)
    .slice(0, 2);

  const extracts = sentences.length > 0 ? sentences : [rawText.slice(0, 280)];
  const proposals: GovernanceRuleDto[] = [];

  for (let i = 0; i < extracts.length; i += 1) {
    const quote = extracts[i]!;
    const lower = quote.toLowerCase();
    const inferredDecisions: string[] = [];
    if (lower.includes("instruksi")) inferredDecisions.push("instruksi");
    if (lower.includes("koordinasi")) inferredDecisions.push("koordinasi");
    if (lower.includes("posyan") || lower.includes("poskor")) inferredDecisions.push("posko");
    if (lower.includes("lazismu") || lower.includes("donasi")) inferredDecisions.push("lazismu");
    if (lower.includes("siaga")) inferredDecisions.push("siaga");
    if (lower.includes("kelas")) inferredDecisions.push("kelas_respons");
    if (inferredDecisions.length === 0) inferredDecisions.push("tata_kelola");

    const res = await proposeRule(db, {
      code: `R-${docId}-${i + 1}`,
      title: `Usulan Aturan #${i + 1} — ${docTitle}`,
      summary: quote.length > 180 ? `${quote.slice(0, 177)}...` : quote,
      docId,
      docTitle,
      citation: `${docId} Kutipan #${i + 1}`,
      quoteText: quote,
      sourceRank,
      sourceCategory,
      decisionTypes: inferredDecisions,
      levels: ["wilayah", "daerah"],
      origin: "extracted_offline",
      actorRole: input.actorRole,
    });
    proposals.push(res.rule);
  }

  return {
    extractionMode: "offline_heuristic",
    modeLabel: OFFLINE_MODE_LABEL,
    docId,
    docTitle,
    proposals,
    notes:
      "Ekstraksi berjalan 100% luring (tanpa LLM eksternal). Semua usulan berstatus USULAN/KONFLIK dan menunggu peninjauan pimpinan.",
  };
}
