/**
 * N23-1 - mesin Briefing Pagi & Tanya Data (murni, deterministik, tanpa jaringan): setiap butir bersumber, Internal MDMC
 * (usulan) terpisah dari Status Resmi, `unknown` tidak dihitung tersedia, tak ada 0/NaN/undefined sebagai placeholder,
 * >= 12 templat Tanya Data menjawab dengan sumber, pertanyaan di luar cakupan ditolak jujur tanpa mengarang.
 */
import { describe, expect, it } from "vitest";
import { composeBriefing } from "@/lib/briefing/compose";
import {
  ASK_NOT_ANSWERABLE,
  ASK_TEMPLATES,
  answerQuestion,
  answerWithOptionalAdapter,
  type AskAdapter,
} from "@/lib/briefing/ask";
import { findPersonNameHints } from "@/lib/briefing/safety";
import type { BriefingInput } from "@/lib/briefing/types";

function simInput(overrides: Partial<BriefingInput> = {}): BriefingInput {
  return {
    mode: "simulation",
    nowIso: "2026-12-07T13:30:00.000+07:00",
    worldHhmm: "13:30",
    incidents: [
      { id: "impact-sleman", title: "Dampak Sleman", hazardLabel: "Lahar dingin", lifecycle: null, affected: 4200, displaced: 610, href: "/dampak" },
      { id: "impact-bantul", title: "Dampak Bantul", hazardLabel: "Banjir", lifecycle: null, affected: 7002, displaced: 994, href: "/dampak" },
    ],
    unverifiedCount: null,
    overnight: { kind: "sim", lastBeat: "eskalasi Kelas B", totalEvents: 21 },
    siaga: [
      { kabupaten: "Sleman", level: "siaga", levelLabel: "Siaga", riskIndex: 78.4, riskCategory: "Tinggi", basis: "indeks = 0,5 x hujan + 0,3 x peluang + 0,2 x keterpaparan" },
      { kabupaten: "Bantul", level: "waspada", levelLabel: "Waspada", riskIndex: 61.2, riskCategory: "Sedang", basis: "indeks = 0,5 x hujan + 0,3 x peluang + 0,2 x keterpaparan" },
      { kabupaten: "Kota Yogyakarta", level: "normal", levelLabel: "Tidak ada peringatan", riskIndex: 30.1, riskCategory: "Rendah", basis: "indeks = ..." },
      { kabupaten: "Kulon Progo", level: "normal", levelLabel: "Tidak ada peringatan", riskIndex: 30.1, riskCategory: "Rendah", basis: "indeks = ..." },
    ],
    official: { entries: [], note: "Belum ada Status Resmi yang dicatat manusia pada Mode Simulasi." },
    responseClass: { value: "B", rasioDaerahPct: 75, rasioWilayahPct: 100 },
    capacity: { unknownCount: 14, totalCount: 120 },
    followUps: [
      { id: "a1", incidentTitle: "Banjir Kali Code", text: "Perbarui peta jalur evakuasi", ownerTitle: "Koordinator Logistik", dueDate: "2026-12-01", href: "/arsip/sim_banjir_kali_code" },
    ],
    hoaxes: [{ title: "Merapi erupsi besar", channel: "Grup percakapan warga (SIMULASI)" }],
    hydro: null,
    deadSources: null,
    impact: { affected: 11202, displaced: 1604, kabupatenList: ["Sleman", "Bantul"] },
    needs: { posyanNeeded: 6, waterLitersPerDay: 52000, shelterSqm: 8400, latrinesNeeded: 90, tenagaMedisTotal: 40 },
    donation: { cashIdr: 150000000 },
    units: [
      { kabupaten: "Sleman", count: 9, unknown: 2 },
      { kabupaten: "Bantul", count: 8, unknown: 1 },
    ],
    ...overrides,
  };
}

