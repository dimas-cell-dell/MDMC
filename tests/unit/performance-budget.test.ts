import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, resetGlobalDbForTests } from "@/db";
import { fictionalPersonnel } from "@/db/schema";
import { LAZISMU_FICTIVE_ACCOUNTS } from "@/lib/constants/ops";
import { POST as worldResetPost } from "@/app/api/v1/world/reset/route";
import { POST as worldAdvancePost } from "@/app/api/v1/world/advance/route";
import { GET as tourFactsGet } from "@/app/api/v1/tour/facts/[bab]/route";
import { GET as qrdGet } from "@/app/api/v1/qrd/route";

describe("S-12 Mutu Akhir — Anggaran Performa, Privasi Fiktif, & Dokumentasi Wajib", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeAll(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("POST /api/v1/world/reset selesai <= 10.000 ms (target S-12)", async () => {
    const t0 = performance.now();
    const res = await worldResetPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/world/reset", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-mdis-role": "operator_diy",
        },
        body: JSON.stringify({ seed: 2026 }),
      })
    );
    const elapsedMs = performance.now() - t0;

    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; seed: number };
    expect(body.ok).toBe(true);
    expect(body.seed).toBe(2026);
    expect(elapsedMs).toBeLessThanOrEqual(10_000);
  });

  it("GET /api/v1/tour/facts/[1..20] masing-masing selesai <= 300 ms (target S-12)", async () => {
    // Majukan dunia hingga 22:00 agar seluruh 20 bab terisi penuh
    const advRes = await worldAdvancePost(
      new NextRequest("http://127.0.0.1:3000/api/v1/world/advance", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-mdis-role": "operator_diy",
        },
        body: JSON.stringify({ to: "22:00" }),
      })
    );
    expect(advRes.status).toBe(200);

    let maxElapsedMs = 0;
    for (let bab = 1; bab <= 20; bab += 1) {
      const t0 = performance.now();
      const res = await tourFactsGet(
        new NextRequest(`http://127.0.0.1:3000/api/v1/tour/facts/${bab}`),
        { params: Promise.resolve({ bab: String(bab) }) }
      );
      const elapsedMs = performance.now() - t0;
      if (elapsedMs > maxElapsedMs) {
        maxElapsedMs = elapsedMs;
      }

      expect(res.status).toBe(200);
      const body = (await res.json()) as { ok: boolean; bab: number; done: boolean };
      expect(body.ok).toBe(true);
      expect(body.bab).toBe(bab);
      expect(body.done).toBe(true);
      expect(elapsedMs).toBeLessThanOrEqual(300);
    }

    expect(maxElapsedMs).toBeLessThanOrEqual(300);
  });

  it("GET /api/v1/qrd (Lahar Sleman & Gempa M5,9 + Radio) masing-masing selesai <= 5.000 ms (target S-12)", async () => {
    const scenarios = [
      "http://127.0.0.1:3000/api/v1/qrd?scenario=lahar_sleman",
      "http://127.0.0.1:3000/api/v1/qrd?scenario=gempa_bantul&comms=sinyal_putus",
    ];

    for (const url of scenarios) {
      const t0 = performance.now();
      const res = await qrdGet(new NextRequest(url));
      const elapsedMs = performance.now() - t0;

      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        ok: boolean;
        elapsedMs: number;
        plan: { selectedUnits: unknown[]; radioScript: string | null };
      };
      expect(body.ok).toBe(true);
      expect(body.plan.selectedUnits.length).toBeGreaterThan(0);
      expect(body.elapsedMs).toBeLessThanOrEqual(5_000);
      expect(elapsedMs).toBeLessThanOrEqual(5_000);
    }
  });

  it("mematuhi aturan privasi: seluruh kontak personil dan rekening Lazismu bertanda SIMULASI tanpa nomor nyata", async () => {
    const { db } = await getReadyDb();
    const personnelRows = await db.select().from(fictionalPersonnel);
    expect(personnelRows.length).toBeGreaterThanOrEqual(60);

    for (const p of personnelRows) {
      expect(p.phoneFiktif).toContain("SIMULASI");
      expect(p.dataStatus).toBe("SIMULASI");
      expect(p.phoneFiktif).not.toMatch(/^08[1-9]\d{7,10}$/);
    }

    expect(LAZISMU_FICTIVE_ACCOUNTS.length).toBeGreaterThanOrEqual(2);
    for (const acc of LAZISMU_FICTIVE_ACCOUNTS) {
      expect(acc.accountNumber).toContain("SIMULASI");
      expect(acc.accountHolder).toContain("SIMULASI");
      expect(acc.bankName).toContain("SIMULASI");
      expect(acc.dataStatus).toBe("SIMULASI");
    }
  });

  it("dokumentasi akhir README.md, docs/USER_MANUAL.md, dan docs/LIMITATIONS.md tersedia dan memuat bagian wajib", () => {
    const root = process.cwd();
    const readmePath = path.join(root, "README.md");
    const manualPath = path.join(root, "docs", "USER_MANUAL.md");
    const limitsPath = path.join(root, "docs", "LIMITATIONS.md");

    expect(fs.existsSync(readmePath)).toBe(true);
    expect(fs.existsSync(manualPath)).toBe(true);
    expect(fs.existsSync(limitsPath)).toBe(true);

    const readme = fs.readFileSync(readmePath, "utf8");
    const manual = fs.readFileSync(manualPath, "utf8");
    const limits = fs.readFileSync(limitsPath, "utf8");

    // README wajib memuat ringkasan stack, perintah npm/Windows, Mode Live vs Simulasi, & verifikasi
    expect(readme).toContain("MDIS");
    expect(readme).toContain("npm");
    expect(readme).toContain("verify");
    expect(readme).toContain("docs/USER_MANUAL.md");
    expect(readme).toContain("docs/LIMITATIONS.md");
    expect(readme).toContain("Mode Pantau Live");
    expect(readme).toContain("Mode Simulasi DIY");

    // USER_MANUAL wajib memuat panduan 16 peran, Tur 20 Bab, pintasan keyboard, luring, dan modul utama
    expect(manual).toContain("Role Switcher");
    expect(manual).toContain("Tur 20 Bab");
    expect(manual).toContain("/tur/notes");
    expect(manual).toContain("BroadcastChannel");
    expect(manual).toContain("What-If");
    expect(manual).toContain("luring");

    // LIMITATIONS wajib memuat 5 keterbatasan inti & 3 kebutuhan pilot DIY
    expect(limits).toContain("mdis-lahar-0.1");
    expect(limits).toContain("probability_validated");
    expect(limits).toContain("SIMULASI");
    expect(limits).toContain("unknown");
    expect(limits).toContain("SK PP");
    expect(limits).toContain("SICARA");
    expect(limits).toContain("PostgreSQL");
  });
});
