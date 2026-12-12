import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { POST as fieldReportsPost } from "@/app/api/v1/field-reports/route";
import {
  MOBILE_VOLUNTEER_PRESETS,
  MobileVolunteerPhone,
  type MobileReportPayload,
} from "@/components/tour/MobileVolunteerPhone";
import {
  VolunteerMobileSplit,
  buildVolunteerCommandReaction,
  submitVolunteerSimulationReport,
} from "@/components/tour/VolunteerMobileSplit";

describe("N15-2 Simulasi Split-Screen HP Relawan (Kiri) <-> Sistem Utama MDIS (Kanan)", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeAll(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    const { db } = await getReadyDb();
    await seedDatabase(db);
    await resetWorld(db, 2026);
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("menyediakan 4 preset skenario lapangan DIY fiktif dengan koordinat valid dan tanpa nama orang nyata", () => {
    expect(MOBILE_VOLUNTEER_PRESETS).toHaveLength(4);
    const ids = MOBILE_VOLUNTEER_PRESETS.map((p) => p.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "lahar_gendol",
        "banjir_code",
        "longsor_menoreh",
        "gempa_bantul",
      ])
    );

    for (const preset of MOBILE_VOLUNTEER_PRESETS) {
      expect(preset.coordinates[0]).toBeGreaterThan(109.5);
      expect(preset.coordinates[0]).toBeLessThan(111.5);
      expect(preset.coordinates[1]).toBeGreaterThan(-8.5);
      expect(preset.coordinates[1]).toBeLessThan(-7.0);
      expect(preset.affectedEstimate).toBeGreaterThan(0);
      expect(preset.reporterUnit.length).toBeGreaterThan(3);
    }
  });

  it("MobileVolunteerPhone merender formulir cepat, tombol kirim, dan indikator mode sinyal putus", () => {
    const preset = MOBILE_VOLUNTEER_PRESETS[0]!;
    const normalHtml = renderToStaticMarkup(
      React.createElement(MobileVolunteerPhone, {
        initialPresetId: preset.id,
        simTimeLabel: "08:15 WIB",
        offlineSignalMode: false,
        deliveryStatus: "idle",
        onSubmitReport: () => {},
      })
    );
    expect(normalHtml).toContain('data-testid="mobile-volunteer-phone"');
    expect(normalHtml).toContain("MDMC Field App (Relawan)");
    expect(normalHtml).toContain('data-testid="mobile-submit-report-btn"');
    expect(normalHtml).toContain("Kirim Laporan ke Pusdalops MDMC");
    expect(normalHtml).toContain("4G");

    const offlineHtml = renderToStaticMarkup(
      React.createElement(MobileVolunteerPhone, {
        initialPresetId: "gempa_bantul",
        simTimeLabel: "21:30 WIB",
        offlineSignalMode: true,
        deliveryStatus: "offline_queued",
        onSubmitReport: () => {},
      })
    );
    expect(offlineHtml).toContain("SINYAL PUTUS");
    expect(offlineHtml).toContain("Antre Radio");
  });

  it("VolunteerMobileSplit merender tata letak 38%/62% lengkap dengan panel HP kiri dan Sistem Utama kanan", () => {
    const html = renderToStaticMarkup(
      React.createElement(VolunteerMobileSplit, {
        initialPresetId: "lahar_gendol",
        simTimeLabel: "08:15 WIB",
      })
    );
    expect(html).toContain('data-testid="volunteer-mobile-split"');
    expect(html).toContain('data-testid="mobile-volunteer-phone"');
    expect(html).toContain('data-testid="split-transmission-bridge"');
    expect(html).toContain('data-testid="split-command-panel"');
    expect(html).toContain("Internal MDMC (usulan)");
  });

  it("POST /api/v1/field-reports dan submitVolunteerSimulationReport memicu pembaruan reaksi sistem kanan tanpa mengubah fingerprint dunia", async () => {
    const { db } = await getReadyDb();
    const fpBefore = await computeFingerprint(db);

    const payload: MobileReportPayload = {
      presetId: "lahar_gendol",
      kalurahan: "Glagaharjo",
      kapanewon: "Cangkringan",
      kabupaten: "Sleman",
      hazardType: "lahar_dingin",
      reporterName: "Relawan Fiktif PRM Glagaharjo",
      reporterUnit: "PRM Glagaharjo / Relawan MDMC Sleman",
      summary:
        "Jembatan dusun Glagaharjo tertimbun pasir lahar dingin, 140 KK mulai mengungsi ke SD Muhammadiyah Cangkringan.",
      affectedEstimate: 2185,
      displacedEstimate: 656,
      areaKm2: 4.62,
      coordinates: [110.445, -7.638],
      severity: "tinggi",
      offlineSignalMode: false,
    };

    // 1. Uji endpoint API nyata POST /api/v1/field-reports
    const res = await fieldReportsPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/field-reports", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-mdis-role": "relawan_sleman",
        },
        body: JSON.stringify({
          ...payload,
          mode: "simulation",
          clientTempId: "sim-n15-test-001",
        }),
      })
    );
    expect([200, 201]).toContain(res.status);
    const body = (await res.json()) as {
      ok: boolean;
      report: { id: string; kalurahan: string; status: string };
      commandReaction: {
        proposedClass: string;
        officialStatus: null;
        internalLabel: string;
        affected: number;
        displaced: number;
        posyanCount: number;
        logisticArcs: { features: unknown[] };
      };
    };
    expect(body.ok).toBe(true);
    expect(body.report.kalurahan).toBe("Glagaharjo");
    expect(body.report.status).toBe("menunggu_verifikasi");
    expect(body.commandReaction.officialStatus).toBeNull();
    expect(body.commandReaction.internalLabel).toBe("Internal MDMC (usulan)");
    expect(["C", "B", "A"]).toContain(body.commandReaction.proposedClass);
    expect(body.commandReaction.logisticArcs.features.length).toBeGreaterThanOrEqual(3);

    // 2. Uji helper klien submitVolunteerSimulationReport memicu API & membentuk state panel kanan
    const calls: string[] = [];
    const clientResult = await submitVolunteerSimulationReport(
      payload,
      async (url, init) => {
        calls.push(`${init?.method ?? "GET"} ${url}`);
        return {
          ok: true,
          status: 201,
          json: async () => body,
        };
      }
    );

    expect(calls).toEqual(["POST /api/v1/field-reports"]);
    expect(clientResult.ok).toBe(true);
    expect(clientResult.deliveryStatus).toBe("sent");
    expect(clientResult.reaction.reportId).toBe(body.report.id);
    expect(clientResult.reaction.affected).toBe(2185);
    expect(clientResult.reaction.logisticArcs.features.length).toBeGreaterThanOrEqual(3);

    // 3. Fallback deterministik saat mode sinyal putus (offline_queued)
    const offlineReaction = buildVolunteerCommandReaction({
      ...payload,
      offlineSignalMode: true,
      reportId: "offline-local-1",
    });
    expect(offlineReaction.radioAlertActive).toBe(true);
    expect(offlineReaction.officialStatus).toBeNull();

    // 4. Fingerprint dunia simulasi WAJIB tetap 100% identik secara byte
    const fpAfter = await computeFingerprint(db);
    expect(fpAfter.fingerprint).toBe(fpBefore.fingerprint);
  });
});
