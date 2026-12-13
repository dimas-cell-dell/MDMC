/**
 * N25-8 - lint bahasa Koordinasi (bukan Instruksi), templat pesan, kalkulator kebutuhan, dan penolakan Instruksi.
 */
import { describe, expect, it } from "vitest";
import { generateIncidentActionCards, sortActionCards } from "@/lib/live/actions/actionEngine";
import type { ActionIncidentInput } from "@/lib/live/actions/actionEngine";
import {
  BANNED_INSTRUCTION_PATTERNS,
  isForbiddenCounterpart,
  isInstructionCommand,
  lintActionCard,
  lintActionText,
  startsWithBaseVerb,
} from "@/lib/live/actions/languageLint";
import { buildDraftMessage, formatRange } from "@/lib/live/actions/messageTemplates";
import { computeBasicNeeds, computeVulnerableGroups } from "@/lib/live/actions/needsCalculator";
import {
  SPHERE_PERSONS_PER_LATRINE,
  SPHERE_SHELTER_SQM_PER_PERSON,
  SPHERE_WATER_LITERS_PER_PERSON_PER_DAY,
} from "@/lib/engines/sphereStandards";
import { INSTRUCTION_REFUSAL_MESSAGE } from "@/lib/live/actions/actionTypes";
import { FIXTURE_NOW_MS, makeAssessment } from "./helpers/impactFixture";

describe("N25-8 lint bahasa", () => {
  it("menolak kata instruksi/perintah, menerima bahasa Koordinasi", () => {
    for (const bad of [
      "Instruksikan BPBD untuk mengirim tim",
      "Perintahkan relawan bergerak",
      "Kami memerintahkan unit siaga",
      "Wajib dilaksanakan oleh PDM setempat",
      "Instruksi kepada PDM",
    ]) {
      expect(lintActionText(bad, "text").length, bad).toBeGreaterThan(0);
    }
    for (const good of [
      "Mohon informasi jumlah pengungsi terkini.",
      "Kami menawarkan asistensi relawan bila diperlukan.",
      "Kami sampaikan peringatan dini untuk wilayah hilir. Ini bukan Instruksi.",
    ]) {
      expect(lintActionText(good, "text"), good).toEqual([]);
    }
    expect(BANNED_INSTRUCTION_PATTERNS.length).toBeGreaterThanOrEqual(5);
  });

  it("headline: kata kerja dasar di awal dan <= 140 karakter; draf <= 1500; tanpa nomor telepon/surel", () => {
    expect(startsWithBaseVerb("Verifikasi banjir di Kabupaten X ke BPBD")).toBe(true);
    expect(startsWithBaseVerb("Banjir di Kabupaten X perlu verifikasi")).toBe(false);
    expect(lintActionText("Verifikasi ".concat("x".repeat(140)), "headline").join(" ")).toMatch(/140/);
    expect(lintActionText("a".repeat(1501), "draft").join(" ")).toMatch(/1500/);
    const phone = ["0812", "3456", "7890"].join("");
    expect(lintActionText(`Hubungi ${phone} segera`, "draft").join(" ")).toMatch(/kontak/i);
    expect(lintActionText("Kirim ke contoh@contoh.test", "draft").join(" ")).toMatch(/kontak/i);
  });

  it("rekanan PCM/PRM dilarang; permintaan instruksi dikenali; pesan penolakan baku", () => {
    expect(isForbiddenCounterpart("Pimpinan Cabang Muhammadiyah (PCM) X")).toBe(true);
    expect(isForbiddenCounterpart("PRM Desa X")).toBe(true);
    expect(isForbiddenCounterpart("Pimpinan Daerah Muhammadiyah (PDM) Kabupaten X")).toBe(false);
    expect(isForbiddenCounterpart("BPBD Kabupaten X")).toBe(false);
    expect(isInstructionCommand("terbitkan_instruksi")).toBe(true);
    expect(isInstructionCommand("perintah")).toBe(true);
    expect(isInstructionCommand("selesai")).toBe(false);
    expect(INSTRUCTION_REFUSAL_MESSAGE).toBe("Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)");
  });

  it("templat draf: sopan, Koordinasi, <= 1500, menyebut bahwa ini bukan Instruksi dan belum resmi", () => {
    const draft = buildDraftMessage({
      kind: "permintaan_data",
      counterpart: "BPBD Kabupaten Uji",
      incidentLabel: "banjir di Kabupaten Uji",
      lines: ["Mohon informasi jumlah KK dan jiwa terdampak.", "Mohon informasi jumlah pengungsi."],
    });
    expect(draft.length).toBeLessThanOrEqual(1500);
    expect(draft).toContain("Yth. BPBD Kabupaten Uji");
    expect(draft).toMatch(/bukan Instruksi/);
    expect(lintActionText(draft, "draft")).toEqual([]);
    const offer = buildDraftMessage({ kind: "tawaran_asistensi", counterpart: "BPBD Kabupaten Uji", incidentLabel: "banjir", lines: ["Asistensi relawan."] });
    expect(offer).toContain("kami menawarkan");
  });

  it("formatRange: pemisah ribuan titik, rentang, tanpa NaN", () => {
    expect(formatRange(1500, 1500)).toBe("1.500");
    expect(formatRange(1500, 1800)).toBe("1.500–1.800");
    expect(formatRange(0, 0)).toBe("0");
    expect(() => formatRange(Number.NaN, 1)).toThrow();
  });
});

