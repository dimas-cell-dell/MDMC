import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbConnection } from "@/db";
import { seedDatabase } from "@/db/seed";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import {
  TOUR_CHAPTER_SPECS,
  getChapterFacts,
  getTourSummary,
} from "@/lib/world/facts";
import {
  TOUR_INDEX,
  TOUR_RINGKASAN,
  formatWaktuTitik,
  getTourIndexEntry,
  tourBabUntukModul,
  tourChronologyLines,
} from "@/lib/tour/index";
import {
  TOUR_CHAPTERS,
  TOUR_MODULES_14,
  formatFactValue,
  renderNarrativeLines,
} from "@/lib/tour/chapters";
import {
  TOUR_NARRATION_SCRIPTS,
  getTourNarration,
  splitNarrationSentences,
} from "@/lib/tour/narrationScripts";
import { loadPresenterNotes } from "@/lib/tour/presenterNotes";
import {
  NARASI_MENUNGGU,
  fillLines,
  fillText,
  hasFacts,
  renderNarasi,
  type TourNarasi,
} from "@/lib/tour/narration";

const BASELINE_FINGERPRINT =
  "95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920";

const ROOT = process.cwd();

function readRepoFile(...segments: string[]): string {
  return fs.readFileSync(path.join(ROOT, ...segments), "utf8");
}

/** Mengambil heading `### Bab n · HH.MM — judul` dari berkas markdown. */
function parseBabHeadings(markdown: string): Array<{ bab: number; waktu: string; judul: string }> {
  const out: Array<{ bab: number; waktu: string; judul: string }> = [];
  const re = /^###\s+Bab\s+(\d+)\s*·\s*([0-9.:]+)\s*—\s*(.+?)\s*$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(markdown.replace(/\r\n/g, "\n"))) !== null) {
    out.push({
      bab: Number.parseInt(m[1] ?? "0", 10),
      waktu: (m[2] ?? "").replace(".", ":"),
      judul: m[3] ?? "",
    });
  }
  return out;
}

