import type { MdisDb } from "@/db";
import { clientOfDb } from "@/lib/audit/opsAudit";
import type { ExerciseDecision } from "@/lib/engines/exercise";

export type ExerciseStatus = "berjalan" | "selesai";

export interface ExerciseRow {
  id: string;
  scenarioId: string;
  variation: number;
  seed: number;
  status: ExerciseStatus;
  currentIndex: number;
  createdByRole: string;
  createdWorldTime: string;
  updatedWorldTime: string;
}

export interface StoredDecision extends ExerciseDecision {
  violation: string | null;
  decidedWorldTime: string;
}

function toExercise(row: Record<string, unknown>): ExerciseRow {
  return {
    id: String(row.id),
    scenarioId: String(row.scenario_id),
    variation: Number(row.variation),
    seed: Number(row.seed),
    status: row.status === "selesai" ? "selesai" : "berjalan",
    currentIndex: Number(row.current_index),
    createdByRole: String(row.created_by_role),
    createdWorldTime: String(row.created_world_time),
    updatedWorldTime: String(row.updated_world_time),
  };
}

/** Id deterministik dari jam dunia + urutan (tanpa UUID/acak): `ex_<yyyymmddhhmm>_<n>`. */
export async function createExercise(
  db: MdisDb,
  input: { scenarioId: string; variation: number; seed: number; role: string; nowIso: string }
): Promise<ExerciseRow> {
  const client = clientOfDb(db);
  const count = Number((await client.execute("SELECT COUNT(*) AS n FROM sim_exercise")).rows[0].n);
  const stamp = input.nowIso.replace(/\D/g, "").slice(0, 12);
  const id = `ex_${stamp}_${count + 1}`;
  await client.execute({
    sql: `INSERT INTO sim_exercise (id, scenario_id, variation, seed, status, current_index, created_by_role, created_world_time, updated_world_time)
          VALUES (?, ?, ?, ?, 'berjalan', 0, ?, ?, ?)`,
    args: [id, input.scenarioId, input.variation, input.seed, input.role, input.nowIso, input.nowIso],
  });
  return (await getExercise(db, id)) as ExerciseRow;
}

export async function getExercise(db: MdisDb, id: string): Promise<ExerciseRow | null> {
  const res = await clientOfDb(db).execute({ sql: "SELECT * FROM sim_exercise WHERE id = ?", args: [id] });
  return res.rows[0] ? toExercise(res.rows[0] as unknown as Record<string, unknown>) : null;
}

export async function listExercises(db: MdisDb, limit = 20): Promise<ExerciseRow[]> {
  const res = await clientOfDb(db).execute({ sql: "SELECT * FROM sim_exercise ORDER BY created_world_time DESC, id DESC LIMIT ?", args: [limit] });
  return res.rows.map((row) => toExercise(row as unknown as Record<string, unknown>));
}

export async function listDecisions(db: MdisDb, exerciseId: string): Promise<StoredDecision[]> {
  const res = await clientOfDb(db).execute({ sql: "SELECT * FROM sim_exercise_decision WHERE exercise_id = ? ORDER BY inject_index ASC", args: [exerciseId] });
  return res.rows.map((row) => ({
    injectIndex: Number(row.inject_index),
    optionId: String(row.option_id),
    decidedAtInject: Number(row.decided_at_inject),
    viewedRule: Number(row.viewed_rule) === 1,
    violation: row.violation === null || row.violation === undefined ? null : String(row.violation),
    decidedWorldTime: String(row.decided_world_time),
  }));
}

export async function advanceExercise(db: MdisDb, id: string, nextIndex: number, nowIso: string): Promise<void> {
  await clientOfDb(db).execute({ sql: "UPDATE sim_exercise SET current_index = ?, updated_world_time = ? WHERE id = ?", args: [nextIndex, nowIso, id] });
}

export async function finishExercise(db: MdisDb, id: string, nowIso: string): Promise<void> {
  await clientOfDb(db).execute({ sql: "UPDATE sim_exercise SET status = 'selesai', updated_world_time = ? WHERE id = ?", args: [nowIso, id] });
}

/** `false` bila inject itu sudah diputuskan (kunci primer). */
export async function recordDecision(
  db: MdisDb,
  input: { exerciseId: string; injectIndex: number; optionId: string; decidedAtInject: number; viewedRule: boolean; violation: string | null; nowIso: string }
): Promise<boolean> {
  const res = await clientOfDb(db).execute({
    sql: `INSERT OR IGNORE INTO sim_exercise_decision (exercise_id, inject_index, option_id, decided_at_inject, viewed_rule, violation, decided_world_time)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [input.exerciseId, input.injectIndex, input.optionId, input.decidedAtInject, input.viewedRule ? 1 : 0, input.violation, input.nowIso],
  });
  return res.rowsAffected === 1;
}