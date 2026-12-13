import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireLiveSession, resolveLiveActionRole } from "@/lib/auth/guard";
import { canManageLiveLifecycleStatus } from "@/lib/live/lifecycleOverride";
import { OFFICIAL_MANUAL_NOTICE, OFFICIAL_RATIFY_BANNER, type OfficialRowStatus } from "@/lib/live/officialImport/officialImportCore";
import { importOfficialReport, listOfficialRows } from "@/lib/live/officialImport/officialImportStore";
import { parseOfficialReportTable } from "@/lib/live/officialImport/officialReportParser";

export const dynamic = "force-dynamic";

const MAX_TEXT = 200_000;

const ImportBodySchema = z.object({
  text: z.string().min(1).max(MAX_TEXT),
  title: z.string().trim().max(200).optional(),
  publisher: z.string().trim().max(120).optional(),
  documentDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  period: z.string().trim().max(120).optional(),
});

const STATUSES: ReadonlySet<string> = new Set(["USULAN", "DISAHKAN", "DITOLAK"]);

/**
 * N25-10 - impor laporan resmi BNPB/BPBD yang DITEMPEL manusia (bukan umpan otomatis; `bnpb.go.id` menolak klien otomatis
 * dan itu tidak dielakkan). Sesi login nyata + peran berwenang; baris lahir USULAN; nomor telepon/rekening disamarkan dan
 * baris kontak dibuang sebelum apa pun disimpan. Pengesahan per baris ada di rute `[id]`.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;
  if (!canManageLiveLifecycleStatus(live.role)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN_OFFICIAL_IMPORT", error: "Hanya Admin Pusat, Koordinator, Operator Pusdalops, atau Pimpinan MDMC yang berwenang mengimpor laporan resmi." },
      { status: 403 }
    );
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON impor tidak valid." }, { status: 400 });
  }
  const parsedBody = ImportBodySchema.safeParse(raw);
  if (!parsedBody.success) {
    return NextResponse.json({ ok: false, error: "Teks laporan wajib diisi (maks. 200.000 karakter).", issues: parsedBody.error.issues }, { status: 422 });
  }
  const body = parsedBody.data;
  const report = parseOfficialReportTable(body.text, {
    ...(body.title ? { title: body.title } : {}),
    ...(body.publisher ? { publisher: body.publisher } : {}),
    ...(body.documentDate ? { documentDate: body.documentDate } : {}),
    ...(body.period ? { period: body.period } : {}),
  });

  const { db } = await getReadyOpsDb();
  const nowIso = new Date().toISOString();
  const result = await importOfficialReport(db, report, { nowIso });

  // Audit berantai: hanya hitungan dan bendera (tanpa teks tempelan, nama wilayah, atau isi tabel).
  await recordLiveAction(db, {
    actorRole: live.role.id,
    actorUserId: live.user.id,
    action: "official_import.imported",
    entityType: "official_import_batch",
    entityId: result.batchId,
    detail: {
      rows: result.rows.length,
      newRows: result.newCount,
      existingRows: result.existingCount,
      skipped: report.skipped.length,
      masked: report.privacy.masked,
      contactLinesDropped: report.privacy.contactLinesDropped,
    },
  });

  return NextResponse.json(
    {
      ok: true,
      batchId: result.batchId,
      meta: report.meta,
      delimiter: report.delimiter,
      columns: report.columns,
      rows: result.rows,
      newCount: result.newCount,
      existingCount: result.existingCount,
      warnings: report.warnings,
      skipped: report.skipped.map((item) => ({ line: item.line, reason: item.reason, text: item.text.slice(0, 240) })),
      privacy: report.privacy,
      notice: OFFICIAL_MANUAL_NOTICE,
      banner: OFFICIAL_RATIFY_BANNER,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}

/** Daftar baris impor (terbuka dibaca; `canManage` menunjukkan apakah SESI LOGIN pemanggil boleh mengoreksi/mengesahkan). */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const role = await resolveLiveActionRole(request);
  const status = request.nextUrl.searchParams.get("status");
  const { db } = await getReadyOpsDb();
  const rows = await listOfficialRows(db, status && STATUSES.has(status) ? (status as OfficialRowStatus) : undefined);
  return NextResponse.json(
    {
      ok: true,
      canManage: role ? canManageLiveLifecycleStatus(role) : false,
      rows,
      notice: OFFICIAL_MANUAL_NOTICE,
      banner: OFFICIAL_RATIFY_BANNER,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
