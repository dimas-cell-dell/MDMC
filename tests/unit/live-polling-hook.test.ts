import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveIncidentsResponse } from "@/lib/live/aggregator";
import type { IncidentRecord } from "@/lib/types/incident";
import {
  LIVE_INCIDENTS_FORCE_URL,
  LIVE_INCIDENTS_POLL_URL,
  LIVE_POLLING_INTERVAL_MS,
  createLiveIncidentPollingController,
  formatWibTimeHhMmSs,
  isLivePollingActive,
  mergeSelectedIncidentSilently,
  useLiveIncidentPolling,
} from "@/hooks/useLiveIncidentPolling";

function makeIncident(overrides: Partial<IncidentRecord> = {}): IncidentRecord {
  return {
    id: "live_inc_1",
    mode: "live",
    regionScope: "DIY",
    title: "Banjir Luapan Kali Code Yogyakarta",
    hazard: "banjir",
    severity: "siaga",
    officialStatus: null,
    sourceType: "BERITA",
    authorityCode: "MEDIA",
    sourceName: "ANTARA Yogyakarta",
    verificationStatus: "TERVERIFIKASI",
    trustTier: "TIER_2_TERKONFIRMASI",
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
    impactVerified: true,
    occurredAt: "2026-12-07T06:00:00.000Z",
    coordinates: [110.3695, -7.8014],
    polygonGeoJson: {
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [110.36, -7.81],
            [110.38, -7.81],
            [110.38, -7.79],
            [110.36, -7.79],
            [110.36, -7.81],
          ],
        ],
      },
    },
    kabupatenCodes: ["3471"],
    kabupatenNames: ["Kota Yogyakarta"],
    kalurahanNames: ["Cokrodiningratan"],
    kalurahanCount: 1,
    areaKm2: 1.4,
    corridorKm: 2.5,
    affected: 320,
    affectedLow: 256,
    affectedHigh: 384,
    displaced: 80,
    vulnerable: { lansia: 12, balita: 8, ibuHamil: 2, disabilitas: 3 },
    summary: "Luapan Kali Code merendam permukiman.",
    corroboratingSources: [
      {
        sourceName: "ANTARA Yogyakarta",
        sourceType: "BERITA",
        title: "Banjir Luapan Kali Code Yogyakarta",
        publishedAt: "2026-12-07T06:00:00.000Z",
        authority: "MEDIA",
      },
    ],
    ...overrides,
  };
}

function makePayload(
  fetchedAtIso: string,
  incidents: IncidentRecord[],
  newIncidentIds: string[] = []
): LiveIncidentsResponse {
  const nextRefreshAt = new Date(Date.parse(fetchedAtIso) + 60_000).toISOString();
  return {
    ok: true,
    mode: "live",
    connectionStatus: "online",
    fetchedAt: fetchedAtIso,
    nextRefreshAt,
    refreshIntervalSec: 60,
    newIncidentIds,
    sourcesStatus: {
      bmkg_autogempa: {
        status: "ok",
        lastSuccessAt: fetchedAtIso,
        nextRetryAt: null,
      },
    },
    refreshMeta: {
      fetchedAt: fetchedAtIso,
      nextRefreshAt,
      refreshIntervalSec: 60,
      newIncidentIds,
      sourcesStatus: {
        bmkg_autogempa: {
          status: "ok",
          lastSuccessAt: fetchedAtIso,
          nextRetryAt: null,
        },
      },
    },
    sources: {
      bmkg: { status: "live", count: 1 },
      bmkgNowcast: { status: "live", count: 0 },
      usgs: { status: "live", count: 0 },
      kemanusiaan: { status: "live", count: 0 },
      berita: { status: "live", count: incidents.length },
      relawan: { status: "db", count: 0 },
      osint: { status: "db", count: 0 },
    },
    regionCounts: { diy: incidents.length, nasional: 0 },
    tierCounts: { tier1: 0, tier2: incidents.length, tier3: 0 },
    lifecycleCounts: {
      aktif: incidents.filter((i) => i.lifecycleStatus === "AKTIF_TERKONFIRMASI").length,
      perluVerifikasi: incidents.filter((i) => i.lifecycleStatus === "PERLU_VERIFIKASI").length,
      pemantauan: 0,
      selesai: 0,
      ditolak: 0,
    },
    incidents,
    rejectedAudit: [],
  };
}

