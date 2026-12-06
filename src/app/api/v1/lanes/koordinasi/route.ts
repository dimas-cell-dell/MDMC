import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { orgUnits } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { requirePermission } from "@/lib/auth/guard";
import { sendCoordination } from "@/lib/engines/lanes";

const koordinasiSchema = z.object({
  fromUnitId: z.string().min(2),
  toUnitId: z.string().min(2),
  kind: z.enum([
    "informasi",
    "peringatan",
    "permintaan_data",
    "tawaran_asistensi",
  ]),
  subject: z.string().min(3).max(200),
  body: z.string().min(5).max(2000),
  dasarPersetujuan: z.string(),
});

export async function POST(request: NextRequest) {
  try {
    const guard = requirePermission(request, "koordinasi:send");
    if (!guard.ok) {
      return guard.response;
    }

    const rawBody = (await request.json()) as unknown;
    const parsed = koordinasiSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_PAYLOAD",
          error: "Data koordinasi MDMC tidak lengkap atau tidak valid.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const { db } = await getReadyDb();
    const existingOrgs = await db
      .select({ id: orgUnits.id })
      .from(orgUnits)
      .limit(1);
    if (existingOrgs.length === 0) {
      await seedDatabase(db);
    }

    const result = await sendCoordination(db, {
      ...parsed.data,
      actorRole: guard.role.id,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          code: result.code,
          error: result.error,
        },
        { status: result.httpStatus }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        coordination: result.coordination,
      },
      { status: result.httpStatus }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengirim koordinasi MDMC.",
      },
      { status: 500 }
    );
  }
}
