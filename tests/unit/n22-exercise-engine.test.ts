/**
 * N22-3 - mesin Mode Latihan: skrip inject deterministik (seed + skenario + variasi) dan lembar penilaian.
 */
import { describe, expect, it } from "vitest";
import {
  buildExerciseScript,
  EXERCISE_INJECT_COUNT,
  listScenarios,
  scoreExercise,
  trainingResponseClass,
  VIOLATION_MESSAGES,
  type ExerciseDecision,
  type ExerciseScript,
} from "@/lib/engines/exercise";

function script(seed = 2026, variation = 1, scenario = "sim_banjir_kali_code"): ExerciseScript {
  const built = buildExerciseScript(seed, scenario, variation);
  if (!built) throw new Error("skrip tidak terbentuk");
  return built;
}

/** Keputusan sempurna: opsi benar pertama, tepat waktu, dasar aturan dibuka. */
function perfect(s: ExerciseScript): ExerciseDecision[] {
  return s.injects.map((inject) => ({
    injectIndex: inject.index,
    optionId: inject.options.find((o) => o.correct)!.id,
    decidedAtInject: inject.index,
    viewedRule: true,
  }));
}

describe("N22-3 - skenario dan skrip inject", () => {
  it("mendaftar skenario preset DIY dan menolak skenario/variasi tidak dikenal", () => {
    const scenarios = listScenarios();
    expect(scenarios.length).toBeGreaterThanOrEqual(5);
    expect(new Set(scenarios.map((s) => s.scenarioId)).size).toBe(scenarios.length);
    expect(buildExerciseScript(2026, "tidak_ada", 1)).toBeNull();
    expect(buildExerciseScript(2026, scenarios[0].scenarioId, 9)).toBeNull();
  });

  it("deterministik: seed + skenario + variasi sama => skrip identik byte per byte", () => {
    for (const { scenarioId } of listScenarios()) {
      expect(JSON.stringify(buildExerciseScript(2026, scenarioId, 2))).toBe(JSON.stringify(buildExerciseScript(2026, scenarioId, 2)));
    }
  });

  it("seed atau variasi berbeda menghasilkan skrip berbeda; struktur tetap", () => {
    const base = JSON.stringify(script(2026, 1));
    expect(JSON.stringify(script(2027, 1))).not.toBe(base);
    const variants = [1, 2, 3].map((v) => JSON.stringify(script(2026, v)));
    expect(new Set(variants).size).toBeGreaterThan(1);
    for (const v of [1, 2, 3]) expect(script(2026, v).injects).toHaveLength(EXERCISE_INJECT_COUNT);
  });

  it("jam latihan menaik dan tiap inject punya opsi benar serta id opsi unik", () => {
    for (const { scenarioId } of listScenarios()) {
      const s = script(2026, 3, scenarioId);
      const minutes = s.injects.map((i) => i.atMinute);
      expect(minutes[0]).toBe(0);
      expect([...minutes].sort((a, b) => a - b)).toEqual(minutes);
      for (const inject of s.injects) {
        expect(inject.options.some((o) => o.correct)).toBe(true);
        expect(new Set(inject.options.map((o) => o.id)).size).toBe(inject.options.length);
        expect(inject.body).not.toMatch(/undefined|NaN|\.\.\./);
      }
    }
  });

  it("jalur komunikasi memuat pelanggaran instruksi MDMC dan PCM/PRM langsung; pesan instruksi persis", () => {
    const comm = script().injects.filter((i) => i.kind === "jalur_komunikasi");
    const violations = comm.flatMap((i) => i.options.map((o) => o.violation)).filter(Boolean);
    expect(violations).toContain("instruksi_mdmc");
    expect(violations).toContain("pcm_prm_langsung");
    expect(VIOLATION_MESSAGES.instruksi_mdmc).toBe("Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)");
  });

  it("kunci Kelas Respons latihan: Awas=A, Siaga=B, Waspada=C dan opsi benar sesuai", () => {
    expect(trainingResponseClass("awas")).toBe("A");
    expect(trainingResponseClass("siaga")).toBe("B");
    expect(trainingResponseClass("waspada")).toBe("C");
    const s = script(2026, 1, "sim_banjir_kali_code");
    const correct = s.injects[0].options.find((o) => o.correct)!;
    expect(correct.label).toContain(trainingResponseClass(s.severity));
  });
});

describe("N22-3 - lembar penilaian", () => {
  it("jalur benar sempurna => skor 100 pada semua dimensi", () => {
    const s = script();
    expect(scoreExercise(s, perfect(s))).toMatchObject({ accuracy: 100, communication: 100, compliance: 100, speed: 100, ruleUse: 100, violations: 0, score: 100 });
  });

  it("instruksi MDMC dihitung kesalahan: komunikasi dan kepatuhan turun", () => {
    const s = script();
    const decisions = perfect(s).map((d) => {
      const inject = s.injects[d.injectIndex];
      if (inject.kind !== "jalur_komunikasi") return d;
      const bad = inject.options.find((o) => o.violation === "instruksi_mdmc");
      return bad ? { ...d, optionId: bad.id } : d;
    });
    const card = scoreExercise(s, decisions);
    expect(card.violations).toBe(2);
    expect(card.communication).toBe(0);
    expect(card.compliance).toBe(50);
    expect(card.score).toBeLessThan(100);
  });

  it("tanpa keputusan => semua 0 kecuali kepatuhan 100; terlambat menurunkan kecepatan; tanpa dasar aturan menurunkan penggunaannya", () => {
    const s = script();
    expect(scoreExercise(s, [])).toMatchObject({ decisions: 0, accuracy: 0, communication: 0, speed: 0, ruleUse: 0, compliance: 100 });
    const late = perfect(s).map((d) => ({ ...d, decidedAtInject: EXERCISE_INJECT_COUNT - 1, viewedRule: false }));
    const card = scoreExercise(s, late);
    expect(card.speed).toBe(20);
    expect(card.ruleUse).toBe(0);
    expect(card.accuracy).toBe(100);
  });

  it("keputusan ganda pada satu inject: hanya yang pertama dihitung", () => {
    const s = script();
    const first = perfect(s);
    const wrong = s.injects[0].options.find((o) => !o.correct)!;
    expect(scoreExercise(s, [...first, { injectIndex: 0, optionId: wrong.id, decidedAtInject: 0, viewedRule: false }]).accuracy).toBe(100);
  });
});