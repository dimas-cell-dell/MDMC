import { describe, expect, it } from "vitest";
import {
  NO_IMPACT_LABEL,
  buildImpactAssessment,
  legacyImpactFields,
  mergeImpactAssessments,
  withModelEstimate,
  type ImpactSourceInput,
} from "@/lib/live/impact/impactAssessment";
import { DEFAULT_RATIOS, deriveImpact } from "@/lib/live/impact/impactDerivation";
import { fuseImpact, recencyFactor } from "@/lib/live/impact/impactFusion";
import type { ImpactCandidate, ImpactField, ImpactValue } from "@/lib/live/impact/impactTypes";

const NOW = Date.parse("2026-12-13T06:00:00.000Z");
const T1 = "2026-12-13T03:00:00.000Z";
const T2 = "2026-12-13T05:00:00.000Z";
const opts = (hazard = "banjir") => ({ incidentId: "live_test", hazard, nowMs: NOW, freshWindowHours: 72 });

function media(id: string, text: string, publishedAt = T1): ImpactSourceInput {
  return { sourceId: id, sourceName: `Media ${id}`, tier: "MEDIA", publishedAt, text };
}

function cand(partial: Partial<ImpactCandidate> & Pick<ImpactCandidate, "field" | "min" | "max">): ImpactCandidate {
  return {
    unit: "kk",
    sourceTier: "MEDIA",
    sourceId: "s1",
    sourceName: "S1",
    asOf: T1,
    phase: "TAK_DIKETAHUI",
    scope: null,
    qualifier: "pasti",
    explicitness: 1,
    reliability: 1,
    span: "kutipan",
    ...partial,
  };
}

describe("N25-5 · kasus emas dari §1", () => {
  it("Jakarta Selatan: headline = laporan (140 warga), BUKAN rumus kepadatan generik (≈14.430)", () => {
    const a = buildImpactAssessment(
      [media("a", "Luapan Kali Krukut Rendam Permukiman Cipete Utara, 140 Warga Terdampak. Sempat 32 RT terendam, tinggi genangan maksimal 108 cm di Cipete Utara.")],
      opts()
    );
    expect(a.headline.basis).toBe("DILAPORKAN");
    expect(a.headline.affectedBest).toBe(140);
    expect(a.headline.affectedHigh).toBeLessThan(1000);
    expect(a.headline.affectedBest).not.toBeCloseTo(14430, -3);
    expect(a.fields.tinggiAirCm?.max).toBe(108);
    expect(legacyImpactFields(a).affected).toBe(140);
  });

  it("Jakarta Selatan: RT puncak 32 dan sekarang 28 sama-sama tersimpan (peaks + history)", () => {
    const a = buildImpactAssessment(
      [
        media("a", "Sempat 32 RT terendam di Jakarta Selatan pada puncak banjir.", T1),
        media("a", "Banjir Jakarta Selatan Mulai Surut, Tersisa 28 RT Tergenang", T2),
      ],
      opts()
    );
    expect(a.fields.rtTerdampak?.max).toBe(28);
    expect(a.fields.rtTerdampak?.phase).toBe("SURUT");
    expect(a.peaks?.rtTerdampak?.max).toBe(32);
    expect(a.peaks?.rtTerdampak?.phase).toBe("PUNCAK");
    const histMax = a.history.flatMap((snapshot) => (snapshot.fields.rtTerdampak ? [snapshot.fields.rtTerdampak.max] : []));
    expect(histMax).toEqual(expect.arrayContaining([32, 28]));
  });

  it("Bima: jiwa 422 DILAPORKAN (bukan turunan 116 KK x 4)", () => {
    const a = buildImpactAssessment(
      [media("b", "Kab. Bima: banjir di 4 desa Kecamatan Madapangga; 116 KK / 422 jiwa / 49 rumah terdampak.")],
      opts()
    );
    expect(a.fields.jiwaTerdampak?.basis).toBe("DILAPORKAN");
    expect(a.fields.jiwaTerdampak?.min).toBe(422);
    expect(a.fields.kkTerdampak?.min).toBe(116);
    expect(a.headline.affectedBest).toBe(422);
    // Tidak ada turunan dari laporan: satu-satunya isian turunan adalah laju pengungsian MODEL berlabel.
    expect(Object.values(a.fields).filter((value) => value?.basis === "TURUNAN")).toHaveLength(0);
    expect(a.fields.mengungsiJiwa?.basis).toBe("MODEL");
  });

  it("Dompu: kk 23 dilaporkan; jiwa = TURUNAN rentang 80-104 berlabel asumsi, rantai satu tingkat", () => {
    const a = buildImpactAssessment([media("d", "Kab. Dompu: banjir melanda 3 desa, 23 KK terdampak.")], opts());
    expect(a.fields.kkTerdampak?.basis).toBe("DILAPORKAN");
    const jiwa = a.fields.jiwaTerdampak as ImpactValue;
    expect(jiwa.basis).toBe("TURUNAN");
    expect([jiwa.min, jiwa.max]).toEqual([80, 104]);
    expect(jiwa.assumption).toMatch(/ASUMSI/);
    expect(jiwa.derivedFrom?.[0]).toBe("kkTerdampak");
    expect(jiwa.confidence).toBeLessThanOrEqual(0.5);
    expect(a.headline.basis).toBe("TURUNAN");
    expect(a.headline.affectedBest).toBeNull();
    expect(a.headline.label).toMatch(/Turunan/);
    expect(a.uncalibrated).toBe(true);
  });

  it("insiden tanpa angka: TIDAK_ADA, affected 0, label 'Belum ada angka dampak'", () => {
    const a = buildImpactAssessment([media("n", "Banjir merendam permukiman warga setelah hujan deras.")], opts());
    expect(a.headline.basis).toBe("TIDAK_ADA");
    expect(a.headline.label).toBe(NO_IMPACT_LABEL);
    expect(a.completeness).toBe(0);
    const legacy = legacyImpactFields(a);
    expect([legacy.affected, legacy.affectedLow, legacy.affectedHigh, legacy.displaced]).toEqual([0, 0, 0, 0]);
  });

  it("angka lain tanpa jumlah warga: label jujur, bukan 'Belum ada angka dampak'", () => {
    const a = buildImpactAssessment([media("n", "Banjir Jakarta Selatan, 32 RT Terendam Akibat Luapan Kali.")], opts());
    expect(a.fields.rtTerdampak?.max).toBe(32);
    expect(a.headline.basis).toBe("TIDAK_ADA");
    expect(a.headline.label).toBe("Jumlah warga terdampak belum dilaporkan");
  });
});

