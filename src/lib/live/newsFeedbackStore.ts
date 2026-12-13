/**
 * Penyimpanan umpan balik manusia pada berita Live & antrean tinjauan kamus (N20-3).
 *
 * Isolasi: hanya menulis `news_feedback`, `news_dictionary_candidates`, `live_cache` (override siklus hidup,
 * mekanisme yang sama dengan tombol "Tolak" lama), dan `audit_logs_ops` (mode "live"). Semua tabel itu hidup di
 * `opsDb` (N21-1): parameter `db` fungsi-fungsi di sini adalah handle OPS. TIDAK PERNAH menyentuh
 * `world_events` (master I-6), dan tidak mengubah Status Resmi BMKG/PVMBG/BNPB/BPBD (AGENTS.md §4.1).
 *
 * Tidak ada pembelajaran otomatis: kandidat frasa lahir `USULAN`; hanya `decideDictionaryCandidate` (dipanggil
 * rute yang dijaga izin `rule:ratify`) yang dapat mengubahnya, dan hanya yang `DISAHKAN` dimuat ke gerbang berita.
 */

import { createHash } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { newsDictionaryCandidates, newsFeedback } from "@/db/schema";
import { appendOpsAudit } from "@/lib/audit/opsAudit";
import type { RoleDefinition } from "@/lib/auth/roles";
import {
  persistCoordinatorLifecycleOverride,
  readCoordinatorLifecycleOverride,
  removeCoordinatorLifecycleOverride,
} from "@/lib/live/lifecycleOverride";
import {
  DICTIONARY_CANDIDATE_DEFAULTS,
  DICTIONARY_KIND_LABELS,
  DICTIONARY_RATIFICATION_NOTICE,
  NEWS_FEEDBACK_REASON_LABELS,
  canRatifyNewsDictionary,
  extractDictionaryCandidates,
  groupNewsFeedback,
  isDictionaryCandidateKind,
  isDictionaryCandidateStatus,
  isNewsFeedbackReason,
  isRejectingReason,
  summarizeNewsFeedback,
  validateDictionaryPhrase,
  type DictionaryCandidateKind,
  type DictionaryCandidateStatus,
  type NewsFeedbackEntry,
  type NewsFeedbackGroup,
  type NewsFeedbackReason,
  type NewsFeedbackSummary,
} from "@/lib/live/newsFeedback";
import type { LifecycleStatus } from "@/lib/types/incident";

/** Awalan catatan override yang dibuat oleh umpan balik — satu-satunya override yang boleh dicabut otomatis. */
export const NEWS_FEEDBACK_OVERRIDE_NOTE_PREFIX = "Umpan balik manusia";

export const NEWS_FEEDBACK_BLANK_TITLE = "(judul tidak tercatat)";

const MAX_TITLE_LENGTH = 300;
const MAX_SOURCE_LENGTH = 120;
const MAX_HAZARD_LENGTH = 40;

/* -------------------------------------------------------------------------------------------------
 * Sanitasi potret
 * ----------------------------------------------------------------------------------------------- */

/** Membuang markup, merapikan spasi, dan membatasi panjang teks potret yang dikirim klien. */
export function sanitizeSnapshotText(raw: unknown, maxLength: number): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/[<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .trim();
}

function sanitizeHazard(raw: unknown): string {
  const text = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return text.length <= MAX_HAZARD_LENGTH && /^[a-z_]*$/.test(text) ? text : "";
}

function sanitizeIso(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const text = raw.trim().slice(0, 40);
  return Number.isFinite(Date.parse(text)) ? text : "";
}

export function feedbackIdFor(incidentId: string, roleId: string): string {
  const digest = createHash("sha256").update(`${incidentId}|${roleId}`).digest("hex").slice(0, 16);
  return `nfb_${digest}`;
}

/* -------------------------------------------------------------------------------------------------
 * Audit
 * ----------------------------------------------------------------------------------------------- */

async function writeAudit(
  db: MdisDb,
  entry: {
    nowIso: string;
    role: RoleDefinition;
    action: string;
    entityType: string;
    entityId: string;
    detail: Record<string, unknown>;
  }
): Promise<void> {
  await appendOpsAudit(db, {
    at: entry.nowIso,
    actorRole: entry.role.id,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    detail: entry.detail,
  });
}

/* -------------------------------------------------------------------------------------------------
 * Umpan balik
 * ----------------------------------------------------------------------------------------------- */

