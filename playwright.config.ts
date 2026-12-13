import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// N21-2: server uji berjalan sebagai produksi (`next start`) sehingga login menuntut `MDIS_SESSION_SECRET`.
// Dibuat ACAK per jalankan bila belum diatur (tidak ada rahasia di repo); diwarisi proses server (webServer) dan
// proses uji (pembantu `tests/e2e/helpers/liveAuth.ts` menandatangani sesi uji dengan rahasia yang sama).
if ((process.env.MDIS_SESSION_SECRET ?? "").trim().length < 32) {
  process.env.MDIS_SESSION_SECRET = randomBytes(32).toString("hex");
}

function resolveWindowsBrowserChannel(): "chrome" | "msedge" | undefined {
  if (process.platform !== "win32") {
    return undefined;
  }

  const localAppData = process.env.LOCALAPPDATA ?? "";
  const playwrightCache =
    process.env.PLAYWRIGHT_BROWSERS_PATH ||
    path.join(localAppData, "ms-playwright");

  if (playwrightCache && fs.existsSync(playwrightCache)) {
    const entries = fs.readdirSync(playwrightCache);
    if (entries.some((name) => name.startsWith("chromium"))) {
      return undefined;
    }
  }

  const chromePath = path.join(
    "C:",
    "Program Files",
    "Google",
    "Chrome",
    "Application",
    "chrome.exe"
  );
  if (fs.existsSync(chromePath)) {
    return "chrome";
  }

  const edgePath = path.join(
    "C:",
    "Program Files (x86)",
    "Microsoft",
    "Edge",
    "Application",
    "msedge.exe"
  );
  if (fs.existsSync(edgePath)) {
    return "msedge";
  }

  return undefined;
}

const resolvedChannel = resolveWindowsBrowserChannel();

// Port server uji dapat diubah lewat MDIS_E2E_PORT (default 3000) agar verifikasi
// tidak bentrok dengan server `next start` lain yang sedang berjalan di host.
const e2ePort = /^\d{2,5}$/.test(process.env.MDIS_E2E_PORT ?? "")
  ? String(process.env.MDIS_E2E_PORT)
  : "3000";
const e2eBaseUrl = `http://127.0.0.1:${e2ePort}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  reporter: "list",
  use: {
    baseURL: e2eBaseUrl,
    viewport: { width: 1440, height: 900 },
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(resolvedChannel ? { channel: resolvedChannel } : {}),
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
  webServer: {
    command:
      process.platform === "win32"
        ? `npm.cmd run start -- -p ${e2ePort}`
        : `npm run start -- -p ${e2ePort}`,
    url: `${e2eBaseUrl}/api/v1/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
