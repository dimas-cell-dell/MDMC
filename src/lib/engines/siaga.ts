import { hhmmToMinutes } from "@/lib/time";
import { createStream } from "@/lib/world/prng";

export type SiagaLevel = "normal" | "waspada" | "siaga" | "awas";

export interface SiagaColorSpec {
  level: SiagaLevel;
  label: string;
  shortLabel: string;
  bmkgCategory: string;
  rgb: string;
  textColor: string;
  cssClass: string;
  reference: string;
}

/**
 * Standar 4 warna baku Tingkat Siaga (Perban BMKG No. 9/2022 Ps. 8-11 & AGENTS.md §4.9).
 * Teks di atas kuning dan oranye wajib gelap (kontras >= 4.5:1).
 */
export const BMKG_SIAGA_COLORS: Record<SiagaLevel, SiagaColorSpec> = {
  normal: {
    level: "normal",
    label: "Tidak Ada Peringatan",
    shortLabel: "Normal",
    bmkgCategory: "Hijau — Tidak Ada Peringatan",
    rgb: "rgb(102, 255, 51)",
    textColor: "#052e16",
    cssClass: "siaga-badge-normal",
    reference: "Perban BMKG No. 9/2022 Ps. 8",
  },
  waspada: {
    level: "waspada",
    label: "Waspada",
    shortLabel: "Waspada",
    bmkgCategory: "Kuning — Waspada",
    rgb: "rgb(255, 255, 0)",
    textColor: "#1c1917",
    cssClass: "siaga-badge-waspada",
    reference: "Perban BMKG No. 9/2022 Ps. 9",
  },
  siaga: {
    level: "siaga",
    label: "Siaga",
    shortLabel: "Siaga",
    bmkgCategory: "Oranye — Siaga",
    rgb: "rgb(255, 192, 0)",
    textColor: "#1c1917",
    cssClass: "siaga-badge-siaga",
    reference: "Perban BMKG No. 9/2022 Ps. 10",
  },
  awas: {
    level: "awas",
    label: "Awas",
    shortLabel: "Awas",
    bmkgCategory: "Merah — Awas",
    rgb: "rgb(255, 0, 0)",
    textColor: "#ffffff",
    cssClass: "siaga-badge-awas",
    reference: "Perban BMKG No. 9/2022 Ps. 11",
  },
};

export const SIAGA_LEVEL_ORDER: readonly SiagaLevel[] = [
  "normal",
  "waspada",
  "siaga",
  "awas",
] as const;

export interface SiagaInput {
  kabupaten: string;
  rainfallMmPerHour: number;
  probability6h: number;
  isSlopeCorridor?: boolean;
  volcanoStatusManual?: 1 | 2 | 3 | 4 | null;
  thresholdExceeded?: boolean;
  exposureWeight?: number;
  hazardFocus?: string;
}

export interface SiagaAssessment {
  kabupaten: string;
  level: SiagaLevel;
  color: SiagaColorSpec;
  rainfallMmPerHour: number;
  probability6h: number;
  isSlopeCorridor: boolean;
  volcanoStatusManual: 1 | 2 | 3 | 4 | null;
  thresholdExceeded: boolean;
  hazardFocus: string;
  riskIndex: number;
  riskCategory: "Rendah" | "Sedang" | "Tinggi" | "Sangat Tinggi";
  riskFormula: string;
  triggeredRules: string[];
  recommendations: string[];
  sourceRefs: string[];
  /** ATURAN MUTLAK (AGENTS.md §4.1): Wajib memuat lencana Internal MDMC (usulan) */
  internalLabel: "Internal MDMC (usulan)";
  /** ATURAN MUTLAK (AGENTS.md §4.1): Mesin TIDAK PERNAH mengisi Status Resmi pemerintah */
  officialStatus: null;
  officialStatusNote: string;
  dataStatus: "SIMULASI";
}

