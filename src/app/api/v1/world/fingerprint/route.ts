import { NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { computeFingerprint } from "@/lib/world/fingerprint";

export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const fp = await computeFingerprint(db);
  return NextResponse.json({
    ok: true,
    ...fp,
  });
}
