import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { getChapterFacts } from "@/lib/world/facts";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ bab: string }> }
): Promise<NextResponse> {
  const { bab: babRaw } = await context.params;
  const bab = Number.parseInt(babRaw, 10);

  if (Number.isNaN(bab) || bab < 1 || bab > 20) {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_CHAPTER",
        error: "Nomor bab harus bilangan bulat antara 1 dan 20.",
      },
      { status: 400 }
    );
  }

  const { db } = await getReadyDb();
  const result = await getChapterFacts(db, bab);

  return NextResponse.json({
    ok: true,
    ...result,
  });
}