describe("N19-1 · Indeks tunggal tur (TOUR_INDEX)", () => {
  it("memuat tepat 20 bab unik, berurutan 1..20, dengan jam HH:MM yang naik tegas", () => {
    expect(TOUR_INDEX).toHaveLength(20);
    expect(TOUR_INDEX.map((e) => e.bab)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));

    const judul = TOUR_INDEX.map((e) => e.judul);
    expect(new Set(judul).size).toBe(20);
    for (const j of judul) expect(j.trim().length).toBeGreaterThan(5);

    let prev = -1;
    for (const e of TOUR_INDEX) {
      expect(e.waktu).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
      const minutes = Number.parseInt(e.waktu.slice(0, 2), 10) * 60 + Number.parseInt(e.waktu.slice(3), 10);
      expect(minutes).toBeGreaterThan(prev);
      prev = minutes;
      expect(e.modul.length).toBeGreaterThanOrEqual(1);
    }
    expect(TOUR_INDEX[0]?.waktu).toBe("05:30");
    expect(TOUR_INDEX[19]?.waktu).toBe("21:30");
    expect(TOUR_RINGKASAN.waktu).toBe("22:00");
    expect(TOUR_RINGKASAN.judul).toBe('Ringkasan "Hari ini di MDMC DIY"');
  });

  it("mempertahankan 20 judul, jam, dan modul yang sudah berlaku sebelum N19", () => {
    const expected: Array<[number, string, string, string[]]> = [
      [1, "05:30", "Hujan lebat di lereng Merapi", ["peta"]],
      [2, "05:50", "Tingkat Siaga MDMC naik", ["siaga"]],
      [3, "06:05", "Aturan disahkan, Pusat mengabari Wilayah", ["aturan", "jalur"]],
      [4, "06:20", "Instruksi siaga lewat jalur pimpinan", ["jalur"]],
      [5, "06:51", "Ranting bersiap, satu belum menjawab", ["jalur"]],
      [6, "08:10", "Lahar dingin menerjang", ["field"]],
      [7, "08:30", "Kaji cepat 3–12 jam", ["asesmen"]],
      [8, "09:00", "Berapa yang terdampak", ["dampak"]],
      [9, "09:15", "Kebutuhan: dari angka ke orang", ["kebutuhan"]],
      [10, "09:30", "Kelas Respons C, Poskorda dibentuk", ["kelas", "posko"]],
      [11, "10:00", "Unit terdekat bergerak", ["qrd"]],
      [12, "10:40", 'Hoaks "Merapi erupsi besar"', ["meal"]],
      [13, "11:30", "Posyan dibuka di amal usaha", ["posko"]],
      [14, "13:00", "Banjir Opak meluas ke Bantul", ["peta", "dampak"]],
      [15, "13:20", "Kelas B disahkan PWM, Poskorwil", ["kelas", "posko", "jalur"]],
      [16, "14:00", "Relawan lintas daerah dan ortom", ["posko"]],
      [17, "15:00", "Lazismu dan logistik", ["lazismu"]],
      [18, "16:30", "Suara warga dan kelompok rentan", ["meal"]],
      [19, "19:00", "Rapat harian dan SITREP #1", ["sitrep"]],
      [20, "21:30", "Malam: gempa M5,9 dan sinyal putus", ["qrd"]],
    ];
    for (const [bab, waktu, judul, modul] of expected) {
      const entry = getTourIndexEntry(bab);
      expect(entry?.waktu).toBe(waktu);
      expect(entry?.judul).toBe(judul);
      expect([...(entry?.modul ?? [])]).toEqual(modul);
    }
  });

  it("getTourIndexEntry menolak bab di luar 1..20 dan nilai tak bulat", () => {
    for (const bad of [0, -1, 21, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(getTourIndexEntry(bad)).toBeUndefined();
    }
  });

  it("peta modul↔bab simetris: setiap modul di TOUR_MODULES_14 menyebut bab yang memuatnya, dan ke-14 modul tampil", () => {
    expect(TOUR_MODULES_14).toHaveLength(14);
    const modulIds = new Set(TOUR_MODULES_14.map((m) => m.id));
    for (const e of TOUR_INDEX) {
      for (const id of e.modul) expect(modulIds.has(id)).toBe(true);
    }
    for (const mod of TOUR_MODULES_14) {
      const babs = TOUR_INDEX.filter((e) => (e.modul as readonly string[]).includes(mod.id)).map((e) => e.bab);
      expect(babs.length).toBeGreaterThanOrEqual(1);
      expect([...mod.chapters]).toEqual(babs);
      expect(tourBabUntukModul(mod.id)).toEqual(babs);
    }
  });

  it("formatWaktuTitik mengubah HH:MM menjadi HH.MM", () => {
    expect(formatWaktuTitik("05:30")).toBe("05.30");
    expect(formatWaktuTitik("21:30")).toBe("21.30");
  });
});