export interface RainfallCurveState {
  hhmm: string;
  merapiMmPerHour: number;
  opakMmPerHour: number;
  probability6hSleman: number;
  probability6hBantul: number;
  dataStatus: "SIMULASI";
  officialStatus: null;
}

export interface DiySiagaSnapshot {
  hhmm: string;
  seed: number;
  highestLevel: SiagaLevel;
  items: SiagaAssessment[];
  internalLabel: "Internal MDMC (usulan)";
  officialStatus: null;
  dataStatus: "SIMULASI";
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function parseColorToRgbTuple(color: string): [number, number, number] {
  const rgbMatch = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(
    color.trim()
  );
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }

  const hexMatch = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (hexMatch && hexMatch[1]) {
    const hex = hexMatch[1];
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }

  throw new Error(`Format warna tidak dikenali untuk perhitungan kontras: '${color}'`);
}

function relativeLuminance(rgb: [number, number, number]): number {
  const channels = rgb.map((v) => {
    const s = clamp(v, 0, 255) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

/**
 * Menghitung rasio kontras WCAG 2.1 antara warna latar dan warna teks.
 */
export function computeContrastRatio(colorA: string, colorB: string): number {
  const l1 = relativeLuminance(parseColorToRgbTuple(colorA));
  const l2 = relativeLuminance(parseColorToRgbTuple(colorB));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

function getRecommendationsForLevel(level: SiagaLevel): string[] {
  switch (level) {
    case "normal":
      return [
        "Lanjutkan pemantauan rutin cuaca, sungai, dan kanal resmi BMKG/PVMBG (PDB2019 hlm. 4).",
        "Pastikan daftar kontak piket Pusdalops MDMC, PDM, dan AUM kesehatan dalam kondisi termutakhir.",
      ];
    case "waspada":
      return [
        "Tingkatkan frekuensi pantauan hujan dan tinggi muka air DAS setiap 30–60 menit (PDB2019 hlm. 4).",
        "Siagakan petugas Pusdalops MDMC PDM dan verifikasi kesiapan alat komunikasi serta logistik awal.",
        "Sampaikan informasi peringatan dini internal kepada Pimpinan Persyarikatan setingkat untuk pertimbangan arahan kesiapsiagaan.",
      ];
    case "siaga":
      return [
        "Aktifkan piket penuh Pusdalops MDMC Wilayah/Daerah dan siapkan koordinasi peringatan lintas tingkat (PDB2019 hlm. 4).",
        "Usulkan kepada Pimpinan Persyarikatan (PWM/PDM) penerbitan instruksi kesiapsiagaan berjenjang ke PCM dan PRM.",
        "Siapkan inventarisasi cepat aset AUM aman (sekolah, masjid, RS PKU, klinik) sebagai kandidat lokasi Poskor/Posyan.",
        "Verifikasi kesiapan Tim Kaji Cepat (3–12 jam), tim SAR, dan armada ambulans DMC RS PKU.",
      ];
    case "awas":
      return [
        "Aktifkan siaga penuh pengerahan cepat (QRD) dan siapkan aktivasi Poskor segera setelah persetujuan Pimpinan (PDB2019 hlm. 4).",
        "Usulkan instruksi evakuasi dini melalui jalur Pimpinan Persyarikatan dengan prioritas kelompok rentan (FIKIH).",
        "Siapkan protokol komunikasi cadangan radio amatir (ORARI/RAPI) apabila jaringan seluler terganggu.",
      ];
  }
}

/**
 * Mesin penentu Tingkat Siaga Internal MDMC (sebelum kejadian) berdasarkan
 * MASTER-PROMPT §4.2 & Perban BMKG No. 9/2022 Ps. 5, 7-11.
 *
 * ATURAN MUTLAK:
 * - Selalu memberi lencana `internalLabel = "Internal MDMC (usulan)"`.
 * - `officialStatus` selalu `null` (mesin tidak pernah menyalin atau mengisi status resmi pemerintah).
 */
export function evaluateSiaga(input: SiagaInput): SiagaAssessment {
  const rainfall = Math.max(0, Number(input.rainfallMmPerHour.toFixed(1)));
  const prob = clamp(Number(input.probability6h.toFixed(2)), 0, 1);
  const isSlope = Boolean(input.isSlopeCorridor);
  const volcano = input.volcanoStatusManual ?? null;
  const thresholdExceeded = Boolean(input.thresholdExceeded);
  const exposureWeight = clamp(
    input.exposureWeight ?? (isSlope ? 0.8 : 0.45),
    0,
    1
  );

  const triggeredRules: string[] = [];

  // Evaluasi dari ambang tertinggi (Awas -> Siaga -> Waspada -> Normal)
  const isAwasByThreshold = thresholdExceeded;
  const isAwasByRain = rainfall >= 80;
  const isAwasByVolcano = volcano !== null && volcano >= 4;
  const isAwasByProb = prob >= 0.8;

  const isSiagaByProb = prob >= 0.5;
  const isSiagaByRain = rainfall >= 40;
  const isSiagaByVolcano = volcano !== null && volcano >= 3;

  const isWaspadaByProb = prob >= 0.3;
  const isWaspadaByRain = rainfall >= 20;

  let level: SiagaLevel = "normal";

  if (isAwasByThreshold || isAwasByRain || isAwasByVolcano || isAwasByProb) {
    level = "awas";
    if (isAwasByThreshold) {
      triggeredRules.push("Ambang bahaya kritis terlampaui (thresholdExceeded = true) -> Awas.");
    }
    if (isAwasByProb) {
      triggeredRules.push(
        `Peluang kejadian 6 jam ${(prob * 100).toFixed(0)}% >= 80% (0,80) -> Awas.`
      );
    }
    if (isAwasByRain) {
      triggeredRules.push(
        `Intensitas hujan ekstrem ${rainfall} mm/jam >= 80 mm/jam -> Awas.`
      );
    }
    if (isAwasByVolcano) {
      triggeredRules.push(
        `Status gunung api input manual manusia Level IV (>= Level IV) -> Awas.`
      );
    }
  } else if (isSiagaByProb || isSiagaByRain || isSiagaByVolcano) {
    level = "siaga";
    if (isSiagaByRain) {
      triggeredRules.push(
        `Curah hujan ${isSlope ? "lereng " : ""}${rainfall} mm/jam >= 40 mm/jam -> Siaga.`
      );
    }
    if (isSiagaByProb) {
      triggeredRules.push(
        `Peluang kejadian 6 jam ${(prob * 100).toFixed(0)}% >= 50% (0,50) -> Siaga.`
      );
    }
    if (isSiagaByVolcano) {
      triggeredRules.push(
        `Status gunung api input manual manusia Level ${volcano} (>= Level III) -> Siaga.`
      );
    }
  } else if (isWaspadaByProb || isWaspadaByRain) {
    level = "waspada";
    if (isWaspadaByRain) {
      triggeredRules.push(
        `Curah hujan ${rainfall} mm/jam >= 20 mm/jam -> Waspada.`
      );
    }
    if (isWaspadaByProb) {
      triggeredRules.push(
        `Peluang kejadian 6 jam ${(prob * 100).toFixed(0)}% >= 30% (0,30) -> Waspada.`
      );
    }
  } else {
    triggeredRules.push(
      `Curah hujan ${rainfall} mm/jam (< 20 mm/jam) dan peluang 6 jam ${(prob * 100).toFixed(0)}% (< 30%) -> Tidak Ada Peringatan (Normal).`
    );
  }

  // Indeks Risiko komposit deterministik (0-100, SIMULASI)
  const probComponent = Math.round(prob * 45);
  const rainComponent = Math.round(Math.min(1, rainfall / 80) * 35);
  const volcanoComponent = volcano ? Math.round(((volcano - 1) / 3) * 15) : 0;
  const exposureComponent = Math.round(exposureWeight * 15);
  const exceedComponent = thresholdExceeded ? 15 : 0;
  const riskIndex = clamp(
    probComponent +
      rainComponent +
      volcanoComponent +
      exposureComponent +
      exceedComponent,
    0,
    100
  );

  const riskCategory: SiagaAssessment["riskCategory"] =
    riskIndex >= 80
      ? "Sangat Tinggi"
      : riskIndex >= 55
        ? "Tinggi"
        : riskIndex >= 30
          ? "Sedang"
          : "Rendah";

  const riskFormula =
    `clamp(peluang(${probComponent}) + hujan(${rainComponent}) + gunung(${volcanoComponent}) + keterpaparan(${exposureComponent})` +
    `${exceedComponent > 0 ? ` + ambangTerlampaui(${exceedComponent})` : ""}, 0, 100) = ${riskIndex}/100`;

  return {
    kabupaten: input.kabupaten,
    level,
    color: BMKG_SIAGA_COLORS[level],
    rainfallMmPerHour: rainfall,
    probability6h: prob,
    isSlopeCorridor: isSlope,
    volcanoStatusManual: volcano,
    thresholdExceeded,
    hazardFocus:
      input.hazardFocus ??
      (isSlope
        ? "Hujan lebat lereng Merapi & potensi lahar dingin"
        : "Hidrometeorologi & luapan DAS"),
    riskIndex,
    riskCategory,
    riskFormula,
    triggeredRules,
    recommendations: getRecommendationsForLevel(level),
    sourceRefs: ["Perban BMKG No. 9/2022 Ps. 5, 7–11", "PDB2019 hlm. 4"],
    internalLabel: "Internal MDMC (usulan)",
    officialStatus: null,
    officialStatusNote:
      "Kolom Status Resmi BMKG/PVMBG/BNPB/BPBD terpisah dan tidak pernah diisi otomatis oleh mesin.",
    dataStatus: "SIMULASI",
  };
}

/**
 * Kurva hujan deterministik skenario Senin, 7 Desember 2026 (dipakai bersama oleh
 * scenario.ts dan siaga.ts sebagai Single Source of Truth).
 */
export function computeScenarioRainfallAt(
  hhmm: string,
  seed = 2026
): RainfallCurveState {
  const minutes = hhmmToMinutes(hhmm);
  const rng = createStream(seed, `scenario:rain:${hhmm}`);
  const jitter = Math.round(rng.float(-0.3, 0.3) * 10) / 10;

  // Kurva hujan lereng selatan Merapi: 05:30 sudah >= 40 mm/jam menuju puncak tepat 44 mm/jam pada 07:30
  let merapiMm = 41.2;
  if (minutes === hhmmToMinutes("07:30")) {
    merapiMm = 44;
  } else if (minutes < hhmmToMinutes("07:30")) {
    const t = Math.max(0, (minutes - hhmmToMinutes("05:30")) / 120);
    merapiMm = Number((41.2 + t * 2.8 + jitter).toFixed(1));
  } else if (minutes <= hhmmToMinutes("09:00")) {
    const t = (minutes - hhmmToMinutes("07:30")) / 90;
    merapiMm = Number((44 - t * 4.5 + jitter).toFixed(1));
  } else if (minutes <= hhmmToMinutes("14:00")) {
    merapiMm = Number((28 + jitter).toFixed(1));
  } else {
    merapiMm = Number((12 + jitter).toFixed(1));
  }

  // Kurva hujan DAS Opak-Oyo: 22 mm/jam pagi -> memuncak 38-42 mm/jam pada 10:00-14:00
  let opakMm = 22.4;
  if (minutes < hhmmToMinutes("10:00")) {
    const t = Math.max(0, (minutes - hhmmToMinutes("05:30")) / 270);
    opakMm = Number((22.4 + t * 12.6 + jitter).toFixed(1));
  } else if (minutes <= hhmmToMinutes("14:00")) {
    const peakDist = Math.abs(minutes - hhmmToMinutes("12:30")) / 150;
    opakMm = Number((41.2 - peakDist * 4.2 + jitter).toFixed(1));
  } else {
    opakMm = Number((15.5 + jitter).toFixed(1));
  }

  const probability6hSleman =
    merapiMm >= 40 ? 0.68 : merapiMm >= 25 ? 0.45 : 0.22;
  const probability6hBantul =
    opakMm >= 35 ? 0.64 : opakMm >= 20 ? 0.36 : 0.18;

  return {
    hhmm,
    merapiMmPerHour: merapiMm,
    opakMmPerHour: opakMm,
    probability6hSleman,
    probability6hBantul,
    dataStatus: "SIMULASI",
    officialStatus: null,
  };
}

/**
 * Evaluasi deterministik Tingkat Siaga MDMC untuk seluruh 5 kabupaten/kota DIY
 * pada jam dunia tertentu.
 */
export function evaluateDiySiagaAt(
  hhmm: string,
  seed = 2026
): DiySiagaSnapshot {
  const rain = computeScenarioRainfallAt(hhmm, seed);
  const mins = hhmmToMinutes(hhmm);
  const rng = createStream(seed, `siaga:diy-other:${hhmm}`);

  const isMidday = mins >= hhmmToMinutes("10:00") && mins <= hhmmToMinutes("14:30");
  const kotaMm = Number(
    ((isMidday ? 22.0 : 12.5) + rng.float(-1.5, 1.5)).toFixed(1)
  );
  const kotaProb = isMidday ? 0.34 : 0.21;

  const kpMm = Number(((isMidday ? 14.0 : 9.2) + rng.float(-1.2, 1.2)).toFixed(1));
  const kpProb = isMidday ? 0.24 : 0.17;

  const gkMm = Number(((isMidday ? 11.5 : 7.8) + rng.float(-1.2, 1.2)).toFixed(1));
  const gkProb = isMidday ? 0.21 : 0.14;

  const items: SiagaAssessment[] = [
    evaluateSiaga({
      kabupaten: "Sleman",
      rainfallMmPerHour: rain.merapiMmPerHour,
      probability6h: rain.probability6hSleman,
      isSlopeCorridor: true,
      exposureWeight: 0.85,
      hazardFocus: "Lereng selatan Merapi (Kali Gendol & Kali Boyong)",
    }),
    evaluateSiaga({
      kabupaten: "Bantul",
      rainfallMmPerHour: rain.opakMmPerHour,
      probability6h: rain.probability6hBantul,
      isSlopeCorridor: false,
      exposureWeight: 0.76,
      hazardFocus: "DAS Kali Opak & Kali Oyo (Pundong, Imogiri, Kretek)",
    }),
    evaluateSiaga({
      kabupaten: "Kota Yogyakarta",
      rainfallMmPerHour: kotaMm,
      probability6h: kotaProb,
      isSlopeCorridor: false,
      exposureWeight: 0.62,
      hazardFocus: "Koridor Kali Code & drainase perkotaan",
    }),
    evaluateSiaga({
      kabupaten: "Kulon Progo",
      rainfallMmPerHour: kpMm,
      probability6h: kpProb,
      isSlopeCorridor: false,
      exposureWeight: 0.52,
      hazardFocus: "Perbukitan Menoreh (potensi longsor lokal)",
    }),
    evaluateSiaga({
      kabupaten: "Gunungkidul",
      rainfallMmPerHour: gkMm,
      probability6h: gkProb,
      isSlopeCorridor: false,
      exposureWeight: 0.45,
      hazardFocus: "Zona karst & hujan harian ringan–sedang",
    }),
  ];

  let highestIdx = 0;
  for (const item of items) {
    const idx = SIAGA_LEVEL_ORDER.indexOf(item.level);
    if (idx > highestIdx) {
      highestIdx = idx;
    }
  }

  return {
    hhmm,
    seed,
    highestLevel: SIAGA_LEVEL_ORDER[highestIdx] ?? "normal",
    items,
    internalLabel: "Internal MDMC (usulan)",
    officialStatus: null,
    dataStatus: "SIMULASI",
  };
}
