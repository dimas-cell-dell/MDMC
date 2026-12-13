/**
 * N25-8 - lembar tinjauan ambang harus memuat setiap aturan pada data/action-rules.json (agar tidak ada ambang yang
 * luput ditinjau praktisi) dan pustaka tidak memuat literal angka standar yang menyimpang dari konstanta Sphere.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadActionRules } from "@/lib/live/actions/actionRules";

describe("N25-8 lembar tinjauan ambang", () => {
  it("setiap aturan tercantum pada docs/PANDUAN-TINJAUAN-AMBANG.md dengan kolom keputusan", () => {
    const doc = readFileSync(path.join(process.cwd(), "docs", "PANDUAN-TINJAUAN-AMBANG.md"), "utf8");
    for (const id of Object.keys(loadActionRules().aturan)) {
      expect(doc, `aturan ${id}`).toMatch(new RegExp(`\\|\\s*${id}\\s*\\|`));
    }
    expect(doc).toContain("Keputusan");
    expect(doc).toContain("ambang demo");
  });

  it("mesin kartu tidak menulis literal standar Sphere sendiri (memakai konstanta bersama)", () => {
    const calc = readFileSync(path.join(process.cwd(), "src", "lib", "live", "actions", "needsCalculator.ts"), "utf8");
    expect(calc).toContain("sphereStandards");
    expect(calc).not.toMatch(/\*\s*15\b/);
    expect(calc).not.toMatch(/\*\s*3\.5\b/);
  });
});
