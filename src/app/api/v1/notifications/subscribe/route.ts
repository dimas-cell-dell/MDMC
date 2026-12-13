import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireLiveSession } from "@/lib/auth/guard";
import { listEndpointsByRecipient, registerEndpoint, removeEndpoint } from "@/lib/notify/endpoints";
import { NOTIFY_CHANNELS, isNotifyChannel, isUnitLevel } from "@/lib/notify/types";
import { grantConsent, withdrawConsent } from "@/lib/privacy/consent";

export const dynamic = "force-dynamic";

const SubscribeSchema = z.object({
  channel: z.enum(NOTIFY_CHANNELS),
  address: z.string().min(3).max(2000),
  unitLabel: z.string().min(2).max(80),
  /** Persetujuan eksplisit wajib `true` (kotak centang di antarmuka). */
  consent: z.literal(true),
});

/**
 * N21-4 — mendaftarkan kanal notifikasi untuk akun yang sedang masuk, DENGAN persetujuan eksplisit.
 * Penerima = id akun (pseudonim `usr_…`). Tingkat organisasi diambil dari peran sesi (bukan dari klien) agar PCM/PRM
 * tidak dapat menyamar sebagai unit tingkat lebih tinggi. Audit hanya memuat kanal + tingkat (tanpa alamat).
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400 });
  }
  const parsed = SubscribeSchema.safeParse(raw);
  if (!parsed.success) {
    const needsConsent = parsed.error.issues.some((issue) => issue.path[0] === "consent");
    return NextResponse.json(
      {
        ok: false,
        code: needsConsent ? "CONSENT_REQUIRED" : "INVALID_BODY",
        error: needsConsent
          ? "Persetujuan eksplisit diperlukan sebelum notifikasi diaktifkan."
          : "Data pendaftaran tidak valid.",
      },
      { status: 422 }
    );
  }

  const unitLevel = live.role.tier;
  if (!isUnitLevel(unitLevel)) {
    return NextResponse.json({ ok: false, code: "INVALID_UNIT", error: "Tingkat organisasi peran tidak dikenal." }, { status: 422 });
  }

  const { db } = await getReadyOpsDb();
  const now = new Date();
  const registered = await registerEndpoint(
    db,
    { recipientId: live.user.id, channel: parsed.data.channel, address: parsed.data.address, unitLabel: parsed.data.unitLabel, unitLevel },
    now
  );
  if (!registered.ok) {
    return NextResponse.json({ ok: false, code: registered.code, error: registered.error }, { status: 422 });
  }
  const consent = await grantConsent(
    db,
    {
      subjectRef: live.user.id,
      purpose: "notifikasi_relawan",
      channel: parsed.data.channel,
      grantedVia: "antarmuka",
      actorRole: live.role.id,
      actorUserId: live.user.id,
    },
    now
  );
  if (!consent.ok) {
    // Titik akhir tanpa persetujuan tidak boleh tersisa.
    await removeEndpoint(db, live.user.id, parsed.data.channel);
    return NextResponse.json({ ok: false, code: consent.code, error: consent.error }, { status: 422 });
  }
  await recordLiveAction(db, {
    actorRole: live.role.id,
    actorUserId: live.user.id,
    action: "notification.endpoint_registered",
    entityType: "notification_endpoint",
    entityId: registered.endpoint.id,
    detail: { channel: parsed.data.channel, unitLevel, created: registered.created },
  });
  return NextResponse.json(
    {
      ok: true,
      channel: parsed.data.channel,
      unitLevel,
      // PCM/PRM terdaftar, tetapi MDMC tidak mengirim langsung kepada mereka (jalur Pimpinan).
      directFromMdmc: unitLevel === "pusat" || unitLevel === "wilayah" || unitLevel === "daerah",
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}

/** Status langganan akun yang sedang masuk (tanpa alamat). */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;
  const { db } = await getReadyOpsDb();
  const endpoints = await listEndpointsByRecipient(db, live.user.id);
  return NextResponse.json(
    {
      ok: true,
      channels: endpoints.map((endpoint) => ({ channel: endpoint.channel, unitLabel: endpoint.unitLabel, unitLevel: endpoint.unitLevel })),
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}

/** Menarik persetujuan dan menghapus alamat kanal (`?channel=web_push|telegram|whatsapp`). */
export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;
  const channel = request.nextUrl.searchParams.get("channel") ?? "";
  if (!isNotifyChannel(channel)) {
    return NextResponse.json({ ok: false, code: "INVALID_CHANNEL", error: "Kanal notifikasi tidak dikenal." }, { status: 422 });
  }
  const { db } = await getReadyOpsDb();
  const now = new Date();
  const withdrawn = await withdrawConsent(
    db,
    { subjectRef: live.user.id, purpose: "notifikasi_relawan", channel, actorRole: live.role.id, actorUserId: live.user.id },
    now
  );
  const removed = await removeEndpoint(db, live.user.id, channel);
  if (!withdrawn.ok && !removed) {
    return NextResponse.json({ ok: false, code: "NOT_FOUND", error: "Tidak ada langganan aktif pada kanal ini." }, { status: 404 });
  }
  await recordLiveAction(db, {
    actorRole: live.role.id,
    actorUserId: live.user.id,
    action: "notification.endpoint_removed",
    entityType: "notification_endpoint",
    entityId: `${live.user.id}:${channel}`,
    detail: { channel },
  });
  return NextResponse.json({ ok: true, channel }, { status: 200, headers: { "cache-control": "no-store" } });
}