describe("N25-5 · aturan fusi (§3.4)", () => {
  const o = { nowMs: NOW, freshWindowHours: 72 };

  it("prioritas: RESMI menang atas media; media yang berbeda > 25% tercatat sebagai pembanding", () => {
    const r = fuseImpact(
      [
        cand({ field: "kkTerdampak", min: 118, max: 118, sourceTier: "RESMI", sourceId: "bnpb", sourceName: "BNPB" }),
        cand({ field: "kkTerdampak", min: 300, max: 300, sourceId: "m1", sourceName: "Media 1" }),
      ],
      o
    );
    expect(r.fields.kkTerdampak?.basis).toBe("RESMI");
    expect(r.fields.kkTerdampak?.min).toBe(118);
    expect(r.conflicts).toHaveLength(1);
    expect(r.conflicts[0].note).toMatch(/bertentangan|pembanding/);
  });

  it("selisih <= 25% tidak dicatat sebagai konflik", () => {
    const r = fuseImpact(
      [cand({ field: "kkTerdampak", min: 100, max: 100, sourceId: "a" }), cand({ field: "kkTerdampak", min: 110, max: 110, sourceId: "b" })],
      o
    );
    expect(r.conflicts).toHaveLength(0);
  });

  it("sumber sama, waktu beda: terbaru = sekarang, puncak disimpan", () => {
    const r = fuseImpact(
      [
        cand({ field: "rtTerdampak", min: 32, max: 32, asOf: T1, unit: "rt" }),
        cand({ field: "rtTerdampak", min: 28, max: 28, asOf: T2, unit: "rt", phase: "SURUT" }),
      ],
      o
    );
    expect(r.fields.rtTerdampak?.max).toBe(28);
    expect(r.peaks.rtTerdampak?.max).toBe(32);
  });

  it("dua sumber setingkat dengan rentang tumpang tindih -> rentang gabungan + konflik", () => {
    const r = fuseImpact(
      [
        cand({ field: "jiwaTerdampak", min: 100, max: 200, sourceId: "a", unit: "jiwa", qualifier: "rentang" }),
        cand({ field: "jiwaTerdampak", min: 150, max: 300, sourceId: "b", unit: "jiwa", qualifier: "rentang" }),
      ],
      o
    );
    expect([r.fields.jiwaTerdampak?.min, r.fields.jiwaTerdampak?.max]).toEqual([100, 300]);
    expect(r.conflicts).toHaveLength(1);
  });

  it("terpisah jauh (> 2x): tidak dirata-ratakan, nilai berprioritas tertinggi + peringatan", () => {
    const r = fuseImpact(
      [
        cand({ field: "jiwaTerdampak", min: 140, max: 140, sourceId: "a", unit: "jiwa", sourceTier: "TERVERIFIKASI" }),
        cand({ field: "jiwaTerdampak", min: 1000, max: 1000, sourceId: "b", unit: "jiwa" }),
      ],
      o
    );
    expect(r.fields.jiwaTerdampak?.min).toBe(140);
    expect(r.fields.jiwaTerdampak?.max).toBe(140);
    expect(r.conflicts[0].note).toMatch(/bertentangan/);
  });

  it("tidak ada penjumlahan lintas-sumber untuk kejadian yang sama", () => {
    const r = fuseImpact(
      [
        cand({ field: "kkTerdampak", min: 116, max: 116, sourceId: "a" }),
        cand({ field: "kkTerdampak", min: 116, max: 116, sourceId: "b" }),
        cand({ field: "kkTerdampak", min: 120, max: 120, sourceId: "c" }),
      ],
      o
    );
    expect(r.fields.kkTerdampak?.max).toBeLessThan(200);
  });

  it("penjumlahan hanya antar-LOKASI berbeda dalam satu sumber dan satu waktu; tinggi air = maksimum", () => {
    const r = fuseImpact(
      [
        cand({ field: "desaTerdampak", min: 3, max: 3, unit: "desa", scope: "Kecamatan Alpha" }),
        cand({ field: "desaTerdampak", min: 2, max: 2, unit: "desa", scope: "Kecamatan Beta" }),
        cand({ field: "tinggiAirCm", min: 108, max: 108, unit: "cm", scope: "Cipete Utara" }),
        cand({ field: "tinggiAirCm", min: 40, max: 40, unit: "cm", scope: "Pondok Labu" }),
      ],
      o
    );
    expect([r.fields.desaTerdampak?.min, r.fields.desaTerdampak?.max]).toEqual([5, 5]);
    expect(r.fields.tinggiAirCm?.max).toBe(108);
  });

  it("lokasi tingkat wilayah (kabupaten) tidak dijumlahkan dengan bagiannya; nilai sama tidak dijumlahkan", () => {
    const agg = fuseImpact(
      [
        cand({ field: "kkTerdampak", min: 20, max: 20, scope: "Cipete Utara" }),
        cand({ field: "kkTerdampak", min: 140, max: 140, scope: "Jakarta Selatan" }),
      ],
      { ...o, isAggregateScope: (s) => /jakarta/i.test(s) }
    );
    expect(agg.fields.kkTerdampak?.max).toBe(140);
    const same = fuseImpact(
      [cand({ field: "kkTerdampak", min: 50, max: 50, scope: "A" }), cand({ field: "kkTerdampak", min: 50, max: 50, scope: "B" })],
      o
    );
    expect(same.fields.kkTerdampak?.max).toBe(50);
  });

  it("keyakinan = dasar x kehandalan x kesegaran x eksplisit x konsistensi; basis RESMI hanya dari tingkat RESMI", () => {
    const fresh = fuseImpact([cand({ field: "kkTerdampak", min: 50, max: 50, asOf: "2026-12-13T05:59:00.000Z" })], o);
    const stale = fuseImpact([cand({ field: "kkTerdampak", min: 50, max: 50, asOf: "2026-12-08T00:00:00.000Z" })], o);
    expect(fresh.fields.kkTerdampak?.confidence).toBeGreaterThan(stale.fields.kkTerdampak?.confidence ?? 1);
    expect(fresh.fields.kkTerdampak?.confidence).toBeLessThanOrEqual(0.6);
    expect(fresh.fields.kkTerdampak?.basis).toBe("DILAPORKAN");
    const official = fuseImpact([cand({ field: "kkTerdampak", min: 50, max: 50, sourceTier: "RESMI" })], o);
    expect(official.fields.kkTerdampak?.basis).toBe("RESMI");
    expect(recencyFactor(0, 72)).toBe(1);
    expect(recencyFactor(72, 72)).toBe(0.7);
    expect(recencyFactor(144, 72)).toBe(0.4);
    expect(recencyFactor(1000, 72)).toBe(0.4);
  });
});

