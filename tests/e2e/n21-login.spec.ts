/**
 * N21-2 · Login & sesi nyata Mode Live (`/masuk`, `/api/v1/auth/*`).
 *
 * Hermetik: akun uji fiktif (`*.mdmc.test`) dibuat langsung di opsDb server uji lewat `helpers/liveAuth`; tidak ada
 * jaringan keluar dan tidak ada data Live yang tertulis (aksi tulis yang diuji ditolak SEBELUM menyimpan apa pun).
 * Yang dijaga:
 *  - API: `/auth/me` anonim, rute admin 401, kredensial salah → pesan seragam (tidak membocorkan keberadaan akun),
 *    cookie `HttpOnly` + `SameSite=Lax` (+ `Secure` hanya lewat HTTPS), hash/kata sandi tidak pernah dikirim balik;
 *  - UI: validasi formulir, `next` berbahaya diabaikan, chip sesi, keluar mencabut sesi di server (cookie lama mati);
 *  - akun dengan kata sandi sekali pakai wajib menggantinya (sesi tertahan 403 sampai diganti; kata sandi lama mati);
 *  - aksi tulis Mode Live tanpa sesi memunculkan ajakan masuk (Esc menutup; tautan membawa ke `/masuk?next=…`);
 *  - `/masuk`: 0 pelanggaran axe serius/kritis, tanpa gulir horizontal 390 px, target sentuh ≥ 44 px.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { generatePassword } from "../../src/lib/auth/password";
import { provisionLiveAccount } from "./helpers/liveAuth";

const INVALID_CREDENTIALS = "Nama pengguna atau kata sandi salah.";
const SESSION_COOKIE = "mdis_session";

async function sessionCookie(page: Page) {
  const cookies = await page.context().cookies();
  return cookies.find((cookie) => cookie.name === SESSION_COOKIE);
}

async function fillLogin(page: Page, username: string, password: string): Promise<void> {
  await page.getByTestId("login-username").fill(username);
  await page.getByTestId("login-password").fill(password);
}

test.describe("N21-2 — login Mode Live", () => {
  test("1. API: /auth/me anonim, rute admin 401, kredensial salah seragam, cookie aman, hash tak pernah keluar", async ({ request }) => {
    const me = await request.get("/api/v1/auth/me");
    expect(me.status()).toBe(200);
    expect(me.headers()["cache-control"] ?? "").toContain("no-store");
    expect(await me.json()).toMatchObject({ ok: true, authConfigured: true, session: null });

    const users = await request.get("/api/v1/auth/users");
    expect(users.status()).toBe(401);
    expect(((await users.json()) as { code: string }).code).toBe("SESSION_REQUIRED");
    // Header peran demo (milik Mode Simulasi) tidak memberi akses ke manajemen akun.
    const demo = await request.get("/api/v1/auth/users", { headers: { "x-mdis-role": "admin_pusat" } });
    expect(demo.status()).toBe(401);

    const account = await provisionLiveAccount("operator_diy", { tag: "api" });

    // Kata sandi salah dan nama pengguna tak dikenal ⇒ respons SERAGAM (tidak membocorkan keberadaan akun).
    const wrongPassword = await request.post("/api/v1/auth/login", {
      data: { username: account.username, password: `${account.password}-salah` },
    });
    const unknownUser = await request.post("/api/v1/auth/login", {
      data: { username: "tidak.ada.akun@mdmc.test", password: "kata-sandi-apa-saja-123" },
    });
    expect(wrongPassword.status()).toBe(401);
    expect(unknownUser.status()).toBe(401);
    const wrongBody = (await wrongPassword.json()) as { error: string };
    const unknownBody = (await unknownUser.json()) as { error: string };
    expect(wrongBody.error).toBe(INVALID_CREDENTIALS);
    expect(unknownBody.error).toBe(wrongBody.error);
    expect(wrongPassword.headers()["set-cookie"]).toBeUndefined();

    // Login benar: cookie HttpOnly + SameSite=Lax + Path=/ + Max-Age; tanpa Secure di HTTP biasa.
    const ok = await request.post("/api/v1/auth/login", {
      data: { username: account.username, password: account.password },
    });
    expect(ok.status()).toBe(200);
    const setCookie = ok.headers()["set-cookie"] ?? "";
    expect(setCookie).toMatch(new RegExp(`${SESSION_COOKIE}=[^;\\s]+`));
    expect(setCookie).toMatch(/;\s*HttpOnly/i);
    expect(setCookie).toMatch(/;\s*SameSite=Lax/i);
    expect(setCookie).toMatch(/;\s*Path=\//i);
    expect(setCookie).toMatch(/;\s*Max-Age=\d+/i);
    expect(setCookie).not.toMatch(/;\s*Secure/i);
    expect(setCookie).not.toMatch(/;\s*Domain=/i);
    const okText = JSON.stringify(await ok.json());
    expect(okText).not.toContain(account.password);
    expect(okText).not.toMatch(/scrypt|passwordHash|password_hash/i);

    // Konteks `request` kini membawa cookie ⇒ /auth/me menampilkan sesi tanpa hash/kata sandi.
    const meAfter = (await (await request.get("/api/v1/auth/me")).json()) as {
      session: { user: { username: string; roleId: string }; mustChangePassword: boolean } | null;
    };
    expect(meAfter.session?.user.username).toBe(account.username);
    expect(meAfter.session?.user.roleId).toBe("operator_diy");
    expect(meAfter.session?.mustChangePassword).toBe(false);
    expect(JSON.stringify(meAfter)).not.toMatch(/scrypt|passwordHash|password_hash/i);

    // Operator bukan admin_pusat ⇒ 403 pada manajemen akun (sesi valid, peran salah).
    const forbidden = await request.get("/api/v1/auth/users");
    expect(forbidden.status()).toBe(403);

    // Lewat HTTPS (proksi) cookie wajib Secure.
    const behindHttps = await request.post("/api/v1/auth/login", {
      headers: { "x-forwarded-proto": "https" },
      data: { username: account.username, password: account.password },
    });
    expect(behindHttps.status()).toBe(200);
    expect(behindHttps.headers()["set-cookie"] ?? "").toMatch(/;\s*Secure/i);
  });

  test("2. UI /masuk: validasi, pesan seragam, `next` berbahaya diabaikan, chip sesi, keluar mencabut sesi di server", async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    const account = await provisionLiveAccount("operator_diy", { tag: "ui" });

    await page.goto(`/masuk?next=${encodeURIComponent("//evil.example/phish")}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("login-form")).toBeVisible();
    await expect(page.getByTestId("login-page").getByRole("heading", { level: 1 })).toContainText("Masuk");
    await expect(page.getByTestId("link-masuk")).toHaveCount(0); // tidak menawarkan tautan masuk di halaman masuk
    await expect(page.getByTestId("session-chip")).toHaveCount(0);

    // Tombol Masuk menunggu kedua kolom terisi.
    await expect(page.getByTestId("login-submit")).toBeDisabled();
    await page.getByTestId("login-username").fill(account.username);
    await expect(page.getByTestId("login-submit")).toBeDisabled();

    // Kata sandi tersembunyi secara bawaan; kotak centang menampilkannya.
    await page.getByTestId("login-password").fill(`${account.password}-salah`);
    await expect(page.getByTestId("login-password")).toHaveAttribute("type", "password");
    await page.getByTestId("login-show-password").check();
    await expect(page.getByTestId("login-password")).toHaveAttribute("type", "text");
    await page.getByTestId("login-show-password").uncheck();
    await expect(page.getByTestId("login-password")).toHaveAttribute("type", "password");

    await page.getByTestId("login-submit").click();
    await expect(page.getByTestId("login-error")).toHaveText(INVALID_CREDENTIALS);
    await expect(page.getByTestId("login-error")).toHaveAttribute("role", "alert");
    expect(await sessionCookie(page)).toBeUndefined();

    // Kata sandi benar ⇒ diarahkan ke "/" (bukan situs luar), chip sesi tampil.
    await fillLogin(page, account.username, account.password);
    await page.getByTestId("login-submit").click();
    await page.waitForURL((url) => url.pathname === "/" && !url.search.includes("evil"), { timeout: 30_000 });
    expect(new URL(page.url()).origin).toBe(new URL(baseURL ?? "http://127.0.0.1:3000").origin);
    const chip = page.getByTestId("session-chip");
    await expect(chip).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("session-chip-label")).toContainText("Akun Uji E2E operator_diy");
    await expect(page.getByTestId("link-masuk")).toHaveCount(0);

    const cookie = await sessionCookie(page);
    expect(cookie, "cookie sesi harus terpasang").toBeDefined();
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("Lax");
    expect(cookie?.secure).toBe(false);
    expect(cookie?.path).toBe("/");
    const lifetimeSeconds = (cookie?.expires ?? 0) - Date.now() / 1000;
    expect(lifetimeSeconds).toBeGreaterThan(60);
    expect(lifetimeSeconds).toBeLessThanOrEqual(24 * 3600 + 120);
    const oldCookieValue = cookie?.value ?? "";

    // Sesi terbaca server.
    const me = (await (await page.request.get("/api/v1/auth/me")).json()) as { session: { user: { username: string } } | null };
    expect(me.session?.user.username).toBe(account.username);

    // Keluar: chip hilang, tautan masuk kembali, cookie terhapus, dan cookie LAMA tidak lagi berlaku di server.
    await page.getByTestId("btn-logout").click();
    await expect(page.getByTestId("link-masuk")).toBeVisible();
    await expect(page.getByTestId("session-chip")).toHaveCount(0);
    expect((await sessionCookie(page))?.value ?? "").toBe("");
    const afterLogout = (await (await page.request.get("/api/v1/auth/me")).json()) as { session: unknown };
    expect(afterLogout.session).toBeNull();
    const replay = (await (
      await request.get("/api/v1/auth/me", { headers: { cookie: `${SESSION_COOKIE}=${oldCookieValue}` } })
    ).json()) as { session: unknown };
    expect(replay.session, "cookie lama harus mati setelah keluar (sesi dicabut di server)").toBeNull();

    // `next` aman diikuti: masuk lagi dengan `next=/field`.
    await page.goto(`/masuk?next=${encodeURIComponent("/field")}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("login-form")).toBeVisible();
    await fillLogin(page, account.username, account.password);
    await page.getByTestId("login-submit").click();
    await page.waitForURL((url) => url.pathname === "/field", { timeout: 30_000 });
    await expect(page.getByTestId("session-chip")).toBeVisible({ timeout: 30_000 });

    expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("3. akun kata sandi sekali pakai: sesi tertahan (403) sampai diganti; kata sandi lemah ditolak; kata sandi lama mati", async ({ page, request }) => {
    test.setTimeout(120_000);
    const account = await provisionLiveAccount("operator_diy", { tag: "ganti-sandi", mustChangePassword: true });

    await page.goto("/masuk", { waitUntil: "domcontentloaded" });
    await fillLogin(page, account.username, account.password);
    await page.getByTestId("login-submit").click();

    // Langkah ganti kata sandi wajib; belum diarahkan ke mana pun.
    await expect(page.getByTestId("login-change-form")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/masuk");

    // Sesi tertahan: aksi tulis Live ditolak sampai kata sandi diganti.
    const blocked = await page.request.post("/api/v1/live/osint", {
      data: { title: "Uji E2E sesi tertahan", description: "Tidak boleh tersimpan." },
    });
    expect(blocked.status()).toBe(403);
    expect(((await blocked.json()) as { code: string }).code).toBe("PASSWORD_CHANGE_REQUIRED");

    // Validasi sisi klien & server.
    await page.getByTestId("login-new-password").fill("pendek");
    await page.getByTestId("login-confirm-password").fill("pendek");
    await page.getByTestId("login-change-submit").click();
    await expect(page.getByTestId("login-error")).toContainText("minimal 12 karakter");

    const newPassword = generatePassword();
    await page.getByTestId("login-new-password").fill(newPassword);
    await page.getByTestId("login-confirm-password").fill(`${newPassword}x`);
    await page.getByTestId("login-change-submit").click();
    await expect(page.getByTestId("login-error")).toContainText("tidak sama");

    // Kata sandi baru sama dengan yang sekali pakai ⇒ ditolak server (422).
    await page.getByTestId("login-new-password").fill(account.password);
    await page.getByTestId("login-confirm-password").fill(account.password);
    await page.getByTestId("login-change-submit").click();
    await expect(page.getByTestId("login-error")).toBeVisible();
    await expect(page.getByTestId("login-change-form")).toBeVisible();

    // Kata sandi baru yang sah ⇒ lanjut ke "/" dan chip sesi tampil.
    await page.getByTestId("login-new-password").fill(newPassword);
    await page.getByTestId("login-confirm-password").fill(newPassword);
    await page.getByTestId("login-change-submit").click();
    await page.waitForURL((url) => url.pathname === "/", { timeout: 30_000 });
    await expect(page.getByTestId("session-chip")).toBeVisible({ timeout: 30_000 });
    const me = (await (await page.request.get("/api/v1/auth/me")).json()) as {
      session: { mustChangePassword: boolean } | null;
    };
    expect(me.session?.mustChangePassword).toBe(false);

    // Kata sandi sekali pakai tidak lagi berlaku; kata sandi baru berlaku.
    const oldLogin = await request.post("/api/v1/auth/login", {
      data: { username: account.username, password: account.password },
    });
    expect(oldLogin.status()).toBe(401);
    const newLogin = await request.post("/api/v1/auth/login", {
      data: { username: account.username, password: newPassword },
    });
    expect(newLogin.status()).toBe(200);
    expect(((await newLogin.json()) as { mustChangePassword: boolean }).mustChangePassword).toBe(false);
  });

  test("4. aksi tulis Mode Live tanpa sesi: server 401, antarmuka mengajak masuk (Esc menutup; tautan membawa ke /masuk?next=/field); tidak ada laporan tersimpan", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const writes: Array<{ status: number }> = [];
    page.on("response", (res) => {
      if (res.url().endsWith("/api/v1/field") && res.request().method() === "POST") writes.push({ status: res.status() });
    });

    await page.goto("/field", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("link-masuk")).toBeVisible();
    // Sakelar peran demo tetap ada (Mode Simulasi), dengan petunjuk bahwa ia tidak memberi akses tulis Live.
    await expect(page.getByTestId("role-switcher")).toHaveAttribute("title", /memerlukan masuk/i);

    await page.locator("#fld-sum").fill("Uji E2E N21-2: laporan ini harus ditolak karena belum masuk.");
    await page.getByTestId("submit-field-report-btn").click();

    const notice = page.getByTestId("login-required-notice");
    await expect(notice).toBeVisible({ timeout: 15_000 });
    await expect(notice).toHaveAttribute("role", "alertdialog");
    await expect(page.getByTestId("login-required-link")).toBeFocused();
    await expect(page.getByTestId("login-required-link")).toHaveAttribute("href", `/masuk?next=${encodeURIComponent("/field")}`);
    expect(writes.map((w) => w.status)).toEqual([401]);

    // Esc menutup pemberitahuan tanpa efek samping.
    await page.keyboard.press("Escape");
    await expect(notice).toHaveCount(0);

    // Kirim lagi ⇒ ajakan muncul kembali; "Nanti" menutup; tautan membawa ke halaman masuk dengan `next`.
    await page.getByTestId("submit-field-report-btn").click();
    await expect(notice).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("login-required-dismiss").click();
    await expect(notice).toHaveCount(0);
    await page.getByTestId("submit-field-report-btn").click();
    await expect(notice).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("login-required-link").click();
    await page.waitForURL((url) => url.pathname === "/masuk" && url.searchParams.get("next") === "/field", { timeout: 30_000 });
    await expect(page.getByTestId("login-form")).toBeVisible();
    expect(writes.every((w) => w.status === 401)).toBe(true);
  });

  test("5. /masuk: 0 pelanggaran axe serius/kritis, tanpa gulir horizontal 390 px, target sentuh ≥ 44 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/masuk", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("login-form")).toBeVisible();

    const overflow = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="login-page"]');
      if (!root) return ["<login-page tidak ditemukan>"];
      const viewportWidth = document.documentElement.clientWidth;
      const found: string[] = [];
      for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
        const box = el.getBoundingClientRect();
        if (box.width > 0 && (box.right > viewportWidth + 1 || box.left < -1)) {
          found.push(`${el.tagName.toLowerCase()}[${el.getAttribute("data-testid") ?? ""}] left=${Math.round(box.left)} right=${Math.round(box.right)}`);
        }
      }
      return found;
    });
    expect(overflow, `elemen formulir melewati tepi layar 390 px: ${overflow.join(", ")}`).toEqual([]);

    for (const testId of ["login-username", "login-password", "login-submit", "login-show-password"]) {
      const target = page.getByTestId(testId);
      // Kotak centang dibungkus label ≥ 44 px; untuk lainnya ukur elemennya sendiri.
      const box = await (testId === "login-show-password" ? target.locator("xpath=..") : target).boundingBox();
      expect(box?.height ?? 0, `${testId} tinggi target sentuh`).toBeGreaterThanOrEqual(44);
    }

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .include('[data-testid="login-page"]')
      .analyze();
    const severe = results.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id} [${v.impact}] ×${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 140)).join(" ; ")}`);
    expect(severe, severe.join("\n")).toEqual([]);
  });
});
