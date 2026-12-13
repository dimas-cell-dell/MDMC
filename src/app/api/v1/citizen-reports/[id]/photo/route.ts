import { NextRequest, NextResponse } from "next/server";
import { loadPhoto } from "@/lib/citizen/service";
import { isAuthorizedViewer, loadDbs, modeOf, NO_STORE } from "../../_shared";

export const dynamic = "force-dynamic";

/** Foto laporan: hanya peran berwenang. Foto sudah dibersihkan dari metadata; foto Simulasi berupa ilustrasi SVG berlabel. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const id = (await context.params).id;
  const mode = modeOf(request);
  if (!/^cr_[A-Za-z0-9_]{3,40}$/.test(id)) return NextResponse.json({ ok: false, error: "ID laporan tidak valid." }, { status: 422, headers: NO_STORE });
  if (!(await isAuthorizedViewer(request, mode))) {
    return NextResponse.json({ ok: false, code: "FORBIDDEN", error: "Foto laporan warga hanya untuk unit MDMC atau Pimpinan yang berwenang." }, { status: 403, headers: NO_STORE });
  }
  const photo = await loadPhoto(mode, await loadDbs(), id);
  if (!photo) return NextResponse.json({ ok: false, error: "Foto tidak ditemukan." }, { status: 404, headers: NO_STORE });
  if (photo.kind === "svg") {
    return new NextResponse(photo.svg, { status: 200, headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });
  }
  return new NextResponse(Buffer.from(photo.bytes), { status: 200, headers: { "content-type": "image/jpeg", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}