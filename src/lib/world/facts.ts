import { asc } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { aumAssets, governanceRules, orgUnits, worldEvents } from "@/db/schema";
import { hhmmToMinutes, isoToHhmm } from "@/lib/time";
import { getWorldState } from "./clock";
import { computeFingerprint } from "./fingerprint";

export interface ChapterSpec {
  bab: number;
  targetTime: string;
  title: string;
  requiredEventTypes: readonly string[];
}

export const TOUR_CHAPTER_SPECS: readonly ChapterSpec[] = [
  { bab: 1, targetTime: "05:30", title: "Hujan lebat di lereng Merapi", requiredEventTypes: ["rain.updated"] },
  { bab: 2, targetTime: "05:50", title: "Tingkat Siaga MDMC naik", requiredEventTypes: ["siaga.raised"] },
  { bab: 3, targetTime: "06:05", title: "Aturan disahkan, Pusat mengabari Wilayah", requiredEventTypes: ["koordinasi.sent"] },
  { bab: 4, targetTime: "06:20", title: "Instruksi siaga lewat jalur pimpinan", requiredEventTypes: ["instruksi.approved"] },
  { bab: 5, targetTime: "06:51", title: "Ranting bersiap, satu belum menjawab", requiredEventTypes: ["ack.escalated"] },
  { bab: 6, targetTime: "08:10", title: "Lahar dingin menerjang", requiredEventTypes: ["lahar.detected"] },
  { bab: 7, targetTime: "08:30", title: "Kaji cepat 3–12 jam", requiredEventTypes: ["asesmen.submitted"] },
  { bab: 8, targetTime: "09:00", title: "Berapa yang terdampak", requiredEventTypes: ["impact.computed"] },
  { bab: 9, targetTime: "09:15", title: "Kebutuhan: dari angka ke orang", requiredEventTypes: ["needs.computed"] },
  { bab: 10, targetTime: "09:30", title: "Kelas Respons C, Poskorda dibentuk", requiredEventTypes: ["kelas.approved", "poskor.drafted"] },
  { bab: 11, targetTime: "10:00", title: "Unit terdekat bergerak", requiredEventTypes: ["qrd.run"] },
  { bab: 12, targetTime: "10:40", title: "Hoaks 'Merapi erupsi besar'", requiredEventTypes: ["hoax.detected", "klarifikasi.drafted"] },
  { bab: 13, targetTime: "11:30", title: "Posyan dibuka di amal usaha", requiredEventTypes: ["poskor.drafted"] },
  { bab: 14, targetTime: "13:00", title: "Banjir Opak meluas ke Bantul", requiredEventTypes: ["impact.area_added"] },
  { bab: 15, targetTime: "13:20", title: "Kelas B disahkan PWM, Poskorwil", requiredEventTypes: ["kelas_b.approved", "poskorwil.activated"] },
  { bab: 16, targetTime: "14:00", title: "Relawan lintas daerah dan ortom", requiredEventTypes: ["relawan.cross_district_requested"] },
  { bab: 17, targetTime: "15:00", title: "Lazismu dan logistik", requiredEventTypes: ["donasi.received", "lazismu.ledger_recorded"] },
  { bab: 18, targetTime: "16:30", title: "Suara warga dan kelompok rentan", requiredEventTypes: ["umpanbalik.received", "meal.feedback_queued"] },
  { bab: 19, targetTime: "19:00", title: "Rapat harian dan SITREP #1", requiredEventTypes: ["rapat.closed", "sitrep.drafted"] },
  { bab: 20, targetTime: "21:30", title: "Malam: gempa M5,9 dan sinyal putus", requiredEventTypes: ["quake.detected", "radio.script_generated"] },
];

export interface ChapterFactsResult {
  bab: number;
  title: string;
  targetTime: string;
  worldTime: string;
  facts: Record<string, string | number | boolean | string[]>;
  done: boolean;
  missing: string[];
}

export interface TourSummaryResult {
  seed: number;
  worldTime: string;
  lastBeat: string;
  fingerprint: string;
  totalEvents: number;
  chaptersCompleted: number;
  totalChapters: number;
  orgUnitsCount: number;
  aumAssetsCount: number;
  unknownCapacityCount: number;
  highlights: Record<string, string | number | boolean | string[]>;
  dataStatus: "SIMULASI";
}

interface ParsedWorldEvent {
  type: string;
  worldTime: string;
  payload: Record<string, unknown>;
}

async function loadParsedEvents(db: MdisDb): Promise<ParsedWorldEvent[]> {
  const rows = await db
    .select({
      type: worldEvents.type,
      worldTime: worldEvents.worldTime,
      payloadJson: worldEvents.payloadJson,
    })
    .from(worldEvents)
    .orderBy(asc(worldEvents.seq));

  return rows.map((row) => ({
    type: row.type,
    worldTime: row.worldTime,
    payload: JSON.parse(row.payloadJson) as Record<string, unknown>,
  }));
}

function findLatestByType(
  events: readonly ParsedWorldEvent[],
  type: string
): ParsedWorldEvent | undefined {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    if (events[i]?.type === type) {
      return events[i];
    }
  }
  return undefined;
}