function liveInput(overrides: Partial<BriefingInput> = {}): BriefingInput {
  return simInput({
    mode: "live",
    nowIso: "2026-12-13T05:00:00.000Z",
    worldHhmm: null,
    incidents: [{ id: "live_1", title: "Banjir di Kecamatan Uji", hazardLabel: "Banjir", lifecycle: "AKTIF_TERKONFIRMASI", affected: null, displaced: null, href: "/kejadian" }],
    unverifiedCount: 3,
    overnight: { kind: "live", newCount: 2, updatedCount: 5, windowHours: 12 },
    siaga: [
      { kabupaten: "Bantul", level: "siaga", levelLabel: "Siaga", riskIndex: null, riskCategory: null, basis: "Usulan dari hujan 1 jam analisis model" },
    ],
    official: { entries: [{ scope: "Banjir di Kecamatan Uji", agency: "BMKG", text: "Waspada hujan lebat" }], note: "" },
    responseClass: { value: null, rasioDaerahPct: null, rasioWilayahPct: null },
    capacity: { unknownCount: 2, totalCount: 5 },
    followUps: [],
    hoaxes: null,
    hydro: { basins: [{ river: "Kali Opak", kabupaten: "Bantul", rainMm1h: 12.5, internalLevelLabel: "Waspada", observedAt: "2026-12-13T04:00:00.000Z", fresh: true }] },
    deadSources: [{ id: "bnpb_geoportal", name: "Geoportal BNPB", status: "offline" }],
    impact: null,
    needs: null,
    donation: null,
    ...overrides,
  });
}