function toEntry(row: typeof newsFeedback.$inferSelect): NewsFeedbackEntry | null {
  if (!isNewsFeedbackReason(row.reason)) return null;
  return {
    id: row.id,
    incidentId: row.incidentId,
    incidentTitle: row.incidentTitle,
    hazardType: row.hazardType,
    sourceName: row.sourceName,
    occurredAt: row.incidentOccurredAt,
    reason: row.reason,
    reportedByRole: row.reportedByRole,
    createdAt: row.createdAt,
  };
}

/** Umpan balik (terlama dahulu). `incidentId` membatasi pada satu insiden. */
export async function listNewsFeedback(
  db: MdisDb,
  filter: { incidentId?: string } = {}
): Promise<NewsFeedbackEntry[]> {
  const query = db.select().from(newsFeedback);
  const rows = await (filter.incidentId === undefined
    ? query
    : query.where(eq(newsFeedback.incidentId, filter.incidentId))
  ).orderBy(asc(newsFeedback.createdAt), asc(newsFeedback.id));
  return rows.map(toEntry).filter((entry): entry is NewsFeedbackEntry => entry !== null);
}

/**
 * Menyelaraskan penolakan insiden dengan umpan balik yang ada: ada ≥ 1 umpan balik menolak ⇒ insiden ditandai
 * `DITOLAK_NON_KEJADIAN` (override koordinator); tidak ada lagi ⇒ override HASIL umpan balik dicabut (override
 * koordinator manual tidak disentuh). Mengembalikan status siklus hidup override yang berlaku (atau `null`).
 */
async function syncRejection(
  db: MdisDb,
  incidentId: string,
  role: RoleDefinition,
  reason: NewsFeedbackReason,
  nowIso: string
): Promise<LifecycleStatus | null> {
  const rows = await db.select().from(newsFeedback).where(eq(newsFeedback.incidentId, incidentId));
  const hasRejecting = rows.some((row) => isRejectingReason(row.reason));
  const current = await readCoordinatorLifecycleOverride(db, incidentId);

  if (hasRejecting) {
    if (!current || current.lifecycleStatus !== "DITOLAK_NON_KEJADIAN") {
      await persistCoordinatorLifecycleOverride(db, {
        incidentId,
        lifecycleStatus: "DITOLAK_NON_KEJADIAN",
        role,
        note: `${NEWS_FEEDBACK_OVERRIDE_NOTE_PREFIX} (${NEWS_FEEDBACK_REASON_LABELS[reason]}) oleh ${role.jabatan} (${role.unit}).`,
        nowIso,
      });
    }
    return "DITOLAK_NON_KEJADIAN";
  }

  if (
    current &&
    current.lifecycleStatus === "DITOLAK_NON_KEJADIAN" &&
    current.note.startsWith(NEWS_FEEDBACK_OVERRIDE_NOTE_PREFIX)
  ) {
    await removeCoordinatorLifecycleOverride(db, incidentId);
    return null;
  }
  return current?.lifecycleStatus ?? null;
}

export interface RecordNewsFeedbackInput {
  incidentId: string;
  reason: NewsFeedbackReason;
  role: RoleDefinition;
  incidentTitle?: string;
  hazardType?: string;
  sourceName?: string;
  occurredAt?: string;
  nowIso?: string;
}

export interface RecordNewsFeedbackResult {
  entry: NewsFeedbackEntry;
  /** `true` bila peran yang sama sudah mengirim alasan yang sama (tidak ada perubahan). */
  duplicate: boolean;
  /** Status siklus hidup override yang berlaku sesudah umpan balik (`null` = tidak ada override). */
  lifecycleStatus: LifecycleStatus | null;
}

/**
 * Menyimpan umpan balik satu peran pada satu insiden (idempoten; alasan baru dari peran yang sama menggantikan
 * yang lama), menyelaraskan penolakan insiden, mencatat audit, dan menyegarkan kandidat kamus.
 */
