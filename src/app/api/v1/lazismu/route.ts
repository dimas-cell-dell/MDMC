import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import {
  getLazismuSnapshot,
  recordLazismuDonation,
  type DonationType,
} from "@/lib/engines/lazismu";

export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const snapshot = await getLazismuSnapshot(db);
  return NextResponse.json(
    { ok: true, ...snapshot },
    { headers: { "cache-control": "no-store" } }
  );
}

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

  const donationType: DonationType =
    body.donationType === "natura" ? "natura" : "uang";

  const { db } = await getReadyDb();
  const result = await recordLazismuDonation(db, {
    donationType,
    donorLabel: String(body.donorLabel ?? ""),
    accountNumber: String(body.accountNumber ?? ""),
    amountIdr: typeof body.amountIdr === "number" ? body.amountIdr : Number(body.amountIdr ?? 0),
    itemName: typeof body.itemName === "string" ? body.itemName : undefined,
    quantity: typeof body.quantity === "number" ? body.quantity : Number(body.quantity ?? 0),
    unit: typeof body.unit === "string" ? body.unit : undefined,
    notes: typeof body.notes === "string" ? body.notes : undefined,
    actorRole: role.id,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: result.httpStatus }
    );
  }

  return NextResponse.json(
    { ok: true, donation: result.donation },
    { status: result.httpStatus }
  );
}
