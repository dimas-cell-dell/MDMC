import fs from "node:fs";
import path from "node:path";
import type { Feature, FeatureCollection, LineString, Polygon } from "geojson";

export const DIY_BBOX: readonly [number, number, number, number] = [
  110.0, -8.21, 110.84, -7.54,
];

export const DIY_CENTER: readonly [number, number] = [110.37, -7.8];

export interface KapanewonMeta {
  code: string;
  name: string;
  kabupatenCode: string;
  kabupaten: string;
  population: number;
  corridor: "merapi" | "opak_oyo" | "kota" | "barat" | "timur";
  dataStatus: string;
}

export interface KabupatenMeta {
  code: string;
  name: string;
  shortName: string;
  population: number;
  areaKm2: number;
  center: [number, number];
  kapanewon: KapanewonMeta[];
  dataStatus: string;
}

export interface KalurahanKoridorMeta {
  code: string;
  name: string;
  kapanewon: string;
  kabupaten: string;
  corridor: "merapi" | "opak_oyo";
  river: string;
  population: number;
  households: number;
  areaKm2: number;
  center: [number, number];
  dataStatus: string;
}

export interface DiyRegionPack {
  regionId: "diy";
  provinceCode: "34";
  provinceName: "Daerah Istimewa Yogyakarta";
  bbox: [number, number, number, number];
  center: [number, number];
  totalKabupaten: number;
  totalKapanewon: number;
  dataStatus: string;
  sourceMode: "remote_open_data" | "offline_fallback";
  attribution: string;
  kabupaten: KabupatenMeta[];
  kalurahanKoridor: KalurahanKoridorMeta[];
}

export interface DiyRegionBundle {
  pack: DiyRegionPack;
  admin: FeatureCollection<Polygon>;
  rivers: FeatureCollection<LineString>;
  sumberMd: string;
}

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

interface RawKapDef {
  name: string;
  pop: number;
  corridor: KapanewonMeta["corridor"];
}

function buildKapanewonList(
  kabCode: string,
  kabShort: string,
  defs: readonly RawKapDef[]
): KapanewonMeta[] {
  return defs.map((d, idx) => ({
    code: `${kabCode}${String(idx + 1).padStart(2, "0")}`,
    name: d.name,
    kabupatenCode: kabCode,
    kabupaten: kabShort,
    population: d.pop,
    corridor: d.corridor,
    dataStatus: "SIMULASI",
  }));
}

const SLEMAN_KAPANEWON: readonly RawKapDef[] = [
  { name: "Cangkringan", pop: 32400, corridor: "merapi" },
  { name: "Pakem", pop: 39100, corridor: "merapi" },
  { name: "Ngaglik", pop: 112500, corridor: "merapi" },
  { name: "Ngemplak", pop: 67800, corridor: "merapi" },
  { name: "Kalasan", pop: 88900, corridor: "merapi" },
  { name: "Turi", pop: 37900, corridor: "merapi" },
  { name: "Tempel", pop: 56200, corridor: "merapi" },
  { name: "Sleman", pop: 71800, corridor: "merapi" },
  { name: "Mlati", pop: 109400, corridor: "kota" },
  { name: "Depok", pop: 138600, corridor: "kota" },
  { name: "Berbah", pop: 60400, corridor: "opak_oyo" },
  { name: "Prambanan", pop: 55100, corridor: "opak_oyo" },
  { name: "Gamping", pop: 104200, corridor: "barat" },
  { name: "Godean", pop: 74900, corridor: "barat" },
  { name: "Moyudan", pop: 35600, corridor: "barat" },
  { name: "Minggir", pop: 33400, corridor: "barat" },
  { name: "Seyegan", pop: 51800, corridor: "barat" },
];

const BANTUL_KAPANEWON: readonly RawKapDef[] = [
  { name: "Pundong", pop: 36800, corridor: "opak_oyo" },
  { name: "Imogiri", pop: 64900, corridor: "opak_oyo" },
  { name: "Kretek", pop: 31200, corridor: "opak_oyo" },
  { name: "Jetis", pop: 59400, corridor: "opak_oyo" },
  { name: "Pleret", pop: 50300, corridor: "opak_oyo" },
  { name: "Bambanglipuro", pop: 42700, corridor: "opak_oyo" },
  { name: "Sanden", pop: 32500, corridor: "barat" },
  { name: "Srandakan", pop: 31800, corridor: "barat" },
  { name: "Pandak", pop: 53400, corridor: "barat" },
  { name: "Bantul", pop: 67200, corridor: "opak_oyo" },
  { name: "Pajangan", pop: 38900, corridor: "barat" },
  { name: "Sewon", pop: 108500, corridor: "kota" },
  { name: "Kasihan", pop: 114300, corridor: "kota" },
  { name: "Banguntapan", pop: 121600, corridor: "kota" },
  { name: "Piyungan", pop: 56200, corridor: "opak_oyo" },
  { name: "Dlingo", pop: 39800, corridor: "timur" },
  { name: "Sedayu", pop: 49900, corridor: "barat" },
];

