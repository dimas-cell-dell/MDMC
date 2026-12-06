import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import {
  recordLazismuDistribution,
  type SpmSector,
} from "@/lib/engines/lazismu";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const role = resolveRequestRole(request);
  if (!role) {
    return NextResponse.json(
      { ok: false, code: "ROLE_REQUIRED", error: "Peran aktif wajib dipilih." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const spmSector: SpmSector =
    body.spmSector === "kesehatan" ||
    body.spmSector === "hunian" ||
    body.spmSector === "air_sanitasi"
      ? body.spmSector
      : "pangan";

  const { db } = await getReadyDb();
  const result = await recordLazismuDistribution(db, {
    posyanName: String(body.posyanName ?? ""),
    kabupaten: String(body.kabupaten ?? "Bantul"),
    spmSector,
    amountIdr: typeof body.amountIdr === "number" ? body.amountIdr : Number(body.amountIdr ?? 0),
    itemName: String(body.itemName ?? ""),
    quantity: typeof body.quantity === "number" ? body.quantity : Number(body.quantity ?? 0),
    unit: typeof body.unit === "string" ? body.unit : "paket",
    beneficiariesCount:
      typeof body.beneficiariesCount === "number"
        ? body.beneficiariesCount
        : Number(body.beneficiariesCount ?? 0),
    vulnerablePrioritized:
      typeof body.vulnerablePrioritized === "boolean"
        ? body.vulnerablePrioritized
        : true,
    actorRole: role.id,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: result.httpStatus }
    );
  }

  return NextResponse.json(
    { ok: true, distribution: result.distribution },
    { status: result.httpStatus }
  );
}
