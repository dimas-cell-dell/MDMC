import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { orgUnits } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { hhmmToIso, hhmmToMinutes, isValidHhmm, isoToHhmm } from "@/lib/time";
import { getWorldState } from "@/lib/world/clock";
import { loadPersistedClassApproval } from "@/lib/world/simSnapshots";
import {
  evaluateResponseClass,
  evaluateScenarioResponseClassAt,
  extractCoreNeedsFromProfile,
  loadOperationalCapacityFromDb,
  type ResponseClassCode,
} from "@/lib/engines/responseClass";
import { computeNeedsProfile } from "@/lib/engines/needsProfile";
import { NO_APPROVED_RULE_NOTICE, rulesFor } from "@/lib/engines/rules";

const KelasResponsPostSchema = z.object({
  eventId: z.string().min(1).max(120).optional(),
  hazardType: z.enum([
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
  ]),
  affectedPeople: z.number().min(0).max(5_000_000),
  displacedPeople: z.number().min(0).max(5_000_000).optional(),
  injuredPeople: z.number().min(0).max(500_000).optional(),
  kalurahanCount: z.number().int().min(0).max(500),
  kabupatenList: z.array(z.string().min(1)).optional(),
  provinsiCount: z.number().int().min(1).max(38).optional(),
  mmi: z.number().min(1).max(12).optional(),
  riverLengthKm: z.number().min(0).max(200).optional(),
  dataStatus: z.enum(["LIVE", "SIMULASI"]).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const { db } = await getReadyDb();
    const existingOrgs = await db.select({ id: orgUnits.id }).from(orgUnits).limit(1);
    if (existingOrgs.length === 0) {
      await seedDatabase(db);
    }

    const state = await getWorldState(db);
    const sp = request.nextUrl.searchParams;
    const atParam = sp.get("at");
    const eventId = sp.get("eventId")?.trim() || "evt-diy-2026-12-07";

    const hhmm =
      atParam && isValidHhmm(atParam) ? atParam : isoToHhmm(state.currentTime);
    const mins = hhmmToMinutes(hhmm);

    const persisted = await loadPersistedClassApproval(db, eventId);
    const worldDerivedApproved: ResponseClassCode | null =
      mins >= hhmmToMinutes("13:20")
        ? "B"
        : mins >= hhmmToMinutes("09:30")
          ? "C"
          : null;

    // Jika parameter `at` eksplisit dipakai untuk inspeksi titik waktu (mis. 09:30 vs 13:20),
    // gunakan status titik waktu tsb; jika mengikuti jam dunia, pakai persetujuan tersimpan bila ada.
    const activeApprovedClass: ResponseClassCode | null = atParam
      ? worldDerivedApproved
      : (persisted?.approvedClass ?? worldDerivedApproved);

    const proposedAtIso =
      mins >= hhmmToMinutes("13:00")
        ? hhmmToIso("13:00")
        : mins >= hhmmToMinutes("09:00")
          ? hhmmToIso("09:00")
          : undefined;
    const approvedAtIso =
      activeApprovedClass === "B"
        ? hhmmToIso("13:20")
        : activeApprovedClass === "C" && mins < hhmmToMinutes("13:00")
          ? hhmmToIso("09:30")
          : null;

    const evaluation = await evaluateScenarioResponseClassAt(
      db,
      hhmm,
      state.seed,
      {
        currentApprovedClass: activeApprovedClass,
        proposedAtIso,
        approvedAtIso,
        nowIso: hhmmToIso(hhmm),
      }
    );

    const ruleLevel =
      evaluation.proposedClass === "A"
        ? "pusat"
        : evaluation.proposedClass === "B"
          ? "wilayah"
          : "daerah";
    const approvedRules = await rulesFor(db, {
      decision: "kelas_respons",
      level: ruleLevel,
    });

    return NextResponse.json({
      ok: true,
      eventId,
      worldTime: state.currentTime,
      hhmm,
      seed: state.seed,
      activeApprovedClass,
      persistedApproval: persisted,
      evaluation,
      approvedRules: approvedRules.rules,
      ruleNotice: approvedRules.hasApprovedRules
        ? `${approvedRules.rules.length} aturan DISAHKAN (demo) aktif sebagai dasar penetapan Kelas ${evaluation.proposedClass}.`
        : NO_APPROVED_RULE_NOTICE,
      internalLabel: "Internal MDMC (usulan)",
      officialStatus: null,
      dataStatus: "SIMULASI",
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengevaluasi Kelas Respons MDMC.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: "Body JSON evaluasi Kelas Respons tidak valid." },
        { status: 400 }
      );
    }

    const parsed = KelasResponsPostSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Parameter evaluasi Kelas Respons insiden tidak valid.",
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
    const eventId = data.eventId?.trim() || "evt-diy-2026-12-07";
    const kabupatenList =
      data.kabupatenList && data.kabupatenList.length > 0
        ? data.kabupatenList
        : ["Sleman"];

    const profile = computeNeedsProfile({
      hazardType: data.hazardType,
      affectedPeople: data.affectedPeople,
      displacedPeople: data.displacedPeople,
      injuredPeople: data.injuredPeople,
      kalurahanCount: Math.max(1, data.kalurahanCount),
      kabupatenList,
      mmi: data.mmi,
      riverLengthKm: data.riverLengthKm,
    });

    const coreRequired = extractCoreNeedsFromProfile(profile);
    const [daerahCapacity, wilayahCapacity, persisted] = await Promise.all([
      loadOperationalCapacityFromDb(db, kabupatenList),
      loadOperationalCapacityFromDb(db),
      loadPersistedClassApproval(db, eventId),
    ]);

    const evaluation = evaluateResponseClass({
      kabupatenList,
      provinsiCount: data.provinsiCount ?? 1,
      affectedPeople: profile.inputSummary.affectedPeople,
      displacedPeople: profile.inputSummary.displacedPeople,
      injuredPeople: profile.inputSummary.injuredPeople,
      kalurahanCount: profile.inputSummary.kalurahanCount,
      coreRequired,
      daerahCapacity,
      wilayahCapacity,
      currentApprovedClass: persisted?.approvedClass ?? null,
    });

    const ruleLevel =
      evaluation.proposedClass === "A"
        ? "pusat"
        : evaluation.proposedClass === "B"
          ? "wilayah"
          : "daerah";
    const approvedRules = await rulesFor(db, {
      decision: "kelas_respons",
      level: ruleLevel,
    });

    return NextResponse.json({
      ok: true,
      eventId,
      worldTime: state.currentTime,
      activeApprovedClass: persisted?.approvedClass ?? null,
      persistedApproval: persisted,
      evaluation,
      approvedRules: approvedRules.rules,
      ruleNotice: approvedRules.hasApprovedRules
        ? `${approvedRules.rules.length} aturan DISAHKAN (demo) aktif sebagai dasar penetapan Kelas ${evaluation.proposedClass}.`
        : NO_APPROVED_RULE_NOTICE,
      internalLabel: "Internal MDMC (usulan)",
      officialStatus: null,
      dataStatus: data.dataStatus ?? "SIMULASI",
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengevaluasi Kelas Respons untuk insiden terpilih.",
      },
      { status: 500 }
    );
  }
}
