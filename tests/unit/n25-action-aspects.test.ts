/**
 * N25-8 - pembangkit kartu lintas aspek (sumber daya, laporan warga, rapat, pascabencana), bagian Briefing/SITREP,
 * dan adaptor kejadian. Semua murni dan deterministik.
 */
import { describe, expect, it } from "vitest";
import {
  buildFollowUpSection,
  buildTopDecisionsSection,
  citizenClusterCards,
  overdueMeetingCards,
  overdueAarCards,
  staleResourceCards,
} from "@/lib/live/actions/aspectGenerators";
import { generateIncidentActionCards } from "@/lib/live/actions/actionEngine";
import { toActionIncidentInput } from "@/lib/live/actions/incidentAdapter";
import { lintActionCard } from "@/lib/live/actions/languageLint";
import { INTERNAL_BADGE } from "@/lib/live/actions/actionTypes";
import type { IncidentRecord } from "@/lib/types/incident";
import { FIXTURE_NOW_MS, makeAssessment } from "./helpers/impactFixture";

describe("N25-8 sumber daya kedaluwarsa (R1)", () => {
  const registry = [
    { unitLabel: "Unit Segar", kind: "tenda", qty: 5, status: "tersedia" as const, updatedAt: "2026-12-13T04:00:00.000Z" },
    { unitLabel: "Unit Lama", kind: "tenda", qty: 9, status: "tersedia" as const, updatedAt: "2026-12-01T00:00:00.000Z" },
    { unitLabel: "Unit Lama", kind: "relawan", qty: 3, status: "tersedia" as const, updatedAt: "2026-12-01T00:00:00.000Z" },
  ];

  it("hanya unit yang kedaluwarsa; satu kartu per unit; 'perbarui data unit X sebelum <waktu>'", () => {
    const cards = staleResourceCards({ registry, nowMs: FIXTURE_NOW_MS, staleHours: 72 });
    expect(cards).toHaveLength(1);
    const c = cards[0]!;
    expect(c.aspect).toBe("SUMBER_DAYA");
    expect(c.headline).toMatch(/^Perbarui data unit Unit Lama sebelum /);
    expect(c.why.text).toContain("unknown");
    expect(c.why.text).toContain("tidak dihitung");
    expect(c.badge).toBe(INTERNAL_BADGE);
    expect(lintActionCard(c)).toEqual([]);
  });

  it("tepat di ambang masih segar (tidak ada kartu)", () => {
    const edge = [{ unitLabel: "U", kind: "tenda", qty: 1, status: "tersedia" as const, updatedAt: new Date(FIXTURE_NOW_MS - 72 * 3_600_000).toISOString() }];
    expect(staleResourceCards({ registry: edge, nowMs: FIXTURE_NOW_MS, staleHours: 72 })).toEqual([]);
  });
});

describe("N25-8 klaster laporan warga (W1)", () => {
  const base = { id: "cl1", hazard: "banjir", deviceCount: 2, lastAt: "2026-12-13T05:00:00.000Z", placeLabel: "Kelurahan Uji", kabupaten: "Kabupaten Uji" };

  it("klaster >= ambang -> prioritas SEGERA dengan tugas ground check; di bawah ambang tidak", () => {
    const cards = citizenClusterCards({ clusters: [{ ...base, reportCount: 2, triggersGroundCheck: false }, { ...base, id: "cl0", reportCount: 1, triggersGroundCheck: false }], nowMs: FIXTURE_NOW_MS });
    expect(cards).toHaveLength(1);
    expect(cards[0]!.priority).toBe("SEGERA");
    expect(cards[0]!.aspect).toBe("LAPORAN_WARGA");
    expect(cards[0]!.affordances).toContain("ground_check");
    expect(lintActionCard(cards[0]!)).toEqual([]);
  });
});

