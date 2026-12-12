/**
 * N19-4 · Narasi berfakta 20 bab bergaya GAMADA.
 *
 * Menjaga: body ≤ 60 kata, 2–3 butir `happened`, `caps` ≥ jumlah langkah `caption`,
 * tanpa angka dinamis yang diketik (semua lewat placeholder `facts.ts`), kalimat aman-poster
 * (tanpa placeholder) minimal dua, serta bahwa pada JAM tiap bab seluruh kalimat terisi dari
 * dunia simulasi (tak ada kalimat tertahan) tanpa mengubah sidik jejak.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbConnection } from "@/db";
import { seedDatabase } from "@/db/seed";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { getChapterFacts } from "@/lib/world/facts";
import { TOUR_INDEX, TOUR_TOTAL_BAB } from "@/lib/tour/index";
import { TOUR_NARASI, getNarasi } from "@/lib/tour/narasiBab";
import { getTourScript } from "@/lib/tour/scripts";
import {
  fillText,
  placeholderKeys,
  renderNarasi,
  splitNarrationSentences,
} from "@/lib/tour/narration";
import { getTourNarration } from "@/lib/tour/narrationScripts";

const BASELINE_FINGERPRINT = "95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920";

const CLOCK_LABEL = /\b\d{1,2}[:.]\d{2}\b/g;
const NUMBER_WORD_WITH_UNIT =
  /\b(satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|puluh|belas|ratus|ribu|juta)\s+(kalurahan|kabupaten|jiwa|unit|menit|detik|bagian|aturan|relawan|posyan|paket|simpul|tingkat|karakter|kilometer|liter|milidetik|tenaga|kebutuhan|persen)\b/i;

function withoutPlaceholders(text: string): string {
  return text.replace(/\{\{[^}]*\}\}/g, " ");
}

function wordCount(text: string): number {
  return text
    .replace(/\{\{[^}]*\}\}/g, "X")
    .split(/\s+/)
    .filter((w) => w.length > 0).length;
}

function allTexts(bab: number): string[] {
  const n = getNarasi(bab);
  return [n.body, ...n.happened, ...n.caps];
}

describe("N19-4 · narasi 20 bab (bentuk dan gaya)", () => {
  it("ada tepat 20 narasi, judul dari indeks tunggal, tanpa judul ganda", () => {
    expect(Object.keys(TOUR_NARASI)).toHaveLength(TOUR_TOTAL_BAB);
    for (const e of TOUR_INDEX) {
      const n = getNarasi(e.bab);
      expect(n.title).toBe(e.judul);
    }
  });

  it("body ≤ 60 kata; happened 2–3 butir; caps tidak kosong", () => {
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      const n = getNarasi(bab);
      expect(wordCount(n.body), `bab ${bab} body`).toBeLessThanOrEqual(60);
      expect(wordCount(n.body), `bab ${bab} body terlalu pendek`).toBeGreaterThanOrEqual(25);
      expect(n.happened.length, `bab ${bab} happened`).toBeGreaterThanOrEqual(2);
      expect(n.happened.length, `bab ${bab} happened`).toBeLessThanOrEqual(3);
      expect(n.caps.length, `bab ${bab} caps`).toBeGreaterThanOrEqual(2);
      for (const cap of n.caps) expect(cap.trim().length).toBeGreaterThan(5);
    }
  });

  it("kalimat pendek: tak ada kalimat body lebih dari 28 kata", () => {
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      for (const s of splitNarrationSentences(getNarasi(bab).body)) {
        expect(wordCount(s), `bab ${bab}: ${s}`).toBeLessThanOrEqual(28);
      }
    }
  });

  it("minimal dua kalimat body tanpa placeholder (aman untuk poster dan suara tanpa fakta)", () => {
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      const free = splitNarrationSentences(getNarasi(bab).body).filter(
        (s) => placeholderKeys(s).length === 0
      );
      expect(free.length, `bab ${bab}`).toBeGreaterThanOrEqual(2);
      for (const s of free) expect(s.length).toBeGreaterThan(10);
    }
  });

  it("naskah poster/suara statis = kalimat body tanpa placeholder (satu sumber teks)", () => {
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      const expected = splitNarrationSentences(getNarasi(bab).body).filter(
        (s) => placeholderKeys(s).length === 0
      );
      expect([...getTourNarration(bab).sentences]).toEqual(expected);
    }
  });

  it("tanpa angka dinamis yang diketik: tak ada digit di luar placeholder dan label jam", () => {
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      for (const text of allTexts(bab)) {
        const stripped = withoutPlaceholders(text).replace(CLOCK_LABEL, "");
        expect(stripped, `bab ${bab}: ${text}`).not.toMatch(/\d/);
        expect(stripped, `bab ${bab}: ${text}`).not.toMatch(NUMBER_WORD_WITH_UNIT);
      }
    }
  });

  it("tak ada kurung kurawal sisa selain placeholder ganda yang sah", () => {
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      for (const text of allTexts(bab)) {
        const stripped = withoutPlaceholders(text);
        expect(stripped, `bab ${bab}: ${text}`).not.toMatch(/[{}]/);
      }
    }
  });

  it("tak ada nama orang diketik: tokoh benang cerita hanya lewat {{storyName}}; jabatan tanpa nama", () => {
    const threadBabs = new Set<number>();
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      const used = allTexts(bab).some((t) => placeholderKeys(t).includes("storyName"));
      if (used) threadBabs.add(bab);
    }
    // Benang cerita: bab lahar, kaji cepat, kebutuhan, Kelas C, QRD, Posyan, dan SITREP penutup.
    for (const bab of [6, 7, 9, 10, 11, 13, 19]) expect(threadBabs.has(bab), `bab ${bab}`).toBe(true);
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      for (const text of allTexts(bab)) {
        expect(text, `bab ${bab}`).not.toMatch(/\b(Bapak|Ibu|Pak|Bu|Dr\.|Prof\.|H\.|Hj\.)\s+[A-Z]/);
      }
    }
  });

  it("caps ≥ jumlah langkah caption; indeks caption berurutan dari 0 dan valid", () => {
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      const captionOps = getTourScript(bab).filter((o) => o.op === "caption");
      const n = getNarasi(bab);
      expect(n.caps.length, `bab ${bab}`).toBeGreaterThanOrEqual(captionOps.length);
      captionOps.forEach((op, i) => {
        if (op.op !== "caption") return;
        expect(op.cap, `bab ${bab} caption #${i}`).toBe(i);
        expect(op.cap).toBeLessThan(n.caps.length);
      });
    }
  });

  it("fillText menahan kalimat bila fakta kosong dan tak pernah mencetak undefined/NaN/{}", () => {
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      const out = renderNarasi(getNarasi(bab), {});
      expect(out.body).not.toMatch(/[{}]|undefined|NaN|…|\.\.\./);
      for (const line of [...out.happened, ...out.caps]) {
        expect(line).not.toMatch(/[{}]|undefined|NaN|…|\.\.\./);
      }
      expect(out.waiting).toBe(false); // dua kalimat tanpa placeholder selalu tampil
    }
    expect(fillText("Terdampak {{slemanAffected}} jiwa.", {})).toBeNull();
  });
});

describe("N19-4 · narasi terisi dari fakta dunia pada jam tiap bab", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("pada jam bab: tak ada kalimat/butir/caption tertahan, tak ada sisa placeholder, sidik jejak aman", async () => {
    await resetWorld(conn.db, 2026);
    for (const e of TOUR_INDEX) {
      await advanceTo(conn.db, e.waktu);
      const cf = await getChapterFacts(conn.db, e.bab);
      const out = renderNarasi(getNarasi(e.bab), cf.facts);
      expect(out.waiting, `bab ${e.bab} menunggu`).toBe(false);
      expect(out.withheld, `bab ${e.bab} tertahan`).toBe(0);
      for (const text of [out.body, ...out.happened, ...out.caps]) {
        expect(text, `bab ${e.bab}`).not.toMatch(/[{}]|undefined|NaN|…|\.\.\./);
      }
    }
    await advanceTo(conn.db, "22:00");
    const fp = await computeFingerprint(conn.db);
    expect(fp.fingerprint).toBe(BASELINE_FINGERPRINT);
  });

  it("angka narasi bab 8/14/17/19 identik dengan fakta terformat (Satu Dunia, Satu Angka)", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const fmt = (v: unknown): string => Number(v).toLocaleString("id-ID");
    const f8 = await getChapterFacts(conn.db, 8);
    const b8 = renderNarasi(getNarasi(8), f8.facts).body;
    expect(b8).toContain(fmt(f8.facts.slemanAffected));
    expect(b8).toContain(fmt(f8.facts.slemanDisplaced));

    const f14 = await getChapterFacts(conn.db, 14);
    const b14 = renderNarasi(getNarasi(14), f14.facts).body;
    expect(b14).toContain(fmt(f14.facts.combinedAffected));
    expect(b14).toContain(fmt(f14.facts.combinedDisplaced));

    const f17 = await getChapterFacts(conn.db, 17);
    const b17 = renderNarasi(getNarasi(17), f17.facts).body;
    expect(b17).toContain(`Rp ${fmt(f17.facts.lazismuCashIdr)}`);

    const f19 = await getChapterFacts(conn.db, 19);
    const b19 = renderNarasi(getNarasi(19), f19.facts).body;
    expect(b19).toContain(fmt(f19.facts.combinedAffected));
  });

  it("tokoh benang cerita berasal dari personel fiktif dunia (bukan diketik)", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "08:10");
    const f6 = await getChapterFacts(conn.db, 6);
    expect(typeof f6.facts.storyName).toBe("string");
    expect(String(f6.facts.storyName).length).toBeGreaterThan(3);
    const out = renderNarasi(getNarasi(6), f6.facts);
    expect(out.body).toContain(String(f6.facts.storyName));
  });
});
