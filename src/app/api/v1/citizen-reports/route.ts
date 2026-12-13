import { NextRequest, NextResponse } from "next/server";
import { loadCitizenView, submitCitizenReport } from "@/lib/citizen/service";
import { createRateLimiter } from "@/lib/security/rateLimit";
import { enforceRateLimit } from "@/lib/security/rateLimitGuard";
import { isAuthorizedViewer, loadDbs, modeOf, NO_STORE } from "./_shared";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 400_000;
/** N24-2: pembatas per IP di atas pembatas per perangkat (satu IP dapat mewakili banyak warga di jaringan yang sama: longgar). */
const IP_LIMITER = createRateLimiter({ limit: 60, windowMs: 60_000 });

/** Daftar tiket dan klaster. Tanpa peran berwenang hanya data teragregasi (jenis, kabupaten, status); tanpa uraian/koordinat/foto/kontak. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const mode = modeOf(request);
  const authorized = await isAuthorizedViewer(request, mode);
  const view = await loadCitizenView(mode, await loadDbs(), authorized);
  return NextResponse.json({ ok: true, ...view, authorized, verificationNotice: "Laporan warga belum diverifikasi; konfirmasi hanya oleh relawan atau otoritas." }, { headers: NO_STORE });
}

/** Pengiriman publik (tanpa login). Persetujuan wajib; pembatas laju per perangkat; idempoten lewat `clientRef` (sinkron luring aman). */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const limited = enforceRateLimit(IP_LIMITER, request);
  if (limited) return limited;
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, code: "TOO_LARGE", error: "Laporan terlalu besar (foto diperkecil otomatis oleh aplikasi)." }, { status: 413, headers: NO_STORE });
  }
  let body: Record<string, unknown>;
  try {
    const parsed = (await request.json()) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bukan objek");
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400, headers: NO_STORE });
  }
  const mode = body.mode === "live" ? "live" : modeOf(request);
  const result = await submitCitizenReport(mode, await loadDbs(), body);
  if (!result.ok) return NextResponse.json({ ok: false, code: result.code, error: result.error }, { status: result.status, headers: NO_STORE });
  return NextResponse.json(
    {
      ok: true,
      mode,
      deduplicated: result.deduplicated,
      ticket: result.ticket,
      cluster: result.cluster ? { id: result.cluster.id, reportCount: result.cluster.reportCount, deviceCount: result.cluster.deviceCount, triggersGroundCheck: result.cluster.triggersGroundCheck } : null,
      groundCheck: result.trigger ? { assigned: result.trigger.assignmentId !== null, proposal: result.trigger.proposal } : null,
      verificationNotice: "Laporan Anda belum diverifikasi. Konfirmasi hanya oleh relawan atau otoritas.",
    },
    { status: result.deduplicated ? 200 : 201, headers: NO_STORE }
  );
}