/**
 * Penjaga pengkodean teks: UTF-8 yang terbaca ulang sebagai Windows-1252 ("mojibake") menampilkan simbol aneh
 * di layar. Semua string uji dibangun dari kode karakter (String.fromCharCode) agar berkas ini sendiri tetap
 * ASCII murni dan tidak ditandai pemindai repositori.
 */
import { describe, expect, it } from "vitest";
import path from "node:path";
import fs from "node:fs";
import { findMojibake, repairMojibake } from "@/lib/security/mojibake";
import { collectScannableFiles } from "@/lib/security/secretScanFiles";

const c = (...codes: number[]): string => String.fromCharCode(...codes);

// Bentuk rusak = byte UTF-8 dibaca sebagai Windows-1252.
const EN_DASH = c(0x2013);
const EM_DASH = c(0x2014);
const MIDDLE_DOT = c(0x00b7);
const LESS_EQUAL = c(0x2264);
const NOT_EQUAL = c(0x2260);
const BROKEN_EN_DASH = `Asesmen I${c(0x00e2, 0x20ac, 0x201c)}X`;
const BROKEN_EM_DASH = `A ${c(0x00e2, 0x20ac, 0x201d)} B`;
const BROKEN_MIDDLE_DOT = `MDMC ${c(0x00c2, 0x00b7)} LRB`;
const BROKEN_LE = `QRD ${c(0x00e2, 0x2030, 0x00a4)} 5 dtk`;
const BROKEN_NE = `Resmi ${c(0x00e2, 0x2030, 0x00a0)} Internal`;

describe("pengkodean teks (mojibake)", () => {
  it("mendeteksi dan memperbaiki tanda pisah en/em, titik tengah, dan simbol pertidaksamaan", () => {
    expect(repairMojibake(BROKEN_EN_DASH)).toBe(`Asesmen I${EN_DASH}X`);
    expect(repairMojibake(BROKEN_EM_DASH)).toBe(`A ${EM_DASH} B`);
    expect(repairMojibake(BROKEN_MIDDLE_DOT)).toBe(`MDMC ${MIDDLE_DOT} LRB`);
    expect(repairMojibake(BROKEN_LE)).toBe(`QRD ${LESS_EQUAL} 5 dtk`);
    expect(repairMojibake(BROKEN_NE)).toBe(`Resmi ${NOT_EQUAL} Internal`);
    for (const broken of [BROKEN_EN_DASH, BROKEN_EM_DASH, BROKEN_MIDDLE_DOT, BROKEN_LE, BROKEN_NE]) {
      expect(findMojibake(broken).length).toBeGreaterThan(0);
    }
  });

  it("tidak menyentuh teks yang sah (tanda kali + en dash, tanda pisah benar, ASCII)", () => {
    const times = c(0x00d7);
    const legit = [
      `kecepatan 0,75${times}${EN_DASH}1,5${times}`,
      `Faktor dampak (1${times}${EN_DASH}5${times})`,
      `Satu ${EM_DASH} dua ${MIDDLE_DOT} tiga ${LESS_EQUAL} empat ${NOT_EQUAL} lima`,
      "Banjir Jakarta Selatan, 32 RT terendam",
    ];
    for (const text of legit) {
      expect(findMojibake(text)).toEqual([]);
      expect(repairMojibake(text)).toBe(text);
    }
  });

  it("idempoten dan melaporkan nomor baris + cuplikan", () => {
    const text = `baris satu\n${BROKEN_MIDDLE_DOT}\nbaris tiga`;
    const found = findMojibake(text);
    expect(found).toHaveLength(1);
    expect(found[0]?.line).toBe(2);
    expect(found[0]?.fixed).toBe(MIDDLE_DOT);
    const once = repairMojibake(text);
    expect(repairMojibake(once)).toBe(once);
  });

  it("repositori bersih: tidak ada teks rusak pada berkas sumber, tes, skrip, dan dokumen", () => {
    const root = process.cwd();
    const offenders: string[] = [];
    for (const relativePath of collectScannableFiles(root)) {
      const text = fs.readFileSync(path.join(root, relativePath), "utf8");
      for (const hit of findMojibake(text)) {
        offenders.push(`${relativePath}:${hit.line}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
