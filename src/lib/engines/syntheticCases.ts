import * as turf from "@turf/turf";
import type { Feature, Polygon } from "geojson";
import { buildAllSimulationIncidents } from "@/lib/engines/hazardPresets";
import { estimatePolygonImpact } from "@/lib/engines/impact";
import {
  buildSyntheticExposure,
  type SyntheticKabupaten,
  type SyntheticKalurahan,
} from "@/lib/engines/syntheticExposure";
import { createStream } from "@/lib/world/prng";
import type { HazardType, IncidentRecord } from "@/lib/types/incident";

/**
 * Kasus sintetis - Katalog kasus latihan SINTETIS Mode Simulasi (label `SIMULASI`, bukan kejadian nyata).
 *
 * Setiap kasus dibangkitkan deterministik: jangkar kalurahan dipilih dengan geografi yang masuk akal per jenis
 * bahaya (pesisir selatan untuk tsunami, lereng Merapi untuk lahar, bantaran untuk banjir, dst.), jejak bahaya
 * berbentuk elips berarah acak, lalu dampak dihitung oleh `estimatePolygonImpact` atas paparan sintetis realistis
 * (irisan jejak x penduduk kalurahan x fraksi keterpaparan). Tidak memakai Date.now/Math.random (aturan 6).
 */

type Kab = SyntheticKabupaten;
type Selector = "any" | "river" | "north" | "south" | "east";

interface SizeSpec {
  rx: [number, number];
  ry: [number, number];
  frac: [number, number];
}

interface PlanItem {
  hazard: HazardType;
  kab: Kab;
  count: number;
  select: Selector;
}

const KAB_CODE: Record<Kab, string> = {
  "Kulon Progo": "3401",
  Bantul: "3402",
  Gunungkidul: "3403",
  Sleman: "3404",
  "Kota Yogyakarta": "3471",
};

const SIZE: Record<HazardType, SizeSpec> = {
  banjir: { rx: [0.8, 1.7], ry: [0.3, 0.55], frac: [0.3, 0.6] },
  banjir_bandang: { rx: [1.0, 2.0], ry: [0.25, 0.45], frac: [0.45, 0.8] },
  lahar_dingin: { rx: [2.5, 4.5], ry: [0.35, 0.6], frac: [0.35, 0.65] },
  longsor: { rx: [0.5, 0.9], ry: [0.3, 0.5], frac: [0.15, 0.35] },
  gempa: { rx: [3, 7], ry: [2.5, 5], frac: [1, 1] },
  tsunami: { rx: [3, 6], ry: [0.5, 1.0], frac: [0.5, 0.8] },
  likuifaksi: { rx: [1.5, 3], ry: [1.0, 2.0], frac: [0.15, 0.3] },
  erupsi: { rx: [2.2, 3.2], ry: [2.0, 3.0], frac: [0.2, 0.4] },
  cuaca_ekstrem: { rx: [0.8, 1.8], ry: [0.5, 1.0], frac: [0.1, 0.3] },
  gelombang_ekstrem: { rx: [2, 4], ry: [0.3, 0.6], frac: [0.2, 0.4] },
  kekeringan: { rx: [3, 5], ry: [2.5, 4], frac: [0.3, 0.6] },
  karhutla: { rx: [2, 3.5], ry: [1.5, 2.5], frac: [0.05, 0.15] },
};

/** Fraksi penduduk terdampak pada jejak guncangan menurut MMI (gempa). */
const GEMPA_FRACTION: Record<number, number> = { 4: 0.01, 5: 0.04, 6: 0.1, 7: 0.22, 8: 0.4 };
const GEMPA_DAMAGE: Record<number, number> = { 4: 0, 5: 0.02, 6: 0.08, 7: 0.2, 8: 0.4 };
const GEMPA_MMI_SEQUENCE = [5, 6, 6, 7, 7, 8, 5];

const HAZARD_LABEL: Record<HazardType, string> = {
  banjir: "Banjir luapan",
  banjir_bandang: "Banjir bandang",
  lahar_dingin: "Lahar dingin",
  longsor: "Tanah longsor",
  gempa: "Gempa bumi",
  tsunami: "Tsunami",
  likuifaksi: "Likuifaksi",
  erupsi: "Erupsi Merapi",
  cuaca_ekstrem: "Angin kencang & hujan lebat",
  gelombang_ekstrem: "Gelombang ekstrem pesisir",
  kekeringan: "Kekeringan",
  karhutla: "Kebakaran lahan",
};

