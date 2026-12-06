import fs from "node:fs";
import path from "node:path";
import type { Feature, FeatureCollection, LineString, Polygon } from "geojson";
import { buildDiyRegionFallback, getDiyRegionDir } from "./diy";

export interface EnrichedDiyBoundariesBundle {
  province: FeatureCollection<Polygon>;
  kabupaten: FeatureCollection<Polygon>;
  kalurahan: FeatureCollection<Polygon>;
  rivers7: FeatureCollection<LineString>;
}

const DATA_STATUS = "SIMULASI — Koordinat Pendekatan";

function makeBoxPolygon(
  minLng: number,
  minLat: number,
  maxLng: number,
  maxLat: number
): Polygon {
  return {
    type: "Polygon",
    coordinates: [
      [
        [minLng, minLat],
        [maxLng, minLat],
        [maxLng, maxLat],
        [minLng, maxLat],
        [minLng, minLat],
      ],
    ],
  };
}

interface EnrichedKalurahanDef {
  code: string;
  name: string;
  kapanewon: string;
  kabupaten: string;
  kabupatenCode: string;
  corridor: "kali_code" | "merapi" | "opak_oyo" | "menoreh" | "gunungkidul" | "kota";
  river: string;
  population: number;
  households: number;
  areaKm2: number;
  center: [number, number];
  bounds: [number, number, number, number];
}