describe("N25-8 kalkulator kebutuhan dasar", () => {
  it("tiga standar Sphere BERSUMBER dipakai bersama mesin Simulasi; tenda & makanan ASUMSI", () => {
    const n = computeBasicNeeds({ min: 100, max: 120 });
    const by = Object.fromEntries(n.map((i) => [i.key, i]));
    expect(by.air_bersih!.min).toBe(100 * SPHERE_WATER_LITERS_PER_PERSON_PER_DAY);
    expect(by.air_bersih!.max).toBe(120 * SPHERE_WATER_LITERS_PER_PERSON_PER_DAY);
    expect(by.hunian!.min).toBeCloseTo(100 * SPHERE_SHELTER_SQM_PER_PERSON, 5);
    expect(by.jamban!.min).toBe(Math.ceil(100 / SPHERE_PERSONS_PER_LATRINE));
    expect(by.jamban!.max).toBe(Math.ceil(120 / SPHERE_PERSONS_PER_LATRINE));
    expect(by.air_bersih!.basis).toBe("BERSUMBER");
    expect(by.hunian!.basis).toBe("BERSUMBER");
    expect(by.jamban!.basis).toBe("BERSUMBER");
    expect(by.tenda!.basis).toBe("ASUMSI");
    expect(by.makanan!.basis).toBe("ASUMSI");
    expect(n.filter((i) => i.basis === "BERSUMBER")).toHaveLength(3);
  });

  it("kelompok rentan: empat kelompok berlabel ASUMSI dengan rentang, tanpa nilai negatif", () => {
    const groups = computeVulnerableGroups({ min: 1000, max: 1000 });
    expect(groups.map((g) => g.key).sort()).toEqual(["balita", "disabilitas", "ibuHamil", "lansia"]);
    for (const g of groups) {
      expect(g.basis).toBe("ASUMSI");
      expect(g.min).toBeGreaterThanOrEqual(0);
      expect(g.max).toBeGreaterThanOrEqual(g.min);
    }
  });

  it("masukan tidak sah ditolak (tidak mengembalikan NaN)", () => {
    expect(() => computeBasicNeeds({ min: Number.NaN, max: 1 })).toThrow();
    expect(() => computeBasicNeeds({ min: 5, max: 1 })).toThrow();
  });
});

describe("N25-8 lint pada seluruh keluaran mesin", () => {
  const inputs: ActionIncidentInput[] = [
    {
      id: "a", hazard: "banjir", title: "Banjir A", provinceName: "Provinsi A", kabupatenNames: ["Kabupaten A"], trustTier: "TIER_3_PERLU_VERIFIKASI", mediaOnly: true,
      summary: "Jalan putus dan desa terisolir.",
      impact: makeAssessment("a", { kkTerdampak: { min: 300 }, jiwaTerdampak: { min: 1200 }, mengungsiKk: { min: 100 }, mengungsiJiwa: { min: 350, max: 450, basis: "TURUNAN" }, meninggal: { min: 2 }, rtTerdampak: { min: 20, phase: "SURUT" } }, { completeness: 0.3 }),
    },
    {
      id: "b", hazard: "longsor", title: "Longsor B", kabupatenNames: [], trustTier: "TIER_1_OTORITAS", mediaOnly: false,
      impact: makeAssessment("b", { jiwaTerdampak: { min: 6000, basis: "RESMI" }, hilang: { min: 5, basis: "RESMI" } }),
    },
    { id: "c", hazard: "gempa", title: "Gempa C", kabupatenNames: ["Kabupaten C"], mediaOnly: true },
  ];

  it("semua headline berawal kata kerja dasar, <= 140, draf <= 1500, tanpa kata Instruksi, tanpa rekanan PCM/PRM", () => {
    let total = 0;
    for (const input of inputs) {
      for (const card of sortActionCards(generateIncidentActionCards({ incident: input, nowMs: FIXTURE_NOW_MS }))) {
        total += 1;
        expect(lintActionCard(card), `${input.id}/${card.basis.ruleId}: ${card.headline}`).toEqual([]);
      }
    }
    expect(total).toBeGreaterThan(10);
  });

  it("rekanan tanpa kabupaten jatuh ke provinsi atau 'BPBD setempat' (tidak ada rekanan kosong)", () => {
    const list = generateIncidentActionCards({ incident: inputs[1]!, nowMs: FIXTURE_NOW_MS });
    for (const c of list) if (c.who.counterpart !== undefined) expect(c.who.counterpart.trim().length).toBeGreaterThan(3);
  });
});
