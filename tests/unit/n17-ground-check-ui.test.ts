import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { IncidentRecord } from "@/lib/types/incident";
import type { QrdPlanResult } from "@/lib/engines/qrd";
import {
  DEFAULT_GROUND_CHECK_CHECKLIST,
  formatFooterQrdStatusSummary,
  formatGroundCheckCountdown,
  isBmkgNowcastIncident,
  recommendVerificationUnitClient,
  resolveBmkgCapDisplay,
  resolveFieldFormPrefillFromAssignment,
  resolveGroundCheckUiState,
  type GroundCheckAssignmentClientDto,
} from "@/lib/radar/groundCheckHelpers";
import { GroundCheckCard } from "@/components/radar/GroundCheckCard";

function makePolygon(lng: number, lat: number): IncidentRecord["polygonGeoJson"] {
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [lng - 0.02, lat - 0.02],
          [lng + 0.02, lat - 0.02],
          [lng + 0.02, lat + 0.02],
          [lng - 0.02, lat + 0.02],
          [lng - 0.02, lat - 0.02],
        ],
      ],
    },
  };
}

function makeKaltimNowcastIncident(
  overrides: Partial<IncidentRecord> = {}
): IncidentRecord {
  return {
    id: "live_bmkg_nowcast_kaltim_n17",
    mode: "live",
    regionScope: "NASIONAL",
    title: "Hujan Lebat disertai Petir di Kalimantan Timur",
    hazard: "cuaca_ekstrem",
    severity: "siaga",
    officialStatus: "BMKG Nowcast CAP: Hujan Lebat disertai Petir di Kalimantan Timur",
    sourceType: "BMKG",
    authorityCode: "BMKG",
    sourceName: "BMKG Nowcast CAP (Resmi)",
    sourceUrl: "https://nowcasting.bmkg.go.id/id/KALTIM_20261208_01",
    verificationStatus: "TERVERIFIKASI",
    confirmationState: "UNCONFIRMED_EARLY_WARNING",
    capMeta: {
      isNowcast: true,
      webUrl: "https://nowcasting.bmkg.go.id/id/KALTIM_20261208_01",
      rawCapUrl: "https://www.bmkg.go.id/alerts/nowcast/id/KALTIM_20261208_01.xml",
      sentIso: "2026-12-08T00:43:00+08:00",
      sentWib: "07/12/2026 23:43 WIB",
      effectiveIso: "2026-12-08T00:43:00+08:00",
      effectiveWib: "07/12/2026 23:43 WIB",
      expiresIso: "2026-12-08T03:43:00+08:00",
      expiresWib: "08/12/2026 02:43 WIB",
      urgency: "Immediate",
      capSeverity: "Moderate",
      certainty: "Observed",
      areaDesc: "Samarinda, Kutai Kartanegara, Balikpapan",
    },
    trustTier: "TIER_1_OTORITAS",
    trustBadgeLabel: "Terverifikasi Otoritas",
    geoPrecision: "provinsi",
    provinceName: "Kalimantan Timur",
    occurredAt: "2026-12-08T00:43:00+08:00",
    coordinates: [117.1537, -0.5022],
    polygonGeoJson: makePolygon(117.1537, -0.5022),
    kabupatenCodes: ["6472"],
    kabupatenNames: ["Kalimantan Timur"],
    kalurahanNames: ["Samarinda", "Kutai Kartanegara"],
    kalurahanCount: 2,
    areaKm2: 18.5,
    corridorKm: 0,
    affected: 3200,
    affectedLow: 2720,
    affectedHigh: 3680,
    displaced: 480,
    vulnerable: { lansia: 110, balita: 75, ibuHamil: 24, disabilitas: 19 },
    summary: "Berpotensi terjadi hujan lebat disertai petir dan angin kencang di Samarinda dan sekitarnya.",
    estimationLabel:
      "Status Resmi Peringatan Dini Cuaca BMKG (CAP); angka estimasi dampak awal bersifat indikatif.",
    ...overrides,
  };
}

