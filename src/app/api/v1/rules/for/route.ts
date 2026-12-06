import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { rulesFor } from "@/lib/engines/rules";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const decision = sp.get("decision")?.trim() || "";
    const level = sp.get("level")?.trim() || null;

    if (!decision) {
      return NextResponse.json(
        {
          ok: false,
          code: "MISSING_DECISION",
          error: "Parameter query 'decision' wajib diisi.",
        },
        { status: 400 }
      );
    }

    const { db } = await getReadyDb();
    const result = await rulesFor(db, { decision, level });

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengambil dasar aturan untuk keputusan ini.",
      },
      { status: 500 }
    );
  }
}
