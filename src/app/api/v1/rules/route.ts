import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import {
  CORPUS_DISCLAIMER,
  DEMO_RATIFICATION_BANNER,
  OFFLINE_EXTRACTION_PRESETS,
  SK264_HIERARCHY,
  listRules,
  proposeRule,
} from "@/lib/engines/rules";

const proposeRuleSchema = z.object({
  code: z.string().min(2).max(60),
  title: z.string().min(4).max(200),
  summary: z.string().min(8).max(600),
  docId: z.string().min(2).max(60),
  docTitle: z.string().min(2).max(240).optional(),
  refId: z.string().max(80).nullable().optional(),
  citation: z.string().min(3).max(200),
  quoteText: z.string().min(1).max(2000),
  sourceRank: z.number().int().min(1).max(8),
  sourceCategory: z.string().min(2).max(60),
  decisionTypes: z.array(z.string().min(2)).min(1),
  levels: z.array(z.string().min(2)).min(1),
  normKey: z.string().nullable().optional(),
  normPolarity: z.string().nullable().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const { db } = await getReadyDb();
    const sp = request.nextUrl.searchParams;

    const result = await listRules(db, {
      status: sp.get("status") ?? undefined,
      docId: sp.get("docId") ?? undefined,
      decision: sp.get("decision") ?? undefined,
      query: sp.get("q") ?? undefined,
    });

    return NextResponse.json({
      ok: true,
      disclaimer: CORPUS_DISCLAIMER,
      demoBanner: DEMO_RATIFICATION_BANNER,
      hierarchy: SK264_HIERARCHY,
      presets: OFFLINE_EXTRACTION_PRESETS,
      counts: result.counts,
      documents: result.documents,
      rules: result.rules,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal memuat Pustaka Aturan MDIS.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const role = resolveRequestRole(request);
    if (!role) {
      return NextResponse.json(
        {
          ok: false,
          code: "ROLE_REQUIRED",
          error: "Peran aktif (x-mdis-role) wajib disertakan untuk mengusulkan aturan.",
        },
        { status: 403 }
      );
    }

    const rawBody = (await request.json()) as unknown;
    const parsed = proposeRuleSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_PAYLOAD",
          error: "Data usulan aturan tidak lengkap atau tidak valid.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const { db } = await getReadyDb();
    const created = await proposeRule(db, {
      ...parsed.data,
      origin: "manual",
      actorRole: role.id,
    });

    return NextResponse.json(
      {
        ok: true,
        rule: created.rule,
        conflict: created.conflict,
        notice:
          "Usulan aturan tersimpan sebagai USULAN/KONFLIK — tidak pernah berlaku otomatis sebelum disahkan pimpinan berwenang.",
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan usulan aturan baru.",
      },
      { status: 500 }
    );
  }
}
