/**
 * N25-8 - penyimpanan status kartu tindakan (opsDb). Status adalah keputusan MANUSIA (dikerjakan/selesai/tunda +
 * alasan, siapa, kapan); mesin tidak pernah mengubahnya. Alasan tunda tersimpan di sini, TIDAK disalin ke audit.
 */
import { eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { actionCardState } from "@/db/schema";
import type { ActionCard, ActionCardCommand, ActionCardState, ActionCardStateRecord } from "./actionTypes";

export const MAX_REASON_LENGTH = 500;

export type CommandVerdict = { ok: true; next: ActionCardState } | { ok: false; code: "ALASAN_WAJIB" | "TRANSISI_TIDAK_SAH"; message: string };

/** Transisi status yang sah. Perintah samping (ground_check, kotak_keluar) tidak mengubah status. */
export function validateCardCommand(current: ActionCardState, command: ActionCardCommand, reason: string | null): CommandVerdict {
  switch (command) {
    case "dikerjakan":
      return current === "BARU" || current === "DITUNDA"
        ? { ok: true, next: "DIKERJAKAN" }
        : { ok: false, code: "TRANSISI_TIDAK_SAH", message: `Kartu berstatus ${current} tidak dapat ditandai dikerjakan.` };
    case "selesai":
      return current === "SELESAI"
        ? { ok: false, code: "TRANSISI_TIDAK_SAH", message: "Kartu sudah selesai." }
        : { ok: true, next: "SELESAI" };
    case "tunda":
      if (!reason || reason.trim().length === 0) return { ok: false, code: "ALASAN_WAJIB", message: "Menunda kartu wajib disertai alasan." };
      return current === "SELESAI"
        ? { ok: false, code: "TRANSISI_TIDAK_SAH", message: "Kartu yang sudah selesai tidak dapat ditunda." }
        : { ok: true, next: "DITUNDA" };
    case "buka_kembali":
      return current === "SELESAI" || current === "DITUNDA"
        ? { ok: true, next: "BARU" }
        : { ok: false, code: "TRANSISI_TIDAK_SAH", message: "Hanya kartu selesai/ditunda yang dapat dibuka kembali." };
    default:
      return { ok: false, code: "TRANSISI_TIDAK_SAH", message: "Perintah tidak mengubah status kartu." };
  }
}

export interface StoredCardState extends ActionCardStateRecord {
  byUserId: string | null;
  outboxStatus: string | null;
  assignmentId: string | null;
}

export async function getCardStates(db: MdisDb, incidentId: string): Promise<Map<string, StoredCardState>> {
  const rows = await db.select().from(actionCardState).where(eq(actionCardState.incidentId, incidentId));
  const map = new Map<string, StoredCardState>();
  for (const r of rows) {
    map.set(r.cardId, {
      cardId: r.cardId,
      incidentId: r.incidentId,
      state: r.state as ActionCardState,
      reason: r.reason,
      byRole: r.byRole,
      at: r.updatedAt,
      byUserId: r.byUserId,
      outboxStatus: r.outboxStatus,
      assignmentId: r.assignmentId,
    });
  }
  return map;
}

export interface SetCardStateInput extends ActionCardStateRecord {
  byUserId?: string | null;
  outboxStatus?: string | null;
  assignmentId?: string | null;
}

/** Upsert idempoten per kartu. Kolom samping (outbox/penugasan) dipertahankan bila tidak diberikan. */
export async function setCardState(db: MdisDb, input: SetCardStateInput): Promise<void> {
  const existing = (await db.select().from(actionCardState).where(eq(actionCardState.cardId, input.cardId)).limit(1))[0];
  const row = {
    cardId: input.cardId,
    incidentId: input.incidentId,
    state: input.state,
    reason: input.reason,
    byRole: input.byRole,
    byUserId: input.byUserId ?? null,
    outboxStatus: input.outboxStatus ?? existing?.outboxStatus ?? null,
    assignmentId: input.assignmentId ?? existing?.assignmentId ?? null,
    updatedAt: input.at,
  };
  if (existing) {
    await db.update(actionCardState).set(row).where(eq(actionCardState.cardId, input.cardId));
  } else {
    await db.insert(actionCardState).values(row);
  }
}

/** Menggabungkan status tersimpan ke kartu hasil mesin (kartu tanpa catatan tetap BARU). */
export function mergeCardStates(cards: ActionCard[], states: Map<string, StoredCardState>): ActionCard[] {
  return cards.map((c) => {
    const s = states.get(c.id);
    if (!s) return c;
    return { ...c, state: s.state, stateNote: { by: s.byRole, at: s.at } };
  });
}