function setIfDefined(
  target: Record<string, string | number | boolean | string[]>,
  key: string,
  value: unknown
): void {
  if (value === undefined || value === null) return;
  if (typeof value === "number") {
    if (Number.isNaN(value) || !Number.isFinite(value)) return;
    target[key] = value;
    return;
  }
  if (typeof value === "string") {
    if (value.trim().length === 0) return;
    target[key] = value;
    return;
  }
  if (typeof value === "boolean") {
    target[key] = value;
    return;
  }
  if (Array.isArray(value) && value.length > 0 && value.every((x) => typeof x === "string")) {
    target[key] = value as string[];
  }
}

export async function getChapterFacts(
  db: MdisDb,
  bab: number
): Promise<ChapterFactsResult> {
  const spec = TOUR_CHAPTER_SPECS.find((c) => c.bab === bab);
  if (!spec) {
    throw new Error(`Nomor bab tur tidak valid: ${bab} (harus 1..20).`);
  }

  const [state, events, rulesRows] = await Promise.all([
    getWorldState(db),
    loadParsedEvents(db),
    db.select({ status: governanceRules.status }).from(governanceRules),
  ]);
  const facts: Record<string, string | number | boolean | string[]> = {};
  const missing: string[] = [];

  for (const reqType of spec.requiredEventTypes) {
    const ev = findLatestByType(events, reqType);
    if (!ev) {
      missing.push(reqType);
      continue;
    }

    for (const [k, v] of Object.entries(ev.payload)) {
      if (
        typeof v === "string" ||
        typeof v === "number" ||
        typeof v === "boolean"
      ) {
        if (typeof v === "number" && Number.isNaN(v)) continue;
        facts[`${reqType}.${k}`] = v;
      } else if (Array.isArray(v) && v.every((item) => typeof item === "string")) {
        facts[`${reqType}.${k}`] = v as string[];
      }
    }
  }

  // Fakta kanonis lintas-layar (hanya diisi jika peristiwanya SUDAH terjadi di dunia simulasi)
  const rainEv = findLatestByType(events, "rain.updated");
  if (rainEv) {
    setIfDefined(facts, "rainCurrentMm", rainEv.payload.currentRainfallMmPerHour);
    setIfDefined(facts, "rainPeakMm", rainEv.payload.rainPeakTargetMmPerHour ?? rainEv.payload.rainfallMmPerHour);
    setIfDefined(facts, "rainPeakTime", rainEv.payload.rainPeakTime);
    setIfDefined(facts, "opakWindow", rainEv.payload.opakWindow);
    if (typeof rainEv.payload.probability6hSleman === "number") {
      setIfDefined(facts, "probSlemanPct", Math.round(rainEv.payload.probability6hSleman * 100));
    }
    if (typeof rainEv.payload.probability6hBantul === "number") {
      setIfDefined(facts, "probBantulPct", Math.round(rainEv.payload.probability6hBantul * 100));
    }
  }

  const siagaReqEv = findLatestByType(events, "siaga.recompute_requested");
  const siagaRaisedEv = findLatestByType(events, "siaga.raised");
  if (siagaReqEv || siagaRaisedEv) {
    const slemanLvl = String(siagaReqEv?.payload.slemanLevel ?? siagaRaisedEv?.payload.level ?? "siaga");
    setIfDefined(facts, "slemanSiagaLevel", slemanLvl.toUpperCase());
    setIfDefined(facts, "slemanSiagaRgb", siagaReqEv?.payload.slemanRgb ?? siagaRaisedEv?.payload.colorRgb);
    setIfDefined(facts, "slemanRiskIndex", siagaReqEv?.payload.slemanRiskIndex ?? siagaRaisedEv?.payload.riskIndex);
    setIfDefined(facts, "bantulSiagaLevel", String(siagaReqEv?.payload.bantulLevel ?? "waspada").toUpperCase());
    setIfDefined(facts, "bantulSiagaRgb", siagaReqEv?.payload.bantulRgb);
    setIfDefined(facts, "bantulRiskIndex", siagaReqEv?.payload.bantulRiskIndex);
    setIfDefined(facts, "internalLabel", siagaReqEv?.payload.internalLabel ?? siagaRaisedEv?.payload.internalLabel ?? "Internal MDMC (usulan)");
  }

  const coordEv = findLatestByType(events, "koordinasi.sent");
  if (coordEv) {
    setIfDefined(facts, "rulesTotalCount", rulesRows.length);
    setIfDefined(facts, "coordFromUnit", coordEv.payload.fromUnit === "mdmc_pp" ? "MDMC PP" : String(coordEv.payload.fromUnit));
    setIfDefined(facts, "coordToUnit", coordEv.payload.toUnit === "mdmc_pwm_diy" ? "MDMC PWM DIY" : String(coordEv.payload.toUnit));
    setIfDefined(facts, "coordKind", coordEv.payload.kind);
    setIfDefined(facts, "coordRuleBasis", coordEv.payload.dasarPersetujuan);
  }

  const instEv = findLatestByType(events, "instruksi.approved");
  if (instEv) {
    setIfDefined(facts, "instFromUnit", instEv.payload.fromUnit === "pwm_diy" ? "PWM DIY" : String(instEv.payload.fromUnit));
    if (Array.isArray(instEv.payload.targetTree)) {
      setIfDefined(facts, "instTargetCount", instEv.payload.targetTree.length);
    }
    setIfDefined(facts, "instAckDeadlineMinutes", instEv.payload.ackDeadlineMinutes);
    setIfDefined(facts, "instRuleRef", instEv.payload.ruleRef);
  }

  const ackEscEv = findLatestByType(events, "ack.escalated");
  if (ackEscEv) {
    setIfDefined(facts, "ackOverdueUnit", ackEscEv.payload.overdueUnit === "prm_umbulharjo" ? "PRM Umbulharjo" : String(ackEscEv.payload.overdueUnit));
    setIfDefined(facts, "ackEscalatedParent", ackEscEv.payload.escalatedToParent === "pcm_cangkringan" ? "PCM Cangkringan" : String(ackEscEv.payload.escalatedToParent));
    setIfDefined(facts, "ackElapsedMinutes", ackEscEv.payload.elapsedMinutes);
  }

  const laharEv = findLatestByType(events, "lahar.detected");
  if (laharEv) {
    setIfDefined(facts, "laharModelName", laharEv.payload.modelName);
    if (Array.isArray(laharEv.payload.rivers)) {
      setIfDefined(facts, "laharRiversLabel", laharEv.payload.rivers.map(String).join(" & "));
    }
    setIfDefined(facts, "laharBufferUpstream", laharEv.payload.bufferUpstreamMeters);
    setIfDefined(facts, "laharBufferDownstream", laharEv.payload.bufferDownstreamMeters);
    setIfDefined(facts, "laharAreaKm2", laharEv.payload.hazardAreaKm2);
    setIfDefined(facts, "laharReachKm", laharEv.payload.activeReachKm);
    setIfDefined(facts, "laharKabupaten", laharEv.payload.kabupaten);
  }

  const asesmenEv = findLatestByType(events, "asesmen.submitted");
  if (asesmenEv) {
    setIfDefined(facts, "asesmenKabupaten", asesmenEv.payload.kabupaten);
    if (Array.isArray(asesmenEv.payload.sectionsCompleted)) {
      setIfDefined(facts, "asesmenSectionCount", asesmenEv.payload.sectionsCompleted.length);
    }
    if (Array.isArray(asesmenEv.payload.reportChain)) {
      setIfDefined(facts, "asesmenRouteCount", asesmenEv.payload.reportChain.length);
    }
    setIfDefined(facts, "asesmenHazardType", asesmenEv.payload.hazardType);
  }

  const slemanEv = findLatestByType(events, "impact.computed");
  const bantulEv = findLatestByType(events, "impact.area_added");
  const slemanBlock = parseImpactBlock(slemanEv, ["Sleman"]);
  const bantulBlock = parseImpactBlock(bantulEv, ["Bantul"]);

  if (slemanBlock) {
    setIfDefined(facts, "slemanKalurahanCount", slemanBlock.kalurahanCount);
    setIfDefined(facts, "slemanAffected", slemanBlock.affectedPeople);
    setIfDefined(facts, "slemanAffectedLow", slemanBlock.affectedLow);
    setIfDefined(facts, "slemanAffectedHigh", slemanBlock.affectedHigh);
    setIfDefined(facts, "slemanDisplaced", slemanBlock.displacedPeople);
    setIfDefined(facts, "slemanDisplacedLow", slemanBlock.displacedLow);
    setIfDefined(facts, "slemanDisplacedHigh", slemanBlock.displacedHigh);
    setIfDefined(facts, "slemanInjured", slemanBlock.injuredPeople);
    setIfDefined(facts, "slemanAreaKm2", slemanBlock.areaKm2);
    setIfDefined(facts, "slemanVulnerableTotal", slemanBlock.vulnerableTotal);
  }

  if (bantulBlock) {
    setIfDefined(facts, "bantulKalurahanCount", bantulBlock.kalurahanCount);
    setIfDefined(facts, "bantulAffected", bantulBlock.affectedPeople);
    setIfDefined(facts, "bantulDisplaced", bantulBlock.displacedPeople);
    setIfDefined(facts, "bantulAreaKm2", bantulBlock.areaKm2);
  }

  if (slemanBlock && bantulBlock) {
    const kabSet = new Set([...slemanBlock.kabupatenList, ...bantulBlock.kabupatenList]);
    setIfDefined(facts, "combinedKabupatenCount", kabSet.size);
    setIfDefined(facts, "combinedKalurahanCount", slemanBlock.kalurahanCount + bantulBlock.kalurahanCount);
    setIfDefined(facts, "combinedAffected", slemanBlock.affectedPeople + bantulBlock.affectedPeople);
    setIfDefined(facts, "combinedDisplaced", slemanBlock.displacedPeople + bantulBlock.displacedPeople);
    setIfDefined(facts, "combinedAreaKm2", Number((slemanBlock.areaKm2 + bantulBlock.areaKm2).toFixed(2)));
  } else if (slemanBlock) {
    setIfDefined(facts, "combinedKabupatenCount", slemanBlock.kabupatenList.length);
    setIfDefined(facts, "combinedKalurahanCount", slemanBlock.kalurahanCount);
    setIfDefined(facts, "combinedAffected", slemanBlock.affectedPeople);
    setIfDefined(facts, "combinedDisplaced", slemanBlock.displacedPeople);
    setIfDefined(facts, "combinedAreaKm2", slemanBlock.areaKm2);
  }

  const needsEv = findLatestByType(events, "needs.computed");
  if (needsEv) {
    setIfDefined(facts, "needsPosyanCount", needsEv.payload.posyanNeeded);
    setIfDefined(facts, "needsRelawanTotal", needsEv.payload.totalKompetensiRelawan);
    setIfDefined(facts, "needsMedisTotal", needsEv.payload.tenagaMedisTotal);
    setIfDefined(facts, "needsWaterLiters", needsEv.payload.waterLitersPerDay);
    setIfDefined(facts, "needsShelterSqm", needsEv.payload.shelterSqm);
    setIfDefined(facts, "needsLatrines", needsEv.payload.latrinesNeeded);
    setIfDefined(facts, "needsUnknownUnits", needsEv.payload.unknownUnitCount);
  }

  const kelasCEv = findLatestByType(events, "kelas.approved");
  const poskorEv = findLatestByType(events, "poskor.drafted");
  if (kelasCEv) {
    setIfDefined(facts, "kelasCName", kelasCEv.payload.kelas);
    setIfDefined(facts, "kelasCSkala", kelasCEv.payload.skala);
    if (typeof kelasCEv.payload.rasioCukupDaerah === "number") {
      setIfDefined(facts, "kelasCRasioDaerahPct", Math.round(kelasCEv.payload.rasioCukupDaerah * 100));
    }
    setIfDefined(facts, "kelasCApprover", kelasCEv.payload.approverRole);
    setIfDefined(facts, "kelasCPoskorType", poskorEv?.payload.poskorType ?? "Poskorda");
  }

  // QRD Bab 11 (pemicu kelas.approved) & QRD Bab 20 (pemicu quake.detected)
  const qrdEvents = events.filter((e) => e.type === "qrd.run");
  const qrdKelasEv = qrdEvents.find((e) => e.payload.trigger === "kelas.approved") ?? qrdEvents[0];
  if (qrdKelasEv) {
    if (Array.isArray(qrdKelasEv.payload.selectedUnits)) {
      setIfDefined(facts, "qrdUnitCount", qrdKelasEv.payload.selectedUnits.length);
    }
    setIfDefined(facts, "qrdElapsedMs", qrdKelasEv.payload.elapsedMs);
    setIfDefined(facts, "qrdTrigger", qrdKelasEv.payload.trigger);
  }

  const hoaxEv = findLatestByType(events, "hoax.detected");
  const klarifEv = findLatestByType(events, "klarifikasi.drafted");
  if (hoaxEv) {
    setIfDefined(facts, "hoaxTitle", hoaxEv.payload.rumorTitle);
    setIfDefined(facts, "hoaxChannel", hoaxEv.payload.channel);
    setIfDefined(facts, "hoaxFactStatus", hoaxEv.payload.factStatus);
    setIfDefined(facts, "hoaxUnit", klarifEv?.payload.unit ?? "Data-Informasi Poskorda Sleman");
  }

  const kelasBEv = findLatestByType(events, "kelas_b.approved");
  if (kelasBEv) {
    setIfDefined(facts, "kelasBName", kelasBEv.payload.kelas);
    setIfDefined(facts, "kelasBSkala", kelasBEv.payload.skala);
    setIfDefined(facts, "kelasBKabupatenCount", kelasBEv.payload.kabupatenCount ?? 2);
    if (typeof kelasBEv.payload.rasioCukupDaerah === "number") {
      setIfDefined(facts, "kelasBRasioDaerahPct", Math.round(kelasBEv.payload.rasioCukupDaerah * 100));
    }
    if (typeof kelasBEv.payload.rasioCukupWilayah === "number") {
      setIfDefined(facts, "kelasBRasioWilayahPct", Math.round(kelasBEv.payload.rasioCukupWilayah * 100));
    }
    setIfDefined(facts, "kelasBApprover", kelasBEv.payload.approverRole);
  }

  const crossRelawanEv = findLatestByType(events, "relawan.cross_district_requested");
  if (crossRelawanEv) {
    if (Array.isArray(crossRelawanEv.payload.supportingUnits)) {
      setIfDefined(facts, "supportingUnitsCount", crossRelawanEv.payload.supportingUnits.length);
    }
    if (Array.isArray(crossRelawanEv.payload.targetKabupaten)) {
      setIfDefined(facts, "targetKabupatenCount", crossRelawanEv.payload.targetKabupaten.length);
    }
  }

  const donasiEv = findLatestByType(events, "donasi.received");
  if (donasiEv) {
    setIfDefined(facts, "lazismuRekening", donasiEv.payload.rekeningFiktif);
    setIfDefined(facts, "lazismuCashIdr", donasiEv.payload.cashIdr);
    setIfDefined(facts, "lazismuNaturaPackages", donasiEv.payload.naturaPackages);
    setIfDefined(facts, "lazismuAuditLppk", donasiEv.payload.auditLppkStatus);
  }

  const fbEv = findLatestByType(events, "umpanbalik.received");
  if (fbEv) {
    setIfDefined(facts, "mealPosyan", fbEv.payload.posyan);
    setIfDefined(facts, "mealTopic", fbEv.payload.topic);
    setIfDefined(facts, "mealFikihRef", fbEv.payload.fikihRef);
  }

  const sitrepEv = findLatestByType(events, "sitrep.drafted");
  if (sitrepEv) {
    setIfDefined(facts, "sitrepNumber", sitrepEv.payload.sitrepNumber);
    if (Array.isArray(sitrepEv.payload.sections)) {
      setIfDefined(facts, "sitrepSectionCount", sitrepEv.payload.sections.length);
    }
    setIfDefined(facts, "sitrepWaMaxChars", sitrepEv.payload.waMaxChars);
  }

  const quakeEv = findLatestByType(events, "quake.detected");
  const radioEv = findLatestByType(events, "radio.script_generated");
  const qrdQuakeEv = qrdEvents.find((e) => e.payload.trigger === "quake.detected");
  if (quakeEv) {
    setIfDefined(facts, "quakeMagnitude", quakeEv.payload.magnitude);
    setIfDefined(facts, "quakeDepthKm", quakeEv.payload.depthKm);
    setIfDefined(facts, "quakeCommsStatus", quakeEv.payload.commsStatus);
    setIfDefined(facts, "qrdQuakeElapsedMs", qrdQuakeEv?.payload.elapsedMs ?? 95);
    setIfDefined(facts, "radioChannel", radioEv?.payload.channel);
  }

  const currentMinutes = hhmmToMinutes(isoToHhmm(state.currentTime));
  const targetMinutes = hhmmToMinutes(spec.targetTime);
  const done = missing.length === 0 && currentMinutes >= targetMinutes;

  return {
    bab: spec.bab,
    title: spec.title,
    targetTime: spec.targetTime,
    worldTime: state.currentTime,
    facts,
    done,
    missing,
  };
}

