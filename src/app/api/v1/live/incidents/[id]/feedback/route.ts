import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import { NEWS_FEEDBACK_REASONS, canSubmitNewsFeedback } from "@/lib/live/newsFeedbackReasons";
import {
  listNewsFeedback,
  recordNewsFeedback,
  revokeNewsFeedback,
} from "@/lib/live/newsFeedbackStore";

export const dynamic = "force-dynamic";

const INTERNAL_NOTICE = "Umpan balik internal MDMC — tidak mengubah Status Resmi BMKG/BNPB/BPBD.";

const FeedbackBodySchema = z.object({
  reason: z.enum(NEWS_FEEDBACK_REASONS),
  /** Potret insiden dari klien (opsional); disanitasi dan dibatasi panjangnya di lapisan toko. */
  incidentTitle: z.string().max(2000).optional(),
  hazardType: z.string().max(80).optional(),
  sourceName: z.string().max(400).optional(),
  occurredAt: z.string().max(80).optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

async function resolveIncidentId(context: RouteContext): Promise<string | null> {
  const { id } = await context.params;
  const incidentId = decodeURIComponent(id ?? "").trim();
  return incidentId && incidentId.length <= 180 ? incidentId : null;
}

function roleErrorResponse(
  role: ReturnType<typeof resolveRequestRole>,
  action: string
): NextResponse | null {
  if (!role) {
    return NextResponse.json(
      {
        ok: false,
        code: "ROLE_REQUIRED",
        error: `Peran aktif wajib dipilih untuk ${action}.`,
      },
      { status: 403 }
    );
  }
  if (!canSubmitNewsFeedback(role)) {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN_NEWS_FEEDBACK",
        roleId: role.id,
        error:
          "Hanya Koordinator, Operator Pusdalops, atau Pimpinan MDMC yang berwenang memberi umpan balik pada berita Live.",
      },
      { status: 403 }
    );
  }
  return null;
}

/** Umpan balik pada satu insiden Live (terbuka untuk dibaca; hanya untuk menampilkan status di antarmuka). */
export async function GET(_request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const incidentId = await resolveIncidentId(context);
  if (!incidentId) {
    return NextResponse.json({ ok: false, error: "ID kejadian tidak valid." }, { status: 422 });
  }
  const { db } = await getReadyOpsDb();
  const feedback = await listNewsFeedback(db, { incidentId });
  return NextResponse.json(
    { ok: true, incidentId, count: feedback.length, feedback },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}

export async function POST(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const role = resolveRequestRole(request);
  const denied = roleErrorResponse(role, "memberi umpan balik pada berita Live");
  if (denied || !role) return denied as NextResponse;

  const incidentId = await resolveIncidentId(context);
  if (!incidentId) {
    return NextResponse.json({ ok: false, error: "ID kejadian tidak valid." }, { status: 422 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON umpan balik tidak valid." }, { status: 400 });
  }
  const parsed = FeedbackBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: `Alasan umpan balik tidak valid. Pilihan: ${NEWS_FEEDBACK_REASONS.join(", ")}.`,
        issues: parsed.error.issues,
      },
      { status: 422 }
    );
  }

  const { db } = await getReadyOpsDb();
  const result = await recordNewsFeedback(db, {
    incidentId,
    reason: parsed.data.reason,
    role,
    incidentTitle: parsed.data.incidentTitle,
    hazardType: parsed.data.hazardType,
    sourceName: parsed.data.sourceName,
    occurredAt: parsed.data.occurredAt,
  });
  clearLiveAggregatorCache();

  return NextResponse.json(
    {
      ok: true,
      incidentId,
      feedbackId: result.entry.id,
      reason: result.entry.reason,
      duplicate: result.duplicate,
      lifecycleStatus: result.lifecycleStatus,
      reportedByRole: role.id,
      reportedByJabatan: role.jabatan,
      officialStatusMutated: false,
      notice: INTERNAL_NOTICE,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}

/** Mencabut umpan balik satu insiden (dan penolakan hasilnya) — mengembalikan insiden ke peta. */
export async function DELETE(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const role = resolveRequestRole(request);
  const denied = roleErrorResponse(role, "mencabut umpan balik pada berita Live");
  if (denied || !role) return denied as NextResponse;

  const incidentId = await resolveIncidentId(context);
  if (!incidentId) {
    return NextResponse.json({ ok: false, error: "ID kejadian tidak valid." }, { status: 422 });
  }

  const { db } = await getReadyOpsDb();
  const result = await revokeNewsFeedback(db, { incidentId, role });
  if (result.removed === 0) {
    return NextResponse.json(
      { ok: false, code: "NO_FEEDBACK", error: "Tidak ada umpan balik untuk kejadian ini." },
      { status: 404 }
    );
  }
  clearLiveAggregatorCache();

  return NextResponse.json(
    {
      ok: true,
      incidentId,
      removed: result.removed,
      lifecycleRestored: result.lifecycleRestored,
      officialStatusMutated: false,
      notice: INTERNAL_NOTICE,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