describe("N25-8 rapat dan pascabencana", () => {
  it("tindak lanjut rapat terlambat -> kartu RAPAT; belum jatuh tempo/selesai/null tidak", () => {
    const items = [
      { id: "m1", meetingId: "r1", type: "tindak_lanjut" as const, ownerTitle: "Ketua MDMC Daerah", dueDate: "2026-12-12", done: false, status: "DISAHKAN" as const },
      { id: "m2", meetingId: "r1", type: "tindak_lanjut" as const, ownerTitle: "Sekretaris MDMC", dueDate: "2026-12-13", done: false, status: "DISAHKAN" as const },
      { id: "m3", meetingId: "r1", type: "tindak_lanjut" as const, ownerTitle: "Bendahara", dueDate: "2026-12-01", done: true, status: "DISAHKAN" as const },
      { id: "m4", meetingId: "r1", type: "tindak_lanjut" as const, ownerTitle: "Bendahara", dueDate: null, done: false, status: "DISAHKAN" as const },
      { id: "m5", meetingId: "r1", type: "keputusan" as const, ownerTitle: null, dueDate: "2026-12-01", done: false, status: "DISAHKAN" as const },
    ];
    const cards = overdueMeetingCards({ items, nowMs: FIXTURE_NOW_MS });
    expect(cards).toHaveLength(1);
    expect(cards[0]!.aspect).toBe("RAPAT");
    expect(cards[0]!.headline).toContain("Ketua MDMC Daerah");
    expect(lintActionCard(cards[0]!)).toEqual([]);
  });

  it("tindak lanjut AAR terlambat -> kartu PEMULIHAN", () => {
    const cards = overdueAarCards({
      actions: [
        { id: "a1", incidentId: "inc1", incidentTitle: "Banjir uji", ownerTitle: "Ketua MDMC Daerah", dueDate: "2026-12-10", done: false },
        { id: "a2", incidentId: "inc1", incidentTitle: "Banjir uji", ownerTitle: "Ketua MDMC Daerah", dueDate: "2026-12-20", done: false },
      ],
      nowMs: FIXTURE_NOW_MS,
    });
    expect(cards).toHaveLength(1);
    expect(cards[0]!.aspect).toBe("PEMULIHAN");
    expect(lintActionCard(cards[0]!)).toEqual([]);
  });
});

describe("N25-8 bagian Briefing dan SITREP", () => {
  const inc = {
    id: "i1", hazard: "banjir", title: "Banjir", kabupatenNames: ["Kabupaten Uji"], provinceName: "Provinsi Uji",
    trustTier: "TIER_2_TERKONFIRMASI" as const, mediaOnly: false,
    impact: makeAssessment("i1", { kkTerdampak: { min: 300 }, mengungsiJiwa: { min: 400, basis: "DILAPORKAN" }, meninggal: { min: 1 } }),
  };
  const cards = generateIncidentActionCards({ incident: inc, nowMs: FIXTURE_NOW_MS });

  it("Tiga hal yang perlu diputuskan hari ini: maksimum tiga, urut prioritas, berisi tenggat dan dasar", () => {
    const section = buildTopDecisionsSection(cards);
    expect(section.title).toBe("Tiga hal yang perlu diputuskan hari ini");
    expect(section.items.length).toBeLessThanOrEqual(3);
    expect(section.items.length).toBeGreaterThan(0);
    expect(section.items[0]!.priority).toBe("SEGERA");
    for (const item of section.items) {
      expect(item.headline.length).toBeGreaterThan(0);
      expect(item.dueBy).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(item.cardId).toMatch(/^act_/);
    }
  });

  it("tanpa kartu -> bagian kosong yang jujur (bukan angka nol)", () => {
    const section = buildTopDecisionsSection([]);
    expect(section.items).toEqual([]);
    expect(section.emptyNote).toMatch(/Belum ada/);
  });

  it("kartu yang SELESAI/DITUNDA tidak masuk daftar putusan", () => {
    const done = cards.map((c) => ({ ...c, state: "SELESAI" as const }));
    expect(buildTopDecisionsSection(done).items).toEqual([]);
  });

  it("Rekomendasi tindak lanjut SITREP: baris bertanda prioritas dan tenggat, berlabel Internal MDMC (usulan)", () => {
    const section = buildFollowUpSection(cards, 5);
    expect(section.title).toBe("Rekomendasi tindak lanjut");
    expect(section.badge).toBe(INTERNAL_BADGE);
    expect(section.lines.length).toBeGreaterThan(0);
    expect(section.lines[0]).toMatch(/^\[SEGERA\]/);
  });
});

describe("N25-8 adaptor IncidentRecord -> masukan mesin", () => {
  const record = {
    id: "live_x",
    mode: "live",
    title: "Banjir X",
    hazard: "banjir",
    sourceType: "BERITA",
    kabupatenNames: ["Kabupaten X"],
    provinceName: "Provinsi X",
    summary: "Jembatan putus",
    trustTier: "TIER_3_PERLU_VERIFIKASI",
    lifecycleStatus: "PERLU_VERIFIKASI",
    impactAssessment: makeAssessment("live_x", { kkTerdampak: { min: 60 } }),
  } as unknown as IncidentRecord;

  it("berita tanpa angka RESMI = mediaOnly; sumber BNPB/RESMI bukan mediaOnly", () => {
    expect(toActionIncidentInput(record).mediaOnly).toBe(true);
    const official = { ...record, sourceType: "BNPB", impactAssessment: makeAssessment("live_x", { kkTerdampak: { min: 60, basis: "RESMI" } }) } as unknown as IncidentRecord;
    expect(toActionIncidentInput(official).mediaOnly).toBe(false);
    expect(toActionIncidentInput(record).summary).toBe("Jembatan putus");
  });
});