const KOTA_KEMANTREN: readonly RawKapDef[] = [
  { name: "Danurejan", pop: 21400, corridor: "kota" },
  { name: "Gedongtengen", pop: 19600, corridor: "kota" },
  { name: "Gondokusuman", pop: 42800, corridor: "kota" },
  { name: "Gondomanan", pop: 15100, corridor: "kota" },
  { name: "Jetis", pop: 26700, corridor: "kota" },
  { name: "Kotagede", pop: 34900, corridor: "kota" },
  { name: "Kraton", pop: 21800, corridor: "kota" },
  { name: "Mantrijeron", pop: 35600, corridor: "kota" },
  { name: "Mergangsan", pop: 32400, corridor: "kota" },
  { name: "Ngampilan", pop: 18500, corridor: "kota" },
  { name: "Pakualaman", pop: 10900, corridor: "kota" },
  { name: "Tegalrejo", pop: 37200, corridor: "kota" },
  { name: "Umbulharjo", pop: 74500, corridor: "kota" },
  { name: "Wirobrajan", pop: 27900, corridor: "kota" },
];

const KULON_PROGO_KAPANEWON: readonly RawKapDef[] = [
  { name: "Temon", pop: 28900, corridor: "barat" },
  { name: "Wates", pop: 49200, corridor: "barat" },
  { name: "Panjatan", pop: 39100, corridor: "barat" },
  { name: "Galur", pop: 32700, corridor: "barat" },
  { name: "Lendah", pop: 41600, corridor: "barat" },
  { name: "Sentolo", pop: 50400, corridor: "barat" },
  { name: "Pengasih", pop: 53100, corridor: "barat" },
  { name: "Kokap", pop: 36800, corridor: "barat" },
  { name: "Girimulyo", pop: 25400, corridor: "barat" },
  { name: "Nanggulan", pop: 31200, corridor: "barat" },
  { name: "Kalibawang", pop: 30100, corridor: "barat" },
  { name: "Samigaluh", pop: 28300, corridor: "barat" },
];

const GUNUNGKIDUL_KAPANEWON: readonly RawKapDef[] = [
  { name: "Panggang", pop: 29800, corridor: "timur" },
  { name: "Purwosari", pop: 21600, corridor: "timur" },
  { name: "Paliyan", pop: 33400, corridor: "timur" },
  { name: "Saptosari", pop: 39200, corridor: "timur" },
  { name: "Tepus", pop: 36700, corridor: "timur" },
  { name: "Tanjungsari", pop: 29400, corridor: "timur" },
  { name: "Rongkop", pop: 29900, corridor: "timur" },
  { name: "Girisubo", pop: 25800, corridor: "timur" },
  { name: "Semanu", pop: 58900, corridor: "timur" },
  { name: "Ponjong", pop: 55400, corridor: "timur" },
  { name: "Karangmojo", pop: 56200, corridor: "timur" },
  { name: "Wonosari", pop: 88400, corridor: "timur" },
  { name: "Playen", pop: 61700, corridor: "timur" },
  { name: "Patuk", pop: 34800, corridor: "timur" },
  { name: "Gedangsari", pop: 39600, corridor: "timur" },
  { name: "Nglipar", pop: 33500, corridor: "timur" },
  { name: "Ngawen", pop: 34900, corridor: "timur" },
  { name: "Semin", pop: 56300, corridor: "timur" },
];

interface RawKalurahanPoly {
  meta: KalurahanKoridorMeta;
  bounds: [number, number, number, number];
}

