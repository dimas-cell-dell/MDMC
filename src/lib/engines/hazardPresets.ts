import type { Feature, Polygon } from "geojson";
import type {
  HazardType,
  IncidentRecord,
  IncidentVulnerableBreakdown,
} from "@/lib/types/incident";

export interface HazardPresetDefinition {
  id: string;
  hazard: HazardType;
  regionScope?: "DIY" | "NASIONAL";
  scenarioName: string;
  shortLocation: string;
  severity: "waspada" | "siaga" | "awas";
  kabupatenCodes: string[];
  kabupatenNames: string[];
  kalurahanCount: number;
  kalurahanNames: string[];
  affected: number;
  areaKm2: number;
  corridorKm: number;
  coordinates: [number, number]; // [lng, lat]
  polygonGeoJson: Feature<Polygon>;
  mmi: number;
  damagedHouses?: number;
  householdsAffected?: number;
  sitesCount?: number;
  sarSites?: number;
  riverCount?: number;
  specialParamLabel: string;
  summary: string;
}

function getDisplacedRateDeterministic(hazard: HazardType, mmi: number): number {
  switch (hazard) {
    case "banjir":
      return 0.142;
    case "banjir_bandang":
      return 0.45;
    case "lahar_dingin":
      return 0.3;
    case "longsor":
      return 0.5;
    case "gempa":
      if (mmi <= 4) return 0.02;
      if (mmi <= 5) return 0.08;
      if (mmi <= 6) return 0.22;
      if (mmi <= 7) return 0.45;
      if (mmi <= 8) return 0.7;
      return 0.85;
    case "tsunami":
      return 0.85;
    case "likuifaksi":
      return 0.8;
    case "erupsi":
      return 0.9;
    case "cuaca_ekstrem":
      return 0.05;
    case "gelombang_ekstrem":
      return 0.1;
    case "kekeringan":
      return 0;
    case "karhutla":
      return 0.08;
  }
}

function makeEllipsePolygon(
  center: [number, number],
  radiusLngKm: number,
  radiusLatKm: number,
  rotationRad = 0,
  steps = 24
): Feature<Polygon> {
  const latScale = radiusLatKm / 111.0;
  const lngScale =
    radiusLngKm /
    (111.0 * Math.max(0.2, Math.cos((center[1] * Math.PI) / 180)));
  const cosR = Math.cos(rotationRad);
  const sinR = Math.sin(rotationRad);

  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * Math.PI * 2;
    const x = Math.cos(theta) * lngScale;
    const y = Math.sin(theta) * latScale;
    const rx = x * cosR - y * sinR;
    const ry = x * sinR + y * cosR;
    ring.push([
      Number((center[0] + rx).toFixed(5)),
      Number((center[1] + ry).toFixed(5)),
    ]);
  }
  return {
    type: "Feature",
    properties: { dataStatus: "ZONA SIMULASI · MODEL KONSEPTUAL" },
    geometry: {
      type: "Polygon",
      coordinates: [ring],
    },
  };
}

function buildVulnerable(basePeople: number): IncidentVulnerableBreakdown {
  const safe = Math.max(0, Math.round(basePeople));
  return {
    lansia: Math.round(safe * 0.12),
    balita: Math.round(safe * 0.08),
    ibuHamil: Math.round(safe * 0.02),
    disabilitas: Math.round(safe * 0.03),
  };
}