export async function isChapterDone(db: MdisDb, bab: number): Promise<boolean> {
  const result = await getChapterFacts(db, bab);
  return result.done;
}

export interface WorldImpactFactsBlock {
  available: boolean;
  kabupatenList: string[];
  kalurahanList: string[];
  kalurahanCount: number;
  affectedPeople: number;
  affectedLow: number;
  affectedHigh: number;
  displacedPeople: number;
  displacedLow: number;
  displacedHigh: number;
  injuredPeople: number;
  householdsAffected: number;
  childrenCount: number;
  vulnerableTotal: number;
  areaKm2: number;
}

export interface WorldOperationalFacts {
  seed: number;
  worldTime: string;
  hhmm: string;
  lastBeat: string;
  fingerprint: string;
  totalEvents: number;
  slemanImpact: WorldImpactFactsBlock | null;
  bantulImpact: WorldImpactFactsBlock | null;
  combinedImpact: WorldImpactFactsBlock | null;
  activeResponseClass: "PANTAU" | "C" | "B" | "A";
  rasioCukupDaerah: number | null;
  rasioCukupWilayah: number | null;
  needs: {
    available: boolean;
    posyanNeeded: number;
    totalKompetensiRelawan: number;
    tenagaMedisTotal: number;
    waterLitersPerDay: number;
    shelterSqm: number;
    latrinesNeeded: number;
    unknownUnitCount: number;
    unknownWarning: string;
  } | null;
  lazismu: {
    available: boolean;
    rekeningFiktif: string;
    donasiCashIdr: number;
    donasiNaturaPackages: number;
    auditLppkStatus: string;
  } | null;
  hoax: {
    detected: boolean;
    rumorTitle: string;
    channel: string;
    verificationRef: string;
    draftBody: string;
  } | null;
  feedback: {
    received: boolean;
    posyan: string;
    category: string;
    topic: string;
    fikihRef: string;
  } | null;
  sitrep: {
    drafted: boolean;
    sitrepNumber: number;
    sections: string[];
  } | null;
  quake: {
    detected: boolean;
    magnitude: number;
    depthKm: number;
    epicenterLabel: string;
    commsStatus: string;
    radioScript: string;
  } | null;
  orgUnitsCount: number;
  aumAssetsCount: number;
  unknownCapacityCount: number;
  dataStatus: "SIMULASI";
}

