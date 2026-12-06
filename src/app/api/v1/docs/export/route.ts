import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import {
  exportDraftDocument,
  type DocFormat,
  type DocKind,
} from "@/lib/docs/generator";

const VALID_KINDS = new Set<string>([
  "sk_poskor",
  "surat_tugas",
  "rencana_operasi",
  "sitrep",
  "ringkasan_hari",
]);

const VALID_FORMATS = new Set<string>(["docx", "pdf"]);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const url = request.nextUrl;
  const rawType = url.searchParams.get("type")?.trim() ?? "sk_poskor";
  const rawFormat = url.searchParams.get("format")?.trim() ?? "docx";
  const poskoId = url.searchParams.get("poskoId")?.trim() || undefined;
  const personnelId = url.searchParams.get("personnelId")?.trim() || undefined;
  const rawPostType = url.searchParams.get("postType")?.trim();
  const postType =
    rawPostType === "poskorwil" || rawPostType === "poskorda"
      ? rawPostType
      : undefined;

  if (!VALID_KINDS.has(rawType)) {
    return NextResponse.json(
      {
        ok: false,
        error: `Jenis dokumen '${rawType}' tidak valid (gunakan: sk_poskor, surat_tugas, rencana_operasi).`,
      },
      { status: 400 }
    );
  }

  if (!VALID_FORMATS.has(rawFormat)) {
    return NextResponse.json(
      {
        ok: false,
        error: `Format ekspor '${rawFormat}' tidak valid (gunakan: docx atau pdf).`,
      },
      { status: 400 }
    );
  }

  const { db } = await getReadyDb();
  const exported = await exportDraftDocument(db, {
    docKind: rawType as DocKind,
    format: rawFormat as DocFormat,
    poskoId,
    personnelId,
    postType,
  });

  return new NextResponse(Buffer.from(exported.buffer), {
    status: 200,
    headers: {
      "content-type": exported.mimeType,
      "content-disposition": `attachment; filename="${exported.filename}"`,
      "cache-control": "no-store",
      "x-mdis-watermark": exported.watermark,
      "x-mdis-doc-kind": exported.docKind,
    },
  });
}
