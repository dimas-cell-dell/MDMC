/**
 * N25-8 - mesin Kartu Tindakan MDMC (aturan A0-A12), deterministik, tanpa jaringan. Tes mencakup ambang tepat,
 * golden enam kejadian §1, determinisme, batas kewenangan (Koordinasi bukan Instruksi), dan `unknown` tidak dihitung.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generateIncidentActionCards, sortActionCards } from "@/lib/live/actions/actionEngine";
import { loadActionRules } from "@/lib/live/actions/actionRules";
import type { ActionIncidentInput } from "@/lib/live/actions/actionEngine";
import { ACTION_ASPECTS, INTERNAL_BADGE, type ActionCard } from "@/lib/live/actions/actionTypes";
import type { ImpactField } from "@/lib/live/impact/impactTypes";
import { FIXTURE_NOW_MS, makeAssessment, type FieldSpec } from "./helpers/impactFixture";

function incident(
  fields: Partial<Record<ImpactField, FieldSpec>>,
  overrides: Partial<ActionIncidentInput> & { completeness?: number } = {}
): ActionIncidentInput {
  const { completeness, ...rest } = overrides;
  return {
    id: "inc_uji",
    hazard: "banjir",
    title: "Banjir uji",
    provinceName: "Provinsi Uji",
    kabupatenNames: ["Kabupaten Uji"],
    trustTier: "TIER_2_TERKONFIRMASI",
    mediaOnly: false,
    impact: makeAssessment("inc_uji", fields, { completeness: completeness ?? 0.9 }),
    ...rest,
  };
}

function cards(input: ActionIncidentInput, extra: Record<string, unknown> = {}): ActionCard[] {
  return generateIncidentActionCards({ incident: input, nowMs: FIXTURE_NOW_MS, ...extra });
}

const ids = (list: ActionCard[]): string[] => list.map((c) => c.basis.ruleId);

describe("N25-8 aturan kartu tindakan (data/action-rules.json)", () => {
  it("seluruh aturan berstatus USULAN, bersumber, dan tenggat sesuai prioritas", () => {
    const rules = loadActionRules();
    expect(rules.status).toBe("USULAN");
    for (const [id, rule] of Object.entries(rules.aturan)) {
      expect(rule.sumber.length, `sumber ${id}`).toBeGreaterThan(5);
      expect(rule.alasan.length, `alasan ${id}`).toBeGreaterThan(5);
      expect(ACTION_ASPECTS).toContain(rule.aspek);
      if (rule.prioritas === "SEGERA") expect(rule.jamTenggat, id).toBeLessThanOrEqual(2);
      if (rule.prioritas === "HARI_INI") expect(rule.jamTenggat, id).toBeLessThanOrEqual(12);
      if (rule.prioritas === "PANTAU") expect(rule.jamTenggat, id).toBeLessThanOrEqual(48);
    }
  });
});

describe("N25-8 A1 verifikasi dahulu", () => {
  it("menyala untuk media saja / Tier 3 / konflik, dan pada kelengkapan < 0,4 tepat di ambang", () => {
    expect(ids(cards(incident({ jiwaTerdampak: { min: 10 } }, { mediaOnly: true })))).toContain("A1");
    expect(ids(cards(incident({ jiwaTerdampak: { min: 10 } }, { trustTier: "TIER_3_PERLU_VERIFIKASI" })))).toContain("A1");
    expect(ids(cards(incident({ jiwaTerdampak: { min: 10 } }, { completeness: 0.39 })))).toContain("A1");
    expect(ids(cards(incident({ jiwaTerdampak: { min: 10 } }, { completeness: 0.4 })))).not.toContain("A1");
    const withConflict = incident({ jiwaTerdampak: { min: 10 } });
    withConflict.impact!.conflicts = [
      { field: "jiwaTerdampak", values: [{ min: 10, max: 10, basis: "DILAPORKAN", sourceName: "A" }, { min: 30, max: 30, basis: "DILAPORKAN", sourceName: "B" }], note: "beda" },
    ];
    expect(ids(cards(withConflict))).toContain("A1");
  });

  it("kartu A1: permintaan_data ke BPBD, tugas ground check tersedia, kartu lain tetap muncul dengan penanda belum terverifikasi", () => {
    const list = cards(incident({ kkTerdampak: { min: 60 } }, { mediaOnly: true }));
    const a1 = list.find((c) => c.basis.ruleId === "A1")!;
    expect(a1.how.kind).toBe("permintaan_data");
    expect(a1.who.counterpart).toMatch(/^BPBD/);
    expect(a1.affordances).toContain("ground_check");
    expect(a1.affordances).toContain("kotak_keluar");
    const a2 = list.find((c) => c.basis.ruleId === "A2")!;
    expect(a2).toBeDefined();
    expect(a2.numbersUnconfirmed).toBe(true);
    expect(a2.why.text).toContain("angka belum terverifikasi");
  });
});

describe("N25-8 A2 kaji cepat (ambang tepat)", () => {
  it("KK 49 -> skala kecil (A2S), KK 50 -> A2; jiwa 199/200; mengungsi > 0", () => {
    expect(ids(cards(incident({ kkTerdampak: { min: 49 } })))).toEqual(expect.arrayContaining(["A2S"]));
    expect(ids(cards(incident({ kkTerdampak: { min: 49 } })))).not.toContain("A2");
    expect(ids(cards(incident({ kkTerdampak: { min: 50 } })))).toContain("A2");
    expect(ids(cards(incident({ jiwaTerdampak: { min: 199 } })))).not.toContain("A2");
    expect(ids(cards(incident({ jiwaTerdampak: { min: 200 } })))).toContain("A2");
    expect(ids(cards(incident({ mengungsiKk: { min: 1 } })))).toContain("A2");
    expect(ids(cards(incident({ mengungsiKk: { min: 0 } })))).not.toContain("A2");
  });

  it("mendesak pada ambang mendesak: prioritas SEGERA; di bawahnya HARI_INI", () => {
    const normal = cards(incident({ kkTerdampak: { min: 249 } })).find((c) => c.basis.ruleId === "A2")!;
    const urgent = cards(incident({ kkTerdampak: { min: 250 } })).find((c) => c.basis.ruleId === "A2")!;
    expect(normal.priority).toBe("HARI_INI");
    expect(urgent.priority).toBe("SEGERA");
    expect(Date.parse(urgent.dueBy) - FIXTURE_NOW_MS).toBe(2 * 3600_000);
  });
});

describe("N25-8 A3/A4 kebutuhan dasar dan kelompok rentan", () => {
  it("A3 hanya bila pengungsi berbasis >= DILAPORKAN; rentang jiwa x standar Sphere (BERSUMBER)", () => {
    const list = cards(incident({ mengungsiJiwa: { min: 100, max: 120, basis: "DILAPORKAN" } }));
    const a3 = list.find((c) => c.basis.ruleId === "A3")!;
    expect(a3).toBeDefined();
    const water = a3.why.figures.find((f) => f.field === "air_bersih")!;
    expect(water.valueText).toContain("1.500");
    expect(water.valueText).toContain("1.800");
    expect(water.basis).toBe("BERSUMBER");
    const shelter = a3.why.figures.find((f) => f.field === "hunian")!;
    expect(shelter.valueText).toContain("350");
    const latrine = a3.why.figures.find((f) => f.field === "jamban")!;
    expect(latrine.valueText).toContain("5");
    expect(latrine.valueText).toContain("6");
    expect(a3.how.kind).toBe("tawaran_asistensi");
    // standar selain tiga Sphere berlabel ASUMSI
    const tents = a3.why.figures.find((f) => f.field === "tenda")!;
    expect(tents.basis).toBe("ASUMSI");
  });

  it("pengungsi berbasis MODEL / tanpa data pengungsi -> tidak ada A3 (belum dapat dihitung)", () => {
    expect(ids(cards(incident({ mengungsiJiwa: { min: 100, basis: "MODEL" } })))).not.toContain("A3");
    expect(ids(cards(incident({ kkTerdampak: { min: 80 } })))).not.toContain("A3");
    expect(ids(cards(incident({ mengungsiJiwa: { min: 0, basis: "DILAPORKAN" } })))).not.toContain("A3");
  });

  it("jiwa pengungsi TURUNAN -> kartu konfirmasi (A0) mendahului dan hitungan bertanda sementara", () => {
    const list = sortActionCards(cards(incident({ mengungsiKk: { min: 100, basis: "DILAPORKAN" }, mengungsiJiwa: { min: 300, max: 450, basis: "TURUNAN" } })));
    const order = ids(list);
    expect(order).toContain("A0");
    expect(order.indexOf("A0")).toBeLessThan(order.indexOf("A3"));
    const a3 = list.find((c) => c.basis.ruleId === "A3")!;
    expect(a3.numbersUnconfirmed).toBe(true);
    expect(a3.why.text.toLowerCase()).toContain("sementara");
    expect(list.find((c) => c.basis.ruleId === "A0")!.headline.toLowerCase()).toContain("jumlah jiwa");
  });

  it("A4 kelompok rentan: rentang berlabel ASUMSI", () => {
    const a4 = cards(incident({ mengungsiJiwa: { min: 1000, basis: "DILAPORKAN" } })).find((c) => c.basis.ruleId === "A4")!;
    expect(a4).toBeDefined();
    expect(a4.why.figures.length).toBe(4);
    for (const f of a4.why.figures) expect(f.basis).toBe("ASUMSI");
  });
});

describe("N25-8 A5 korban, A6 akses, A8 surut, A11 tanpa angka", () => {
  it("A5 menyala tepat bila meninggal/hilang/luka > 0; eskalasi internal + informasi; SAR bukan wewenang MDMC", () => {
    expect(ids(cards(incident({ meninggal: { min: 0 } })))).not.toContain("A5");
    const list = cards(incident({ lukaLuka: { min: 1 } }));
    const a5 = list.find((c) => c.basis.ruleId === "A5")!;
    expect(a5).toBeDefined();
    expect(a5.priority).toBe("SEGERA");
    expect(a5.how.checklist.join(" ")).toMatch(/otoritas|BPBD|Basarnas/i);
    expect(a5.why.text).toMatch(/bukan kewenangan MDMC/i);
  });

  it("A6 menyala bila ringkasan menyebut akses terputus; tidak menjanjikan kapasitas unknown", () => {
    const list = cards(incident({ kkTerdampak: { min: 10 } }, { summary: "Jembatan putus, desa terisolir." }));
    const a6 = list.find((c) => c.basis.ruleId === "A6")!;
    expect(a6).toBeDefined();
    expect(a6.how.kind).toBe("informasi");
    expect(a6.how.checklist.join(" ")).toMatch(/unknown/i);
    expect(ids(cards(incident({ kkTerdampak: { min: 10 } }, { summary: "Banjir surut." })))).not.toContain("A6");
  });

  it("A8 menyala pada fase SURUT dan mengingatkan Gerbang G3; tidak pada fase PUNCAK", () => {
    const surut = cards(incident({ rtTerdampak: { min: 28, phase: "SURUT" } })).find((c) => c.basis.ruleId === "A8")!;
    expect(surut).toBeDefined();
    expect(surut.how.checklist.join(" ")).toContain("G3");
    expect(ids(cards(incident({ rtTerdampak: { min: 28, phase: "PUNCAK" } })))).not.toContain("A8");
  });

  it("A11 kartu tunggal 'Belum ada angka dampak' tanpa angka nol bila tidak ada angka", () => {
    for (const impact of [undefined, makeAssessment("inc_uji", {})]) {
      const list = cards({ ...incident({}), impact });
      const dampak = list.filter((c) => ["A2", "A2S", "A3", "A4", "A5", "A9", "A10"].includes(c.basis.ruleId));
      expect(dampak).toEqual([]);
      const a11 = list.find((c) => c.basis.ruleId === "A11")!;
      expect(a11).toBeDefined();
      expect(a11.headline).toContain("Belum ada angka dampak");
      expect(a11.aspect).toBe("DATA_KURANG");
      expect(JSON.stringify(a11)).not.toMatch(/\b(NaN|undefined)\b/);
    }
  });
});

describe("N25-8 A7 peringatan dini", () => {
  it("peringatan BMKG/hidro untuk wilayah yang sama atau hilirnya -> peringatan ke Pimpinan PDM, berlabel model", () => {
    const warnings = [
      { id: "w1", kind: "HIDRO" as const, areaNames: ["Kabupaten Hilir"], level: "Siaga", leadTimeHours: 6, isModel: true, issuedAt: "2026-12-13T05:00:00.000Z", sourceName: "Model hidrologi" },
    ];
    const list = cards(incident({ kkTerdampak: { min: 10 } }, { downstreamNames: ["Kabupaten Hilir"] }), { warnings });
    const a7 = list.find((c) => c.basis.ruleId === "A7")!;
    expect(a7).toBeDefined();
    expect(a7.how.kind).toBe("peringatan");
    expect(a7.who.counterpart).toMatch(/^Pimpinan Daerah Muhammadiyah \(PDM\)/);
    expect(a7.why.text).toContain("model, bukan pengamatan");
    expect(a7.why.text).toContain("6 jam");
    const none = cards(incident({ kkTerdampak: { min: 10 } }), { warnings });
    expect(ids(none)).not.toContain("A7");
  });
});

describe("N25-8 A9 kebutuhan vs registri sumber daya; unknown tidak dihitung", () => {
  const registry = [
    { unitLabel: "Unit A", kind: "tenda", qty: 20, status: "tersedia" as const, updatedAt: "2026-12-13T00:00:00.000Z" },
    { unitLabel: "Unit B", kind: "tenda", qty: 15, status: "tersedia" as const, updatedAt: "2026-11-01T00:00:00.000Z" },
    { unitLabel: "Unit C", kind: "tenda", qty: 9, status: "bertugas" as const, updatedAt: "2026-12-13T00:00:00.000Z" },
  ];

  it("butuh X, terdaftar segar Y, unknown Z (tidak dihitung)", () => {
    const list = cards(incident({ mengungsiJiwa: { min: 250, basis: "DILAPORKAN" } }), { registry, staleHours: 72 });
    const a9 = list.find((c) => c.basis.ruleId === "A9")!;
    expect(a9).toBeDefined();
    const text = a9.why.text;
    expect(text).toContain("butuh 50 tenda");
    expect(text).toContain("tersedia segar 20");
    expect(text).toContain("unknown 15");
    expect(text).toContain("tidak dihitung");
  });

  it("registri kosong -> A9 menyebut data belum ada, bukan nol", () => {
    const a9 = cards(incident({ mengungsiJiwa: { min: 250, basis: "DILAPORKAN" } }), { registry: [] }).find((c) => c.basis.ruleId === "A9")!;
    expect(a9.missing.join(" ")).toMatch(/registri/i);
  });
});

describe("N25-8 A10 usulan Kelas Respons", () => {
  const classOf = (fields: Partial<Record<ImpactField, FieldSpec>>, extra: Record<string, unknown> = {}) =>
    cards(incident(fields), extra).find((c) => c.basis.ruleId === "A10")?.proposedResponseClass;

  it("ambang tepat C/B/A (jiwa, pengungsi, korban)", () => {
    expect(classOf({ jiwaTerdampak: { min: 499 } })).toBe("C");
    expect(classOf({ jiwaTerdampak: { min: 500 } })).toBe("B");
    expect(classOf({ jiwaTerdampak: { min: 4999 } })).toBe("B");
    expect(classOf({ jiwaTerdampak: { min: 5000 } })).toBe("A");
    expect(classOf({ mengungsiJiwa: { min: 199 } })).toBe("C");
    expect(classOf({ mengungsiJiwa: { min: 200 } })).toBe("B");
    expect(classOf({ mengungsiJiwa: { min: 2000 } })).toBe("A");
    expect(classOf({ meninggal: { min: 1 } })).toBe("B");
    expect(classOf({ meninggal: { min: 6 }, hilang: { min: 4 } })).toBe("A");
    expect(classOf({ tinggiAirCm: { min: 100 } })).toBeUndefined();
  });

  it("badge Internal MDMC (usulan) dan kapasitas unknown tidak pernah menurunkan kelas", () => {
    const fields = { jiwaTerdampak: { min: 600 } } as const;
    const base = cards(incident({ ...fields })).find((c) => c.basis.ruleId === "A10")!;
    expect(base.badge).toBe(INTERNAL_BADGE);
    const staleRegistry = [{ unitLabel: "U", kind: "relawan", qty: 100, status: "tersedia" as const, updatedAt: "2026-01-01T00:00:00.000Z" }];
    const withUnknown = cards(incident({ ...fields }), { registry: staleRegistry, staleHours: 72 }).find((c) => c.basis.ruleId === "A10")!;
    const withFresh = cards(incident({ ...fields }), {
      registry: [{ unitLabel: "U", kind: "relawan", qty: 100, status: "tersedia" as const, updatedAt: "2026-12-13T05:00:00.000Z" }],
      staleHours: 72,
    }).find((c) => c.basis.ruleId === "A10")!;
    expect(withUnknown.proposedResponseClass).toBe(base.proposedResponseClass);
    expect(withFresh.proposedResponseClass).toBe(base.proposedResponseClass);
    expect(withUnknown.why.text).toMatch(/unknown.*tidak dihitung/s);
  });
});

describe("N25-8 A12 penolakan manusia menutup seluruh kartu", () => {
  it("DITOLAK_NON_KEJADIAN -> tanpa kartu", () => {
    expect(cards(incident({ kkTerdampak: { min: 500 } }, { lifecycleStatus: "DITOLAK_NON_KEJADIAN" }))).toEqual([]);
  });
});

describe("N25-8 batas kewenangan, dasar aturan, determinisme", () => {
  const golden = JSON.parse(readFileSync(path.join(process.cwd(), "data", "fixtures", "action-golden.json"), "utf8")) as {
    kejadian: Array<{
      id: string;
      hazard: string;
      title: string;
      provinceName: string;
      kabupatenNames: string[];
      trustTier: ActionIncidentInput["trustTier"];
      mediaOnly: boolean;
      completeness: number;
      fields: Partial<Record<ImpactField, FieldSpec>>;
      harapan: { harus: string[]; tidak: string[]; kartuPertama: string };
    }>;
  };
  const goldenInput = (g: (typeof golden.kejadian)[number]): ActionIncidentInput => ({
    id: g.id,
    hazard: g.hazard,
    title: g.title,
    provinceName: g.provinceName,
    kabupatenNames: g.kabupatenNames,
    trustTier: g.trustTier,
    mediaOnly: g.mediaOnly,
    impact: makeAssessment(g.id, g.fields, { completeness: g.completeness }),
  });

  it("golden enam kejadian: kartu wajib/tidak wajib dan kartu pertama", () => {
    expect(golden.kejadian).toHaveLength(6);
    for (const g of golden.kejadian) {
      const list = sortActionCards(cards(goldenInput(g)));
      const got = ids(list);
      for (const r of g.harapan.harus) expect(got, `${g.id} harus ${r}`).toContain(r);
      for (const r of g.harapan.tidak) expect(got, `${g.id} tidak ${r}`).not.toContain(r);
      expect(got[0], `${g.id} kartu pertama`).toBe(g.harapan.kartuPertama);
    }
  });

  it("rekanan tidak pernah PCM/PRM; hanya empat jenis Koordinasi atau tugas internal; badge internal selalu ada", () => {
    for (const g of golden.kejadian) {
      for (const c of cards(goldenInput(g))) {
        expect(`${c.who.ownerUnit} ${c.who.counterpart ?? ""}`).not.toMatch(/\b(PCM|PRM|Cabang|Ranting)\b/);
        expect(["informasi", "peringatan", "permintaan_data", "tawaran_asistensi", "tugas_internal"]).toContain(c.how.kind);
        expect(c.badge).toBe(INTERNAL_BADGE);
        expect(c.who.channel).toBe(c.how.kind === "tugas_internal" ? "INTERNAL" : "KOORDINASI");
      }
    }
  });

  it("kartu bergantung angka TURUNAN/MODEL selalu didahului kartu konfirmasi (A0) atau verifikasi (A1)", () => {
    for (const g of golden.kejadian) {
      const list = sortActionCards(cards(goldenInput(g)));
      list.forEach((c, i) => {
        if (c.numbersUnconfirmed && ["A2", "A3", "A4", "A10"].includes(c.basis.ruleId)) {
          const before = list.slice(0, i).map((x) => x.basis.ruleId);
          expect(before.includes("A0") || before.includes("A1"), `${g.id} ${c.basis.ruleId}`).toBe(true);
        }
      });
    }
  });

  it("dasar aturan: tanpa penyelesai -> TANPA_ATURAN; dengan penyelesai DISAHKAN -> kode aturan terisi; ambang demo ditandai", () => {
    const plain = cards(incident({ kkTerdampak: { min: 60 } }));
    for (const c of plain) {
      expect(c.basis.status).toBe("TANPA_ATURAN");
      expect(c.basis.demoThreshold).toBe(true);
      expect(c.basis.decision.length).toBeGreaterThan(0);
    }
    const resolved = cards(incident({ kkTerdampak: { min: 60 } }), {
      resolveBasis: (decision: string) => (decision === "asesmen" ? { status: "DISAHKAN", ruleCodes: ["ATURAN-UJI-1"] } : { status: "TANPA_ATURAN", ruleCodes: [] }),
    });
    const a2 = resolved.find((c) => c.basis.ruleId === "A2")!;
    expect(a2.basis.status).toBe("DISAHKAN");
    expect(a2.basis.approvedRuleCodes).toEqual(["ATURAN-UJI-1"]);
  });

  it("deterministik: dua putaran identik, id stabil dan berubah bila angka berubah", () => {
    for (const g of golden.kejadian) {
      expect(cards(goldenInput(g))).toEqual(cards(goldenInput(g)));
    }
    const a = cards(incident({ kkTerdampak: { min: 60 } })).find((c) => c.basis.ruleId === "A2")!;
    const b = cards(incident({ kkTerdampak: { min: 60 } })).find((c) => c.basis.ruleId === "A2")!;
    const c = cards(incident({ kkTerdampak: { min: 61 } })).find((c2) => c2.basis.ruleId === "A2")!;
    expect(a.id).toBe(b.id);
    expect(a.id).not.toBe(c.id);
  });

  it("tanpa NaN/undefined/null di teks kartu pada semua keluaran golden", () => {
    for (const g of golden.kejadian) {
      for (const c of cards(goldenInput(g))) {
        const text = [c.headline, c.why.text, ...c.why.figures.map((f) => f.valueText), ...c.how.checklist, c.how.draftMessage ?? ""].join(" | ");
        expect(text).not.toMatch(/\b(NaN|undefined|null|Infinity)\b/);
        expect(text).not.toMatch(/\.\.\./);
      }
    }
  });
});
