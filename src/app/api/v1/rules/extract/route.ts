import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import { extractRulesFromDocument } from "@/lib/engines/rules";

const extractSchema = z.object({
  presetId: z.string().min(2).max(80).optional(),
  docId: z.string().min(2).max(60).optional(),
  docTitle: z.string().min(3).max(240).optional(),
  sourceRank: z.number().int().min(1).max(8).optional(),
  sourceCategory: z.string().min(2).max(60).optional(),
  rawText: z.string().max(12000).optional(),
  preferOffline: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const role = resolveRequestRole(request);
    if (!role) {
      return NextResponse.json(
        {
          ok: false,
          code: "ROLE_REQUIRED",
          error:
            "Peran aktif (x-mdis-role) wajib disertakan untuk ekstraksi dokumen aturan.",
        },
        { status: 403 }
      );
    }

    const rawBody = (await request.json()) as unknown;
    const parsed = extractSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_PAYLOAD",
          error: "Parameter ekstraksi dokumen tidak valid.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    if (!parsed.data.presetId && (!parsed.data.rawText || parsed.data.rawText.trim().length < 20)) {
      return NextResponse.json(
        {
          ok: false,
          code: "MISSING_SOURCE",
          error:
            "Pilih salah satu preset luring atau tempel teks dokumen minimal 20 karakter.",
        },
        { status: 400 }
      );
    }

    const { db } = await getReadyDb();
    const result = await extractRulesFromDocument(db, {
      ...parsed.data,
      actorRole: role.id,
    });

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
            : "Gagal mengekstrak usulan aturan dari dokumen.",
      },
      { status: 500 }
    );
  }
}