export async function recordNewsFeedback(
  db: MdisDb,
  input: RecordNewsFeedbackInput
): Promise<RecordNewsFeedbackResult> {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const id = feedbackIdFor(input.incidentId, input.role.id);
  const existing = (await db.select().from(newsFeedback).where(eq(newsFeedback.id, id)))[0];
  const duplicate = existing?.reason === input.reason;

  const snapshot = {
    incidentTitle:
      sanitizeSnapshotText(input.incidentTitle, MAX_TITLE_LENGTH) ||
      existing?.incidentTitle ||
      NEWS_FEEDBACK_BLANK_TITLE,
    hazardType: sanitizeHazard(input.hazardType) || existing?.hazardType || "",
    sourceName: sanitizeSnapshotText(input.sourceName, MAX_SOURCE_LENGTH) || existing?.sourceName || "",
    incidentOccurredAt: sanitizeIso(input.occurredAt) || existing?.incidentOccurredAt || "",
  };

  if (!duplicate) {
    const values = {
      id,
      incidentId: input.incidentId,
      ...snapshot,
      reason: input.reason,
      reportedByRole: input.role.id,
      createdAt: nowIso,
    };
    await db
      .insert(newsFeedback)
      .values(values)
      .onConflictDoUpdate({
        target: newsFeedback.id,
        set: { ...snapshot, reason: input.reason, createdAt: nowIso },
      });
  }

  const lifecycleStatus = await syncRejection(db, input.incidentId, input.role, input.reason, nowIso);

  if (!duplicate) {
    await writeAudit(db, {
      nowIso,
      role: input.role,
      action: "news_feedback.submitted",
      entityType: "live_incident",
      entityId: input.incidentId,
      detail: {
        reason: input.reason,
        label: NEWS_FEEDBACK_REASON_LABELS[input.reason],
        previousReason: existing?.reason ?? null,
        lifecycleStatus,
        incidentTitle: snapshot.incidentTitle,
        officialStatusMutated: false,
      },
    });
    await refreshDictionaryCandidates(db, nowIso);
  }

  const entry = (await listNewsFeedback(db, { incidentId: input.incidentId })).find((e) => e.id === id);
  if (!entry) throw new Error("Umpan balik gagal dibaca ulang setelah disimpan.");
  return { entry, duplicate, lifecycleStatus };
}

export interface RevokeNewsFeedbackResult {
  removed: number;
  /** `true` bila penolakan hasil umpan balik ikut dicabut (insiden kembali muncul di peta). */
  lifecycleRestored: boolean;
}

/** Mencabut SELURUH umpan balik satu insiden beserta penolakan hasilnya; keputusan manusia pada kamus tidak disentuh. */
export async function revokeNewsFeedback(
  db: MdisDb,
  input: { incidentId: string; role: RoleDefinition; nowIso?: string }
): Promise<RevokeNewsFeedbackResult> {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const rows = await db.select().from(newsFeedback).where(eq(newsFeedback.incidentId, input.incidentId));
  if (rows.length === 0) return { removed: 0, lifecycleRestored: false };

  await db.delete(newsFeedback).where(eq(newsFeedback.incidentId, input.incidentId));

  const current = await readCoordinatorLifecycleOverride(db, input.incidentId);
  let lifecycleRestored = false;
  if (
    current &&
    current.lifecycleStatus === "DITOLAK_NON_KEJADIAN" &&
    current.note.startsWith(NEWS_FEEDBACK_OVERRIDE_NOTE_PREFIX)
  ) {
    lifecycleRestored = await removeCoordinatorLifecycleOverride(db, input.incidentId);
  }

  await writeAudit(db, {
    nowIso,
    role: input.role,
    action: "news_feedback.revoked",
    entityType: "live_incident",
    entityId: input.incidentId,
    detail: {
      removed: rows.length,
      reasons: rows.map((row) => row.reason),
      lifecycleRestored,
      officialStatusMutated: false,
    },
  });
  await refreshDictionaryCandidates(db, nowIso);
  return { removed: rows.length, lifecycleRestored };
}

/* -------------------------------------------------------------------------------------------------
 * Kandidat kamus
 * ----------------------------------------------------------------------------------------------- */

/**
 * Menyelaraskan tabel kandidat dengan umpan balik terkini: kandidat baru lahir `USULAN`; dukungan/contoh
 * kandidat yang ada diperbarui; kandidat `USULAN` yang tak lagi memenuhi ambang dihapus. Kandidat yang sudah
 * diputuskan manusia (`DISAHKAN`/`DITOLAK`) TIDAK pernah diubah statusnya atau dihapus oleh proses ini.
 */
export async function refreshDictionaryCandidates(db: MdisDb, nowIso?: string): Promise<void> {
  const at = nowIso ?? new Date().toISOString();
  const drafts = extractDictionaryCandidates(await listNewsFeedback(db));
  const existing = await db.select().from(newsDictionaryCandidates);
  const byId = new Map(existing.map((row) => [row.id, row]));
  const draftIds = new Set(drafts.map((draft) => draft.id));

  for (const draft of drafts) {
    const exampleTitlesJson = JSON.stringify(draft.exampleTitles);
    const row = byId.get(draft.id);
    if (!row) {
      await db.insert(newsDictionaryCandidates).values({
        id: draft.id,
        phrase: draft.phrase,
        kind: draft.kind,
        supportCount: draft.supportCount,
        exampleTitlesJson,
        status: "USULAN",
        createdAt: at,
        updatedAt: at,
      });
    } else if (row.supportCount !== draft.supportCount || row.exampleTitlesJson !== exampleTitlesJson) {
      await db
        .update(newsDictionaryCandidates)
        .set({ supportCount: draft.supportCount, exampleTitlesJson, updatedAt: at })
        .where(eq(newsDictionaryCandidates.id, draft.id));
    }
  }

  for (const row of existing) {
    if (row.status === "USULAN" && !draftIds.has(row.id)) {
      await db.delete(newsDictionaryCandidates).where(eq(newsDictionaryCandidates.id, row.id));
    }
  }
}

