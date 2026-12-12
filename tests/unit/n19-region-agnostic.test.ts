import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * G20 (Region-agnostic): komponen tur tidak boleh mengetik nama kabupaten, kapanewon,
 * kalurahan, atau sungai. Nama wilayah hanya boleh hidup di berkas data
 * (`src/lib/tour/*.ts`, `data/region/*`) atau datang dari paket wilayah/dunia saat runtime.
 *
 * Daftar nama dibaca dari paket wilayah (bukan diketik di sini) ditambah beberapa nama
 * geografis yang tidak ada pada paket (gunung/pegunungan).
 */

const ROOT = process.cwd();
const REGION_DIR = path.join(ROOT, "data", "region", "diy");

const EXTRA_GEO_NAMES = ["Merapi", "Menoreh", "Merbabu", "Parangtritis"];

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(path.join(REGION_DIR, file), "utf8")) as T;
}

function collectRegionNames(): string[] {
  const names = new Set<string>(EXTRA_GEO_NAMES);

  const pack = readJson<{
    kabupaten: Array<{
      name: string;
      shortName: string;
      kapanewon: Array<{ name: string }>;
    }>;
    kalurahanKoridor: Array<{ name: string; river?: string }>;
  }>("pack.json");
  for (const kab of pack.kabupaten) {
    names.add(kab.shortName);
    names.add(kab.name);
    for (const kap of kab.kapanewon) names.add(kap.name);
  }
  for (const kal of pack.kalurahanKoridor) {
    names.add(kal.name);
    if (kal.river) names.add(kal.river);
  }

  const kalurahan = readJson<{
    features: Array<{ properties: { name?: string; river?: string; kapanewon?: string; kabupaten?: string } }>;
  }>("kalurahan.geojson");
  for (const f of kalurahan.features) {
    const { name, river, kapanewon, kabupaten } = f.properties;
    if (name) names.add(name);
    if (river) names.add(river);
    if (kapanewon) names.add(kapanewon);
    if (kabupaten) names.add(kabupaten);
  }

  const rivers = readJson<{ features: Array<{ properties: { name?: string } }> }>("rivers.geojson");
  for (const f of rivers.features) {
    if (f.properties.name) names.add(f.properties.name);
  }

  // Nama pendek (<6 huruf) terlalu sering berupa kata umum → tidak dipindai.
  return [...names].filter((n) => n.trim().length >= 6);
}

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(tsx|ts)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe("N19-2 · G20 komponen tur tidak mengetik nama wilayah", () => {
  const names = collectRegionNames();
  const files = [
    ...walk(path.join(ROOT, "src", "components", "tour")),
    ...walk(path.join(ROOT, "src", "app", "tur")),
  ];

  it("paket wilayah menyediakan daftar nama yang cukup untuk dipindai", () => {
    expect(names.length).toBeGreaterThan(100);
    expect(files.length).toBeGreaterThan(8);
  });

  it("tidak ada nama kabupaten/kapanewon/kalurahan/sungai di komponen & rute tur", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const code = stripComments(fs.readFileSync(file, "utf8"));
      for (const name of names) {
        const re = new RegExp(`(?<![A-Za-z])${escapeRegExp(name)}(?![A-Za-z])`);
        if (re.test(code)) {
          offenders.push(`${path.relative(ROOT, file)} → "${name}"`);
        }
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });
});
