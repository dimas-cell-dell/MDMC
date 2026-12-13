/**
 * N24-2 - audit keamanan: (1) setiap rute tulis (POST/PUT/PATCH/DELETE) berpagar atau terdaftar sebagai publik dengan
 * alasan; (2) tidak ada SSRF (rute tidak memanggil fetch dan semua host keluar HTTPS tetap); (3) header keamanan;
 * (4) kuki sesi; (5) pembatas laju.
 */
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { buildSessionCookie } from "@/lib/auth/session";
import { createRateLimiter, clientIpOf } from "@/lib/security/rateLimit";
import { SECURITY_HEADERS } from "@/lib/security/headers";

const API_ROOT = path.join(process.cwd(), "src", "app", "api", "v1");

function routeFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...routeFiles(full));
    else if (entry.name === "route.ts") out.push(full);
  }
  return out;
}

/** Rute tulis tanpa pagar peran/sesi: sengaja publik (masukan warga/uji) atau hanya komputasi tanpa menyimpan data. */
const PUBLIC_WRITE_ALLOWLIST: Record<string, string> = {
  "auth/login": "mengautentikasi; dibatasi percobaan + penguncian akun (N21-2)",
  "auth/logout": "mengakhiri sesi milik pemanggil sendiri (kuki dibersihkan; tanpa efek tanpa sesi)",
  "citizen-reports": "laporan warga publik; persetujuan wajib, pembatas per perangkat + per IP (N23-3/N24-2)",
  "usability": "tanggapan uji kegunaan anonim; kapasitas + pembatas per IP (N22-5/N24-2)",
  "briefing/ask": "tanya data bersumber: baca-saja, pembatas per IP (N23-1/N24-2)",
  "kelas-respons": "komputasi usulan Kelas Respons (tidak menyimpan, tanpa status resmi)",
  "events/[id]/kelas-respons/what-if": "simulasi what-if (tidak menyimpan)",
  "siaga": "komputasi usulan Tingkat Siaga (tidak menyimpan)",
  "needs": "komputasi kebutuhan (tidak menyimpan)",
  "qrd": "komputasi Quick Response Deployment (tidak menyimpan; pengerahan nyata lewat qrd/dispatch berpagar)",
};

/**
 * Rute tulis lawas (sebelum Master Run) yang memvalidasi badan JSON dengan koersi `typeof` manual, bukan zod. Daftar ini
 * TIDAK boleh bertambah: rute baru wajib memakai zod/pengurai terpusat. Dicatat sebagai keterbatasan (LIMITATIONS §21).
 */
const MANUAL_VALIDATION_LEGACY: ReadonlySet<string> = new Set([
  "asesmen", "citizen-reports", "field", "field-reports", "lazismu", "lazismu/distributions", "lazismu/report",
  "meal", "meal/feedback/[id]/status", "meal/hoax", "meal/hoax/[id]/clarify", "posko/poskor", "posko/posyan",
  "posko/relawan/[id]/status", "qrd", "qrd/dispatch", "sitrep",
]);

const GUARD =/requirePermission|requireLiveSession|requireRoleForMode|requireRole\b|resolveRequestRole|guardWrite|resolveLiveActionRole|authorizeWrite/;

function relRoute(file: string): string {
  return path.relative(API_ROOT, path.dirname(file)).split(path.sep).join("/");
}

function sourceWithShared(file: string): string {
  const dir = path.dirname(file);
  let text = fs.readFileSync(file, "utf8");
  for (const sibling of ["_shared.ts", path.join("..", "_shared.ts")]) {
    const candidate = path.join(dir, sibling);
    if (fs.existsSync(candidate)) text += "\n" + fs.readFileSync(candidate, "utf8");
  }
  return text;
}

