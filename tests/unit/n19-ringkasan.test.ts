import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbConnection } from "@/db";
import { seedDatabase } from "@/db/seed";
import { worldEvents } from "@/db/schema";
import { generateRingkasanHariTwoPagePdf } from "@/lib/docs/generator";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { getTourSummary, type TourSummaryResult } from "@/lib/world/facts";
import { TOUR_INDEX, TOUR_RINGKASAN } from "@/lib/tour/index";
import { TOUR_MODULES_14 } from "@/lib/tour/chapters";
import { buildSummaryHandoffHref } from "@/lib/tour/handoff";
import { TOUR_RINGKASAN_NARASI } from "@/lib/tour/narasiBab";
import {
  placeholderKeys,
  renderNarasi,
  splitNarrationSentences,
} from "@/lib/tour/narration";
import { getFullNarrationText, getTourNarration } from "@/lib/tour/narrationScripts";
import {
  RINGKASAN_FACT_KEY,
  RINGKASAN_KEYS,
  formatRingkasan,
  ringkasanFacts,
  type RingkasanAngka,
} from "@/lib/tour/ringkasan";
import { Summary, type TourSummaryApiResponse } from "@/components/tour/Summary";
import { SummaryPrintSheet } from "@/components/tour/SummaryPrintSheet";

const BASELINE_FINGERPRINT =
  "95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920";
const noop = (): void => undefined;

function angka(key: RingkasanAngka["key"], value: number): RingkasanAngka {
  const base = {
    lapangan: { label: "Laporan lapangan diverifikasi", satuan: "laporan", format: "angka" },
    warga: { label: "Warga terdampak (perkiraan)", satuan: "jiwa", format: "angka" },
    pengungsi: { label: "Warga mengungsi (perkiraan)", satuan: "jiwa", format: "angka" },
    koordinasi: { label: "Koordinasi MDMC terkirim", satuan: "pesan", format: "angka" },
    hoaks: { label: "Hoaks diklarifikasi", satuan: "klarifikasi", format: "angka" },
    donasi: { label: "Donasi Lazismu tercatat (fiktif)", satuan: "rupiah", format: "rupiah" },
  } as const;
  return { key, value, ...base[key] };
}

const SAMPLE: TourSummaryApiResponse = {
  ok: true,
  seed: 7,
  worldTime: "2026-12-07T22:00:00+07:00",
  lastBeat: "akhir",
  fingerprint: "ab".repeat(32),
  totalEvents: 11,
  chaptersCompleted: 20,
  totalChapters: 20,
  orgUnitsCount: 5,
  aumAssetsCount: 6,
  unknownCapacityCount: 2,
  highlights: { activeResponseClass: "B", nightQuakeMagnitude: 6.1 },
  ringkasan: [
    angka("lapangan", 3),
    angka("warga", 4321),
    angka("pengungsi", 987),
    angka("koordinasi", 6),
    angka("hoaks", 2),
    angka("donasi", 1500000),
  ],
  dataStatus: "SIMULASI",
};

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

/** Mengekstrak teks `Tj` heksa dari aliran isi halaman PDF (huruf standar pdf-lib → WinAnsi/Latin-1). */
function pdfPageText(doc: PDFDocument, index: number): string {
  const page = doc.getPage(index);
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents];
  let raw = "";
  for (const stream of streams) {
    if (stream instanceof PDFRawStream) {
      raw += Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
    }
  }
  const out: string[] = [];
  for (const m of raw.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) {
    out.push(Buffer.from(m[1] ?? "", "hex").toString("latin1"));
  }
  return out.join("\n");
}

