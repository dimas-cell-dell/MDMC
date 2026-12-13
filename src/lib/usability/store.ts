import { randomUUID } from "node:crypto";
import type { MdisDb } from "@/db";
import { clientOfDb } from "@/lib/audit/opsAudit";
import { USABILITY_TASKS, scoreSus, type UsabilitySubmission } from "./sus";

export const MAX_USABILITY_SESSIONS = 2000;

export async function countSessions(db: MdisDb): Promise<number> {
  return Number((await clientOfDb(db).execute("SELECT COUNT(*) AS n FROM usability_sessions")).rows[0].n);
}

/** Menyimpan satu sesi anonim; mengembalikan skor SUS. Id acak tanpa kaitan dengan orang/perangkat. */
export async function insertSession(db: MdisDb, submission: UsabilitySubmission, nowIso: string = new Date().toISOString()): Promise<{ id: string; susScore: number }> {
  const susScore = scoreSus(submission.answers);
  const id = `us_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  await clientOfDb(db).execute({
    sql: "INSERT INTO usability_sessions (id, created_at, group_label, sus_score, answers_json, tasks_json) VALUES (?, ?, ?, ?, ?, ?)",
    args: [id, nowIso, submission.group, susScore, JSON.stringify(submission.answers), JSON.stringify(submission.tasks)],
  });
  return { id, susScore };
}

export interface TaskAggregate {
  taskId: string;
  title: string;
  attempts: number;
  /** Persen (bilangan bulat) atau `null` bila tidak ada percobaan. */
  successRate: number | null;
  medianSeconds: number | null;
}

export interface UsabilityAggregate {
  participants: number;
  averageSus: number | null;
  medianSus: number | null;
  tasks: TaskAggregate[];
  hardestTask: TaskAggregate | null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export async function aggregateUsability(db: MdisDb): Promise<UsabilityAggregate> {
  const res = await clientOfDb(db).execute("SELECT sus_score, tasks_json FROM usability_sessions");
  const scores: number[] = [];
  const perTask = new Map<string, { success: number; attempts: number; seconds: number[] }>();
  for (const row of res.rows) {
    scores.push(Number(row.sus_score));
    try {
      const tasks = JSON.parse(String(row.tasks_json)) as Array<{ taskId: string; seconds: number; success: boolean }>;
      for (const task of tasks) {
        const bucket = perTask.get(task.taskId) ?? { success: 0, attempts: 0, seconds: [] };
        bucket.attempts += 1;
        if (task.success) bucket.success += 1;
        bucket.seconds.push(task.seconds);
        perTask.set(task.taskId, bucket);
      }
    } catch {
      // baris korup diabaikan pada agregat tugas
    }
  }
  const tasks: TaskAggregate[] = USABILITY_TASKS.map((task) => {
    const bucket = perTask.get(task.id);
    return {
      taskId: task.id,
      title: task.title,
      attempts: bucket?.attempts ?? 0,
      successRate: bucket && bucket.attempts > 0 ? Math.round((bucket.success / bucket.attempts) * 100) : null,
      medianSeconds: bucket ? median(bucket.seconds) : null,
    };
  });
  const attempted = tasks.filter((t) => t.successRate !== null);
  const hardestTask =
    attempted.length === 0
      ? null
      : [...attempted].sort(
          (a, b) => (a.successRate as number) - (b.successRate as number) || (b.medianSeconds ?? 0) - (a.medianSeconds ?? 0) || a.taskId.localeCompare(b.taskId)
        )[0];
  const average = scores.length === 0 ? null : Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
  return { participants: scores.length, averageSus: average, medianSus: median(scores), tasks, hardestTask };
}