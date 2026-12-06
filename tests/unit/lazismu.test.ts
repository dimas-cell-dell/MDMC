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
import { getWorldOperationalFacts } from "@/lib/world/facts";
import { getMealAndHoaxSnapshot } from "@/lib/engines/meal";
import {
  LAZISMU_AUDIT_LPPK_LABEL,
  LAZISMU_FICTIVE_ACCOUNTS,
  LAZISMU_REQUIRED_CC_UNITS,
  getLazismuSnapshot,
  recordLazismuDistribution,
  recordLazismuDonation,
  submitLazismuAccountabilityReport,
} from "@/lib/engines/lazismu";
import { getPilotReadinessSnapshot } from "@/lib/engines/pilotReadiness";
import { GET as lazismuGet, POST as lazismuPost } from "@/app/api/v1/lazismu/route";
import { POST as lazismuDistPost } from "@/app/api/v1/lazismu/distributions/route";
import { POST as lazismuReportPost } from "@/app/api/v1/lazismu/report/route";
import { GET as pilotGet } from "@/app/api/v1/pilot-readiness/route";

describe("S-10 Modul Lazismu (/lazismu) & Kesiapan Pilot Nasional (/kesiapan-pilot)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "15:00");
  });

  afterAll(() => {
    conn.client.close();
  });

  it("Rekening fiktif Lazismu DIY berlabel SIMULASI, angka konsisten dengan facts.ts, & penanda 'Diaudit LPPK: Belum'", async () => {
    expect(LAZISMU_FICTIVE_ACCOUNTS.length).toBeGreaterThanOrEqual(2);
    for (const acc of LAZISMU_FICTIVE_ACCOUNTS) {
      expect(acc.accountNumber).toContain("SIMULASI");
      expect(acc.accountHolder.toLowerCase()).toContain("lazismu");
    }
    expect(LAZISMU_AUDIT_LPPK_LABEL).toBe("Diaudit LPPK: Belum");
    expect(LAZISMU_REQUIRED_CC_UNITS).toEqual(["mdmc_pp", "lazismu_pp"]);

    const [facts, snap] = await Promise.all([
      getWorldOperationalFacts(conn.db),
      getLazismuSnapshot(conn.db),
    ]);

    expect(facts.lazismu).not.toBeNull();
    expect(snap.dailyPublicReport.totalCashInIdr).toBe(facts.lazismu!.donasiCashIdr);
    expect(snap.dailyPublicReport.totalNaturaIn).toBe(
      facts.lazismu!.donasiNaturaPackages
    );
    expect(snap.dailyPublicReport.auditLppkBadge).toBe("Diaudit LPPK: Belum");
    expect(snap.dailyPublicReport.remainingCashIdr).toBe(
      snap.dailyPublicReport.totalCashInIdr - snap.dailyPublicReport.totalCashOutIdr
    );
    expect(snap.dailyPublicReport.remainingNaturaPackages).toBe(
      snap.dailyPublicReport.totalNaturaIn - snap.dailyPublicReport.totalNaturaOut
    );
  });

  it("Pencatatan donasi menegakkan RBAC lazismu:manage & menolak nomor rekening non-SIMULASI (HTTP 422)", async () => {
    // Relawan biasa tidak boleh mencatat buku donasi Lazismu -> HTTP 403
    const forbidden = await recordLazismuDonation(conn.db, {
      donationType: "uang",
      donorLabel: "Donatur Fiktif A",
      accountNumber: LAZISMU_FICTIVE_ACCOUNTS[0]!.accountNumber,
      amountIdr: 2_500_000,
      actorRole: "relawan_sleman",
    });
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) {
      expect(forbidden.httpStatus).toBe(403);
    }

    // Rekening yang tampak nyata / tanpa label SIMULASI -> WAJIB ditolak HTTP 422
    const realAccBlocked = await recordLazismuDonation(conn.db, {
      donationType: "uang",
      donorLabel: "Donatur Fiktif B",
      accountNumber: "BCA 1234567890",
      amountIdr: 5_000_000,
      actorRole: "lazismu_diy",
    });
    expect(realAccBlocked.ok).toBe(false);
    if (!realAccBlocked.ok) {
      expect(realAccBlocked.httpStatus).toBe(422);
    }

    // Pengurus Lazismu DIY mencatat donasi uang & natura valid -> laporan publik harian bertambah persis
    const before = await getLazismuSnapshot(conn.db);

    const cashRes = await recordLazismuDonation(conn.db, {
      donationType: "uang",
      donorLabel: "Kantor Layanan Lazismu PDM Sleman (Fiktif)",
      accountNumber: LAZISMU_FICTIVE_ACCOUNTS[0]!.accountNumber,
      amountIdr: 15_000_000,
      notes: "Himpunan jamaah masjid Muhammadiyah Sleman (SIMULASI)",
      actorRole: "lazismu_diy",
    });
    expect(cashRes.ok).toBe(true);

    const naturaRes = await recordLazismuDonation(conn.db, {
      donationType: "natura",
      donorLabel: "AUM Pendidikan DIY (Fiktif)",
      accountNumber: LAZISMU_FICTIVE_ACCOUNTS[1]!.accountNumber,
      itemName: "Paket Sembako & Air Mineral",
      quantity: 80,
      unit: "paket",
      actorRole: "lazismu_diy",
    });
    expect(naturaRes.ok).toBe(true);

    const after = await getLazismuSnapshot(conn.db);
    expect(after.dailyPublicReport.totalCashInIdr).toBe(
      before.dailyPublicReport.totalCashInIdr + 15_000_000
    );
    expect(after.dailyPublicReport.totalNaturaIn).toBe(
      before.dailyPublicReport.totalNaturaIn + 80
    );
  });

  it("Distribusi ke Posyan mengurangi stok konsisten, menolak over-distribusi (HTTP 422), & muncul di monitoring MEAL", async () => {
    const before = await getLazismuSnapshot(conn.db);

    // Over-distribusi melebihi stok natura -> HTTP 422
    const overStock = await recordLazismuDistribution(conn.db, {
      posyanName: "Posyan SD Muhammadiyah Pundong",
      kabupaten: "Bantul",
      spmSector: "pangan",
      itemName: "Paket Sembako",
      quantity: before.dailyPublicReport.remainingNaturaPackages + 500,
      unit: "paket",
      amountIdr: 0,
      beneficiariesCount: 900,
      actorRole: "logistik_bantul",
    });
    expect(overStock.ok).toBe(false);
    if (!overStock.ok) {
      expect(overStock.httpStatus).toBe(422);
    }

    // Distribusi valid oleh Petugas Logistik Bantul (Bab 17: lazismu_diy -> logistik_bantul)
    const dist = await recordLazismuDistribution(conn.db, {
      posyanName: "Posyan SD Muhammadiyah Imogiri",
      kabupaten: "Bantul",
      spmSector: "pangan",
      itemName: "Paket Dapur Umum & Hygiene Kit (SIMULASI)",
      quantity: 45,
      unit: "paket",
      amountIdr: 5_000_000,
      beneficiariesCount: 180,
      vulnerablePrioritized: true,
      actorRole: "logistik_bantul",
    });
    expect(dist.ok).toBe(true);
    if (!dist.ok) return;

    const after = await getLazismuSnapshot(conn.db);
    expect(after.dailyPublicReport.totalNaturaOut).toBe(
      before.dailyPublicReport.totalNaturaOut + 45
    );
    expect(after.dailyPublicReport.remainingNaturaPackages).toBe(
      before.dailyPublicReport.remainingNaturaPackages - 45
    );
    expect(after.dailyPublicReport.totalCashOutIdr).toBe(
      before.dailyPublicReport.totalCashOutIdr + 5_000_000
    );
    expect(after.dailyPublicReport.remainingCashIdr).toBe(
      before.dailyPublicReport.remainingCashIdr - 5_000_000
    );

    // Pastikan catatan distribusi muncul otomatis di monitoring MEAL (Reaksi W16)
    const mealSnap = await getMealAndHoaxSnapshot(conn.db);
    expect(
      mealSnap.distributionMonitoring.some(
        (m) => m.id === dist.distribution.id && m.posyanName === "Posyan SD Muhammadiyah Imogiri"
      )
    ).toBe(true);
  });

  it("Laporan pertanggungjawaban Lazismu dikirim ke PWM DIY dengan tembusan wajib LPB (mdmc_pp) & Lazismu Pusat (lazismu_pp)", async () => {
    const rep = await submitLazismuAccountabilityReport(conn.db, {
      submittedToUnit: "pwm_diy",
      notes: "Laporan harian 7 Desember 2026 — siap diperiksa LPPK (SIMULASI).",
      actorRole: "lazismu_diy",
    });
    expect(rep.ok).toBe(true);
    if (!rep.ok) return;
    expect(rep.report.submittedToUnit).toBe("pwm_diy");
    expect(rep.report.ccUnits).toContain("mdmc_pp");
    expect(rep.report.ccUnits).toContain("lazismu_pp");
    expect(rep.report.auditLppkStatus).toBe("Belum");
    expect(rep.report.auditLppkBadge).toBe("Diaudit LPPK: Belum");
  });

  it("Kesiapan Pilot (/kesiapan-pilot) menghitung skor 5 PDM DIY dari DB, 3 kebutuhan pilot, LIMITATIONS, & 38 PWM Nasional", async () => {
    const pilot = await getPilotReadinessSnapshot(conn.db);

    // Tepat 5 PDM DIY utama
    expect(pilot.pdmScores).toHaveLength(5);
    const names = pilot.pdmScores.map((p) => p.kabupaten);
    expect(names).toEqual(
      expect.arrayContaining([
        "Sleman",
        "Bantul",
        "Kota Yogyakarta",
        "Kulon Progo",
        "Gunungkidul",
      ])
    );

    for (const pdm of pilot.pdmScores) {
      expect(pdm.scorePct).toBeGreaterThanOrEqual(0);
      expect(pdm.scorePct).toBeLessThanOrEqual(100);
      expect(pdm.knownUnits + pdm.unknownUnits).toBe(pdm.totalUnits);
    }

    // 3 kebutuhan pilot wajib & keterbatasan transparan
    expect(pilot.pilotRequirements).toHaveLength(3);
    expect(pilot.limitations.length).toBeGreaterThanOrEqual(5);

    // National Overview 38 PWM dengan DIY sebagai pilot aktif
    expect(pilot.nationalOverview.totalPwm).toBe(38);
    expect(pilot.nationalOverview.pilotActiveCount).toBe(1);
    expect(
      pilot.nationalOverview.pwmList.some(
        (p) => p.code === "ID-YO" && p.status === "pilot_aktif"
      )
    ).toBe(true);
  });

  it("API Route Handlers S-10 (/lazismu/* & /pilot-readiness) berfungsi penuh & menjaga fingerprint dunia", async () => {
    const prevDbUrl = process.env.MDIS_DB_URL;
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();

    try {
      const { getReadyDb } = await import("@/db");
      const ready = await getReadyDb();
      await seedDatabase(ready.db);
      await resetWorld(ready.db, 2026);
      await advanceTo(ready.db, "15:00");

      const fpBefore = (await computeFingerprint(ready.db)).fingerprint;

      const getRes = await lazismuGet();
      expect(getRes.status).toBe(200);
      const getBody = (await getRes.json()) as {
        ok: boolean;
        dailyPublicReport: { auditLppkBadge: string; totalCashInIdr: number };
      };
      expect(getBody.ok).toBe(true);
      expect(getBody.dailyPublicReport.auditLppkBadge).toBe("Diaudit LPPK: Belum");
      expect(getBody.dailyPublicReport.totalCashInIdr).toBeGreaterThan(0);

      const postDonRes = await lazismuPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/lazismu", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "lazismu_diy",
          },
          body: JSON.stringify({
            donationType: "uang",
            donorLabel: "Jamaah Masjid Kampus Fiktif",
            accountNumber: LAZISMU_FICTIVE_ACCOUNTS[0]!.accountNumber,
            amountIdr: 10_000_000,
          }),
        })
      );
      expect(postDonRes.status).toBe(201);

      const postDistRes = await lazismuDistPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/lazismu/distributions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "logistik_bantul",
          },
          body: JSON.stringify({
            posyanName: "Posyan SD Muhammadiyah Pundong",
            kabupaten: "Bantul",
            spmSector: "air_sanitasi",
            itemName: "Tandon Air & Jerigen Lipat (SIMULASI)",
            quantity: 20,
            unit: "paket",
            amountIdr: 4_000_000,
            beneficiariesCount: 160,
          }),
        })
      );
      expect(postDistRes.status).toBe(201);

      const postRepRes = await lazismuReportPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/lazismu/report", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "lazismu_diy",
          },
          body: JSON.stringify({
            submittedToUnit: "pwm_diy",
            notes: "Tembusan resmi LPB & Lazismu Pusat (SIMULASI)",
          }),
        })
      );
      expect(postRepRes.status).toBe(201);

      const pilotRes = await pilotGet();
      expect(pilotRes.status).toBe(200);
      const pilotBody = (await pilotRes.json()) as {
        ok: boolean;
        pdmScores: unknown[];
        nationalOverview: { totalPwm: number };
      };
      expect(pilotBody.ok).toBe(true);
      expect(pilotBody.pdmScores).toHaveLength(5);
      expect(pilotBody.nationalOverview.totalPwm).toBe(38);

      const fpAfter = (await computeFingerprint(ready.db)).fingerprint;
      expect(fpAfter).toBe(fpBefore);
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