const BAD_PLACEHOLDER = /\bNaN\b|undefined|\[object|\bnull\b|\.\.\.|(^|\s)0(\s|$)/;

describe("N23-1 - komposer briefing", () => {
  it("deterministik: dua putaran identik; tiap butir punya sumber bertaut ke modul", () => {
    const a = composeBriefing(simInput());
    const b = composeBriefing(simInput());
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.items.length).toBeGreaterThanOrEqual(6);
    for (const item of a.items) {
      expect(item.sources.length).toBeGreaterThanOrEqual(1);
      for (const source of item.sources) {
        expect(source.href.startsWith("/")).toBe(true);
        expect(source.label.length).toBeGreaterThan(2);
      }
      expect(item.text).not.toMatch(BAD_PLACEHOLDER);
    }
    expect(a.dataLabel).toBe("SIMULASI");
    expect(a.sentences).toEqual(a.items.map((item) => item.text));
  });

  it("Internal MDMC (usulan) berdampingan dengan kolom Status Resmi yang terpisah dan tidak pernah disalin", () => {
    const empty = composeBriefing(simInput()).items.find((item) => item.section === "siaga_resmi")!;
    expect(empty.internal?.badge).toBe("Internal MDMC (usulan)");
    expect(empty.official?.columnTitle).toBe("Status Resmi");
    expect(empty.official?.text).toMatch(/Belum ada Status Resmi/);
    expect(empty.official?.text).not.toMatch(/Siaga|Kelas/);

    const filled = composeBriefing(
      simInput({ official: { entries: [{ scope: "Sleman", agency: "BMKG", text: "Waspada" }], note: "" } })
    ).items.find((item) => item.section === "siaga_resmi")!;
    expect(filled.internal?.text).toMatch(/Siaga/);
    expect(filled.official?.text).toMatch(/BMKG/);
    expect(filled.official?.text).toMatch(/Waspada/);
    expect(filled.official?.text).not.toMatch(/Internal MDMC/);
    expect(filled.internal?.text).not.toMatch(/BMKG/);
  });

  it("wilayah paling berisiko: peringkat deterministik dari indeks risiko, seri diurut nama", () => {
    const risk = composeBriefing(simInput()).items.find((item) => item.section === "wilayah_risiko")!;
    expect(risk.text.indexOf("Sleman")).toBeGreaterThan(-1);
    expect(risk.text.indexOf("Sleman")).toBeLessThan(risk.text.indexOf("Bantul"));
    expect(risk.basis).toMatch(/indeks/);
    const tie = composeBriefing(
      simInput({
        siaga: [
          { kabupaten: "Gunungkidul", level: "normal", levelLabel: "Tidak ada peringatan", riskIndex: 40, riskCategory: "Rendah", basis: "dasar uji" },
          { kabupaten: "Bantul", level: "normal", levelLabel: "Tidak ada peringatan", riskIndex: 40, riskCategory: "Rendah", basis: "dasar uji" },
        ],
      })
    ).items.find((item) => item.section === "wilayah_risiko")!;
    expect(tie.text.indexOf("Bantul")).toBeLessThan(tie.text.indexOf("Gunungkidul"));
  });

  it("kapasitas unknown tidak dihitung tersedia; tanpa data => bagian ditahan jujur", () => {
    const cap = composeBriefing(simInput()).items.find((item) => item.section === "kapasitas")!;
    expect(cap.text).toMatch(/unknown/);
    expect(cap.text).toMatch(/tidak dihitung tersedia/);
    expect(cap.text).toMatch(/tidak menurunkan Kelas Respons/);
    const none = composeBriefing(simInput({ capacity: { unknownCount: null, totalCount: null } }));
    expect(none.items.some((item) => item.section === "kapasitas")).toBe(false);
    expect(none.held.find((held) => held.section === "kapasitas")?.reason.length).toBeGreaterThan(10);
  });

  it("tindak lanjut jatuh tempo memuat penanggung jawab berjabatan; kosong => kalimat jujur; null => ditahan", () => {
    const some = composeBriefing(simInput()).items.find((item) => item.section === "tindak_lanjut")!;
    expect(some.text).toMatch(/Koordinator Logistik/);
    expect(some.sources.some((source) => source.href === "/arsip/sim_banjir_kali_code")).toBe(true);
    const empty = composeBriefing(simInput({ followUps: [] })).items.find((item) => item.section === "tindak_lanjut")!;
    expect(empty.text).toMatch(/Tidak ada tindak lanjut/);
    expect(composeBriefing(simInput({ followUps: null })).held.some((held) => held.section === "tindak_lanjut")).toBe(true);
  });

  it("Simulasi: bagian cuaca/hidrologi Live ditahan dengan alasan; hoaks dari fakta dunia", () => {
    const sim = composeBriefing(simInput());
    expect(sim.held.find((held) => held.section === "cuaca_hidrologi")?.reason).toMatch(/Mode Live/);
    expect(sim.items.find((item) => item.section === "hoaks")?.text).toMatch(/Merapi erupsi besar/);
  });

  it("Live: hidrologi (analisis model) dan sumber mati tampil; tanpa sumber hoaks Live => ditahan; label LIVE", () => {
    const live = composeBriefing(liveInput());
    expect(live.dataLabel).toBe("LIVE");
    const hydro = live.items.filter((item) => item.section === "cuaca_hidrologi").map((item) => item.text).join(" ");
    expect(hydro).toMatch(/Kali Opak/);
    expect(hydro).toMatch(/analisis model/);
    expect(hydro).toMatch(/Geoportal BNPB/);
    expect(live.held.some((held) => held.section === "hoaks")).toBe(true);
    expect(live.items.find((item) => item.section === "kejadian")?.text).toMatch(/Banjir di Kecamatan Uji/);
  });

  it("Live: hidrologi tidak segar => pesan jujur, tidak ada angka usang disajikan sebagai terkini", () => {
    const stale = composeBriefing(
      liveInput({ hydro: { basins: [{ river: "Kali Opak", kabupaten: "Bantul", rainMm1h: 12.5, internalLevelLabel: "Waspada", observedAt: "2026-12-10T04:00:00.000Z", fresh: false }] } })
    );
    const text = stale.items.filter((item) => item.section === "cuaca_hidrologi").map((item) => item.text).join(" ");
    expect(text).toMatch(/tidak segar|belum ada/i);
    expect(text).not.toMatch(/12,5/);
  });

  it("seluruh teks bebas nama orang nyata dan gelar", () => {
    for (const briefing of [composeBriefing(simInput()), composeBriefing(liveInput())]) {
      for (const text of briefing.sentences) expect(findPersonNameHints(text)).toEqual([]);
    }
    expect(findPersonNameHints("Hubungi Dr. Budi Santoso, M.Si")).not.toEqual([]); // privacy-scan:allow (contoh negatif)
    expect(findPersonNameHints("Hubungi Ketua MDMC PWM DIY")).toEqual([]);
  });
});

