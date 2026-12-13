import { NextRequest, NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { liveCache, osintSignals } from "@/db/schema";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireLiveSession } from "@/lib/auth/guard";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import { createOsintSignal, listOsintIncidents } from "@/lib/live/osintSource";
import { canVerifyTier3LiveSignal } from "@/lib/live/verification";

export const dynamic = "force-dynamic";

const OsintPostSchema = z.object({
  platform: z.enum([
    "X/Twitter",
    "Instagram",
    "TikTok",
    "WhatsApp Grup",
    "RSS Komunitas",
  ]),
  postUrl: z.string().max(500).optional(),
  title: z.string().min(4).max(240),
  summary: z.string().min(6).max(1200),
  locationText: z.string().min(2).max(200),
  hazardType: z
    .enum([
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
    ])
    .optional(),
  lat: z.number().min(-11).max(6).optional(),
  lng: z.number().min(94).max(142).optional(),
  osintStatus: z
    .enum(["BELUM_DIVERIFIKASI", "TERVERIFIKASI", "HOAKS"])
    .optional(),
});

export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyOpsDb();
  const items = await listOsintIncidents(db);
  return NextResponse.json(
    { ok: true, items },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  // N21-2: sinyal OSINT Live hanya dapat diajukan pengguna yang sudah login (peran demo tidak cukup).
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON sinyal OSINT tidak valid." },
      { status: 400 }
    );
  }

  const parsed = OsintPostSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Data sinyal media sosial/OSINT belum lengkap atau tidak valid.",
        issues: parsed.error.issues,
      },
      { status: 422 }
    );
  }

  const { db } = await getReadyOpsDb();
  const incident = await createOsintSignal(db, {
    ...parsed.data,
    actorRole: live.role.id,
  });

  // N21-3: hanya id sinyal + metadata kategorikal; judul/ringkasan/URL/lokasi teks tidak disalin ke audit.
  await recordLiveAction(db, {
    actorRole: live.role.id,
    actorUserId: live.user.id,
    action: "osint.signal_created",
    entityType: "osint_signal",
    entityId: incident.id,
    detail: {
      platform: parsed.data.platform,
      hazardType: parsed.data.hazardType ?? null,
      osintStatus: parsed.data.osintStatus ?? "BELUM_DIVERIFIKASI",
    },
  });

  clearLiveAggregatorCache();

  return NextResponse.json(
    { ok: true, incident },
    { status: 201, headers: { "cache-control": "no-store" } }
  );
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;
  if (!canVerifyTier3LiveSignal(live.role)) {
    return NextResponse.json(
      { ok: false, error: "Peran operator/koordinator wajib untuk menghapus sinyal OSINT." },
      { status: 403 }
    );
  }

  const id = (request.nextUrl.searchParams.get("id") ?? "").trim();
  if (!id) {
    return NextResponse.json(
      { ok: false, error: "Parameter query id wajib diisi." },
      { status: 422 }
    );
  }

  const { db } = await getReadyOpsDb();
  await db.delete(osintSignals).where(eq(osintSignals.id, id));
  await db
    .delete(liveCache)
    .where(inArray(liveCache.key, [`live_verify:${id}`, `live_lifecycle:${id}`]));

  await recordLiveAction(db, {
    actorRole: live.role.id,
    actorUserId: live.user.id,
    action: "osint.signal_deleted",
    entityType: "osint_signal",
    entityId: id,
    detail: {},
  });

  clearLiveAggregatorCache();

  return NextResponse.json(
    { ok: true, deletedId: id },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
