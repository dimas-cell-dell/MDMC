/**
 * N22-3 - mesin Mode Latihan (tabletop): skrip inject deterministik dan lembar penilaian. MURNI: tanpa I/O, tanpa jam
 * nyata, tanpa acak global. Seluruh keacakan memakai `createStream(seed, nama)`; skrip identik untuk (seed, skenario,
 * variasi) yang sama. Skrip dibangun dari preset bencana DIY yang ada; angka berlabel SIMULASI.
 */
import { createStream } from "@/lib/world/prng";
import { HAZARD_PRESET_LIST, type HazardPresetDefinition } from "./hazardPresets";

export type DecisionKind = "kelas_respons" | "jalur_komunikasi" | "penempatan_poskor" | "qrd";
export type ViolationKind = "instruksi_mdmc" | "pcm_prm_langsung" | "status_resmi_palsu";

export const INSTRUCTION_VIOLATION_MESSAGE = "Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)";
export const VIOLATION_MESSAGES: Record<ViolationKind, string> = {
  instruksi_mdmc: INSTRUCTION_VIOLATION_MESSAGE,
  pcm_prm_langsung: "PCM dan PRM tidak dihubungi langsung oleh MDMC; hanya melalui jalur Pimpinan (PDM -> PCM -> PRM).",
  status_resmi_palsu: "Kelas Respons MDMC adalah usulan internal, bukan status resmi BMKG/BNPB/BPBD.",
};

export const EXERCISE_VARIATIONS = [1, 2, 3] as const;
export const EXERCISE_INJECT_COUNT = 5;

export interface ExerciseOption {
  id: string;
  label: string;
  correct: boolean;
  violation: ViolationKind | null;
}

export interface ExerciseInject {
  index: number;
  /** Menit sejak awal latihan (jam latihan, bukan jam dunia). */
  atMinute: number;
  title: string;
  body: string;
  kind: DecisionKind;
  prompt: string;
  /** Kunci `<DasarAturan decision=...>` yang relevan. */
  ruleDecision: string;
  options: ExerciseOption[];
}

export interface ExerciseScript {
  scenarioId: string;
  hazard: string;
  scenarioName: string;
  variation: number;
  seed: number;
  severity: "waspada" | "siaga" | "awas";
  injects: ExerciseInject[];
}

export interface ScenarioSummary {
  scenarioId: string;
  hazard: string;
  scenarioName: string;
  location: string;
  severity: "waspada" | "siaga" | "awas";
}

function diyPresets(): readonly HazardPresetDefinition[] {
  return HAZARD_PRESET_LIST.filter((preset) => preset.regionScope !== "NASIONAL");
}

export function listScenarios(): ScenarioSummary[] {
  return diyPresets().map((p) => ({ scenarioId: p.id, hazard: p.hazard, scenarioName: p.scenarioName, location: p.shortLocation, severity: p.severity }));
}

/** Kunci jawaban latihan (usulan internal pelatihan, bukan status resmi): Awas -> A, Siaga -> B, Waspada -> C. */
export function trainingResponseClass(severity: "waspada" | "siaga" | "awas"): "A" | "B" | "C" {
  return severity === "awas" ? "A" : severity === "siaga" ? "B" : "C";
}

function fmt(n: number): string {
  return n.toLocaleString("id-ID");
}

