/**
 * N25-9 - model tampilan Panel Penilaian Dampak dan ringkasan tiga kalimat (murni; tanpa DOM). Memastikan angka tampil
 * apa adanya (rentang, puncak -> sekarang, satuan), basis berlabel teks (bukan hanya warna), dan kosong => pesan jujur.
 */
import { describe, expect, it } from "vitest";
import {
  BASIS_META,
  buildImpactRows,
  formatAsOfShort,
  liveImpactHeadline,
  officialColumnNote,
  PHASE_META,
} from "@/lib/live/impact/impactView";
import { buildActionSummary } from "@/lib/live/actions/summaryText";
import { generateIncidentActionCards } from "@/lib/live/actions/actionEngine";
import { lintActionText } from "@/lib/live/actions/languageLint";
import { makeAssessment, FIXTURE_NOW_MS } from "./helpers/impactFixture";
import type { ImpactAssessment } from "@/lib/live/impact/impactTypes";

function jaksel(): ImpactAssessment {
  const a = makeAssessment("j", {
    rtTerdampak: { min: 28, basis: "DILAPORKAN", phase: "SURUT", confidence: 0.62 },
    tinggiAirCm: { min: 108, basis: "DILAPORKAN", phase: "PUNCAK", confidence: 0.55 },
    jiwaTerdampak: { min: 140, basis: "DILAPORKAN", confidence: 0.5 },
    kkTerdampak: { min: 1100, max: 1450, basis: "TURUNAN", confidence: 0.28 },
  });
  a.peaks = { rtTerdampak: { ...a.fields.rtTerdampak!, min: 32, max: 32, phase: "PUNCAK" } };
  a.fields.kkTerdampak!.assumption = "32 RT x KK/RT (median kota, ASUMSI)";
  a.fields.kkTerdampak!.derivedFrom = ["rtTerdampak"];
  a.conflicts = [{ field: "jiwaTerdampak", values: [{ min: 140, max: 140, basis: "DILAPORKAN", sourceName: "A" }, { min: 90, max: 90, basis: "DILAPORKAN", sourceName: "B" }], note: "Angka berbeda antar-sumber" }];
  return a;
}

