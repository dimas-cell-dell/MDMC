import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyLiveDbs } from "@/db";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireLiveSession } from "@/lib/auth/guard";
import { computeCardsForIncident } from "@/lib/live/actions/actionServer";
import { MAX_REASON_LENGTH, setCardState, validateCardCommand } from "@/lib/live/actions/actionStore";
import { INSTRUCTION_REFUSAL_MESSAGE, type ActionCardCommand } from "@/lib/live/actions/actionTypes";
import { isForbiddenCounterpart, isInstructionCommand, lintActionText } from "@/lib/live/actions/languageLint";
import { canManageLiveLifecycleStatus } from "@/lib/live/lifecycleOverride";
import { getLiveIncidentWithTimeline } from "@/lib/live/livePersistence";
import { canAssignGroundCheck, createVerificationAssignment } from "@/lib/live/verificationAssignments";

export const dynamic = "force-dynamic";

const COMMANDS = ["dikerjakan", "selesai", "tunda", "buka_kembali", "ground_check", "kotak_keluar"] as const;

const BodySchema = z.object({
  command: z.string().trim().min(1).max(60),
  reason: z.string().max(MAX_REASON_LENGTH).optional(),
});

const GROUND_CHECK_ASSIGNEE = "Petugas ground check (ditentukan koordinator)";

