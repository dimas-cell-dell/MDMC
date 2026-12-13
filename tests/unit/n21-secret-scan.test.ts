/**
 * N21-2 — pemindai rahasia statis (`check:static` menolak literal kunci/token berpola dikenal). Token palsu DIRAKIT saat
 * tes berjalan (potongan string) agar berkas tes ini sendiri tidak memuat literal yang akan terdeteksi. Pesan temuan
 * tidak pernah mengulang nilai rahasia utuh.
 */
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  SECRET_ALLOW_MARKER,
  maskSecret,
  scanTextForSecrets,
  shouldScanFile,
} from "@/lib/security/secretScan";
import { collectScannableFiles, scanRepositoryForSecrets } from "@/lib/security/secretScanFiles";

const fakes: Record<string, string> = {
  "Kunci API Google": `const k = "${"AIza" + "Sy".repeat(5) + "A".repeat(25)}";`,
  "Kunci API OpenAI/Anthropic (sk-…)": `OPENAI=${"sk" + "-" + "proj1".repeat(6)}`,
  "Token GitHub": `token: ${"gh" + "p_" + "a1B2".repeat(9)}`,
  "Token Slack": `slack = "${"xo" + "xb-" + "1234567890-abcdefghij"}"`,
  "Kunci akses AWS": `aws_key=${"AK" + "IA" + "ABCDEFGHIJKLMNOP"}`,
  "Kunci privat PEM": `${"-----BEGIN " + "RSA PRIVATE" + " KEY-----"}`,
  "URL libsql dengan authToken": `url=${"libsql" + "://basis-uji.example.io?auth" + "Token=abc123def456ghi"}`,
  "JWT": `jwt=${"ey" + "J" + "hbGciOiJIUzI1NiJ9" + "." + "ey" + "J" + "zdWIiOiIxMjM0NTY3ODkw" + "." + "abcdefghijklmnop"}`,
  "Token bot Telegram": `bot=${"123456789" + ":" + "A".repeat(35)}`,
  "MDIS_SESSION_SECRET heksa di-hardcode": `MDIS_SESSION_SECRET=${"0123456789abcdef".repeat(4)}`,
};

describe("N21-2 · pemindai rahasia statis", () => {
  it.each(Object.entries(fakes))("mendeteksi %s", (rule, line) => {
    const findings = scanTextForSecrets(`baris pertama aman\n${line}\nbaris terakhir aman`);
    expect(findings.map((f) => f.rule)).toContain(rule);
    const hit = findings.find((f) => f.rule === rule)!;
    expect(hit.line).toBe(2);
  });

  it("teks biasa, kata sandi uji, dan placeholder tidak dianggap rahasia", () => {
    const clean = [
      "MDIS_SESSION_SECRET=",
      "MDIS_SESSION_SECRET=<nilai acak 64 heksa>",
      "const SECRET = 'rahasia-uji-hanya-untuk-tes-0123456789abcdef';",
      "process.env.MDIS_OPS_DB_AUTH_TOKEN = 'token-rahasia-uji-456';",
      "Gunakan libsql://nama-basis-anda.turso.io untuk basis data jarak jauh.",
      "task-force-pemantauan-banjir-bandang-sleman-2026",
      "const desk = 'sk-learn';",
      "fingerprint 95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920",
    ].join("\n");
    expect(scanTextForSecrets(clean)).toEqual([]);
  });

  it("temuan tidak pernah memuat nilai rahasia utuh (hanya pratinjau tersamar)", () => {
    for (const [rule, line] of Object.entries(fakes)) {
      for (const finding of scanTextForSecrets(line)) {
        expect(finding.preview, rule).toMatch(/…/);
        expect(line.length).toBeGreaterThan(finding.preview.length - 20);
        expect(finding.preview.includes(line.trim()), rule).toBe(false);
      }
    }
    const secret = "AIza" + "Sy".repeat(5) + "A".repeat(25);
    expect(maskSecret(secret)).not.toContain(secret);
    expect(maskSecret(secret).startsWith("AIza")).toBe(true);
    expect(maskSecret("abc")).toBe("…");
  });

  it("penanda secret-scan:allow pada baris yang sama mengecualikan temuan", () => {
    const line = `${fakes["Kunci API Google"]} // ${SECRET_ALLOW_MARKER} contoh dokumentasi`;
    expect(scanTextForSecrets(line)).toEqual([]);
  });

  it("memindai berkas yang relevan saja (kode/dok/konfigurasi) dan melewati data, build, dan .env nyata", () => {
    expect(shouldScanFile("src/lib/auth/session.ts")).toBe(true);
    expect(shouldScanFile("docs/DEVIATIONS.md")).toBe(true);
    expect(shouldScanFile(".env.example")).toBe(true);
    expect(shouldScanFile("package.json")).toBe(true);
    expect(shouldScanFile(".env")).toBe(false);
    expect(shouldScanFile(".env.local")).toBe(false);
    expect(shouldScanFile("data/mdis.db")).toBe(false);
    expect(shouldScanFile("data/backup/ops-backup-20261213-101530.json")).toBe(false);
    expect(shouldScanFile("node_modules/x/index.js")).toBe(false);
    expect(shouldScanFile(".next/server/app.js")).toBe(false);
    expect(shouldScanFile(".next-verify/server/app.js")).toBe(false);
    expect(shouldScanFile("public/tiles/diy.png")).toBe(false);
    expect(shouldScanFile("test-results/x.json")).toBe(false);
  });

  it("repositori ini bersih: 0 literal rahasia berpola dikenal pada kode, tes, skrip, dan dokumen", () => {
    const root = process.cwd();
    const files = collectScannableFiles(root);
    expect(files.length).toBeGreaterThan(100);
    expect(files.some((f) => f === path.join("src", "lib", "security", "secretScan.ts"))).toBe(true);
    const findings = scanRepositoryForSecrets(root);
    const report = findings.map((f) => `${f.file}:${f.line} [${f.rule}] ${f.preview}`);
    expect(report).toEqual([]);
  });
});