describe("N19-1 · Semua konsumen membaca judul/jam/modul dari indeks (tak ada judul ganda)", () => {
  it("TOUR_CHAPTERS (chapters.ts) identik dengan indeks", () => {
    expect(TOUR_CHAPTERS).toHaveLength(20);
    for (const e of TOUR_INDEX) {
      const ch = TOUR_CHAPTERS.find((c) => c.bab === e.bab);
      expect(ch?.title).toBe(e.judul);
      expect(ch?.targetTime).toBe(e.waktu);
      expect([...(ch?.moduleIds ?? [])]).toEqual([...e.modul]);
    }
  });

  it("TOUR_NARRATION_SCRIPTS (narrationScripts.ts) identik dengan indeks, termasuk ringkasan", () => {
    for (const e of TOUR_INDEX) {
      const n = getTourNarration(e.bab);
      expect(n.title).toBe(e.judul);
      expect(n.timeLabel).toBe(`${e.waktu} WIB`);
      expect(n.sentences.length).toBeGreaterThanOrEqual(1);
    }
    const sum = TOUR_NARRATION_SCRIPTS.summary;
    expect(sum.title).toBe(TOUR_RINGKASAN.judul);
    expect(sum.timeLabel).toBe(`${TOUR_RINGKASAN.waktu} WIB`);
  });

  it("TOUR_CHAPTER_SPECS (facts.ts) identik dengan indeks dan setiap bab punya peristiwa wajib", () => {
    expect(TOUR_CHAPTER_SPECS).toHaveLength(20);
    for (const e of TOUR_INDEX) {
      const spec = TOUR_CHAPTER_SPECS.find((s) => s.bab === e.bab);
      expect(spec?.title).toBe(e.judul);
      expect(spec?.targetTime).toBe(e.waktu);
      expect(spec?.requiredEventTypes.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("catatan presenter (presenterNotes.ts) memakai judul dan jam dari indeks", () => {
    const notes = loadPresenterNotes();
    expect(notes.chapters).toHaveLength(20);
    for (const e of TOUR_INDEX) {
      const note = notes.chapters.find((c) => c.bab === e.bab);
      expect(note?.title).toBe(e.judul);
      expect(note?.timeLabel).toBe(formatWaktuTitik(e.waktu));
    }
  });

  it("heading docs/NASKAH-PRESENTER.md dan docs/TUR-20-BAB-SPEC.md cocok dengan indeks", () => {
    for (const file of ["NASKAH-PRESENTER.md", "TUR-20-BAB-SPEC.md"]) {
      const headings = parseBabHeadings(readRepoFile("docs", file));
      expect(headings, file).toHaveLength(20);
      for (const e of TOUR_INDEX) {
        const h = headings.find((x) => x.bab === e.bab);
        expect(h?.judul, `${file} bab ${e.bab}`).toBe(e.judul);
        expect(h?.waktu, `${file} bab ${e.bab}`).toBe(e.waktu);
      }
    }
  });

  it("tourChronologyLines (dipakai PDF Ringkasan) memuat jam, nomor bab, dan judul dari indeks", () => {
    const lines = tourChronologyLines();
    expect(lines.length).toBe(10);
    const joined = lines.join("\n");
    for (const e of TOUR_INDEX) {
      expect(joined).toContain(`${e.waktu} Bab ${e.bab} ${e.judul}`);
    }
    expect(joined).not.toMatch(/undefined|NaN|\{\{|\.\.\./);
  });

  it("tidak ada literal judul bab yang diketik ulang di konsumen kode", () => {
    const files = [
      path.join("src", "lib", "tour", "chapters.ts"),
      path.join("src", "lib", "tour", "narrationScripts.ts"),
      path.join("src", "lib", "tour", "presenterNotes.ts"),
      path.join("src", "lib", "world", "facts.ts"),
      path.join("src", "lib", "docs", "generator.ts"),
      ...fs
        .readdirSync(path.join(ROOT, "src", "components", "tour"))
        .filter((f) => f.endsWith(".tsx"))
        .map((f) => path.join("src", "components", "tour", f)),
    ];
    // Membuang tanda kutip/escape agar `Hoaks \"Merapi…\"` dan `'Merapi…'` pun terdeteksi.
    const strip = (s: string): string => s.replace(/\\?["'`]/g, "");
    const cores = [
      ...TOUR_INDEX.map((e) => ({ id: `Bab ${e.bab}`, core: strip(e.judul) })),
      { id: "Ringkasan", core: strip(TOUR_RINGKASAN.judul) },
    ];
    for (const rel of files) {
      const src = strip(fs.readFileSync(path.join(ROOT, rel), "utf8"));
      for (const { id, core } of cores) {
        expect(src.includes(core), `${rel} masih memuat judul ${id}: "${core}"`).toBe(false);
      }
    }
  });
});

describe("N19-1 · hasFacts / fillText (penahanan placeholder belum terisi)", () => {
  it("hasFacts benar bila setiap placeholder punya nilai, termasuk 0 yang sungguh-sungguh", () => {
    expect(hasFacts("Tanpa placeholder.", {})).toBe(true);
    expect(hasFacts("Hujan {rainCurrentMm} mm/jam", { rainCurrentMm: 44 })).toBe(true);
    expect(hasFacts("Unit unknown {n}.", { n: 0 })).toBe(true);
    expect(hasFacts("Dua: {{a}} dan {b}.", { a: "x", b: true })).toBe(true);
    expect(hasFacts("Daftar {list}", { list: ["a", "b"] })).toBe(true);
  });

  it("hasFacts salah untuk nilai yang hilang atau tak layak tampil", () => {
    const text = "Nilai {v} jiwa.";
    const bad: unknown[] = [
      undefined,
      null,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      "",
      "   ",
      "...",
      "…",
      "undefined",
      "NaN",
      "null",
      [],
    ];
    for (const v of bad) {
      expect(hasFacts(text, { v } as never), `nilai ${String(v)}`).toBe(false);
    }
    expect(hasFacts(text, {})).toBe(false);
    expect(hasFacts("{a} dan {b}", { a: 1 })).toBe(false);
    expect(hasFacts("{{a}} dan {{b}}", { a: 1 })).toBe(false);
  });

  it("fillText mengisi dua gaya placeholder dan memformat angka id-ID", () => {
    expect(fillText("Terdampak {slemanAffected} jiwa di {{slemanKalurahanCount}} kalurahan.", {
      slemanAffected: 2185,
      slemanKalurahanCount: 5,
    })).toBe("Terdampak 2.185 jiwa di 5 kalurahan.");
    expect(fillText("Aktif: {ok}; daftar {list}.", { ok: true, list: ["a", "b"] })).toBe(
      "Aktif: Ya; daftar a, b."
    );
    expect(fillText("Tanpa placeholder.", {})).toBe("Tanpa placeholder.");
  });

  it("fillText mengembalikan null (baris ditahan) dan tidak pernah memunculkan 0/NaN/undefined/…", () => {
    const withheld = [
      fillText("Terdampak {x} jiwa.", {}),
      fillText("Terdampak {x} jiwa.", { x: Number.NaN }),
      fillText("Terdampak {x} jiwa.", { x: "" }),
      fillText("Terdampak {x} dan {y}.", { x: 1 }),
      fillText("Terdampak {{x}} jiwa.", { x: undefined as never }),
    ];
    for (const out of withheld) expect(out).toBeNull();
  });

  it("fillText tidak meninggalkan kurung kurawal bila fakta lengkap", () => {
    const out = fillText("A {a}, B {{b}}, C {c}.", { a: 1, b: 2.5, c: "x" });
    expect(out).not.toBeNull();
    expect(out).not.toMatch(/[{}]|undefined|NaN|…|\.\.\./);
  });

  it("fillLines hanya mengembalikan baris yang terisi penuh dan menghitung yang ditahan", () => {
    const result = fillLines(
      ["Terdampak {a} jiwa.", "Pengungsi {b} jiwa.", "Baris tetap."],
      { a: 100 }
    );
    expect(result.lines).toEqual(["Terdampak 100 jiwa.", "Baris tetap."]);
    expect(result.withheld).toBe(1);
  });

  it("renderNarrativeLines (kompatibel) tetap menahan baris tak lengkap, kini lewat mesin yang sama", () => {
    const rendered = renderNarrativeLines(
      ["Terdampak {{a}} jiwa.", "Pengungsi {{b}} jiwa.", "Nilai {{c}}."],
      { a: 2185, c: Number.NaN }
    );
    expect(rendered).toEqual(["Terdampak 2.185 jiwa."]);
    expect(formatFactValue("lazismuCashIdr", 1500000)).toBe("Rp 1.500.000");
  });

  it("splitNarrationSentences tetap diekspor dari narrationScripts dan tidak memotong placeholder bertitik", () => {
    expect(splitNarrationSentences("Satu. Dua! Tiga?")).toEqual(["Satu.", "Dua!", "Tiga?"]);
    const parts = splitNarrationSentences("Nilai {{rain.updated.mm}} tercatat. Selesai.");
    expect(parts).toEqual(["Nilai {{rain.updated.mm}} tercatat.", "Selesai."]);
  });
});

describe("N19-1 · renderNarasi ({ title, body, happened[], caps[] })", () => {
  const narasi: TourNarasi = {
    title: "Judul",
    body: "Terdampak {a} jiwa. Pengungsi {b} jiwa.",
    happened: ["Butir satu {a}.", "Butir dua {b}."],
    caps: ["Caption {a}", "Caption tetap"],
  };

  it("menahan kalimat dan butir yang belum terisi, menyisakan yang lengkap", () => {
    const out = renderNarasi(narasi, { a: 10 });
    expect(out.title).toBe("Judul");
    expect(out.body).toBe("Terdampak 10 jiwa.");
    expect(out.happened).toEqual(["Butir satu 10."]);
    expect(out.caps).toEqual(["Caption 10", "Caption tetap"]);
    expect(out.waiting).toBe(false);
    expect(out.withheld).toBe(2);
  });

  it("memakai kalimat menunggu bila seluruh isi body tertahan", () => {
    const out = renderNarasi(narasi, {});
    expect(out.body).toBe(NARASI_MENUNGGU);
    expect(NARASI_MENUNGGU).toBe("Ringkasan bab tampil setelah data simulasi tersedia.");
    expect(out.waiting).toBe(true);
    expect(out.happened).toEqual([]);
    expect(out.caps).toEqual(["Caption tetap"]);
    expect(`${out.body} ${out.happened.join(" ")} ${out.caps.join(" ")}`).not.toMatch(
      /[{}]|undefined|NaN|…|\.\.\.|\b0\b/
    );
  });

  it("utuh bila seluruh fakta tersedia", () => {
    const out = renderNarasi(narasi, { a: 1, b: 2 });
    expect(out.body).toBe("Terdampak 1 jiwa. Pengungsi 2 jiwa.");
    expect(out.happened).toHaveLength(2);
    expect(out.caps).toHaveLength(2);
    expect(out.withheld).toBe(0);
    expect(out.waiting).toBe(false);
  });
});

describe("N19-1 · Dunia simulasi: fakta bab tidak mengubah sidik jejak", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("judul fakta bab dari API facts sama dengan indeks, dan sidik jejak seed 2026 pukul 22:00 tetap baseline", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const before = await computeFingerprint(conn.db);
    expect(before.fingerprint).toBe(BASELINE_FINGERPRINT);

    for (const e of TOUR_INDEX) {
      const cf = await getChapterFacts(conn.db, e.bab);
      expect(cf.title).toBe(e.judul);
      expect(cf.targetTime).toBe(e.waktu);
      expect(cf.done).toBe(true);
    }
    const summary = await getTourSummary(conn.db);
    expect(summary.totalChapters).toBe(TOUR_INDEX.length);
    expect(summary.chaptersCompleted).toBe(20);

    const after = await computeFingerprint(conn.db);
    expect(after.fingerprint).toBe(BASELINE_FINGERPRINT);
  });

  it("seluruh baris narasi 20 bab terisi tanpa placeholder mentah saat dunia lengkap (pada 22:00)", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    for (const ch of TOUR_CHAPTERS) {
      const cf = await getChapterFacts(conn.db, ch.bab);
      const { lines } = fillLines(ch.narrativeTemplates, cf.facts);
      expect(lines.length).toBeGreaterThanOrEqual(1);
      for (const line of lines) expect(line).not.toMatch(/[{}]|undefined|NaN|…|\.\.\./);
    }
  });
});
