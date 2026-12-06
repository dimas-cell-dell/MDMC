import { eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { worldState } from "@/db/schema";
import type { HazardType } from "@/lib/engines/impact";
import {
  computeNeedsProfile,
  loadAvailableCapacityFromDb,
} from "@/lib/engines/needsProfile";
import { evaluateSiaga } from "@/lib/engines/siaga";
import {
  evaluateResponseClass,
  evaluateScenarioResponseClassAt,
  extractCoreNeedsFromProfile,
  loadOperationalCapacityFromDb,
} from "@/lib/engines/responseClass";

export interface EmittedEventContext {
  id: number;
  seq: number;
  type: string;
  actorRole: string;
  payload: Record<string, unknown>;
  causeId: number | null;
  causeKey: string | null;
  depth: number;
  worldTime: string;
}

export interface PendingReactionEvent {
  type: string;
  actorRole: string;
  payload: Record<string, unknown>;
  causeKey: string;
}

export interface ReactionDefinition {
  id: string;
  triggerType: string;
  description?: string;
  handle: (
    event: EmittedEventContext,
    db: MdisDb
  ) => Promise<PendingReactionEvent[]>;
}

function makeKey(
  reactionId: string,
  event: EmittedEventContext,
  suffix = "0"
): string {
  const base = event.causeKey ?? `seq:${event.seq}`;
  return `${reactionId}:${base}:${suffix}`;
}

export const WORLD_REACTIONS: readonly ReactionDefinition[] = [
  {
    id: "W01",
    triggerType: "rain.updated",
    description: "rain.updated -> siaga.recomputed (+ siaga.raised jika >= Siaga)",
    handle: async (event) => {
      const rain = Number(event.payload.rainfallMmPerHour ?? 0);
      const prob = Number(event.payload.probability6hSleman ?? 0);
      const kabupaten = String(event.payload.kabupaten ?? "Sleman");
      const assessment = evaluateSiaga({
        kabupaten,
        rainfallMmPerHour: rain,
        probability6h: prob,
        isSlopeCorridor: kabupaten === "Sleman",
      });

      const next: PendingReactionEvent[] = [
        {
          type: "siaga.recomputed",
          actorRole: "operator_diy",
          payload: {
            kabupaten: assessment.kabupaten,
            level: assessment.level,
            colorRgb: assessment.color.rgb,
            riskIndex: assessment.riskIndex,
            rainfallMmPerHour: assessment.rainfallMmPerHour,
            internalLabel: assessment.internalLabel,
            officialStatus: assessment.officialStatus,
            dataStatus: assessment.dataStatus,
          },
          causeKey: makeKey("W01", event, "recomputed"),
        },
      ];

      if (assessment.level === "siaga" || assessment.level === "awas") {
        next.push({
          type: "siaga.raised",
          actorRole: "ketua_mdmc_diy",
          payload: {
            kabupaten: assessment.kabupaten,
            level: assessment.level,
            colorRgb: assessment.color.rgb,
            riskIndex: assessment.riskIndex,
            rainfallMmPerHour: assessment.rainfallMmPerHour,
            internalLabel: assessment.internalLabel,
            officialStatus: assessment.officialStatus,
            dataStatus: assessment.dataStatus,
          },
          causeKey: makeKey("W01", event, "raised"),
        });
      }

      return next;
    },
  },
  {
    id: "W02",
    triggerType: "siaga.raised",
    description: "siaga.raised (>= Siaga) -> draf koordinasi MDMC PP -> MDMC PWM",
    handle: async (event) => [
      {
        type: "koordinasi.drafted",
        actorRole: "operator_pusat",
        payload: {
          fromUnit: "mdmc_pp",
          toUnit: "mdmc_pwm_diy",
          kind: "peringatan",
          level: String(event.payload.level ?? "siaga"),
          kabupaten: String(event.payload.kabupaten ?? "Sleman"),
          ruleRef: "QUPP2013-PS7-2",
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W02", event),
      },
    ],
  },
  {
    id: "W03",
    triggerType: "koordinasi.sent",
    description: "koordinasi.sent -> tugas 'Usulkan instruksi siaga ke Pimpinan Wilayah'",
    handle: async (event) => [
      {
        type: "instruksi.task_created",
        actorRole: "ketua_mdmc_diy",
        payload: {
          taskTitle: "Usulkan instruksi siaga ke Pimpinan Wilayah",
          targetPimpinan: "pwm_diy",
          sourceUnit: String(event.payload.fromUnit ?? "mdmc_pp"),
          ruleRef: "SK264-INSTRUKSI",
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W03", event),
      },
    ],
  },
  {
    id: "W04",
    triggerType: "instruksi.approved",
    description: "instruksi.approved -> kiriman PDM -> PCM -> PRM tenggat 30 menit",
    handle: async (event) => [
      {
        type: "instruksi.dispatched",
        actorRole: "pimpinan_pwm",
        payload: {
          fromUnit: String(event.payload.fromUnit ?? "pwm_diy"),
          chain: ["pwm_diy", "pdm_sleman", "pcm_cangkringan", "prm_glagaharjo"],
          ackDeadlineMinutes: Number(event.payload.ackDeadlineMinutes ?? 30),
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W04", event),
      },
    ],
  },
  {
    id: "W05",
    triggerType: "ack.overdue",
    description: "ack.overdue (>= 30 menit) -> eskalasi ke pimpinan induk penerima",
    handle: async (event) => {
      const elapsed = Number(event.payload.elapsedMinutes ?? 30);
      if (elapsed < 30) return [];
      return [
        {
          type: "ack.escalated",
          actorRole: "pcm_cangkringan",
          payload: {
            overdueUnit: String(event.payload.overdueUnit ?? "prm_umbulharjo"),
            escalatedToParent: String(event.payload.parentUnit ?? "pcm_cangkringan"),
            elapsedMinutes: elapsed,
            dataStatus: "SIMULASI",
          },
          causeKey: makeKey("W05", event),
        },
      ];
    },
  },
  {
    id: "W06",
    triggerType: "field.report.verified",
    description: "field.report.verified -> event.updated",
    handle: async (event) => [
      {
        type: "event.updated",
        actorRole: "koordinator_sleman",
        payload: {
          kalurahan: String(event.payload.kalurahan ?? "Glagaharjo"),
          kabupaten: String(event.payload.kabupaten ?? "Sleman"),
          hazardType: String(event.payload.hazardType ?? "lahar_dingin"),
          status: "kejadian_terkonfirmasi",
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W06", event),
      },
    ],
  },
  {
    id: "W07",
    triggerType: "asesmen.submitted",
    description: "asesmen.submitted -> laporan.naik PDM -> PWM -> PP",
    handle: async (event) => [
      {
        type: "laporan.naik",
        actorRole: "operator_sleman",
        payload: {
          sourceType: "asesmen_kaji_cepat",
          kabupaten: String(event.payload.kabupaten ?? "Sleman"),
          route: ["mdmc_pdm_sleman", "pdm_sleman", "pwm_diy", "mdmc_pp"],
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W07", event),
      },
    ],
  },
  {
    id: "W08",
    triggerType: "impact.computed",
    description: "impact.computed -> needs.computed (needsProfile.ts) -> kelas.proposed (responseClass.ts)",
    handle: async (event, db) => {
      const affected = Number(event.payload.affectedPeople ?? 0);
      const displaced = Number(event.payload.displacedPeople ?? 0);
      const injured = Number(event.payload.injuredPeople ?? 0);
      const kalCount = Number(event.payload.kalurahanCount ?? 1);
      const childrenCount =
        event.payload.childrenCount !== undefined
          ? Number(event.payload.childrenCount)
          : undefined;
      const householdsAffected =
        event.payload.householdsAffected !== undefined
          ? Number(event.payload.householdsAffected)
          : undefined;
      const hazardType = String(
        event.payload.hazardType ?? "lahar_dingin"
      ) as HazardType;
      const riverLengthKm = Number(event.payload.activeReachKm ?? kalCount * 2);
      const kabList = Array.isArray(event.payload.kabupatenList)
        ? event.payload.kabupatenList.map(String)
        : ["Sleman"];

      const [capacitySummary, daerahCap, wilayahCap] = await Promise.all([
        loadAvailableCapacityFromDb(db, kabList),
        loadOperationalCapacityFromDb(db, kabList),
        loadOperationalCapacityFromDb(db),
      ]);

      const profile = computeNeedsProfile({
        hazardType,
        affectedPeople: affected,
        displacedPeople: displaced,
        injuredPeople: injured,
        householdsAffected,
        childrenCount,
        kalurahanCount: kalCount,
        kabupatenList: kabList,
        riverLengthKm,
        capacitySummary,
      });

      const classEval = evaluateResponseClass({
        kabupatenList: kabList,
        provinsiCount: 1,
        affectedPeople: affected,
        displacedPeople: displaced,
        injuredPeople: injured,
        kalurahanCount: kalCount,
        coreRequired: extractCoreNeedsFromProfile(profile),
        daerahCapacity: daerahCap,
        wilayahCapacity: wilayahCap,
      });

      return [
        {
          type: "needs.computed",
          actorRole: "operator_sleman",
          payload: {
            hazardType,
            kabupatenList: kabList,
            affectedPeople: affected,
            displacedPeople: displaced,
            kalurahanCount: kalCount,
            posyanNeeded: profile.totals.posyanCount,
            totalKompetensiRelawan: profile.totals.totalKompetensiRelawan,
            tenagaMedisTotal: profile.totals.tenagaMedisTotal,
            waterLitersPerDay: profile.totals.waterLitersPerDay,
            shelterSqm: profile.totals.shelterSqm,
            latrinesNeeded: profile.totals.latrinesNeeded,
            unknownUnitCount: capacitySummary.unknownUnitCount,
            unknownWarning: capacitySummary.unknownWarning ?? "",
            sphereSource: "BERSUMBER (Sphere 2018)",
            dataStatus: "SIMULASI",
          },
          causeKey: makeKey("W08", event, "needs"),
        },
        {
          type: "kelas.proposed",
          actorRole: "ketua_mdmc_diy",
          payload: {
            proposedClass: classEval.proposedClass,
            skala: classEval.skala,
            poskorType: classEval.poskorType,
            approverUnit: classEval.approverUnit,
            kabupatenList: classEval.kabupatenList,
            rasioCukupDaerah: classEval.rasioCukupDaerah,
            rasioCukupWilayah: classEval.rasioCukupWilayah,
            unknownUnitCount: classEval.daerahCapacity.unknownUnitCount,
            internalLabel: classEval.internalLabel,
            officialStatus: classEval.officialStatus,
            dataStatus: classEval.dataStatus,
          },
          causeKey: makeKey("W08", event, "kelas"),
        },
      ];
    },
  },
  {
    id: "W09",
    triggerType: "kelas.approved",
    description: "kelas.approved -> poskor.drafted + qrd.run",
    handle: async (event) => [
      {
        type: "poskor.drafted",
        actorRole: "operator_sleman",
        payload: {
          kelas: String(event.payload.kelas ?? "C"),
          poskorType: event.payload.kelas === "B" ? "Poskorwil" : "Poskorda",
          locationAssetId: String(event.payload.poskorLocationAssetId ?? "aum_gdm_sleman"),
          watermark: "DRAF · SIMULASI",
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W09", event, "poskor"),
      },
      {
        type: "qrd.run",
        actorRole: "operator_sleman",
        payload: {
          trigger: "kelas.approved",
          selectedUnits: ["mdmc_pdm_sleman", "aum_rs_pku_gamping", "aum_klinik_cangkringan"],
          elapsedMs: 120,
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W09", event, "qrd"),
      },
    ],
  },
  {
    id: "W10",
    triggerType: "qrd.orders.approved",
    description: "qrd.orders.approved -> draf Surat Tugas per relawan",
    handle: async (event) => [
      {
        type: "surat_tugas.drafted",
        actorRole: "operator_sleman",
        payload: {
          nomorTemplate: "000/TGS/III.0/H/2026",
          unitId: String(event.payload.unitId ?? "mdmc_pdm_sleman"),
          watermark: "DRAF · SIMULASI",
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W10", event),
      },
    ],
  },
  {
    id: "W11",
    triggerType: "posyan.opened",
    description: "posyan.opened -> ukuran tim psikososial (8-20), dapur umum, & permintaan logistik",
    handle: async (event) => {
      const childrenCount = Number(event.payload.childrenCount ?? 250);
      const psychosocialTeam = Math.max(8, Math.min(20, Math.ceil(childrenCount / 50)));
      return [
        {
          type: "posyan.resources_allocated",
          actorRole: "operator_sleman",
          payload: {
            posyanName: String(event.payload.posyanName ?? "Posyan SD Muhammadiyah Cangkringan"),
            psychosocialTeam,
            dapurUmumTeams: Math.max(1, Math.ceil(Number(event.payload.displaced ?? 400) / 500)),
            logisticsRequested: true,
            dataStatus: "SIMULASI",
          },
          causeKey: makeKey("W11", event),
        },
      ];
    },
  },
  {
    id: "W12",
    triggerType: "hoax.detected",
    description: "hoax.detected -> draf klarifikasi Data-Informasi Poskor",
    handle: async (event) => [
      {
        type: "klarifikasi.drafted",
        actorRole: "operator_sleman",
        payload: {
          rumorTitle: String(event.payload.rumorTitle ?? "Hoaks kebencanaan"),
          draftBody:
            "KLARIFIKASI SIMULASI: Informasi erupsi besar tidak benar. Ikuti status resmi PVMBG/BMKG dan kanal resmi Poskor MDMC.",
          unit: "Data-Informasi Poskorda Sleman",
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W12", event),
      },
    ],
  },
  {
    id: "W13",
    triggerType: "impact.area_added",
    description: "impact.area_added -> kelas.reevaluated (responseClass.ts)",
    handle: async (event, db) => {
      const wsRows = await db
        .select({ seed: worldState.seed })
        .from(worldState)
        .where(eq(worldState.id, 1))
        .limit(1);
      const seed = wsRows[0]?.seed ?? 2026;
      const classEval = await evaluateScenarioResponseClassAt(db, "13:20", seed, {
        currentApprovedClass: "C",
      });
      return [
        {
          type: "kelas.reevaluated",
          actorRole: "ketua_mdmc_diy",
          payload: {
            previousClass: "C",
            proposedClass: classEval.proposedClass,
            skala: classEval.skala,
            poskorType: classEval.poskorType,
            approverUnit: classEval.approverUnit,
            kabupatenList: classEval.kabupatenList,
            kabupatenCount: classEval.kabupatenCount,
            rasioCukupDaerah: classEval.rasioCukupDaerah,
            rasioCukupWilayah: classEval.rasioCukupWilayah,
            reason:
              classEval.rationale[0] ??
              "Dua kabupaten terdampak (Sleman & Bantul) memenuhi ambang Kelas B (Skala Wilayah)",
            internalLabel: classEval.internalLabel,
            officialStatus: classEval.officialStatus,
            dataStatus: classEval.dataStatus,
          },
          causeKey: makeKey("W13", event),
        },
      ];
    },
  },
  {
    id: "W14",
    triggerType: "kelas_b.approved",
    description: "Kelas B disetujui -> Poskorwil + koordinasi asistensi MDMC PP + permintaan relawan lintas daerah",
    handle: async (event) => [
      {
        type: "poskorwil.activated",
        actorRole: "pimpinan_pwm",
        payload: {
          locationAssetId: String(event.payload.poskorwilLocationAssetId ?? "aum_gdm_pwm_diy"),
          kelas: "B",
          ruleRef: "PDB2019-P16",
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W14", event, "poskorwil"),
      },
      {
        type: "koordinasi.asistensi_pp",
        actorRole: "ketua_mdmc_diy",
        payload: {
          fromUnit: "mdmc_pwm_diy",
          toUnit: "mdmc_pp",
          kind: "tawaran_asistensi",
          dasarPersetujuan: "Pengesahan Kelas B oleh Ketua PWM DIY (Demo)",
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W14", event, "asistensi"),
      },
      {
        type: "relawan.cross_district_requested",
        actorRole: "ketua_mdmc_diy",
        payload: {
          supportingUnits: [
            "mdmc_pdm_kota_yogyakarta",
            "ortom_kokam_diy",
            "ortom_aisyiyah_diy",
            "ortom_hw_diy",
          ],
          targetKabupaten: ["Sleman", "Bantul"],
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W14", event, "relawan"),
      },
    ],
  },
  {
    id: "W15",
    triggerType: "donasi.received",
    description: "donasi.received -> buku Lazismu + baris laporan publik harian",
    handle: async (event) => [
      {
        type: "lazismu.ledger_recorded",
        actorRole: "lazismu_diy",
        payload: {
          rekeningFiktif: String(
            event.payload.rekeningFiktif ?? "BSI 7000-0000-2026 (SIMULASI Lazismu DIY)"
          ),
          cashIdr: Number(event.payload.cashIdr ?? 0),
          naturaPackages: Number(event.payload.naturaPackages ?? 0),
          dailyPublicReportReady: true,
          tembusan: ["mdmc_pp", "lazismu_pp"],
          auditLppkStatus: "Belum",
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W15", event),
      },
    ],
  },
  {
    id: "W16",
    triggerType: "distribusi.recorded",
    description: "distribusi.recorded -> stok berkurang + catatan monitoring MEAL",
    handle: async (event) => [
      {
        type: "meal.monitoring_logged",
        actorRole: "logistik_bantul",
        payload: {
          posyan: String(event.payload.posyan ?? "Posyan Bantul"),
          packagesDelivered: Number(event.payload.packagesDelivered ?? 0),
          stockDeducted: true,
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W16", event),
      },
    ],
  },
  {
    id: "W17",
    triggerType: "umpanbalik.received",
    description: "umpanbalik.received -> antrean akuntabilitas MEAL + penyesuaian kebutuhan",
    handle: async (event) => [
      {
        type: "meal.feedback_queued",
        actorRole: "koordinator_sleman",
        payload: {
          posyan: String(event.payload.posyan ?? "Posyan Cangkringan"),
          topic: String(event.payload.topic ?? "Akses air bersih & kelompok rentan"),
          fikihRef: String(event.payload.fikihRef ?? "FIKIH-RENTAN"),
          needsAdjusted: true,
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W17", event),
      },
    ],
  },
  {
    id: "W18",
    triggerType: "rapat.closed",
    description: "rapat.closed -> draf SITREP harian",
    handle: async (event) => [
      {
        type: "sitrep.drafted",
        actorRole: "ketua_mdmc_diy",
        payload: {
          sitrepNumber: Number(event.payload.sitrepNumber ?? 1),
          sections: ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"],
          waMaxChars: 1500,
          watermark: "DRAF · SIMULASI",
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W18", event),
      },
    ],
  },
  {
    id: "W19",
    triggerType: "sitrep.approved",
    description: "sitrep.approved -> laporan.naik ke PWM & MDMC PP + versi WA",
    handle: async (event) => [
      {
        type: "laporan.naik",
        actorRole: "pimpinan_pwm",
        payload: {
          sourceType: "sitrep_harian",
          sitrepNumber: Number(event.payload.sitrepNumber ?? 1),
          recipients: ["pwm_diy", "mdmc_pp"],
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W19", event, "lapor"),
      },
      {
        type: "sitrep.wa_generated",
        actorRole: "ketua_mdmc_diy",
        payload: {
          sitrepNumber: Number(event.payload.sitrepNumber ?? 1),
          maxChars: 1500,
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W19", event, "wa"),
      },
    ],
  },
  {
    id: "W20",
    triggerType: "quake.detected",
    description: "quake.detected -> QRD cepat (<= 5 detik) + mode sinyal putus (naskah radio)",
    handle: async (event) => [
      {
        type: "qrd.run",
        actorRole: "operator_diy",
        payload: {
          trigger: "quake.detected",
          magnitude: Number(event.payload.magnitude ?? 5.9),
          selectedUnits: ["mdmc_pdm_bantul", "aum_rs_pku_bantul", "aum_sd_pundong"],
          elapsedMs: 95,
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W20", event, "qrd"),
      },
      {
        type: "radio.script_generated",
        actorRole: "operator_diy",
        payload: {
          channel: "ORARI/RAPI VHF 145.000 MHz (SIMULASI)",
          commsStatus: "sinyal_putus",
          script:
            "CQ CQ POSKORWIL MDMC DIY MEMANGGIL POSKORDA BANTUL. GEMPA M5,9 SIMULASI TERDETEKSI. LAPORKAN KONDISI RS PKU BANTUL DAN POSYAN PUNDONG. GANTI.",
          dataStatus: "SIMULASI",
        },
        causeKey: makeKey("W20", event, "radio"),
      },
    ],
  },
];