function makeAssignment(
  overrides: Partial<GroundCheckAssignmentClientDto> = {}
): GroundCheckAssignmentClientDto {
  return {
    id: "va_gc_kaltim001",
    incidentId: "live_bmkg_nowcast_kaltim_n17",
    incidentTitle: "Hujan Lebat disertai Petir di Kalimantan Timur",
    regionName: "Kalimantan Timur",
    hazardType: "cuaca_ekstrem",
    assignedUnit: "TRC MDMC PWM Kalimantan Timur",
    assigneeName: "Koordinator TRC Kaltim (Fiktif)",
    assigneeContact: "0812-0000-0101 (SIMULASI)",
    deadlineMinutes: 45,
    checklist: [...DEFAULT_GROUND_CHECK_CHECKLIST],
    notes: "Cek potensi genangan Samarinda & akses jalan lintas.",
    status: "ASSIGNED",
    resultSummary: null,
    confirmedHazardType: null,
    confirmedAffected: null,
    confirmedDisplaced: null,
    confirmedSource: null,
    createdAt: "2026-12-07T16:45:00.000Z",
    updatedAt: "2026-12-07T16:45:00.000Z",
    fieldReportUrl: "/field?assignmentId=va_gc_kaltim001",
    whatsappMessage:
      "*[PENUGASAN KONFIRMASI LAPANGAN / GROUND CHECK · MDMC]*\nUnit TRC: TRC MDMC PWM Kalimantan Timur\n/field?assignmentId=va_gc_kaltim001",
    radioScript:
      "CQ CQ CQ PUSDALOPS MDMC MEMANGGIL TRC MDMC PWM KALIMANTAN TIMUR (SIMULASI).",
    ...overrides,
  };
}