const KALURAHAN_KORIDOR_DEFS: readonly RawKalurahanPoly[] = [
  // Koridor Merapi (Sleman — Kali Gendol & Kali Boyong)
  {
    meta: {
      code: "3404012001",
      name: "Glagaharjo",
      kapanewon: "Cangkringan",
      kabupaten: "Sleman",
      corridor: "merapi",
      river: "Kali Gendol",
      population: 4120,
      households: 1290,
      areaKm2: 7.4,
      center: [110.453, -7.582],
      dataStatus: "SIMULASI",
    },
    bounds: [110.438, -7.605, 110.468, -7.56],
  },
  {
    meta: {
      code: "3404012002",
      name: "Kepuharjo",
      kapanewon: "Cangkringan",
      kabupaten: "Sleman",
      corridor: "merapi",
      river: "Kali Gendol",
      population: 3850,
      households: 1180,
      areaKm2: 8.6,
      center: [110.445, -7.621],
      dataStatus: "SIMULASI",
    },
    bounds: [110.433, -7.638, 110.458, -7.605],
  },
  {
    meta: {
      code: "3404012003",
      name: "Umbulharjo",
      kapanewon: "Cangkringan",
      kabupaten: "Sleman",
      corridor: "merapi",
      river: "Kali Boyong",
      population: 4940,
      households: 1520,
      areaKm2: 8.2,
      center: [110.425, -7.61],
      dataStatus: "SIMULASI",
    },
    bounds: [110.415, -7.635, 110.434, -7.585],
  },
  {
    meta: {
      code: "3404012004",
      name: "Argomulyo",
      kapanewon: "Cangkringan",
      kabupaten: "Sleman",
      corridor: "merapi",
      river: "Kali Gendol",
      population: 6780,
      households: 2140,
      areaKm2: 9.1,
      center: [110.458, -7.655],
      dataStatus: "SIMULASI",
    },
    bounds: [110.445, -7.672, 110.472, -7.638],
  },
  {
    meta: {
      code: "3404012005",
      name: "Wukirsari",
      kapanewon: "Cangkringan",
      kabupaten: "Sleman",
      corridor: "merapi",
      river: "Kali Gendol",
      population: 9150,
      households: 2890,
      areaKm2: 11.8,
      center: [110.452, -7.688],
      dataStatus: "SIMULASI",
    },
    bounds: [110.436, -7.705, 110.468, -7.672],
  },
  {
    meta: {
      code: "3404022001",
      name: "Hargobinangun",
      kapanewon: "Pakem",
      kabupaten: "Sleman",
      corridor: "merapi",
      river: "Kali Boyong",
      population: 8420,
      households: 2630,
      areaKm2: 12.1,
      center: [110.412, -7.596],
      dataStatus: "SIMULASI",
    },
    bounds: [110.4, -7.628, 110.424, -7.565],
  },
  {
    meta: {
      code: "3404022002",
      name: "Pakembinangun",
      kapanewon: "Pakem",
      kabupaten: "Sleman",
      corridor: "merapi",
      river: "Kali Boyong",
      population: 6920,
      households: 2170,
      areaKm2: 7.9,
      center: [110.412, -7.65],
      dataStatus: "SIMULASI",
    },
    bounds: [110.4, -7.672, 110.424, -7.628],
  },
  {
    meta: {
      code: "3404022003",
      name: "Purwobinangun",
      kapanewon: "Pakem",
      kabupaten: "Sleman",
      corridor: "merapi",
      river: "Kali Boyong",
      population: 7640,
      households: 2380,
      areaKm2: 10.4,
      center: [110.391, -7.648],
      dataStatus: "SIMULASI",
    },
    bounds: [110.38, -7.67, 110.4, -7.626],
  },

  // Koridor DAS Opak & Oyo (Bantul)
  {
    meta: {
      code: "3402042001",
      name: "Trimulyo",
      kapanewon: "Jetis",
      kabupaten: "Bantul",
      corridor: "opak_oyo",
      river: "Kali Opak",
      population: 14200,
      households: 4380,
      areaKm2: 6.4,
      center: [110.392, -7.883],
      dataStatus: "SIMULASI",
    },
    bounds: [110.378, -7.898, 110.406, -7.868],
  },
  {
    meta: {
      code: "3402022001",
      name: "Kebonagung",
      kapanewon: "Imogiri",
      kabupaten: "Bantul",
      corridor: "opak_oyo",
      river: "Kali Opak",
      population: 5140,
      households: 1620,
      areaKm2: 4.1,
      center: [110.381, -7.912],
      dataStatus: "SIMULASI",
    },
    bounds: [110.368, -7.926, 110.394, -7.898],
  },
  {
    meta: {
      code: "3402022002",
      name: "Imogiri",
      kapanewon: "Imogiri",
      kabupaten: "Bantul",
      corridor: "opak_oyo",
      river: "Kali Opak",
      population: 6450,
      households: 2010,
      areaKm2: 5.2,
      center: [110.385, -7.929],
      dataStatus: "SIMULASI",
    },
    bounds: [110.372, -7.942, 110.398, -7.916],
  },
  {
    meta: {
      code: "3402022003",
      name: "Sriharjo",
      kapanewon: "Imogiri",
      kabupaten: "Bantul",
      corridor: "opak_oyo",
      river: "Kali Oyo",
      population: 8760,
      households: 2740,
      areaKm2: 7.3,
      center: [110.381, -7.948],
      dataStatus: "SIMULASI",
    },
    bounds: [110.366, -7.962, 110.396, -7.934],
  },
  {
    meta: {
      code: "3402022004",
      name: "Selopamioro",
      kapanewon: "Imogiri",
      kabupaten: "Bantul",
      corridor: "opak_oyo",
      river: "Kali Oyo",
      population: 12840,
      households: 4010,
      areaKm2: 18.6,
      center: [110.414, -7.96],
      dataStatus: "SIMULASI",
    },
    bounds: [110.386, -7.978, 110.442, -7.942],
  },
  {
    meta: {
      code: "3402012001",
      name: "Srihardono",
      kapanewon: "Pundong",
      kabupaten: "Bantul",
      corridor: "opak_oyo",
      river: "Kali Opak",
      population: 13650,
      households: 4260,
      areaKm2: 6.9,
      center: [110.348, -7.957],
      dataStatus: "SIMULASI",
    },
    bounds: [110.332, -7.972, 110.364, -7.942],
  },
  {
    meta: {
      code: "3402012002",
      name: "Panjangrejo",
      kapanewon: "Pundong",
      kabupaten: "Bantul",
      corridor: "opak_oyo",
      river: "Kali Opak",
      population: 10120,
      households: 3160,
      areaKm2: 5.5,
      center: [110.346, -7.931],
      dataStatus: "SIMULASI",
    },
    bounds: [110.33, -7.944, 110.362, -7.918],
  },
  {
    meta: {
      code: "3402012003",
      name: "Seloharjo",
      kapanewon: "Pundong",
      kabupaten: "Bantul",
      corridor: "opak_oyo",
      river: "Kali Opak",
      population: 11580,
      households: 3620,
      areaKm2: 9.8,
      center: [110.345, -7.989],
      dataStatus: "SIMULASI",
    },
    bounds: [110.324, -8.006, 110.366, -7.972],
  },
  {
    meta: {
      code: "3402032001",
      name: "Parangtritis",
      kapanewon: "Kretek",
      kabupaten: "Bantul",
      corridor: "opak_oyo",
      river: "Kali Opak",
      population: 8910,
      households: 2790,
      areaKm2: 11.4,
      center: [110.307, -8.006],
      dataStatus: "SIMULASI",
    },
    bounds: [110.282, -8.024, 110.332, -7.988],
  },
  {
    meta: {
      code: "3402032002",
      name: "Tirtohargo",
      kapanewon: "Kretek",
      kabupaten: "Bantul",
      corridor: "opak_oyo",
      river: "Kali Opak",
      population: 4320,
      households: 1350,
      areaKm2: 3.9,
      center: [110.311, -7.983],
      dataStatus: "SIMULASI",
    },
    bounds: [110.296, -7.994, 110.326, -7.972],
  },
];