const ENRICHED_KALURAHAN_DEFS: readonly EnrichedKalurahanDef[] = [
  // === 1. Koridor Kali Code (Kota Yogyakarta & Sleman) ===
  {
    code: "3471051001",
    name: "Cokrodiningratan",
    kapanewon: "Jetis",
    kabupaten: "Kota Yogyakarta",
    kabupatenCode: "3471",
    corridor: "kali_code",
    river: "Kali Code",
    population: 8940,
    households: 2810,
    areaKm2: 0.66,
    center: [110.369, -7.781],
    bounds: [110.363, -7.786, 110.375, -7.775],
  },
  {
    code: "3471051002",
    name: "Gowongan",
    kapanewon: "Jetis",
    kabupaten: "Kota Yogyakarta",
    kabupatenCode: "3471",
    corridor: "kali_code",
    river: "Kali Code",
    population: 8120,
    households: 2540,
    areaKm2: 0.46,
    center: [110.368, -7.788],
    bounds: [110.363, -7.793, 110.374, -7.784],
  },
  {
    code: "3471011001",
    name: "Suryatmajan",
    kapanewon: "Danurejan",
    kabupaten: "Kota Yogyakarta",
    kabupatenCode: "3471",
    corridor: "kali_code",
    river: "Kali Code",
    population: 5280,
    households: 1680,
    areaKm2: 0.28,
    center: [110.371, -7.796],
    bounds: [110.367, -7.8, 110.376, -7.792],
  },
  {
    code: "3471041001",
    name: "Prawirodirjan",
    kapanewon: "Gondomanan",
    kabupaten: "Kota Yogyakarta",
    kabupatenCode: "3471",
    corridor: "kali_code",
    river: "Kali Code",
    population: 9150,
    households: 2890,
    areaKm2: 0.44,
    center: [110.371, -7.804],
    bounds: [110.366, -7.809, 110.376, -7.799],
  },
  {
    code: "3471091001",
    name: "Brontokusuman",
    kapanewon: "Mergangsan",
    kabupaten: "Kota Yogyakarta",
    kabupatenCode: "3471",
    corridor: "kali_code",
    river: "Kali Code",
    population: 10940,
    households: 3420,
    areaKm2: 0.93,
    center: [110.373, -7.821],
    bounds: [110.367, -7.828, 110.379, -7.814],
  },
  {
    code: "3471091002",
    name: "Keparakan",
    kapanewon: "Mergangsan",
    kabupaten: "Kota Yogyakarta",
    kabupatenCode: "3471",
    corridor: "kali_code",
    river: "Kali Code",
    population: 9760,
    households: 3050,
    areaKm2: 0.53,
    center: [110.373, -7.811],
    bounds: [110.367, -7.816, 110.379, -7.807],
  },
  {
    code: "3471031001",
    name: "Terban",
    kapanewon: "Gondokusuman",
    kabupaten: "Kota Yogyakarta",
    kabupatenCode: "3471",
    corridor: "kali_code",
    river: "Kali Code",
    population: 9420,
    households: 2940,
    areaKm2: 0.78,
    center: [110.376, -7.781],
    bounds: [110.372, -7.787, 110.382, -7.775],
  },
  {
    code: "3471131001",
    name: "Sorosutan",
    kapanewon: "Umbulharjo",
    kabupaten: "Kota Yogyakarta",
    kabupatenCode: "3471",
    corridor: "kota",
    river: "Kali Code",
    population: 15820,
    households: 4940,
    areaKm2: 1.68,
    center: [110.384, -7.823],
    bounds: [110.377, -7.832, 110.394, -7.814],
  },
  {
    code: "3404092001",
    name: "Sinduadi",
    kapanewon: "Mlati",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "kali_code",
    river: "Kali Code",
    population: 34200,
    households: 10680,
    areaKm2: 7.37,
    center: [110.369, -7.756],
    bounds: [110.355, -7.772, 110.382, -7.74],
  },
  {
    code: "3404032001",
    name: "Sariharjo",
    kapanewon: "Ngaglik",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "kali_code",
    river: "Kali Boyong",
    population: 21450,
    households: 6710,
    areaKm2: 6.72,
    center: [110.382, -7.728],
    bounds: [110.368, -7.742, 110.398, -7.714],
  },
  {
    code: "3404102001",
    name: "Caturtunggal",
    kapanewon: "Depok",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "kota",
    river: "Kali Code",
    population: 52100,
    households: 16280,
    areaKm2: 11.04,
    center: [110.396, -7.775],
    bounds: [110.382, -7.792, 110.415, -7.758],
  },

  // === 2. Koridor Merapi (Sleman — Kali Gendol & Kali Boyong) ===
  {
    code: "3404012001",
    name: "Glagaharjo",
    kapanewon: "Cangkringan",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "merapi",
    river: "Kali Gendol",
    population: 4120,
    households: 1290,
    areaKm2: 7.4,
    center: [110.453, -7.582],
    bounds: [110.438, -7.605, 110.468, -7.56],
  },
  {
    code: "3404012002",
    name: "Kepuharjo",
    kapanewon: "Cangkringan",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "merapi",
    river: "Kali Gendol",
    population: 3850,
    households: 1180,
    areaKm2: 8.6,
    center: [110.445, -7.621],
    bounds: [110.433, -7.638, 110.458, -7.605],
  },
  {
    code: "3404012003",
    name: "Umbulharjo",
    kapanewon: "Cangkringan",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "merapi",
    river: "Kali Boyong",
    population: 4940,
    households: 1520,
    areaKm2: 8.2,
    center: [110.425, -7.61],
    bounds: [110.415, -7.635, 110.434, -7.585],
  },
  {
    code: "3404012004",
    name: "Argomulyo",
    kapanewon: "Cangkringan",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "merapi",
    river: "Kali Gendol",
    population: 6780,
    households: 2140,
    areaKm2: 9.1,
    center: [110.458, -7.655],
    bounds: [110.445, -7.672, 110.472, -7.638],
  },
  {
    code: "3404012005",
    name: "Wukirsari",
    kapanewon: "Cangkringan",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "merapi",
    river: "Kali Gendol",
    population: 9150,
    households: 2890,
    areaKm2: 11.8,
    center: [110.452, -7.688],
    bounds: [110.436, -7.705, 110.468, -7.672],
  },
  {
    code: "3404022001",
    name: "Hargobinangun",
    kapanewon: "Pakem",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "merapi",
    river: "Kali Boyong",
    population: 8420,
    households: 2630,
    areaKm2: 12.1,
    center: [110.412, -7.596],
    bounds: [110.4, -7.628, 110.424, -7.565],
  },
  {
    code: "3404022002",
    name: "Pakembinangun",
    kapanewon: "Pakem",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "merapi",
    river: "Kali Boyong",
    population: 6920,
    households: 2170,
    areaKm2: 7.9,
    center: [110.412, -7.65],
    bounds: [110.4, -7.672, 110.424, -7.628],
  },
  {
    code: "3404022003",
    name: "Purwobinangun",
    kapanewon: "Pakem",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "merapi",
    river: "Kali Boyong",
    population: 7640,
    households: 2380,
    areaKm2: 10.4,
    center: [110.391, -7.648],
    bounds: [110.38, -7.67, 110.4, -7.626],
  },
  {
    code: "3404062001",
    name: "Girikerto",
    kapanewon: "Turi",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "merapi",
    river: "Kali Boyong",
    population: 8140,
    households: 2540,
    areaKm2: 13.07,
    center: [110.382, -7.606],
    bounds: [110.364, -7.626, 110.399, -7.584],
  },
  {
    code: "3404062002",
    name: "Wonokerto",
    kapanewon: "Turi",
    kabupaten: "Sleman",
    kabupatenCode: "3404",
    corridor: "merapi",
    river: "Kali Progo",
    population: 9240,
    households: 2890,
    areaKm2: 15.58,
    center: [110.354, -7.626],
    bounds: [110.334, -7.648, 110.372, -7.604],
  },

  // === 3. Koridor DAS Opak & Oyo (Bantul) ===
  {
    code: "3402042001",
    name: "Trimulyo",
    kapanewon: "Jetis",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "opak_oyo",
    river: "Kali Opak",
    population: 14200,
    households: 4380,
    areaKm2: 6.4,
    center: [110.392, -7.883],
    bounds: [110.378, -7.898, 110.406, -7.868],
  },
  {
    code: "3402022001",
    name: "Kebonagung",
    kapanewon: "Imogiri",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "opak_oyo",
    river: "Kali Opak",
    population: 5140,
    households: 1620,
    areaKm2: 4.1,
    center: [110.381, -7.912],
    bounds: [110.368, -7.926, 110.394, -7.898],
  },
  {
    code: "3402022002",
    name: "Imogiri",
    kapanewon: "Imogiri",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "opak_oyo",
    river: "Kali Opak",
    population: 6450,
    households: 2010,
    areaKm2: 5.2,
    center: [110.385, -7.929],
    bounds: [110.372, -7.942, 110.398, -7.916],
  },
  {
    code: "3402022003",
    name: "Sriharjo",
    kapanewon: "Imogiri",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "opak_oyo",
    river: "Kali Oyo",
    population: 8760,
    households: 2740,
    areaKm2: 7.3,
    center: [110.381, -7.948],
    bounds: [110.366, -7.962, 110.396, -7.934],
  },
  {
    code: "3402022004",
    name: "Selopamioro",
    kapanewon: "Imogiri",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "opak_oyo",
    river: "Kali Oyo",
    population: 12840,
    households: 4010,
    areaKm2: 18.6,
    center: [110.414, -7.96],
    bounds: [110.386, -7.978, 110.442, -7.942],
  },
  {
    code: "3402012001",
    name: "Srihardono",
    kapanewon: "Pundong",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "opak_oyo",
    river: "Kali Opak",
    population: 13650,
    households: 4260,
    areaKm2: 6.9,
    center: [110.348, -7.957],
    bounds: [110.332, -7.972, 110.364, -7.942],
  },
  {
    code: "3402012002",
    name: "Panjangrejo",
    kapanewon: "Pundong",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "opak_oyo",
    river: "Kali Opak",
    population: 10120,
    households: 3160,
    areaKm2: 5.5,
    center: [110.346, -7.931],
    bounds: [110.33, -7.944, 110.362, -7.918],
  },
  {
    code: "3402012003",
    name: "Seloharjo",
    kapanewon: "Pundong",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "opak_oyo",
    river: "Kali Opak",
    population: 11580,
    households: 3620,
    areaKm2: 9.8,
    center: [110.345, -7.989],
    bounds: [110.324, -8.006, 110.366, -7.972],
  },
  {
    code: "3402032001",
    name: "Parangtritis",
    kapanewon: "Kretek",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "opak_oyo",
    river: "Kali Opak",
    population: 8910,
    households: 2790,
    areaKm2: 11.4,
    center: [110.307, -8.006],
    bounds: [110.282, -8.024, 110.332, -7.988],
  },
  {
    code: "3402032002",
    name: "Tirtohargo",
    kapanewon: "Kretek",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "opak_oyo",
    river: "Kali Opak",
    population: 4320,
    households: 1350,
    areaKm2: 3.9,
    center: [110.311, -7.983],
    bounds: [110.296, -7.994, 110.326, -7.972],
  },
  {
    code: "3402052001",
    name: "Pleret",
    kapanewon: "Pleret",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "opak_oyo",
    river: "Kali Opak",
    population: 11250,
    households: 3520,
    areaKm2: 4.8,
    center: [110.405, -7.861],
    bounds: [110.39, -7.875, 110.422, -7.848],
  },
  {
    code: "3402122001",
    name: "Sewon",
    kapanewon: "Sewon",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "kota",
    river: "Kali Code",
    population: 26800,
    households: 8375,
    areaKm2: 6.7,
    center: [110.365, -7.854],
    bounds: [110.348, -7.872, 110.382, -7.836],
  },
  {
    code: "3402132001",
    name: "Kasihan",
    kapanewon: "Kasihan",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "kota",
    river: "Kali Winongo",
    population: 28900,
    households: 9030,
    areaKm2: 7.4,
    center: [110.335, -7.83],
    bounds: [110.316, -7.848, 110.352, -7.812],
  },
  {
    code: "3402142001",
    name: "Banguntapan",
    kapanewon: "Banguntapan",
    kabupaten: "Bantul",
    kabupatenCode: "3402",
    corridor: "kota",
    river: "Kali Opak",
    population: 31400,
    households: 9810,
    areaKm2: 7.9,
    center: [110.415, -7.814],
    bounds: [110.398, -7.834, 110.436, -7.795],
  },

  // === 4. Koridor Perbukitan Menoreh (Kulon Progo) ===
  {
    code: "3401122001",
    name: "Samigaluh",
    kapanewon: "Samigaluh",
    kabupaten: "Kulon Progo",
    kabupatenCode: "3401",
    corridor: "menoreh",
    river: "Kali Progo",
    population: 6840,
    households: 2140,
    areaKm2: 11.2,
    center: [110.172, -7.684],
    bounds: [110.145, -7.708, 110.198, -7.66],
  },
  {
    code: "3401112001",
    name: "Kalibawang",
    kapanewon: "Kalibawang",
    kabupaten: "Kulon Progo",
    kabupatenCode: "3401",
    corridor: "menoreh",
    river: "Kali Progo",
    population: 7520,
    households: 2350,
    areaKm2: 12.6,
    center: [110.222, -7.694],
    bounds: [110.198, -7.72, 110.244, -7.668],
  },
  {
    code: "3401082001",
    name: "Kokap",
    kapanewon: "Kokap",
    kabupaten: "Kulon Progo",
    kabupatenCode: "3401",
    corridor: "menoreh",
    river: "Kali Progo",
    population: 8190,
    households: 2560,
    areaKm2: 14.4,
    center: [110.095, -7.818],
    bounds: [110.065, -7.845, 110.125, -7.79],
  },
  {
    code: "3401022001",
    name: "Wates",
    kapanewon: "Wates",
    kabupaten: "Kulon Progo",
    kabupatenCode: "3401",
    corridor: "menoreh",
    river: "Kali Progo",
    population: 14650,
    households: 4580,
    areaKm2: 6.8,
    center: [110.158, -7.858],
    bounds: [110.136, -7.878, 110.18, -7.838],
  },

  // === 5. Koridor Karst Selatan (Gunungkidul) ===
  {
    code: "3403052001",
    name: "Tepus",
    kapanewon: "Tepus",
    kabupaten: "Gunungkidul",
    kabupatenCode: "3403",
    corridor: "gunungkidul",
    river: "Kali Oyo",
    population: 9240,
    households: 2890,
    areaKm2: 18.4,
    center: [110.618, -8.112],
    bounds: [110.585, -8.145, 110.652, -8.08],
  },
  {
    code: "3403072001",
    name: "Rongkop",
    kapanewon: "Rongkop",
    kabupaten: "Gunungkidul",
    kabupatenCode: "3403",
    corridor: "gunungkidul",
    river: "Kali Oyo",
    population: 7480,
    households: 2340,
    areaKm2: 16.2,
    center: [110.728, -8.094],
    bounds: [110.695, -8.128, 110.762, -8.06],
  },
  {
    code: "3403012001",
    name: "Panggang",
    kapanewon: "Panggang",
    kabupaten: "Gunungkidul",
    kabupatenCode: "3403",
    corridor: "gunungkidul",
    river: "Kali Oyo",
    population: 8160,
    households: 2550,
    areaKm2: 17.5,
    center: [110.456, -8.032],
    bounds: [110.428, -8.062, 110.486, -8.002],
  },
  {
    code: "3403022001",
    name: "Purwosari",
    kapanewon: "Purwosari",
    kabupaten: "Gunungkidul",
    kabupatenCode: "3403",
    corridor: "gunungkidul",
    river: "Kali Oyo",
    population: 6320,
    households: 1975,
    areaKm2: 14.8,
    center: [110.398, -8.018],
    bounds: [110.372, -8.046, 110.425, -7.99],
  },
  {
    code: "3403082001",
    name: "Girisubo",
    kapanewon: "Girisubo",
    kabupaten: "Gunungkidul",
    kabupatenCode: "3403",
    corridor: "gunungkidul",
    river: "Kali Oyo",
    population: 6940,
    households: 2170,
    areaKm2: 19.1,
    center: [110.752, -8.152],
    bounds: [110.718, -8.184, 110.79, -8.12],
  },
  {
    code: "3403142001",
    name: "Patuk",
    kapanewon: "Patuk",
    kabupaten: "Gunungkidul",
    kabupatenCode: "3403",
    corridor: "gunungkidul",
    river: "Kali Oyo",
    population: 7850,
    households: 2450,
    areaKm2: 12.2,
    center: [110.496, -7.868],
    bounds: [110.468, -7.894, 110.526, -7.842],
  },
  {
    code: "3403122001",
    name: "Wonosari",
    kapanewon: "Wonosari",
    kabupaten: "Gunungkidul",
    kabupatenCode: "3403",
    corridor: "gunungkidul",
    river: "Kali Oyo",
    population: 18420,
    households: 5755,
    areaKm2: 10.6,
    center: [110.602, -7.968],
    bounds: [110.576, -7.994, 110.632, -7.942],
  },
];

