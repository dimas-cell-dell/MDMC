/**
 * N21-2 — rute autentikasi + guard Mode Live: login/logout/me/ganti kata sandi, manajemen pengguna (hanya admin_pusat),
 * `requireLiveSession` (401/403/422), peran demo TIDAK memberi akses tulis ke data Live, Mode Simulasi tetap tanpa login.
 * Hermetik: basis data `:memory:`, tanpa jaringan.
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { orgUnits } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { AUTH_CONFIG } from "@/lib/auth/config";
import { requireLiveSession, requirePermission } from "@/lib/auth/guard";
import { ROLE_DEFAULT_ORG_UNIT } from "@/lib/auth/orgBinding";
import { INSTRUCTION_FORBIDDEN_MESSAGE } from "@/lib/auth/roles";
import { createSession } from "@/lib/auth/session";
import { createUser } from "@/lib/auth/userStore";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { POST as logoutPost } from "@/app/api/v1/auth/logout/route";
import { GET as meGet } from "@/app/api/v1/auth/me/route";
import { POST as passwordPost } from "@/app/api/v1/auth/password/route";
import { GET as usersGet, POST as usersPost } from "@/app/api/v1/auth/users/route";
import { PATCH as userPatch } from "@/app/api/v1/auth/users/[id]/route";
import { POST as resetPost } from "@/app/api/v1/auth/users/[id]/reset-password/route";
import { PATCH as patchIncidentStatus } from "@/app/api/v1/live/incidents/[id]/status/route";
import { liveSessionHeaders } from "./helpers/liveSession";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const ADMIN = { username: "admin.pusat@mdmc.test", password: "kuda-biru-menari-12" };
const prevEnv = {
  db: process.env.MDIS_DB_URL,
  secret: process.env.MDIS_SESSION_SECRET,
  opsDb: process.env.MDIS_OPS_DB_URL,
};

function req(
  path: string,
  options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}
): NextRequest {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  let body: string | undefined;
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  return new NextRequest(`http://127.0.0.1:3000${path}`, { method: options.method ?? "GET", headers, body });
}

function cookieFrom(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
  const match = new RegExp(`${AUTH_CONFIG.sessionCookieName}=[^;]*`).exec(raw);
  if (!match) throw new Error(`Tidak ada cookie sesi pada respons: ${raw}`);
  return match[0];
}

async function seedAdmin(): Promise<void> {
  const { db } = await getReadyOpsDb();
  const created = await createUser(
    db,
    {
      username: ADMIN.username,
      displayName: "Admin Uji Fiktif",
      roleId: "admin_pusat",
      password: ADMIN.password,
      createdBy: "sistem_uji",
    },
    new Date()
  );
  if (!created.ok) throw new Error(created.error);
}

async function loginAsAdmin(): Promise<string> {
  const res = await loginPost(req("/api/v1/auth/login", { method: "POST", body: ADMIN }));
  expect(res.status).toBe(200);
  return cookieFrom(res);
}

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  process.env.MDIS_SESSION_SECRET = SECRET;
  await resetGlobalDbForTests();
  await seedAdmin();
});

afterAll(async () => {
  await resetGlobalDbForTests();
  for (const [key, value] of [
    ["MDIS_DB_URL", prevEnv.db],
    ["MDIS_SESSION_SECRET", prevEnv.secret],
    ["MDIS_OPS_DB_URL", prevEnv.opsDb],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  vi.unstubAllEnvs();
});

describe("N21-2 · POST /api/v1/auth/login", () => {
  it("sukses: 200, cookie HttpOnly + SameSite=Lax (tanpa Secure di http lokal), tanpa hash/token di badan", async () => {
    const res = await loginPost(req("/api/v1/auth/login", { method: "POST", body: ADMIN }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toMatch(/Max-Age=\d+/);
    expect(setCookie).not.toContain("Secure");
    const body = await res.json();
    expect(body).toMatchObject({
      ok: true,
      mustChangePassword: false,
      user: { username: ADMIN.username, roleId: "admin_pusat", orgUnitId: "mdmc_pp" },
    });
    const dump = JSON.stringify(body);
    expect(dump).not.toMatch(/scrypt|passwordHash/);
    expect(dump).not.toContain(cookieFrom(res).split("=")[1]);
  });

  it("di balik proksi HTTPS cookie bertanda Secure", async () => {
    const res = await loginPost(
      req("/api/v1/auth/login", { method: "POST", body: ADMIN, headers: { "x-forwarded-proto": "https" } })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("; Secure");
  });

  it("kredensial salah ⇒ 401 generik tanpa cookie; badan tidak valid ⇒ 400", async () => {
    const bad = await loginPost(
      req("/api/v1/auth/login", { method: "POST", body: { username: ADMIN.username, password: "salah-salah-salah" } })
    );
    expect(bad.status).toBe(401);
    expect(bad.headers.get("set-cookie")).toBeNull();
    expect(await bad.json()).toMatchObject({ ok: false, code: "INVALID_CREDENTIALS" });

    const empty = await loginPost(req("/api/v1/auth/login", { method: "POST", body: { username: "" } }));
    expect(empty.status).toBe(400);
    const notJson = await loginPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/auth/login", { method: "POST", body: "bukan json" })
    );
    expect(notJson.status).toBe(400);
  });

  it("terlalu banyak gagal pada satu akun ⇒ 423 + Retry-After; kata sandi benar tidak membuka kunci", async () => {
    for (let i = 0; i < AUTH_CONFIG.maxFailedAttempts; i += 1) {
      await loginPost(
        req("/api/v1/auth/login", {
          method: "POST",
          body: { username: ADMIN.username, password: `salah-${i}-salah-salah` },
          headers: { "x-forwarded-for": `10.0.0.${i + 1}` },
        })
      );
    }
    const locked = await loginPost(
      req("/api/v1/auth/login", { method: "POST", body: ADMIN, headers: { "x-forwarded-for": "10.0.9.9" } })
    );
    expect(locked.status).toBe(423);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(locked.headers.get("set-cookie")).toBeNull();
  });

  it("pembatasan laju per klien ⇒ 429 + Retry-After", async () => {
    let last = 0;
    for (let i = 0; i <= AUTH_CONFIG.rateLimit.maxAttemptsPerClient; i += 1) {
      const res = await loginPost(
        req("/api/v1/auth/login", {
          method: "POST",
          body: { username: `tamu${i}@mdmc.test`, password: "salah-salah-salah" },
          headers: { "x-forwarded-for": "203.0.113.7" },
        })
      );
      last = res.status;
      if (res.status === 429) {
        expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
      }
    }
    expect(last).toBe(429);
  });

  it("produksi tanpa MDIS_SESSION_SECRET ⇒ 503 AUTH_NOT_CONFIGURED (tidak ada rahasia bawaan)", async () => {
    delete process.env.MDIS_SESSION_SECRET;
    vi.stubEnv("NODE_ENV", "production");
    try {
      const res = await loginPost(req("/api/v1/auth/login", { method: "POST", body: ADMIN }));
      expect(res.status).toBe(503);
      const body = await res.json();
      expect(body).toMatchObject({ ok: false, code: "AUTH_NOT_CONFIGURED" });
      expect(res.headers.get("set-cookie")).toBeNull();

      const me = await meGet(req("/api/v1/auth/me"));
      expect(await me.json()).toMatchObject({ ok: true, authConfigured: false, session: null });
    } finally {
      vi.unstubAllEnvs();
      process.env.MDIS_SESSION_SECRET = SECRET;
    }
  });
});

describe("N21-2 · GET /api/v1/auth/me dan POST /api/v1/auth/logout", () => {
  it("tanpa cookie ⇒ session null; dengan cookie ⇒ pengguna + peran; sesudah logout ⇒ null dan cookie dihapus", async () => {
    const anonymous = await meGet(req("/api/v1/auth/me"));
    expect(anonymous.status).toBe(200);
    expect(anonymous.headers.get("cache-control")).toContain("no-store");
    expect(await anonymous.json()).toMatchObject({ ok: true, authConfigured: true, session: null });

    const cookie = await loginAsAdmin();
    const me = await meGet(req("/api/v1/auth/me", { headers: { cookie } }));
    const meBody = await me.json();
    expect(meBody.session).toMatchObject({
      user: { username: ADMIN.username, roleId: "admin_pusat", jabatan: "Administrator / Pengesah Demo MDMC PP" },
      mustChangePassword: false,
    });
    expect(JSON.stringify(meBody)).not.toMatch(/scrypt|passwordHash/);

    const out = await logoutPost(req("/api/v1/auth/logout", { method: "POST", headers: { cookie } }));
    expect(out.status).toBe(200);
    const cleared = out.headers.get("set-cookie") ?? "";
    expect(cleared).toContain("Max-Age=0");
    expect(cleared).toContain("HttpOnly");

    const after = await meGet(req("/api/v1/auth/me", { headers: { cookie } }));
    expect((await after.json()).session).toBeNull();
  });

  it("logout tanpa sesi tetap 200 (idempoten)", async () => {
    const res = await logoutPost(req("/api/v1/auth/logout", { method: "POST" }));
    expect(res.status).toBe(200);
  });
});

describe("N21-2 · requireLiveSession (guard Mode Live)", () => {
  it("tanpa sesi ⇒ 401 SESSION_REQUIRED; header/cookie peran DEMO tidak memberi akses", async () => {
    const none = await requireLiveSession(req("/api/v1/x", { method: "POST" }));
    expect(none.ok).toBe(false);
    if (!none.ok) {
      expect(none.response.status).toBe(401);
      expect(await none.response.json()).toMatchObject({ ok: false, code: "SESSION_REQUIRED" });
    }

    const demoHeader = await requireLiveSession(req("/api/v1/x", { method: "POST", headers: { "x-mdis-role": "admin_pusat" } }));
    expect(demoHeader.ok).toBe(false);
    if (!demoHeader.ok) expect(demoHeader.response.status).toBe(401);

    const demoCookie = await requireLiveSession(req("/api/v1/x", { method: "POST", headers: { cookie: "mdis_role=admin_pusat" } }));
    expect(demoCookie.ok).toBe(false);
    if (!demoCookie.ok) expect(demoCookie.response.status).toBe(401);
  });

  it("cookie sesi rusak/dimanipulasi/kedaluwarsa ⇒ 401", async () => {
    const headers = await liveSessionHeaders("operator_diy");
    const tampered = await requireLiveSession(req("/api/v1/x", { method: "POST", headers: { cookie: `${headers.cookie}x` } }));
    expect(tampered.ok).toBe(false);
    if (!tampered.ok) expect(tampered.response.status).toBe(401);

    const { db } = await getReadyOpsDb();
    const past = new Date(Date.now() - (AUTH_CONFIG.sessionAbsoluteSeconds + 60) * 1000);
    const userCookie = await liveSessionHeaders("operator_diy");
    const oldSession = await createSession(db, (await db.query.users.findFirst())!.id, past);
    const expired = await requireLiveSession(
      req("/api/v1/x", { method: "POST", headers: { cookie: `${AUTH_CONFIG.sessionCookieName}=${oldSession.signedValue}` } })
    );
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.response.status).toBe(401);
    expect(userCookie.cookie).toContain(AUTH_CONFIG.sessionCookieName);
  });

  it("sesi sah ⇒ peran dari AKUN (bukan dari header); header peran demo berbeda diabaikan", async () => {
    const headers = await liveSessionHeaders("operator_diy", { "x-mdis-role": "admin_pusat" });
    const result = await requireLiveSession(req("/api/v1/x", { method: "POST", headers }));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.role.id).toBe("operator_diy");
      expect(result.user.roleId).toBe("operator_diy");
      expect(result.user.orgUnitId).toBe("mdmc_pwm_diy");
    }
  });

  it("403 untuk peran di luar daftar atau tanpa izin; 422 dengan pesan persis untuk instruksi unit MDMC", async () => {
    const operator = await liveSessionHeaders("operator_diy");
    const wrongRole = await requireLiveSession(req("/api/v1/x", { method: "POST", headers: operator }), {
      roles: ["admin_pusat"],
    });
    expect(wrongRole.ok).toBe(false);
    if (!wrongRole.ok) expect(wrongRole.response.status).toBe(403);

    const noPermission = await requireLiveSession(req("/api/v1/x", { method: "POST", headers: operator }), {
      permission: "rule:ratify",
    });
    expect(noPermission.ok).toBe(false);
    if (!noPermission.ok) expect(noPermission.response.status).toBe(403);

    const instruct = await requireLiveSession(req("/api/v1/x", { method: "POST", headers: operator }), {
      permission: "instruksi:issue",
    });
    expect(instruct.ok).toBe(false);
    if (!instruct.ok) {
      expect(instruct.response.status).toBe(422);
      const body = await instruct.response.json();
      expect(body.error).toBe(INSTRUCTION_FORBIDDEN_MESSAGE);
      expect(body.error).toBe("Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)");
    }

    const pimpinan = await liveSessionHeaders("pimpinan_pwm");
    const issue = await requireLiveSession(req("/api/v1/x", { method: "POST", headers: pimpinan }), {
      permission: "instruksi:issue",
    });
    expect(issue.ok).toBe(true);
  });

  it("aturan demo tetap utuh: requirePermission (peran demo) tetap 422/403 seperti sebelumnya untuk Mode Simulasi", () => {
    const mdmc = requirePermission(req("/api/v1/x", { method: "POST", headers: { "x-mdis-role": "operator_diy" } }), "instruksi:issue");
    expect(mdmc.ok).toBe(false);
    if (!mdmc.ok) expect(mdmc.response.status).toBe(422);
    const ok = requirePermission(req("/api/v1/x", { method: "POST", headers: { "x-mdis-role": "operator_diy" } }), "koordinasi:send");
    expect(ok.ok).toBe(true);
  });

  it("sesi dengan kata sandi sekali pakai belum diganti ⇒ 403 PASSWORD_CHANGE_REQUIRED (kecuali rute ganti kata sandi)", async () => {
    const { db } = await getReadyOpsDb();
    const created = await createUser(
      db,
      {
        username: "baru.diy@mdmc.test",
        displayName: "Akun Baru Fiktif",
        roleId: "operator_diy",
        password: "kuda-biru-menari-12",
        mustChangePassword: true,
        createdBy: "admin_pusat",
      },
      new Date()
    );
    if (!created.ok) throw new Error(created.error);
    const session = await createSession(db, created.user.id, new Date());
    const headers = { cookie: `${AUTH_CONFIG.sessionCookieName}=${session.signedValue}` };

    const blocked = await requireLiveSession(req("/api/v1/x", { method: "POST", headers }));
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.response.status).toBe(403);
      expect(await blocked.response.json()).toMatchObject({ code: "PASSWORD_CHANGE_REQUIRED" });
    }
    const allowed = await requireLiveSession(req("/api/v1/x", { method: "POST", headers }), {
      allowPasswordChangePending: true,
    });
    expect(allowed.ok).toBe(true);
  });
});

describe("N21-2 · rute tulis Live memakai sesi nyata (contoh: PATCH status siklus hidup)", () => {
  const body = { lifecycleStatus: "PEMANTAUAN_LANJUTAN" };
  const ctx = { params: Promise.resolve({ id: "live_uji_gempa" }) };

  it("header peran demo tanpa sesi ⇒ 401 (bukan 200)", async () => {
    const res = await patchIncidentStatus(
      req("/api/v1/live/incidents/live_uji_gempa/status", { method: "PATCH", body, headers: { "x-mdis-role": "operator_diy" } }),
      ctx
    );
    expect(res.status).toBe(401);
  });

  it("sesi peran berwenang ⇒ 200; sesi peran tidak berwenang ⇒ 403", async () => {
    const ok = await patchIncidentStatus(
      req("/api/v1/live/incidents/live_uji_gempa/status", { method: "PATCH", body, headers: await liveSessionHeaders("operator_diy") }),
      ctx
    );
    expect(ok.status).toBe(200);
    const denied = await patchIncidentStatus(
      req("/api/v1/live/incidents/live_uji_gempa/status", { method: "PATCH", body, headers: await liveSessionHeaders("relawan_sleman") }),
      ctx
    );
    expect(denied.status).toBe(403);
  });
});

describe("N21-2 · POST /api/v1/auth/password", () => {
  it("butuh sesi; mengganti kata sandi; kata sandi lama berhenti berlaku; kata sandi baru dapat masuk", async () => {
    const anonymous = await passwordPost(
      req("/api/v1/auth/password", { method: "POST", body: { currentPassword: ADMIN.password, newPassword: "sandi-baru-yang-kuat-77" } })
    );
    expect(anonymous.status).toBe(401);

    const cookie = await loginAsAdmin();
    const weak = await passwordPost(
      req("/api/v1/auth/password", { method: "POST", headers: { cookie }, body: { currentPassword: ADMIN.password, newPassword: "pendek" } })
    );
    expect(weak.status).toBe(422);
    const wrong = await passwordPost(
      req("/api/v1/auth/password", { method: "POST", headers: { cookie }, body: { currentPassword: "salah-salah-salah", newPassword: "sandi-baru-yang-kuat-77" } })
    );
    expect(wrong.status).toBe(403);

    const done = await passwordPost(
      req("/api/v1/auth/password", { method: "POST", headers: { cookie }, body: { currentPassword: ADMIN.password, newPassword: "sandi-baru-yang-kuat-77" } })
    );
    expect(done.status).toBe(200);

    const oldLogin = await loginPost(req("/api/v1/auth/login", { method: "POST", body: ADMIN }));
    expect(oldLogin.status).toBe(401);
    const newLogin = await loginPost(
      req("/api/v1/auth/login", { method: "POST", body: { username: ADMIN.username, password: "sandi-baru-yang-kuat-77" } })
    );
    expect(newLogin.status).toBe(200);
  });
});

describe("N21-2 · manajemen pengguna (hanya admin_pusat)", () => {
  const newUser = { username: "operator.baru@mdmc.test", displayName: "Operator Baru Fiktif", roleId: "operator_sleman" };

  it("tanpa sesi ⇒ 401, header demo admin_pusat ⇒ 401, sesi non-admin ⇒ 403", async () => {
    expect((await usersGet(req("/api/v1/auth/users"))).status).toBe(401);
    expect(
      (await usersPost(req("/api/v1/auth/users", { method: "POST", body: newUser, headers: { "x-mdis-role": "admin_pusat" } }))).status
    ).toBe(401);
    const operator = await liveSessionHeaders("operator_diy");
    expect((await usersGet(req("/api/v1/auth/users", { headers: operator }))).status).toBe(403);
    expect((await usersPost(req("/api/v1/auth/users", { method: "POST", body: newUser, headers: operator }))).status).toBe(403);
  });

  it("admin membuat pengguna: kata sandi sekali pakai tampil SEKALI, wajib diganti, hanya hash tersimpan; daftar tanpa hash", async () => {
    const cookie = await loginAsAdmin();
    const created = await usersPost(req("/api/v1/auth/users", { method: "POST", body: newUser, headers: { cookie } }));
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.user).toMatchObject({ username: newUser.username, roleId: "operator_sleman", orgUnitId: "mdmc_pdm_sleman", mustChangePassword: true });
    expect(createdBody.oneTimePassword).toHaveLength(AUTH_CONFIG.generatedPasswordLength);
    expect(JSON.stringify(createdBody.user)).not.toMatch(/scrypt|passwordHash/);

    const list = await usersGet(req("/api/v1/auth/users", { headers: { cookie } }));
    const listText = JSON.stringify(await list.json());
    expect(listText).toContain(newUser.username);
    expect(listText).not.toMatch(/scrypt|passwordHash|oneTimePassword/);
    expect(listText).not.toContain(createdBody.oneTimePassword);

    const login = await loginPost(
      req("/api/v1/auth/login", { method: "POST", body: { username: newUser.username, password: createdBody.oneTimePassword } })
    );
    expect(login.status).toBe(200);
    expect(await login.json()).toMatchObject({ mustChangePassword: true });
  });

  it("menolak peran tak dikenal, nama pengguna ganda, dan unit organisasi yang tidak ada di simDb", async () => {
    const cookie = await loginAsAdmin();
    const badRole = await usersPost(req("/api/v1/auth/users", { method: "POST", body: { ...newUser, roleId: "bukan_peran" }, headers: { cookie } }));
    expect(badRole.status).toBe(422);
    await usersPost(req("/api/v1/auth/users", { method: "POST", body: newUser, headers: { cookie } }));
    const dup = await usersPost(req("/api/v1/auth/users", { method: "POST", body: newUser, headers: { cookie } }));
    expect(dup.status).toBe(409);
    const badUnit = await usersPost(
      req("/api/v1/auth/users", { method: "POST", body: { ...newUser, username: "unit.salah@mdmc.test", orgUnitId: "unit_tidak_ada" }, headers: { cookie } })
    );
    expect(badUnit.status).toBe(422);
  });

  it("unit organisasi bawaan setiap peran benar-benar ada di seed org_units; unit pilihan admin yang valid diterima", async () => {
    const { db: simDb } = await getReadyDb();
    await seedDatabase(simDb);
    const known = new Set((await simDb.select({ id: orgUnits.id }).from(orgUnits)).map((row) => row.id));
    for (const [roleId, unitId] of Object.entries(ROLE_DEFAULT_ORG_UNIT)) {
      expect(known.has(unitId), `${roleId} → ${unitId}`).toBe(true);
    }

    const cookie = await loginAsAdmin();
    const explicit = await usersPost(
      req("/api/v1/auth/users", {
        method: "POST",
        body: { ...newUser, username: "unit.bantul@mdmc.test", orgUnitId: "mdmc_pdm_bantul" },
        headers: { cookie },
      })
    );
    expect(explicit.status).toBe(201);
    expect((await explicit.json()).user.orgUnitId).toBe("mdmc_pdm_bantul");
  });

  it("setel ulang kata sandi oleh admin: kata sandi baru sekali tampil; nonaktifkan: tidak bisa masuk; tidak bisa menonaktifkan diri sendiri", async () => {
    const adminCookie = await loginAsAdmin();
    const created = await usersPost(req("/api/v1/auth/users", { method: "POST", body: newUser, headers: { cookie: adminCookie } }));
    const createdBody = await created.json();
    const userId: string = createdBody.user.id;
    const ctx = { params: Promise.resolve({ id: userId }) };

    const reset = await resetPost(req(`/api/v1/auth/users/${userId}/reset-password`, { method: "POST", headers: { cookie: adminCookie } }), ctx);
    expect(reset.status).toBe(200);
    const resetBody = await reset.json();
    expect(resetBody.oneTimePassword).toHaveLength(AUTH_CONFIG.generatedPasswordLength);
    expect(resetBody.oneTimePassword).not.toBe(createdBody.oneTimePassword);

    const nonAdminReset = await resetPost(
      req(`/api/v1/auth/users/${userId}/reset-password`, { method: "POST", headers: await liveSessionHeaders("operator_diy") }),
      ctx
    );
    expect(nonAdminReset.status).toBe(403);

    const disable = await userPatch(req(`/api/v1/auth/users/${userId}`, { method: "PATCH", body: { status: "nonaktif" }, headers: { cookie: adminCookie } }), ctx);
    expect(disable.status).toBe(200);
    const blocked = await loginPost(
      req("/api/v1/auth/login", { method: "POST", body: { username: newUser.username, password: resetBody.oneTimePassword } })
    );
    expect(blocked.status).toBe(401);

    const me = await meGet(req("/api/v1/auth/me", { headers: { cookie: adminCookie } }));
    const adminId: string = (await me.json()).session.user.id;
    const self = await userPatch(
      req(`/api/v1/auth/users/${adminId}`, { method: "PATCH", body: { status: "nonaktif" }, headers: { cookie: adminCookie } }),
      { params: Promise.resolve({ id: adminId }) }
    );
    expect(self.status).toBe(422);

    const unknown = await resetPost(
      req("/api/v1/auth/users/usr_tidak_ada/reset-password", { method: "POST", headers: { cookie: adminCookie } }),
      { params: Promise.resolve({ id: "usr_tidak_ada" }) }
    );
    expect(unknown.status).toBe(404);
  });
});
