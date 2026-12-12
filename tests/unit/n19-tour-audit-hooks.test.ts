import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TOUR_CHAPTERS } from "@/lib/tour/chapters";
import {
  auditTourHooks,
  collectChapterSelectors,
  collectDeclaredHooks,
  parseHookSelector,
} from "@/lib/tour/auditHooks";

function listSourceFiles(dir: string, skipDirs: readonly string[] = []): string[] {
  const out: string[] = [];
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

describe("N19-1 · audit kait tur (G21) — inti murni", () => {
  it("parseHookSelector hanya menerima selector atribut tunggal data-testid / data-tour", () => {
    expect(parseHookSelector('[data-testid="map-diy-card"]')).toEqual({
      attr: "data-testid",
      value: "map-diy-card",
    });
    expect(parseHookSelector("[data-tour='ringkasan']")).toEqual({
      attr: "data-tour",
      value: "ringkasan",
    });
    expect(parseHookSelector(".kelas-saja")).toBeNull();
    expect(parseHookSelector('[data-testid="a"] .anak')).toBeNull();
    expect(parseHookSelector("#id-saja")).toBeNull();
  });

  it("collectDeclaredHooks membaca kait statis, ekspresi string, dan awalan templat dinamis", () => {
    const source = [
      '<div data-testid="alpha" />',
      "<b data-tour='beta' />",
      "<i data-testid={`tab-${id}`} />",
      '<u data-testid={"gamma"} />',
      "<s data-tour={`langkah-${n}-x`} />",
    ].join("\n");
    const hooks = collectDeclaredHooks(source);
    expect([...hooks.testid].sort()).toEqual(["alpha", "gamma"]);
    expect([...hooks.tour]).toEqual(["beta"]);
    expect(hooks.testidPrefixes).toEqual(["tab-"]);
    expect(hooks.tourPrefixes).toEqual(["langkah-"]);
  });

  it("auditTourHooks memisahkan kait ditemukan, hilang, dan tak dapat diaudit", () => {
    const sources = ['<div data-testid="alpha" />', "<i data-testid={`tab-${id}`} />"];
    const refs = [
      { bab: 1, stepIndex: 0, kind: "spotlight" as const, selector: '[data-testid="alpha"]' },
      { bab: 2, stepIndex: 0, kind: "click" as const, selector: '[data-testid="tab-VIII"]' },
      { bab: 3, stepIndex: 0, kind: "spotlight" as const, selector: '[data-testid="hilang"]' },
      { bab: 4, stepIndex: 1, kind: "scroll" as const, selector: ".tak-bisa-diaudit" },
    ];
    const result = auditTourHooks(refs, sources);
    expect(result.total).toBe(4);
    expect(result.auditable).toBe(3);
    expect(result.found).toBe(2);
    expect(result.missing.map((m) => m.selector)).toEqual(['[data-testid="hilang"]']);
    expect(result.unauditable.map((u) => u.selector)).toEqual([".tak-bisa-diaudit"]);
  });

  it("collectChapterSelectors menelusuri seluruh langkah DSL 20 bab (spotlight, klik, gulir)", () => {
    const refs = collectChapterSelectors(TOUR_CHAPTERS);
    expect(refs.length).toBeGreaterThanOrEqual(20);
    const babs = new Set(refs.map((r) => r.bab));
    for (let bab = 1; bab <= 20; bab += 1) expect(babs.has(bab), `bab ${bab}`).toBe(true);
    for (const r of refs) {
      expect(r.selector.trim().length).toBeGreaterThan(0);
      expect(["spotlight", "click", "scroll"]).toContain(r.kind);
    }
  });

  it("audit atas kode halaman nyata menghasilkan laporan terstruktur (belum ketat: hanya melaporkan)", () => {
    const root = process.cwd();
    const skip = [path.join(root, "src", "app", "tur"), path.join(root, "src", "components", "tour")];
    const files = [
      ...listSourceFiles(path.join(root, "src", "app"), skip),
      ...listSourceFiles(path.join(root, "src", "components"), skip),
    ];
    const sources = files.map((f) => fs.readFileSync(f, "utf8"));
    const refs = collectChapterSelectors(TOUR_CHAPTERS);
    const result = auditTourHooks(refs, sources);
    expect(result.total).toBe(refs.length);
    expect(result.auditable).toBeGreaterThan(0);
    expect(result.found + result.missing.length).toBe(result.auditable);
    expect(result.auditable + result.unauditable.length).toBe(result.total);
  });
});
