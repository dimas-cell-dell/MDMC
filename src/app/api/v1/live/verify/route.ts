import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyLiveDbs } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import {
  buildCoordinatorCorroboratingEntry,
  canVerifyTier3LiveSignal,
  persistCoordinatorVerification,
} from "@/lib/live/verification";

export const dynamic = "force-dynamic";

const LiveVerifySchema = z.object({
  incidentId: z.string().min(2).max(180),
  sourceType: z.enum([
    "BMKG",
    "USGS",
    "BNPB",
    "PVMBG",
    "VAAC",
    "KEMANUSIAAN",
    "BERITA",
    "RELAWAN",
    "OSINT",
  ]),
  note: z.string().max(400).optional(),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const role = resolveRequestRole(request);
  if (!role) {
    return NextResponse.json(
      {
        ok: false,
        code: "ROLE_REQUIRED",
        error: "Peran aktif wajib dipilih untuk memverifikasi sinyal awal Tier 3.",
      },
      { status: 403 }
    );
  }

  if (!canVerifyTier3LiveSignal(role)) {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN_VERIFY",
        error:
          "Hanya Koordinator, Operator Pusdalops, atau Pimpinan MDMC yang berwenang memverifikasi sinyal awal Tier 3.",
      },
      { status: 403 }
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON verifikasi tidak valid." },
      { status: 400 }
    );
  }

  const parsed = LiveVerifySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Parameter verifikasi sinyal Tier 3 tidak lengkap atau tidak valid.",
        issues: parsed.error.issues,
      },
      { status: 422 }
    );
  }

  const dbs = await getReadyLiveDbs();
  const record = await persistCoordinatorVerification(dbs, {
    incidentId: parsed.data.incidentId,
    sourceType: parsed.data.sourceType,
    role,
    note: parsed.data.note,
  });

  clearLiveAggregatorCache();

  return NextResponse.json(
    {
      ok: true,
      incidentId: record.incidentId,
      trustTier: "TIER_2_TERKONFIRMASI",
      trustBadgeLabel: "Terkonfirmasi Koordinator MDMC",
      verificationStatus: "TERVERIFIKASI",
      officialStatus: null,
      verifiedByRole: record.verifiedByRole,
      verifiedByJabatan: record.verifiedByJabatan,
      verifiedAt: record.verifiedAt,
      note: record.note,
      corroboratingEntry: buildCoordinatorCorroboratingEntry(record),
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