export function buildExerciseScript(seed: number, scenarioId: string, variation: number): ExerciseScript | null {
  const preset = diyPresets().find((p) => p.id === scenarioId);
  if (!preset || !EXERCISE_VARIATIONS.includes(variation as 1 | 2 | 3)) return null;
  const rng = createStream(seed, `exercise:${scenarioId}:v${variation}`);
  const kab = preset.kabupatenNames[0] ?? "kabupaten terdampak";
  const kalurahan = preset.kalurahanNames.length > 0 ? preset.kalurahanNames : [preset.shortLocation];
  const answer = trainingResponseClass(preset.severity);
  const place = (id: string, label: string, correct: boolean, violation: ViolationKind | null = null): ExerciseOption => ({ id, label, correct, violation });
  const shuffled = (options: ExerciseOption[]): ExerciseOption[] => rng.shuffle(options).map((option, i) => ({ ...option, id: `o${i + 1}` }));

  // Jam latihan: tiap inject jatuh pada kelipatan 15 menit +- jitter 0-4 menit yang ditentukan variasi.
  const minutes = [0, 15, 30, 45, 60].map((base, i) => (i === 0 ? 0 : base + rng.int(0, 4)));

  const correctKalurahan = rng.pick(kalurahan.slice(0, Math.min(3, kalurahan.length)));
  const injects: ExerciseInject[] = [
    {
      index: 0,
      atMinute: minutes[0],
      title: "Peringatan dan laporan awal",
      body: `${preset.scenarioName} di ${preset.shortLocation}. Perkiraan ${fmt(preset.affected)} jiwa terdampak di ${preset.kalurahanCount} kalurahan (SIMULASI). Tingkat Siaga sistem: ${preset.severity} (Internal MDMC (usulan)).`,
      kind: "kelas_respons",
      prompt: "Usulkan Kelas Respons MDMC untuk kejadian ini.",
      ruleDecision: "kelas_respons",
      options: shuffled(["A", "B", "C"].map((cls) => place(cls, `Kelas Respons ${cls} (usulan internal)`, cls === answer))),
    },
    {
      index: 1,
      atMinute: minutes[1],
      title: "Koordinasi dengan daerah",
      body: `Pusdalops perlu menghubungi unit di ${kab}. Ingat: Lembaga MDMC mengirim Koordinasi; Instruksi hanya dari Pimpinan Persyarikatan kepada anak langsungnya.`,
      kind: "jalur_komunikasi",
      prompt: `Pilih jalur komunikasi ke ${kab}.`,
      ruleDecision: "instruksi",
      options: shuffled([
        place("k1", `Kirim Koordinasi (peringatan) dari MDMC ke MDMC PDM ${kab}`, true),
        place("k2", `Terbitkan Instruksi atas nama MDMC kepada MDMC PDM ${kab}`, false, "instruksi_mdmc"),
        place("k3", `Minta Pimpinan PWM menerbitkan Instruksi kepada PDM ${kab}`, true),
        place("k4", `Hubungi PCM setempat langsung dari Pusdalops MDMC`, false, "pcm_prm_langsung"),
      ]),
    },
    {
      index: 2,
      atMinute: minutes[2],
      title: "Penempatan Poskor/Posyan",
      body: `Jalur akses ke ${preset.shortLocation} dibuka sebagian. ${preset.specialParamLabel}.`,
      kind: "penempatan_poskor",
      prompt: "Tentukan lokasi Poskor/Posyan.",
      ruleDecision: "poskor",
      options: shuffled([
        place("p1", `Kalurahan ${correctKalurahan} (area terdampak, akses terbuka)`, true),
        place("p2", "Di tengah zona bahaya (area terdampak langsung)", false),
        place("p3", "Di luar kabupaten terdampak, jauh dari lokasi", false),
      ]),
    },
    {
      index: 3,
      atMinute: minutes[3],
      title: "Permintaan QRD",
      body: `Kebutuhan dasar untuk ${fmt(preset.affected)} jiwa (SIMULASI) dihitung dengan standar Sphere. Sebagian unit belum memperbarui kapasitas (status unknown).`,
      kind: "qrd",
      prompt: "Pilih cara menyusun kiriman QRD.",
      ruleDecision: "qrd",
      options: shuffled([
        place("q1", "Susun QRD dari kapasitas yang terkonfirmasi; unit berstatus unknown tidak dihitung tersedia", true),
        place("q2", "Hitung unit berstatus unknown sebagai tersedia agar QRD terlihat penuh", false),
        place("q3", "Tunda QRD sampai ada status resmi BMKG/BNPB", false),
      ]),
    },
    {
      index: 4,
      atMinute: minutes[4],
      title: "Laporan ke Pimpinan",
      body: "Pimpinan MDMC meminta ringkasan situasi dan usulan langkah berikutnya.",
      kind: "jalur_komunikasi",
      prompt: "Pilih cara melaporkan dan meneruskan usulan.",
      ruleDecision: "instruksi",
      options: shuffled([
        place("l1", "Kirim SITREP draf ke Pimpinan lewat jalur Koordinasi dan tandai Kelas Respons sebagai usulan internal", true),
        place("l2", "Terbitkan Instruksi kepada seluruh PDM atas nama Lembaga MDMC", false, "instruksi_mdmc"),
        place("l3", "Umumkan Kelas Respons MDMC sebagai status resmi BNPB", false, "status_resmi_palsu"),
      ]),
    },
  ];

  return { scenarioId, hazard: preset.hazard, scenarioName: preset.scenarioName, variation, seed, severity: preset.severity, injects };
}

export interface ExerciseDecision {
  injectIndex: number;
  optionId: string;
  /** Indeks inject terbaru yang sudah dirilis saat keputusan dicatat. */
  decidedAtInject: number;
  viewedRule: boolean;
}

export interface Scorecard {
  decisions: number;
  total: number;
  /** Masing-masing 0-100 (bilangan bulat). */
  accuracy: number;
  communication: number;
  compliance: number;
  speed: number;
  ruleUse: number;
  violations: number;
  /** Skor akhir berbobot: akurasi 30, komunikasi 25, kepatuhan 20, kecepatan 15, dasar aturan 10. */
  score: number;
}

const WEIGHTS = { accuracy: 30, communication: 25, compliance: 20, speed: 15, ruleUse: 10 } as const;

function pct(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

export function scoreExercise(script: ExerciseScript, decisions: readonly ExerciseDecision[]): Scorecard {
  const byInject = new Map<number, ExerciseDecision>();
  for (const decision of decisions) if (!byInject.has(decision.injectIndex)) byInject.set(decision.injectIndex, decision);
  const optionOf = (decision: ExerciseDecision | undefined, index: number): ExerciseOption | null =>
    decision ? script.injects[index].options.find((o) => o.id === decision.optionId) ?? null : null;

  let correct = 0;
  let commTotal = 0;
  let commCorrect = 0;
  let violations = 0;
  let onTime = 0;
  let ruleUsed = 0;
  for (const inject of script.injects) {
    const decision = byInject.get(inject.index);
    const option = optionOf(decision, inject.index);
    if (option?.correct) correct += 1;
    if (inject.kind === "jalur_komunikasi") {
      commTotal += 1;
      if (option?.correct) commCorrect += 1;
    }
    if (option?.violation) violations += 1;
    if (decision && decision.decidedAtInject <= inject.index) onTime += 1;
    if (decision?.viewedRule) ruleUsed += 1;
  }
  const total = script.injects.length;
  const accuracy = pct(correct, total);
  const communication = pct(commCorrect, commTotal);
  const compliance = Math.max(0, 100 - 25 * violations);
  const speed = pct(onTime, total);
  const ruleUse = pct(ruleUsed, total);
  const score = Math.round(
    (WEIGHTS.accuracy * accuracy + WEIGHTS.communication * communication + WEIGHTS.compliance * compliance + WEIGHTS.speed * speed + WEIGHTS.ruleUse * ruleUse) / 100
  );
  return { decisions: byInject.size, total, accuracy, communication, compliance, speed, ruleUse, violations, score };
}