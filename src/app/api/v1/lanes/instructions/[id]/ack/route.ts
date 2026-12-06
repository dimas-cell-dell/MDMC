import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import { acknowledgeInstruction } from "@/lib/engines/lanes";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const role = resolveRequestRole(request);
    if (!role) {
      return NextResponse.json(
        {
          ok: false,
          code: "ROLE_REQUIRED",
          error: "Peran aktif wajib disertakan untuk memberi tanda terima.",
        },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const instructionId = decodeURIComponent(id).trim();

    const { db } = await getReadyDb();
    const result = await acknowledgeInstruction(db, {
      instructionId,
      actorRole: role.id,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, error: result.error },
        { status: result.httpStatus }
      );
    }

    return NextResponse.json({
      ok: true,
      instruction: result.instruction,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal mencatat tanda terima instruksi.",
      },
      { status: 500 }
    );
  }
}
