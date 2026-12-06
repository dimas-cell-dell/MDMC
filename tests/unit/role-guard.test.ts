import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  ALL_ROLES,
  INSTRUCTION_FORBIDDEN_MESSAGE,
  ROLE_MAP,
} from "@/lib/auth/roles";
import { requirePermission, resolveRequestRole } from "@/lib/auth/guard";
import { POST as guardCheckPost } from "@/app/api/v1/auth/guard-check/route";

describe("RBAC Role Registry & Backend Guard", () => {
  it("memuat tepat 16 peran resmi MDIS tanpa nama orang nyata", () => {
    expect(ALL_ROLES).toHaveLength(16);
    expect(ROLE_MAP.admin_pusat.unit).toBe("MDMC PP");
    expect(ROLE_MAP.pimpinan_pwm.unit).toBe("PWM DIY");
    expect(ROLE_MAP.ketua_mdmc_diy.jabatan).toBe("Ketua MDMC PWM DIY");
    expect(ROLE_MAP.medis_pku.unit).toBe("AUM Kesehatan");

    for (const role of ALL_ROLES) {
      expect(role.jabatan.length).toBeGreaterThan(3);
      expect(role.unit.length).toBeGreaterThan(2);
    }
  });

  it("menolak request tanpa header/cookie peran yang sah dengan HTTP 403", async () => {
    const req = new NextRequest("http://127.0.0.1:3000/api/v1/auth/guard-check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ permission: "rule:ratify" }),
    });

    const res = await guardCheckPost(req);
    expect(res.status).toBe(403);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toBeTruthy();
  });

  it("menolak peran tidak berwenang (operator_sleman) mengesahkan aturan dengan HTTP 403", async () => {
    const req = new NextRequest("http://127.0.0.1:3000/api/v1/auth/guard-check", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-mdis-role": "operator_sleman",
      },
      body: JSON.stringify({ permission: "rule:ratify" }),
    });

    const res = await guardCheckPost(req);
    expect(res.status).toBe(403);
    const body = (await res.json()) as {
      ok: boolean;
      code: string;
      roleId: string;
    };
    expect(body.ok).toBe(false);
    expect(body.code).toBe("FORBIDDEN");
    expect(body.roleId).toBe("operator_sleman");
  });

  it("mengizinkan pimpinan_pwm dan admin_pusat untuk mengesahkan aturan (HTTP 200)", async () => {
    for (const allowedRole of ["pimpinan_pwm", "admin_pusat"] as const) {
      const req = new NextRequest("http://127.0.0.1:3000/api/v1/auth/guard-check", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-mdis-role": allowedRole,
        },
        body: JSON.stringify({ permission: "rule:ratify" }),
      });

      const res = await guardCheckPost(req);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { ok: boolean; role: { id: string } };
      expect(body.ok).toBe(true);
      expect(body.role.id).toBe(allowedRole);
    }
  });

  it("menolak unit MDMC menerbitkan instruksi dengan HTTP 422 dan pesan persis SK PP 264/2012", async () => {
    const req = new NextRequest("http://127.0.0.1:3000/api/v1/auth/guard-check", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-mdis-role": "ketua_mdmc_diy",
      },
      body: JSON.stringify({ permission: "instruksi:issue" }),
    });

    const res = await guardCheckPost(req);
    expect(res.status).toBe(422);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toBe(INSTRUCTION_FORBIDDEN_MESSAGE);
    expect(body.error).toBe(
      "Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)"
    );
  });

  it("mengizinkan Pimpinan Persyarikatan menerbitkan instruksi dan memprioritaskan header atas cookie", () => {
    const reqWithCookieOnly = new NextRequest("http://127.0.0.1:3000/", {
      headers: { cookie: "mdis_role=pimpinan_pwm" },
    });
    expect(resolveRequestRole(reqWithCookieOnly)?.id).toBe("pimpinan_pwm");

    const reqWithBoth = new NextRequest("http://127.0.0.1:3000/", {
      headers: {
        cookie: "mdis_role=relawan_sleman",
        "x-mdis-role": "pimpinan_pdm_sleman",
      },
    });
    const guard = requirePermission(reqWithBoth, "instruksi:issue");
    expect(guard.ok).toBe(true);
    if (guard.ok) {
      expect(guard.role.id).toBe("pimpinan_pdm_sleman");
    }
  });
});
