import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  VOLUNTEER_FLOW_STEPS,
  deriveVolunteerFlowStage,
  getVolunteerExplainerCopy,
  shouldShowStageCurtain,
} from "@/lib/tour/volunteerFlow";
import { VolunteerMobileSplit } from "@/components/tour/VolunteerMobileSplit";
import { Stage } from "@/components/tour/Stage";

describe("N16-3 — Transisi Tur Zero-Flash & Panduan Alur 5 Tahap Simulasi HP Relawan", () => {
  it("VOLUNTEER_FLOW_STEPS menyediakan 5 tahap bernomor end-to-end dan deriveVolunteerFlowStage maju progresif 1 -> 2 -> 3 -> 4 -> 5", () => {
    expect(VOLUNTEER_FLOW_STEPS).toHaveLength(5);
    expect(VOLUNTEER_FLOW_STEPS.map((s) => s.step)).toEqual([1, 2, 3, 4, 5]);
    expect(VOLUNTEER_FLOW_STEPS[0]?.shortTitle).toContain("Input Relawan");
    expect(VOLUNTEER_FLOW_STEPS[1]?.shortTitle).toContain("Transmisi");
    expect(VOLUNTEER_FLOW_STEPS[2]?.shortTitle).toContain("Verifikasi");
    expect(VOLUNTEER_FLOW_STEPS[3]?.shortTitle).toContain("Kalkulasi");
    expect(VOLUNTEER_FLOW_STEPS[4]?.shortTitle).toContain("QRD");

    // Tahap 1: sebelum kirim
    expect(
      deriveVolunteerFlowStage({
        deliveryStatus: "idle",
        transmitting: false,
        hasReaction: false,
        verified: false,
        qrdArcCount: 0,
      })
    ).toBe(1);

    // Tahap 2: sedang transmisi sinyal
    expect(
      deriveVolunteerFlowStage({
        deliveryStatus: "sending",
        transmitting: true,
        hasReaction: false,
        verified: false,
        qrdArcCount: 0,
      })
    ).toBe(2);

    // Tahap 3: laporan diterima Pusdalops, menunggu Verifikasi Koordinator
    expect(
      deriveVolunteerFlowStage({
        deliveryStatus: "sent",
        transmitting: false,
        hasReaction: true,
        verified: false,
        qrdArcCount: 4,
      })
    ).toBe(3);

    // Tahap 4: sesaat setelah terverifikasi (fase kalkulasi otomatis sebelum arc QRD selesai disorot)
    expect(
      deriveVolunteerFlowStage({
        deliveryStatus: "sent",
        transmitting: false,
        hasReaction: true,
        verified: true,
        qrdArcCount: 4,
        qrdDispatchSettled: false,
      })
    ).toBe(4);

    // Tahap 5: terverifikasi + arc QRD aktif
    expect(
      deriveVolunteerFlowStage({
        deliveryStatus: "sent",
        transmitting: false,
        hasReaction: true,
        verified: true,
        qrdArcCount: 4,
        qrdDispatchSettled: true,
      })
    ).toBe(5);
  });

  it("getVolunteerExplainerCopy menghasilkan penjelasan dinamis 'Apa yang terjadi di sistem?' + naskah suara untuk setiap tahap 1..5", () => {
    const s1 = getVolunteerExplainerCopy(1, {
      reporterUnit: "PRM Glagaharjo",
      kalurahan: "Glagaharjo",
    });
    expect(s1.badge).toContain("Apa yang terjadi di sistem");
    expect(s1.body).toContain("Kirim Laporan");
    expect(s1.body).toContain("PRM Glagaharjo");
    expect(s1.voiceNarration.length).toBeGreaterThan(20);

    const s3 = getVolunteerExplainerCopy(3, {
      reporterUnit: "PRM Glagaharjo",
      kalurahan: "Glagaharjo",
    });
    expect(s3.body).toContain("Pusdalops MDIS");
    expect(s3.body).toContain("Verifikasi Koordinator");

    const s5 = getVolunteerExplainerCopy(5, {
      kalurahan: "Glagaharjo",
      proposedClass: "C",
      qrdCount: 4,
    });
    expect(s5.body).toContain("Kelas Respons");
    expect(s5.body).toContain("QRD");
    expect(s5.voiceNarration).toContain("QRD");

    const s2Offline = getVolunteerExplainerCopy(2, {
      offlineSignalMode: true,
    });
    expect(s2Offline.body.toLowerCase()).toContain("radio");
  });

  it("VolunteerMobileSplit merender Stepper 5 Tahap dan Kartu Penjelasan Dinamis secara SSR-safe", () => {
    const html = renderToStaticMarkup(
      React.createElement(VolunteerMobileSplit, {
        initialPresetId: "lahar_gendol",
        simTimeLabel: "08:15 WIB",
      })
    );

    expect(html).toContain('data-testid="volunteer-flow-stepper"');
    for (let step = 1; step <= 5; step += 1) {
      expect(html).toContain(`data-testid="volunteer-flow-step-${step}"`);
    }
    expect(html).toContain('data-testid="volunteer-live-explainer"');
    expect(html).toContain("Apa yang terjadi di sistem?");
    expect(html).toContain("Kirim Laporan");
  });

  it("Stage menggunakan latar obsidian #060A13 dan tirai crossfade yang menutup hingga stage:ready atau timeout 900ms", () => {
    expect(shouldShowStageCurtain(false, false)).toBe(true);
    expect(shouldShowStageCurtain(true, false)).toBe(false);
    expect(shouldShowStageCurtain(false, true)).toBe(false);

    const html = renderToStaticMarkup(
      React.createElement(Stage, {
        step: {
          route: "/siaga",
          roleId: "ketua_mdmc_diy",
          spotlightSelector: '[data-testid="siaga-badge-sleman"]',
          spotlightLabel: "Tingkat Siaga Internal MDMC",
        },
        stepKey: "bab-2-r0-s0",
        chapterNumber: 2,
        chapterTitle: "Tingkat Siaga MDMC naik",
        chapterTime: "05:50",
        takeover: false,
        onToggleTakeover: () => {},
        onStepSettled: () => {},
      })
    );

    expect(html).toContain('data-testid="tour-stage-curtain"');
    expect(html).toContain("Tingkat Siaga MDMC naik");
    expect(html).toContain("05:50");
    expect(html).toContain("bg-[#060A13]");
    expect(html).not.toContain("bg-slate-100");
    expect(html).not.toContain("bg-slate-50");
  });
});
