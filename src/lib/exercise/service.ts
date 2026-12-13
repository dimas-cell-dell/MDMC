/** N22-3 - tampilan latihan (tanpa membocorkan kunci jawaban) dan pembuatan laporan pascalatihan. */
import type { MdisDb } from "@/db";
import {
  buildExerciseScript,
  scoreExercise,
  type ExerciseOption,
  type ExerciseScript,
  type Scorecard,
} from "@/lib/engines/exercise";
import { DOC_WATERMARK, generateDraftDocx, generateDraftPdf, type DocFormat, type DraftDocumentModel } from "@/lib/docs/generator";
import { computeFingerprint } from "@/lib/world/fingerprint";
import type { ExerciseRow, StoredDecision } from "./store";

export interface PublicOption {
  id: string;
  label: string;
  correct?: boolean;
  violation?: string | null;
}

export interface ExerciseView {
  exercise: ExerciseRow;
  scenarioName: string;
  clockMinute: number;
  injects: Array<{ index: number; atMinute: number; title: string; body: string; kind: string; prompt: string; ruleDecision: string; options: PublicOption[] }>;
  decisions: StoredDecision[];
  totalInjects: number;
  scorecard: Scorecard | null;
}

export function scriptOf(exercise: ExerciseRow): ExerciseScript | null {
  return buildExerciseScript(exercise.seed, exercise.scenarioId, exercise.variation);
}

function publicOption(option: ExerciseOption, reveal: boolean): PublicOption {
  return reveal ? { id: option.id, label: option.label, correct: option.correct, violation: option.violation } : { id: option.id, label: option.label };
}

export function buildView(exercise: ExerciseRow, decisions: StoredDecision[]): ExerciseView | null {
  const script = scriptOf(exercise);
  if (!script) return null;
  const finished = exercise.status === "selesai";
  const visible = script.injects.filter((inject) => finished || inject.index <= exercise.currentIndex);
  return {
    exercise,
    scenarioName: script.scenarioName,
    clockMinute: script.injects[Math.min(exercise.currentIndex, script.injects.length - 1)].atMinute,
    injects: visible.map((inject) => ({
      index: inject.index,
      atMinute: inject.atMinute,
      title: inject.title,
      body: inject.body,
      kind: inject.kind,
      prompt: inject.prompt,
      ruleDecision: inject.ruleDecision,
      options: inject.options.map((option) => publicOption(option, finished)),
    })),
    decisions,
    totalInjects: script.injects.length,
    scorecard: finished ? scoreExercise(script, decisions) : null,
  };
}

const KIND_LABEL: Record<string, string> = {
  kelas_respons: "Kelas Respons (usulan internal)",
  jalur_komunikasi: "Jalur komunikasi",
  penempatan_poskor: "Penempatan Poskor/Posyan",
  qrd: "Penyusunan QRD",
};

export async function renderExerciseReport(
  sim: MdisDb,
  exercise: ExerciseRow,
  decisions: StoredDecision[],
  format: DocFormat
): Promise<{ buffer: Uint8Array; mimeType: string; filename: string; watermark: string } | null> {
  const script = scriptOf(exercise);
  if (!script) return null;
  const card = scoreExercise(script, decisions);
  const fp = await computeFingerprint(sim);
  const byInject = new Map(decisions.map((d) => [d.injectIndex, d] as const));
  const model: DraftDocumentModel = {
    docKind: "latihan",
    documentTitle: `Laporan Pascalatihan Tabletop: ${script.scenarioName}`,
    documentNumber: `Nomor: ${exercise.id} (${DOC_WATERMARK})`,
    subtitle: `Variasi ${script.variation}, seed ${script.seed}`,
    watermark: DOC_WATERMARK,
    internalLabel: "Internal MDMC (usulan)",
    worldTime: exercise.updatedWorldTime,
    hhmm: exercise.updatedWorldTime.slice(11, 16),
    seed: fp.seed,
    fingerprintShort: fp.fingerprint.slice(0, 16),
    ruleBasisSummary: "Belum ada aturan yang disahkan — keputusan ini bersifat demo",
    sections: [
      {
        heading: "1. Lembar penilaian",
        table: {
          headers: ["Dimensi", "Nilai (0-100)", "Bobot"],
          rows: [
            ["Ketepatan keputusan", String(card.accuracy), "30%"],
            ["Ketepatan jalur komunikasi", String(card.communication), "25%"],
            ["Kepatuhan larangan instruksi/aturan", String(card.compliance), "20%"],
            ["Kecepatan (diputuskan sebelum inject berikutnya)", String(card.speed), "15%"],
            ["Penggunaan dasar aturan", String(card.ruleUse), "10%"],
            ["Skor akhir", String(card.score), "100%"],
          ],
        },
      },
      {
        heading: "2. Jalur keputusan",
        table: {
          headers: ["Inject", "Menit latihan", "Jenis", "Pilihan", "Hasil"],
          rows: script.injects.map((inject) => {
            const decision = byInject.get(inject.index);
            const option = decision ? inject.options.find((o) => o.id === decision.optionId) : undefined;
            const result = !option ? "Tidak diputuskan" : option.violation ? "Pelanggaran aturan" : option.correct ? "Tepat" : "Kurang tepat";
            return [`${inject.index + 1}. ${inject.title}`, String(inject.atMinute), KIND_LABEL[inject.kind] ?? inject.kind, option?.label ?? "-", result];
          }),
        },
      },
      {
        heading: "3. Catatan",
        bullets: [
          `Pelanggaran aturan: ${card.violations}.`,
          "Seluruh angka skenario berlabel SIMULASI. Kunci jawaban Kelas Respons adalah kunci latihan (usulan internal), bukan status resmi BMKG/BNPB/BPBD.",
          "Latihan tidak mengubah dunia simulasi utama maupun data Live.",
        ],
      },
    ],
    signatoryTitle: "Fasilitator Latihan MDMC",
    signatoryUnit: "MDMC",
    signatoryNote: `${DOC_WATERMARK} - Tanpa nama orang nyata.`,
  };
  const safe = exercise.id.replace(/[^a-zA-Z0-9_-]/g, "_");
  if (format === "pdf") return { buffer: await generateDraftPdf(model), mimeType: "application/pdf", filename: `latihan-${safe}.pdf`, watermark: model.watermark };
  return {
    buffer: await generateDraftDocx(model),
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    filename: `latihan-${safe}.docx`,
    watermark: model.watermark,
  };
}