function buildProvinceFeatureCollection(): FeatureCollection<Polygon> {
  // Garis tepi luar Provinsi Daerah Istimewa Yogyakarta (5 Kab/Kota)
  const provincePolygon: Feature<Polygon> = {
    type: "Feature",
    id: "34",
    properties: {
      code: "34",
      name: "Daerah Istimewa Yogyakarta",
      shortName: "DIY",
      level: "provinsi",
      admin_level: 4,
      center: [110.3695, -7.8014],
      dataStatus: DATA_STATUS,
    },
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [110.0, -7.96],
          [110.22, -7.99],
          [110.33, -8.03],
          [110.44, -8.04],
          [110.63, -8.2],
          [110.83, -8.17],
          [110.82, -7.82],
          [110.62, -7.79],
          [110.52, -7.77],
          [110.52, -7.65],
          [110.46, -7.54],
          [110.37, -7.56],
          [110.24, -7.65],
          [110.12, -7.64],
          [110.01, -7.78],
          [110.0, -7.96],
        ],
      ],
    },
  };

  return {
    type: "FeatureCollection",
    features: [provincePolygon],
  };
}

function buildEnrichedKabupatenFeatureCollection(): FeatureCollection<Polygon> {
  const base = buildDiyRegionFallback();
  const baseKabFeatures = base.admin.features.filter(
    (f) => f.properties?.level === "kabupaten"
  );

  const kabCenterMap = new Map<string, [number, number]>(
    base.pack.kabupaten.map((k) => [k.code, k.center])
  );

  return {
    type: "FeatureCollection",
    features: baseKabFeatures.map((f) => {
      const code = String(f.properties?.code ?? f.id ?? "");
      return {
        ...f,
        properties: {
          ...f.properties,
          admin_level: 6,
          level: "kabupaten",
          center: kabCenterMap.get(code) ?? [110.3695, -7.8014],
          dataStatus: DATA_STATUS,
        },
      };
    }),
  };
}

