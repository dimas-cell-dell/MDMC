import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { loadLiveCapacityOverlay } from "@/lib/resources/overlayLoader";
import { orgUnits } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { isoToHhmm } from "@/lib/time";
import { getWorldState } from "@/lib/world/clock";
import {
  computeScenarioBantulImpact,
  computeScenarioImpactsAt,
  computeScenarioLahar,
  computeScenarioSlemanImpact,
} from "@/lib/world/scenario";
import type { HazardType } from "@/lib/engines/impact";
import {
  ALL_HAZARD_TYPES,
  HAZARD_PROFILE_META,
  computeNeedsProfile,
  loadAvailableCapacityFromDb,
} from "@/lib/engines/needsProfile";
import { getHazardPreset } from "@/lib/engines/hazardPresets";

const HazardEnum = z.enum([
  "banjir",
  "banjir_bandang",
  "lahar_dingin",
  "longsor",
  "gempa",
  "tsunami",
  "likuifaksi",
  "erupsi",
  "cuaca_ekstrem",
  "gelombang_ekstrem",
  "kekeringan",
  "karhutla",
]);

const NeedsPostSchema = z.object({
  hazardType: HazardEnum,
  affectedPeople: z.number().min(0).max(5_000_000),
  kalurahanCount: z.number().int().min(0).max(500),
  kabupatenList: z.array(z.string().min(1)).optional(),
  displacedPeople: z.number().min(0).max(5_000_000).optional(),
  injuredPeople: z.number().min(0).max(500_000).optional(),
  householdsAffected: z.number().min(0).max(2_000_000).optional(),
  childrenCount: z.number().min(0).max(2_000_000).optional(),
  mmi: z.number().min(1).max(12).optional(),
  riverLengthKm: z.number().min(0).max(200).optional(),
  sitesCount: z.number().int().min(1).max(200).optional(),
  sarSites: z.number().int().min(1).max(200).optional(),
  /** N21-5: true ⇒ kapasitas tersedia dari registri sumber daya Live (bukan data seed Simulasi). */
  live: z.boolean().optional(),
});

function isValidHazard(value: string | null): value is HazardType {
  return value !== null && (ALL_HAZARD_TYPES as readonly string[]).includes(value);
}

