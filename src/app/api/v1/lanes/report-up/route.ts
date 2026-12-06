import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { orgUnits } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { resolveRequestRole } from "@/lib/auth/guard";
import { submitReportUp } from "@/lib/engines/lanes";

const reportUpSchema = z.object({
  reportType: z.enum([
    "asesmen_kaji_cepat",
    "sitrep_harian",
    "laporan_lapangan",
  ]),
  originUnitId: z.string().min(2),
  subject: z.string().min(3).max(200),
  summary: z.string().min(5).max(2000),
});

export async function POST(request: NextRequest) {
  try {
    const role = resolveRequestRole(request);
    if (!role) {
      return NextResponse.json(
        {
          ok: false,
          code: "ROLE_REQUIRED",
          error: "Peran aktif wajib disertakan untuk mengirim Lapor Naik.",
        },
        { status: 403 }
      );
    }

    const rawBody = (await request.json()) as unknown;
    const parsed = reportUpSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_PAYLOAD",
          error: "Data Lapor Naik tidak lengkap atau tidak valid.",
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

    const result = await submitReportUp(db, {
      ...parsed.data,
      actorRole: role.id,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, error: result.error },
        { status: result.httpStatus }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        reportUp: result.reportUp,
      },
      { status: result.httpStatus }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Gagal memproses Lapor Naik.",
      },
      { status: 500 }
    );
  }
}
