import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnimatedCounter } from "@/components/animations/AnimatedCounter";
import { BentoCard, BentoGrid } from "@/components/animations/BentoGrid";
import {
  EVACUATION_GUIDES,
  EvacuationStepsWidget,
  MitigationHazardIcon,
  type MitigationIconKind,
} from "@/components/animations/MitigationVectorIcons";
import { MissionGlobeMap } from "@/components/animations/MissionGlobeMap";
import { PWM_38_LIST } from "@/lib/live/pwm-roadmap";

describe("N15-1 Komponen Animasi 4 Modul MDMC (SSR-safe & Aksesibilitas)", () => {
  it("AnimatedCounter merender angka terformat id-ID dengan prefix/suffix dan atribut aksesibilitas", () => {
    const html = renderToStaticMarkup(
      React.createElement(AnimatedCounter, {
        value: 9187,
        suffix: " jiwa",
        testId: "counter-affected",
      })
    );
    expect(html).toContain('data-testid="counter-affected"');
    expect(html).toContain("9.187 jiwa");

    const idrHtml = renderToStaticMarkup(
      React.createElement(AnimatedCounter, {
        value: 95000000,
        prefix: "Rp ",
      })
    );
    expect(idrHtml).toContain("Rp 95.000.000");
  });

  it("BentoGrid & BentoCard merender struktur grid responsif dan kartu bernada gelap/emerald bersih", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        BentoGrid,
        { columns: 3, testId: "bento-test-grid" },
        React.createElement(
          BentoCard,
          {
            title: "Kesiapan Pilot DIY",
            badge: "PILOT AKTIF",
            accent: "emerald",
            testId: "bento-card-diy",
          },
          React.createElement("p", null, "5 PDM terhubung")
        )
      )
    );
    expect(html).toContain('data-testid="bento-test-grid"');
    expect(html).toContain('data-testid="bento-card-diy"');
    expect(html).toContain("Kesiapan Pilot DIY");
    expect(html).toContain("PILOT AKTIF");
  });

  it("MitigationHazardIcon & EvacuationStepsWidget merender vektor SVG luring beraksesibilitas untuk semua jenis bahaya", () => {
    const kinds: MitigationIconKind[] = [
      "gempa",
      "tsunami",
      "banjir",
      "cuaca_ekstrem",
      "erupsi",
      "lahar_dingin",
      "radio_darurat",
    ];
    for (const kind of kinds) {
      const iconHtml = renderToStaticMarkup(
        React.createElement(MitigationHazardIcon, { kind, size: 40 })
      );
      expect(iconHtml).toContain("<svg");
      expect(iconHtml).toContain('role="img"');
      expect(iconHtml).toContain("aria-label=");
    }

    expect(EVACUATION_GUIDES.length).toBeGreaterThanOrEqual(4);
    const widgetHtml = renderToStaticMarkup(
      React.createElement(EvacuationStepsWidget, { defaultHazard: "gempa" })
    );
    expect(widgetHtml).toContain('data-testid="evacuation-steps-widget"');
    expect(widgetHtml).toContain('role="tablist"');
    expect(widgetHtml).toContain("Langkah Evakuasi");
  });

  it("MissionGlobeMap merender 38 titik PWM Indonesia dengan pancaran arc dari DIY (100% SVG luring)", () => {
    const html = renderToStaticMarkup(
      React.createElement(MissionGlobeMap, {
        pwmList: PWM_38_LIST,
        selectedCode: "ID-YO",
      })
    );
    expect(html).toContain('data-testid="mission-globe-map"');
    expect(html).toContain("DIY (PILOT)");
    expect(html).toContain("ID-YO");
    // Harus memiliki kurva path arc dari DIY ke provinsi lain
    expect(html).toContain("<path");
  });
});