describe("N25-5 · aturan turunan (§3.5)", () => {
  const d = (fields: Partial<Record<ImpactField, ImpactValue>>, hazard = "banjir") =>
    deriveImpact({ fields, hazard, nowMs: NOW, freshWindowHours: 72 });
  const measured = (field: ImpactField, min: number, max = min, extra: Partial<ImpactValue> = {}): ImpactValue => ({
    min,
    max,
    unit: "kk",
    basis: "DILAPORKAN",
    confidence: 0.55,
    asOf: T1,
    phase: "TAK_DIKETAHUI",
    scope: null,
    evidence: [{ sourceId: "s", sourceName: "S", span: "x", kind: "kutipan-langsung" }],
    qualifier: "pasti",
    ...extra,
  });

  it("tidak pernah menimpa bidang yang sudah dilaporkan", () => {
    const r = d({ kkTerdampak: measured("kkTerdampak", 100), jiwaTerdampak: measured("jiwaTerdampak", 300) });
    expect(r.derived.jiwaTerdampak).toBeUndefined();
  });

  it("kk -> jiwa memakai 3,5-4,5 (dibulatkan keluar), berlabel TURUNAN dan keyakinan <= 0,5", () => {
    const r = d({ kkTerdampak: measured("kkTerdampak", 100) });
    expect([r.derived.jiwaTerdampak?.min, r.derived.jiwaTerdampak?.max]).toEqual([350, 450]);
    expect(r.derived.jiwaTerdampak?.basis).toBe("TURUNAN");
    expect(r.derived.jiwaTerdampak?.confidence).toBeLessThanOrEqual(0.5);
  });

  it("rt -> kk 25-60, keyakinan <= 0,3, hanya bila tidak ada angka orang; rantai <= 1 (tidak diteruskan ke jiwa)", () => {
    const r = d({ rtTerdampak: measured("rtTerdampak", 28) });
    expect([r.derived.kkTerdampak?.min, r.derived.kkTerdampak?.max]).toEqual([700, 1680]);
    expect(r.derived.kkTerdampak?.confidence).toBeLessThanOrEqual(0.3);
    expect(r.derived.jiwaTerdampak).toBeUndefined();
    const withPeople = d({ rtTerdampak: measured("rtTerdampak", 28), jiwaTerdampak: measured("jiwaTerdampak", 140) });
    expect(withPeople.derived.kkTerdampak).toBeUndefined();
  });

  it("rumah terendam -> kk 0,8-1,2", () => {
    const r = d({ rumahTerendam: measured("rumahTerendam", 50) });
    expect([r.derived.kkTerdampak?.min, r.derived.kkTerdampak?.max]).toEqual([40, 60]);
  });

  it("angka batas ('lebih dari', 'puluhan') tidak diturunkan", () => {
    expect(d({ kkTerdampak: measured("kkTerdampak", 100, 100, { qualifier: "batas_bawah" }) }).derived.jiwaTerdampak).toBeUndefined();
    expect(d({ kkTerdampak: measured("kkTerdampak", 10, 99, { qualifier: "kata_kasar" }) }).derived.jiwaTerdampak).toBeUndefined();
  });

  it("pengungsi: hanya bila tidak ada laporan pengungsi; basis MODEL, keyakinan <= 0,3", () => {
    const r = d({ jiwaTerdampak: measured("jiwaTerdampak", 1000) });
    expect(r.derived.mengungsiJiwa?.basis).toBe("MODEL");
    expect(r.derived.mengungsiJiwa?.confidence).toBeLessThanOrEqual(0.3);
    expect(d({ jiwaTerdampak: measured("jiwaTerdampak", 1000), mengungsiJiwa: measured("mengungsiJiwa", 50) }).derived.mengungsiJiwa).toBeUndefined();
  });

  it("tinggi air -> kelas kerusakan INDIKATIF di catatan, tidak mengisi rumahRusak*", () => {
    const r = d({ tinggiAirCm: measured("tinggiAirCm", 108, 108, { unit: "cm" }) });
    expect(r.notes.join(" ")).toMatch(/INDIKATIF berat/);
    expect(Object.keys(r.derived).some((key) => key.startsWith("rumahRusak"))).toBe(false);
  });

  it("konstanta bawaan berlabel ASUMSI dan menandai BELUM TERKALIBRASI; rasio yang disuntikkan menggantikannya", () => {
    expect(DEFAULT_RATIOS.origin).toBe("ASUMSI");
    const custom = deriveImpact({
      fields: { kkTerdampak: measured("kkTerdampak", 100) },
      hazard: "banjir",
      nowMs: NOW,
      freshWindowHours: 72,
      ratios: { ...DEFAULT_RATIOS, jiwaPerKk: [3, 3], origin: "TERKALIBRASI", note: "uji" },
    });
    expect(custom.derived.jiwaTerdampak?.min).toBe(300);
    expect(custom.uncalibrated).toBe(false);
  });
});