describe("N19-5 · Ringkasan: 6 angka dari satu sumber fakta (G18)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  async function eventCount(type: string): Promise<number> {
    const rows = await conn.db.select({ type: worldEvents.type }).from(worldEvents);
    return rows.filter((r) => r.type === type).length;
  }

  it("getTourSummary memuat tepat 6 angka berurutan, semuanya > 0, pada 22:00", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const summary = await getTourSummary(conn.db);
    expect(summary.ringkasan.map((r) => r.key)).toEqual([...RINGKASAN_KEYS]);
    expect(summary.ringkasan).toHaveLength(6);
    for (const r of summary.ringkasan) {
      expect(Number.isFinite(r.value), r.key).toBe(true);
      expect(r.value, r.key).toBeGreaterThan(0);
      expect(r.label.length, r.key).toBeGreaterThan(5);
      expect(r.satuan.length, r.key).toBeGreaterThan(1);
    }
  });

  it("setiap angka sama dengan hitungan independen dari peristiwa dunia / highlights (bukan angka ketikan)", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const summary = await getTourSummary(conn.db);
    const byKey = new Map(summary.ringkasan.map((r) => [r.key, r.value]));
    expect(byKey.get("lapangan")).toBe(await eventCount("field.report.verified"));
    expect(byKey.get("koordinasi")).toBe(
      (await eventCount("koordinasi.sent")) + (await eventCount("koordinasi.asistensi_pp"))
    );
    expect(byKey.get("hoaks")).toBe(await eventCount("klarifikasi.drafted"));
    expect(byKey.get("warga")).toBe(summary.highlights.combinedAffected);
    expect(byKey.get("pengungsi")).toBe(summary.highlights.combinedDisplaced);
    expect(byKey.get("donasi")).toBe(summary.highlights.donasiCashIdr);
  });

  it("angka yang datanya belum ada ditahan (tidak pernah 0) dan hasil deterministik; sidik jejak tetap baseline", async () => {
    await resetWorld(conn.db, 2026);
    const awal = await getTourSummary(conn.db);
    expect(awal.ringkasan).toEqual([]);

    await advanceTo(conn.db, "09:00");
    const siang = await getTourSummary(conn.db);
    const keys = siang.ringkasan.map((r) => r.key);
    expect(keys).toContain("lapangan");
    expect(keys).toContain("warga");
    expect(keys).not.toContain("donasi");
    expect(keys).not.toContain("hoaks");
    for (const r of siang.ringkasan) expect(r.value).toBeGreaterThan(0);

    await advanceTo(conn.db, "22:00");
    const a = await getTourSummary(conn.db);
    const b = await getTourSummary(conn.db);
    expect(a.ringkasan).toEqual(b.ringkasan);
    expect((await computeFingerprint(conn.db)).fingerprint).toBe(BASELINE_FINGERPRINT);
  });

  it("ringkasanFacts: kunci datar sumX, nilai angka, tanpa 0/NaN untuk angka yang tak ada", () => {
    const facts = ringkasanFacts(SAMPLE.ringkasan);
    expect(Object.keys(facts).sort()).toEqual(Object.values(RINGKASAN_FACT_KEY).sort());
    expect(facts.sumWarga).toBe(4321);
    expect(facts.sumCashIdr).toBe(1500000);
    const sebagian = ringkasanFacts([angka("warga", 10)]);
    expect(Object.keys(sebagian)).toEqual(["sumWarga"]);
  });

  it("formatRingkasan: pemisah ribuan id-ID dan awalan Rp hanya untuk rupiah", () => {
    expect(formatRingkasan(angka("warga", 9187))).toBe("9.187");
    expect(formatRingkasan(angka("lapangan", 1))).toBe("1");
    expect(formatRingkasan(angka("donasi", 95000000))).toBe("Rp 95.000.000");
  });
});

