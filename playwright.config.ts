import fs from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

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
    baseURL: "http://127.0.0.1:3000",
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
      process.platform === "win32" ? "npm.cmd run start" : "npm run start",
    url: "http://127.0.0.1:3000/api/v1/health",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