describe("N25-5 · pagar tata kelola dan kompatibilitas", () => {
  it("teks media tidak pernah menghasilkan RESMI; TURUNAN/MODEL/DILAPORKAN tidak pernah berbasis RESMI", () => {
    const a = buildImpactAssessment([media("a", "Banjir: 23 KK, 4 meninggal, 12 rumah terendam, 100 warga mengungsi.")], opts());
    const bases = new Set(Object.values(a.fields).map((value) => value?.basis));
    expect(bases.has("RESMI")).toBe(false);
    expect(a.headline.basis).not.toBe("RESMI");
    expect(a.candidates?.every((c) => c.sourceTier === "MEDIA")).toBe(true);
  });

  it("sumber terstruktur tingkat RESMI -> basis RESMI pada headline", () => {
    const a = buildImpactAssessment(
      [{ sourceId: "bnpb", sourceName: "BNPB", tier: "RESMI", publishedAt: T1, structured: [{ field: "jiwaTerdampak", min: 472, max: 472 }] }],
      opts()
    );
    expect(a.headline.basis).toBe("RESMI");
    expect(a.headline.label).toMatch(/^Angka resmi/);
  });

  it("MODEL tidak mendorong headline bila ada angka laporan; dipakai (berlabel MODEL) bila tidak ada", () => {
    const reported = buildImpactAssessment([media("a", "140 warga terdampak banjir.")], opts());
    const keep = withModelEstimate(reported, { affectedLow: 50, affectedHigh: 90, asOf: T1, label: "model fisik" });
    expect(keep.headline.affectedBest).toBe(140);
    const none = buildImpactAssessment([media("n", "Banjir merendam rumah warga.")], opts());
    const model = withModelEstimate(none, { affectedLow: 50, affectedHigh: 90, asOf: T1, label: "model fisik" });
    expect(model.headline.basis).toBe("MODEL");
    expect(model.headline.affectedBest).toBeNull();
    expect(legacyImpactFields(model).displaced).toBe(0);
  });

  it("legacyImpactFields: kolom lama diisi dari bidang terukur (mengungsi/rumah/tinggi air); MODEL tidak dihitung terukur", () => {
    const a = buildImpactAssessment(
      [media("a", "Banjir: 140 warga terdampak, 100 warga mengungsi, 3 rumah rusak berat, 12 rumah terendam, tinggi air 80 cm.")],
      opts()
    );
    const legacy = legacyImpactFields(a);
    expect(legacy.affected).toBe(140);
    expect(legacy.displaced).toBe(100);
    expect(legacy.damagedHouses).toBe(3);
    expect(legacy.submergedHouses).toBe(12);
    expect(legacy.waterLevelCm).toBe(80);
  });

  it("penggabungan ulang klaster: angka identik dari dua media tidak dijumlahkan; angka baru dari anggota lain ikut", () => {
    const a = buildImpactAssessment([media("a", "Banjir Rendam 115 Rumah di Dompu.")], opts());
    const b = buildImpactAssessment([media("b", "Banjir merendam 115 rumah, 23 KK terdampak.")], opts());
    const merged = mergeImpactAssessments([a, b], opts());
    expect(merged.fields.rumahTerendam?.max).toBe(115);
    expect(merged.fields.kkTerdampak?.min).toBe(23);
    expect(merged.conflicts).toHaveLength(0);
  });

  it("deterministik: dua putaran identik", () => {
    const run = () => JSON.stringify(buildImpactAssessment([media("a", "Sempat 32 RT terendam, 140 warga terdampak. Tersisa 28 RT.")], opts()));
    expect(run()).toBe(run());
  });
});