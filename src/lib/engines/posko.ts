import { createHash } from "node:crypto";
import * as turf from "@turf/turf";
import type {
  Feature,
  LineString,
  MultiLineString,
  MultiPolygon,
  Polygon,
} from "geojson";
import { asc, desc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import {
  auditLogs,
  aumAssets,
  commandPosts,
  fictionalPersonnel,
  orgUnits,
  volunteerAssignments,
  worldState,
  type AumAssetRow,
  type CommandPostRow,
} from "@/db/schema";
import { ROLE_MAP, isValidRoleId } from "@/lib/auth/roles";
import {
  computeScenarioLahar,
  computeScenarioOpakFlood,
} from "@/lib/world/scenario";
import { WORLD_START_ISO, hhmmToMinutes, isoToHhmm } from "@/lib/time";

export const POSYAN_MAX_KALURAHAN = 2 as const;
export const PSYCHOSOCIAL_MIN = 8 as const;
export const PSYCHOSOCIAL_MAX = 20 as const;
export const SURAT_TUGAS_TEMPLATE_NUMBER = "000/TGS/III.0/H/2026" as const;

export type CommandPostType = "poskorwil" | "poskorda" | "posyan";
export type VolunteerStatus = "siaga" | "draf_tugas" | "bertugas";

export interface ActiveHazardPolygon {
  id: string;
  label: string;
  hazardType: "lahar_dingin" | "banjir";
  kabupaten: string;
  polygon: Feature<Polygon | MultiPolygon>;
}

export interface PointHazardSafety {
  safeFromHazard: boolean;
  insideHazards: string[];
  distanceToHazardKm: number;
}

export interface AssetSafetyEvaluation {
  assetId: string;
  code: string;
  name: string;
  category: string;
  kabupaten: string;
  kapanewon: string;
  kalurahan: string;
  lat: number;
  lng: number;
  capacityStatus: "known" | "unknown";
  safeFromHazard: boolean;
  insideHazards: string[];
  distanceToHazardKm: number;
}

export interface CommandPostStructureSlot {
  role: string;
  unit: string;
  reference: string;
  responsibility: string;
}

export interface CommandPostDto {
  id: string;
  postType: CommandPostType;
  name: string;
  kelas: string;
  assetId: string;
  assetName: string;
  kabupaten: string;
  kapanewon: string;
  kalurahan: string;
  lat: number;
  lng: number;
  safeFromHazard: boolean;
  distanceToHazardKm: number;
  servedKalurahan: string[];
  psychosocialTeamSize: number | null;
  dapurUmumTeams: number;
  structure: CommandPostStructureSlot[];
  skNumber: string | null;
  ruleRef: string;
  actorRole: string;
  openedAtWorldTime: string;
  status: string;
  source: "user" | "world";
  dataStatus: "SIMULASI";
}

export interface VolunteerRequirementStatus {
  personnelId: string;
  name: string;
  jenisKelamin: string;
  roleType: string;
  orgUnitId: string;
  orgUnitName: string;
  orgType: string;
  kabupaten: string;
  competencies: string[];
  phoneFiktif: string;
  poskoId: string | null;
  poskoName: string | null;
  suratTugasNumber: string | null;
  suratTugasIssued: boolean;
  healthChecked: boolean;
  oriented: boolean;
  allThreeMet: boolean;
  missingRequirements: string[];
  status: VolunteerStatus;
  dataStatus: "SIMULASI";
}

export interface OrtomCrossDistrictSummary {
  unitId: string;
  code: string;
  name: string;
  orgType: string;
  kabupaten: string;
  capacityStatus: "known" | "unknown";
  personnelTotal: number;
  bertugasCount: number;
}

export interface PoskoSnapshotResult {
  worldTime: string;
  hhmm: string;
  seed: number;
  activeHazardLabels: string[];
  poskorList: CommandPostDto[];
  posyanList: CommandPostDto[];
  assetEvaluations: AssetSafetyEvaluation[];
  recommendedPoskordaAsset: AssetSafetyEvaluation | null;
  recommendedPoskorwilAsset: AssetSafetyEvaluation | null;
  volunteers: VolunteerRequirementStatus[];
  crossDistrictOrtomSummary: OrtomCrossDistrictSummary[];
  stats: {
    totalPoskor: number;
    totalPosyan: number;
    totalVolunteers: number;
    volunteersBertugas: number;
    volunteersReadyAllThree: number;
    safeAssetsCount: number;
    unsafeAssetsCount: number;
  };
  internalLabel: "Internal MDMC (usulan)";
  dataStatus: "SIMULASI";
}

export type OpenPostResult =
  | {
      ok: true;
      httpStatus: 201;
      post: CommandPostDto;
    }
  | {
      ok: false;
      httpStatus: 403 | 404 | 422;
      code:
        | "FORBIDDEN"
        | "NOT_FOUND"
        | "INVALID_INPUT"
        | "HAZARD_ZONE_VIOLATION"
        | "POSYAN_MAX_KALURAHAN_EXCEEDED"
        | "PSYCHOSOCIAL_TEAM_OUT_OF_RANGE";
      error: string;
      recommendedSafeAssetId?: string;
      recommendedSafeAssetName?: string;
    };

export type UpdateVolunteerResult =
  | {
      ok: true;
      httpStatus: 200;
      volunteer: VolunteerRequirementStatus;
    }
  | {
      ok: false;
      httpStatus: 403 | 404 | 422;
      code:
        | "FORBIDDEN"
        | "NOT_FOUND"
        | "VOLUNTEER_PREREQUISITES_INCOMPLETE";
      error: string;
      missingRequirements?: string[];
    };

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computePsychosocialTeamSize(childrenCount: number): number {
  const safeCount = Math.max(0, Math.floor(childrenCount));
  const raw = Math.ceil(safeCount / 50);
  return Math.max(PSYCHOSOCIAL_MIN, Math.min(PSYCHOSOCIAL_MAX, raw));
}

export function buildCommandPostStructure(
  postType: CommandPostType
): CommandPostStructureSlot[] {
  if (postType === "poskorwil") {
    return [
      {
        role: "Ketua Poskorwil (Komandan Operasi Wilayah)",
        unit: "MDMC PWM DIY (atas persetujuan Ketua PWM DIY)",
        reference: "PDB2019 hlm. 16",
        responsibility:
          "Memimpin koordinasi respons skala Wilayah (Kelas B) lintas kabupaten dan menjadi penghubung koordinasi asistensi dengan MDMC PP.",
      },
      {
        role: "Divisi Perencanaan & Evaluasi",
        unit: "MDMC PWM DIY & Tim Kaji Cepat Wilayah",
        reference: "PDB2019 hlm. 16",
        responsibility:
          "Menyusun Rencana Operasi 36–72 jam, analisis kebutuhan 7 bencana, dan evaluasi kecukupan kapasitas lintas PDM.",
      },
      {
        role: "Divisi Operasi & Mobilisasi Lintas Daerah/Ortom",
        unit: "MDMC PWM DIY + 8 Ortom Wilayah + DMC RS PKU",
        reference: "PDB2019 hlm. 16; Qaidah Ortom Ps. 6",
        responsibility:
          "Mengendalikan pengerahan SAR, layanan medis rujukan RS PKU, serta relawan lintas PDM dan 8 Ortom (KOKAM, 'Aisyiyah, NA, IPM, IMM, HW, Tapak Suci).",
      },
      {
        role: "Divisi Logistik & Gudang Wilayah",
        unit: "MDMC PWM DIY & Lazismu PWM DIY",
        reference: "PDB2019 hlm. 16; SE PP 02/2013",
        responsibility:
          "Mengelola stok bantuan natura, armada distribusi ke Poskorda/Posyan, dan pencatatan serah terima yang terhubung ke MEAL.",
      },
      {
        role: "Divisi Data, Informasi, & Klarifikasi Publik",
        unit: "Pusdalops MDMC PWM DIY",
        reference: "PDB2019 hlm. 16 & hlm. 41",
        responsibility:
          "Menyusun SITREP harian A–L & versi WA (<= 1.500 karakter), mengelola verifikasi hoaks, dan protokol Mode Sinyal Putus (radio ORARI/RAPI).",
      },
      {
        role: "Divisi Keuangan & Administrasi",
        unit: "Sekretariat Poskorwil & Lazismu PWM DIY",
        reference: "PDB2019 hlm. 16; SE PP 02/2013",
        responsibility:
          "Menerbitkan draf SK Poskorwil, Surat Tugas relawan, pembukuan dana satu pintu Lazismu, dan kesiapan audit LPPK.",
      },
    ];
  }

  if (postType === "poskorda") {
    return [
      {
        role: "Koordinator Poskorda (Skala Daerah)",
        unit: "MDMC PDM setempat (atas persetujuan Ketua PDM)",
        reference: "PDB2019 hlm. 24",
        responsibility:
          "Mengendalikan operasi darurat skala Kabupaten/Kota (Kelas C) di lokasi AUM aman di luar zona bahaya.",
      },
      {
        role: "Unit Perencanaan & Kaji Cepat 3–12 Jam",
        unit: "Tim Kaji Cepat MDMC PDM",
        reference: "PDB2019 hlm. 12 & hlm. 24",
        responsibility:
          "Melaksanakan formulir asesmen I–X, memverifikasi laporan lapangan, dan melapor naik PDM -> PWM -> PP.",
      },
      {
        role: "Unit Operasi, SAR, & Rujukan Medis",
        unit: "Relawan MDMC PDM & Klinik/RS PKU Daerah",
        reference: "PDB2019 hlm. 24",
        responsibility:
          "Menjalankan evakuasi koridor bahaya, dukungan medis awal, serta supervisi pembukaan Posyan (maks 2 kalurahan/Posyan).",
      },
      {
        role: "Unit Logistik & Dapur Umum Daerah",
        unit: "Logistik MDMC PDM & Lazismu Daerah",
        reference: "PDB2019 hlm. 24",
        responsibility:
          "Menyalurkan pangan, air bersih (15 L/orang/hari), perlengkapan hunian, dan bahan dapur umum ke tiap Posyan.",
      },
      {
        role: "Unit Data-Informasi & Klarifikasi Hoaks",
        unit: "Operator MDMC PDM",
        reference: "PDB2019 hlm. 24",
        responsibility:
          "Memutakhirkan papan situasi daerah, klarifikasi isu hoaks lapangan, dan menyiapkan masukan SITREP.",
      },
      {
        role: "Unit Administrasi & Sumber Daya Relawan",
        unit: "Sekretariat Poskorda",
        reference: "PDB2019 hlm. 24 & hlm. 37",
        responsibility:
          "Menerbitkan Surat Tugas relawan (000/TGS/III.0/H/2026) serta memeriksa 3 syarat bertugas (Surat Tugas, cek kesehatan, orientasi).",
      },
    ];
  }

  // Posyan (PDB2019 hlm. 31–32 & hlm. 34)
  return [
    {
      role: "Koordinator Pos Pelayanan (Posyan)",
      unit: "MDMC PDM / PCM setempat",
      reference: "PDB2019 hlm. 31–32",
      responsibility:
        "Mengelola layanan langsung penyintas dengan batas tegas maksimal 2 kalurahan/desa per satu Posyan.",
    },
    {
      role: "Petugas Data-Informasi Posyan",
      unit: "Relawan Data-Info",
      reference: "PDB2019 hlm. 32",
      responsibility:
        "Mencatat data terpilah gender, usia, serta kelompok rentan (lansia, disabilitas, ibu hamil/menyusui, anak) per hari.",
    },
    {
      role: "Unit Layanan Logistik & Hunian",
      unit: "Relawan Logistik & WASH",
      reference: "PDB2019 hlm. 9 & hlm. 32",
      responsibility:
        "Mengelola pemenuhan 4 SPM termasuk air bersih 15 L/orang/hari, ruang hunian 3,5 m²/orang, dan jamban 1/20 orang.",
    },
    {
      role: "Unit Dapur Umum",
      unit: "Tim Dapur Umum (8 orang / 500 pengungsi)",
      reference: "PDB2019 hlm. 32",
      responsibility:
        "Menyediakan 3 porsi makanan bergizi per pengungsi per hari dengan perhatian khusus menu balita dan lansia.",
    },
    {
      role: "Unit Layanan Medis & Rujukan",
      unit: "Tim Medis RS PKU / Klinik Pratama Muhammadiyah",
      reference: "PDB2019 hlm. 32",
      responsibility:
        "Pelayanan kesehatan dasar di Posyan dan rujukan cepat ambulans ke RS PKU Muhammadiyah terdekat.",
    },
    {
      role: "Tim Psikososial (8–20 Relawan) & Umpan Balik Warga (MEAL)",
      unit: "Relawan Psikososial Terlatih ('Aisyiyah / NA / IMM / MDMC)",
      reference: "PDB2019 hlm. 32 & hlm. 34; Fikih Kebencanaan",
      responsibility:
        "Pendampingan psikososial anak & penyintas oleh 8–20 relawan bersyarat lengkap serta pencatatan keluhan/saran warga.",
    },
  ];
}

export function getActiveHazardPolygons(
  hhmm: string,
  seed = 2026
): ActiveHazardPolygon[] {
  const lahar = computeScenarioLahar(seed);
  const active: ActiveHazardPolygon[] = [
    {
      id: "hazard_lahar_sleman",
      label: "Zona Lahar Dingin Kali Gendol & Kali Boyong (mdis-lahar-0.1)",
      hazardType: "lahar_dingin",
      kabupaten: "Sleman",
      polygon: lahar.polygon,
    },
  ];

  const includeFlood =
    hhmm === "all" || hhmmToMinutes(hhmm) >= hhmmToMinutes("13:00");
  if (includeFlood) {
    const flood = computeScenarioOpakFlood(seed);
    active.push({
      id: "hazard_flood_opak",
      label: "Zona Banjir DAS Kali Opak & Kali Oyo (mdis-flood-opak-0.1)",
      hazardType: "banjir",
      kabupaten: "Bantul",
      polygon: flood.polygon,
    });
  }

  return active;
}

function minDistanceToPolygonBoundaryKm(
  lng: number,
  lat: number,
  polygon: Feature<Polygon | MultiPolygon>
): number {
  const pt = turf.point([lng, lat]);
  const boundary = turf.polygonToLine(polygon);
  const lines: Array<Feature<LineString | MultiLineString>> = [];

  if (boundary.type === "FeatureCollection") {
    for (const f of boundary.features) {
      lines.push(f);
    }
  } else {
    lines.push(boundary);
  }

  let best = Number.POSITIVE_INFINITY;
  for (const line of lines) {
    if (line.geometry.type === "LineString") {
      const d = turf.pointToLineDistance(pt, line as Feature<LineString>, {
        units: "kilometers",
      });
      if (d < best) best = d;
    } else if (line.geometry.type === "MultiLineString") {
      for (const coords of line.geometry.coordinates) {
        if (coords.length < 2) continue;
        const d = turf.pointToLineDistance(pt, turf.lineString(coords), {
          units: "kilometers",
        });
        if (d < best) best = d;
      }
    }
  }

  return Number.isFinite(best) ? round2(best) : 0;
}

export function evaluatePointHazardSafety(
  lat: number,
  lng: number,
  hazards: readonly ActiveHazardPolygon[]
): PointHazardSafety {
  const pt = turf.point([lng, lat]);
  const insideHazards: string[] = [];
  let minDist = Number.POSITIVE_INFINITY;

  for (const h of hazards) {
    if (turf.booleanPointInPolygon(pt, h.polygon)) {
      insideHazards.push(h.label);
      minDist = 0;
    } else {
      const dist = minDistanceToPolygonBoundaryKm(lng, lat, h.polygon);
      if (dist < minDist) {
        minDist = dist;
      }
    }
  }

  return {
    safeFromHazard: insideHazards.length === 0,
    insideHazards,
    distanceToHazardKm:
      insideHazards.length > 0
        ? 0
        : Number.isFinite(minDist)
          ? round2(minDist)
          : 0,
  };
}

export function selectSafePoskorAsset(
  assets: readonly AumAssetRow[],
  hazards: readonly ActiveHazardPolygon[],
  options: {
    postType: CommandPostType;
    preferredKabupaten?: string;
  }
): {
  selected: AumAssetRow | null;
  selectedEvaluation: AssetSafetyEvaluation | null;
  evaluations: AssetSafetyEvaluation[];
} {
  const evaluations: AssetSafetyEvaluation[] = assets.map((asset) => {
    const safety = evaluatePointHazardSafety(asset.lat, asset.lng, hazards);
    return {
      assetId: asset.id,
      code: asset.code,
      name: asset.name,
      category: asset.category,
      kabupaten: asset.kabupaten,
      kapanewon: asset.kapanewon,
      kalurahan: asset.kalurahan,
      lat: asset.lat,
      lng: asset.lng,
      capacityStatus: asset.capacityStatus === "known" ? "known" : "unknown",
      safeFromHazard: safety.safeFromHazard,
      insideHazards: safety.insideHazards,
      distanceToHazardKm: safety.distanceToHazardKm,
    };
  });

  const categoryRank: Record<CommandPostType, Record<string, number>> = {
    poskorwil: {
      gedung_dakwah: 1,
      universitas: 2,
      sekolah: 3,
      rs_pku: 4,
      masjid: 5,
      klinik: 6,
    },
    poskorda: {
      gedung_dakwah: 1,
      sekolah: 2,
      universitas: 3,
      masjid: 4,
      klinik: 5,
      rs_pku: 6,
    },
    posyan: {
      sekolah: 1,
      masjid: 2,
      klinik: 3,
      universitas: 4,
      gedung_dakwah: 5,
      rs_pku: 6,
    },
  };

  const safePairs = assets
    .map((asset, idx) => ({ asset, evalItem: evaluations[idx]! }))
    .filter((p) => p.evalItem.safeFromHazard);

  safePairs.sort((a, b) => {
    // Prioritas Poskorwil: PWM DIY (aum_gdm_pwm_diy / Kota Yogyakarta)
    if (options.postType === "poskorwil") {
      const aPwm = a.asset.orgUnitId === "pwm_diy" ? 0 : 1;
      const bPwm = b.asset.orgUnitId === "pwm_diy" ? 0 : 1;
      if (aPwm !== bPwm) return aPwm - bPwm;
    }

    if (options.preferredKabupaten) {
      const aKab = a.asset.kabupaten === options.preferredKabupaten ? 0 : 1;
      const bKab = b.asset.kabupaten === options.preferredKabupaten ? 0 : 1;
      if (aKab !== bKab) return aKab - bKab;
    }

    const aKnown = a.asset.capacityStatus === "known" ? 0 : 1;
    const bKnown = b.asset.capacityStatus === "known" ? 0 : 1;
    if (aKnown !== bKnown) return aKnown - bKnown;

    const aCat = categoryRank[options.postType][a.asset.category] ?? 99;
    const bCat = categoryRank[options.postType][b.asset.category] ?? 99;
    if (aCat !== bCat) return aCat - bCat;

    return a.asset.id.localeCompare(b.asset.id);
  });

  const winner = safePairs[0] ?? null;
  return {
    selected: winner?.asset ?? null,
    selectedEvaluation: winner?.evalItem ?? null,
    evaluations,
  };
}

async function getWorldMeta(
  db: MdisDb
): Promise<{ currentTime: string; hhmm: string; seed: number }> {
  const rows = await db
    .select({ currentTime: worldState.currentTime, seed: worldState.seed })
    .from(worldState)
    .where(eq(worldState.id, 1))
    .limit(1);
  const currentTime = rows[0]?.currentTime ?? WORLD_START_ISO;
  return {
    currentTime,
    hhmm: isoToHhmm(currentTime),
    seed: rows[0]?.seed ?? 2026,
  };
}

function rowToCommandPostDto(row: CommandPostRow): CommandPostDto {
  let servedKalurahan: string[] = [];
  let structure: CommandPostStructureSlot[] = [];
  try {
    servedKalurahan = JSON.parse(row.servedKalurahanJson) as string[];
  } catch {
    servedKalurahan = [];
  }
  try {
    structure = JSON.parse(row.structureJson) as CommandPostStructureSlot[];
  } catch {
    structure = buildCommandPostStructure(row.postType as CommandPostType);
  }
  return {
    id: row.id,
    postType: row.postType as CommandPostType,
    name: row.name,
    kelas: row.kelas,
    assetId: row.assetId,
    assetName: row.assetName,
    kabupaten: row.kabupaten,
    kapanewon: row.kapanewon,
    kalurahan: row.kalurahan,
    lat: row.lat,
    lng: row.lng,
    safeFromHazard: Boolean(row.safeFromHazard),
    distanceToHazardKm: row.distanceToHazardKm,
    servedKalurahan,
    psychosocialTeamSize: row.psychosocialTeamSize,
    dapurUmumTeams: row.dapurUmumTeams,
    structure,
    skNumber: row.skNumber,
    ruleRef: row.ruleRef,
    actorRole: row.actorRole,
    openedAtWorldTime: row.openedAtWorldTime,
    status: row.status,
    source: row.source === "world" ? "world" : "user",
    dataStatus: "SIMULASI",
  };
}

export async function openPoskor(
  db: MdisDb,
  input: {
    postType: "poskorwil" | "poskorda";
    kelas?: "C" | "B" | "A";
    name?: string;
    assetId?: string;
    preferredKabupaten?: string;
    customLocation?: {
      label: string;
      kabupaten: string;
      kapanewon: string;
      kalurahan: string;
      lat: number;
      lng: number;
    };
    actorRole: string;
  }
): Promise<OpenPostResult> {
  if (
    !isValidRoleId(input.actorRole) ||
    !ROLE_MAP[input.actorRole].permissions.includes("posko:manage")
  ) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${input.actorRole}' tidak memiliki izin 'posko:manage' untuk membentuk Poskor.`,
    };
  }

  const [world, assets, existingPosts] = await Promise.all([
    getWorldMeta(db),
    db.select().from(aumAssets).orderBy(asc(aumAssets.id)),
    db.select({ id: commandPosts.id }).from(commandPosts),
  ]);

  const hazards = getActiveHazardPolygons(world.hhmm, world.seed);
  const autoSelection = selectSafePoskorAsset(assets, hazards, {
    postType: input.postType,
    preferredKabupaten:
      input.preferredKabupaten ??
      (input.postType === "poskorda" ? "Sleman" : "Kota Yogyakarta"),
  });

  let loc: {
    assetId: string;
    assetName: string;
    kabupaten: string;
    kapanewon: string;
    kalurahan: string;
    lat: number;
    lng: number;
  };

  if (input.customLocation) {
    loc = {
      assetId: "custom_location",
      assetName: input.customLocation.label,
      kabupaten: input.customLocation.kabupaten,
      kapanewon: input.customLocation.kapanewon,
      kalurahan: input.customLocation.kalurahan,
      lat: input.customLocation.lat,
      lng: input.customLocation.lng,
    };
  } else if (input.assetId) {
    const found = assets.find((a) => a.id === input.assetId);
    if (!found) {
      return {
        ok: false,
        httpStatus: 404,
        code: "NOT_FOUND",
        error: `Aset AUM '${input.assetId}' tidak ditemukan.`,
      };
    }
    loc = {
      assetId: found.id,
      assetName: found.name,
      kabupaten: found.kabupaten,
      kapanewon: found.kapanewon,
      kalurahan: found.kalurahan,
      lat: found.lat,
      lng: found.lng,
    };
  } else if (autoSelection.selected) {
    loc = {
      assetId: autoSelection.selected.id,
      assetName: autoSelection.selected.name,
      kabupaten: autoSelection.selected.kabupaten,
      kapanewon: autoSelection.selected.kapanewon,
      kalurahan: autoSelection.selected.kalurahan,
      lat: autoSelection.selected.lat,
      lng: autoSelection.selected.lng,
    };
  } else {
    return {
      ok: false,
      httpStatus: 422,
      code: "HAZARD_ZONE_VIOLATION",
      error: "Tidak ada aset AUM aman di luar zona bahaya yang tersedia.",
    };
  }

  const safety = evaluatePointHazardSafety(loc.lat, loc.lng, hazards);
  if (!safety.safeFromHazard) {
    return {
      ok: false,
      httpStatus: 422,
      code: "HAZARD_ZONE_VIOLATION",
      error: `Lokasi '${loc.assetName}' berada di dalam poligon zona bahaya (${safety.insideHazards.join("; ")}). Sesuai PDB2019 hlm. 24, Poskor wajib ditempatkan pada aset AUM aman di luar zona bahaya.`,
      recommendedSafeAssetId: autoSelection.selected?.id,
      recommendedSafeAssetName: autoSelection.selected?.name,
    };
  }

  const kelas = input.kelas ?? (input.postType === "poskorwil" ? "B" : "C");
  const name =
    input.name?.trim() ||
    (input.postType === "poskorwil"
      ? `Poskorwil MDMC PWM DIY (${loc.assetName})`
      : `Poskorda MDMC PDM ${loc.kabupaten} (${loc.assetName})`);
  const structure = buildCommandPostStructure(input.postType);
  const ruleRef = input.postType === "poskorwil" ? "PDB2019-P16" : "PDB2019-P24";
  const seqNum = existingPosts.length + 1;
  const skNumber = `${String(seqNum).padStart(3, "0")}/SK-POSKOR/III.0/H/2026`;

  const idSuffix = createHash("sha256")
    .update(`${world.currentTime}|${input.postType}|${loc.assetId}|${name}|${seqNum}`)
    .digest("hex")
    .slice(0, 8);
  const id = `pos_${input.postType}_${idSuffix}`;

  const row: CommandPostRow = {
    id,
    postType: input.postType,
    name,
    kelas,
    assetId: loc.assetId,
    assetName: loc.assetName,
    kabupaten: loc.kabupaten,
    kapanewon: loc.kapanewon,
    kalurahan: loc.kalurahan,
    lat: loc.lat,
    lng: loc.lng,
    safeFromHazard: true,
    distanceToHazardKm: safety.distanceToHazardKm,
    servedKalurahanJson: JSON.stringify([]),
    psychosocialTeamSize: null,
    dapurUmumTeams: input.postType === "poskorwil" ? 2 : 1,
    structureJson: JSON.stringify(structure),
    skNumber,
    ruleRef,
    actorRole: input.actorRole,
    openedAtWorldTime: world.currentTime,
    status: "aktif",
    source: "user",
    dataStatus: "SIMULASI",
  };

  await db.insert(commandPosts).values(row);

  await db.insert(auditLogs).values({
    worldTime: world.currentTime,
    actorRole: input.actorRole,
    action: `posko.${input.postType}.opened`,
    entityType: "command_post",
    entityId: id,
    detailJson: JSON.stringify({
      name,
      kelas,
      assetId: loc.assetId,
      safeFromHazard: true,
      distanceToHazardKm: safety.distanceToHazardKm,
      skNumber,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    post: rowToCommandPostDto(row),
  };
}

export async function openPosyan(
  db: MdisDb,
  input: {
    name?: string;
    assetId?: string;
    preferredKabupaten?: string;
    customLocation?: {
      label: string;
      kabupaten: string;
      kapanewon: string;
      kalurahan: string;
      lat: number;
      lng: number;
    };
    servedKalurahan: string[];
    childrenCount?: number;
    psychosocialTeamSize?: number;
    displacedCount?: number;
    actorRole: string;
  }
): Promise<OpenPostResult> {
  if (
    !isValidRoleId(input.actorRole) ||
    !ROLE_MAP[input.actorRole].permissions.includes("posko:manage")
  ) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${input.actorRole}' tidak memiliki izin 'posko:manage' untuk membuka Posyan.`,
    };
  }

  const cleanedKal = Array.from(
    new Set(
      (input.servedKalurahan ?? [])
        .map((k) => k.trim())
        .filter((k) => k.length > 0)
    )
  );

  if (cleanedKal.length === 0) {
    return {
      ok: false,
      httpStatus: 422,
      code: "INVALID_INPUT",
      error: "Minimal satu kalurahan layanan wajib ditentukan untuk membuka Posyan.",
    };
  }

  // Aturan tegas PDB2019 hlm. 31 (R-PDB-POSYAN-BATAS): maksimal 2 kalurahan per Posyan
  if (cleanedKal.length > POSYAN_MAX_KALURAHAN) {
    return {
      ok: false,
      httpStatus: 422,
      code: "POSYAN_MAX_KALURAHAN_EXCEEDED",
      error: `Satu Posyan maksimal melayani 2 kalurahan/desa (PDB2019 hlm. 31; R-PDB-POSYAN-BATAS). Permintaan mencakup ${cleanedKal.length} kalurahan (${cleanedKal.join(", ")}) — pecah menjadi beberapa Posyan.`,
    };
  }

  // Aturan tegas PDB2019 hlm. 34 (R-PDB-PSIKOSOSIAL): 8..20 relawan psikososial per Posyan
  let psychosocialSize: number;
  if (input.psychosocialTeamSize !== undefined) {
    if (
      !Number.isInteger(input.psychosocialTeamSize) ||
      input.psychosocialTeamSize < PSYCHOSOCIAL_MIN ||
      input.psychosocialTeamSize > PSYCHOSOCIAL_MAX
    ) {
      return {
        ok: false,
        httpStatus: 422,
        code: "PSYCHOSOCIAL_TEAM_OUT_OF_RANGE",
        error: `Tim psikososial Posyan wajib beranggotakan ${PSYCHOSOCIAL_MIN}–${PSYCHOSOCIAL_MAX} relawan (PDB2019 hlm. 34; nilai dikirim: ${input.psychosocialTeamSize}).`,
      };
    }
    psychosocialSize = input.psychosocialTeamSize;
  } else {
    psychosocialSize = computePsychosocialTeamSize(input.childrenCount ?? 250);
  }

  const [world, assets, existingPosts] = await Promise.all([
    getWorldMeta(db),
    db.select().from(aumAssets).orderBy(asc(aumAssets.id)),
    db.select({ id: commandPosts.id }).from(commandPosts),
  ]);

  const hazards = getActiveHazardPolygons(world.hhmm, world.seed);
  const autoSelection = selectSafePoskorAsset(assets, hazards, {
    postType: "posyan",
    preferredKabupaten: input.preferredKabupaten ?? "Sleman",
  });

  let loc: {
    assetId: string;
    assetName: string;
    kabupaten: string;
    kapanewon: string;
    kalurahan: string;
    lat: number;
    lng: number;
  };

  if (input.customLocation) {
    loc = {
      assetId: "custom_location",
      assetName: input.customLocation.label,
      kabupaten: input.customLocation.kabupaten,
      kapanewon: input.customLocation.kapanewon,
      kalurahan: input.customLocation.kalurahan,
      lat: input.customLocation.lat,
      lng: input.customLocation.lng,
    };
  } else if (input.assetId) {
    const found = assets.find((a) => a.id === input.assetId);
    if (!found) {
      return {
        ok: false,
        httpStatus: 404,
        code: "NOT_FOUND",
        error: `Aset AUM '${input.assetId}' tidak ditemukan.`,
      };
    }
    loc = {
      assetId: found.id,
      assetName: found.name,
      kabupaten: found.kabupaten,
      kapanewon: found.kapanewon,
      kalurahan: found.kalurahan,
      lat: found.lat,
      lng: found.lng,
    };
  } else if (autoSelection.selected) {
    loc = {
      assetId: autoSelection.selected.id,
      assetName: autoSelection.selected.name,
      kabupaten: autoSelection.selected.kabupaten,
      kapanewon: autoSelection.selected.kapanewon,
      kalurahan: autoSelection.selected.kalurahan,
      lat: autoSelection.selected.lat,
      lng: autoSelection.selected.lng,
    };
  } else {
    return {
      ok: false,
      httpStatus: 422,
      code: "HAZARD_ZONE_VIOLATION",
      error: "Tidak ditemukan aset AUM aman di luar zona bahaya untuk Posyan.",
    };
  }

  const safety = evaluatePointHazardSafety(loc.lat, loc.lng, hazards);
  if (!safety.safeFromHazard) {
    return {
      ok: false,
      httpStatus: 422,
      code: "HAZARD_ZONE_VIOLATION",
      error: `Lokasi Posyan '${loc.assetName}' berada di dalam poligon zona bahaya (${safety.insideHazards.join("; ")}). Pindahkan Posyan ke aset AUM aman di luar zona bahaya.`,
      recommendedSafeAssetId: autoSelection.selected?.id,
      recommendedSafeAssetName: autoSelection.selected?.name,
    };
  }

  const name = input.name?.trim() || `Posyan ${loc.assetName}`;
  const dapurUmumTeams = Math.max(
    1,
    Math.ceil((input.displacedCount ?? 400) / 500)
  );
  const structure = buildCommandPostStructure("posyan");
  const seqNum = existingPosts.length + 1;
  const idSuffix = createHash("sha256")
    .update(
      `${world.currentTime}|posyan|${loc.assetId}|${cleanedKal.join(",")}|${seqNum}`
    )
    .digest("hex")
    .slice(0, 8);
  const id = `pos_posyan_${idSuffix}`;

  const row: CommandPostRow = {
    id,
    postType: "posyan",
    name,
    kelas: world.hhmm >= "13:20" ? "B" : "C",
    assetId: loc.assetId,
    assetName: loc.assetName,
    kabupaten: loc.kabupaten,
    kapanewon: loc.kapanewon,
    kalurahan: loc.kalurahan,
    lat: loc.lat,
    lng: loc.lng,
    safeFromHazard: true,
    distanceToHazardKm: safety.distanceToHazardKm,
    servedKalurahanJson: JSON.stringify(cleanedKal),
    psychosocialTeamSize: psychosocialSize,
    dapurUmumTeams,
    structureJson: JSON.stringify(structure),
    skNumber: null,
    ruleRef: "PDB2019-P31; PDB2019-P32; PDB2019-P34",
    actorRole: input.actorRole,
    openedAtWorldTime: world.currentTime,
    status: "aktif",
    source: "user",
    dataStatus: "SIMULASI",
  };

  await db.insert(commandPosts).values(row);

  await db.insert(auditLogs).values({
    worldTime: world.currentTime,
    actorRole: input.actorRole,
    action: "posko.posyan.opened",
    entityType: "command_post",
    entityId: id,
    detailJson: JSON.stringify({
      name,
      assetId: loc.assetId,
      servedKalurahan: cleanedKal,
      psychosocialTeamSize: psychosocialSize,
      dapurUmumTeams,
      safeFromHazard: true,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    post: rowToCommandPostDto(row),
  };
}

function buildMissingRequirements(flags: {
  suratTugasIssued: boolean;
  healthChecked: boolean;
  oriented: boolean;
}): string[] {
  const missing: string[] = [];
  if (!flags.suratTugasIssued) {
    missing.push("Surat Tugas terbit (000/TGS/III.0/H/2026)");
  }
  if (!flags.healthChecked) {
    missing.push("Cek kesehatan relawan");
  }
  if (!flags.oriented) {
    missing.push("Orientasi penugasan");
  }
  return missing;
}

export async function updateVolunteerStatus(
  db: MdisDb,
  input: {
    personnelId: string;
    issueSuratTugas?: boolean;
    healthChecked?: boolean;
    oriented?: boolean;
    targetStatus?: VolunteerStatus;
    poskoId?: string | null;
    poskoName?: string | null;
    actorRole: string;
  }
): Promise<UpdateVolunteerResult> {
  if (
    !isValidRoleId(input.actorRole) ||
    !ROLE_MAP[input.actorRole].permissions.includes("posko:manage")
  ) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${input.actorRole}' tidak memiliki izin 'posko:manage' untuk mengelola status relawan.`,
    };
  }

  const [world, personRows, existingRows, allOrgs, allAssignments] =
    await Promise.all([
      getWorldMeta(db),
      db
        .select()
        .from(fictionalPersonnel)
        .where(eq(fictionalPersonnel.id, input.personnelId))
        .limit(1),
      db
        .select()
        .from(volunteerAssignments)
        .where(eq(volunteerAssignments.personnelId, input.personnelId))
        .limit(1),
      db.select().from(orgUnits),
      db.select({ id: volunteerAssignments.id }).from(volunteerAssignments),
    ]);

  const person = personRows[0];
  if (!person) {
    return {
      ok: false,
      httpStatus: 404,
      code: "NOT_FOUND",
      error: `Personil relawan '${input.personnelId}' tidak ditemukan.`,
    };
  }

  const existing = existingRows[0];
  const orgMap = new Map(allOrgs.map((o) => [o.id, o]));
  const org = orgMap.get(person.orgUnitId);

  const suratTugasIssued =
    input.issueSuratTugas ?? (existing ? Boolean(existing.suratTugasIssued) : false);
  const healthChecked =
    input.healthChecked ??
    (existing ? Boolean(existing.healthChecked) : Boolean(person.healthChecked));
  const oriented =
    input.oriented ??
    (existing ? Boolean(existing.oriented) : Boolean(person.oriented));

  const missingRequirements = buildMissingRequirements({
    suratTugasIssued,
    healthChecked,
    oriented,
  });

  if (input.targetStatus === "bertugas" && missingRequirements.length > 0) {
    return {
      ok: false,
      httpStatus: 422,
      code: "VOLUNTEER_PREREQUISITES_INCOMPLETE",
      error: `Relawan '${person.name}' belum dapat berstatus bertugas (PDB2019 hlm. 34 & 37). Syarat belum terpenuhi: ${missingRequirements.join(", ")}.`,
      missingRequirements,
    };
  }

  const nextSeq = allAssignments.length + 1;
  const suratTugasNumber = suratTugasIssued
    ? (existing?.suratTugasNumber ??
      `${String(nextSeq).padStart(3, "0")}/TGS/III.0/H/2026`)
    : null;

  const currentStatus: VolunteerStatus =
    (existing?.status as VolunteerStatus | undefined) ??
    (person.assignmentStatus as VolunteerStatus);

  let nextStatus: VolunteerStatus = input.targetStatus ?? currentStatus;
  if (nextStatus === "bertugas" && missingRequirements.length > 0) {
    nextStatus = suratTugasIssued ? "draf_tugas" : "siaga";
  } else if (!input.targetStatus && suratTugasIssued && nextStatus === "siaga") {
    nextStatus = "draf_tugas";
  }

  const poskoId =
    input.poskoId !== undefined ? input.poskoId : (existing?.poskoId ?? null);
  const poskoName =
    input.poskoName !== undefined
      ? input.poskoName
      : (existing?.poskoName ?? "Poskorwil MDMC DIY");

  if (existing) {
    await db
      .update(volunteerAssignments)
      .set({
        poskoId,
        poskoName,
        suratTugasNumber,
        suratTugasIssued,
        healthChecked,
        oriented,
        status: nextStatus,
        updatedByRole: input.actorRole,
        updatedAtWorldTime: world.currentTime,
      })
      .where(eq(volunteerAssignments.id, existing.id));
  } else {
    await db.insert(volunteerAssignments).values({
      id: `va_${person.id}`,
      personnelId: person.id,
      poskoId,
      poskoName,
      dispatchId: null,
      suratTugasNumber,
      suratTugasIssued,
      healthChecked,
      oriented,
      status: nextStatus,
      updatedByRole: input.actorRole,
      updatedAtWorldTime: world.currentTime,
      dataStatus: "SIMULASI",
    });
  }

  await db
    .update(fictionalPersonnel)
    .set({ assignmentStatus: nextStatus })
    .where(eq(fictionalPersonnel.id, person.id));

  await db.insert(auditLogs).values({
    worldTime: world.currentTime,
    actorRole: input.actorRole,
    action: "posko.volunteer.updated",
    entityType: "fictional_personnel",
    entityId: person.id,
    detailJson: JSON.stringify({
      suratTugasIssued,
      suratTugasNumber,
      healthChecked,
      oriented,
      status: nextStatus,
    }),
    mode: "simulasi",
  });

  let competencies: string[] = [];
  try {
    competencies = JSON.parse(person.competenciesJson) as string[];
  } catch {
    competencies = [];
  }

  return {
    ok: true,
    httpStatus: 200,
    volunteer: {
      personnelId: person.id,
      name: person.name,
      jenisKelamin: person.jenisKelamin,
      roleType: person.roleType,
      orgUnitId: person.orgUnitId,
      orgUnitName: org?.name ?? person.orgUnitId,
      orgType: org?.orgType ?? "mdmc",
      kabupaten: person.kabupaten,
      competencies,
      phoneFiktif: person.phoneFiktif,
      poskoId,
      poskoName,
      suratTugasNumber,
      suratTugasIssued,
      healthChecked,
      oriented,
      allThreeMet: missingRequirements.length === 0,
      missingRequirements,
      status: nextStatus,
      dataStatus: "SIMULASI",
    },
  };
}

function buildWorldProjectedPosts(
  hhmm: string,
  assets: readonly AumAssetRow[],
  hazards: readonly ActiveHazardPolygon[]
): CommandPostDto[] {
  const mins = hhmmToMinutes(hhmm);
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const list: CommandPostDto[] = [];

  const pushPost = (spec: {
    id: string;
    postType: CommandPostType;
    name: string;
    kelas: string;
    assetId: string;
    servedKalurahan: string[];
    psychosocialTeamSize: number | null;
    dapurUmumTeams: number;
    skNumber: string | null;
    ruleRef: string;
    actorRole: string;
    openedAtWorldTime: string;
  }) => {
    const asset = assetById.get(spec.assetId);
    if (!asset) return;
    const safety = evaluatePointHazardSafety(asset.lat, asset.lng, hazards);
    list.push({
      id: spec.id,
      postType: spec.postType,
      name: spec.name,
      kelas: spec.kelas,
      assetId: asset.id,
      assetName: asset.name,
      kabupaten: asset.kabupaten,
      kapanewon: asset.kapanewon,
      kalurahan: asset.kalurahan,
      lat: asset.lat,
      lng: asset.lng,
      safeFromHazard: safety.safeFromHazard,
      distanceToHazardKm: safety.distanceToHazardKm,
      servedKalurahan: spec.servedKalurahan,
      psychosocialTeamSize: spec.psychosocialTeamSize,
      dapurUmumTeams: spec.dapurUmumTeams,
      structure: buildCommandPostStructure(spec.postType),
      skNumber: spec.skNumber,
      ruleRef: spec.ruleRef,
      actorRole: spec.actorRole,
      openedAtWorldTime: spec.openedAtWorldTime,
      status: "aktif",
      source: "world",
      dataStatus: "SIMULASI",
    });
  };

  // Bab 10 (09:30): Kelas C disetujui -> Poskorda Sleman terbentuk di AUM aman luar zona bahaya
  if (mins >= hhmmToMinutes("09:30")) {
    pushPost({
      id: "world_poskorda_sleman",
      postType: "poskorda",
      name: "Poskorda MDMC PDM Sleman",
      kelas: "C",
      assetId: "aum_gdm_sleman",
      servedKalurahan: [],
      psychosocialTeamSize: null,
      dapurUmumTeams: 1,
      skNumber: "001/SK-POSKOR/III.0/H/2026",
      ruleRef: "PDB2019-P24",
      actorRole: "pimpinan_pdm_sleman",
      openedAtWorldTime: "2026-12-07T09:30:00+07:00",
    });
  }

  // Bab 13 (11:30): Posyan dibuka di AUM Sleman (maks 2 kalurahan/Posyan, psikososial 8-20)
  if (mins >= hhmmToMinutes("11:30")) {
    pushPost({
      id: "world_posyan_cangkringan",
      postType: "posyan",
      name: "Posyan SD Muhammadiyah Cangkringan",
      kelas: mins >= hhmmToMinutes("13:20") ? "B" : "C",
      assetId: "aum_sd_cangkringan",
      servedKalurahan: ["Glagaharjo", "Kepuharjo"],
      psychosocialTeamSize: computePsychosocialTeamSize(260),
      dapurUmumTeams: 1,
      skNumber: null,
      ruleRef: "PDB2019-P31; PDB2019-P32; PDB2019-P34",
      actorRole: "operator_sleman",
      openedAtWorldTime: "2026-12-07T11:30:00+07:00",
    });

    pushPost({
      id: "world_posyan_pakem",
      postType: "posyan",
      name: "Posyan SMP Muhammadiyah 1 Pakem",
      kelas: mins >= hhmmToMinutes("13:20") ? "B" : "C",
      assetId: "aum_smp_pakem",
      servedKalurahan: ["Umbulharjo", "Hargobinangun"],
      psychosocialTeamSize: computePsychosocialTeamSize(240),
      dapurUmumTeams: 1,
      skNumber: null,
      ruleRef: "PDB2019-P31; PDB2019-P32; PDB2019-P34",
      actorRole: "operator_sleman",
      openedAtWorldTime: "2026-12-07T11:35:00+07:00",
    });
  }

  // Bab 15 (13:20): Kelas B disetujui PWM -> Poskorwil DIY aktif + Posyan Bantul
  if (mins >= hhmmToMinutes("13:20")) {
    pushPost({
      id: "world_poskorwil_diy",
      postType: "poskorwil",
      name: "Poskorwil MDMC PWM DIY",
      kelas: "B",
      assetId: "aum_gdm_pwm_diy",
      servedKalurahan: [],
      psychosocialTeamSize: null,
      dapurUmumTeams: 2,
      skNumber: "002/SK-POSKOR/III.0/H/2026",
      ruleRef: "PDB2019-P16",
      actorRole: "pimpinan_pwm",
      openedAtWorldTime: "2026-12-07T13:20:00+07:00",
    });

    pushPost({
      id: "world_posyan_pundong",
      postType: "posyan",
      name: "Posyan SD Muhammadiyah Pundong",
      kelas: "B",
      assetId: "aum_sd_pundong",
      servedKalurahan: ["Srihardono", "Seloharjo"],
      psychosocialTeamSize: computePsychosocialTeamSize(480),
      dapurUmumTeams: 2,
      skNumber: null,
      ruleRef: "PDB2019-P31; PDB2019-P32; PDB2019-P34",
      actorRole: "operator_bantul",
      openedAtWorldTime: "2026-12-07T13:35:00+07:00",
    });

    pushPost({
      id: "world_posyan_bantul",
      postType: "posyan",
      name: "Posyan SMA Muhammadiyah 1 Bantul",
      kelas: "B",
      assetId: "aum_sma_bantul",
      servedKalurahan: ["Imogiri", "Kebonagung"],
      psychosocialTeamSize: computePsychosocialTeamSize(420),
      dapurUmumTeams: 1,
      skNumber: null,
      ruleRef: "PDB2019-P31; PDB2019-P32; PDB2019-P34",
      actorRole: "operator_bantul",
      openedAtWorldTime: "2026-12-07T13:45:00+07:00",
    });
  }

  return list;
}

export async function getPoskoSnapshot(
  db: MdisDb,
  options?: { at?: string }
): Promise<PoskoSnapshotResult> {
  const [world, savedPosts, assets, orgs, personnel, assignments] =
    await Promise.all([
      getWorldMeta(db),
      db
        .select()
        .from(commandPosts)
        .orderBy(desc(commandPosts.openedAtWorldTime)),
      db.select().from(aumAssets).orderBy(asc(aumAssets.id)),
      db.select().from(orgUnits).orderBy(asc(orgUnits.id)),
      db.select().from(fictionalPersonnel).orderBy(asc(fictionalPersonnel.id)),
      db.select().from(volunteerAssignments),
    ]);

  const effectiveHhmm = options?.at?.trim() || world.hhmm;
  const hazards = getActiveHazardPolygons(effectiveHhmm, world.seed);

  const poskordaPick = selectSafePoskorAsset(assets, hazards, {
    postType: "poskorda",
    preferredKabupaten: "Sleman",
  });
  const poskorwilPick = selectSafePoskorAsset(assets, hazards, {
    postType: "poskorwil",
    preferredKabupaten: "Kota Yogyakarta",
  });

  const projected = buildWorldProjectedPosts(effectiveHhmm, assets, hazards);
  const allPosts = [...savedPosts.map(rowToCommandPostDto), ...projected];
  const poskorList = allPosts.filter(
    (p) => p.postType === "poskorwil" || p.postType === "poskorda"
  );
  const posyanList = allPosts.filter((p) => p.postType === "posyan");

  const orgMap = new Map(orgs.map((o) => [o.id, o]));
  const assignMap = new Map(assignments.map((a) => [a.personnelId, a]));

  const volunteers: VolunteerRequirementStatus[] = personnel
    .filter((p) => p.roleType !== "warga")
    .map((p) => {
      const assign = assignMap.get(p.id);
      const org = orgMap.get(p.orgUnitId);
      const suratTugasIssued = assign ? Boolean(assign.suratTugasIssued) : false;
      const healthChecked = assign
        ? Boolean(assign.healthChecked)
        : Boolean(p.healthChecked);
      const oriented = assign ? Boolean(assign.oriented) : Boolean(p.oriented);
      const missingRequirements = buildMissingRequirements({
        suratTugasIssued,
        healthChecked,
        oriented,
      });

      let competencies: string[] = [];
      try {
        competencies = JSON.parse(p.competenciesJson) as string[];
      } catch {
        competencies = [];
      }

      const status: VolunteerStatus =
        (assign?.status as VolunteerStatus | undefined) ??
        (p.assignmentStatus as VolunteerStatus);

      return {
        personnelId: p.id,
        name: p.name,
        jenisKelamin: p.jenisKelamin,
        roleType: p.roleType,
        orgUnitId: p.orgUnitId,
        orgUnitName: org?.name ?? p.orgUnitId,
        orgType: org?.orgType ?? "mdmc",
        kabupaten: p.kabupaten,
        competencies,
        phoneFiktif: p.phoneFiktif,
        poskoId: assign?.poskoId ?? null,
        poskoName: assign?.poskoName ?? null,
        suratTugasNumber: assign?.suratTugasNumber ?? null,
        suratTugasIssued,
        healthChecked,
        oriented,
        allThreeMet: missingRequirements.length === 0,
        missingRequirements,
        status,
        dataStatus: "SIMULASI",
      };
    });

  // Rekap lintas daerah (MDMC PDM + 8 Ortom Wilayah) untuk Bab 16
  const crossDistrictOrtomSummary: OrtomCrossDistrictSummary[] = orgs
    .filter(
      (o) =>
        o.orgType === "ortom" ||
        (o.orgType === "mdmc" && (o.level === "daerah" || o.level === "wilayah"))
    )
    .map((o) => {
      const unitVols = volunteers.filter((v) => v.orgUnitId === o.id);
      return {
        unitId: o.id,
        code: o.code,
        name: o.name,
        orgType: o.orgType,
        kabupaten: o.kabupaten ?? "DIY",
        capacityStatus: o.capacityStatus === "known" ? "known" : "unknown",
        personnelTotal: unitVols.length,
        bertugasCount: unitVols.filter((v) => v.status === "bertugas").length,
      };
    });

  return {
    worldTime: world.currentTime,
    hhmm: effectiveHhmm,
    seed: world.seed,
    activeHazardLabels: hazards.map((h) => h.label),
    poskorList,
    posyanList,
    assetEvaluations: poskordaPick.evaluations,
    recommendedPoskordaAsset: poskordaPick.selectedEvaluation,
    recommendedPoskorwilAsset: poskorwilPick.selectedEvaluation,
    volunteers,
    crossDistrictOrtomSummary,
    stats: {
      totalPoskor: poskorList.length,
      totalPosyan: posyanList.length,
      totalVolunteers: volunteers.length,
      volunteersBertugas: volunteers.filter((v) => v.status === "bertugas").length,
      volunteersReadyAllThree: volunteers.filter((v) => v.allThreeMet).length,
      safeAssetsCount: poskordaPick.evaluations.filter((a) => a.safeFromHazard).length,
      unsafeAssetsCount: poskordaPick.evaluations.filter((a) => !a.safeFromHazard)
        .length,
    },
    internalLabel: "Internal MDMC (usulan)",
    dataStatus: "SIMULASI",
  };
}