export interface FilterReviewCandidate {
  id: string;
  phrase: string;
  kind: DictionaryCandidateKind;
  kindLabel: string;
  supportCount: number;
  exampleTitles: string[];
  status: DictionaryCandidateStatus;
  createdAt: string;
  updatedAt: string;
  decidedByRole: string | null;
  decidedByJabatan: string | null;
  decidedAt: string | null;
}

function parseExampleTitles(json: string): string[] {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function toCandidate(row: typeof newsDictionaryCandidates.$inferSelect): FilterReviewCandidate {
  const kind: DictionaryCandidateKind = isDictionaryCandidateKind(row.kind) ? row.kind : "non_alam";
  const status: DictionaryCandidateStatus = isDictionaryCandidateStatus(row.status) ? row.status : "USULAN";
  return {
    id: row.id,
    phrase: row.phrase,
    kind,
    kindLabel: DICTIONARY_KIND_LABELS[kind],
    supportCount: row.supportCount,
    exampleTitles: parseExampleTitles(row.exampleTitlesJson),
    status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    decidedByRole: row.decidedByRole,
    decidedByJabatan: row.decidedByJabatan,
    decidedAt: row.decidedAt,
  };
}

const STATUS_ORDER: Record<DictionaryCandidateStatus, number> = { USULAN: 0, DISAHKAN: 1, DITOLAK: 2 };

export interface FilterReview {
  generatedAt: string;
  summary: NewsFeedbackSummary;
  groups: NewsFeedbackGroup[];
  candidates: FilterReviewCandidate[];
  candidateCounts: Record<DictionaryCandidateStatus, number>;
  /** Apakah peran pemanggil boleh mengesahkan/menolak kandidat (`rule:ratify`). */
  canRatify: boolean;
  minSupport: number;
  /** Banner wajib pada setiap tampilan pengesahan (AGENTS.md §4.3). */
  notice: string;
}

/** Bahan layar "Tinjauan Filter": ringkasan, kelompok per alasan, dan kandidat kamus beserta statusnya. */
export async function buildFilterReview(
  db: MdisDb,
  role: Pick<RoleDefinition, "permissions"> | null
): Promise<FilterReview> {
  const entries = await listNewsFeedback(db);
  const candidates = (await db.select().from(newsDictionaryCandidates))
    .map(toCandidate)
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        b.supportCount - a.supportCount ||
        (a.phrase < b.phrase ? -1 : a.phrase > b.phrase ? 1 : 0)
    );
  const candidateCounts: Record<DictionaryCandidateStatus, number> = { USULAN: 0, DISAHKAN: 0, DITOLAK: 0 };
  for (const candidate of candidates) candidateCounts[candidate.status] += 1;

  return {
    generatedAt: new Date().toISOString(),
    summary: summarizeNewsFeedback(entries),
    groups: groupNewsFeedback(entries, { perGroup: 8 }),
    candidates,
    candidateCounts,
    canRatify: role ? canRatifyNewsDictionary(role) : false,
    minSupport: DICTIONARY_CANDIDATE_DEFAULTS.minSupport,
    notice: DICTIONARY_RATIFICATION_NOTICE,
  };
}

/** Keputusan yang dapat diambil manusia: `USULAN` = membuka kembali kandidat yang ditolak ke antrean. */
export type DictionaryCandidateDecision = DictionaryCandidateStatus;

export type DecideCandidateResult =
  | {
      ok: true;
      candidate: FilterReviewCandidate;
      /** `true` bila kandidat dibuka kembali tetapi tak lagi punya umpan balik pendukung sehingga dihapus dari antrean. */
      removed: boolean;
    }
  | { ok: false; status: 404 | 409 | 422; code: "NOT_FOUND" | "INVALID_TRANSITION" | "INVALID_PHRASE"; error: string };