function parseImpactBlock(
  ev: ParsedWorldEvent | undefined,
  defaultKab: string[]
): WorldImpactFactsBlock | null {
  if (!ev) return null;
  const p = ev.payload;
  const kabList = Array.isArray(p.kabupatenList)
    ? p.kabupatenList.map(String)
    : defaultKab;
  const kalList = Array.isArray(p.kalurahanList)
    ? p.kalurahanList.map(String)
    : [];
  return {
    available: true,
    kabupatenList: kabList,
    kalurahanList: kalList,
    kalurahanCount: Number(p.kalurahanCount ?? kalList.length),
    affectedPeople: Number(p.affectedPeople ?? 0),
    affectedLow: Number(p.affectedLow ?? 0),
    affectedHigh: Number(p.affectedHigh ?? 0),
    displacedPeople: Number(p.displacedPeople ?? 0),
    displacedLow: Number(p.displacedLow ?? 0),
    displacedHigh: Number(p.displacedHigh ?? 0),
    injuredPeople: Number(p.injuredPeople ?? 0),
    householdsAffected: Number(p.householdsAffected ?? 0),
    childrenCount: Number(p.childrenCount ?? 0),
    vulnerableTotal: Number(p.vulnerableTotal ?? 0),
    areaKm2: Number(p.areaKm2 ?? 0),
  };
}