describe("N19-5 · Narasi Ringkasan berfakta (G8/G18)", () => {
  const bodyWords = TOUR_RINGKASAN_NARASI.body
    .replace(/\{\{[^}]*\}\}/g, "x")
    .split(/\s+/)
    .filter(Boolean);

  it("body ≤ 60 kata, judul dari indeks, dan memuat ≥ 2 kalimat bebas-placeholder", () => {
    expect(bodyWords.length).toBeLessThanOrEqual(60);
    expect(TOUR_RINGKASAN_NARASI.title).toBe(TOUR_RINGKASAN.judul);
    const aman = splitNarrationSentences(TOUR_RINGKASAN_NARASI.body).filter(
      (s) => placeholderKeys(s).length === 0
    );
    expect(aman.length).toBeGreaterThanOrEqual(2);
  });

  it("placeholder hanya kunci fakta Ringkasan; tidak ada digit/angka-berunit yang diketik", () => {
    const allowed = new Set(Object.values(RINGKASAN_FACT_KEY));
    for (const key of placeholderKeys(TOUR_RINGKASAN_NARASI.body)) {
      expect(allowed.has(key), key).toBe(true);
    }
    const stripped = TOUR_RINGKASAN_NARASI.body.replace(/\{\{[^}]*\}\}/g, "");
    expect(stripped).not.toMatch(/\d/);
    expect(stripped).not.toMatch(
      /\b(satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|puluh|belas|ratus|ribu|juta)\s+(kalurahan|kabupaten|jiwa|unit|menit|detik|bagian|aturan|relawan|posyan|paket|simpul|tingkat|persen|bab|pwm|laporan|hoaks|koordinasi|warga)\b/i
    );
  });

  it("fakta lengkap → semua kalimat terisi tanpa kurung kurawal/NaN/undefined; fakta kosong → hanya kalimat aman", () => {
    const full = renderNarasi(TOUR_RINGKASAN_NARASI, ringkasanFacts(SAMPLE.ringkasan));
    expect(full.waiting).toBe(false);
    expect(full.withheld).toBe(0);
    expect(full.body).not.toMatch(/[{}]|NaN|undefined|…|\.\.\./);
    expect(full.body).toContain("4.321");
    expect(full.body).toContain("Rp 1.500.000");

    const kosong = renderNarasi(TOUR_RINGKASAN_NARASI, {});
    expect(kosong.sentences.length).toBeGreaterThanOrEqual(2);
    for (const s of kosong.sentences) expect(s).not.toMatch(/[{}]|NaN|undefined/);
    expect(kosong.withheld).toBeGreaterThanOrEqual(1);
  });

  it("naskah suara 'summary' = kalimat body bebas-placeholder (satu sumber teks), > 80 karakter", () => {
    const aman = splitNarrationSentences(TOUR_RINGKASAN_NARASI.body).filter(
      (s) => placeholderKeys(s).length === 0
    );
    expect([...getTourNarration("summary").sentences]).toEqual(aman);
    expect(getFullNarrationText("summary").length).toBeGreaterThan(80);
    expect(getFullNarrationText("summary")).not.toMatch(/\d|tiga puluh delapan|dua puluh bab/i);
  });
});

