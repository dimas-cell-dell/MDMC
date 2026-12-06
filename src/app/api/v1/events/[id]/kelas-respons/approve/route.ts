import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { simSnapshots } from "@/db/schema";
import { requireRole } from "@/lib/auth/guard";
import type { RoleId } from "@/lib/auth/roles";
import { getWorldState } from "@/lib/world/clock";
import {
  RESPONSE_CLASS_META,
  RESPONSE_CLASS_RANK,
  type ResponseClassCode,
} from "@/lib/engines/responseClass";
import {
  CLASS_APPROVAL_SNAPSHOT_PREFIX,
  loadPersistedClassApproval,
  type PersistedClassApproval,
} from "@/lib/world/simSnapshots";

const ApproveClassSchema = z.object({
  targetClass: z.enum(["PANTAU", "C", "B", "A"]),
  downgradeApprovedByPreviousLevel: z.boolean().optional(),
});

const ALLOWED_APPROVERS: Record<ResponseClassCode, readonly RoleId[]> = {
  PANTAU: ["ketua_mdmc_diy", "operator_sleman", "operator_bantul"],
  C: ["pimpinan_pdm_sleman", "pimpinan_pdm_bantul"],
  B: ["pimpinan_pwm"],
  A: ["admin_pusat"],
};

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const raw = (await request.json()) as unknown;
    const parsed = ApproveClassSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Parameter persetujuan Kelas Respons tidak valid.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const { db } = await getReadyDb();
    const state = await getWorldState(db);
    const existing = await loadPersistedClassApproval(db, id);
    const targetClass = parsed.data.targetClass;

    // Cek aturan anti-turun otomatis: penurunan kelas wajib disetujui level sebelumnya
    const isDowngrade =
      existing !== null &&
      RESPONSE_CLASS_RANK[targetClass] <
        RESPONSE_CLASS_RANK[existing.approvedClass];

    if (isDowngrade) {
      if (!parsed.data.downgradeApprovedByPreviousLevel) {
        const prevMeta = RESPONSE_CLASS_META[existing.approvedClass];
        return NextResponse.json(
          {
            ok: false,
            code: "DOWNGRADE_NOT_AUTOMATIC",
            error: `Kelas Respons tidak pernah turun otomatis; penurunan dari Kelas ${existing.approvedClass} ke ${targetClass} memerlukan persetujuan eksplisit ${prevMeta.approverUnit}.`,
          },
          { status: 422 }
        );
      }

      const prevGuard = requireRole(
        request,
        ALLOWED_APPROVERS[existing.approvedClass]
      );
      if (!prevGuard.ok) {
        return prevGuard.response;
      }
    } else {
      const guard = requireRole(request, ALLOWED_APPROVERS[targetClass]);
      if (!guard.ok) {
        return guard.response;
      }
    }

    const activeGuard = requireRole(
      request,
      isDowngrade && existing
        ? ALLOWED_APPROVERS[existing.approvedClass]
        : ALLOWED_APPROVERS[targetClass]
    );
    if (!activeGuard.ok) {
      return activeGuard.response;
    }

    const record: PersistedClassApproval = {
      eventId: id,
      approvedClass: targetClass,
      approvedByRole: activeGuard.role.id,
      approvedByJabatan: activeGuard.role.jabatan,
      approvedAtWorldTime: state.currentTime,
      demoNotice: "Pengesahan demo, bukan pengesahan resmi MDMC",
    };

    const snapKey = `${CLASS_APPROVAL_SNAPSHOT_PREFIX}${id}`;
    const serialized = JSON.stringify(record);

    if (!existing) {
      await db.insert(simSnapshots).values({
        key: snapKey,
        valueJson: serialized,
        worldTime: state.currentTime,
        updatedByBeat: state.lastBeat,
      });
    } else {
      await db
        .update(simSnapshots)
        .set({
          valueJson: serialized,
          worldTime: state.currentTime,
          updatedByBeat: state.lastBeat,
        })
        .where(eq(simSnapshots.key, snapKey));
    }

    return NextResponse.json({
      ok: true,
      approval: record,
      internalLabel: "Internal MDMC (usulan)",
      officialStatus: null,
      ruleNotice: "Belum ada aturan yang disahkan — keputusan ini bersifat demo",
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal memproses persetujuan Kelas Respons.",
      },
      { status: 500 }
    );
  }
}