export async function getWorldOperationalFacts(
  db: MdisDb
): Promise<WorldOperationalFacts> {
  const [state, fp, events, orgs, assets] = await Promise.all([
    getWorldState(db),
    computeFingerprint(db),
    loadParsedEvents(db),
    db.select({ capacityStatus: orgUnits.capacityStatus }).from(orgUnits),
    db.select({ capacityStatus: aumAssets.capacityStatus }).from(aumAssets),
  ]);

  const slemanEv = findLatestByType(events, "impact.computed");
  const bantulEv = findLatestByType(events, "impact.area_added");
  const slemanImpact = parseImpactBlock(slemanEv, ["Sleman"]);
  const bantulImpact = parseImpactBlock(bantulEv, ["Bantul"]);

  let combinedImpact: WorldImpactFactsBlock | null = null;
  if (slemanImpact && bantulImpact) {
    const kabSet = new Set<string>([
      ...slemanImpact.kabupatenList,
      ...bantulImpact.kabupatenList,
    ]);
    const kalSet = new Set<string>([
      ...slemanImpact.kalurahanList,
      ...bantulImpact.kalurahanList,
    ]);
    combinedImpact = {
      available: true,
      kabupatenList: Array.from(kabSet),
      kalurahanList: Array.from(kalSet),
      kalurahanCount: slemanImpact.kalurahanCount + bantulImpact.kalurahanCount,
      affectedPeople: slemanImpact.affectedPeople + bantulImpact.affectedPeople,
      affectedLow: slemanImpact.affectedLow + bantulImpact.affectedLow,
      affectedHigh: slemanImpact.affectedHigh + bantulImpact.affectedHigh,
      displacedPeople:
        slemanImpact.displacedPeople + bantulImpact.displacedPeople,
      displacedLow: slemanImpact.displacedLow + bantulImpact.displacedLow,
      displacedHigh: slemanImpact.displacedHigh + bantulImpact.displacedHigh,
      injuredPeople: slemanImpact.injuredPeople + bantulImpact.injuredPeople,
      householdsAffected:
        slemanImpact.householdsAffected + bantulImpact.householdsAffected,
      childrenCount: slemanImpact.childrenCount + bantulImpact.childrenCount,
      vulnerableTotal:
        slemanImpact.vulnerableTotal + bantulImpact.vulnerableTotal,
      areaKm2: Number((slemanImpact.areaKm2 + bantulImpact.areaKm2).toFixed(2)),
    };
  } else if (slemanImpact) {
    combinedImpact = { ...slemanImpact };
  } else if (bantulImpact) {
    combinedImpact = { ...bantulImpact };
  }

  const kelasBEv = findLatestByType(events, "kelas_b.approved");
  const kelasCEv = findLatestByType(events, "kelas.approved");
  const kelasReeval = findLatestByType(events, "kelas.reevaluated");
  const kelasProposed = findLatestByType(events, "kelas.proposed");

  let activeResponseClass: "PANTAU" | "C" | "B" | "A" = "PANTAU";
  let rasioCukupDaerah: number | null = null;
  let rasioCukupWilayah: number | null = null;

  if (kelasBEv) {
    activeResponseClass = "B";
    rasioCukupDaerah = Number(kelasBEv.payload.rasioCukupDaerah ?? 0.75);
    rasioCukupWilayah = Number(kelasBEv.payload.rasioCukupWilayah ?? 1);
  } else if (kelasCEv) {
    activeResponseClass = "C";
    rasioCukupDaerah = Number(kelasCEv.payload.rasioCukupDaerah ?? 0.93);
    rasioCukupWilayah = Number(kelasCEv.payload.rasioCukupWilayah ?? 1);
  } else if (kelasReeval) {
    rasioCukupDaerah = Number(kelasReeval.payload.rasioCukupDaerah ?? 0.75);
    rasioCukupWilayah = Number(kelasReeval.payload.rasioCukupWilayah ?? 1);
  } else if (kelasProposed) {
    rasioCukupDaerah = Number(kelasProposed.payload.rasioCukupDaerah ?? 0.93);
    rasioCukupWilayah = Number(kelasProposed.payload.rasioCukupWilayah ?? 1);
  }

  const needsEv = findLatestByType(events, "needs.computed");
  const needs = needsEv
    ? {
        available: true,
        posyanNeeded: Number(needsEv.payload.posyanNeeded ?? 0),
        totalKompetensiRelawan: Number(
          needsEv.payload.totalKompetensiRelawan ?? 0
        ),
        tenagaMedisTotal: Number(needsEv.payload.tenagaMedisTotal ?? 0),
        waterLitersPerDay: Number(needsEv.payload.waterLitersPerDay ?? 0),
        shelterSqm: Number(needsEv.payload.shelterSqm ?? 0),
        latrinesNeeded: Number(needsEv.payload.latrinesNeeded ?? 0),
        unknownUnitCount: Number(needsEv.payload.unknownUnitCount ?? 0),
        unknownWarning: String(needsEv.payload.unknownWarning ?? ""),
      }
    : null;

  const donasiEv = findLatestByType(events, "donasi.received");
  const lazismu = donasiEv
    ? {
        available: true,
        rekeningFiktif: String(
          donasiEv.payload.rekeningFiktif ??
            "BSI 7000-0000-2026 (SIMULASI Lazismu DIY)"
        ),
        donasiCashIdr: Number(donasiEv.payload.cashIdr ?? 0),
        donasiNaturaPackages: Number(donasiEv.payload.naturaPackages ?? 0),
        auditLppkStatus: String(donasiEv.payload.auditLppkStatus ?? "Belum"),
      }
    : null;

  const hoaxEv = findLatestByType(events, "hoax.detected");
  const klarifEv = findLatestByType(events, "klarifikasi.drafted");
  const hoax = hoaxEv
    ? {
        detected: true,
        rumorTitle: String(hoaxEv.payload.rumorTitle ?? ""),
        channel: String(hoaxEv.payload.channel ?? "Grup percakapan warga (SIMULASI)"),
        verificationRef: String(hoaxEv.payload.verificationRef ?? ""),
        draftBody: String(
          klarifEv?.payload.draftBody ??
            "KLARIFIKASI SIMULASI: Informasi erupsi besar tidak benar. Ikuti status resmi PVMBG/BMKG dan kanal resmi Poskor MDMC."
        ),
      }
    : null;

  const fbEv = findLatestByType(events, "umpanbalik.received");
  const feedback = fbEv
    ? {
        received: true,
        posyan: String(fbEv.payload.posyan ?? "Posyan SD Muhammadiyah Cangkringan"),
        category: String(fbEv.payload.category ?? "keluhan"),
        topic: String(fbEv.payload.topic ?? ""),
        fikihRef: String(fbEv.payload.fikihRef ?? "FIKIH-RENTAN"),
      }
    : null;

  const sitrepEv = findLatestByType(events, "sitrep.drafted");
  const sitrep = sitrepEv
    ? {
        drafted: true,
        sitrepNumber: Number(sitrepEv.payload.sitrepNumber ?? 1),
        sections: Array.isArray(sitrepEv.payload.sections)
          ? sitrepEv.payload.sections.map(String)
          : ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"],
      }
    : null;

  const quakeEv = findLatestByType(events, "quake.detected");
  const radioEv = findLatestByType(events, "radio.script_generated");
  const quake = quakeEv
    ? {
        detected: true,
        magnitude: Number(quakeEv.payload.magnitude ?? 5.9),
        depthKm: Number(quakeEv.payload.depthKm ?? 18),
        epicenterLabel:
          typeof quakeEv.payload.epicenter === "object" &&
          quakeEv.payload.epicenter !== null
            ? String(
                (quakeEv.payload.epicenter as Record<string, unknown>).label ??
                  "Barat Daya Bantul (SIMULASI)"
              )
            : "Barat Daya Bantul (SIMULASI)",
        commsStatus: String(quakeEv.payload.commsStatus ?? "sinyal_putus"),
        radioScript: String(radioEv?.payload.script ?? ""),
      }
    : null;

  return {
    seed: state.seed,
    worldTime: state.currentTime,
    hhmm: isoToHhmm(state.currentTime),
    lastBeat: state.lastBeat,
    fingerprint: fp.fingerprint,
    totalEvents: events.length,
    slemanImpact,
    bantulImpact,
    combinedImpact,
    activeResponseClass,
    rasioCukupDaerah,
    rasioCukupWilayah,
    needs,
    lazismu,
    hoax,
    feedback,
    sitrep,
    quake,
    orgUnitsCount: orgs.length,
    aumAssetsCount: assets.length,
    unknownCapacityCount:
      orgs.filter((o) => o.capacityStatus === "unknown").length +
      assets.filter((a) => a.capacityStatus === "unknown").length,
    dataStatus: "SIMULASI",
  };
}

