import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { orgUnits } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { requirePermission } from "@/lib/auth/guard";
import { issueInstruction } from "@/lib/engines/lanes";

const instruksiSchema = z.object({
  fromUnitId: z.string().min(2),
  toUnitId: z.string().min(2),
  subject: z.string().min(3).max(200),
  body: z.string().min(5).max(2000),
  cascadeDown: z.boolean().optional(),
  ackDeadlineMinutes: z.number().int().min(1).max(240).optional(),
});

export async function POST(request: NextRequest) {
  try {
    // Guard mengembalikan HTTP 422 pesan persis SK PP 264/2012 bila peran bertipe mdmc
    const guard = requirePermission(request, "instruksi:issue");
    if (!guard.ok) {
      return guard.response;
    }

    const rawBody = (await request.json()) as unknown;
    const parsed = instruksiSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_PAYLOAD",
          error: "Data instruksi pimpinan tidak lengkap atau tidak valid.",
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

    const result = await issueInstruction(db, {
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
        batchId: result.batchId,
        instructions: result.instructions,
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
            : "Gagal menerbitkan instruksi pimpinan.",
      },
      { status: 500 }
    );
  }
}
