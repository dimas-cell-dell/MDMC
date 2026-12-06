import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { requirePermission } from "@/lib/auth/guard";
import { ratify } from "@/lib/engines/rules";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const guard = requirePermission(request, "rule:ratify");
    if (!guard.ok) {
      return guard.response;
    }

    const { id } = await context.params;
    const ruleId = decodeURIComponent(id).trim();
    if (!ruleId) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_RULE_ID",
          error: "ID aturan wajib diisi.",
        },
        { status: 400 }
      );
    }

    const { db } = await getReadyDb();
    const result = await ratify(db, {
      ruleId,
      actorRole: guard.role.id,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          code: result.code,
          error: result.error,
          citationStatus: result.citationStatus,
          conflictWithRuleId: result.conflictWithRuleId,
        },
        { status: result.httpStatus }
      );
    }

    return NextResponse.json({
      ok: true,
      rule: result.rule,
      banner: result.banner,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Gagal mengesahkan aturan demo.",
      },
      { status: 500 }
    );
  }
}