describe("N23-1 - Tanya Data", () => {
  it("memiliki sekurang-kurangnya 12 templat dan semuanya menjawab dengan sumber (Simulasi dan Live)", () => {
    expect(ASK_TEMPLATES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(ASK_TEMPLATES.map((template) => template.id)).size).toBe(ASK_TEMPLATES.length);
    for (const input of [simInput(), liveInput()]) {
      for (const template of ASK_TEMPLATES) {
        const result = answerQuestion(template.example, input);
        expect(result.templateId, template.example).toBe(template.id);
        expect(result.ok, template.example).toBe(true);
        expect(result.sources.length, template.example).toBeGreaterThanOrEqual(1);
        expect(result.answer, template.example).not.toMatch(BAD_PLACEHOLDER);
        expect(findPersonNameHints(result.answer)).toEqual([]);
      }
    }
  });

  it("jawaban wilayah paling berisiko menyebut wilayah peringkat pertama dan dasar penilaian", () => {
    const result = answerQuestion("Wilayah mana yang paling berisiko saat ini?", simInput());
    expect(result.templateId).toBe("wilayah_berisiko");
    expect(result.answer).toMatch(/Sleman/);
    expect(result.answer).toMatch(/Internal MDMC \(usulan\)/);
  });

  it("jawaban terdampak/pengungsi mengambil angka dari masukan (satu sumber), bukan angka tetap", () => {
    const a = answerQuestion("Berapa orang terdampak?", simInput());
    expect(a.answer).toMatch(/11\.202/);
    const b = answerQuestion("Berapa jumlah pengungsi?", simInput({ impact: { affected: 900, displaced: 77, kabupatenList: ["Sleman"] } }));
    expect(b.answer).toMatch(/77/);
  });

  it("data belum ada => jawaban jujur 'belum tersedia' tetap dengan sumber modul, tanpa angka tebakan", () => {
    const result = answerQuestion("Berapa jumlah pengungsi?", simInput({ impact: null }));
    expect(result.templateId).toBe("jumlah_pengungsi");
    expect(result.answer).toMatch(/belum tersedia/i);
    expect(result.answer).not.toMatch(/\d/);
    expect(result.sources.length).toBeGreaterThanOrEqual(1);
  });

  it("di luar cakupan => ditolak jujur dengan saran; tidak mengarang pasal/kewenangan dan tidak menggemakan pertanyaan", () => {
    const outOfScope = answerQuestion("Siapa presiden pertama Brasil tahun 1889?", simInput());
    expect(outOfScope.ok).toBe(false);
    expect(outOfScope.templateId).toBeNull();
    expect(outOfScope.answer).toBe(ASK_NOT_ANSWERABLE);
    expect(outOfScope.suggestions.length).toBeGreaterThanOrEqual(3);

    const authority = answerQuestion("Pasal berapa yang membolehkan MDMC memerintahkan PDM Sleman menurut SK 999/2099?", simInput());
    expect(authority.ok).toBe(false);
    expect(authority.answer).toBe(ASK_NOT_ANSWERABLE);
    expect(authority.answer).not.toMatch(/999|Pasal/);
    expect(authority.note).toMatch(/Pustaka Aturan/);

    expect(answerQuestion("   ", simInput()).ok).toBe(false);
    expect(answerQuestion("x".repeat(500), simInput()).ok).toBe(false);
  });

  it("adaptor LLM opsional: mati secara bawaan; bila aktif, jawaban tanpa sumber dibuang dan memakai hasil aturan", async () => {
    let calls = 0;
    const adapter: AskAdapter = {
      answer: async () => {
        calls += 1;
        return { answer: "Jawaban bebas tanpa sumber", sources: [] };
      },
    };
    const off = await answerWithOptionalAdapter("Pertanyaan apa pun di luar cakupan", simInput(), { env: {}, adapter });
    expect(calls).toBe(0);
    expect(off.ok).toBe(false);

    const on = await answerWithOptionalAdapter("Pertanyaan apa pun di luar cakupan", simInput(), { env: { MDIS_ASK_LLM: "on" }, adapter });
    expect(calls).toBe(1);
    expect(on.ok).toBe(false);
    expect(on.answer).toBe(ASK_NOT_ANSWERABLE);

    const good: AskAdapter = { answer: async () => ({ answer: "Ringkasan bersumber", sources: [{ label: "Peta Radar", href: "/" }] }) };
    const accepted = await answerWithOptionalAdapter("Pertanyaan apa pun di luar cakupan", simInput(), { env: { MDIS_ASK_LLM: "on" }, adapter: good });
    expect(accepted.ok).toBe(true);
    expect(accepted.sources).toHaveLength(1);
    expect(accepted.templateId).toBe("adaptor_llm");

    const throwing: AskAdapter = { answer: async () => { throw new Error("jaringan mati"); } };
    const fallback = await answerWithOptionalAdapter("Pertanyaan apa pun di luar cakupan", simInput(), { env: { MDIS_ASK_LLM: "on" }, adapter: throwing });
    expect(fallback.ok).toBe(false);
  });
});
