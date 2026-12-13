/**
 * N23-1 - Tanya Data: parser maksud BERBASIS ATURAN (kata kunci berbobot, tanpa LLM) atas masukan briefing yang sama.
 * Setiap jawaban menyertakan sumber (modul/tabel + tautan). Pertanyaan di luar cakupan => `Belum dapat dijawab dari data
 * yang ada` + saran pertanyaan; pertanyaan kewenangan/pasal TIDAK dijawab dari sini (dilarang mengarang pasal/SK/angka,
 * AGENTS.md §5) dan diarahkan ke Pustaka Aturan. Jawaban tidak pernah menggemakan teks pertanyaan pengguna.
 * Adaptor LLM opsional di belakang `MDIS_ASK_LLM=on` (bawaan mati); jawabannya wajib bersumber atau dibuang.
 */
import { fmtNum, highestSiaga, rankSiagaByRisk, INTERNAL_BADGE } from "./compose";
import type { ImpactField } from "@/lib/live/impact/impactTypes";
import { findPersonNameHints } from "./safety";
import type { BriefingInput, SourceRef } from "./types";

export const ASK_NOT_ANSWERABLE = "Belum dapat dijawab dari data yang ada";
const MAX_QUESTION_CHARS = 300;
const MAX_ADAPTER_ANSWER_CHARS = 1200;

export interface AskResult {
  ok: boolean;
  templateId: string | null;
  answer: string;
  sources: SourceRef[];
  suggestions: string[];
  note?: string;
}

interface Built {
  answer: string;
  sources: SourceRef[];
}

export interface AskTemplate {
  id: string;
  label: string;
  example: string;
  keywords: readonly string[];
  build: (input: BriefingInput, normalizedQuestion: string) => Built;
}

const SRC_RADAR: SourceRef = { label: "Peta Radar", href: "/" };
const SRC_KEJADIAN: SourceRef = { label: "Direktori Bencana", href: "/kejadian" };
const SRC_DAMPAK: SourceRef = { label: "Dampak & Kebutuhan", href: "/dampak" };
const SRC_SIAGA: SourceRef = { label: "Tingkat Siaga", href: "/siaga" };
const SRC_KELAS: SourceRef = { label: "Kelas Respons", href: "/kelas-respons" };
const SRC_QRD: SourceRef = { label: "Kapasitas & QRD", href: "/qrd" };
const SRC_POSKO: SourceRef = { label: "Posko & Draf", href: "/posko" };
const SRC_ARSIP: SourceRef = { label: "Arsip & Pemulihan", href: "/arsip" };
const SRC_MEAL: SourceRef = { label: "Umpan Balik & Hoaks", href: "/meal" };
const SRC_SUMBER: SourceRef = { label: "Sumber Data", href: "/sumber-data" };
const SRC_KEBUTUHAN: SourceRef = { label: "Kebutuhan", href: "/kebutuhan" };
const SRC_LAZISMU: SourceRef = { label: "Lazismu", href: "/lazismu" };

function simSuffix(input: BriefingInput): string {
  return input.mode === "simulation" ? " (SIMULASI)" : "";
}

