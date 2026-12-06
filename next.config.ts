import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client"],
  poweredByHeader: false,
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
