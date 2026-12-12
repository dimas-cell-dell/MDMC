/**
 * N19-4 · DSL langkah Tur 20 Bab (G10): skrip data-driven bertipe per bab.
 *
 * Menjaga bentuk skrip (setClock → world → navigate…), anggaran waktu `wait` terhadap
 * `TOUR_DURASI_BAB_DETIK`, penurunan `chapter.steps` dari skrip, penjadwalan `story`/`caption`,
 * dan audit kait (`audit:tour`) terhadap kode halaman nyata: 0 kait hilang.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROLE_MAP } from "@/lib/auth/roles";
import { TOUR_CHAPTERS } from "@/lib/tour/chapters";
import { TOUR_DURASI_BAB_DETIK } from "@/lib/tour/durasi";
import { TOUR_INDEX, TOUR_TOTAL_BAB } from "@/lib/tour/index";
import { JEJAK_SPEC } from "@/lib/tour/jejak";
import { splitNarrationSentences } from "@/lib/tour/narration";
import { getNarasi } from "@/lib/tour/narasiBab";
import { auditTourHooks, collectChapterSelectors, parseHookSelector } from "@/lib/tour/auditHooks";
import { compilePages, getTourScript, totalWaitMs, TOUR_SCRIPT_OP_NAMES } from "@/lib/tour/scripts";
import type { TourOp } from "@/lib/tour/types";

const SELECTOR_OPS = new Set(["focus", "click", "type", "ask", "scroll", "await"]);

function listSourceFiles(dir: string, skipDirs: readonly string[] = []): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skipDirs.some((skip) => path.resolve(skip) === path.resolve(full))) continue;
      out.push(...listSourceFiles(full, skipDirs));
    } else if (/\.(tsx|ts)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("N19-4 · DSL langkah: bentuk skrip", () => {
  it("ada skrip untuk 20 bab; diawali setClock lalu world pada jam indeks, lalu navigate", () => {
    for (const e of TOUR_INDEX) {
      const script = getTourScript(e.bab);
      expect(script.length, `bab ${e.bab}`).toBeGreaterThan(3);
      expect(script[0]).toEqual({ op: "setClock", time: e.waktu });
      expect(script[1]).toEqual({ op: "world", to: e.waktu });
      expect(script[2]?.op).toBe("navigate");
    }
  });

  it("hanya memakai kata kerja DSL yang dikenal; ms wait wajar; label fokus terisi", () => {
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      for (const op of getTourScript(bab)) {
        expect(TOUR_SCRIPT_OP_NAMES).toContain(op.op);
        if (op.op === "wait") {
          expect(op.ms, `bab ${bab}`).toBeGreaterThanOrEqual(500);
          expect(op.ms, `bab ${bab}`).toBeLessThanOrEqual(15000);
        }
        if (op.op === "focus") {
          expect(op.label.trim().length, `bab ${bab}`).toBeGreaterThan(8);
          expect(op.label, `bab ${bab}: label fokus tanpa angka dinamis`).not.toMatch(/\d/);
        }
        if (op.op === "navigate") {
          expect(ROLE_MAP[op.role], `bab ${bab}: peran ${op.role}`).toBeDefined();
          expect(op.route.startsWith("/")).toBe(true);
        }
      }
    }
  });

  it("semua selector berbentuk atribut tunggal (dapat diaudit) dan fb berbeda dari sel", () => {
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      for (const op of getTourScript(bab)) {
        if (!SELECTOR_OPS.has(op.op)) continue;
        const sel = (op as Extract<TourOp, { sel: string }>).sel;
        expect(parseHookSelector(sel), `bab ${bab}: ${sel}`).not.toBeNull();
        const fb = (op as { fb?: string }).fb;
        if (fb !== undefined) {
          expect(fb).not.toBe(sel);
          expect(parseHookSelector(fb), `bab ${bab}: fb ${fb}`).not.toBeNull();
        }
      }
    }
  });

  it("anggaran waktu: jumlah wait ada di (durasi bab − 6 dtk, durasi bab − 0,5 dtk]", () => {
    let totalSeconds = 0;
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      const budgetMs = (TOUR_DURASI_BAB_DETIK[bab] ?? 0) * 1000;
      const waits = totalWaitMs(getTourScript(bab));
      expect(waits, `bab ${bab}`).toBeGreaterThanOrEqual(budgetMs - 6000);
      expect(waits, `bab ${bab}`).toBeLessThanOrEqual(budgetMs - 500);
      totalSeconds += waits / 1000;
    }
    // 7–10 menit untuk seluruh tur (G12); wait saja mendekati 484 dtk anggaran bab.
    expect(totalSeconds).toBeGreaterThan(380);
    expect(totalSeconds).toBeLessThan(484);
  });

  it("setiap halaman punya minimal satu fokus; fokus pertama = sorotan langkah turunan", () => {
    for (const chapter of TOUR_CHAPTERS) {
      const pages = compilePages(getTourScript(chapter.bab));
      expect(chapter.steps).toHaveLength(pages.length);
      pages.forEach((page, i) => {
        const focusOps = page.ops.filter((o) => o.op === "focus");
        expect(focusOps.length, `bab ${chapter.bab} halaman ${i + 1}`).toBeGreaterThanOrEqual(1);
        const first = focusOps[0];
        const step = chapter.steps[i]!;
        expect(step.route).toBe(page.route);
        expect(step.roleId).toBe(page.roleId);
        if (first?.op === "focus") {
          expect(step.spotlightSelector).toBe(first.sel);
          expect(step.spotlightLabel).toBe(first.label);
        }
        const clicksBeforeFocus: string[] = [];
        for (const o of page.ops) {
          if (o.op === "focus") break;
          if (o.op === "click") clicksBeforeFocus.push(o.sel);
        }
        expect([...(step.clickSelectors ?? [])]).toEqual(clicksBeforeFocus);
        expect(step.ops).toBeDefined();
      });
    }
  });

  it("chapter.script dan chapter.narasi tersedia; narrativeTemplates = kalimat body", () => {
    for (const chapter of TOUR_CHAPTERS) {
      expect(chapter.script).toEqual(getTourScript(chapter.bab));
      expect(chapter.narasi).toEqual(getNarasi(chapter.bab));
      expect([...chapter.narrativeTemplates]).toEqual(splitNarrationSentences(chapter.narasi.body));
    }
  });

  it("story: simpul 1..jumlah simpul Jejak, tak menurun; Bab 19 memutar seluruh simpul", () => {
    const storyBabs = new Set<number>();
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      let last = 0;
      for (const op of getTourScript(bab)) {
        if (op.op !== "story") continue;
        storyBabs.add(bab);
        expect(op.node).toBeGreaterThanOrEqual(1);
        expect(op.node).toBeLessThanOrEqual(JEJAK_SPEC.length);
        expect(op.node, `bab ${bab}`).toBeGreaterThanOrEqual(last);
        last = op.node;
      }
    }
    for (const bab of [6, 7, 9, 10, 11, 13, 19]) expect(storyBabs.has(bab), `bab ${bab}`).toBe(true);
    const nodes19 = getTourScript(19)
      .filter((o) => o.op === "story")
      .map((o) => (o.op === "story" ? o.node : 0));
    for (let n = 1; n <= JEJAK_SPEC.length; n += 1) expect(nodes19).toContain(n);
  });
});

describe("N19-4 · audit kait (audit:tour --strict): 0 hilang", () => {
  it("setiap selector skrip (fokus, klik, ketik, gulir, tunggu, fb) ada di kode halaman modul", () => {
    const root = process.cwd();
    const skip = [path.join(root, "src", "app", "tur"), path.join(root, "src", "components", "tour")];
    const files = [
      ...listSourceFiles(path.join(root, "src", "app"), skip),
      ...listSourceFiles(path.join(root, "src", "components"), skip),
    ];
    const sources = files.map((f) => fs.readFileSync(f, "utf8"));
    const refs = collectChapterSelectors(TOUR_CHAPTERS);
    const result = auditTourHooks(refs, sources);
    expect(result.missing.map((m) => `${m.bab}:${m.selector}`)).toEqual([]);
    expect(result.unauditable).toEqual([]);
    // Skrip memuat lebih banyak sorotan daripada 26 selector peninggalan N19-1.
    expect(refs.length).toBeGreaterThan(26);
    expect(result.found).toBe(result.auditable);
  });
});
