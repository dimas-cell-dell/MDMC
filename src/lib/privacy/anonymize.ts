/**
 * N21-3 — primitif anonimisasi bersama (retensi terjadwal dan penghapusan atas permintaan subjek data).
 *
 * Anonimisasi = mengganti pengenal dengan label tetap, bukan menghapus baris, sehingga catatan operasional
 * (status, hasil konfirmasi, jejak audit berbasis id pseudonim) tetap utuh. Baris audit TIDAK pernah disentuh.
 * Fungsi bekerja pada klien libsql `opsDb` dan mendukung `dryRun` (hanya menghitung).
 */
import type { Client } from "@libsql/client";

export const ANONYMOUS_ASSIGNEE_NAME = "Relawan (dianonimkan)";
export const ANONYMOUS_REPORTER_NAME = "Pelapor (dianonimkan)";
export const ANONYMOUS_USER_DISPLAY_NAME = "Pengguna (dianonimkan)";

/** Nama terlalu pendek tidak dicari-ganti di teks linimasa (risiko merusak kata lain). */
const MIN_SCRUB_NAME_LENGTH = 3;

export interface AssignmentAnonymizeResult {
  changed: boolean;
  timelineRows: number;
}

export async function anonymizeAssignmentById(
  client: Client,
  id: string,
  dryRun: boolean
): Promise<AssignmentAnonymizeResult> {
  const found = await client.execute({
    sql: `SELECT incident_id, assignee_name, assignee_contact, notes FROM verification_assignments WHERE id = ?`,
    args: [id],
  });
  const row = found.rows[0];
  if (!row) return { changed: false, timelineRows: 0 };
  const name = String(row.assignee_name);
  const already = name === ANONYMOUS_ASSIGNEE_NAME && row.assignee_contact === null && row.notes === null;
  if (already) return { changed: false, timelineRows: 0 };

  const incidentId = String(row.incident_id);
  const scrub = name !== ANONYMOUS_ASSIGNEE_NAME && name.length >= MIN_SCRUB_NAME_LENGTH;
  const timelineWhere = `incident_id = ? AND event_type LIKE 'GROUND_CHECK_%' AND (instr(summary, ?) > 0 OR instr(source_name, ?) > 0)`;

  let timelineRows = 0;
  if (scrub) {
    if (dryRun) {
      const counted = await client.execute({
        sql: `SELECT COUNT(*) AS n FROM live_incident_timeline WHERE ${timelineWhere}`,
        args: [incidentId, name, name],
      });
      timelineRows = Number(counted.rows[0].n);
    } else {
      const res = await client.execute({
        sql: `UPDATE live_incident_timeline SET summary = REPLACE(summary, ?, ?), source_name = REPLACE(source_name, ?, ?) WHERE ${timelineWhere}`,
        args: [name, ANONYMOUS_ASSIGNEE_NAME, name, ANONYMOUS_ASSIGNEE_NAME, incidentId, name, name],
      });
      timelineRows = res.rowsAffected;
    }
  }
  if (!dryRun) {
    await client.execute({
      sql: `UPDATE verification_assignments SET assignee_name = ?, assignee_contact = NULL, notes = NULL WHERE id = ?`,
      args: [ANONYMOUS_ASSIGNEE_NAME, id],
    });
  }
  return { changed: true, timelineRows };
}

export interface UserAnonymizeResult {
  changed: boolean;
  sessions: number;
  consents: number;
}

/** Menganonimkan akun: nama pengguna/tampilan diganti, hash dikosongkan, dinonaktifkan, sesi & persetujuan dihapus. */
export async function anonymizeUserById(
  client: Client,
  id: string,
  nowIso: string,
  dryRun: boolean
): Promise<UserAnonymizeResult> {
  const found = await client.execute({ sql: `SELECT display_name FROM users WHERE id = ?`, args: [id] });
  const row = found.rows[0];
  if (!row || String(row.display_name) === ANONYMOUS_USER_DISPLAY_NAME) {
    return { changed: false, sessions: 0, consents: 0 };
  }
  const sessions = await client.execute({ sql: `SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?`, args: [id] });
  const consents = await client.execute({ sql: `SELECT COUNT(*) AS n FROM consent_records WHERE subject_ref = ?`, args: [id] });
  const result = { changed: true, sessions: Number(sessions.rows[0].n), consents: Number(consents.rows[0].n) };
  if (dryRun) return result;
  await client.batch(
    [
      {
        sql: `UPDATE users SET username = ?, display_name = ?, password_hash = NULL, status = 'nonaktif', must_change_password = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
        args: [`anon-${id}`, ANONYMOUS_USER_DISPLAY_NAME, nowIso, id],
      },
      { sql: `DELETE FROM sessions WHERE user_id = ?`, args: [id] },
      { sql: `DELETE FROM consent_records WHERE subject_ref = ?`, args: [id] },
      // N21-4: alamat kanal notifikasi (data pribadi) dan riwayat kotak keluar penerima ikut dihapus.
      { sql: `DELETE FROM notification_endpoints WHERE recipient_id = ?`, args: [id] },
      { sql: `DELETE FROM notification_outbox WHERE recipient_id = ?`, args: [id] },
    ],
    "write"
  );
  return result;
}

/** Jumlah `admin_pusat` aktif selain `excludeIds` (penjaga agar akun admin terakhir tidak pernah dianonimkan). */
export async function countOtherActiveAdmins(client: Client, excludeIds: readonly string[]): Promise<number> {
  const placeholders = excludeIds.map(() => "?").join(", ");
  const res = await client.execute({
    sql: `SELECT COUNT(*) AS n FROM users WHERE role_id = 'admin_pusat' AND status = 'aktif'${
      excludeIds.length > 0 ? ` AND id NOT IN (${placeholders})` : ""
    }`,
    args: [...excludeIds],
  });
  return Number(res.rows[0].n);
}