function buildKabupatenFeatures(
  kabList: readonly KabupatenMeta[],
  statusLabel: string
): Feature<Polygon>[] {
  const polygons: Record<string, [number, number][][]> = {
    "3404": [
      [
        [110.22, -7.78],
        [110.34, -7.78],
        [110.35, -7.77],
        [110.42, -7.78],
        [110.52, -7.77],
        [110.52, -7.65],
        [110.46, -7.54],
        [110.37, -7.56],
        [110.24, -7.67],
        [110.22, -7.78],
      ],
    ],
    "3471": [
      [
        [110.345, -7.835],
        [110.405, -7.835],
        [110.405, -7.77],
        [110.345, -7.77],
        [110.345, -7.835],
      ],
    ],
    "3402": [
      [
        [110.22, -7.99],
        [110.33, -8.03],
        [110.46, -7.99],
        [110.49, -7.85],
        [110.41, -7.8],
        [110.34, -7.83],
        [110.24, -7.8],
        [110.22, -7.99],
      ],
    ],
    "3401": [
      [
        [110.0, -7.96],
        [110.23, -7.99],
        [110.25, -7.78],
        [110.24, -7.65],
        [110.12, -7.64],
        [110.01, -7.78],
        [110.0, -7.96],
      ],
    ],
    "3403": [
      [
        [110.44, -8.04],
        [110.63, -8.2],
        [110.83, -8.17],
        [110.82, -7.82],
        [110.62, -7.79],
        [110.48, -7.83],
        [110.44, -8.04],
      ],
    ],
  };

  return kabList.map((kab) => ({
    type: "Feature",
    id: kab.code,
    properties: {
      code: kab.code,
      name: kab.name,
      shortName: kab.shortName,
      level: "kabupaten",
      kabupaten: kab.shortName,
      population: kab.population,
      areaKm2: kab.areaKm2,
      kapanewonCount: kab.kapanewon.length,
      dataStatus: statusLabel,
    },
    geometry: {
      type: "Polygon",
      coordinates: polygons[kab.code] ?? makeBoxPolygon(110.3, -7.9, 110.4, -7.8).coordinates,
    },
  }));
}

