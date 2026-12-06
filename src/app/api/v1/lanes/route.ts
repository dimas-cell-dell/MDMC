import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { orgUnits } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import {
  COORDINATION_KINDS,
  getDualLanesSnapshot,
} from "@/lib/engines/lanes";

export async function GET(request: NextRequest) {
  try {
    const { db } = await getReadyDb();
    const existingOrgs = await db
      .select({ id: orgUnits.id })
      .from(orgUnits)
      .limit(1);
    if (existingOrgs.length === 0) {
      await seedDatabase(db);
    }

    const atParam = request.nextUrl.searchParams.get("at");
    const snapshot = await getDualLanesSnapshot(db, atParam);

    return NextResponse.json({
      ok: true,
      coordinationKinds: COORDINATION_KINDS,
      ...snapshot,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal memuat data Dua Jalur Komunikasi.",
      },
      { status: 500 }
    );
  }
}
