import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { PDFDocument } from "pdf-lib";
import {
  createDb,
  ensureSchema,
  resetGlobalDbForTests,
  type DbConnection,
} from "@/db";
import { seedDatabase } from "@/db/seed";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import {
  getChapterFacts,
  getTourSummary,
  getWorldOperationalFacts,
} from "@/lib/world/facts";
import {
  TOUR_CHAPTERS,
  TOUR_MODULES_14,
  getTourChapter,
  renderNarrativeLines,
} from "@/lib/tour/chapters";
import { loadPresenterNotes } from "@/lib/tour/presenterNotes";
import { DOC_WATERMARK, exportDraftDocument } from "@/lib/docs/generator";
import { GET as exportDocGet } from "@/app/api/v1/docs/export/route";
import { GET as tourNotesGet } from "@/app/api/v1/tour/notes/route";

describe("S-11 Tur 20 Bab — Facts, Narasi Tanpa Hardcode, Naskah Presenter, & PDF 2 Halaman", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("mendefinisikan tepat 20 bab tur dan 14 modul konstelasi sesuai MASTER-PROMPT §6", () => {
    expect(TOUR_CHAPTERS).toHaveLength(20);
    expect(TOUR_MODULES_14).toHaveLength(14);

    for (let i = 1; i <= 20; i += 1) {
      const ch = getTourChapter(i);
      expect(ch).toBeDefined();
      expect(ch?.bab).toBe(i);
      expect(ch?.steps.length).toBeGreaterThanOrEqual(1);
      expect(ch?.moduleIds.length).toBeGreaterThanOrEqual(1);
      for (const modId of ch?.moduleIds ?? []) {
        expect(TOUR_MODULES_14.some((m) => m.id === modId)).toBe(true);
      }
    }
  });

  it("renderNarrativeLines menahan baris dengan placeholder yang belum ada (tidak pernah 0/NaN/undefined/...)", () => {
    const templates = [
      "Terdampak {{slemanAffected}} jiwa di {{slemanKalurahanCount}} kalurahan.",
      "Pengungsi gabungan: {{combinedDisplaced}} jiwa.",
      "Nilai rusak: {{badNum}} dan {{emptyStr}}.",
    ];

    const rendered = renderNarrativeLines(templates, {
      slemanAffected: 2185,
      slemanKalurahanCount: 5,
      badNum: Number.NaN,
      emptyStr: "",
    });

    expect(rendered).toHaveLength(1);
    expect(rendered[0]).toBe("Terdampak 2.185 jiwa di 5 kalurahan.");
    expect(rendered.join(" ")).not.toMatch(/NaN|undefined|\.\.\.|\{\{/);
  });

  it("seluruh 20 bab pada jam 22:00 menghasilkan narasi terisi lengkap dari facts.ts tanpa angka kosong atau placeholder mentah", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const fpBefore = await computeFingerprint(conn.db);
    const opFacts = await getWorldOperationalFacts(conn.db);

    for (const ch of TOUR_CHAPTERS) {
      const cf = await getChapterFacts(conn.db, ch.bab);
      expect(cf.done).toBe(true);
      expect(cf.missing).toHaveLength(0);

      const lines = renderNarrativeLines(ch.narrativeTemplates, cf.facts);
      expect(lines.length).toBeGreaterThanOrEqual(1);
      for (const line of lines) {
        expect(line).not.toContain("{{");
        expect(line).not.toContain("undefined");
        expect(line).not.toContain("NaN");
        expect(line).not.toContain("...");
      }
    }

    // Pastikan angka Bab 8, Bab 14, Bab 17, Bab 19 cocok 100% dengan opFacts (Single Source of Truth)
    const bab8 = await getChapterFacts(conn.db, 8);
    expect(bab8.facts.slemanAffected).toBe(opFacts.slemanImpact?.affectedPeople);
    expect(bab8.facts.slemanDisplaced).toBe(opFacts.slemanImpact?.displacedPeople);

    const bab14 = await getChapterFacts(conn.db, 14);
    expect(bab14.facts.combinedAffected).toBe(opFacts.combinedImpact?.affectedPeople);
    expect(bab14.facts.combinedDisplaced).toBe(opFacts.combinedImpact?.displacedPeople);

    const bab17 = await getChapterFacts(conn.db, 17);
    expect(bab17.facts.lazismuCashIdr).toBe(opFacts.lazismu?.donasiCashIdr);
    expect(bab17.facts.lazismuNaturaPackages).toBe(opFacts.lazismu?.donasiNaturaPackages);

    const bab19 = await getChapterFacts(conn.db, 19);
    expect(bab19.facts.combinedAffected).toBe(opFacts.combinedImpact?.affectedPeople);

    // Membaca facts tidak boleh mengubah fingerprint dunia
    const fpAfter = await computeFingerprint(conn.db);
    expect(fpAfter.fingerprint).toBe(fpBefore.fingerprint);
  });

  it("parser docs/NASKAH-PRESENTER.md memuat 20 bab, ringkasan 22:00, Q&A pimpinan, dan naskah penutup", () => {
    const notes = loadPresenterNotes();
    expect(notes.title).toContain("Satu Hari di MDMC DIY");
    expect(notes.chapters).toHaveLength(20);
    expect(notes.chapters[0]?.bab).toBe(1);
    expect(notes.chapters[0]?.katakan.length).toBeGreaterThan(20);
    expect(notes.chapters[0]?.pesanKunci.length).toBeGreaterThan(10);
    expect(notes.chapters[19]?.bab).toBe(20);
    expect(notes.summary.katakan.length).toBeGreaterThan(20);
    expect(notes.qaItems.length).toBeGreaterThanOrEqual(5);
    expect(notes.openingScript.length).toBeGreaterThan(40);
    expect(notes.closingScript.length).toBeGreaterThan(40);
  });

  it("ekspor PDF Ringkasan Hari (ringkasan_hari) tepat 2 halaman, berwatermark DRAF · SIMULASI, dan menjaga fingerprint", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const fpBefore = await computeFingerprint(conn.db);
    const summary = await getTourSummary(conn.db);

    const exported = await exportDraftDocument(conn.db, {
      docKind: "ringkasan_hari",
      format: "pdf",
    });

    expect(exported.format).toBe("pdf");
    expect(exported.watermark).toBe(DOC_WATERMARK);
    expect(exported.mimeType).toBe("application/pdf");
    expect(exported.buffer.byteLength).toBeGreaterThan(1500);

    const pdfDoc = await PDFDocument.load(exported.buffer);
    expect(pdfDoc.getPageCount()).toBe(2);
    expect(pdfDoc.getTitle()).toContain(DOC_WATERMARK);
    expect(summary.chaptersCompleted).toBe(20);

    const fpAfter = await computeFingerprint(conn.db);
    expect(fpAfter.fingerprint).toBe(fpBefore.fingerprint);
  });

  it("endpoint HTTP /api/v1/tour/notes dan /api/v1/docs/export?type=ringkasan_hari&format=pdf berjalan sukses", async () => {
    const prevDbUrl = process.env.MDIS_DB_URL;
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();

    try {
      const notesRes = await tourNotesGet();
      expect(notesRes.status).toBe(200);
      const notesJson = (await notesRes.json()) as {
        ok: boolean;
        chapters: unknown[];
        qaItems: unknown[];
      };
      expect(notesJson.ok).toBe(true);
      expect(notesJson.chapters).toHaveLength(20);
      expect(notesJson.qaItems.length).toBeGreaterThanOrEqual(5);

      const pdfRes = await exportDocGet(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/docs/export?type=ringkasan_hari&format=pdf"
        )
      );
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers.get("content-type")).toBe("application/pdf");
      expect(pdfRes.headers.get("x-mdis-watermark")).toBe(DOC_WATERMARK);
      const bytes = new Uint8Array(await pdfRes.arrayBuffer());
      const pdfDoc = await PDFDocument.load(bytes);
      expect(pdfDoc.getPageCount()).toBe(2);
    } finally {
      await resetGlobalDbForTests();
      if (prevDbUrl === undefined) {
        delete process.env.MDIS_DB_URL;
      } else {
        process.env.MDIS_DB_URL = prevDbUrl;
      }
    }
  });
});
