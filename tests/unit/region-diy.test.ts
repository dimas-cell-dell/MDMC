import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as turf from "@turf/turf";
import type { FeatureCollection, LineString, Polygon } from "geojson";
import {
  buildDiyRegionFallback,
  loadDiyRegionPack,
  DIY_BBOX,
} from "@/lib/region/diy";

const REGION_DIR = path.resolve(process.cwd(), "data", "region", "diy");

describe("S-01 Paket Wilayah DIY (data/region/diy/)", () => {
  it("menyediakan pack.json dengan tepat 5 kab/kota, 78 kapanewon/kemantren, label SIMULASI, dan atribusi lisensi", () => {
    const packPath = path.join(REGION_DIR, "pack.json");
    expect(fs.existsSync(packPath)).toBe(true);

    const pack = loadDiyRegionPack();
    expect(pack.regionId).toBe("diy");
    expect(pack.provinceName).toBe("Daerah Istimewa Yogyakarta");
    expect(pack.kabupaten).toHaveLength(5);

    const kabNames = pack.kabupaten.map((k) => k.name);
    expect(kabNames).toEqual(
      expect.arrayContaining([
        "Kabupaten Sleman",
        "Kabupaten Bantul",
        "Kota Yogyakarta",
        "Kabupaten Kulon Progo",
        "Kabupaten Gunungkidul",
      ])
    );

    const totalKapanewon = pack.kabupaten.reduce(
      (sum, kab) => sum + kab.kapanewon.length,
      0
    );
    expect(totalKapanewon).toBe(78);

    for (const kab of pack.kabupaten) {
      expect(kab.population).toBeGreaterThan(100_000);
      expect(kab.dataStatus).toContain("SIMULASI");
      for (const kap of kab.kapanewon) {
        expect(kap.population).toBeGreaterThan(5_000);
        expect(kap.dataStatus).toContain("SIMULASI");
      }
    }

    expect(pack.kalurahanKoridor.length).toBeGreaterThanOrEqual(14);
    for (const kal of pack.kalurahanKoridor) {
      expect(kal.dataStatus).toContain("SIMULASI");
      expect(kal.population).toBeGreaterThan(1_000);
    }

    expect(pack.attribution).toMatch(/HDX|OpenStreetMap/i);
    expect(pack.dataStatus).toContain("SIMULASI");
  });

  it("menyediakan admin.geojson yang valid menurut Turf.js untuk 5 kab/kota dan kalurahan koridor Merapi-Opak", () => {
    const adminPath = path.join(REGION_DIR, "admin.geojson");
    expect(fs.existsSync(adminPath)).toBe(true);

    const raw = JSON.parse(
      fs.readFileSync(adminPath, "utf8")
    ) as FeatureCollection<Polygon>;

    expect(raw.type).toBe("FeatureCollection");

    const kabFeatures = raw.features.filter(
      (f) => f.properties?.level === "kabupaten"
    );
    const kalFeatures = raw.features.filter(
      (f) => f.properties?.level === "kalurahan"
    );

    expect(kabFeatures).toHaveLength(5);
    expect(kalFeatures.length).toBeGreaterThanOrEqual(12);

    const kalNames = kalFeatures.map((f) => String(f.properties?.name ?? ""));
    for (const requiredKal of [
      "Glagaharjo",
      "Kepuharjo",
      "Umbulharjo",
      "Argomulyo",
      "Wukirsari",
      "Hargobinangun",
      "Srihardono",
      "Selopamioro",
      "Imogiri",
      "Parangtritis",
    ]) {
      expect(kalNames).toContain(requiredKal);
    }

    const [minLng, minLat, maxLng, maxLat] = DIY_BBOX;
    for (const feature of raw.features) {
      expect(feature.geometry.type).toBe("Polygon");
      const outerRing = feature.geometry.coordinates[0];
      expect(outerRing.length).toBeGreaterThanOrEqual(4);
      expect(outerRing[0]).toEqual(outerRing[outerRing.length - 1]);

      const areaSqM = turf.area(feature);
      expect(areaSqM).toBeGreaterThan(100_000);

      const [fMinLng, fMinLat, fMaxLng, fMaxLat] = turf.bbox(feature);
      expect(fMinLng).toBeGreaterThanOrEqual(minLng - 0.05);
      expect(fMaxLng).toBeLessThanOrEqual(maxLng + 0.05);
      expect(fMinLat).toBeGreaterThanOrEqual(minLat - 0.05);
      expect(fMaxLat).toBeLessThanOrEqual(maxLat + 0.05);

      expect(String(feature.properties?.dataStatus ?? "")).toContain("SIMULASI");
    }
  });

  it("menyediakan rivers.geojson valid untuk 5 sungai utama DIY (Gendol, Boyong, Opak, Oyo, Code)", () => {
    const riversPath = path.join(REGION_DIR, "rivers.geojson");
    expect(fs.existsSync(riversPath)).toBe(true);

    const raw = JSON.parse(
      fs.readFileSync(riversPath, "utf8")
    ) as FeatureCollection<LineString>;

    expect(raw.type).toBe("FeatureCollection");
    expect(raw.features).toHaveLength(5);

    const riverNames = raw.features.map((f) => String(f.properties?.name ?? ""));
    expect(riverNames).toEqual(
      expect.arrayContaining([
        "Kali Gendol",
        "Kali Boyong",
        "Kali Opak",
        "Kali Oyo",
        "Kali Code",
      ])
    );

    for (const river of raw.features) {
      expect(river.geometry.type).toBe("LineString");
      expect(river.geometry.coordinates.length).toBeGreaterThanOrEqual(4);
      const lengthKm = turf.length(river, { units: "kilometers" });
      expect(lengthKm).toBeGreaterThan(5);
      expect(String(river.properties?.dataStatus ?? "")).toContain("SIMULASI");
    }
  });

  it("menyediakan SUMBER.md dengan informasi lisensi & fallback lokal 100% luring dan deterministik", () => {
    const sumberPath = path.join(REGION_DIR, "SUMBER.md");
    expect(fs.existsSync(sumberPath)).toBe(true);
    const md = fs.readFileSync(sumberPath, "utf8");
    expect(md).toMatch(/HDX COD-AB/i);
    expect(md).toMatch(/OpenStreetMap/i);
    expect(md).toContain("SIMULASI");

    const fb1 = buildDiyRegionFallback();
    const fb2 = buildDiyRegionFallback();
    expect(JSON.stringify(fb1)).toBe(JSON.stringify(fb2));
    expect(fb1.pack.kabupaten).toHaveLength(5);
    expect(fb1.rivers.features).toHaveLength(5);
  });
});