function buildEnrichedKalurahanFeatureCollection(): FeatureCollection<Polygon> {
  return {
    type: "FeatureCollection",
    features: ENRICHED_KALURAHAN_DEFS.map((item) => ({
      type: "Feature",
      id: item.code,
      properties: {
        code: item.code,
        name: item.name,
        kapanewon: item.kapanewon,
        kabupaten: item.kabupaten,
        kabupatenCode: item.kabupatenCode,
        corridor: item.corridor,
        river: item.river,
        level: "kalurahan",
        admin_level: 8,
        population: item.population,
        households: item.households,
        areaKm2: item.areaKm2,
        center: item.center,
        dataStatus: DATA_STATUS,
      },
      geometry: makeBoxPolygon(
        item.bounds[0],
        item.bounds[1],
        item.bounds[2],
        item.bounds[3]
      ),
    })),
  };
}

function buildRivers7FeatureCollection(): FeatureCollection<LineString> {
  const base5 = buildDiyRegionFallback().rivers.features;

  const extraRivers: Feature<LineString>[] = [
    {
      type: "Feature",
      id: "kali_progo",
      properties: {
        id: "kali_progo",
        name: "Kali Progo",
        corridor: "barat",
        kabupatenList: ["Sleman", "Kulon Progo", "Bantul"],
        lengthKm: 48.2,
        hazardRole: "sungai_batas_barat_diy",
        dataStatus: DATA_STATUS,
      },
      geometry: {
        type: "LineString",
        coordinates: [
          [110.258, -7.652],
          [110.25, -7.698],
          [110.244, -7.748],
          [110.24, -7.798],
          [110.236, -7.854],
          [110.232, -7.912],
          [110.224, -7.968],
          [110.205, -7.994],
        ],
      },
    },
    {
      type: "Feature",
      id: "kali_winongo",
      properties: {
        id: "kali_winongo",
        name: "Kali Winongo",
        corridor: "kota",
        kabupatenList: ["Sleman", "Kota Yogyakarta", "Bantul"],
        lengthKm: 28.4,
        hazardRole: "koridor_banjir_barat_kota",
        dataStatus: DATA_STATUS,
      },
      geometry: {
        type: "LineString",
        coordinates: [
          [110.352, -7.71],
          [110.354, -7.748],
          [110.355, -7.782],
          [110.353, -7.808],
          [110.346, -7.842],
          [110.338, -7.884],
          [110.332, -7.926],
          [110.326, -7.964],
        ],
      },
    },
  ];

  return {
    type: "FeatureCollection",
    features: [...base5, ...extraRivers],
  };
}