const PLAN: readonly PlanItem[] = [
  { hazard: "banjir", kab: "Kota Yogyakarta", count: 3, select: "river" },
  { hazard: "banjir", kab: "Sleman", count: 2, select: "river" },
  { hazard: "banjir", kab: "Bantul", count: 3, select: "river" },
  { hazard: "banjir", kab: "Kulon Progo", count: 1, select: "river" },
  { hazard: "banjir", kab: "Gunungkidul", count: 1, select: "river" },
  { hazard: "banjir_bandang", kab: "Kulon Progo", count: 2, select: "north" },
  { hazard: "banjir_bandang", kab: "Gunungkidul", count: 1, select: "river" },
  { hazard: "banjir_bandang", kab: "Sleman", count: 1, select: "north" },
  { hazard: "lahar_dingin", kab: "Sleman", count: 5, select: "north" },
  { hazard: "erupsi", kab: "Sleman", count: 2, select: "north" },
  { hazard: "longsor", kab: "Kulon Progo", count: 3, select: "north" },
  { hazard: "longsor", kab: "Gunungkidul", count: 3, select: "north" },
  { hazard: "longsor", kab: "Bantul", count: 2, select: "east" },
  { hazard: "longsor", kab: "Sleman", count: 2, select: "north" },
  { hazard: "gempa", kab: "Bantul", count: 3, select: "any" },
  { hazard: "gempa", kab: "Sleman", count: 1, select: "any" },
  { hazard: "gempa", kab: "Gunungkidul", count: 1, select: "any" },
  { hazard: "gempa", kab: "Kulon Progo", count: 1, select: "any" },
  { hazard: "gempa", kab: "Kota Yogyakarta", count: 1, select: "any" },
  { hazard: "tsunami", kab: "Kulon Progo", count: 1, select: "south" },
  { hazard: "tsunami", kab: "Bantul", count: 2, select: "south" },
  { hazard: "likuifaksi", kab: "Bantul", count: 2, select: "south" },
  { hazard: "cuaca_ekstrem", kab: "Kulon Progo", count: 2, select: "any" },
  { hazard: "cuaca_ekstrem", kab: "Bantul", count: 2, select: "any" },
  { hazard: "cuaca_ekstrem", kab: "Gunungkidul", count: 2, select: "any" },
  { hazard: "cuaca_ekstrem", kab: "Sleman", count: 2, select: "any" },
  { hazard: "gelombang_ekstrem", kab: "Gunungkidul", count: 1, select: "south" },
  { hazard: "gelombang_ekstrem", kab: "Bantul", count: 1, select: "south" },
  { hazard: "gelombang_ekstrem", kab: "Kulon Progo", count: 1, select: "south" },
  { hazard: "kekeringan", kab: "Gunungkidul", count: 2, select: "any" },
  { hazard: "kekeringan", kab: "Kulon Progo", count: 1, select: "north" },
  { hazard: "kekeringan", kab: "Bantul", count: 1, select: "east" },
  { hazard: "karhutla", kab: "Gunungkidul", count: 2, select: "any" },
];

export const SYNTHETIC_CASE_COUNT: number = PLAN.reduce((sum, item) => sum + item.count, 0);

const POOL_FRACTION = 0.35;

/** Sungai yang memang mengalir di tiap kabupaten/kota; label sungai paket wilayah hanya penanda simulasi. */
const RIVERS_BY_KAB: Record<Kab, readonly string[]> = {
  "Kota Yogyakarta": ["Kali Code", "Kali Gajahwong", "Kali Winongo"],
  Sleman: ["Kali Code", "Kali Gajahwong", "Kali Boyong", "Kali Krasak", "Kali Kuning", "Kali Opak"],
  Bantul: ["Kali Opak", "Kali Oyo", "Kali Progo", "Kali Code", "Kali Winongo"],
  "Kulon Progo": ["Kali Progo", "Kali Serang", "Kali Bogowonto"],
  Gunungkidul: ["Kali Oyo", "Kali Rongkop", "Kali Wonosari"],
};

function makeEllipsePolygon(
  center: [number, number],
  radiusLngKm: number,
  radiusLatKm: number,
  rotationRad: number,
  steps = 24
): Feature<Polygon> {
  const latScale = radiusLatKm / 111.0;
  const lngScale = radiusLngKm / (111.0 * Math.max(0.2, Math.cos((center[1] * Math.PI) / 180)));
  const cosR = Math.cos(rotationRad);
  const sinR = Math.sin(rotationRad);
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * Math.PI * 2;
    const x = Math.cos(theta) * lngScale;
    const y = Math.sin(theta) * latScale;
    ring.push([
      Number((center[0] + x * cosR - y * sinR).toFixed(5)),
      Number((center[1] + x * sinR + y * cosR).toFixed(5)),
    ]);
  }
  return {
    type: "Feature",
    properties: { dataStatus: "ZONA SIMULASI · MODEL KONSEPTUAL" },
    geometry: { type: "Polygon", coordinates: [ring] },
  };
}

