import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  LIVE_TRUST_TIER_MAP_STYLE,
  MAP_BOUNDARY_AND_ASSET_STYLE,
  RADAR_PRECIP_LEGEND,
  RESPONSE_CLASS_LEGEND_ITEMS,
  SIAGA_INTERNAL_DISCLAIMER,
  SIAGA_LEGEND_ITEMS,
  computeWcagContrastRatio,
  shouldCloseLegendOnKey,
  toggleMapLegendOpen,
} from "@/lib/map/legend-config";
import { MapLegend } from "@/components/map/MapLegend";

describe("MapLegend — Komponen Legenda Peta Interaktif & Konfigurasi Bersama", () => {
  it("default selalu terlipat (aria-expanded='false') tanpa merender panel popover dan mendukung toggle/tutup/Escape", () => {
    const collapsedHtml = renderToStaticMarkup(
      React.createElement(MapLegend, {
        mode: "live",
        radarActive: true,
      })
    );

    expect(collapsedHtml).toContain('aria-expanded="false"');
    expect(collapsedHtml).toContain('aria-controls="mdis-map-legend-panel"');
    expect(collapsedHtml).toContain("Legenda");
    expect(collapsedHtml).not.toContain('id="mdis-map-legend-panel"');

    // Transisi state deterministik: buka -> tutup via tombol / Escape
    expect(toggleMapLegendOpen(false)).toBe(true);
    expect(toggleMapLegendOpen(true)).toBe(false);
    expect(shouldCloseLegendOnKey("Escape", true)).toBe(true);
    expect(shouldCloseLegendOnKey("Escape", false)).toBe(false);
    expect(shouldCloseLegendOnKey("Enter", true)).toBe(false);
  });

  it("memuat 4 warna RGB Perban BMKG 9/2022 yang persis, kontras teks >= 4.5:1, disclaimer internal MDMC, dan Kelas Respons C/B/A", () => {
    expect(SIAGA_LEGEND_ITEMS.map((i) => i.rgb)).toEqual([
      "rgb(102, 255, 51)",
      "rgb(255, 255, 0)",
      "rgb(255, 192, 0)",
      "rgb(255, 0, 0)",
    ]);

    for (const item of SIAGA_LEGEND_ITEMS) {
      const ratio = computeWcagContrastRatio(item.textColor, item.rgb);
      expect(
        ratio,
        `Kontras ${item.label} (${item.textColor} di atas ${item.rgb}) harus >= 4.5:1`
      ).toBeGreaterThanOrEqual(4.5);
    }

    expect(SIAGA_INTERNAL_DISCLAIMER).toBe(
      "Internal MDMC (usulan) · bukan status resmi BMKG/BNPB"
    );
    expect(RESPONSE_CLASS_LEGEND_ITEMS.map((c) => c.code)).toEqual(["C", "B", "A"]);

    const openHtml = renderToStaticMarkup(
      React.createElement(MapLegend, {
        mode: "live",
        radarActive: true,
        defaultOpen: true,
      })
    );

    expect(openHtml).toContain('aria-expanded="true"');
    expect(openHtml).toContain('id="mdis-map-legend-panel"');
    expect(openHtml).toContain("rgb(102, 255, 51)");
    expect(openHtml).toContain("rgb(255, 255, 0)");
    expect(openHtml).toContain("rgb(255, 192, 0)");
    expect(openHtml).toContain("rgb(255, 0, 0)");
    expect(openHtml).toContain(SIAGA_INTERNAL_DISCLAIMER);
    expect(openHtml).toContain("Poskorda");
    expect(openHtml).toContain("Poskorwil");
    expect(openHtml).toContain("Poskornas");
    // Bagian E wajib tampil
    expect(openHtml).toContain("Batas Kabupaten/Kota");
    expect(openHtml).toContain("Batas Kalurahan");
    expect(openHtml).toContain("zoom ≥ 11,5");
    expect(openHtml).toContain("Sungai Utama");
    expect(openHtml).toContain("Poskor");
    expect(openHtml).toContain("Posyan");
    expect(openHtml).toContain("RS PKU / AUM");
    expect(openHtml).toContain("Garis Rute QRD");
  });

  it("membedakan isi Mode Live (Tier 1–3 & RainViewer Live) vs Mode Simulasi (zona poligon & Data Simulasi · Model Konseptual) serta menyembunyikan Radar saat nonaktif", () => {
    const liveWithRadar = renderToStaticMarkup(
      React.createElement(MapLegend, {
        mode: "live",
        radarActive: true,
        defaultOpen: true,
      })
    );

    expect(liveWithRadar).toContain("Tier 1 · Terverifikasi Otoritas");
    expect(liveWithRadar).toContain("BMKG/PVMBG/BPBD/BNPB");
    expect(liveWithRadar).toContain("Tier 2 · Kemanusiaan / Multi-Media");
    expect(liveWithRadar).toContain("Tier 3 · Sinyal Awal (Perlu Verifikasi)");
    expect(liveWithRadar).toContain("RainViewer Live");
    expect(liveWithRadar).toContain("Ringan");
    expect(liveWithRadar).toContain("Ekstrem");
    expect(liveWithRadar).not.toContain("Data Simulasi · Model Konseptual");

    const liveNoRadar = renderToStaticMarkup(
      React.createElement(MapLegend, {
        mode: "live",
        radarActive: false,
        defaultOpen: true,
      })
    );
    expect(liveNoRadar).not.toContain("Radar Curah Hujan");
    expect(liveNoRadar).not.toContain("RainViewer Live");

    const simWithRadar = renderToStaticMarkup(
      React.createElement(MapLegend, {
        mode: "simulation",
        radarActive: true,
        defaultOpen: true,
      })
    );
    expect(simWithRadar).toContain("Data Simulasi · Model Konseptual");
    expect(simWithRadar).toContain("Sel Hujan Simulasi");
    expect(simWithRadar).not.toContain("Tier 1 · Terverifikasi Otoritas");
    expect(simWithRadar).not.toContain("RainViewer Live");

    // Pastikan konstanta warna bersama sinkron untuk layer MapLibre
    expect(LIVE_TRUST_TIER_MAP_STYLE.TIER_1_OTORITAS.pinColor).toBe("#059669");
    expect(LIVE_TRUST_TIER_MAP_STYLE.TIER_2_TERKONFIRMASI.pinColor).toBe("#f59e0b");
    expect(LIVE_TRUST_TIER_MAP_STYLE.TIER_3_PERLU_VERIFIKASI.pinColor).toBe("#64748b");
    expect(MAP_BOUNDARY_AND_ASSET_STYLE.riverLine).toBe("#0284c7");
    expect(MAP_BOUNDARY_AND_ASSET_STYLE.qrdRouteColor).toBe("#059669");
    expect(RADAR_PRECIP_LEGEND.stops.map((s) => s.label)).toEqual([
      "Ringan",
      "Sedang",
      "Lebat",
      "Ekstrem",
    ]);
  });
});
