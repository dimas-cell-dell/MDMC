/**
 * N21-3 — halaman `/privasi`: memuat spanduk draf, seluruh katalog data pribadi, masa simpan dari lingkungan,
 * dan tidak memuat nama orang/kontak nyata maupun nomor pasal hukum karangan. Hermetik (render statis, tanpa jaringan).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import PrivasiPage from "@/app/privasi/page";
import { CURRENT_PRIVACY_POLICY_VERSION, PERSONAL_DATA_FIELDS } from "@/lib/privacy/classification";
import { RETENTION_ENV_VARS } from "@/lib/privacy/retentionPolicy";

const saved: Record<string, string | undefined> = {};
for (const key of RETENTION_ENV_VARS) saved[key] = process.env[key];

afterEach(() => {
  for (const key of RETENTION_ENV_VARS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

function render(): string {
  return renderToStaticMarkup(createElement(PrivasiPage));
}

describe("N21-3 · halaman /privasi", () => {
  it("memuat spanduk draf berversi, pernyataan Simulasi fiktif, dan setiap entri katalog", () => {
    for (const key of RETENTION_ENV_VARS) delete process.env[key];
    const html = render();
    expect(html).toContain("DRAF kebijakan");
    expect(html).toContain(CURRENT_PRIVACY_POLICY_VERSION);
    expect(html).toContain("belum ditinjau penasihat hukum");
    expect(html).toContain("SIMULASI");
    for (const field of PERSONAL_DATA_FIELDS) {
      expect(html, field.label).toContain(field.label);
    }
    expect((html.match(/data-testid="privasi-data-item"/g) ?? []).length).toBe(PERSONAL_DATA_FIELDS.length);
  });

  it("masa simpan mengikuti lingkungan (bawaan 180 hari; diubah 45 hari)", () => {
    for (const key of RETENTION_ENV_VARS) delete process.env[key];
    expect(render()).toContain("selama 180 hari");
    process.env.MDIS_RETENTION_ASSIGNMENT_DAYS = "45";
    const html = render();
    expect(html).toContain("selama 45 hari");
    expect(html).not.toContain("privasi-retention-warnings");
  });

  it("nilai masa simpan tidak sah menampilkan peringatan dan memakai bawaan", () => {
    process.env.MDIS_RETENTION_ASSIGNMENT_DAYS = "abc";
    const html = render();
    expect(html).toContain("privasi-retention-warnings");
    expect(html).toContain("MDIS_RETENTION_ASSIGNMENT_DAYS");
    expect(html).toContain("selama 180 hari");
  });

  it("tidak memuat nomor pasal hukum karangan, surel, maupun nomor telepon", () => {
    const html = render();
    expect(html).not.toMatch(/Pasal\s+\d/i);
    expect(html).not.toMatch(/\bUU\s+(No\.?|Nomor)\s*\d/i);
    expect(html).not.toMatch(/[A-Za-z0-9._-]+@[A-Za-z0-9-]+\.[a-z]{2,}/);
    expect(html).not.toMatch(/\b08\d{8,}\b/);
  });
});