describe("N19-5 · Layar Ringkasan & lembar cetak (G16/G18)", () => {
  it("Summary: 6 petak angka, konstelasi 14/14, tombol cetak, PDF, ulangi, Kesiapan Pilot, dan 14 tautan Coba sendiri", () => {
    const html = renderToStaticMarkup(
      React.createElement(Summary, { summary: SAMPLE, onRestartTour: noop, onJumpToChapter: noop })
    );
    for (const key of RINGKASAN_KEYS) {
      expect(html, key).toContain(`data-testid="summary-num-${key}"`);
    }
    expect(html).toContain("4.321");
    expect(html).toContain("Rp 1.500.000");
    expect(html).toContain('data-testid="summary-constellation"');
    expect(html).toContain("14 / 14");
    expect(html).toContain('data-testid="summary-print-btn"');
    expect(html).toContain('data-testid="summary-pdf-download-btn"');
    expect(html).toContain('href="/api/v1/docs/export?type=ringkasan_hari&amp;format=pdf"');
    expect(html).toContain('data-testid="summary-restart-btn"');
    expect(html).toMatch(/data-testid="summary-pilot-link"[^>]*href="\/kesiapan-pilot"|href="\/kesiapan-pilot"[^>]*data-testid="summary-pilot-link"/);
    expect(count(html, 'data-testid="summary-try-')).toBe(TOUR_MODULES_14.length);
    for (const mod of TOUR_MODULES_14) {
      expect(html, mod.id).toContain(`data-testid="summary-try-${mod.id}"`);
      // G18: "Coba sendiri" membuka modul pada keadaan hari tur (Simulasi + jam dunia), bukan rute polos.
      expect(html, mod.id).toContain(`href="${buildSummaryHandoffHref(mod.route)}"`);
      expect(html, mod.id).toContain("from=tur-ringkasan");
    }
    expect(html).toContain("SIMULASI");
  });

  it("Summary: tanpa literal cadangan (seed/jumlah peristiwa dari data) dan tanpa 0/NaN/undefined", () => {
    const html = renderToStaticMarkup(
      React.createElement(Summary, { summary: SAMPLE, onRestartTour: noop, onJumpToChapter: noop })
    );
    expect(html).not.toContain("2026");
    expect(html).not.toMatch(/\b5[.,]9\b/);
    expect(html).not.toMatch(/NaN|undefined|…|>\s*0\s*</);
    expect(html).not.toMatch(/38 PWM/);
    expect(html).toContain("6,1");
  });

  it("Summary: angka yang ditahan tampil 'menunggu data', bukan 0", () => {
    const sebagian: TourSummaryApiResponse = { ...SAMPLE, ringkasan: [angka("warga", 4321)] };
    const html = renderToStaticMarkup(
      React.createElement(Summary, { summary: sebagian, onRestartTour: noop, onJumpToChapter: noop })
    );
    expect(html).toContain('data-testid="summary-num-warga"');
    expect(html).toContain('data-testid="summary-num-donasi"');
    expect(html).toContain("menunggu data");
    expect(html).not.toMatch(/>\s*Rp 0\s*</);
    expect(html).not.toMatch(/>\s*0\s*</);
  });

  it("SummaryPrintSheet: 2 halaman terang, watermark DRAF · SIMULASI, 6 angka, kronologi 20 bab, sidik jejak", () => {
    const html = renderToStaticMarkup(React.createElement(SummaryPrintSheet, { summary: SAMPLE }));
    expect(html).toContain('id="summary-print-sheet"');
    expect(html).toContain('data-print-page="1"');
    expect(html).toContain('data-print-page="2"');
    expect(count(html, "data-print-page=")).toBe(2);
    expect(html).toContain("DRAF · SIMULASI");
    for (const key of RINGKASAN_KEYS) expect(html, key).toContain(`data-print-num="${key}"`);
    expect(html).toContain("4.321");
    expect(html).toContain("Rp 1.500.000");
    expect(html).toContain(SAMPLE.fingerprint);
    for (const e of TOUR_INDEX) {
      expect(html, `bab ${e.bab}`).toContain(`data-print-bab="${e.bab}"`);
    }
    expect(html).toContain("Internal MDMC (usulan)");
    expect(html).not.toMatch(/NaN|undefined/);
  });
});

describe("N19-5 · PDF Ringkasan Hari memuat 6 angka yang sama (satu sumber)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("teks halaman 1 PDF memuat label dan nilai terformat dari getTourSummary().ringkasan", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const summary: TourSummaryResult = await getTourSummary(conn.db);
    const bytes = await generateRingkasanHariTwoPagePdf(conn.db);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    const page1 = pdfPageText(doc, 0);
    expect(page1.length).toBeGreaterThan(200);
    expect(summary.ringkasan).toHaveLength(6);
    for (const r of summary.ringkasan) {
      expect(page1, r.key).toContain(formatRingkasan(r));
      expect(page1.toLowerCase(), r.key).toContain((r.label.split(" ")[0] ?? "").toLowerCase());
    }
    expect(page1).toContain("Internal MDMC (usulan)");
    expect(pdfPageText(doc, 1)).toContain("DRAF");
  });
});