function listOf(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} dan ${parts[parts.length - 1]}`;
}

function normalize(question: string): string {
  return ` ${question.toLowerCase().replace(/[^a-z0-9À-ɏ\s]/g, " ").replace(/\s+/g, " ").trim()} `;
}

/**
 * N25-9 (Live): setiap angka dampak dikutip dengan bidang + dasar + keyakinan + sumber + waktu dari `ImpactAssessment`;
 * tanpa angka bersumber, jawaban jujur menolak (bukan nol, bukan perkiraan).
 */
function liveImpactAnswer(input: BriefingInput, field: ImpactField, label: string): Built {
  const lines = input.incidents
    .map((incident) => {
      const cite = incident.impact?.citations.find((c) => c.field === field);
      return cite ? `${incident.title}: ${cite.line}` : null;
    })
    .filter((line): line is string => line !== null);
  if (lines.length === 0) {
    return {
      answer: `${label} belum dapat dijawab: Belum ada angka dampak yang bersumber pada kejadian Live aktif. Sistem tidak memperkirakan angka tanpa sumber.`,
      sources: [SRC_KEJADIAN],
    };
  }
  return { answer: `${INTERNAL_BADGE}: ${lines.slice(0, 5).join("; ")}.`, sources: [SRC_KEJADIAN] };
}

export const ASK_TEMPLATES: readonly AskTemplate[] = [
  {
    id: "insiden_aktif",
    label: "Kejadian aktif",
    example: "Kejadian apa saja yang sedang aktif?",
    keywords: ["kejadian aktif", "kejadian apa", "insiden", "bencana apa", "sedang aktif", "kejadian"],
    build: (input) => ({
      answer:
        input.incidents.length === 0
          ? "Belum ada kejadian aktif yang tercatat pada pembaruan ini."
          : `Kejadian aktif: ${listOf(input.incidents.slice(0, 5).map((incident) => (incident.hazardLabel ? `${incident.title} (${incident.hazardLabel})` : incident.title)))}${simSuffix(input)}.`,
      sources: [SRC_RADAR, SRC_KEJADIAN],
    }),
  },
  {
    id: "wilayah_berisiko",
    label: "Wilayah paling berisiko",
    example: "Wilayah mana yang paling berisiko saat ini?",
    keywords: ["paling berisiko", "wilayah berisiko", "berisiko", "rawan", "risiko tertinggi", "wilayah mana"],
    build: (input) => {
      const ranked = rankSiagaByRisk(input.siaga).slice(0, 3);
      if (ranked.length > 0) {
        return {
          answer: `${INTERNAL_BADGE}: wilayah paling berisiko menurut indeks risiko ${listOf(ranked.map((entry) => `${entry.kabupaten} (${fmtNum(entry.riskIndex ?? 0, 1)}, ${(entry.riskCategory ?? "").toLowerCase()})`))}. Dasar penilaian: ${ranked[0].basis}.`,
          sources: [SRC_SIAGA],
        };
      }
      const hydro = (input.hydro?.basins ?? []).filter((basin) => basin.fresh && basin.rainMm1h !== null).sort((a, b) => (b.rainMm1h ?? 0) - (a.rainMm1h ?? 0) || a.river.localeCompare(b.river, "id"));
      if (hydro.length > 0) {
        return {
          answer: `${INTERNAL_BADGE}: hujan 1 jam tertinggi (analisis model, bukan pos hujan) di ${listOf(hydro.slice(0, 3).map((basin) => `${basin.river}, ${basin.kabupaten} (${fmtNum(basin.rainMm1h ?? 0, 1)} mm)`))}.`,
          sources: [SRC_RADAR],
        };
      }
      return { answer: "Peringkat wilayah berisiko belum tersedia: belum ada data hujan atau indeks risiko pada mode ini.", sources: [SRC_SIAGA, SRC_RADAR] };
    },
  },
  {
    id: "jumlah_terdampak",
    label: "Jumlah terdampak",
    example: "Berapa orang terdampak?",
    keywords: ["terdampak", "korban", "berapa orang", "dampak"],
    build: (input) =>
      input.mode === "live"
        ? liveImpactAnswer(input, "jiwaTerdampak", "Jumlah terdampak")
        : {
            answer: input.impact
              ? `Terdampak: ${fmtNum(input.impact.affected)} orang di ${listOf(input.impact.kabupatenList)}${simSuffix(input)}.`
              : "Jumlah terdampak belum tersedia pada mode ini; angka hanya diambil dari perhitungan dampak sistem, bukan perkiraan.",
            sources: [SRC_DAMPAK],
          },
  },
  {
    id: "jumlah_pengungsi",
    label: "Jumlah pengungsi",
    example: "Berapa jumlah pengungsi?",
    keywords: ["pengungsi", "mengungsi", "pengungsian"],
    build: (input) =>
      input.mode === "live"
        ? liveImpactAnswer(input, "mengungsiJiwa", "Jumlah pengungsi")
        : {
            answer: input.impact
              ? `Mengungsi: ${fmtNum(input.impact.displaced)} orang di ${listOf(input.impact.kabupatenList)}${simSuffix(input)}.`
              : "Jumlah pengungsi belum tersedia pada mode ini; angka hanya diambil dari perhitungan dampak sistem, bukan perkiraan.",
            sources: [SRC_DAMPAK],
          },
  },
  {
    id: "unit_wilayah",
    label: "Unit MDMC per wilayah",
    example: "Berapa unit MDMC di Sleman?",
    keywords: ["unit mdmc", "unit terdekat", "posko terdekat", "unit di", "unit"],
    build: (input, q) => {
      if (input.units.length === 0) return { answer: "Direktori unit belum tersedia pada mode ini.", sources: [SRC_QRD, SRC_POSKO] };
      const named = input.units.filter((unit) => q.includes(` ${unit.kabupaten.toLowerCase()} `));
      const chosen = named.length > 0 ? named : input.units;
      const parts = chosen.map((unit) => `${unit.kabupaten}: ${fmtNum(unit.count)} unit${unit.unknown > 0 ? `, ${fmtNum(unit.unknown)} berstatus kapasitas unknown (tidak dihitung tersedia)` : ""}`);
      return { answer: `Unit MDMC terdata${simSuffix(input)} — ${parts.join("; ")}.`, sources: [SRC_QRD, SRC_POSKO] };
    },
  },
  {
    id: "tindak_lanjut",
    label: "Tindak lanjut belum selesai",
    example: "Tindak lanjut apa yang belum selesai?",
    keywords: ["tindak lanjut", "belum selesai", "jatuh tempo", "tenggat"],
    build: (input) => {
      const meeting = input.meetingActions ?? [];
      const meetingText = meeting.length > 0 ? ` Tindak lanjut rapat harian (disahkan) belum selesai: ${meeting.slice(0, 3).map((entry) => `${entry.text} — ${entry.ownerTitle}, tenggat ${entry.dueDate}`).join("; ")}.` : "";
      const meetingSources = meeting.length > 0 ? [{ label: "Rapat Harian", href: "/rapat" }] : [];
      if (input.followUps === null) {
        if (meeting.length > 0) return { answer: `Sumber tindak lanjut AAR belum tersedia pada mode ini.${meetingText}`, sources: meetingSources };
        return { answer: "Sumber tindak lanjut belum tersedia pada mode ini.", sources: [SRC_ARSIP] };
      }
      if (input.followUps.length === 0) return { answer: `Tidak ada tindak lanjut yang melewati tenggat.${meetingText}`, sources: [SRC_ARSIP, ...meetingSources] };
      const shown = input.followUps.slice(0, 3).map((entry) => `${entry.text} — ${entry.ownerTitle}, tenggat ${entry.dueDate}`);
      const sources = [...input.followUps.slice(0, 3).map((entry) => ({ label: `Tindak lanjut: ${entry.incidentTitle}`, href: entry.href })), SRC_ARSIP, ...meetingSources];
      return { answer: `${fmtNum(input.followUps.length)} tindak lanjut melewati tenggat: ${shown.join("; ")}.${meetingText}`, sources };
    },
  },
  {
    id: "status_sumber",
    label: "Status sumber data",
    example: "Sumber data mana yang sedang mati?",
    keywords: ["sumber data", "sumber mana", "status sumber", "sedang mati", "offline", "tidak merespons"],
    build: (input) => {
      if (input.deadSources === null) {
        return {
          answer: input.mode === "simulation" ? "Mode Simulasi memakai data fiktif; status sumber nyata hanya tersedia di Mode Live." : "Status sumber belum tercatat; pemantau sumber belum pernah berjalan.",
          sources: [SRC_SUMBER],
        };
      }
      return {
        answer: input.deadSources.length === 0 ? "Seluruh sumber data terpantau merespons." : `${fmtNum(input.deadSources.length)} sumber tidak merespons: ${listOf(input.deadSources.map((source) => `${source.name} (${source.status})`))}.`,
        sources: [SRC_SUMBER],
      };
    },
  },
  {
    id: "kelas_respons",
    label: "Kelas Respons & alasannya",
    example: "Apa Kelas Respons saat ini dan alasannya?",
    keywords: ["kelas respons", "alasan kelas", "kelas c", "kelas b", "kelas a"],
    build: (input) => {
      const cls = input.responseClass;
      if (cls.value === null) return { answer: `${INTERNAL_BADGE}: Kelas Respons belum diusulkan pada mode ini.`, sources: [SRC_KELAS] };
      if (cls.value === "PANTAU") return { answer: `${INTERNAL_BADGE}: masih berstatus Pantau; belum ada Kelas C/B/A yang disahkan.`, sources: [SRC_KELAS] };
      const reasons: string[] = [];
      if (cls.rasioDaerahPct !== null) reasons.push(`rasio kecukupan daerah ${fmtNum(cls.rasioDaerahPct)} persen`);
      if (cls.rasioWilayahPct !== null) reasons.push(`rasio kecukupan wilayah ${fmtNum(cls.rasioWilayahPct)} persen`);
      return {
        answer: `${INTERNAL_BADGE}: Kelas Respons ${cls.value}${reasons.length > 0 ? ` dengan alasan ${listOf(reasons)}` : ""}. Kapasitas unknown tidak dihitung tersedia dan tidak menurunkan kelas.`,
        sources: [SRC_KELAS, SRC_QRD],
      };
    },
  },
  {
    id: "tingkat_siaga",
    label: "Tingkat Siaga internal",
    example: "Apa Tingkat Siaga internal tiap wilayah?",
    keywords: ["tingkat siaga", "siaga internal", "level siaga", "tingkat peringatan"],
    build: (input) => {
      if (input.siaga.length === 0) return { answer: `${INTERNAL_BADGE}: belum ada usulan Tingkat Siaga; data hujan atau hidrologi belum tersedia.`, sources: [SRC_SIAGA] };
      const top = highestSiaga(input.siaga);
      return {
        answer: `${INTERNAL_BADGE}: ${input.siaga.map((entry) => `${entry.kabupaten} ${entry.levelLabel}`).join("; ")}. Tertinggi: ${top?.levelLabel ?? ""}. Status Resmi pemerintah ada di kolom terpisah.`,
        sources: [SRC_SIAGA],
      };
    },
  },
  {
    id: "status_resmi",
    label: "Status Resmi pemerintah",
    example: "Apa Status Resmi dari BMKG saat ini?",
    keywords: ["status resmi", "bmkg", "pvmbg", "bnpb", "bpbd", "peringatan resmi"],
    build: (input) => ({
      answer:
        input.official.entries.length > 0
          ? `Status Resmi tercatat: ${input.official.entries.map((entry) => `${entry.agency}: ${entry.text} (${entry.scope})`).join("; ")}. Kolom ini tidak pernah diisi dari usulan internal.`
          : `${input.official.note} Kolom Status Resmi tidak pernah diisi dari usulan internal MDMC.`,
      sources: [SRC_SIAGA],
    }),
  },
  {
    id: "kapasitas_unknown",
    label: "Kapasitas unknown",
    example: "Berapa kapasitas yang masih unknown?",
    keywords: ["unknown", "kapasitas", "belum terkonfirmasi", "belum dikonfirmasi"],
    build: (input) => {
      const { unknownCount, totalCount } = input.capacity;
      if (unknownCount === null || totalCount === null || totalCount === 0) return { answer: "Data kapasitas belum tersedia pada mode ini.", sources: [SRC_QRD] };
      return {
        answer:
          unknownCount > 0
            ? `${fmtNum(unknownCount)} dari ${fmtNum(totalCount)} unit/aset berstatus kapasitas unknown; tidak dihitung tersedia dan tidak menurunkan Kelas Respons${simSuffix(input)}.`
            : `Seluruh ${fmtNum(totalCount)} unit/aset terdata memiliki kapasitas terkonfirmasi${simSuffix(input)}.`,
        sources: [SRC_QRD],
      };
    },
  },
  {
    id: "hoaks",
    label: "Hoaks aktif",
    example: "Adakah hoaks yang sedang beredar?",
    keywords: ["hoaks", "hoax", "rumor", "kabar bohong"],
    build: (input) => {
      if (input.hoaxes === null) return { answer: "Belum ada sumber hoaks pada mode ini.", sources: [SRC_MEAL] };
      if (input.hoaxes.length === 0) return { answer: "Tidak ada hoaks aktif yang tercatat.", sources: [SRC_MEAL] };
      return { answer: `${fmtNum(input.hoaxes.length)} hoaks aktif: ${listOf(input.hoaxes.map((hoax) => `"${hoax.title}" lewat ${hoax.channel}`))}.`, sources: [SRC_MEAL] };
    },
  },
  {
    id: "kebutuhan",
    label: "Kebutuhan terhitung",
    example: "Berapa kebutuhan air bersih dan hunian?",
    keywords: ["kebutuhan", "air bersih", "hunian", "jamban", "posyan", "tenaga medis"],
    build: (input) => {
      if (!input.needs) return { answer: "Perhitungan kebutuhan belum tersedia pada mode ini.", sources: [SRC_KEBUTUHAN] };
      const n = input.needs;
      return {
        answer: `Kebutuhan terhitung${simSuffix(input)}: ${fmtNum(n.posyanNeeded)} Posyan, air bersih ${fmtNum(n.waterLitersPerDay)} liter per hari, hunian sementara ${fmtNum(n.shelterSqm)} meter persegi, ${fmtNum(n.latrinesNeeded)} jamban, dan ${fmtNum(n.tenagaMedisTotal)} tenaga medis.`,
        sources: [SRC_KEBUTUHAN, SRC_DAMPAK],
      };
    },
  },
  {
    id: "cuaca_hidrologi",
    label: "Cuaca & hidrologi",
    example: "Bagaimana hujan dan debit sungai saat ini?",
    keywords: ["hujan", "debit", "sungai", "cuaca", "hidrologi"],
    build: (input) => {
      if (!input.hydro) return { answer: input.mode === "simulation" ? "Data cuaca dan hidrologi nyata hanya tersedia di Mode Live." : "Belum ada pembacaan hidrologi tersimpan pada Mode Live.", sources: [SRC_RADAR] };
      const fresh = input.hydro.basins.filter((basin) => basin.fresh && basin.rainMm1h !== null);
      if (fresh.length === 0) return { answer: "Pembacaan hujan dan debit tersimpan belum ada atau sudah tidak segar; buka Pemantauan Dini di Peta Radar untuk memperbarui.", sources: [SRC_RADAR] };
      return {
        answer: `Hujan 1 jam (analisis model, bukan pos hujan): ${fresh.map((basin) => `${basin.river} ${fmtNum(basin.rainMm1h ?? 0, 1)} mm`).join("; ")}.`,
        sources: [SRC_RADAR],
      };
    },
  },
  {
    id: "donasi",
    label: "Donasi Lazismu",
    example: "Berapa donasi Lazismu yang masuk?",
    keywords: ["donasi", "lazismu", "dana masuk"],
    build: (input) => ({
      answer: input.donation ? `Donasi tunai tercatat Rp ${fmtNum(input.donation.cashIdr)}${simSuffix(input)}.` : "Data donasi belum tersedia pada mode ini.",
      sources: [SRC_LAZISMU],
    }),
  },
];

const AUTHORITY_PATTERN = /\b(pasal|ayat|kewenangan|wewenang|berwenang|memerintahkan|instruksikan|qaidah|sk pp|dasar hukum|aturan)\b/;

export function suggestQuestions(count = 4): string[] {
  return ASK_TEMPLATES.slice(0, count).map((template) => template.example);
}

function refuse(note?: string): AskResult {
  return { ok: false, templateId: null, answer: ASK_NOT_ANSWERABLE, sources: [], suggestions: suggestQuestions(), ...(note ? { note } : {}) };
}

/** Menjawab satu pertanyaan dari masukan briefing. Murni dan deterministik. */
export function answerQuestion(question: string, input: BriefingInput): AskResult {
  const trimmed = question.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_QUESTION_CHARS) return refuse();
  const q = normalize(trimmed);
  if (AUTHORITY_PATTERN.test(q)) {
    return refuse("Dasar aturan dan kewenangan tidak dijawab dari data briefing; buka Pustaka Aturan (/aturan) untuk kutipan berstatus DISAHKAN.");
  }
  let best: { template: AskTemplate; score: number } | null = null;
  for (const template of ASK_TEMPLATES) {
    let score = 0;
    for (const keyword of template.keywords) if (q.includes(` ${keyword} `) || q.includes(` ${keyword}`)) score += keyword.length;
    if (score > 0 && (best === null || score > best.score)) best = { template, score };
  }
  if (!best) return refuse();
  const built = best.template.build(input, q);
  return { ok: true, templateId: best.template.id, answer: built.answer, sources: built.sources, suggestions: [] };
}

export interface AskAdapter {
  answer: (question: string, input: BriefingInput) => Promise<{ answer: string; sources: SourceRef[] }>;
}

function adapterAnswerIsValid(result: { answer: string; sources: SourceRef[] } | null | undefined): result is { answer: string; sources: SourceRef[] } {
  if (!result || typeof result.answer !== "string") return false;
  const answer = result.answer.trim();
  if (answer.length === 0 || answer.length > MAX_ADAPTER_ANSWER_CHARS) return false;
  if (!Array.isArray(result.sources) || result.sources.length === 0) return false;
  if (!result.sources.every((source) => typeof source?.label === "string" && typeof source?.href === "string" && source.href.startsWith("/"))) return false;
  if (/\bNaN\b|undefined|\[object/.test(answer)) return false;
  return findPersonNameHints(answer).length === 0;
}

/** Jawaban aturan lebih dahulu; adaptor LLM hanya dicoba bila dinyalakan eksplisit dan hasilnya wajib bersumber. */
export async function answerWithOptionalAdapter(
  question: string,
  input: BriefingInput,
  options: { env?: Record<string, string | undefined>; adapter?: AskAdapter | null } = {}
): Promise<AskResult> {
  const rule = answerQuestion(question, input);
  if (rule.ok) return rule;
  const enabled = options.env?.MDIS_ASK_LLM === "on";
  if (!enabled || !options.adapter || rule.note) return rule;
  try {
    const result = await options.adapter.answer(question.trim(), input);
    if (!adapterAnswerIsValid(result)) return rule;
    return { ok: true, templateId: "adaptor_llm", answer: result.answer.trim(), sources: result.sources, suggestions: [] };
  } catch {
    return rule;
  }
}