export function buildEnrichedDiyBoundaries(): EnrichedDiyBoundariesBundle {
  return {
    province: buildProvinceFeatureCollection(),
    kabupaten: buildEnrichedKabupatenFeatureCollection(),
    kalurahan: buildEnrichedKalurahanFeatureCollection(),
    rivers7: buildRivers7FeatureCollection(),
  };
}

export function loadDiyProvinceGeoJson(): FeatureCollection<Polygon> {
  const filePath = path.join(getDiyRegionDir(), "province.geojson");
  if (!fs.existsSync(filePath)) {
    return buildEnrichedDiyBoundaries().province;
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as FeatureCollection<Polygon>;
}

export function loadDiyKabupatenGeoJson(): FeatureCollection<Polygon> {
  const filePath = path.join(getDiyRegionDir(), "kabupaten.geojson");
  if (!fs.existsSync(filePath)) {
    return buildEnrichedDiyBoundaries().kabupaten;
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as FeatureCollection<Polygon>;
}

export function loadDiyKalurahanGeoJson(): FeatureCollection<Polygon> {
  const filePath = path.join(getDiyRegionDir(), "kalurahan.geojson");
  if (!fs.existsSync(filePath)) {
    return buildEnrichedDiyBoundaries().kalurahan;
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as FeatureCollection<Polygon>;
}

export function loadDiyKapanewonGeoJson(): FeatureCollection<Polygon> {
  const filePath = path.join(getDiyRegionDir(), "kapanewon.geojson");
  if (!fs.existsSync(filePath)) {
    return { type: "FeatureCollection", features: [] };
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as FeatureCollection<Polygon>;
}

export function loadDiyRivers7GeoJson(): FeatureCollection<LineString> {
  const filePath = path.join(getDiyRegionDir(), "rivers-7.geojson");
  if (!fs.existsSync(filePath)) {
    return buildEnrichedDiyBoundaries().rivers7;
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as FeatureCollection<LineString>;
}

export function loadDiyEnrichedBoundaries(): EnrichedDiyBoundariesBundle {
  return {
    province: loadDiyProvinceGeoJson(),
    kabupaten: loadDiyKabupatenGeoJson(),
    kalurahan: loadDiyKalurahanGeoJson(),
    rivers7: loadDiyRivers7GeoJson(),
  };
}
