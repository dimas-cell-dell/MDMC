import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { appendOpsAudit } from "@/lib/audit/opsAudit";
import { requireLiveSession } from "@/lib/auth/guard";
import { toAdminUserView } from "@/lib/auth/publicUser";
import { getUserById, setUserStatus } from "@/lib/auth/userStore";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" } as const;

const PatchBodySchema = z.object({ status: z.enum(["aktif", "nonaktif"]) });

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * PATCH /api/v1/auth/users/[id] — mengaktifkan/menonaktifkan akun (hanya `admin_pusat`). Menonaktifkan mencabut semua
 * sesi akun itu. Admin tidak dapat menonaktifkan akunnya sendiri (mencegah semua admin terkunci tanpa sengaja).
 */
export async function PATCH(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const guard = await requireLiveSession(request, { roles: ["admin_pusat"] });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400, headers: NO_STORE });
  }
  const parsed = PatchBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "status harus 'aktif' atau 'nonaktif'." },
      { status: 400, headers: NO_STORE }
    );
  }
  if (id === guard.user.id && parsed.data.status === "nonaktif") {
    return NextResponse.json(
      { ok: false, code: "CANNOT_DISABLE_SELF", error: "Anda tidak dapat menonaktifkan akun Anda sendiri." },
      { status: 422, headers: NO_STORE }
    );
  }

  const { db } = await getReadyOpsDb();
  const now = new Date();
  const changed = await setUserStatus(db, id, parsed.data.status, now);
  if (!changed) {
    return NextResponse.json(
      { ok: false, code: "USER_NOT_FOUND", error: "Pengguna tidak ditemukan." },
      { status: 404, headers: NO_STORE }
    );
  }
  await appendOpsAudit(db, {
    at: now.toISOString(),
    actorRole: guard.role.id,
    action: "auth.user_status_changed",
    entityType: "user",
    entityId: id,
    detail: { status: parsed.data.status },
  });
  const updated = await getUserById(db, id);
  return NextResponse.json(
    { ok: true, user: updated ? toAdminUserView(updated) : null },
    { status: 200, headers: NO_STORE }
  );
}