export const HAZARD_PRESETS: Record<HazardType, HazardPresetDefinition> = {
  banjir: {
    id: "sim_banjir_kali_code",
    hazard: "banjir",
    scenarioName: "Banjir Luapan Kali Code & Opak",
    shortLocation: "Kota Yogyakarta, Sleman, Bantul",
    severity: "siaga",
    kabupatenCodes: ["3471", "3404", "3402"],
    kabupatenNames: ["Kota Yogyakarta", "Sleman", "Bantul"],
    kalurahanCount: 7,
    kalurahanNames: [
      "Cokrodiningratan",
      "Gowongan",
      "Prawirodirjan",
      "Sinduadi",
      "Srihardono",
      "Imogiri",
      "Jetis",
    ],
    affected: 4850,
    areaKm2: 6.4,
    corridorKm: 14.2,
    coordinates: [110.371, -7.798],
    polygonGeoJson: makeEllipsePolygon([110.372, -7.802], 1.15, 3.8, 0.12),
    mmi: 6,
    sitesCount: 7,
    sarSites: 4,
    specialParamLabel: "Ruas jalan putus: 3 · Fokus SAR air & perahu karet",
    summary:
      "Luapan debit Kali Code di koridor tengah Kota Yogyakarta–Sleman hingga hilir Opak Bantul merendam permukiman bantaran dan memutus 3 ruas jalan (SIMULASI).",
  },
  lahar_dingin: {
    id: "sim_lahar_merapi_sleman",
    hazard: "lahar_dingin",
    scenarioName: "Lahar Dingin Kali Gendol & Boyong",
    shortLocation: "Sleman (Cangkringan & Pakem)",
    severity: "siaga",
    kabupatenCodes: ["3404"],
    kabupatenNames: ["Sleman"],
    kalurahanCount: 5,
    kalurahanNames: [
      "Glagaharjo",
      "Kepuharjo",
      "Umbulharjo",
      "Argomulyo",
      "Hargobinangun",
    ],
    affected: 2450,
    areaKm2: 3.2,
    corridorKm: 10.6,
    coordinates: [110.448, -7.621],
    polygonGeoJson: makeEllipsePolygon([110.442, -7.622], 1.6, 3.2, -0.18),
    mmi: 6,
    riverCount: 2,
    sitesCount: 5,
    sarSites: 2,
    specialParamLabel: "Endapan pasir jembatan · Butuh alat berat & SAR aliran",
    summary:
      "Hujan lebat 44 mm/jam di puncak Merapi memicu aliran lahar dingin pada Kali Gendol dan Kali Boyong dengan endapan pasir menutup jembatan hulu (SIMULASI).",
  },
  longsor: {
    id: "sim_longsor_menoreh",
    hazard: "longsor",
    scenarioName: "Tanah Longsor Perbukitan Menoreh & Imogiri",
    shortLocation: "Kulon Progo & Bantul",
    severity: "siaga",
    kabupatenCodes: ["3401", "3402"],
    kabupatenNames: ["Kulon Progo", "Bantul"],
    kalurahanCount: 4,
    kalurahanNames: ["Samigaluh", "Kalibawang", "Kokap", "Selopamioro"],
    affected: 920,
    areaKm2: 1.8,
    corridorKm: 3.5,
    coordinates: [110.172, -7.694],
    polygonGeoJson: makeEllipsePolygon([110.172, -7.694], 2.2, 1.8, 0.25),
    mmi: 6,
    sitesCount: 6,
    sarSites: 6,
    specialParamLabel: "Titik longsoran: 6 · Butuh SAR vertikal, medis trauma & alat berat",
    summary:
      "Gerakan tanah pada 6 titik tebing curam Perbukitan Menoreh (Samigaluh–Kalibawang–Kokap) dan Selopamioro menutup akses dusun dan mengancam rumah warga (SIMULASI).",
  },
  gempa: {
    id: "sim_gempa_sesar_opak",
    hazard: "gempa",
    scenarioName: "Gempa Bumi M5,9 Sesar Opak",
    shortLocation: "Bantul, Kota Yogyakarta, Sleman, Gunungkidul",
    severity: "awas",
    kabupatenCodes: ["3402", "3471", "3404", "3403"],
    kabupatenNames: ["Bantul", "Kota Yogyakarta", "Sleman", "Gunungkidul"],
    kalurahanCount: 18,
    kalurahanNames: [
      "Pundong",
      "Kretek",
      "Pleret",
      "Jetis",
      "Umbulharjo",
      "Patuk",
      "Imogiri",
      "Sewon",
      "Banguntapan",
      "Kasihan",
    ],
    affected: 16400,
    areaKm2: 42.0,
    corridorKm: 0,
    coordinates: [110.365, -7.945],
    polygonGeoJson: makeEllipsePolygon([110.372, -7.928], 8.5, 6.2, 0.35),
    mmi: 7,
    damagedHouses: 450,
    householdsAffected: 5125,
    sitesCount: 18,
    sarSites: 9,
    specialParamLabel: "MMI VII · Rumah rusak berat: 450 · Butuh USAR & trauma medis",
    summary:
      "Guncangan tektonik M5,9 pada koridor Sesar Opak (MMI VII) menyebabkan 450 rumah rusak berat lintas 4 kabupaten/kota DIY serta gangguan sementara jaringan seluler (SIMULASI).",
  },
  erupsi: {
    id: "sim_erupsi_merapi_krb3",
    hazard: "erupsi",
    scenarioName: "Erupsi Gunung Merapi (KRB III)",
    shortLocation: "Sleman (Cangkringan, Pakem, Turi)",
    severity: "awas",
    kabupatenCodes: ["3404"],
    kabupatenNames: ["Sleman"],
    kalurahanCount: 6,
    kalurahanNames: [
      "Glagaharjo",
      "Kepuharjo",
      "Umbulharjo",
      "Purwobinangun",
      "Girikerto",
      "Wonokerto",
    ],
    affected: 8200,
    areaKm2: 18.5,
    corridorKm: 12.0,
    coordinates: [110.442, -7.565],
    polygonGeoJson: makeEllipsePolygon([110.425, -7.588], 5.4, 3.8, -0.1),
    mmi: 6,
    sitesCount: 6,
    sarSites: 6,
    specialParamLabel: "Zona evakuasi KRB III · 90% warga mengungsi ke barak/AUM",
    summary:
      "Peningkatan aktivitas vulkanik Gunung Merapi pada Kawasan Rawan Bencana (KRB) III memicu evakuasi massal 90% penduduk 6 kalurahan lereng selatan (SIMULASI).",
  },
  cuaca_ekstrem: {
    id: "sim_cuaca_ekstrem_diy",
    hazard: "cuaca_ekstrem",
    scenarioName: "Badai & Angin Kencang Lintas DIY",
    shortLocation: "Kota Yogyakarta, Sleman, Bantul",
    severity: "waspada",
    kabupatenCodes: ["3471", "3404", "3402"],
    kabupatenNames: ["Kota Yogyakarta", "Sleman", "Bantul"],
    kalurahanCount: 9,
    kalurahanNames: [
      "Gondokusuman",
      "Depok",
      "Mlati",
      "Kasihan",
      "Sewon",
      "Banguntapan",
      "Cokrodiningratan",
      "Sinduadi",
      "Sariharjo",
    ],
    affected: 3100,
    areaKm2: 11.0,
    corridorKm: 8.0,
    coordinates: [110.382, -7.782],
    polygonGeoJson: makeEllipsePolygon([110.378, -7.792], 4.2, 3.6, 0.05),
    mmi: 5,
    sitesCount: 9,
    sarSites: 5,
    specialParamLabel: "Pohon tumbang & atap rusak · Respons cepat pembersihan jalur",
    summary:
      "Angin kencang disertai hujan lebat melintas koridor perkotaan Yogyakarta–Sleman–Bantul menyebabkan pohon tumbang, kerusakan atap rumah, dan jaringan listrik (SIMULASI).",
  },
  kekeringan: {
    id: "sim_kekeringan_karst_gk",
    hazard: "kekeringan",
    regionScope: "DIY",
    scenarioName: "Kekeringan Ekstrem Karst Selatan",
    shortLocation: "Gunungkidul & Kulon Progo",
    severity: "siaga",
    kabupatenCodes: ["3403", "3401"],
    kabupatenNames: ["Gunungkidul", "Kulon Progo"],
    kalurahanCount: 12,
    kalurahanNames: [
      "Tepus",
      "Rongkop",
      "Panggang",
      "Purwosari",
      "Girisubo",
      "Samigaluh",
      "Wonosari",
      "Patuk",
    ],
    affected: 14500,
    areaKm2: 65.0,
    corridorKm: 0,
    coordinates: [110.618, -8.105],
    polygonGeoJson: makeEllipsePolygon([110.618, -8.095], 11.5, 6.2, 0.08),
    mmi: 4,
    sitesCount: 12,
    sarSites: 1,
    specialParamLabel: "Krisis air bersih (displaced = 0, fokus dropping air & tangki)",
    summary:
      "Defisit air bersih berkepanjangan pada kawasan karst selatan Gunungkidul dan perbukitan Kulon Progo tanpa pengungsian; prioritas armada tangki air Sphere 15 L/orang/hari (SIMULASI).",
  },
  banjir_bandang: {
    id: "sim_banjir_bandang_progo_oyo",
    hazard: "banjir_bandang",
    regionScope: "DIY",
    scenarioName: "Banjir Bandang Hulu Sungai Progo & Oyo",
    shortLocation: "Kulon Progo & Bantul",
    severity: "awas",
    kabupatenCodes: ["3401", "3402"],
    kabupatenNames: ["Kulon Progo", "Bantul"],
    kalurahanCount: 11,
    kalurahanNames: [
      "Kalibawang",
      "Nanggulan",
      "Sentolo",
      "Lendah",
      "Imogiri",
      "Sriharjo",
      "Selopamioro",
      "Kebonagung",
      "Pajangan",
      "Pandak",
      "Srandakan",
    ],
    affected: 3400,
    areaKm2: 4.8,
    corridorKm: 9.5,
    coordinates: [110.245, -7.835],
    polygonGeoJson: makeEllipsePolygon([110.245, -7.835], 2.1, 3.6, -0.22),
    mmi: 5,
    sitesCount: 6,
    sarSites: 4,
    specialParamLabel:
      "Koridor 9,5 km · Aliran deras bawa lumpur/kayu · Butuh SAR, alat berat & gergaji mesin",
    summary:
      "Hujan ekstrem di daerah tangkapan hulu memicu banjir bandang Sungai Progo dan Kali Oyo di koridor Kulon Progo–Bantul sepanjang 9,5 km membawa material lumpur dan batang kayu (SIMULASI).",
  },
  tsunami: {
    id: "sim_tsunami_pesisir_selatan",
    hazard: "tsunami",
    regionScope: "DIY",
    scenarioName: "Potensi Tsunami Pesisir Selatan DIY",
    shortLocation: "Bantul, Kulon Progo, Gunungkidul",
    severity: "awas",
    kabupatenCodes: ["3402", "3401", "3403"],
    kabupatenNames: ["Bantul", "Kulon Progo", "Gunungkidul"],
    kalurahanCount: 14,
    kalurahanNames: [
      "Parangtritis",
      "Tirtohargo",
      "Gadingsari",
      "Srigading",
      "Poncosari",
      "Glagah",
      "Palihan",
      "Karangwuni",
      "Bugel",
      "Kemadang",
      "Baron",
      "Tepus",
      "Banjarejo",
      "Krakal",
    ],
    affected: 22500,
    areaKm2: 38.0,
    corridorKm: 28.0,
    coordinates: [110.332, -8.025],
    polygonGeoJson: makeEllipsePolygon([110.332, -8.025], 12.5, 2.8, -0.14),
    mmi: 8,
    sitesCount: 14,
    sarSites: 7,
    specialParamLabel:
      "Garis pantai 28,0 km · Evakuasi masif 85%, SAR pesisir tinggi, perahu & alat berat",
    summary:
      "Simulasi potensi tsunami akibat gempa megathrust selatan Jawa mengancam 14 kalurahan pesisir selatan DIY (Parangtritis, Glagah, Baron, Kemadang) sepanjang garis pantai 28,0 km (SIMULASI).",
  },
  likuifaksi: {
    id: "sim_likuifaksi_pesisir_pasir",
    hazard: "likuifaksi",
    regionScope: "DIY",
    scenarioName: "Likuifaksi Pesisir Pasir Bantul–Kulon Progo",
    shortLocation: "Bantul & Kulon Progo",
    severity: "awas",
    kabupatenCodes: ["3402", "3401"],
    kabupatenNames: ["Bantul", "Kulon Progo"],
    kalurahanCount: 13,
    kalurahanNames: [
      "Parangtritis",
      "Tirtohargo",
      "Tirtosari",
      "Donotirto",
      "Gadingsari",
      "Srigading",
      "Poncosari",
      "Banaran",
      "Karangsewu",
      "Bugel",
      "Glagah",
      "Palihan",
      "Jangkaran",
    ],
    affected: 4100,
    areaKm2: 7.2,
    corridorKm: 11.5,
    coordinates: [110.228, -7.972],
    polygonGeoJson: makeEllipsePolygon([110.228, -7.972], 4.6, 2.2, -0.1),
    mmi: 7,
    sitesCount: 5,
    sarSites: 3,
    specialParamLabel:
      "3 sektor pasir jenuh air · Butuh alat berat, jembatan darurat & rescue tripod",
    summary:
      "Peluluhan tanah berpasir jenuh air pascaguncangan kuat pada 3 sektor pesisir Bantul–Kulon Progo menyebabkan amblesan jalan, kerusakan fondasi rumah, dan kebutuhan SAR & alat berat (SIMULASI).",
  },
  gelombang_ekstrem: {
    id: "sim_gelombang_ekstrem_selatan",
    hazard: "gelombang_ekstrem",
    regionScope: "DIY",
    scenarioName: "Gelombang Tinggi & Abrasi Pantai Selatan",
    shortLocation: "Gunungkidul, Bantul, Kulon Progo",
    severity: "siaga",
    kabupatenCodes: ["3403", "3402", "3401"],
    kabupatenNames: ["Gunungkidul", "Bantul", "Kulon Progo"],
    kalurahanCount: 8,
    kalurahanNames: [
      "Kemadang",
      "Tepus",
      "Ngestirejo",
      "Parangtritis",
      "Gadingsari",
      "Srigading",
      "Glagah",
      "Bugel",
    ],
    affected: 1650,
    areaKm2: 5.5,
    corridorKm: 18.0,
    coordinates: [110.556, -8.132],
    polygonGeoJson: makeEllipsePolygon([110.556, -8.132], 8.2, 1.5, -0.08),
    mmi: 4,
    sitesCount: 8,
    sarSites: 4,
    specialParamLabel:
      "Garis pantai 18,0 km · Perahu penyelamat 2/sektor & tanggul karung pasir/geobag",
    summary:
      "Gelombang pasang ekstrem 4–6 meter di Samudra Hindia memicu abrasi dan kerusakan fasilitas nelayan di 8 kalurahan pesisir selatan Gunungkidul–Bantul–Kulon Progo (SIMULASI).",
  },
  karhutla: {
    id: "sim_nas_karhutla_kabut_asap",
    hazard: "karhutla",
    regionScope: "NASIONAL",
    scenarioName: "Simulasi Nasional Karhutla & Kabut Asap",
    shortLocation: "Kalimantan Tengah & Riau (Skala Nasional · 38 PWM)",
    severity: "awas",
    kabupatenCodes: ["6271", "1471"],
    kabupatenNames: ["Kota Palangkaraya", "Kota Pekanbaru"],
    kalurahanCount: 10,
    kalurahanNames: [
      "Jekan Raya",
      "Pahandut",
      "Sabangau",
      "Bukit Batu",
      "Tampan",
      "Tenayan Raya",
      "Rumbai",
      "Marpoyan Damai",
      "Katingan Hilir",
      "Pulang Pisau",
    ],
    affected: 18000,
    areaKm2: 85.0,
    corridorKm: 24.0,
    coordinates: [113.9213, -2.2136],
    polygonGeoJson: makeEllipsePolygon([113.9213, -2.2136], 18.0, 14.0, 0.1),
    mmi: 4,
    sitesCount: 10,
    sarSites: 2,
    specialParamLabel:
      "Skala Nasional / Lintas Provinsi (38 PWM) · Masker N95, pompa karhutla & layanan ISPA",
    summary:
      "Simulasi nasional kebakaran hutan & lahan gambut disertai kabut asap lintas provinsi (demo kesiapan 38 PWM) yang memapari 18.000 jiwa dengan kebutuhan masker N95, pompa portabel, dan layanan ISPA (SIMULASI).",
  },
};

