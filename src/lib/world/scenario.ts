import type { RoleId } from "@/lib/auth/roles";
import { hhmmToMinutes } from "@/lib/time";
import { createStream } from "./prng";
import { computeLaharZone, type LaharModelResult } from "@/lib/engines/lahar";
import { computeOpakFloodZone, type FloodModelResult } from "@/lib/engines/flood";
import {
  combineImpacts,
  estimatePolygonImpact,
  type CombinedImpactSummary,
  type ImpactEstimateResult,
} from "@/lib/engines/impact";
import {
  computeScenarioRainfallAt,
  evaluateDiySiagaAt,
  type RainfallCurveState,
} from "@/lib/engines/siaga";

export const SCENARIO_DATE = "2026-12-07" as const;
export const SCENARIO_NAME = "Satu Hari di MDMC DIY" as const;

export interface TimelineBeat {
  time: string;
  beat: string;
  eventType: string;
  actorRole: RoleId;
  summary: string;
  buildPayload: (seed: number) => Record<string, unknown>;
}

export type RainfallState = RainfallCurveState;

export function getRainfallStateAt(hhmm: string, seed = 2026): RainfallState {
  return computeScenarioRainfallAt(hhmm, seed);
}

/**
 * Relawan pelapor lapangan Bab 6 (indeks personel fiktif 1..12 dari aliran acak seed).
 * Satu fungsi untuk beat `field.report` DAN benang cerita tur/Jejak Data, sehingga tokoh
 * yang diceritakan selalu orang yang sama dengan pelapor di peristiwa dunia.
 */
export function fieldReporterId(seed: number): string {
  const rng = createStream(seed, "beat:field.report");
  return `prs_${String(rng.int(1, 12)).padStart(3, "0")}`;
}

export function computeScenarioLahar(seed = 2026): LaharModelResult {
  const peakRain = getRainfallStateAt("07:30", seed);
  return computeLaharZone({
    seed,
    rainfallMmPerHour: peakRain.merapiMmPerHour,
    rivers: ["Kali Gendol", "Kali Boyong"],
    bufferUpstreamMeters: 150,
    bufferDownstreamMeters: 300,
  });
}

export function computeScenarioOpakFlood(seed = 2026): FloodModelResult {
  const middayRain = getRainfallStateAt("12:30", seed);
  return computeOpakFloodZone({
    seed,
    rainfallMmPerHour: middayRain.opakMmPerHour,
    rivers: ["Kali Opak", "Kali Oyo"],
  });
}

export function computeScenarioSlemanImpact(seed = 2026): ImpactEstimateResult {
  const lahar = computeScenarioLahar(seed);
  return estimatePolygonImpact({
    hazardPolygon: lahar.polygon,
    hazardType: "lahar_dingin",
    sourceHazardModel: lahar.modelName,
    scope: "sleman",
    kabupatenFilter: ["Sleman"],
    seed,
  });
}

export function computeScenarioBantulImpact(seed = 2026): ImpactEstimateResult {
  const flood = computeScenarioOpakFlood(seed);
  return estimatePolygonImpact({
    hazardPolygon: flood.polygon,
    hazardType: "banjir",
    sourceHazardModel: flood.modelName,
    scope: "bantul",
    kabupatenFilter: ["Bantul"],
    seed,
  });
}

export interface ScenarioImpactSnapshot {
  hhmm: string;
  seed: number;
  sleman: ImpactEstimateResult | null;
  bantul: ImpactEstimateResult | null;
  combined: CombinedImpactSummary | null;
  dataStatus: "SIMULASI";
  officialStatus: null;
}

