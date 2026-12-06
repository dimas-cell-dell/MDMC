import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import { checkInstructionEscalations } from "@/lib/engines/lanes";

const checkSchema = z
  .object({
    nowIso: z.string().min(10).optional(),
  })
  .optional();

export async function POST(request: NextRequest) {
  try {
    const role = resolveRequestRole(request);
    if (!role) {
      return NextResponse.json(
        {
          ok: false,
          code: "ROLE_REQUIRED",
          error: "Peran aktif wajib disertakan untuk memeriksa eskalasi tanda terima.",
        },
        { status: 403 }
      );
    }

    let nowIso: string | undefined;
    try {
      const raw = (await request.json()) as unknown;
      const parsed = checkSchema.safeParse(raw);
      if (parsed.success && parsed.data?.nowIso) {
        nowIso = parsed.data.nowIso;
      }
    } catch {
      // Body kosong sah — gunakan jam dunia saat ini
    }

    const { db } = await getReadyDb();
    const result = await checkInstructionEscalations(db, nowIso);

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
            : "Gagal memeriksa eskalasi tanda terima instruksi.",
      },
      { status: 500 }
    );
  }
}