export const HAZARD_PRESET_LIST: readonly HazardPresetDefinition[] = [
  HAZARD_PRESETS.banjir,
  HAZARD_PRESETS.banjir_bandang,
  HAZARD_PRESETS.lahar_dingin,
  HAZARD_PRESETS.longsor,
  HAZARD_PRESETS.gempa,
  HAZARD_PRESETS.tsunami,
  HAZARD_PRESETS.likuifaksi,
  HAZARD_PRESETS.erupsi,
  HAZARD_PRESETS.cuaca_ekstrem,
  HAZARD_PRESETS.gelombang_ekstrem,
  HAZARD_PRESETS.kekeringan,
  HAZARD_PRESETS.karhutla,
];

export function getHazardPreset(hazard: HazardType): HazardPresetDefinition {
  return HAZARD_PRESETS[hazard];
}

function presetToIncidentRecord(
  preset: HazardPresetDefinition,
  worldTime: string
): IncidentRecord {
  const displacedRate = getDisplacedRateDeterministic(preset.hazard, preset.mmi);
  const displaced = Math.round(preset.affected * displacedRate);
  const affectedLow = Math.max(1, Math.round(preset.affected * 0.85));
  const affectedHigh = Math.round(preset.affected * 1.15);
  const vulnBase = displaced > 0 ? displaced : preset.affected;
  const scope = preset.regionScope ?? "DIY";

  return {
    id: preset.id,
    mode: "simulation",
    regionScope: scope,
    title: preset.scenarioName,
    hazard: preset.hazard,
    severity: preset.severity,
    officialStatus: null,
    sourceType: "SIMULASI",
    sourceName:
      scope === "NASIONAL"
        ? "Katalog Skenario Nasional MDMC PP (SIMULASI)"
        : "Katalog Skenario Fiktif MDIS DIY",
    verificationStatus: "SIMULASI",
    occurredAt: worldTime,
    coordinates: [preset.coordinates[0], preset.coordinates[1]],
    polygonGeoJson: preset.polygonGeoJson,
    kabupatenCodes: [...preset.kabupatenCodes],
    kabupatenNames: [...preset.kabupatenNames],
    kalurahanNames: [...preset.kalurahanNames],
    kalurahanCount: preset.kalurahanCount,
    areaKm2: preset.areaKm2,
    corridorKm: preset.corridorKm,
    affected: preset.affected,
    affectedLow,
    affectedHigh,
    displaced,
    vulnerable: buildVulnerable(vulnBase),
    summary: preset.summary,
    estimationLabel:
      scope === "NASIONAL"
        ? "ZONA SIMULASI NASIONAL · MODEL KONSEPTUAL (BUKAN KEJADIAN NYATA)"
        : "ZONA SIMULASI · MODEL KONSEPTUAL (BUKAN KEJADIAN NYATA)",
    mmi: preset.mmi,
    damagedHouses: preset.damagedHouses,
    specialNote: preset.specialParamLabel,
  };
}