export function computeScenarioImpactsAt(
  hhmm: string,
  seed = 2026
): ScenarioImpactSnapshot {
  const mins = hhmmToMinutes(hhmm);
  const sleman =
    mins >= hhmmToMinutes("08:10") ? computeScenarioSlemanImpact(seed) : null;
  const bantul =
    mins >= hhmmToMinutes("13:00") ? computeScenarioBantulImpact(seed) : null;
  const active = [sleman, bantul].filter(
    (item): item is ImpactEstimateResult => item !== null
  );

  return {
    hhmm,
    seed,
    sleman,
    bantul,
    combined: active.length > 0 ? combineImpacts(active) : null,
    dataStatus: "SIMULASI",
    officialStatus: null,
  };
}

export const TIMELINE: readonly TimelineBeat[] = [
  {
    time: "05:30",
    beat: "rain.cell",
    eventType: "rain.updated",
    actorRole: "operator_diy",
    summary:
      "Hujan lereng selatan Merapi naik menuju puncak 44 mm/jam (07:30) dan menyebar ke DAS Opak (10:00–14:00)",
    buildPayload: (seed) => {
      const morning = getRainfallStateAt("05:30", seed);
      const peak = getRainfallStateAt("07:30", seed);
      return {
        corridor: "merapi",
        kabupaten: "Sleman",
        rainfallMmPerHour: peak.merapiMmPerHour,
        currentRainfallMmPerHour: morning.merapiMmPerHour,
        rainPeakTargetMmPerHour: peak.merapiMmPerHour,
        rainPeakTime: "07:30",
        bantulRainfallMmPerHour: morning.opakMmPerHour,
        opakWindow: "10:00-14:00",
        probability6hSleman: morning.probability6hSleman,
        probability6hBantul: morning.probability6hBantul,
        officialStatus: null,
        dataStatus: "SIMULASI",
      };
    },
  },
  {
    time: "05:45",
    beat: "siaga.recompute",
    eventType: "siaga.recompute_requested",
    actorRole: "ketua_mdmc_diy",
    summary:
      "Evaluasi ulang Tingkat Siaga MDMC DIY (Sleman Siaga Oranye, Bantul Waspada Kuning)",
    buildPayload: (seed) => {
      const snap = evaluateDiySiagaAt("05:45", seed);
      const sleman = snap.items.find((i) => i.kabupaten === "Sleman");
      const bantul = snap.items.find((i) => i.kabupaten === "Bantul");
      return {
        slemanLevel: sleman?.level ?? "siaga",
        slemanRgb: sleman?.color.rgb ?? "rgb(255, 192, 0)",
        slemanRiskIndex: sleman?.riskIndex ?? 68,
        bantulLevel: bantul?.level ?? "waspada",
        bantulRgb: bantul?.color.rgb ?? "rgb(255, 255, 0)",
        bantulRiskIndex: bantul?.riskIndex ?? 38,
        internalLabel: "Internal MDMC (usulan)",
        officialStatus: null,
        dataStatus: "SIMULASI",
      };
    },
  },
  {
    time: "06:05",
    beat: "coord.prompt",
    eventType: "koordinasi.sent",
    actorRole: "operator_pusat",
    summary:
      "Meja Tanggap Darurat MDMC PP mengirim koordinasi peringatan ke MDMC PWM DIY",
    buildPayload: () => ({
      fromUnit: "mdmc_pp",
      toUnit: "mdmc_pwm_diy",
      kind: "peringatan",
      dasarPersetujuan: "Qaidah UPP No. 01/QDH/I.0/B/2013 Ps. 7(2)",
      subject: "Koordinasi peringatan dini hujan lereng Merapi 44 mm/jam",
      dataStatus: "SIMULASI",
    }),
  },
  {
    time: "06:20",
    beat: "instruksi.prompt",
    eventType: "instruksi.approved",
    actorRole: "pimpinan_pwm",
    summary:
      "PWM DIY menerbitkan instruksi siaga ke PDM Sleman -> PCM -> PRM (tenggat 30 menit)",
    buildPayload: () => ({
      fromUnit: "pwm_diy",
      targetTree: [
        "pdm_sleman",
        "pcm_cangkringan",
        "prm_glagaharjo",
        "prm_kepuharjo",
        "prm_umbulharjo",
      ],
      ackDeadlineMinutes: 30,
      ruleRef: "SK PP 264/2012; AD/ART Muhammadiyah",
      dataStatus: "SIMULASI",
    }),
  },
  {
    time: "06:51",
    beat: "ack.check",
    eventType: "ack.overdue",
    actorRole: "prm_glagaharjo",
    summary:
      "Cek tanda terima >= 30 menit: PRM Umbulharjo belum menjawab -> eskalasi ke PCM Cangkringan",
    buildPayload: () => ({
      overdueUnit: "prm_umbulharjo",
      parentUnit: "pcm_cangkringan",
      elapsedMinutes: 31,
      acknowledgedUnits: [
        "pdm_sleman",
        "pcm_cangkringan",
        "prm_glagaharjo",
        "prm_kepuharjo",
      ],
      dataStatus: "SIMULASI",
    }),
  },
  {
    time: "08:10",
    beat: "lahar.flow",
    eventType: "lahar.detected",
    actorRole: "operator_sleman",
    summary:
      "Lahar dingin Kali Gendol & Kali Boyong (mdis-lahar-0.1, probability_validated=false, buffer 150 m -> 300 m)",
    buildPayload: (seed) => {
      const lahar = computeScenarioLahar(seed);
      return {
        modelName: lahar.modelName,
        conceptualModel: lahar.conceptualModel,
        probability_validated: lahar.probability_validated,
        probabilityValidated: lahar.probabilityValidated,
        modelDisclaimer: lahar.modelDisclaimer,
        rivers: lahar.rivers,
        bufferUpstreamMeters: lahar.bufferUpstreamMeters,
        bufferDownstreamMeters: lahar.bufferDownstreamMeters,
        activeReachKm: lahar.activeReachKm,
        hazardAreaKm2: lahar.hazardAreaKm2,
        kabupaten: "Sleman",
        officialStatus: null,
        dataStatus: "SIMULASI",
      };
    },
  },
  {
    time: "08:15",
    beat: "field.report",
    eventType: "field.report.verified",
    actorRole: "koordinator_sleman",
    summary:
      "Laporan lapangan relawan PRM Glagaharjo terverifikasi: jembatan dusun tertimbun pasir",
    buildPayload: (seed) => {
      return {
        kalurahan: "Glagaharjo",
        kapanewon: "Cangkringan",
        kabupaten: "Sleman",
        reporterPersonnelId: fieldReporterId(seed),
        summary:
          "Jembatan dusun hulu Kali Gendol tertimbun material pasir lahar dingin",
        hazardType: "lahar_dingin",
        dataStatus: "SIMULASI",
      };
    },
  },
  {
    time: "08:30",
    beat: "asesmen.ready",
    eventType: "asesmen.submitted",
    actorRole: "operator_sleman",
    summary:
      "Kaji cepat 3-12 jam MDMC PDM Sleman terkirim -> lapor naik PDM -> PWM -> PP",
    buildPayload: () => ({
      kabupaten: "Sleman",
      hazardType: "lahar_dingin",
      reportChain: ["mdmc_pdm_sleman", "pdm_sleman", "pwm_diy", "mdmc_pp"],
      sectionsCompleted: ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"],
      dataStatus: "SIMULASI",
    }),
  },
  {
    time: "09:00",
    beat: "impact.sleman",
    eventType: "impact.computed",
    actorRole: "operator_sleman",
    summary:
      "Estimasi dampak awal Sleman (koridor Merapi, interseksi spasial Turf.js)",
    buildPayload: (seed) => {
      const lahar = computeScenarioLahar(seed);
      const impact = computeScenarioSlemanImpact(seed);
      return {
        modelName: impact.modelName,
        sourceHazardModel: impact.sourceHazardModel,
        conceptualModel: impact.conceptualModel,
        probability_validated: impact.probability_validated,
        scope: impact.scope,
        kabupatenList: impact.kabupatenList,
        kapanewonList: impact.kapanewonList,
        hazardType: impact.hazardType,
        rivers: lahar.rivers,
        activeReachKm: lahar.activeReachKm,
        kalurahanList: impact.kalurahanList,
        kalurahanCount: impact.kalurahanCount,
        affectedPeople: impact.affectedPeople,
        affectedLow: impact.affectedRange.low,
        affectedHigh: impact.affectedRange.high,
        displacedPeople: impact.displacedPeople,
        displacedLow: impact.displacedRange.low,
        displacedHigh: impact.displacedRange.high,
        injuredPeople: impact.injuredPeople,
        householdsAffected: impact.householdsAffected,
        childrenCount: impact.vulnerable.totalAnak,
        vulnerableTotal: impact.vulnerable.totalRentan,
        areaKm2: impact.areaKm2,
        areaLowKm2: impact.areaRange.low,
        areaHighKm2: impact.areaRange.high,
        uncertaintyPct: impact.affectedRange.uncertaintyPct,
        officialStatus: null,
        dataStatus: "SIMULASI",
      };
    },
  },
  {
    time: "09:30",
    beat: "kelas.c.eval",
    eventType: "kelas.approved",
    actorRole: "pimpinan_pdm_sleman",
    summary:
      "Usulan dan pengesahan Kelas Respons C (Skala Daerah Sleman) & pembentukan Poskorda",
    buildPayload: () => ({
      kelas: "C",
      skala: "Daerah",
      kabupatenList: ["Sleman"],
      rasioCukupDaerah: 0.93,
      rasioCukupWilayah: 1,
      approverRole: "pimpinan_pdm_sleman",
      poskorLocationAssetId: "aum_gdm_sleman",
      internalLabel: "Internal MDMC (usulan)",
      officialStatus: null,
      dataStatus: "SIMULASI",
    }),
  },
  {
    time: "10:40",
    beat: "hoax.detected",
    eventType: "hoax.detected",
    actorRole: "operator_sleman",
    summary:
      "Pesan berantai hoaks 'Merapi erupsi besar' terdeteksi -> draf klarifikasi Data-Informasi",
    buildPayload: () => ({
      rumorTitle: "Pesan berantai 'Merapi erupsi besar siang ini'",
      channel: "Grup percakapan warga (SIMULASI)",
      factStatus: "HOAKS",
      verificationRef:
        "Laporan lapangan Poskorda Sleman & status resmi PVMBG belum berubah",
      dataStatus: "SIMULASI",
    }),
  },
  {
    time: "13:00",
    beat: "flood.opak",
    eventType: "impact.area_added",
    actorRole: "operator_bantul",
    summary:
      "Banjir Kali Opak & Oyo meluas ke Bantul (Pundong, Imogiri, Kretek)",
    buildPayload: (seed) => {
      const flood = computeScenarioOpakFlood(seed);
      const bantulImpact = computeScenarioBantulImpact(seed);
      return {
        modelName: bantulImpact.modelName,
        sourceHazardModel: flood.modelName,
        conceptualModel: bantulImpact.conceptualModel,
        probability_validated: bantulImpact.probability_validated,
        scope: bantulImpact.scope,
        kabupatenAdded: "Bantul",
        kabupatenList: ["Sleman", "Bantul"],
        kapanewonList: bantulImpact.kapanewonList,
        hazardType: bantulImpact.hazardType,
        rivers: flood.rivers,
        activeReachKm: flood.activeReachKm,
        kalurahanList: bantulImpact.kalurahanList,
        kalurahanCount: bantulImpact.kalurahanCount,
        affectedPeople: bantulImpact.affectedPeople,
        affectedLow: bantulImpact.affectedRange.low,
        affectedHigh: bantulImpact.affectedRange.high,
        displacedPeople: bantulImpact.displacedPeople,
        displacedLow: bantulImpact.displacedRange.low,
        displacedHigh: bantulImpact.displacedRange.high,
        injuredPeople: bantulImpact.injuredPeople,
        householdsAffected: bantulImpact.householdsAffected,
        childrenCount: bantulImpact.vulnerable.totalAnak,
        vulnerableTotal: bantulImpact.vulnerable.totalRentan,
        areaKm2: bantulImpact.areaKm2,
        areaLowKm2: bantulImpact.areaRange.low,
        areaHighKm2: bantulImpact.areaRange.high,
        uncertaintyPct: bantulImpact.affectedRange.uncertaintyPct,
        officialStatus: null,
        dataStatus: "SIMULASI",
      };
    },
  },
  {
    time: "13:20",
    beat: "kelas.b.eval",
    eventType: "kelas_b.approved",
    actorRole: "pimpinan_pwm",
    summary:
      "2 kabupaten terdampak -> eskalasi & pengesahan Kelas Respons B (Skala Wilayah DIY)",
    buildPayload: () => ({
      kelas: "B",
      skala: "Wilayah",
      kabupatenList: ["Sleman", "Bantul"],
      kabupatenCount: 2,
      rasioCukupDaerah: 0.75,
      rasioCukupWilayah: 1,
      approverRole: "pimpinan_pwm",
      poskorwilLocationAssetId: "aum_gdm_pwm_diy",
      internalLabel: "Internal MDMC (usulan)",
      officialStatus: null,
      dataStatus: "SIMULASI",
    }),
  },
  {
    time: "15:00",
    beat: "donasi.received",
    eventType: "donasi.received",
    actorRole: "lazismu_diy",
    summary:
      "Donasi uang & natura masuk rekening fiktif Lazismu DIY -> laporan publik harian",
    buildPayload: (seed) => {
      const rng = createStream(seed, "beat:donasi.received");
      const cashIdr = rng.int(18, 28) * 5_000_000;
      const foodPackages = rng.int(220, 340);
      return {
        rekeningFiktif: "BSI 7000-0000-2026 (SIMULASI Lazismu DIY)",
        cashIdr,
        naturaPackages: foodPackages,
        auditLppkStatus: "Belum",
        dataStatus: "SIMULASI",
      };
    },
  },
  {
    time: "16:30",
    beat: "umpanbalik.received",
    eventType: "umpanbalik.received",
    actorRole: "koordinator_sleman",
    summary:
      "Umpan balik warga (keluhan air bersih & prioritas lansia) masuk antrean MEAL",
    buildPayload: () => ({
      posyan: "Posyan SD Muhammadiyah Cangkringan",
      category: "keluhan",
      topic: "Distribusi air bersih & prioritas akses lansia/disabilitas",
      fikihRef: "FIKIH-RENTAN",
      dataStatus: "SIMULASI",
    }),
  },
  {
    time: "19:00",
    beat: "rapat.daily",
    eventType: "rapat.closed",
    actorRole: "ketua_mdmc_diy",
    summary:
      "Rapat koordinasi harian Poskorwil DIY ditutup -> draf SITREP #1 (A-L & WA)",
    buildPayload: () => ({
      sitrepNumber: 1,
      sections: ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"],
      leadRole: "ketua_mdmc_diy",
      dataStatus: "SIMULASI",
    }),
  },
  {
    time: "21:30",
    beat: "quake.m59",
    eventType: "quake.detected",
    actorRole: "operator_diy",
    summary:
      "Gempa M5,9 Bantul -> QRD unit terdekat <= 5 detik + mode sinyal putus (radio)",
    buildPayload: () => ({
      magnitude: 5.9,
      depthKm: 18,
      epicenter: {
        lat: -8.02,
        lng: 110.31,
        label: "Barat Daya Bantul (SIMULASI)",
      },
      commsStatus: "sinyal_putus",
      officialStatus: null,
      dataStatus: "SIMULASI",
    }),
  },
];