describe("N24-2 audit keamanan - rute tulis", () => {
  const mutating = routeFiles(API_ROOT).filter((file) => /export\s+async\s+function\s+(POST|PUT|PATCH|DELETE)\b/.test(fs.readFileSync(file, "utf8")));

  it("menemukan rute tulis (sanity)", () => {
    expect(mutating.length).toBeGreaterThan(60);
  });

  it("setiap rute tulis memakai pagar sesi/peran ATAU terdaftar publik beralasan; tidak ada entri daftar yang usang", () => {
    const unguarded: string[] = [];
    const routes = new Set<string>();
    for (const file of mutating) {
      const route = relRoute(file);
      routes.add(route);
      if (GUARD.test(sourceWithShared(file))) continue;
      if (!(route in PUBLIC_WRITE_ALLOWLIST)) unguarded.push(route);
    }
    expect(unguarded, `rute tulis tanpa pagar dan tidak terdaftar: ${unguarded.join(", ")}`).toEqual([]);
    for (const route of Object.keys(PUBLIC_WRITE_ALLOWLIST)) expect(routes.has(route), `entri usang: ${route}`).toBe(true);
  });

  it("rute tulis yang menerima badan JSON memvalidasi dengan zod atau memanggil pengurai terpusat", () => {
    const weak: string[] = [];
    for (const file of mutating) {
      const text = sourceWithShared(file);
      if (!/request\.json\(\)|readJson\(|req\.json\(\)/.test(text)) continue;
      if (!/safeParse|\.parse\(|z\.object|Schema|parseSubmission|validate[A-Z]|readJson\(/.test(text)) weak.push(relRoute(file));
    }
    const unexpected = weak.filter((route) => !MANUAL_VALIDATION_LEGACY.has(route));
    expect(unexpected, `rute baru tanpa validasi zod: ${unexpected.join(", ")}`).toEqual([]);
    for (const route of MANUAL_VALIDATION_LEGACY) expect(weak.includes(route), `entri lawas usang (kini tervalidasi?): ${route}`).toBe(true);
  });
});

describe("N24-2 audit keamanan - SSRF dan sambungan keluar", () => {
  it("satu-satunya rute yang memanggil fetch adalah proksi glyph peta: host tetap https + parameter disaring ketat", () => {
    const offenders = routeFiles(API_ROOT).filter((file) => /\bfetch\s*\(/.test(fs.readFileSync(file, "utf8")));
    expect(offenders.map(relRoute)).toEqual(["map/glyphs/[fontstack]/[range]"]);
    expect(fs.readFileSync(offenders[0], "utf8")).toMatch(/GLYPH_UPSTREAM_BASE = "https:\/\/[a-z.]+"/);
  });

  it("proksi glyph menolak traversal/nama aneh TANPA memanggil jaringan", async () => {
    const { GET } = await import("@/app/api/v1/map/glyphs/[fontstack]/[range]/route");
    const calls: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: unknown) => {
      calls.push(String(input));
      return new Response(new Uint8Array([1, 2, 3]));
    }) as typeof fetch;
    try {
      for (const [fontstack, range] of [["..", "0-255.pbf"], ["Open Sans Regular", ".."], ["a/../b", "0-255.pbf"], ["Open Sans Regular", "abc"], ["x".repeat(200), "0-255.pbf"]]) {
        const res = await GET(new Request("http://127.0.0.1/x"), { params: Promise.resolve({ fontstack, range }) });
        expect(res.status).toBe(200);
        expect((await res.arrayBuffer()).byteLength).toBe(0);
      }
      expect(calls).toEqual([]);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("seluruh URL absolut di src/lib memakai https (kecuali loopback, domain lokal, dan namespace XML)", () => {
    const bad: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.tsx?$/.test(entry.name)) {
          for (const m of fs.readFileSync(full, "utf8").matchAll(/http:\/\/([A-Za-z0-9.-]+)/g)) {
            if (!/^(127\.0\.0\.1|localhost|mdis\.local|www\.w3\.org|example\.test)$/.test(m[1])) bad.push(`${path.relative(process.cwd(), full)} -> ${m[0]}`);
          }
        }
      }
    };
    walk(path.join(process.cwd(), "src", "lib"));
    expect(bad).toEqual([]);
  });
});

describe("N24-2 audit keamanan - header & kuki", () => {
  const byName = new Map(SECURITY_HEADERS.map((h) => [h.key.toLowerCase(), h.value]));

  it("header keamanan dasar terpasang di seluruh rute lewat next.config", async () => {
    expect(byName.get("x-content-type-options")).toBe("nosniff");
    expect(byName.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(byName.get("x-frame-options")).toBe("SAMEORIGIN"); // Cerita Modul/Tur memakai iframe sesama-asal
    expect(byName.get("permissions-policy")).toMatch(/camera=\(\)/);
    const csp = byName.get("content-security-policy") ?? "";
    for (const directive of ["frame-ancestors 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"]) expect(csp).toContain(directive);
    const configured = await nextConfig.headers?.();
    expect(configured?.some((rule) => rule.source === "/(.*)" && rule.headers.length === SECURITY_HEADERS.length)).toBe(true);
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it("kuki sesi HttpOnly + SameSite=Lax, dan Secure bila HTTPS", () => {
    const plain = buildSessionCookie("nilai", { secure: false, maxAgeSeconds: 60 });
    const secure = buildSessionCookie("nilai", { secure: true, maxAgeSeconds: 60 });
    expect(plain).toMatch(/HttpOnly/);
    expect(plain).toMatch(/SameSite=Lax/);
    expect(plain).not.toMatch(/Secure/);
    expect(secure).toMatch(/Secure/);
  });
});

describe("N24-2 audit keamanan - pembatas laju", () => {
  it("memblokir setelah batas dalam jendela dan pulih setelah jendela lewat; kunci terpisah", () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 1000 });
    expect([1, 2, 3].map(() => limiter.check("a", 0).allowed)).toEqual([true, true, true]);
    const blocked = limiter.check("a", 500);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(limiter.check("b", 500).allowed).toBe(true);
    expect(limiter.check("a", 1001).allowed).toBe(true);
  });

  it("memangkas memori: kunci kedaluwarsa dibuang dan jumlah kunci dibatasi", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 10, maxKeys: 5 });
    for (let i = 0; i < 20; i += 1) limiter.check(`k${i}`, 0);
    expect(limiter.size()).toBeLessThanOrEqual(5);
    limiter.check("x", 1000);
    expect(limiter.size()).toBeLessThanOrEqual(2);
  });

  it("rute publik menerapkan pembatas: permintaan ke-61 dari IP yang sama dalam semenit => 429 + retry-after (tanpa menyentuh DB)", async () => {
    const { POST } = await import("@/app/api/v1/usability/route");
    const make = (ip: string) =>
      new NextRequest("http://127.0.0.1/api/v1/usability", { method: "POST", headers: { "x-forwarded-for": ip, "content-type": "application/json" }, body: "{}" });
    const statuses: number[] = [];
    for (let i = 0; i < 61; i += 1) statuses.push((await POST(make("203.0.113.50"))).status);
    expect(statuses.slice(0, 60).every((s) => s === 422)).toBe(true);
    expect(statuses[60]).toBe(429);
    const other = await POST(make("203.0.113.51"));
    expect(other.status).toBe(422);
    const blocked = await POST(make("203.0.113.50"));
    expect(blocked.headers.get("retry-after")).toMatch(/^[1-9][0-9]*$/);
    expect(await blocked.json()).toMatchObject({ ok: false, code: "RATE_LIMITED" });
  });

  it("IP klien dari x-forwarded-for (entri pertama) atau 'lokal'", () => {
    const h = (v?: string) => ({ headers: new Headers(v ? { "x-forwarded-for": v } : {}) });
    expect(clientIpOf(h("203.0.113.9, 10.0.0.1"))).toBe("203.0.113.9");
    expect(clientIpOf(h())).toBe("lokal");
  });
});
