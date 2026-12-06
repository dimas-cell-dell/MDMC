import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const GLYPH_CACHE = new Map<string, Uint8Array>();
const GLYPH_UPSTREAM_BASE = "https://fonts.openmaptiles.org";
const GLYPH_TIMEOUT_MS = 2500;

export async function GET(
  _request: Request,
  context: { params: Promise<{ fontstack: string; range: string }> }
): Promise<NextResponse> {
  const { fontstack, range } = await context.params;
  const safeFont = fontstack.replace(/[^a-zA-Z0-9 _\-.,]/g, "").trim();
  const safeRange = range.replace(/[^0-9\-.pbf]/g, "").trim();
  const cacheKey = `${safeFont}/${safeRange}`;

  // 1. Cek cache memori
  const cached = GLYPH_CACHE.get(cacheKey);
  if (cached) {
    return new NextResponse(Buffer.from(cached), {
      status: 200,
      headers: {
        "content-type": "application/x-protobuf",
        "cache-control": "public, max-age=86400",
      },
    });
  }

  // 2. Cek bundel font PBF lokal luring (data/region/diy/fonts/<font>/<range>)
  const localPath = path.join(
    process.cwd(),
    "data",
    "region",
    "diy",
    "fonts",
    safeFont,
    safeRange
  );
  if (fs.existsSync(localPath)) {
    try {
      const localBytes = new Uint8Array(fs.readFileSync(localPath));
      GLYPH_CACHE.set(cacheKey, localBytes);
      return new NextResponse(Buffer.from(localBytes), {
        status: 200,
        headers: {
          "content-type": "application/x-protobuf",
          "cache-control": "public, max-age=86400",
        },
      });
    } catch {
      // Lanjut ke upstream bila gagal baca disk
    }
  }

  // 3. Fallback daring ke OpenMapTiles fonts (mendukung Open Sans Regular/Semibold/Bold)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GLYPH_TIMEOUT_MS);
  try {
    const upstreamUrl = `${GLYPH_UPSTREAM_BASE}/${encodeURIComponent(safeFont)}/${encodeURIComponent(safeRange)}`;
    const res = await fetch(upstreamUrl, {
      signal: controller.signal,
      headers: { "user-agent": "MDIS-MDMC/0.1 (MapGlyphProxy)" },
    });
    if (res.ok) {
      const bytes = new Uint8Array(await res.arrayBuffer());
      GLYPH_CACHE.set(cacheKey, bytes);
      return new NextResponse(Buffer.from(bytes), {
        status: 200,
        headers: {
          "content-type": "application/x-protobuf",
          "cache-control": "public, max-age=86400",
        },
      });
    }
  } catch {
    // Fallback luring yang sah: protobuf kosong agar MapLibre tetap berjalan tanpa error konsol
  } finally {
    clearTimeout(timer);
  }

  return new NextResponse(Buffer.alloc(0), {
    status: 200,
    headers: {
      "content-type": "application/x-protobuf",
      "cache-control": "no-store",
    },
  });
}