function buildKalurahanFeatures(statusLabel: string): Feature<Polygon>[] {
  return KALURAHAN_KORIDOR_DEFS.map((item) => ({
    type: "Feature",
    id: item.meta.code,
    properties: {
      code: item.meta.code,
      name: item.meta.name,
      kapanewon: item.meta.kapanewon,
      kabupaten: item.meta.kabupaten,
      corridor: item.meta.corridor,
      river: item.meta.river,
      level: "kalurahan",
      population: item.meta.population,
      households: item.meta.households,
      areaKm2: item.meta.areaKm2,
      dataStatus: statusLabel,
    },
    geometry: makeBoxPolygon(
      item.bounds[0],
      item.bounds[1],
      item.bounds[2],
      item.bounds[3]
    ),
  }));
}

function buildRiversGeoJson(statusLabel: string): FeatureCollection<LineString> {
  const features: Feature<LineString>[] = [
    {
      type: "Feature",
      id: "kali_gendol",
      properties: {
        id: "kali_gendol",
        name: "Kali Gendol",
        corridor: "merapi",
        kabupatenList: ["Sleman"],
        lengthKm: 23.4,
        hazardRole: "jalur_lahar_dingin_merapi",
        dataStatus: statusLabel,
      },
      geometry: {
        type: "LineString",
        coordinates: [
          [110.446, -7.552],
          [110.451, -7.578],
          [110.454, -7.602],
          [110.449, -7.624],
          [110.456, -7.652],
          [110.454, -7.686],
          [110.461, -7.718],
          [110.468, -7.752],
        ],
      },
    },
    {
      type: "Feature",
      id: "kali_boyong",
      properties: {
        id: "kali_boyong",
        name: "Kali Boyong",
        corridor: "merapi",
        kabupatenList: ["Sleman"],
        lengthKm: 22.8,
        hazardRole: "jalur_lahar_dingin_merapi",
        dataStatus: statusLabel,
      },
      geometry: {
        type: "LineString",
        coordinates: [
          [110.422, -7.56],
          [110.418, -7.588],
          [110.416, -7.614],
          [110.412, -7.644],
          [110.405, -7.674],
          [110.394, -7.708],
          [110.382, -7.736],
          [110.376, -7.755],
        ],
      },
    },
    {
      type: "Feature",
      id: "kali_code",
      properties: {
        id: "kali_code",
        name: "Kali Code",
        corridor: "kota",
        kabupatenList: ["Sleman", "Kota Yogyakarta", "Bantul"],
        lengthKm: 16.2,
        hazardRole: "koridor_banjir_perkotaan",
        dataStatus: statusLabel,
      },
      geometry: {
        type: "LineString",
        coordinates: [
          [110.376, -7.755],
          [110.373, -7.778],
          [110.371, -7.798],
          [110.374, -7.822],
          [110.379, -7.848],
          [110.384, -7.872],
          [110.388, -7.892],
        ],
      },
    },
    {
      type: "Feature",
      id: "kali_opak",
      properties: {
        id: "kali_opak",
        name: "Kali Opak",
        corridor: "opak_oyo",
        kabupatenList: ["Sleman", "Bantul"],
        lengthKm: 39.6,
        hazardRole: "koridor_banjir_bantul",
        dataStatus: statusLabel,
      },
      geometry: {
        type: "LineString",
        coordinates: [
          [110.482, -7.742],
          [110.456, -7.782],
          [110.432, -7.824],
          [110.405, -7.862],
          [110.391, -7.884],
          [110.382, -7.912],
          [110.38, -7.932],
          [110.365, -7.958],
          [110.346, -7.962],
          [110.336, -7.982],
          [110.312, -7.988],
          [110.289, -8.015],
        ],
      },
    },
    {
      type: "Feature",
      id: "kali_oyo",
      properties: {
        id: "kali_oyo",
        name: "Kali Oyo",
        corridor: "opak_oyo",
        kabupatenList: ["Gunungkidul", "Bantul"],
        lengthKm: 34.5,
        hazardRole: "koridor_banjir_bantul",
        dataStatus: statusLabel,
      },
      geometry: {
        type: "LineString",
        coordinates: [
          [110.65, -7.91],
          [110.59, -7.926],
          [110.525, -7.942],
          [110.46, -7.955],
          [110.414, -7.958],
          [110.384, -7.952],
          [110.365, -7.958],
        ],
      },
    },
  ];

  return {
    type: "FeatureCollection",
    features,
  };
}