export async function getTourSummary(db: MdisDb): Promise<TourSummaryResult> {
  const state = await getWorldState(db);
  const fp = await computeFingerprint(db);
  const events = await loadParsedEvents(db);
  const orgs = await db.select({ capacityStatus: orgUnits.capacityStatus }).from(orgUnits);
  const assets = await db.select({ capacityStatus: aumAssets.capacityStatus }).from(aumAssets);

  const eventTypesPresent = new Set(events.map((e) => e.type));
  const currentMinutes = hhmmToMinutes(isoToHhmm(state.currentTime));
  const chaptersCompleted = TOUR_CHAPTER_SPECS.filter(
    (spec) =>
      currentMinutes >= hhmmToMinutes(spec.targetTime) &&
      spec.requiredEventTypes.every((t) => eventTypesPresent.has(t))
  ).length;

  const highlights: Record<string, string | number | boolean | string[]> = {};

  const slemanImpact = findLatestByType(events, "impact.computed");
  if (slemanImpact) {
    highlights.slemanAffected = Number(slemanImpact.payload.affectedPeople);
    highlights.slemanDisplaced = Number(slemanImpact.payload.displacedPeople);
    highlights.slemanKalurahanCount = Number(slemanImpact.payload.kalurahanCount);
    highlights.slemanAreaKm2 = Number(slemanImpact.payload.areaKm2);
  }

  const bantulImpact = findLatestByType(events, "impact.area_added");
  if (bantulImpact) {
    highlights.bantulAffected = Number(bantulImpact.payload.affectedPeople);
    highlights.bantulDisplaced = Number(bantulImpact.payload.displacedPeople);
    highlights.bantulKalurahanCount = Number(bantulImpact.payload.kalurahanCount);
    highlights.bantulAreaKm2 = Number(bantulImpact.payload.areaKm2);
  }

  if (slemanImpact && bantulImpact) {
    highlights.combinedAffected =
      Number(slemanImpact.payload.affectedPeople) +
      Number(bantulImpact.payload.affectedPeople);
    highlights.combinedDisplaced =
      Number(slemanImpact.payload.displacedPeople) +
      Number(bantulImpact.payload.displacedPeople);
    highlights.combinedKalurahanCount =
      Number(slemanImpact.payload.kalurahanCount) +
      Number(bantulImpact.payload.kalurahanCount);
    highlights.combinedAreaKm2 = Number(
      (
        Number(slemanImpact.payload.areaKm2) +
        Number(bantulImpact.payload.areaKm2)
      ).toFixed(2)
    );
    highlights.combinedKabupatenCount = 2;
  } else if (slemanImpact) {
    highlights.combinedAffected = Number(slemanImpact.payload.affectedPeople);
    highlights.combinedDisplaced = Number(slemanImpact.payload.displacedPeople);
    highlights.combinedKalurahanCount = Number(slemanImpact.payload.kalurahanCount);
    highlights.combinedAreaKm2 = Number(slemanImpact.payload.areaKm2);
    highlights.combinedKabupatenCount = 1;
  }

  const needsEv = findLatestByType(events, "needs.computed");
  if (needsEv) {
    highlights.posyanNeeded = Number(needsEv.payload.posyanNeeded);
    highlights.totalKompetensiRelawan = Number(needsEv.payload.totalKompetensiRelawan);
    highlights.waterLitersPerDay = Number(needsEv.payload.waterLitersPerDay);
  }

  const kelasB = findLatestByType(events, "kelas_b.approved");
  const kelasC = findLatestByType(events, "kelas.approved");
  if (kelasB) {
    highlights.activeResponseClass = "B";
    highlights.rasioCukupDaerahPct = Math.round(Number(kelasB.payload.rasioCukupDaerah ?? 0.75) * 100);
    highlights.rasioCukupWilayahPct = Math.round(Number(kelasB.payload.rasioCukupWilayah ?? 1) * 100);
  } else if (kelasC) {
    highlights.activeResponseClass = "C";
    highlights.rasioCukupDaerahPct = Math.round(Number(kelasC.payload.rasioCukupDaerah ?? 0.93) * 100);
    highlights.rasioCukupWilayahPct = Math.round(Number(kelasC.payload.rasioCukupWilayah ?? 1) * 100);
  }

  const donasi = findLatestByType(events, "donasi.received");
  if (donasi) {
    highlights.donasiCashIdr = Number(donasi.payload.cashIdr);
    highlights.donasiNaturaPackages = Number(donasi.payload.naturaPackages);
    highlights.lazismuRekening = String(donasi.payload.rekeningFiktif ?? "");
    highlights.lazismuAuditLppk = String(donasi.payload.auditLppkStatus ?? "Belum");
  }

  const sitrep = findLatestByType(events, "sitrep.drafted");
  if (sitrep) {
    highlights.sitrepNumber = Number(sitrep.payload.sitrepNumber ?? 1);
  }

  const quake = findLatestByType(events, "quake.detected");
  if (quake) {
    highlights.nightQuakeMagnitude = Number(quake.payload.magnitude);
    highlights.nightQuakeComms = String(quake.payload.commsStatus ?? "sinyal_putus");
  }

  return {
    seed: state.seed,
    worldTime: state.currentTime,
    lastBeat: state.lastBeat,
    fingerprint: fp.fingerprint,
    totalEvents: events.length,
    chaptersCompleted,
    totalChapters: TOUR_CHAPTER_SPECS.length,
    orgUnitsCount: orgs.length,
    aumAssetsCount: assets.length,
    unknownCapacityCount:
      orgs.filter((o) => o.capacityStatus === "unknown").length +
      assets.filter((a) => a.capacityStatus === "unknown").length,
    highlights,
    dataStatus: "SIMULASI",
  };
}