/**
 * N25-8 - aksi manusia pada satu Kartu Tindakan: tandai dikerjakan/selesai, tunda + alasan, buka kembali, buat tugas
 * ground check, dan masukkan draf Koordinasi ke kotak keluar (DRY_RUN; tidak mengirim apa pun). Sesi login nyata (N21-2),
 * validasi zod, audit berantai hash (N21-3; alasan tunda dan isi draf TIDAK disalin ke audit). Permintaan menerbitkan
 * Instruksi atas nama MDMC ditolak HTTP 422 dengan pesan baku (AGENTS.md §4.4).
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; cardId: string }> }
): Promise<NextResponse> {
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;
  const role = live.role;
  if (!canManageLiveLifecycleStatus(role)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN_ACTION_CARD", error: "Hanya Koordinator, Operator Pusdalops, atau Pimpinan MDMC yang berwenang mengubah kartu tindakan." },
      { status: 403 }
    );
  }

  const { id, cardId: rawCardId } = await context.params;
  const incidentId = decodeURIComponent(id ?? "").trim();
  const cardId = decodeURIComponent(rawCardId ?? "").trim();
  if (!incidentId || incidentId.length > 200 || !cardId || cardId.length > 120) {
    return NextResponse.json({ ok: false, error: "ID kejadian/kartu tidak valid." }, { status: 422 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Perintah kartu tidak valid.", issues: parsed.error.issues }, { status: 422 });
  }
  const { command, reason } = parsed.data;

  // Lembaga tidak menerbitkan instruksi: ditolak sebelum hal lain diproses.
  if (isInstructionCommand(command)) {
    return NextResponse.json({ ok: false, code: "INSTRUKSI_DILARANG", error: INSTRUCTION_REFUSAL_MESSAGE }, { status: 422 });
  }
  if (!(COMMANDS as readonly string[]).includes(command)) {
    return NextResponse.json({ ok: false, error: "Perintah kartu tidak dikenal." }, { status: 422 });
  }
  const cmd = command as ActionCardCommand;

  const dbs = await getReadyLiveDbs();
  const detail = await getLiveIncidentWithTimeline(dbs.ops, incidentId);
  if (!detail) return NextResponse.json({ ok: false, error: "Kejadian tidak ditemukan di arsip live MDIS." }, { status: 404 });
  if (detail.incident.lifecycleStatus === "DITOLAK_NON_KEJADIAN") {
    return NextResponse.json({ ok: false, code: "KEJADIAN_DITUTUP", error: "Kejadian ditandai bukan bencana alam; kartu tindakan ditutup." }, { status: 409 });
  }

  const nowMs = Date.now();
  const at = new Date(nowMs).toISOString();
  const cards = await computeCardsForIncident(dbs, detail.incident, nowMs);
  const card = cards.find((c) => c.id === cardId);
  if (!card) return NextResponse.json({ ok: false, code: "KARTU_TIDAK_DITEMUKAN", error: "Kartu tidak ditemukan (data kejadian mungkin telah berubah)." }, { status: 404 });

  const base = { cardId, incidentId, byRole: role.id, byUserId: live.user.id, at };
  const auditBase = { cardId, ruleId: card.basis.ruleId };
  const respond = (body: Record<string, unknown>, status = 200): NextResponse =>
    NextResponse.json({ ok: true, cardId, officialStatusMutated: false, ...body }, { status, headers: { "cache-control": "no-store" } });

  if (cmd === "ground_check") {
    if (!card.affordances.includes("ground_check")) return NextResponse.json({ ok: false, error: "Kartu ini tidak menyediakan tugas ground check." }, { status: 422 });
    if (!canAssignGroundCheck(role)) return NextResponse.json({ ok: false, code: "FORBIDDEN_GROUND_CHECK", error: "Peran ini tidak berwenang membuat tugas ground check." }, { status: 403 });
    const assignment = await createVerificationAssignment(
      dbs.ops,
      {
        incidentId,
        incidentTitle: detail.incident.title,
        regionName: detail.incident.kabupatenNames[0] ?? detail.incident.provinceName ?? "wilayah terdampak",
        hazardType: detail.incident.hazard,
        assigneeName: GROUND_CHECK_ASSIGNEE,
      },
      { id: role.id, jabatan: role.jabatan }
    );
    await setCardState(dbs.ops, { ...base, state: card.state === "BARU" ? "DIKERJAKAN" : card.state, reason: null, assignmentId: assignment.id });
    await recordLiveAction(dbs.ops, { actorRole: role.id, actorUserId: live.user.id, action: "live.action_ground_check", entityType: "live_incident", entityId: incidentId, detail: { ...auditBase, assignmentId: assignment.id } });
    return respond({ command: cmd, assignmentId: assignment.id, state: card.state === "BARU" ? "DIKERJAKAN" : card.state });
  }

  if (cmd === "kotak_keluar") {
    const draft = card.how.draftMessage;
    if (!card.affordances.includes("kotak_keluar") || !draft || card.how.kind === "tugas_internal") {
      return NextResponse.json({ ok: false, error: "Kartu ini tidak memiliki draf Koordinasi untuk kotak keluar." }, { status: 422 });
    }
    if ((card.who.counterpart && isForbiddenCounterpart(card.who.counterpart)) || lintActionText(draft, "draft").length > 0) {
      return NextResponse.json({ ok: false, code: "DRAF_DITOLAK", error: "Draf tidak lolos pemeriksaan bahasa Koordinasi." }, { status: 422 });
    }
    await setCardState(dbs.ops, { ...base, state: card.state === "BARU" ? "DIKERJAKAN" : card.state, reason: null, outboxStatus: "DRAF_DRY_RUN" });
    await recordLiveAction(dbs.ops, { actorRole: role.id, actorUserId: live.user.id, action: "live.action_outbox_draft", entityType: "live_incident", entityId: incidentId, detail: { ...auditBase, coordinationKind: card.how.kind, dryRun: true } });
    return respond({
      command: cmd,
      dryRun: true,
      sent: false,
      note: "Draf dicatat sebagai DRAF_DRY_RUN. Tidak ada pesan yang dikirim; pengiriman nyata hanya setelah persetujuan penerima (N21-4) dan mode LIVE.",
    });
  }

  const verdict = validateCardCommand(card.state, cmd, reason ?? null);
  if (!verdict.ok) {
    return NextResponse.json({ ok: false, code: verdict.code, error: verdict.message }, { status: verdict.code === "ALASAN_WAJIB" ? 422 : 409 });
  }
  await setCardState(dbs.ops, { ...base, state: verdict.next, reason: cmd === "tunda" ? (reason ?? "").trim().slice(0, MAX_REASON_LENGTH) : null });
  await recordLiveAction(dbs.ops, {
    actorRole: role.id,
    actorUserId: live.user.id,
    action: "live.action_card",
    entityType: "live_incident",
    entityId: incidentId,
    detail: { ...auditBase, command: cmd, nextState: verdict.next, hasReason: cmd === "tunda" },
  });
  return respond({ command: cmd, state: verdict.next });
}