export function buildDiyRegionFallback(): DiyRegionBundle {
  const statusLabel = "SIMULASI — Koordinat Pendekatan";
  const slemanKap = buildKapanewonList("3404", "Sleman", SLEMAN_KAPANEWON);
  const bantulKap = buildKapanewonList("3402", "Bantul", BANTUL_KAPANEWON);
  const kotaKap = buildKapanewonList("3471", "Kota Yogyakarta", KOTA_KEMANTREN);
  const kpKap = buildKapanewonList("3401", "Kulon Progo", KULON_PROGO_KAPANEWON);
  const gkKap = buildKapanewonList("3403", "Gunungkidul", GUNUNGKIDUL_KAPANEWON);

  const kabupaten: KabupatenMeta[] = [
    {
      code: "3404",
      name: "Kabupaten Sleman",
      shortName: "Sleman",
      population: slemanKap.reduce((s, k) => s + k.population, 0),
      areaKm2: 574.8,
      center: [110.38, -7.69],
      kapanewon: slemanKap,
      dataStatus: "SIMULASI",
    },
    {
      code: "3402",
      name: "Kabupaten Bantul",
      shortName: "Bantul",
      population: bantulKap.reduce((s, k) => s + k.population, 0),
      areaKm2: 506.9,
      center: [110.35, -7.92],
      kapanewon: bantulKap,
      dataStatus: "SIMULASI",
    },
    {
      code: "3471",
      name: "Kota Yogyakarta",
      shortName: "Kota Yogyakarta",
      population: kotaKap.reduce((s, k) => s + k.population, 0),
      areaKm2: 32.5,
      center: [110.37, -7.8],
      kapanewon: kotaKap,
      dataStatus: "SIMULASI",
    },
    {
      code: "3401",
      name: "Kabupaten Kulon Progo",
      shortName: "Kulon Progo",
      population: kpKap.reduce((s, k) => s + k.population, 0),
      areaKm2: 586.3,
      center: [110.14, -7.82],
      kapanewon: kpKap,
      dataStatus: "SIMULASI",
    },
    {
      code: "3403",
      name: "Kabupaten Gunungkidul",
      shortName: "Gunungkidul",
      population: gkKap.reduce((s, k) => s + k.population, 0),
      areaKm2: 1485.4,
      center: [110.62, -7.99],
      kapanewon: gkKap,
      dataStatus: "SIMULASI",
    },
  ];

  const totalKapanewon = kabupaten.reduce((s, k) => s + k.kapanewon.length, 0);

  const pack: DiyRegionPack = {
    regionId: "diy",
    provinceCode: "34",
    provinceName: "Daerah Istimewa Yogyakarta",
    bbox: [DIY_BBOX[0], DIY_BBOX[1], DIY_BBOX[2], DIY_BBOX[3]],
    center: [DIY_CENTER[0], DIY_CENTER[1]],
    totalKabupaten: kabupaten.length,
    totalKapanewon,
    dataStatus: statusLabel,
    sourceMode: "offline_fallback",
    attribution:
      "Batas administratif: HDX COD-AB (CC BY-IGO) · Sungai & koridor: OpenStreetMap (ODbL) · SIMULASI — Koordinat Pendekatan",
    kabupaten,
    kalurahanKoridor: KALURAHAN_KORIDOR_DEFS.map((d) => d.meta),
  };

  const admin: FeatureCollection<Polygon> = {
    type: "FeatureCollection",
    features: [
      ...buildKabupatenFeatures(kabupaten, statusLabel),
      ...buildKalurahanFeatures(statusLabel),
    ],
  };

  const rivers = buildRiversGeoJson(statusLabel);

  const sumberMd = [
    "# Sumber & Lisensi Paket Wilayah DIY (`data/region/diy/`)",
    "",
    "> **Status Data:** `SIMULASI — Koordinat Pendekatan` (siap 100% luring untuk prototipe presentasi MDIS Pilot DIY).",
    "",
    "## Sumber Referensi & Lisensi Terbuka",
    "1. **Batas Administratif (5 Kabupaten/Kota & 78 Kapanewon/Kemantren):** Mengacu pada klasifikasi wilayah resmi Daerah Istimewa Yogyakarta dan kerangka **HDX COD-AB Indonesia** (Lisensi: **CC BY-IGO**).",
    "2. **Geometri 5 Sungai Utama DIY (Kali Gendol, Kali Boyong, Kali Code, Kali Opak, Kali Oyo):** Mengacu pada jaringan hidrologi **OpenStreetMap** (Lisensi: **ODbL**).",
    "3. **Populasi & Rumah Tangga Wilayah:** Seluruh angka penduduk di `pack.json` dan `admin.geojson` berlabel **`SIMULASI`** untuk keperluan kalibrasi skenario latihan *\"Satu Hari di MDMC DIY\"* dan tidak dimaksudkan sebagai data sensus resmi BPS/Dukcapil.",
    "",
    "## Cakupan Paket Wilayah DIY",
    "- **5 Kabupaten/Kota:** Sleman (17 kapanewon), Bantul (17 kapanewon), Kota Yogyakarta (14 kemantren), Kulon Progo (12 kapanewon), Gunungkidul (18 kapanewon) — total **78 kapanewon/kemantren**.",
    "- **18 Kalurahan Koridor Merapi & DAS Opak–Oyo:** Glagaharjo, Kepuharjo, Umbulharjo, Argomulyo, Wukirsari, Hargobinangun, Pakembinangun, Purwobinangun (Sleman); Trimulyo, Kebonagung, Imogiri, Sriharjo, Selopamioro, Srihardono, Panjangrejo, Seloharjo, Parangtritis, Tirtohargo (Bantul).",
    "- **5 Sungai Utama:** Kali Gendol, Kali Boyong, Kali Code, Kali Opak, Kali Oyo.",
    "",
    "## Replikasi Nasional (38 PWM)",
    "Format `RegionPack` ini dirancang agar 37 PWM lain di Indonesia cukup menukar paket `data/region/<provinsi>/` tanpa mengubah mesin domain maupun antarmuka MDIS.",
    "",
  ].join("\n");

  return { pack, admin, rivers, sumberMd };
}

export function getDiyRegionDir(): string {
  return path.resolve(process.cwd(), "data", "region", "diy");
}

export function loadDiyRegionPack(): DiyRegionPack {
  const filePath = path.join(getDiyRegionDir(), "pack.json");
  if (!fs.existsSync(filePath)) {
    return buildDiyRegionFallback().pack;
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as DiyRegionPack;
}

export function loadDiyAdminGeoJson(): FeatureCollection<Polygon> {
  const filePath = path.join(getDiyRegionDir(), "admin.geojson");
  if (!fs.existsSync(filePath)) {
    return buildDiyRegionFallback().admin;
  }
  return JSON.parse(
    fs.readFileSync(filePath, "utf8")
  ) as FeatureCollection<Polygon>;
}

export function loadDiyRiversGeoJson(): FeatureCollection<LineString> {
  const filePath = path.join(getDiyRegionDir(), "rivers.geojson");
  if (!fs.existsSync(filePath)) {
    return buildDiyRegionFallback().rivers;
  }
  return JSON.parse(
    fs.readFileSync(filePath, "utf8")
  ) as FeatureCollection<LineString>;
}