function formatId(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function poolFor(rows: readonly SyntheticKalurahan[], select: Selector): SyntheticKalurahan[] {
  const take = Math.max(6, Math.ceil(rows.length * POOL_FRACTION));
  const byCode = (a: SyntheticKalurahan, b: SyntheticKalurahan) => a.code.localeCompare(b.code);
  if (select === "river") {
    const withRiver = rows.filter((r) => r.river && r.river !== "-");
    return (withRiver.length >= 3 ? withRiver : [...rows]).sort(byCode);
  }
  if (select === "any") return [...rows].sort(byCode);
  const key = (r: SyntheticKalurahan) => (select === "east" ? r.center[0] : r.center[1]);
  const sorted = [...rows].sort((a, b) => (select === "south" ? key(a) - key(b) : key(b) - key(a)) || byCode(a, b));
  return sorted.slice(0, take);
}

function severityFor(affected: number, displaced: number): "waspada" | "siaga" | "awas" {
  if (displaced >= 3000 || affected >= 12_000) return "awas";
  if (affected >= 1500) return "siaga";
  return "waspada";
}

const cache = new Map<number, readonly IncidentRecord[]>();

function buildBase(seed: number): readonly IncidentRecord[] {
  const cached = cache.get(seed);
  if (cached) return cached;

  const exposure = buildSyntheticExposure(seed);
  const bboxes = exposure.map((k) => turf.bbox(k.feature));
  const used = new Set<string>();
  const counters = new Map<string, number>();
  const records: IncidentRecord[] = [];

  for (const item of PLAN) {
    const rows = exposure.filter((k) => k.kabupaten === item.kab);
    const pool = poolFor(rows, item.select);
    const rng = createStream(seed, `synthetic-cases:${item.hazard}:${item.kab}`);
    const size = SIZE[item.hazard];

    for (let n = 0; n < item.count; n += 1) {
      const candidates = pool.filter((r) => !used.has(r.code));
      const anchor = rng.pick(candidates.length > 0 ? candidates : pool);
      used.add(anchor.code);

      const gempaIndex = counters.get("mmi:gempa") ?? 0;
      let mmi: number | undefined;
      if (item.hazard === "gempa") {
        mmi = GEMPA_MMI_SEQUENCE[gempaIndex % GEMPA_MMI_SEQUENCE.length]!;
        counters.set("mmi:gempa", gempaIndex + 1);
      } else if (item.hazard === "likuifaksi") {
        mmi = 7;
      }

      const rx = rng.float(size.rx[0], size.rx[1]);
      const ry = rng.float(size.ry[0], size.ry[1]);
      const rotation = rng.float(0, Math.PI);
      const fraction = item.hazard === "gempa" ? GEMPA_FRACTION[mmi!]! : rng.float(size.frac[0], size.frac[1]);
      const polygon = makeEllipsePolygon(anchor.center, rx, ry, rotation);
      const hazardBbox = turf.bbox(polygon);
      const nearby = exposure.filter((_, i) => {
        const b = bboxes[i]!;
        return b[0] <= hazardBbox[2] && b[2] >= hazardBbox[0] && b[1] <= hazardBbox[3] && b[3] >= hazardBbox[1];
      });

      const index = (counters.get(item.hazard) ?? 0) + 1;
      counters.set(item.hazard, index);
      const id = `sim_kasus_${item.hazard}_${String(index).padStart(2, "0")}`;

      const impact = estimatePolygonImpact({
        hazardPolygon: polygon,
        hazardType: item.hazard,
        sourceHazardModel: "mdis-synthetic-case-0.1",
        scope: id,
        exposureFeatures: nearby.map((k) => k.feature),
        exposureFraction: fraction,
        mmi,
        seed,
      });
      if (impact.affectedPeople < 20) {
        throw new Error(`Kasus sintetis ${id} menghasilkan dampak terlalu kecil; periksa sebaran paparan.`);
      }

      const details = [...impact.kalurahanDetails].sort(
        (a, b) => b.affectedPeople - a.affectedPeople || a.code.localeCompare(b.code)
      );
      const kalurahanNames = details.map((d) => d.name);
      const kabupatenNames = Array.from(new Set(details.map((d) => d.kabupaten)));
      const kabupatenCodes = kabupatenNames.map((k) => KAB_CODE[k as Kab]).filter((c): c is string => Boolean(c));
      const label = HAZARD_LABEL[item.hazard];
      const where = `${anchor.name}, ${anchor.kapanewon}, ${anchor.kabupaten}`;
      const rivers = RIVERS_BY_KAB[anchor.kabupaten];
      const riverName = rivers.includes(anchor.river)
        ? anchor.river
        : createStream(seed, `synthetic-cases:river:${id}`).pick(rivers);
      const riverPart = item.hazard === "banjir" || item.hazard === "banjir_bandang" ? ` ${riverName}` : "";
      const hh = impact.householdsAffected;
      const damageRate = mmi !== undefined ? (GEMPA_DAMAGE[mmi] ?? 0) : 0;
      const isFlood = item.hazard === "banjir" || item.hazard === "banjir_bandang";
      const waterLevelCm = isFlood ? Math.round(rng.float(30, 150)) : undefined;

      records.push({
        id,
        mode: "simulation",
        regionScope: "DIY",
        title: `${label}${riverPart} · ${anchor.name} (${anchor.kabupaten})`,
        hazard: item.hazard,
        severity:
          mmi !== undefined && mmi <= 5 && severityFor(impact.affectedPeople, impact.displacedPeople) === "awas"
            ? "siaga"
            : severityFor(impact.affectedPeople, impact.displacedPeople),
        officialStatus: null,
        sourceType: "SIMULASI",
        sourceName: "Katalog Kasus Latihan Sintetis MDIS DIY (SIMULASI)",
        verificationStatus: "SIMULASI",
        occurredAt: "",
        coordinates: [anchor.center[0], anchor.center[1]],
        polygonGeoJson: polygon,
        kabupatenCodes,
        kabupatenNames,
        kalurahanNames,
        kalurahanCount: details.length,
        areaKm2: impact.areaKm2,
        corridorKm: Math.round(rx * 2 * 10) / 10,
        affected: impact.affectedPeople,
        affectedLow: impact.affectedRange.low,
        affectedHigh: impact.affectedRange.high,
        displaced: impact.displacedPeople,
        vulnerable: {
          lansia: impact.vulnerable.lansia,
          balita: impact.vulnerable.balita,
          ibuHamil: impact.vulnerable.ibuHamil,
          disabilitas: impact.vulnerable.disabilitas,
        },
        summary: `${label} di sekitar ${where} memengaruhi ${formatId(impact.affectedPeople)} jiwa (${formatId(hh)} KK) di ${details.length} kalurahan; perkiraan mengungsi ${formatId(impact.displacedPeople)} jiwa (SIMULASI).`,
        estimationLabel: "ZONA SIMULASI · MODEL KONSEPTUAL (BUKAN KEJADIAN NYATA)",
        mmi,
        damagedHouses: mmi !== undefined ? Math.round(hh * damageRate) : undefined,
        submergedHouses: isFlood ? Math.round(hh * 0.85) : undefined,
        waterLevelCm,
        specialNote: "Paparan penduduk sintetis realistis (SIMULASI) · dihitung dari irisan jejak bahaya dan kalurahan",
      });
    }
  }

  if (records.length !== SYNTHETIC_CASE_COUNT) {
    throw new Error(`Jumlah kasus sintetis ${records.length} tidak sama dengan rencana ${SYNTHETIC_CASE_COUNT}.`);
  }
  cache.set(seed, records);
  return records;
}

/**
 * Katalog simulasi lengkap SISI SERVER: skenario preset DIY + Nasional + kasus latihan sintetis.
 * Sengaja dipisah dari `hazardPresets.ts` karena modul itu diimpor komponen klien, sedangkan paket wilayah
 * memakai `node:fs`/`node:path`.
 */
export function buildAllSimulationIncidentsWithCases(
  worldTime = "2026-12-07T09:00:00+07:00",
  seed = 2026
): IncidentRecord[] {
  return [...buildAllSimulationIncidents(worldTime), ...buildSyntheticCaseIncidents(worldTime, seed)];
}

export function buildSyntheticCaseIncidents(
  worldTime = "2026-12-07T09:00:00+07:00",
  seed = 2026
): IncidentRecord[] {
  return buildBase(Math.trunc(seed)).map((rec) => ({ ...rec, occurredAt: worldTime }));
}