export async function GET(request: NextRequest) {
  try {
    const { db } = await getReadyDb();
    const existingOrgs = await db.select({ id: orgUnits.id }).from(orgUnits).limit(1);
    if (existingOrgs.length === 0) {
      await seedDatabase(db);
    }
    const state = await getWorldState(db);
    const sp = request.nextUrl.searchParams;

    const hazardParam = sp.get("hazardType");
    const affectedParam = sp.get("affected");
    const kalurahanParam = sp.get("kalurahan");
    const kabupatenParam = sp.get("kabupaten");
    const mmiParam = sp.get("mmi");
    const riverLengthParam = sp.get("riverLengthKm");
    const sourceParam = sp.get("source"); // "world" | "sleman" | "bantul" | "custom"
    const presetParam = sp.get("preset");

    let hazardType: HazardType = "lahar_dingin";
    let affectedPeople = 2185;
    let displacedPeople: number | undefined;
    let injuredPeople: number | undefined;
    let householdsAffected: number | undefined;
    let childrenCount: number | undefined;
    let kalurahanCount = 5;
    let kabupatenList: string[] = ["Sleman"];
    let riverLengthKm: number | undefined;
    let sitesCount: number | undefined;
    let sarSites: number | undefined;
    let mmiDefault = 6;
    let sourceContext = "scenario_sleman_0900";

    if (presetParam && isValidHazard(presetParam)) {
      const preset = getHazardPreset(presetParam);
      hazardType = preset.hazard;
      affectedPeople = preset.affected;
      kalurahanCount = preset.kalurahanCount;
      kabupatenList = [...preset.kabupatenNames];
      riverLengthKm = preset.corridorKm;
      sitesCount = preset.sitesCount;
      sarSites = preset.sarSites;
      householdsAffected = preset.householdsAffected;
      mmiDefault = preset.mmi;
      sourceContext = `hazard_preset_${preset.hazard}`;
    } else if (sourceParam === "bantul") {
      const bantul = computeScenarioBantulImpact(state.seed);
      hazardType = "banjir";
      affectedPeople = bantul.affectedPeople;
      displacedPeople = bantul.displacedPeople;
      injuredPeople = bantul.injuredPeople;
      householdsAffected = bantul.householdsAffected;
      childrenCount = bantul.vulnerable.totalAnak;
      kalurahanCount = bantul.kalurahanCount;
      kabupatenList = bantul.kabupatenList;
      sourceContext = "scenario_bantul_1330";
    } else if (affectedParam !== null || hazardParam !== null) {
      hazardType = isValidHazard(hazardParam) ? hazardParam : "lahar_dingin";
      const slemanDefault = computeScenarioSlemanImpact(state.seed);
      affectedPeople =
        affectedParam !== null && Number.isFinite(Number(affectedParam))
          ? Math.max(0, Math.round(Number(affectedParam)))
          : slemanDefault.affectedPeople;
      kalurahanCount =
        kalurahanParam !== null && Number.isFinite(Number(kalurahanParam))
          ? Math.max(1, Math.round(Number(kalurahanParam)))
          : slemanDefault.kalurahanCount;
      kabupatenList = kabupatenParam
        ? kabupatenParam
            .split(",")
            .map((k) => k.trim())
            .filter(Boolean)
        : ["Sleman"];
      riverLengthKm =
        riverLengthParam !== null && Number.isFinite(Number(riverLengthParam))
          ? Number(riverLengthParam)
          : undefined;
      sourceContext = "query_custom";
    } else {
      const hhmm = isoToHhmm(state.currentTime);
      const snap = computeScenarioImpactsAt(hhmm, state.seed);
      if (snap.bantul && snap.combined) {
        hazardType = "banjir";
        affectedPeople = snap.combined.affectedPeople;
        displacedPeople = snap.combined.displacedPeople;
        injuredPeople = snap.combined.injuredPeople;
        householdsAffected = snap.combined.householdsAffected;
        childrenCount = snap.combined.vulnerable.totalAnak;
        kalurahanCount = snap.combined.kalurahanCount;
        kabupatenList = snap.combined.kabupatenList;
        sourceContext = `world_${hhmm}_combined`;
      } else {
        const sleman = snap.sleman ?? computeScenarioSlemanImpact(state.seed);
        const lahar = computeScenarioLahar(state.seed);
        hazardType = "lahar_dingin";
        affectedPeople = sleman.affectedPeople;
        displacedPeople = sleman.displacedPeople;
        injuredPeople = sleman.injuredPeople;
        householdsAffected = sleman.householdsAffected;
        childrenCount = sleman.vulnerable.totalAnak;
        kalurahanCount = sleman.kalurahanCount;
        kabupatenList = sleman.kabupatenList;
        riverLengthKm = lahar.activeReachKm;
        sourceContext = `world_${hhmm}_sleman`;
      }
    }

    const mmi =
      mmiParam !== null && Number.isFinite(Number(mmiParam))
        ? Number(mmiParam)
        : mmiDefault;

    const capacitySummary = await loadAvailableCapacityFromDb(db, kabupatenList);
    const profile = computeNeedsProfile({
      hazardType,
      affectedPeople,
      displacedPeople,
      injuredPeople,
      householdsAffected,
      childrenCount,
      kalurahanCount,
      kabupatenList,
      mmi,
      riverLengthKm,
      sitesCount,
      sarSites,
      capacitySummary,
    });

    return NextResponse.json({
      ok: true,
      sourceContext,
      worldTime: state.currentTime,
      seed: state.seed,
      hazardProfiles: Object.values(HAZARD_PROFILE_META),
      profile,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Gagal menghitung profil kebutuhan.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const raw = (await request.json()) as unknown;
    const parsed = NeedsPostSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Parameter profil kebutuhan tidak valid.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const { db } = await getReadyDb();
    const existingOrgs = await db.select({ id: orgUnits.id }).from(orgUnits).limit(1);
    if (existingOrgs.length === 0) {
      await seedDatabase(db);
    }
    const state = await getWorldState(db);
    const data = parsed.data;
    const kabupatenList =
      data.kabupatenList && data.kabupatenList.length > 0
        ? data.kabupatenList
        : ["Sleman"];

    const { live, ...profileInput } = data;
    const overlay = live === true ? await loadLiveCapacityOverlay() : undefined;
    const capacitySummary = await loadAvailableCapacityFromDb(db, kabupatenList, { overlay });
    const profile = computeNeedsProfile({
      ...profileInput,
      kabupatenList,
      capacitySummary,
    });

    return NextResponse.json({
      ok: true,
      worldTime: state.currentTime,
      seed: state.seed,
      hazardProfiles: Object.values(HAZARD_PROFILE_META),
      profile,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Gagal memproses kalkulasi kebutuhan.",
      },
      { status: 500 }
    );
  }
}