describe("N17-3 — Helper UI Command Drawer Ground Check, CAP Display, Footer Nasional, & Prefill /field", () => {
  it("1. resolveGroundCheckUiState memetakan transisi lengkap BMKG Nowcast (UNASSIGNED -> ASSIGNED -> CONFIRMED_DISASTER / CONFIRMED_SAFE) serta Fusi Berita & Simulasi", () => {
    const nowcast = makeKaltimNowcastIncident();
    expect(isBmkgNowcastIncident(nowcast)).toBe(true);

    // A. Belum ditugaskan (UNASSIGNED) -> Peringatan Dini · Perlu Konfirmasi + footer Ground Check
    const unassigned = resolveGroundCheckUiState(nowcast, null);
    expect(unassigned.state).toBe("UNASSIGNED");
    expect(unassigned.showCard).toBe(true);
    expect(unassigned.needsConfirmationBeforeQrd).toBe(true);
    expect(unassigned.headerBadgeLabel).toBe("Peringatan Dini · Perlu Konfirmasi");
    expect(unassigned.impactSectionSubheader).toBe(
      "Potensi Paparan Indikatif (Menunggu Konfirmasi Lapangan)"
    );
    expect(unassigned.primaryFooterAction).toBe("ground-check");
    expect(unassigned.primaryFooterLabel).toBe(
      "Tugaskan Relawan Konfirmasi Lapangan (Ground Check)"
    );

    // B. Sudah ditugaskan (ASSIGNED) -> Relawan Ditugaskan, belum buka QRD penuh
    const assigned = resolveGroundCheckUiState(nowcast, makeAssignment({ status: "ASSIGNED" }));
    expect(assigned.state).toBe("ASSIGNED");
    expect(assigned.needsConfirmationBeforeQrd).toBe(true);
    expect(assigned.primaryFooterAction).toBe("ground-check");

    // C. Terkonfirmasi Bencana (CONFIRMED_DISASTER) -> Bencana Terkonfirmasi & footer otomatis kembali ke QRD!
    const confirmed = resolveGroundCheckUiState(
      nowcast,
      makeAssignment({
        status: "CONFIRMED_DISASTER",
        confirmedHazardType: "banjir_bandang",
        confirmedAffected: 1450,
        confirmedDisplaced: 320,
        confirmedSource: "RELAWAN",
        resultSummary: "Banjir bandang terkonfirmasi di Samarinda.",
      })
    );
    expect(confirmed.state).toBe("CONFIRMED_DISASTER");
    expect(confirmed.needsConfirmationBeforeQrd).toBe(false);
    expect(confirmed.headerBadgeLabel).toBe("Bencana Terkonfirmasi");
    expect(confirmed.primaryFooterAction).toBe("qrd-dispatch");
    expect(confirmed.primaryFooterLabel).toBe(
      "Kerahkan Relawan (QRD) & Terbitkan Surat Tugas"
    );

    // D. Fusi BMKG × Berita Resmi (CONFIRMED_BY_NEWS) -> QRD langsung terbuka
    const fused = resolveGroundCheckUiState(
      makeKaltimNowcastIncident({
        confirmationState: "CONFIRMED_BY_NEWS",
        hazard: "banjir_bandang",
      }),
      null
    );
    expect(fused.state).toBe("CONFIRMED_BY_NEWS");
    expect(fused.needsConfirmationBeforeQrd).toBe(false);
    expect(fused.primaryFooterAction).toBe("qrd-dispatch");

    // E. Terkonfirmasi Aman (CONFIRMED_SAFE) -> Pantau Cuaca, tidak memicu QRD
    const safe = resolveGroundCheckUiState(
      nowcast,
      makeAssignment({
        status: "CONFIRMED_SAFE",
        resultSummary: "Hujan deras tanpa korban/kerusakan.",
      })
    );
    expect(safe.state).toBe("CONFIRMED_SAFE");
    expect(safe.needsConfirmationBeforeQrd).toBe(true);
    expect(safe.headerBadgeLabel).toBe("Terkonfirmasi Aman (Pantau Cuaca)");
    expect(safe.primaryFooterAction).toBe("ground-check");

    // F. Mode Simulasi tidak terganggu (NOT_APPLICABLE, langsung QRD)
    const sim = resolveGroundCheckUiState(
      makeKaltimNowcastIncident({
        id: "sim_banjir_kali_code",
        mode: "simulation",
        sourceType: "SIMULASI",
        capMeta: undefined,
        confirmationState: undefined,
        officialStatus: null,
      }),
      null
    );
    expect(sim.state).toBe("NOT_APPLICABLE");
    expect(sim.showCard).toBe(false);
    expect(sim.primaryFooterAction).toBe("qrd-dispatch");
  });

  it("2. recommendVerificationUnitClient, resolveBmkgCapDisplay, formatFooterQrdStatusSummary, & resolveFieldFormPrefillFromAssignment akurat untuk DIY & Luar DIY", () => {
    // A. Rekomendasi Unit TRC
    const kaltimRec = recommendVerificationUnitClient(makeKaltimNowcastIncident());
    expect(kaltimRec.unit).toBe("TRC MDMC PWM Kalimantan Timur");
    expect(kaltimRec.regionName).toBe("Kalimantan Timur");

    const slemanRec = recommendVerificationUnitClient(
      makeKaltimNowcastIncident({
        regionScope: "DIY",
        provinceName: "Daerah Istimewa Yogyakarta",
        kabupatenNames: ["Sleman"],
        title: "Hujan Lebat di Sleman",
      })
    );
    expect(slemanRec.unit).toBe("TRC MDMC PDM Sleman");
    expect(slemanRec.regionName).toBe("Sleman, DIY");

    // B. Tampilan Metadata CAP BMKG (WIB + <web> utama + XML audit sekunder)
    const capDisplay = resolveBmkgCapDisplay(makeKaltimNowcastIncident());
    expect(capDisplay).not.toBeNull();
    expect(capDisplay?.effectiveWib).toBe("07/12/2026 23:43 WIB");
    expect(capDisplay?.expiresWib).toBe("08/12/2026 02:43 WIB");
    expect(capDisplay?.urgency).toBe("Immediate");
    expect(capDisplay?.capSeverity).toBe("Moderate");
    expect(capDisplay?.certainty).toBe("Observed");
    expect(capDisplay?.primaryOfficialUrl).toBe(
      "https://nowcasting.bmkg.go.id/id/KALTIM_20261208_01"
    );
    expect(capDisplay?.rawCapXmlUrl).toBe(
      "https://www.bmkg.go.id/alerts/nowcast/id/KALTIM_20261208_01.xml"
    );

    // C. Footer QRD Luar DIY -> Koordinasi Nasional PWM (BUKAN ETA ribuan menit DIY)
    const nationalPlan = {
      routingScope: "national_pwm",
      nationalRouting: {
        isOutsideDiy: true,
        routingMode: "pwm_regional_coordination",
        provinceName: "Kalimantan Timur",
        pwmCode: "ID-KI",
        pwmName: "PWM Kalimantan Timur",
        mdmcRegionalUnit: "MDMC Wilayah (PWM Kalimantan Timur)",
        coordinationLabel:
          "Koordinasi Nasional: MDMC Wilayah (PWM Kalimantan Timur)",
        summary: "Koordinasi langsung ke PWM Kalimantan Timur.",
        diyNationalSupportEligible: false,
        diySupportNote: "Tidak mengerahkan armada darat DIY.",
      },
      selectedUnits: [
        {
          unitId: "mdmc_pwm_id_ki",
          name: "MDMC Wilayah (PWM Kalimantan Timur)",
          estimatedMinutes: 35,
        },
      ],
    } as unknown as QrdPlanResult;

    const footerNational = formatFooterQrdStatusSummary(
      nationalPlan,
      false,
      "Operator Pusdalops DIY"
    );
    expect(footerNational.isNational).toBe(true);
    expect(footerNational.text).toContain(
      "Koordinasi Nasional: MDMC Wilayah (PWM Kalimantan Timur)"
    );
    expect(footerNational.text).not.toMatch(/2091|ETA ±\d{4}/i);

    // D. Hitung mundur batas waktu lapor
    const createdMs = Date.parse("2026-12-07T16:45:00.000Z");
    const countdown = formatGroundCheckCountdown(
      "2026-12-07T16:45:00.000Z",
      45,
      createdMs + 10 * 60_000
    );
    expect(countdown.expired).toBe(false);
    expect(countdown.label).toContain("35 mnt");

    // E. Prefill /field?assignmentId=...
    const prefillKaltim = resolveFieldFormPrefillFromAssignment(makeAssignment());
    expect(prefillKaltim.kabupaten).toBe("Kalimantan Timur");
    expect(prefillKaltim.hazardType).toBe("cuaca_ekstrem");
    expect(prefillKaltim.reporterUnit).toBe("TRC MDMC PWM Kalimantan Timur");
    expect(prefillKaltim.reporterName).toBe("Koordinator TRC Kaltim (Fiktif)");
  });

  it("3. Render SSR GroundCheckCard menampilkan 4 kondisi lengkap (UNASSIGNED, ASSIGNED, CONFIRMED_DISASTER, CONFIRMED_SAFE)", () => {
    const nowcast = makeKaltimNowcastIncident();
    const noop = () => {};

    // 1) UNASSIGNED
    const htmlUnassigned = renderToStaticMarkup(
      React.createElement(GroundCheckCard, {
        incident: nowcast,
        assignment: null,
        loading: false,
        activeRoleJabatan: "Operator Pusdalops DIY",
        assignFormOpen: false,
        onOpenAssignForm: noop,
        onCloseAssignForm: noop,
        confirmFormOpen: false,
        onOpenConfirmForm: noop,
        onCloseConfirmForm: noop,
        onSubmitAssignment: async () => ({ ok: true, status: 201 }),
        onSubmitConfirmation: async () => ({ ok: true, status: 200 }),
      })
    );
    expect(htmlUnassigned).toContain("Verifikasi Lapangan &amp; Penugasan Relawan");
    expect(htmlUnassigned).toContain(
      "Belum ada konfirmasi bencana dari relawan lapangan atau berita resmi"
    );
    expect(htmlUnassigned).toContain("Tugaskan Relawan");

    // 2) ASSIGNED -> nama unit TRC, petugas, checklist, tombol Salin Instruksi WhatsApp, tautan /field?assignmentId, & Input Hasil Konfirmasi
    const htmlAssigned = renderToStaticMarkup(
      React.createElement(GroundCheckCard, {
        incident: nowcast,
        assignment: makeAssignment(),
        loading: false,
        activeRoleJabatan: "Operator Pusdalops DIY",
        assignFormOpen: false,
        onOpenAssignForm: noop,
        onCloseAssignForm: noop,
        confirmFormOpen: false,
        onOpenConfirmForm: noop,
        onCloseConfirmForm: noop,
        onSubmitAssignment: async () => ({ ok: true, status: 201 }),
        onSubmitConfirmation: async () => ({ ok: true, status: 200 }),
      })
    );
    expect(htmlAssigned).toContain("Relawan Ditugaskan");
    expect(htmlAssigned).toContain("TRC MDMC PWM Kalimantan Timur");
    expect(htmlAssigned).toContain("Koordinator TRC Kaltim (Fiktif)");
    expect(htmlAssigned).toContain("Salin Instruksi WhatsApp");
    expect(htmlAssigned).toContain("/field?assignmentId=va_gc_kaltim001");
    expect(htmlAssigned).toContain("Input Hasil Konfirmasi Relawan");

    // 3) CONFIRMED_DISASTER -> fakta lapangan, eskalasi hazard, & angka terkonfirmasi
    const htmlConfirmed = renderToStaticMarkup(
      React.createElement(GroundCheckCard, {
        incident: makeKaltimNowcastIncident({
          hazard: "banjir_bandang",
          affected: 1450,
          displaced: 320,
          confirmationState: "CONFIRMED_BY_VOLUNTEER",
        }),
        assignment: makeAssignment({
          status: "CONFIRMED_DISASTER",
          confirmedHazardType: "banjir_bandang",
          confirmedAffected: 1450,
          confirmedDisplaced: 320,
          confirmedSource: "RELAWAN",
          resultSummary: "Air bah dan lumpur menutup jalan lintas Samarinda.",
        }),
        loading: false,
        activeRoleJabatan: "Operator Pusdalops DIY",
        assignFormOpen: false,
        onOpenAssignForm: noop,
        onCloseAssignForm: noop,
        confirmFormOpen: false,
        onOpenConfirmForm: noop,
        onCloseConfirmForm: noop,
        onSubmitAssignment: async () => ({ ok: true, status: 201 }),
        onSubmitConfirmation: async () => ({ ok: true, status: 200 }),
      })
    );
    expect(htmlConfirmed).toContain("Bencana Terkonfirmasi");
    expect(htmlConfirmed).toContain("Banjir Bandang");
    expect(htmlConfirmed).toContain("1.450");
    expect(htmlConfirmed).toContain("Air bah dan lumpur menutup jalan lintas Samarinda.");

    // 4) CONFIRMED_SAFE -> kartu hijau tenang Terkonfirmasi Aman (Pantau Cuaca)
    const htmlSafe = renderToStaticMarkup(
      React.createElement(GroundCheckCard, {
        incident: makeKaltimNowcastIncident({
          confirmationState: "CONFIRMED_SAFE",
        }),
        assignment: makeAssignment({
          status: "CONFIRMED_SAFE",
          confirmedSource: "RELAWAN",
          resultSummary: "Hujan deras sudah reda, tidak ada korban jiwa maupun kerusakan rumah.",
        }),
        loading: false,
        activeRoleJabatan: "Operator Pusdalops DIY",
        assignFormOpen: false,
        onOpenAssignForm: noop,
        onCloseAssignForm: noop,
        confirmFormOpen: false,
        onOpenConfirmForm: noop,
        onCloseConfirmForm: noop,
        onSubmitAssignment: async () => ({ ok: true, status: 201 }),
        onSubmitConfirmation: async () => ({ ok: true, status: 200 }),
      })
    );
    expect(htmlSafe).toContain("Terkonfirmasi Aman (Pantau Cuaca)");
    expect(htmlSafe).toContain("tidak ada korban jiwa maupun kerusakan rumah");
  });
});
