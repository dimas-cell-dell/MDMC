import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as turf from "@turf/turf";
import type { FeatureCollection, LineString, MultiPolygon, Polygon } from "geojson";
import { DIY_BBOX } from "@/lib/region/diy";
import {
  buildEnrichedDiyBoundaries,
  loadDiyKabupatenGeoJson,
  loadDiyKalurahanGeoJson,
  loadDiyProvinceGeoJson,
  loadDiyRivers7GeoJson,
} from "@/lib/region/boundaries";

const REGION_DIR = path.resolve(process.cwd(), "data", "region", "diy");

describe("RUX-1 Batas Administratif Bertingkat DIY & 7 Sungai Utama", () => {
  it("menyediakan berkas GeoJSON terpisah di data/region/diy/ untuk provinsi, 5 kabupaten/kota, kalurahan, dan 7 sungai", () => {
    expect(fs.existsSync(path.join(REGION_DIR, "province.geojson"))).toBe(true);
    expect(fs.existsSync(path.join(REGION_DIR, "kabupaten.geojson"))).toBe(true);
    expect(fs.existsSync(path.join(REGION_DIR, "kalurahan.geojson"))).toBe(true);
    expect(fs.existsSync(path.join(REGION_DIR, "rivers-7.geojson"))).toBe(true);

    const province = loadDiyProvinceGeoJson();
    expect(province.type).toBe("FeatureCollection");
    expect(province.features.length).toBeGreaterThanOrEqual(1);
    const provFeature = province.features[0];
    expect(provFeature.properties?.admin_level).toBe(4);
    expect(String(provFeature.properties?.name ?? "")).toContain("Yogyakarta");
    expect(turf.area(provFeature)).toBeGreaterThan(1_000_000_000);
  });

  it("memuat tepat 5 kabupaten/kota DIY yang valid dengan centroid untuk label dan status SIMULASI", () => {
    const kab = loadDiyKabupatenGeoJson() as FeatureCollection<Polygon>;
    expect(kab.type).toBe("FeatureCollection");
    expect(kab.features).toHaveLength(5);

    const shortNames = kab.features.map((f) => String(f.properties?.shortName ?? ""));
    expect(shortNames).toEqual(
      expect.arrayContaining([
        "Sleman",
        "Bantul",
        "Kota Yogyakarta",
        "Kulon Progo",
        "Gunungkidul",
      ])
    );

    const [minLng, minLat, maxLng, maxLat] = DIY_BBOX;
    for (const f of kab.features) {
      expect(f.properties?.admin_level).toBe(6);
      expect(f.geometry.type).toBe("Polygon");
      const ring = f.geometry.coordinates[0];
      expect(ring[0]).toEqual(ring[ring.length - 1]);
      expect(turf.area(f)).toBeGreaterThan(10_000_000);
      expect(Array.isArray(f.properties?.center)).toBe(true);
      expect(String(f.properties?.dataStatus ?? "")).toContain("SIMULASI");

      const [fMinLng, fMinLat, fMaxLng, fMaxLat] = turf.bbox(f);
      expect(fMinLng).toBeGreaterThanOrEqual(minLng - 0.05);
      expect(fMaxLng).toBeLessThanOrEqual(maxLng + 0.05);
      expect(fMinLat).toBeGreaterThanOrEqual(minLat - 0.05);
      expect(fMaxLat).toBeLessThanOrEqual(maxLat + 0.05);
    }
  });

  it("memuat layer kalurahan lengkap mencakup koridor Kali Code, Merapi, Opak-Oyo, Menoreh, dan Gunungkidul", () => {
    const kal = loadDiyKalurahanGeoJson() as FeatureCollection<Polygon>;
    expect(kal.type).toBe("FeatureCollection");
    expect(kal.features.length).toBeGreaterThanOrEqual(30);

    const names = kal.features.map((f) => String(f.properties?.name ?? ""));

    // Koridor Kali Code (Kota Yogyakarta & Sleman)
    for (const kaliCodeKal of [
      "Cokrodiningratan",
      "Gowongan",
      "Suryatmajan",
      "Prawirodirjan",
      "Brontokusuman",
      "Sinduadi",
      "Sariharjo",
    ]) {
      expect(names, `Kalurahan koridor Kali Code '${kaliCodeKal}' harus ada`).toContain(
        kaliCodeKal
      );
    }

    // Koridor Merapi, Opak-Oyo, Menoreh, & Gunungkidul
    for (const keyKal of [
      "Glagaharjo",
      "Kepuharjo",
      "Argomulyo",
      "Hargobinangun",
      "Imogiri",
      "Srihardono",
      "Selopamioro",
      "Parangtritis",
      "Samigaluh",
      "Kalibawang",
      "Kokap",
      "Tepus",
      "Rongkop",
      "Panggang",
    ]) {
      expect(names, `Kalurahan '${keyKal}' harus ada`).toContain(keyKal);
    }

    for (const f of kal.features) {
      expect(f.properties?.admin_level).toBe(8);
      expect(f.properties?.level).toBe("kalurahan");
      expect(f.geometry.type).toBe("Polygon");
      expect(turf.area(f)).toBeGreaterThan(50_000);
      expect(Number(f.properties?.population ?? 0)).toBeGreaterThan(500);
      expect(String(f.properties?.dataStatus ?? "")).toContain("SIMULASI");
    }
  });

  it("memuat tepat 7 sungai utama DIY termasuk Kali Code, Kali Progo, dan Kali Winongo secara deterministik", () => {
    const rivers = loadDiyRivers7GeoJson() as FeatureCollection<LineString>;
    expect(rivers.type).toBe("FeatureCollection");
    expect(rivers.features).toHaveLength(7);

    const riverNames = rivers.features.map((f) => String(f.properties?.name ?? ""));
    expect(riverNames).toEqual(
      expect.arrayContaining([
        "Kali Code",
        "Kali Gendol",
        "Kali Boyong",
        "Kali Opak",
        "Kali Oyo",
        "Kali Progo",
        "Kali Winongo",
      ])
    );

    for (const river of rivers.features) {
      expect(river.geometry.type).toBe("LineString");
      expect(river.geometry.coordinates.length).toBeGreaterThanOrEqual(4);
      expect(turf.length(river, { units: "kilometers" })).toBeGreaterThan(5);
      expect(String(river.properties?.dataStatus ?? "")).toContain("SIMULASI");
    }

    const b1 = buildEnrichedDiyBoundaries();
    const b2 = buildEnrichedDiyBoundaries();
    expect(JSON.stringify(b1)).toBe(JSON.stringify(b2));
    expect((b1.province as FeatureCollection<Polygon | MultiPolygon>).features.length).toBe(1);
  });
});
