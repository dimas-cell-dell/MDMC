import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  createDb,
  ensureSchema,
  resetGlobalDbForTests,
  type DbConnection,
} from "@/db";
import { seedDatabase } from "@/db/seed";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import {
  approveQrdDispatch,
  buildRadioDispatchScript,
  computeQrdPlan,
} from "@/lib/engines/qrd";
import { GET as qrdGet, POST as qrdPost } from "@/app/api/v1/qrd/route";
import { POST as qrdDispatchPost } from "@/app/api/v1/qrd/dispatch/route";

describe("S-08 Quick Response Dispatch (QRD <= 5 detik, panel Mengapa, & Mode Sinyal Putus)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "10:00");
  });

  afterAll(() => {
    conn.client.close();
  });

  it("memilih unit persyarikatan terdekat (MDMC, RS PKU, AUM, ortom) dengan jarak Turf.js & waktu tempuh selesai <= 5 detik", async () => {
    const t0 = performance.now();
    const plan = await computeQrdPlan(conn.db, {
      scenarioKey: "lahar_sleman",
    });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThanOrEqual(5000);
    expect(plan.hazardType).toBe("lahar_dingin");
    expect(plan.internalLabel).toBe("Internal MDMC (usulan)");
    expect(plan.officialStatus).toBeNull();
    expect(plan.dataStatus).toBe("SIMULASI");

    expect(plan.selectedUnits.length).toBeGreaterThanOrEqual(4);

    // Harus mencakup kombinasi unit MDMC, RS PKU/AUM kesehatan, AUM, dan ortom
    const categories = new Set(plan.selectedUnits.map((u) => u.category));
    expect(categories.has("mdmc")).toBe(true);
    expect(categories.has("rs_pku")).toBe(true);
    expect(categories.has("aum")).toBe(true);
    expect(categories.has("ortom")).toBe(true);

    // Setiap kandidat memuat panel 'Mengapa unit ini?' lengkap dengan jarak km, estimasi menit, dan kapasitas
    for (const unit of plan.selectedUnits) {
      expect(unit.distanceKm).toBeGreaterThanOrEqual(0);
      expect(unit.estimatedMinutes).toBeGreaterThan(0);
      expect(unit.whyThisUnit.distanceKm).toBe(unit.distanceKm);
      expect(unit.whyThisUnit.estimatedMinutes).toBe(unit.estimatedMinutes);
      expect(unit.whyThisUnit.summary.length).toBeGreaterThan(15);
      expect(unit.whyThisUnit.reasons.length).toBeGreaterThanOrEqual(2);
    }

    // Kejujuran kapasitas: unit unknown tidak pernah dihitung memiliki kapasitas tersedia
    expect(plan.unknownUnitCount).toBeGreaterThan(0);
    expect(plan.unknownWarning).toContain("sebagian kapasitas tidak diketahui");
    const unknownCandidates = plan.allCandidates.filter(
      (u) => u.capacityStatus === "unknown"
    );
    expect(unknownCandidates.length).toBeGreaterThan(0);
    for (const unk of unknownCandidates) {
      expect(Object.keys(unk.availableResources)).toHaveLength(0);
      expect(unk.availableSummary.toLowerCase()).toContain("tidak diketahui");
    }
  });

  it("Mode Sinyal Putus (Bab 20 gempa M5,9 Bantul 21:30) menghasilkan naskah komunikasi radio amatir ORARI/RAPI siap baca <= 5 detik", async () => {
    const t0 = performance.now();
    const plan = await computeQrdPlan(conn.db, {
      scenarioKey: "gempa_bantul",
      commsStatus: "sinyal_putus",
    });
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThanOrEqual(5000);
    expect(plan.hazardType).toBe("gempa");
    expect(plan.commsStatus).toBe("sinyal_putus");
    expect(plan.radioScript).not.toBeNull();

    const script = plan.radioScript!;
    expect(script.commsStatus).toBe("sinyal_putus");
    expect(script.channel).toContain("ORARI");
    expect(script.channel).toContain("SIMULASI");
    expect(script.fullText).toContain("CQ CQ");
    expect(script.fullText).toContain("SIMULASI");
    expect(script.fullText).toContain("GANTI");
    expect(script.lines.length).toBeGreaterThanOrEqual(4);

    // RS PKU Bantul atau MDMC Bantul harus masuk unit terdekat untuk gempa Bantul
    const topUnitIds = plan.selectedUnits.map((u) => u.unitId);
    expect(
      topUnitIds.includes("mdmc_pdm_bantul") || topUnitIds.includes("aum_rs_pku_bantul")
    ).toBe(true);

    // Uji helper langsung buildRadioDispatchScript
    const directScript = buildRadioDispatchScript({
      targetLabel: "Episenter M5,9 Barat Daya Bantul",
      hazardType: "gempa",
      worldTime: "2026-12-07T21:30:00+07:00",
      selectedUnits: plan.selectedUnits,
      magnitude: 5.9,
    });
    expect(directScript.fullText).toContain("M5,9");
    expect(directScript.fullText).toContain("Bantul");
  });

  it("persetujuan pengerahan QRD menerbitkan draf Surat Tugas relawan (format 000/TGS/III.0/H/2026) & menegakkan RBAC", async () => {
    // Peran tanpa izin qrd:dispatch (mis. relawan_sleman) ditolak HTTP 403
    const denied = await approveQrdDispatch(conn.db, {
      scenarioKey: "lahar_sleman",
      unitIds: ["mdmc_pdm_sleman"],
      commsStatus: "normal",
      actorRole: "relawan_sleman",
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.httpStatus).toBe(403);
    }

    // Peran operator_sleman disetujui -> draf Surat Tugas terbit
    const approved = await approveQrdDispatch(conn.db, {
      scenarioKey: "lahar_sleman",
      unitIds: ["mdmc_pdm_sleman", "ortom_kokam_diy"],
      commsStatus: "normal",
      actorRole: "operator_sleman",
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;

    expect(approved.httpStatus).toBe(201);
    expect(approved.dispatch.status).toBe("disetujui");
    expect(approved.issuedSuratTugas.length).toBeGreaterThanOrEqual(1);
    for (const st of approved.issuedSuratTugas) {
      expect(st.suratTugasNumber).toMatch(/^\d{3}\/TGS\/III\.0\/H\/2026$/);
      expect(st.suratTugasIssued).toBe(true);
    }
  });

  it("endpoint HTTP /api/v1/qrd dan /api/v1/qrd/dispatch berjalan <= 5 detik, dukung Mode Sinyal Putus, & tidak mengubah fingerprint dunia", async () => {
    const prevDbUrl = process.env.MDIS_DB_URL;
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();

    try {
      const { getReadyDb } = await import("@/db");
      const { db } = await getReadyDb();
      await seedDatabase(db);
      await resetWorld(db, 2026);
      await advanceTo(db, "21:30");

      const fpBefore = await computeFingerprint(db);

      const t0 = performance.now();
      const getRes = await qrdGet(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/qrd?scenario=gempa_bantul&comms=sinyal_putus"
        )
      );
      const httpElapsedMs = performance.now() - t0;

      expect(getRes.status).toBe(200);
      expect(httpElapsedMs).toBeLessThanOrEqual(5000);
      const getBody = (await getRes.json()) as {
        ok: boolean;
        elapsedMs: number;
        plan: {
          commsStatus: string;
          selectedUnits: Array<{ unitId: string }>;
          radioScript: { fullText: string } | null;
        };
      };
      expect(getBody.ok).toBe(true);
      expect(getBody.elapsedMs).toBeLessThanOrEqual(5000);
      expect(getBody.plan.commsStatus).toBe("sinyal_putus");
      expect(getBody.plan.selectedUnits.length).toBeGreaterThanOrEqual(4);
      expect(getBody.plan.radioScript?.fullText).toContain("ORARI");

      // POST /api/v1/qrd dengan target kustom
      const postPlanRes = await qrdPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/qrd", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            hazardType: "banjir",
            targetLabel: "DAS Opak Pundong (Uji Kustom)",
            targetLat: -7.957,
            targetLng: 110.348,
            commsStatus: "sinyal_putus",
          }),
        })
      );
      expect(postPlanRes.status).toBe(200);
      const postPlanBody = (await postPlanRes.json()) as {
        ok: boolean;
        plan: { radioScript: { fullText: string } | null };
      };
      expect(postPlanBody.ok).toBe(true);
      expect(postPlanBody.plan.radioScript?.fullText).toContain("Pundong");

      // POST /api/v1/qrd/dispatch tanpa peran -> HTTP 403
      const unauthRes = await qrdDispatchPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/qrd/dispatch", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            scenarioKey: "gempa_bantul",
            unitIds: ["mdmc_pdm_bantul"],
            commsStatus: "sinyal_putus",
          }),
        })
      );
      expect(unauthRes.status).toBe(403);

      // POST /api/v1/qrd/dispatch sah -> HTTP 201
      const dispatchRes = await qrdDispatchPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/qrd/dispatch", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "operator_diy",
          },
          body: JSON.stringify({
            scenarioKey: "gempa_bantul",
            unitIds: ["mdmc_pdm_bantul", "aum_rs_pku_bantul"],
            commsStatus: "sinyal_putus",
          }),
        })
      );
      expect(dispatchRes.status).toBe(201);

      // Sidik jejak dunia tidak rusak
      const fpAfter = await computeFingerprint(db);
      expect(fpAfter.fingerprint).toBe(fpBefore.fingerprint);
    } finally {
      await resetGlobalDbForTests();
      if (prevDbUrl === undefined) {
        delete process.env.MDIS_DB_URL;
      } else {
        process.env.MDIS_DB_URL = prevDbUrl;
      }
    }
  });
});