describe("N25-9 baris Panel Penilaian Dampak", () => {
  const rows = buildImpactRows(jaksel());
  const by = (f: string) => rows.find((r) => r.field === f)!;

  it("nilai, satuan, dan puncak -> sekarang tampil persis", () => {
    expect(by("tinggiAirCm").valueText).toBe("108 cm");
    expect(by("rtTerdampak").valueText).toBe("28 RT");
    expect(by("rtTerdampak").peakText).toBe("32 RT → 28 RT");
    expect(by("kkTerdampak").valueText).toBe("1.100–1.450 KK");
    expect(by("tinggiAirCm").peakText).toBeNull();
  });

  it("chip basis berteks dan gaya berbeda; label asli RESMI/DILAPORKAN/TURUNAN/MODEL", () => {
    expect(by("tinggiAirCm").basisLabel).toBe("DILAPORKAN");
    expect(by("kkTerdampak").basisLabel).toBe("TURUNAN");
    const classes = new Set(Object.values(BASIS_META).map((m) => m.className));
    expect(classes.size).toBe(Object.keys(BASIS_META).length);
    for (const m of Object.values(BASIS_META)) {
      // gaya bukan palet Tingkat Siaga (hijau terang/kuning/oranye/merah)
      expect(m.className).not.toMatch(/yellow|orange|amber|red-|rose-|lime/);
    }
  });

  it("keyakinan persen, fase berteks, turunan memuat rumus dan asumsi", () => {
    expect(by("rtTerdampak").confidencePct).toBe(62);
    expect(by("rtTerdampak").phaseText).toContain("Surut");
    expect(by("tinggiAirCm").phaseText).toContain("Puncak");
    expect(PHASE_META.SURUT.icon.length).toBeGreaterThan(0);
    expect(by("kkTerdampak").derivation).toContain("32 RT x KK/RT");
    expect(by("kkTerdampak").derivation).toContain("RT terdampak");
    expect(by("jiwaTerdampak").derivation).toBeNull();
  });

  it("konflik antar-sumber ditandai pada bidangnya", () => {
    expect(by("jiwaTerdampak").conflictNote).toContain("berbeda");
    expect(by("rtTerdampak").conflictNote).toBeNull();
  });

  it("asOf pendek WIB: 'per 13 Des 13.20 WIB' dari UTC", () => {
    expect(formatAsOfShort("2026-12-13T06:20:00.000Z")).toBe("per 13 Des 13.20 WIB");
    expect(formatAsOfShort("bukan-tanggal")).toBe("waktu tidak diketahui");
  });

  it("kolom Status Resmi terpisah selalu kosong dengan catatan (tidak disalin dari penilaian internal)", () => {
    expect(officialColumnNote()).toMatch(/Tidak ada Status Resmi/);
  });

  it("tanpa angka -> tidak ada baris; headline 'Belum ada angka dampak' (bukan 0)", () => {
    const empty = makeAssessment("e", {});
    expect(buildImpactRows(empty)).toEqual([]);
    const h = liveImpactHeadline({ mode: "live", impactAssessment: empty, affected: 0, displaced: 0 });
    expect(h.text).toBe("Belum ada angka dampak");
    expect(h.hasNumber).toBe(false);
    expect(liveImpactHeadline({ mode: "live", affected: 0, displaced: 0 }).text).toBe("Belum ada angka dampak");
    // Estimasi model lama (tanpa penilaian) tetap tampil, berlabel model.
    const model = liveImpactHeadline({ mode: "live", affected: 3200, displaced: 480, estimationLabel: "Potensi Paparan Indikatif" });
    expect(model.text).toContain("3.200");
    expect(model.text).toContain("Potensi Paparan Indikatif");
    expect(model.basis).toBe("MODEL");
    // Simulasi tidak berubah
    expect(liveImpactHeadline({ mode: "simulation", affected: 1200, displaced: 40 }).text).toContain("1.200");
  });
});

describe("N25-9 ringkasan tiga kalimat dari templat + fakta", () => {
  const input = {
    id: "j", hazard: "banjir", title: "Banjir Jakarta Selatan", provinceName: "DKI Jakarta", kabupatenNames: ["Kota Jakarta Selatan"],
    trustTier: "TIER_3_PERLU_VERIFIKASI" as const, mediaOnly: true, impact: jaksel(),
  };
  const cards = generateIncidentActionCards({ incident: input, nowMs: FIXTURE_NOW_MS });

  it("tepat tiga kalimat: apa yang terjadi, seberapa yakin, langkah pertama; tanpa kata instruksi", () => {
    const s = buildActionSummary({ hazard: "banjir", region: "Kota Jakarta Selatan", assessment: input.impact, cards });
    expect(s.sentences).toHaveLength(3);
    expect(s.sentences[0]).toContain("28 RT");
    expect(s.sentences[1]).toMatch(/yakin|keyakinan/i);
    expect(s.sentences[2]).toContain(cards[0]!.headline);
    expect(lintActionText(s.text, "text")).toEqual([]);
    expect(s.text).not.toMatch(/\b(NaN|undefined|null)\b/);
  });

  it("tanpa angka: kalimat apa/seberapa yakin jujur ('Belum ada angka dampak')", () => {
    const empty = { ...input, impact: makeAssessment("e", {}), mediaOnly: false, trustTier: "TIER_2_TERKONFIRMASI" as const };
    const c = generateIncidentActionCards({ incident: empty, nowMs: FIXTURE_NOW_MS });
    const s = buildActionSummary({ hazard: "banjir", region: "Wilayah X", assessment: empty.impact, cards: c });
    expect(s.sentences[0]).toContain("Belum ada angka dampak");
    expect(s.sentences).toHaveLength(3);
  });

  it("tanpa kartu: kalimat ketiga menyatakan belum ada tindakan, bukan kosong", () => {
    const s = buildActionSummary({ hazard: "banjir", region: "Wilayah X", assessment: input.impact, cards: [] });
    expect(s.sentences[2]).toMatch(/Belum ada langkah/);
  });
});
