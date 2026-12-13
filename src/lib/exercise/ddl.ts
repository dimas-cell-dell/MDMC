/** N22-3 - tabel Mode Latihan (hanya simDb; dikosongkan oleh reset dunia; tidak pernah menulis `world_events`). */
export const EXERCISE_SIM_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS sim_exercise (
    id TEXT PRIMARY KEY,
    scenario_id TEXT NOT NULL,
    variation INTEGER NOT NULL,
    seed INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'berjalan',
    current_index INTEGER NOT NULL DEFAULT 0,
    created_by_role TEXT NOT NULL,
    created_world_time TEXT NOT NULL,
    updated_world_time TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sim_exercise_decision (
    exercise_id TEXT NOT NULL,
    inject_index INTEGER NOT NULL,
    option_id TEXT NOT NULL,
    decided_at_inject INTEGER NOT NULL,
    viewed_rule INTEGER NOT NULL DEFAULT 0,
    violation TEXT,
    decided_world_time TEXT NOT NULL,
    PRIMARY KEY (exercise_id, inject_index)
  )`,
];