export function buildSimulationIncidents(
  worldTime = "2026-12-07T09:00:00+07:00"
): IncidentRecord[] {
  const diyPresets = HAZARD_PRESET_LIST.filter(
    (preset) => (preset.regionScope ?? "DIY") === "DIY"
  );
  const diyByHazard = new Map(diyPresets.map((p) => [p.hazard, p]));
  const orderedDiyPresets: HazardPresetDefinition[] = [
    diyByHazard.get("banjir")!,
    diyByHazard.get("lahar_dingin")!,
    diyByHazard.get("banjir_bandang")!,
    diyByHazard.get("tsunami")!,
    diyByHazard.get("likuifaksi")!,
    diyByHazard.get("gelombang_ekstrem")!,
    diyByHazard.get("longsor")!,
    diyByHazard.get("gempa")!,
    diyByHazard.get("erupsi")!,
    diyByHazard.get("cuaca_ekstrem")!,
    diyByHazard.get("kekeringan")!,
  ];
  const baseDiy = orderedDiyPresets.map((preset) =>
    presetToIncidentRecord(preset, worldTime)
  );

  // Tambahan pin Banjir Kali Opak (Bantul) agar kedua koridor banjir utama DIY tampil langsung di Peta Radar Simulasi
  const bantulOpakAffected = 7002;
  const bantulOpakDisplaced = Math.round(bantulOpakAffected * 0.142);
  const banjirOpakBantul: IncidentRecord = {
    id: "sim_banjir_kali_opak_bantul",
    mode: "simulation",
    regionScope: "DIY",
    title: "Banjir Kali Opak & Oyo (Bantul)",
    hazard: "banjir",
    severity: "siaga",
    officialStatus: null,
    sourceType: "SIMULASI",
    sourceName: "Skenario 7 Des 13:30 WIB · MDIS DIY",
    verificationStatus: "SIMULASI",
    occurredAt: worldTime,
    coordinates: [110.355, -7.952],
    polygonGeoJson: makeEllipsePolygon([110.355, -7.952], 3.4, 2.5, -0.25),
    kabupatenCodes: ["3402"],
    kabupatenNames: ["Bantul"],
    kalurahanNames: [
      "Kebonagung",
      "Imogiri",
      "Sriharjo",
      "Selopamioro",
      "Srihardono",
      "Seloharjo",
      "Parangtritis",
      "Tirtohargo",
    ],
    kalurahanCount: 8,
    areaKm2: 8.4,
    corridorKm: 13.8,
    affected: bantulOpakAffected,
    affectedLow: Math.round(bantulOpakAffected * 0.85),
    affectedHigh: Math.round(bantulOpakAffected * 1.15),
    displaced: bantulOpakDisplaced,
    vulnerable: buildVulnerable(bantulOpakDisplaced),
    summary:
      "Luapan DAS Kali Opak–Oyo di Pundong, Imogiri, dan Kretek merendam permukiman bantaran 60–110 cm dan mendorong eskalasi Kelas B (SIMULASI).",
    estimationLabel: "ZONA SIMULASI · MODEL KONSEPTUAL (BUKAN KEJADIAN NYATA)",
    mmi: 6,
    specialNote: "Eskalasi 13:30 WIB · 8 kalurahan DAS Opak–Oyo",
  };

  return [baseDiy[0], baseDiy[1], banjirOpakBantul, ...baseDiy.slice(2)];
}