describe("N14-3 — Frontend Silent Polling 60 Detik (useLiveIncidentPolling)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T06:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("memanggil /api/v1/live/incidents otomatis setiap 60.000 ms pada Mode Live dan memformat jam WIB serta hitung mundur", async () => {
    expect(LIVE_POLLING_INTERVAL_MS).toBe(60_000);
    expect(formatWibTimeHhMmSs("2026-12-07T06:00:05.000Z")).toBe("13:00:05 WIB");

    const baseInc = makeIncident();
    let callCount = 0;
    const calledUrls: string[] = [];

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      callCount += 1;
      calledUrls.push(typeof input === "string" ? input : input.toString());
      const nowIso = new Date(Date.now()).toISOString();
      return new Response(JSON.stringify(makePayload(nowIso, [baseInc])), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const controller = createLiveIncidentPollingController({
      mode: "live",
      modeHydrated: true,
      pathname: "/",
      fetchFn: mockFetch,
      getVisibilityState: () => "visible",
      subscribeVisibility: () => () => {},
    });

    controller.start();
    await vi.advanceTimersByTimeAsync(0);

    expect(callCount).toBe(1);
    expect(calledUrls[0]).toBe(LIVE_INCIDENTS_POLL_URL);
    expect(controller.getState().lastUpdatedWib).toBe("13:00:00 WIB");
    expect(controller.getState().secondsUntilNextRefresh).toBe(60);

    // Maju 59 detik -> belum memanggil siklus ke-2, hitung mundur 1 dtk
    await vi.advanceTimersByTimeAsync(59_000);
    expect(callCount).toBe(1);
    expect(controller.getState().secondsUntilNextRefresh).toBe(1);

    // Maju 1 detik lagi (tepat 60.000 ms) -> siklus ke-2 terpanggil otomatis
    await vi.advanceTimersByTimeAsync(1_000);
    expect(callCount).toBe(2);
    expect(calledUrls[1]).toBe(LIVE_INCIDENTS_POLL_URL);
    expect(controller.getState().lastUpdatedWib).toBe("13:01:00 WIB");

    // Maju 60.000 ms lagi -> siklus ke-3 terpanggil otomatis
    await vi.advanceTimersByTimeAsync(60_000);
    expect(callCount).toBe(3);
    expect(controller.getState().lastUpdatedWib).toBe("13:02:00 WIB");

    controller.destroy();
  });

  it("berhenti total pada Mode Simulasi, rute /tur, sebelum modeHydrated, dan saat tab tersembunyi (visibilityState === 'hidden')", async () => {
    let visibility: DocumentVisibilityState = "visible";
    let visibilityListener: (() => void) | null = null;
    const baseInc = makeIncident();

    const mockFetch = vi.fn(async () => {
      const nowIso = new Date(Date.now()).toISOString();
      return new Response(JSON.stringify(makePayload(nowIso, [baseInc])), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    // 1. Mode Simulasi sejak awal -> 0 panggilan jaringan bahkan setelah 5 menit
    const simController = createLiveIncidentPollingController({
      mode: "simulation",
      modeHydrated: true,
      pathname: "/",
      fetchFn: mockFetch,
      getVisibilityState: () => "visible",
      subscribeVisibility: () => () => {},
    });
    simController.start();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(mockFetch).toHaveBeenCalledTimes(0);
    expect(simController.getState().isPausedByMode).toBe(true);
    simController.destroy();

    // 2. Rute /tur meskipun mode === 'live' -> 0 panggilan jaringan
    expect(
      isLivePollingActive({
        mode: "live",
        modeHydrated: true,
        pathname: "/tur/14",
        autoRefreshEnabled: true,
        visibilityState: "visible",
      })
    ).toBe(false);

    const tourController = createLiveIncidentPollingController({
      mode: "live",
      modeHydrated: true,
      pathname: "/tur",
      fetchFn: mockFetch,
      getVisibilityState: () => "visible",
      subscribeVisibility: () => () => {},
    });
    tourController.start();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(mockFetch).toHaveBeenCalledTimes(0);
    tourController.destroy();

    // 3. Mode Live -> tab disembunyikan ('hidden') -> berhenti total -> kembali 'visible' setelah >= 60 dtk -> langsung refresh
    const liveController = createLiveIncidentPollingController({
      mode: "live",
      modeHydrated: true,
      pathname: "/",
      fetchFn: mockFetch,
      getVisibilityState: () => visibility,
      subscribeVisibility: (cb) => {
        visibilityListener = cb;
        return () => {
          visibilityListener = null;
        };
      },
    });
    liveController.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Sembunyikan tab
    visibility = "hidden";
    visibilityListener?.();
    expect(liveController.getState().isPausedByVisibility).toBe(true);

    // Maju 3 menit saat tab tersembunyi -> 0 panggilan tambahan
    await vi.advanceTimersByTimeAsync(180_000);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Kembali visible (usia data >= 60 detik) -> langsung 1 kali refresh otomatis!
    visibility = "visible";
    visibilityListener?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(liveController.getState().isPausedByVisibility).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    // Beralih dari Live ke Mode Simulasi -> polling berhenti total & payload dibersihkan
    liveController.updateConfig({ mode: "simulation" });
    expect(liveController.getState().payload).toBeNull();
    expect(liveController.getState().isPausedByMode).toBe(true);
    await vi.advanceTimersByTimeAsync(240_000);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    liveController.destroy();
  });

  it("mendukung manual refresh (?force=1), jeda auto-refresh, deteksi newIncidentIds AKTIF_TERKONFIRMASI saja, dan silent merge drawer tanpa menutupnya", async () => {
    const inc1 = makeIncident({ id: "live_banjir_1" });
    const inc2Active = makeIncident({
      id: "live_gempa_2",
      title: "Gempa M5.6 — Bantul",
      hazard: "gempa",
      sourceType: "BMKG",
      trustTier: "TIER_1_OTORITAS",
      lifecycleStatus: "AKTIF_TERKONFIRMASI",
    });
    const inc3Tier3 = makeIncident({
      id: "live_osint_3",
      title: "Sinyal Awal Angin Kencang",
      sourceType: "OSINT",
      trustTier: "TIER_3_PERLU_VERIFIKASI",
      verificationStatus: "PERLU_VERIFIKASI",
      lifecycleStatus: "PERLU_VERIFIKASI",
      impactVerified: false,
      affected: 0,
      displaced: 0,
    });

    let cycle = 0;
    const calledUrls: string[] = [];
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      cycle += 1;
      calledUrls.push(typeof input === "string" ? input : input.toString());
      const nowIso = new Date(Date.now()).toISOString();
      if (cycle === 1) {
        return new Response(JSON.stringify(makePayload(nowIso, [inc1], [])), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      const inc1Updated = {
        ...inc1,
        corroboratingSources: [
          ...(inc1.corroboratingSources ?? []),
          {
            sourceName: "CNN Indonesia",
            sourceType: "BERITA" as const,
            title: "Luapan Kali Code Meluas",
            publishedAt: nowIso,
            authority: "MEDIA" as const,
          },
        ],
      };
      return new Response(
        JSON.stringify(
          makePayload(nowIso, [inc1Updated, inc2Active, inc3Tier3], [inc2Active.id])
        ),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    });

    const controller = createLiveIncidentPollingController({
      mode: "live",
      modeHydrated: true,
      pathname: "/",
      fetchFn: mockFetch,
      getVisibilityState: () => "visible",
      subscribeVisibility: () => () => {},
    });

    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getState().newIncidentIds).toEqual([]);

    // Jeda auto-refresh -> maju 120 dtk -> tidak memanggil otomatis
    controller.setAutoRefreshEnabled(false);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Panggil manual refreshNow() -> menembak ?includeAudit=1&force=1
    await controller.refreshNow();
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(calledUrls[1]).toBe(LIVE_INCIDENTS_FORCE_URL);

    // Hanya inc2Active (AKTIF_TERKONFIRMASI) yang masuk newIncidentIds (Tier 3 diabaikan)
    expect(controller.getState().newIncidentIds).toEqual([inc2Active.id]);
    expect(controller.getState().newIncidents.map((i) => i.id)).toEqual([inc2Active.id]);

    // Silent merge ke Command Drawer: insiden terpilih diperbarui di tempat (2 corroboratingSources)
    const mergedSelected = mergeSelectedIncidentSilently(
      inc1,
      controller.getState().payload?.incidents ?? []
    );
    expect(mergedSelected?.id).toBe(inc1.id);
    expect(mergedSelected?.corroboratingSources).toHaveLength(2);

    // Jika ID terpilih sementara tidak ada di siklus baru, drawer tetap dipertahankan (tidak null)
    const preserved = mergeSelectedIncidentSilently(
      makeIncident({ id: "still_reading" }),
      controller.getState().payload?.incidents ?? []
    );
    expect(preserved?.id).toBe("still_reading");

    // Dismiss notifikasi kejadian baru
    controller.dismissNewIncidents();
    expect(controller.getState().newIncidentIds).toEqual([]);

    controller.destroy();
  });

  it("hook React useLiveIncidentPolling aman dirender pada SSR tanpa error", () => {
    function Probe() {
      const polling = useLiveIncidentPolling({
        mode: "simulation",
        modeHydrated: true,
        pathname: "/",
      });
      return React.createElement(
        "div",
        { "data-paused": String(polling.isPausedByMode) },
        polling.autoRefreshEnabled ? "ON" : "JEDA"
      );
    }

    const html = renderToStaticMarkup(React.createElement(Probe));
    expect(html).toContain('data-paused="true"');
    expect(html).toContain("ON");
  });

  it("menahan fetch saat modeHydrated=false dan menunggu sisa waktu bila tab kembali visible sebelum 60 detik", async () => {
    let visibility: DocumentVisibilityState = "visible";
    let visibilityListener: (() => void) | null = null;
    const baseInc = makeIncident();

    const mockFetch = vi.fn(async () => {
      const nowIso = new Date(Date.now()).toISOString();
      return new Response(JSON.stringify(makePayload(nowIso, [baseInc])), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    // 1. Belum terhidrasi -> 0 panggilan meskipun mode default 'live'
    const controller = createLiveIncidentPollingController({
      mode: "live",
      modeHydrated: false,
      pathname: "/",
      fetchFn: mockFetch,
      getVisibilityState: () => visibility,
      subscribeVisibility: (cb) => {
        visibilityListener = cb;
        return () => {
          visibilityListener = null;
        };
      },
    });
    controller.start();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(mockFetch).toHaveBeenCalledTimes(0);

    // 2. Terhidrasi di Mode Live -> fetch awal berjalan
    controller.updateConfig({ mode: "live", modeHydrated: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // 3. Setelah 10 detik, tab disembunyikan; 10 detik kemudian (total 20 dtk) kembali visible
    await vi.advanceTimersByTimeAsync(10_000);
    visibility = "hidden";
    visibilityListener?.();
    await vi.advanceTimersByTimeAsync(10_000);
    visibility = "visible";
    visibilityListener?.();
    await vi.advanceTimersByTimeAsync(0);

    // Usia data baru 20 detik (< 60 detik) -> TIDAK langsung fetch ganda!
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Tunggu 39 detik (total 59 detik) -> masih 1
    await vi.advanceTimersByTimeAsync(39_000);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Tunggu 1 detik lagi (genap 60 detik dari fetch awal) -> fetch ke-2!
    await vi.advanceTimersByTimeAsync(1_000);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    controller.destroy();
  });
});
