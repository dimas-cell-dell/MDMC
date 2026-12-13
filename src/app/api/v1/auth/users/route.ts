import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { orgUnits } from "@/db/schema";
import { requireLiveSession } from "@/lib/auth/guard";
import { ROLE_DEFAULT_ORG_UNIT } from "@/lib/auth/orgBinding";
import { generatePassword } from "@/lib/auth/password";
import { toAdminUserView } from "@/lib/auth/publicUser";
import { isValidRoleId } from "@/lib/auth/roles";
import { createUser, listUsers } from "@/lib/auth/userStore";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" } as const;

const CreateUserBodySchema = z.object({
  username: z.string().min(1).max(200),
  displayName: z.string().min(1).max(200),
  roleId: z.string().min(1).max(64),
  orgUnitId: z.string().min(1).max(64).optional(),
});

/** GET /api/v1/auth/users — daftar akun (hanya `admin_pusat` dengan sesi login). Tanpa hash, tanpa kata sandi. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const guard = await requireLiveSession(request, { roles: ["admin_pusat"] });
  if (!guard.ok) return guard.response;
  const { db } = await getReadyOpsDb();
  const rows = await listUsers(db);
  return NextResponse.json({ ok: true, users: rows.map(toAdminUserView) }, { status: 200, headers: NO_STORE });
}

/**
 * POST /api/v1/auth/users — membuat akun (hanya `admin_pusat`). Kata sandi SELALU acak dan sekali pakai: ditampilkan
 * satu kali pada respons ini, hanya hash-nya yang tersimpan, dan pemilik akun wajib menggantinya saat masuk pertama.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = await requireLiveSession(request, { roles: ["admin_pusat"] });
  if (!guard.ok) return guard.response;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400, headers: NO_STORE });
  }
  const parsed = CreateUserBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "username, displayName, dan roleId wajib diisi." },
      { status: 400, headers: NO_STORE }
    );
  }
  const body = parsed.data;
  if (!isValidRoleId(body.roleId)) {
    return NextResponse.json(
      { ok: false, code: "INVALID_ROLE", error: "Peran tidak dikenal." },
      { status: 422, headers: NO_STORE }
    );
  }

  // Unit bawaan peran dijamin ada pada seed (diuji di n21-auth-routes). Unit yang DIPILIH admin harus benar-benar ada
  // di data organisasi (simDb `org_units`).
  if (body.orgUnitId !== undefined) {
    const { db: simDb } = await getReadyDb();
    const unit = await simDb
      .select({ id: orgUnits.id })
      .from(orgUnits)
      .where(eq(orgUnits.id, body.orgUnitId))
      .limit(1);
    if (unit.length === 0) {
      return NextResponse.json(
        { ok: false, code: "INVALID_ORG_UNIT", error: "Unit organisasi tidak ditemukan." },
        { status: 422, headers: NO_STORE }
      );
    }
  }
  const orgUnitId = body.orgUnitId ?? ROLE_DEFAULT_ORG_UNIT[body.roleId];

  const { db } = await getReadyOpsDb();
  const oneTimePassword = generatePassword();
  const result = await createUser(
    db,
    {
      username: body.username,
      displayName: body.displayName,
      roleId: body.roleId,
      orgUnitId,
      password: oneTimePassword,
      mustChangePassword: true,
      createdBy: guard.role.id,
    },
    new Date()
  );
  if (!result.ok) {
    const status = result.code === "USERNAME_TAKEN" ? 409 : 422;
    return NextResponse.json({ ok: false, code: result.code, error: result.error }, { status, headers: NO_STORE });
  }
  return NextResponse.json(
    { ok: true, user: toAdminUserView(result.user), oneTimePassword },
    { status: 201, headers: NO_STORE }
  );
}