/**
 * Peralihan yang diizinkan: USULAN→DISAHKAN|DITOLAK; DISAHKAN→DITOLAK (pencabutan persetujuan);
 * DITOLAK→USULAN (dibuka kembali ke antrean, tetap tidak berlaku sebelum disahkan lagi oleh manusia).
 */
const ALLOWED_TRANSITIONS: Record<DictionaryCandidateStatus, readonly DictionaryCandidateStatus[]> = {
  USULAN: ["DISAHKAN", "DITOLAK"],
  DISAHKAN: ["DITOLAK"],
  DITOLAK: ["USULAN"],
};

const DECISION_AUDIT_ACTION: Record<DictionaryCandidateDecision, string> = {
  DISAHKAN: "news_dictionary.ratified",
  DITOLAK: "news_dictionary.rejected",
  USULAN: "news_dictionary.reopened",
};

/**
 * Keputusan manusia atas satu kandidat. PEMANGGIL (rute) wajib sudah memastikan izin `rule:ratify`.
 * Pengesahan menjalankan ULANG validasi frasa (kandidat tersimpan tidak dipercaya begitu saja).
 */
export async function decideDictionaryCandidate(
  db: MdisDb,
  input: { id: string; decision: DictionaryCandidateDecision; role: RoleDefinition; nowIso?: string }
): Promise<DecideCandidateResult> {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const row = (await db.select().from(newsDictionaryCandidates).where(eq(newsDictionaryCandidates.id, input.id)))[0];
  if (!row) {
    return { ok: false, status: 404, code: "NOT_FOUND", error: "Kandidat kamus tidak ditemukan." };
  }
  const from: DictionaryCandidateStatus = isDictionaryCandidateStatus(row.status) ? row.status : "USULAN";
  if (!ALLOWED_TRANSITIONS[from].includes(input.decision)) {
    return {
      ok: false,
      status: 409,
      code: "INVALID_TRANSITION",
      error: `Kandidat berstatus ${from} tidak dapat diubah menjadi ${input.decision}.`,
    };
  }
  if (input.decision === "DISAHKAN") {
    const validation = validateDictionaryPhrase(row.phrase);
    if (!validation.ok || validation.phrase !== row.phrase) {
      return {
        ok: false,
        status: 422,
        code: "INVALID_PHRASE",
        error: validation.ok
          ? "Frasa tersimpan tidak ternormalisasi; kandidat tidak dapat disahkan."
          : `Frasa tidak layak disahkan: ${validation.reason}`,
      };
    }
  }

  const reopened = input.decision === "USULAN";
  await db
    .update(newsDictionaryCandidates)
    .set({
      status: input.decision,
      // Dibuka kembali = belum diputuskan: jejak keputusan sebelumnya tetap ada di audit log.
      decidedByRole: reopened ? null : input.role.id,
      decidedByJabatan: reopened ? null : input.role.jabatan,
      decidedAt: reopened ? null : nowIso,
      updatedAt: nowIso,
    })
    .where(eq(newsDictionaryCandidates.id, input.id));

  await writeAudit(db, {
    nowIso,
    role: input.role,
    action: DECISION_AUDIT_ACTION[input.decision],
    entityType: "news_dictionary_candidate",
    entityId: input.id,
    detail: {
      phrase: row.phrase,
      kind: row.kind,
      supportCount: row.supportCount,
      fromStatus: from,
      toStatus: input.decision,
      notice: DICTIONARY_RATIFICATION_NOTICE,
      officialStatusMutated: false,
    },
  });

  const updated = (await db.select().from(newsDictionaryCandidates).where(eq(newsDictionaryCandidates.id, input.id)))[0];
  if (!reopened) return { ok: true, candidate: toCandidate(updated), removed: false };

  // Kandidat USULAN tanpa umpan balik pendukung tidak boleh menggantung di antrean: selaraskan segera.
  await refreshDictionaryCandidates(db, nowIso);
  const remaining = (await db.select().from(newsDictionaryCandidates).where(eq(newsDictionaryCandidates.id, input.id)))[0];
  return { ok: true, candidate: toCandidate(remaining ?? updated), removed: remaining === undefined };
}

/** Frasa kamus berstatus DISAHKAN (terurut) — satu-satunya masukan `extraRejectPhrases`/`approvedRejectPhrases`. */
export async function loadApprovedRejectPhrases(db: MdisDb): Promise<string[]> {
  const rows = await db
    .select({ phrase: newsDictionaryCandidates.phrase })
    .from(newsDictionaryCandidates)
    .where(eq(newsDictionaryCandidates.status, "DISAHKAN"))
    .orderBy(asc(newsDictionaryCandidates.phrase));
  return rows.map((row) => row.phrase);
}