/**
 * Katalog 7 skenario bencana simulasi skala NASIONAL lintas provinsi Indonesia.
 * 100% deterministik, fiktif (SIMULASI), dan terpisah dari 8 skenario Fokus DIY.
 */
export function buildNationalSimulationIncidents(
  worldTime = "2026-12-07T09:00:00+07:00"
): IncidentRecord[] {
  const specs: Array<{
    id: string;
    hazard: HazardType;
    title: string;
    severity: "waspada" | "siaga" | "awas";
    coordinates: [number, number];
    radiusLngKm: number;
    radiusLatKm: number;
    kabupatenCodes: string[];
    kabupatenNames: string[];
    kalurahanNames: string[];
    kalurahanCount: number;
    areaKm2: number;
    corridorKm: number;
    affected: number;
    mmi: number;
    damagedHouses?: number;
    summary: string;
    specialNote: string;
  }> = [
    {
      id: "sim_nas_banjir_jabodetabek",
      hazard: "banjir",
      title: "Banjir Luapan Ciliwung–Bekasi (Jabodetabek)",
      severity: "awas",
      coordinates: [106.865, -6.225],
      radiusLngKm: 18,
      radiusLatKm: 14,
      kabupatenCodes: ["3175", "3275", "3276"],
      kabupatenNames: ["DKI Jakarta", "Kota Bekasi", "Kota Depok"],
      kalurahanNames: [
        "Kampung Melayu",
        "Bidara Cina",
        "Cawang",
        "Jatiasih",
        "Bekasi Timur",
        "Kemang",
      ],
      kalurahanCount: 24,
      areaKm2: 58.4,
      corridorKm: 32.0,
      affected: 34200,
      mmi: 5,
      summary:
        "Luapan Sungai Ciliwung dan Kali Bekasi merendam permukiman padat lintas DKI Jakarta dan Jawa Barat; dukungan Poskornas MDMC PP (SIMULASI).",
      specialNote: "Skala Nasional · Lintas 2 provinsi (DKI Jakarta & Jawa Barat)",
    },
    {
      id: "sim_nas_gempa_sesar_lembang",
      hazard: "gempa",
      title: "Gempa Bumi M6,5 Sesar Lembang (Jawa Barat)",
      severity: "awas",
      coordinates: [107.619, -6.818],
      radiusLngKm: 24,
      radiusLatKm: 16,
      kabupatenCodes: ["3217", "3273", "3277"],
      kabupatenNames: ["Bandung Barat", "Kota Bandung", "Kota Cimahi"],
      kalurahanNames: [
        "Lembang",
        "Parongpong",
        "Cisarua",
        "Cidadap",
        "Coblong",
        "Cimahi Utara",
      ],
      kalurahanCount: 28,
      areaKm2: 96.0,
      corridorKm: 0,
      affected: 42500,
      mmi: 7,
      damagedHouses: 1250,
      summary:
        "Guncangan tektonik M6,5 pada segmen Sesar Lembang berdampak luas pada kawasan Bandung Raya dan memerlukan mobilisasi USAR & EMT Nasional (SIMULASI).",
      specialNote: "MMI VII–VIII · Mobilisasi Poskornas & RS PKU lintas PWM",
    },
    {
      id: "sim_nas_erupsi_semeru",
      hazard: "erupsi",
      title: "Erupsi & Awan Panas Gunung Semeru (Jawa Timur)",
      severity: "awas",
      coordinates: [112.922, -8.108],
      radiusLngKm: 14,
      radiusLatKm: 11,
      kabupatenCodes: ["3508", "3507"],
      kabupatenNames: ["Lumajang", "Malang"],
      kalurahanNames: [
        "Supiturang",
        "Sumberwuluh",
        "Oro-Oro Ombo",
        "Penanggal",
        "Candipuro",
      ],
      kalurahanCount: 11,
      areaKm2: 38.5,
      corridorKm: 16.0,
      affected: 14800,
      mmi: 6,
      summary:
        "Erupsi eksplosif Gunung Semeru disertai awan panas guguran sepanjang Besuk Kobokan memicu evakuasi warga Lumajang–Malang (SIMULASI).",
      specialNote: "Evakuasi sektor tenggara Semeru · Dapur umum & masker N95",
    },
    {
      id: "sim_nas_lahar_marapi_sumbar",
      hazard: "lahar_dingin",
      title: "Banjir Lahar Dingin Gunung Marapi (Sumatra Barat)",
      severity: "siaga",
      coordinates: [100.473, -0.381],
      radiusLngKm: 12,
      radiusLatKm: 10,
      kabupatenCodes: ["1306", "1304"],
      kabupatenNames: ["Agam", "Tanah Datar"],
      kalurahanNames: [
        "Bukik Batabuah",
        "Canduang",
        "Sungai Pua",
        "X Koto",
        "Lembah Anai",
      ],
      kalurahanCount: 9,
      areaKm2: 21.6,
      corridorKm: 19.4,
      affected: 9600,
      mmi: 6,
      summary:
        "Aliran lahar dingin berhulu di Gunung Marapi membawa material batu dan lumpur ke permukiman Agam dan Tanah Datar serta memutus jalur Lembah Anai (SIMULASI).",
      specialNote: "Akses jalan nasional terputus · Butuh alat berat & SAR aliran",
    },
    {
      id: "sim_nas_longsor_toraja_sulsel",
      hazard: "longsor",
      title: "Tanah Longsor Pegunungan Tana Toraja (Sulawesi Selatan)",
      severity: "siaga",
      coordinates: [119.856, -3.095],
      radiusLngKm: 10,
      radiusLatKm: 9,
      kabupatenCodes: ["7318", "7326"],
      kabupatenNames: ["Tana Toraja", "Toraja Utara"],
      kalurahanNames: ["Makale Selatan", "Mengkendek", "Rantepao", "Sesean"],
      kalurahanCount: 7,
      areaKm2: 14.2,
      corridorKm: 6.5,
      affected: 3850,
      mmi: 5,
      summary:
        "Curah hujan ekstrem di pegunungan Tana Toraja memicu longsoran pada 8 titik tebing dan mengisolasi dusun pegunungan (SIMULASI).",
      specialNote: "SAR vertikal & tim medis mobile PWM Sulawesi Selatan",
    },
    {
      id: "sim_nas_cuaca_kalbar",
      hazard: "cuaca_ekstrem",
      title: "Badai Siklon & Banjir Rob Pesisir Pontianak (Kalimantan Barat)",
      severity: "siaga",
      coordinates: [109.342, -0.026],
      radiusLngKm: 16,
      radiusLatKm: 13,
      kabupatenCodes: ["6171", "6112"],
      kabupatenNames: ["Kota Pontianak", "Kubu Raya"],
      kalurahanNames: [
        "Pontianak Utara",
        "Pontianak Barat",
        "Sungai Kakap",
        "Rasau Jaya",
      ],
      kalurahanCount: 10,
      areaKm2: 31.0,
      corridorKm: 14.0,
      affected: 11200,
      mmi: 5,
      summary:
        "Pasang maksimum disertai angin kencang merendam kawasan pesisir muara Sungai Kapuas dan merusak atap permukiman (SIMULASI).",
      specialNote: "Respons cepat logistik air bersih & evakuasi perahu",
    },
    {
      id: "sim_nas_kekeringan_ntt",
      hazard: "kekeringan",
      title: "Kekeringan Ekstrem Pulau Sumba & Timor (NTT)",
      severity: "siaga",
      coordinates: [120.264, -9.655],
      radiusLngKm: 32,
      radiusLatKm: 20,
      kabupatenCodes: ["5311", "5301"],
      kabupatenNames: ["Sumba Timur", "Kabupaten Kupang"],
      kalurahanNames: ["Waingapu", "Haharu", "Kanatang", "Amfoang", "Kupang Barat"],
      kalurahanCount: 18,
      areaKm2: 145.0,
      corridorKm: 0,
      affected: 28400,
      mmi: 4,
      summary:
        "Kemarau panjang di kawasan sabana NTT menimbulkan defisit air bersih akut tanpa pengungsian; prioritas armada tangki air Sphere 15 L/orang/hari (SIMULASI).",
      specialNote: "Krisis air bersih nasional · Distribusi tangki & pipanisasi darurat",
    },
    {
      id: "sim_nas_banjir_bandang_luwu",
      hazard: "banjir_bandang",
      title: "Banjir Bandang Masamba–Luwu Utara (Sulawesi Selatan)",
      severity: "awas",
      coordinates: [120.324, -2.556],
      radiusLngKm: 15,
      radiusLatKm: 12,
      kabupatenCodes: ["7322"],
      kabupatenNames: ["Luwu Utara"],
      kalurahanNames: ["Masamba", "Radda", "Meli", "Baebunta", "Sabbang"],
      kalurahanCount: 12,
      areaKm2: 34.0,
      corridorKm: 21.5,
      affected: 15600,
      mmi: 5,
      summary:
        "Banjir bandang membawa lumpur dan material kayu dari hulu Sungai Masamba dan Radda merendam permukiman serta memutus jalan trans-Sulawesi (SIMULASI).",
      specialNote: "Alat berat, SAR arus deras & gergaji mesin lintas PWM Sulsel",
    },
    {
      id: "sim_nas_tsunami_mentawai",
      hazard: "tsunami",
      title: "Potensi Tsunami Megathrust Mentawai–Padang (Sumatra Barat)",
      severity: "awas",
      coordinates: [100.354, -0.947],
      radiusLngKm: 26,
      radiusLatKm: 14,
      kabupatenCodes: ["1371", "1301"],
      kabupatenNames: ["Kota Padang", "Kepulauan Mentawai"],
      kalurahanNames: ["Padang Barat", "Padang Utara", "Bungus", "Tuapejat", "Sikakap"],
      kalurahanCount: 16,
      areaKm2: 62.0,
      corridorKm: 44.0,
      affected: 52000,
      mmi: 8,
      damagedHouses: 1850,
      summary:
        "Simulasi peringatan dini tsunami segmen Megathrust Mentawai berdampak pada pesisir Kota Padang dan Kepulauan Mentawai; mobilisasi Poskornas & SAR maritim (SIMULASI).",
      specialNote: "Garis pantai 44 km · SAR pesisir, perahu karet, mobile clinic & alat berat",
    },
    {
      id: "sim_nas_likuifaksi_palu",
      hazard: "likuifaksi",
      title: "Likuifaksi Cekungan Palu–Sigi (Sulawesi Tengah)",
      severity: "awas",
      coordinates: [119.878, -0.901],
      radiusLngKm: 14,
      radiusLatKm: 12,
      kabupatenCodes: ["7271", "7210"],
      kabupatenNames: ["Kota Palu", "Sigi"],
      kalurahanNames: ["Balaroa", "Petobo", "Jono Oge", "Sibalaya", "Lolu Selatan"],
      kalurahanCount: 8,
      areaKm2: 24.5,
      corridorKm: 15.0,
      affected: 21400,
      mmi: 8,
      damagedHouses: 980,
      summary:
        "Simulasi peluluhan tanah (likuifaksi) pascagempa kuat pada kawasan aluvial Palu–Sigi memerlukan USAR, alat berat, jembatan darurat, dan dukungan psikososial (SIMULASI).",
      specialNote: "Evakuasi zona likuifaksi · Alat berat, rescue tripod & jembatan darurat",
    },
    {
      id: "sim_nas_gelombang_selatan_bali",
      hazard: "gelombang_ekstrem",
      title: "Gelombang Ekstrem & Abrasi Pesisir Selatan Jawa–Bali",
      severity: "siaga",
      coordinates: [115.166, -8.723],
      radiusLngKm: 16,
      radiusLatKm: 8,
      kabupatenCodes: ["5103", "5171"],
      kabupatenNames: ["Badung", "Kota Denpasar"],
      kalurahanNames: ["Kuta", "Legian", "Sanur", "Benoa", "Jimbaran"],
      kalurahanCount: 9,
      areaKm2: 18.0,
      corridorKm: 26.0,
      affected: 6400,
      mmi: 4,
      summary:
        "Gelombang tinggi 4–6 m di perairan selatan Jawa–Bali merusak tanggul pantai, perahu nelayan, dan permukiman pesisir (SIMULASI).",
      specialNote: "Perahu penyelamat 2/sektor & karung pasir/geobag pesisir",
    },
  ];

  const karhutlaNational = presetToIncidentRecord(HAZARD_PRESETS.karhutla, worldTime);

  return [
    ...specs.map((spec) => {
      const displacedRate = getDisplacedRateDeterministic(spec.hazard, spec.mmi);
      const displaced = Math.round(spec.affected * displacedRate);
      const vulnBase = displaced > 0 ? displaced : spec.affected;
      return {
        id: spec.id,
        mode: "simulation" as const,
        regionScope: "NASIONAL" as const,
        title: spec.title,
        hazard: spec.hazard,
        severity: spec.severity,
        officialStatus: null,
        sourceType: "SIMULASI" as const,
        sourceName: "Katalog Skenario Nasional MDMC PP (SIMULASI)",
        verificationStatus: "SIMULASI" as const,
        occurredAt: worldTime,
        coordinates: [spec.coordinates[0], spec.coordinates[1]] as [number, number],
        polygonGeoJson: makeEllipsePolygon(
          spec.coordinates,
          spec.radiusLngKm,
          spec.radiusLatKm,
          0.15
        ),
        kabupatenCodes: [...spec.kabupatenCodes],
        kabupatenNames: [...spec.kabupatenNames],
        kalurahanNames: [...spec.kalurahanNames],
        kalurahanCount: spec.kalurahanCount,
        areaKm2: spec.areaKm2,
        corridorKm: spec.corridorKm,
        affected: spec.affected,
        affectedLow: Math.max(1, Math.round(spec.affected * 0.85)),
        affectedHigh: Math.round(spec.affected * 1.15),
        displaced,
        vulnerable: buildVulnerable(vulnBase),
        summary: spec.summary,
        estimationLabel:
          "ZONA SIMULASI NASIONAL · MODEL KONSEPTUAL (BUKAN KEJADIAN NYATA)",
        mmi: spec.mmi,
        damagedHouses: spec.damagedHouses,
        specialNote: spec.specialNote,
      };
    }),
    karhutlaNational,
  ];
}

export function buildAllSimulationIncidents(
  worldTime = "2026-12-07T09:00:00+07:00"
): IncidentRecord[] {
  return [
    ...buildSimulationIncidents(worldTime),
    ...buildNationalSimulationIncidents(worldTime),
  ];
}
