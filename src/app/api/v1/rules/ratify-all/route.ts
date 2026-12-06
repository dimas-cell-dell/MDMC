import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { requirePermission } from "@/lib/auth/guard";
import { ratifyAllVerifiedSeedRules } from "@/lib/engines/rules";

export async function POST(request: NextRequest) {
  try {
    const guard = requirePermission(request, "rule:ratify");
    if (!guard.ok) {
      return guard.response;
    }

    const { db } = await getReadyDb();
    const result = await ratifyAllVerifiedSeedRules(db, guard.role.id);

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, error: result.error },
        { status: result.httpStatus }
      );
    }

    return NextResponse.json({
      ok: true,
      ratifiedCount: result.ratifiedCount,
      banner: result.banner,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengesahkan aturan korpus terverifikasi.",
      },
      { status: 500 }
    );
  }
}
