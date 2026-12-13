import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const GLYPH_CACHE = new Map<string, Uint8Array>();
const GLYPH_UPSTREAM_BASE = "https://fonts.openmaptiles.org";
const GLYPH_TIMEOUT_MS = 2500;
const GLYPH_CACHE_MAX_ENTRIES = 200;
const FONT_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _,-]{0,63}$/;
const RANGE_PATTERN = /^[0-9]{1,6}-[0-9]{1,6}\.pbf$/;

function emptyGlyph(): NextResponse {
  return new NextResponse(Buffer.alloc(0), { status: 200, headers: { "content-type": "application/x-protobuf", "cache-control": "no-store" } });
}

function rememberGlyph(key: string, bytes: Uint8Array): void {
  if (GLYPH_CACHE.size >= GLYPH_CACHE_MAX_ENTRIES) {
    const oldest = GLYPH_CACHE.keys().next();
    if (!oldest.done) GLYPH_CACHE.delete(oldest.value);
  }
  GLYPH_CACHE.set(key, bytes);
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ fontstack: string; range: string }> }
): Promise<NextResponse> {
  const { fontstack, range } = await context.params;
  // N24-2: daftar putih ketat (nama font tanpa titik/garis miring; rentang `<n>-<n>.pbf`). Masukan lain => PBF kosong,
  // tanpa membaca disk dan tanpa memanggil jaringan (anti path traversal/SSRF/pembengkakan cache).
  if (!FONT_NAME_PATTERN.test(fontstack) || !RANGE_PATTERN.test(range)) return emptyGlyph();
  const safeFont = fontstack.trim();
  const safeRange = range;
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
      rememberGlyph(cacheKey, localBytes);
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
      rememberGlyph(cacheKey, bytes);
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
