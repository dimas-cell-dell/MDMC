import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./src/lib/security/headers";

/**
 * Direktori keluaran build dapat diganti lewat `MDIS_DIST_DIR` (mis. `.next-verify`) agar build
 * verifikasi tidak menimpa `.next` milik server `next start` yang sedang berjalan di mesin yang sama.
 * Hanya nama folder sederhana yang diterima; selain itu kembali ke `.next` (deviasi N19-2).
 */
function resolveDistDir(): string {
  const raw = process.env.MDIS_DIST_DIR?.trim();
  return raw && /^\.?[A-Za-z0-9_-]+$/.test(raw) ? raw : ".next";
}

const nextConfig: NextConfig = {
  distDir: resolveDistDir(),
  serverExternalPackages: ["@libsql/client"],
  poweredByHeader: false,
  // N24-2: header keamanan dasar untuk seluruh rute (lihat src/lib/security/headers.ts).
  async headers() {
    return [{ source: "/(.*)", headers: SECURITY_HEADERS.map((header) => ({ key: header.key, value: header.value })) }];
  },
  outputFileTracingIncludes: {
    "/api/**": [
      "./data/region/diy/**/*",
      "./data/fiktif/**/*",
      "./data/aturan/**/*",
      "./docs/NASKAH-PRESENTER.md",
    ],
  },
};

export default nextConfig;
