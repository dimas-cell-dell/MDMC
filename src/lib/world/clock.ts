import { eq, sql } from "drizzle-orm";
import type { MdisDb } from "@/db";
import {
  assessments,
  auditLogs,
  commandPosts,
  fictionalPersonnel,
  fieldReports,
  governanceRules,
  hoaxReports,
  laneCoordinations,
  laneInstructions,
  laneReportUps,
  lazismuDistributions,
  lazismuDonations,
  lazismuReports,
  mealFeedbacks,
  qrdDispatches,
  ruleDocuments,
  simSnapshots,
  sitrepReports,
  volunteerAssignments,
  worldEvents,
  worldState,
  type WorldEventRow,
  type WorldStateRow,
} from "@/db/schema";
import {
  WORLD_START_ISO,
  hhmmToIso,
  hhmmToMinutes,
  isoToDate,
  isoToHhmm,
} from "@/lib/time";
import { emitEvent } from "./bus";
import { WORLD_TIMELINE } from "./timeline";

export async function getWorldState(db: MdisDb): Promise<WorldStateRow> {
  const rows = await db
    .select()
    .from(worldState)
    .where(eq(worldState.id, 1))
    .limit(1);

  if (rows[0]) {
    return rows[0];
  }

  const inserted = await db
    .insert(worldState)
    .values({
      id: 1,
      seed: 2026,
      currentTime: WORLD_START_ISO,
      lastBeat: "init",
      mode: "simulasi",
      updatedAt: WORLD_START_ISO,
    })
    .onConflictDoNothing()
    .returning();

  if (inserted[0]) {
    return inserted[0];
  }

  const retry = await db
    .select()
    .from(worldState)
    .where(eq(worldState.id, 1))
    .limit(1);
  return retry[0] as WorldStateRow;
}

export async function worldNow(db: MdisDb): Promise<Date> {
  const state = await getWorldState(db);
  return isoToDate(state.currentTime);
}

export async function resetWorld(db: MdisDb, seed = 2026): Promise<void> {
  const normalizedSeed = Math.trunc(seed);

  // Hapus hanya state dunia simulasi; live_cache tidak disentuh (isolasi penuh Mode Live)
  await db.delete(worldEvents);
  await db.delete(auditLogs).where(eq(auditLogs.mode, "simulasi"));
  await db.delete(simSnapshots);
  await db.delete(laneCoordinations);
  await db.delete(laneInstructions);
  await db.delete(laneReportUps);
  await db.delete(qrdDispatches);
  await db.delete(commandPosts);
  await db.delete(volunteerAssignments);
  await db.delete(fieldReports);
  await db.delete(assessments);
  await db.delete(sitrepReports);
  await db.delete(hoaxReports);
  await db.delete(mealFeedbacks);
  await db.delete(lazismuDonations);
  await db.delete(lazismuDistributions);
  await db.delete(lazismuReports);
  // N22-2: ruang kerja pascabencana Mode Simulasi ikut direset bersama dunia (bukan world_events).
  // Notifikasi pengerahan QRD per unit (Simulasi) ikut direset; versi Live (`live_unit_notices`) ada di opsDb.
  await db.run(sql`DELETE FROM unit_notices`);
  await db.run(sql`DELETE FROM sim_aar`);
  await db.run(sql`DELETE FROM sim_recovery`);
  await db.run(sql`DELETE FROM sim_exercise`);
  await db.run(sql`DELETE FROM sim_exercise_decision`);
  await db.run(sql`DELETE FROM sim_meeting_item`);
  await db.run(sql`DELETE FROM sim_meeting`);
  await db.run(sql`DELETE FROM sim_citizen_report`);
  await db
    .update(fictionalPersonnel)
    .set({ assignmentStatus: "siaga" });
  await db.delete(ruleDocuments).where(eq(ruleDocuments.isSeed, false));
  await db.delete(governanceRules).where(eq(governanceRules.isSeed, false));
  await db
    .update(governanceRules)
    .set({
      status: "USULAN",
      ratifiedByRole: null,
      ratifiedByJabatan: null,
      ratifiedAtWorldTime: null,
    })
    .where(eq(governanceRules.isSeed, true));

  const existing = await db
    .select({ id: worldState.id })
    .from(worldState)
    .where(eq(worldState.id, 1))
    .limit(1);

  if (existing.length === 0) {
    await db.insert(worldState).values({
      id: 1,
      seed: normalizedSeed,
      currentTime: WORLD_START_ISO,
      lastBeat: "init",
      mode: "simulasi",
      updatedAt: WORLD_START_ISO,
    });
  } else {
    await db
      .update(worldState)
      .set({
        seed: normalizedSeed,
        currentTime: WORLD_START_ISO,
        lastBeat: "init",
        mode: "simulasi",
        updatedAt: WORLD_START_ISO,
      })
      .where(eq(worldState.id, 1));
  }
}

export async function advanceTo(
  db: MdisDb,
  hhmm: string
): Promise<WorldEventRow[]> {
  const targetMinutes = hhmmToMinutes(hhmm);
  const targetIso = hhmmToIso(hhmm);
  const state = await getWorldState(db);
  const currentMinutes = hhmmToMinutes(isoToHhmm(state.currentTime));

  // Idempoten: jika target < jam sekarang, jangan mundurkan jam atau memicu ulang
  if (targetMinutes < currentMinutes) {
    return [];
  }

  const emittedAll: WorldEventRow[] = [];
  let latestTime = state.currentTime;
  let latestBeat = state.lastBeat;

  for (const beat of WORLD_TIMELINE) {
    const beatMinutes = hhmmToMinutes(beat.time);
    if (beatMinutes > targetMinutes) {
      break;
    }

    const causeKey = `beat:${beat.time}:${beat.beat}`;
    const existing = await db
      .select({ id: worldEvents.id })
      .from(worldEvents)
      .where(eq(worldEvents.causeKey, causeKey))
      .limit(1);

    if (existing.length > 0) {
      continue;
    }

    const beatIso = hhmmToIso(beat.time);
    await db
      .update(worldState)
      .set({
        currentTime: beatIso,
        lastBeat: beat.beat,
        updatedAt: beatIso,
      })
      .where(eq(worldState.id, 1));

    const payload = beat.buildPayload(state.seed);
    const created = await emitEvent(
      db,
      beat.eventType,
      payload,
      beat.actorRole,
      undefined,
      {
        causeKey,
        worldTimeOverride: beatIso,
      }
    );

    emittedAll.push(...created);
    latestTime = beatIso;
    latestBeat = beat.beat;
  }

  // Pastikan jam dunia maju tepat ke targetIso bila target >= latestTime
  if (targetMinutes > hhmmToMinutes(isoToHhmm(latestTime))) {
    await db
      .update(worldState)
      .set({
        currentTime: targetIso,
        lastBeat: latestBeat,
        updatedAt: targetIso,
      })
      .where(eq(worldState.id, 1));
  }

  return emittedAll;
}
