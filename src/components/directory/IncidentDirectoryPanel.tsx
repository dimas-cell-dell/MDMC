"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Filter,
  FlaskConical,
  MapPin,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { useAppMode } from "@/contexts/AppModeContext";
import { NewsFeedbackControl } from "@/components/news/NewsFeedbackControl";
import { LiveImpactHeadline } from "@/components/impact/LiveImpactHeadline";
import type { NewsFeedbackSubmitResult } from "@/components/news/NewsFeedbackDialog";
import {
  DIRECTORY_12_HAZARDS,
  DIRECTORY_38_PROVINCES,
  buildIncidentsCsv,
  computeDirectoryKpis,
  filterAndSortDirectoryIncidents,
  paginateItems,
  resolveDirectoryGroundCheckBucket,
  type DirectoryGroundCheckFilter,
  type DirectorySortKey,
} from "@/lib/live/directoryHelpers";
import {
  HAZARD_LABELS_ID,
  SEVERITY_BADGE_MAP,
  formatIncidentTimeShort,
  getLifecycleVisualMeta,
  getTrustTierVisualMeta,
  isUnverifiedTier3,
} from "@/lib/radar/commandHelpers";
import type {
  HazardType,
  IncidentRecord,
  LifecycleStatus,
  LivePeriodFilter,
  TrustTier,
} from "@/lib/types/incident";

const PERIOD_OPTIONS: ReadonlyArray<{ key: LivePeriodFilter; label: string }> = [
  { key: "LIVE", label: "LIVE" },
  { key: "6H", label: "6J" },
  { key: "24H", label: "24J" },
  { key: "7D", label: "7H" },
  { key: "30D", label: "30H" },
];

const PAGE_SIZE = 12;

export interface IncidentDirectoryPanelProps {
  initialIncidents?: IncidentRecord[];
}

function groundCheckChipMeta(
  bucket: ReturnType<typeof resolveDirectoryGroundCheckBucket>
): { label: string; className: string } {
  switch (bucket) {
    case "CONFIRMED":
      return {
        label: "Terkonfirmasi",
        className: "border border-emerald-300 bg-emerald-50 text-emerald-950",
      };
    case "ASSIGNED":
      return {
        label: "Relawan Ditugaskan",
        className: "border border-sky-300 bg-sky-50 text-sky-950",
      };
    case "SAFE":
      return {
        label: "Terkonfirmasi Aman",
        className: "border border-teal-300 bg-teal-50 text-teal-950",
      };
    default:
      return {
        label: "Perlu Ground Check",
        className: "border border-amber-400 bg-amber-50 text-amber-950",
      };
  }
}

export function IncidentDirectoryPanel({
  initialIncidents,
}: IncidentDirectoryPanelProps) {
  const { mode: appMode, isLive, modeHydrated, setMode } = useAppMode();

  const [period, setPeriod] = useState<LivePeriodFilter>("LIVE");
  const [incidents, setIncidents] = useState<IncidentRecord[]>(
    initialIncidents ?? []
  );
  const [loading, setLoading] = useState<boolean>(!initialIncidents);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<
    "online" | "partial" | "offline"
  >("online");
  const [csvFeedback, setCsvFeedback] = useState<string | null>(null);
  const [newsFeedbackNotice, setNewsFeedbackNotice] = useState<string | null>(null);

  // N20-3: umpan balik "Bukan bencana alam" — penolakan langsung menyingkirkan baris dari daftar.
  const handleNewsFeedbackSubmitted = useCallback(
    (incidentId: string, incidentTitle: string, result: NewsFeedbackSubmitResult) => {
      if (result.lifecycleStatus === "DITOLAK_NON_KEJADIAN") {
        setIncidents((prev) => prev.filter((item) => item.id !== incidentId));
        setNewsFeedbackNotice(
          `Umpan balik tersimpan: "${incidentTitle}" ditandai bukan bencana alam dan disembunyikan dari daftar & peta Live (catatan internal MDMC; Status Resmi tidak berubah).`
        );
      } else {
        setNewsFeedbackNotice(
          `Umpan balik tersimpan: "${incidentTitle}" dikonfirmasi sudah benar sebagai kejadian bencana alam.`
        );
      }
    },
    []
  );

  // Filter multi-dimensi
  const [query, setQuery] = useState<string>("");
  const [province, setProvince] = useState<string>("ALL");
  const [hazard, setHazard] = useState<"ALL" | HazardType>("ALL");
  const [trustTier, setTrustTier] = useState<"ALL" | TrustTier>("ALL");
  const [lifecycle, setLifecycle] = useState<"ALL" | LifecycleStatus>("ALL");
  const [groundCheck, setGroundCheck] =
    useState<DirectoryGroundCheckFilter>("ALL");
  const [sortBy, setSortBy] = useState<DirectorySortKey>("latest");
  const [page, setPage] = useState<number>(1);

  const loadIncidents = useCallback(
    async (force = false) => {
      if (!modeHydrated) return;
      if (force) setRefreshing(true);
      else setLoading(true);
      try {
        if (isLive) {
          const url = `/api/v1/live/incidents?period=${encodeURIComponent(
            period
          )}${force ? "&force=1" : ""}`;
          const res = await fetch(url, { cache: "no-store" });
          if (res.ok) {
            const body = (await res.json()) as {
              ok: boolean;
              incidents?: IncidentRecord[];
              fetchedAt?: string;
              connectionStatus?: "online" | "partial" | "offline";
            };
            if (body.ok && Array.isArray(body.incidents)) {
              setIncidents(body.incidents);
              setFetchedAt(body.fetchedAt ?? null);
              setConnectionStatus(body.connectionStatus ?? "online");
            }
          }
        } else {
          // Isolasi mutlak: Mode Simulasi HANYA membaca /api/v1/sim/incidents (0 request Live)
          const res = await fetch("/api/v1/sim/incidents", { cache: "no-store" });
          if (res.ok) {
            const body = (await res.json()) as {
              ok: boolean;
              incidents?: IncidentRecord[];
              worldTime?: string;
            };
            if (body.ok && Array.isArray(body.incidents)) {
              setIncidents(body.incidents);
              setFetchedAt(body.worldTime ?? null);
              setConnectionStatus("offline");
            }
          }
        }
      } catch {
        setConnectionStatus("offline");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isLive, modeHydrated, period]
  );

  useEffect(() => {
    if (initialIncidents) return;
    if (!modeHydrated) return;
    void loadIncidents(false);
  }, [initialIncidents, modeHydrated, loadIncidents]);

  // Reset halaman ke 1 saat filter atau mode berubah
  useEffect(() => {
    setPage(1);
  }, [query, province, hazard, trustTier, lifecycle, groundCheck, sortBy, period, appMode]);

  const kpis = useMemo(() => computeDirectoryKpis(incidents), [incidents]);

  const filtered = useMemo(
    () =>
      filterAndSortDirectoryIncidents(incidents, {
        query,
        province,
        hazard,
        trustTier,
        lifecycle,
        groundCheck,
        sortBy,
      }),
    [incidents, query, province, hazard, trustTier, lifecycle, groundCheck, sortBy]
  );

  const paged = useMemo(
    () => paginateItems(filtered, page, PAGE_SIZE),
    [filtered, page]
  );

  const hasActiveFilters =
    query.trim().length > 0 ||
    province !== "ALL" ||
    hazard !== "ALL" ||
    trustTier !== "ALL" ||
    lifecycle !== "ALL" ||
    groundCheck !== "ALL" ||
    sortBy !== "latest";

  const handleResetFilters = () => {
    setQuery("");
    setProvince("ALL");
    setHazard("ALL");
    setTrustTier("ALL");
    setLifecycle("ALL");
    setGroundCheck("ALL");
    setSortBy("latest");
    setPage(1);
  };

  const handleExportCsv = () => {
    const csvContent = "\uFEFF" + buildIncidentsCsv(filtered);
    try {
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `mdis-direktori-kejadian-${isLive ? period.toLowerCase() : "simulasi"}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setCsvFeedback(
        `Berhasil mengekspor ${filtered.length} kejadian ke berkas CSV.`
      );
      window.setTimeout(() => setCsvFeedback(null), 4000);
    } catch {
      setCsvFeedback("Gagal memicu unduhan CSV pada browser ini.");
    }
  };

  return (
    <div
      data-testid="incident-directory-page"
      className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6"
    >
      {/* Header & Status Mode */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                  isLive
                    ? "border border-emerald-300 bg-emerald-50 text-emerald-900"
                    : "border border-amber-400 bg-amber-100 text-amber-950"
                }`}
              >
                {isLive ? (
                  <>
                    <Radio className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                    DIREKTORI LIVE &amp; ARSIP PERSISTEN
                  </>
                ) : (
                  <>
                    <FlaskConical className="h-3 w-3 text-amber-800" aria-hidden="true" />
                    MODE SIMULASI · DATA FIKTIF
                  </>
                )}
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-700">
                Pemisahan Mutlak: Status Resmi Pemerintah ≠ Internal MDMC (usulan)
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-slate-950">
              Direktori Kejadian Bencana Indonesia &amp; DIY
            </h1>
            <p className="max-w-3xl text-xs text-slate-600 leading-relaxed">
              Telusuri seluruh kejadian aktif, antrean konfirmasi lapangan (<em>Ground Check</em>),
              pemantauan lanjutan, dan arsip persisten hingga 30 hari dari BMKG, BNPB Geoportal,
              PVMBG/MAGMA, Darwin VAAC, USGS, GDACS, ReliefWeb, media kredibel, serta relawan MDMC.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isLive && (
              <button
                type="button"
                data-testid="directory-switch-live-btn"
                onClick={() => setMode("live")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 transition"
              >
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                Beralih ke Mode Live
              </button>
            )}
            <button
              type="button"
              data-testid="directory-refresh-btn"
              onClick={() => void loadIncidents(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50 transition"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Segarkan
            </button>
            <button
              type="button"
              data-testid="directory-export-csv"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 transition"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Ekspor CSV ({filtered.length})
            </button>
          </div>
        </div>

        {/* Period Bar (Mode Live) + Info Sinkronisasi */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          {isLive ? (
            <div
              role="group"
              aria-label="Filter Periode Arsip Kejadian"
              className="flex flex-wrap items-center gap-1.5"
            >
              <span className="text-[11px] font-bold text-slate-600 mr-1">
                Periode Arsip:
              </span>
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  data-testid={`directory-period-${opt.key}`}
                  aria-pressed={period === opt.key}
                  onClick={() => setPeriod(opt.key)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                    period === opt.key
                      ? "border-emerald-700 bg-emerald-700 text-white shadow-xs"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-xs font-semibold text-amber-900">
              Menampilkan katalog 12 bencana fiktif Mode Simulasi (data Live dinonaktifkan).
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
            {fetchedAt && (
              <span className="inline-flex items-center gap-1 font-mono">
                <Clock className="h-3 w-3" aria-hidden="true" />
                Diperbarui: {formatIncidentTimeShort(fetchedAt)}
              </span>
            )}
            <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
              Status Feed:{" "}
              {connectionStatus === "online"
                ? "Daring"
                : connectionStatus === "partial"
                  ? "Parsial / Cache"
                  : "Luring / Arsip Lokal"}
            </span>
          </div>
        </div>

        {csvFeedback && (
          <div
            data-testid="directory-csv-feedback"
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950"
          >
            {csvFeedback}
          </div>
        )}

        <div role="status" aria-live="polite">
          {newsFeedbackNotice && (
            <div
              data-testid="directory-news-feedback-notice"
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950"
            >
              {newsFeedbackNotice}
            </div>
          )}
        </div>
      </section>

      {/* 4 Kartu KPI */}
      <section
        data-testid="directory-kpi-grid"
        aria-label="Ringkasan KPI Direktori Bencana"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div
          data-testid="kpi-active-incidents"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Kejadian Aktif</span>
            <ShieldAlert className="h-4 w-4 text-rose-600" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-3xl font-black text-slate-950">
            {kpis.activeCount.toLocaleString("id-ID")}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Siklus hidup <span className="font-semibold">AKTIF_TERKONFIRMASI</span>
          </div>
        </div>

        <div
          data-testid="kpi-awas-siaga"
          className="rounded-2xl border border-orange-200 bg-orange-50/40 p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-orange-950">
            <span>Status Awas / Siaga</span>
            <AlertTriangle className="h-4 w-4 text-orange-600" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-3xl font-black text-orange-950">
            {kpis.awasSiagaCount.toLocaleString("id-ID")}
          </div>
          <div className="mt-1 text-[11px] text-orange-900">
            <strong>Internal MDMC (usulan)</strong> · terverifikasi (bukan Tier 3 mentah)
          </div>
        </div>

        <div
          data-testid="kpi-awaiting-ground-check"
          className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-amber-950">
            <span>Menunggu Ground Check</span>
            <UserCheck className="h-4 w-4 text-amber-700" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-3xl font-black text-amber-950">
            {kpis.awaitingGroundCheckCount.toLocaleString("id-ID")}
          </div>
          <div className="mt-1 text-[11px] text-amber-900">
            Peringatan dini / sinyal awal perlu verifikasi relawan TRC
          </div>
        </div>

        <div
          data-testid="kpi-confirmed"
          className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-950">
            <span>Terkonfirmasi Lapangan / Otoritas</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-3xl font-black text-emerald-950">
            {kpis.confirmedCount.toLocaleString("id-ID")}
          </div>
          <div className="mt-1 text-[11px] text-emerald-900">
            Tervalidasi otoritas resmi, fusi media kredibel, atau TRC MDMC
          </div>
        </div>
      </section>

      {/* Filter Multi-Dimensi & Pencarian */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
            <Filter className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Pencarian &amp; Filter Multi-Dimensi</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span data-testid="directory-result-count" className="font-semibold">
              Menampilkan {filtered.length} dari {incidents.length} kejadian
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                data-testid="directory-reset-filters"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset Filter
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-4">
          {/* Pencarian kata kunci */}
          <div className="lg:col-span-2">
            <label
              htmlFor="directory-search-input"
              className="mb-1 block text-[10.5px] font-bold text-slate-600"
            >
              Cari Kejadian, Wilayah, atau Sumber
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="directory-search-input"
                data-testid="directory-search-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Mis. banjir, Bantul, Demak, BMKG, Merapi..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>

          {/* 38 Provinsi */}
          <div>
            <label
              htmlFor="directory-filter-province"
              className="mb-1 block text-[10.5px] font-bold text-slate-600"
            >
              Provinsi (38 Provinsi)
            </label>
            <select
              id="directory-filter-province"
              data-testid="directory-filter-province"
              value={province}
              onChange={(e) => setProvince(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="ALL">Semua Provinsi (38)</option>
              {DIRECTORY_38_PROVINCES.map((prov) => (
                <option key={prov} value={prov}>
                  {prov}
                </option>
              ))}
            </select>
          </div>

          {/* 12 Jenis Bahaya */}
          <div>
            <label
              htmlFor="directory-filter-hazard"
              className="mb-1 block text-[10.5px] font-bold text-slate-600"
            >
              Jenis Bahaya (12 Bencana)
            </label>
            <select
              id="directory-filter-hazard"
              data-testid="directory-filter-hazard"
              value={hazard}
              onChange={(e) => setHazard(e.target.value as "ALL" | HazardType)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="ALL">Semua Jenis Bahaya (12)</option>
              {DIRECTORY_12_HAZARDS.map((h) => (
                <option key={h} value={h}>
                  {HAZARD_LABELS_ID[h]}
                </option>
              ))}
            </select>
          </div>

          {/* Trust Tier */}
          <div>
            <label
              htmlFor="directory-filter-tier"
              className="mb-1 block text-[10.5px] font-bold text-slate-600"
            >
              Tingkat Kepercayaan (Trust Tier)
            </label>
            <select
              id="directory-filter-tier"
              data-testid="directory-filter-tier"
              value={trustTier}
              onChange={(e) => setTrustTier(e.target.value as "ALL" | TrustTier)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="ALL">Semua Trust Tier</option>
              <option value="TIER_1_OTORITAS">Tier 1 — Otoritas Resmi</option>
              <option value="TIER_2_TERKONFIRMASI">
                Tier 2 — Terkonfirmasi Multi-Media / Koordinator
              </option>
              <option value="TIER_3_PERLU_VERIFIKASI">
                Tier 3 — Sinyal Awal (Perlu Verifikasi)
              </option>
            </select>
          </div>

          {/* Siklus Hidup */}
          <div>
            <label
              htmlFor="directory-filter-lifecycle"
              className="mb-1 block text-[10.5px] font-bold text-slate-600"
            >
              Status Siklus Hidup
            </label>
            <select
              id="directory-filter-lifecycle"
              data-testid="directory-filter-lifecycle"
              value={lifecycle}
              onChange={(e) =>
                setLifecycle(e.target.value as "ALL" | LifecycleStatus)
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="ALL">Semua Status Siklus Hidup</option>
              <option value="AKTIF_TERKONFIRMASI">Aktif Terkonfirmasi</option>
              <option value="PERLU_VERIFIKASI">Perlu Verifikasi</option>
              <option value="PEMANTAUAN_LANJUTAN">Pemantauan Lanjutan</option>
              <option value="SELESAI_ARSIP">Selesai / Arsip</option>
            </select>
          </div>

          {/* Ground Check */}
          <div>
            <label
              htmlFor="directory-filter-groundcheck"
              className="mb-1 block text-[10.5px] font-bold text-slate-600"
            >
              Status Ground Check
            </label>
            <select
              id="directory-filter-groundcheck"
              data-testid="directory-filter-groundcheck"
              value={groundCheck}
              onChange={(e) =>
                setGroundCheck(e.target.value as DirectoryGroundCheckFilter)
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="ALL">Semua Status Ground Check</option>
              <option value="NEEDS_CHECK">Menunggu Ground Check</option>
              <option value="ASSIGNED">Relawan Ditugaskan</option>
              <option value="CONFIRMED">Terkonfirmasi</option>
              <option value="SAFE">Terkonfirmasi Aman</option>
            </select>
          </div>

          {/* Sorting */}
          <div>
            <label
              htmlFor="directory-sort-select"
              className="mb-1 block text-[10.5px] font-bold text-slate-600"
            >
              Urutkan Berdasarkan
            </label>
            <select
              id="directory-sort-select"
              data-testid="directory-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as DirectorySortKey)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="latest">Terbaru (Waktu Kejadian)</option>
              <option value="impact">Dampak Terbesar (Terdampak / Rumah)</option>
              <option value="severity">Severitas Tertinggi (Awas → Waspada)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Tabel Responsif Kejadian */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading ? (
          <div
            data-testid="directory-loading"
            className="p-8 text-center text-xs font-medium text-slate-500"
          >
            Memuat direktori kejadian bencana &amp; arsip persisten...
          </div>
        ) : paged.items.length === 0 ? (
          <div
            data-testid="directory-empty-state"
            className="p-8 text-center space-y-2"
          >
            <p className="text-sm font-bold text-slate-800">
              Tidak ada kejadian yang cocok dengan filter aktif.
            </p>
            <p className="text-xs text-slate-500">
              Coba ubah periode arsip (mis. 7H / 30H) atau reset filter pencarian.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-2 inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Tampilkan Semua Kejadian
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              data-testid="directory-incidents-table"
              className="w-full text-left text-xs"
            >
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700">
                <tr>
                  <th className="px-4 py-3">Kejadian, Lokasi &amp; Waktu (WIB)</th>
                  <th className="px-3 py-3 bg-blue-50/70 text-blue-950">
                    Status Resmi Pemerintah
                  </th>
                  <th className="px-3 py-3">
                    Tingkat Siaga{" "}
                    <span className="block text-[9.5px] font-semibold text-amber-800">
                      Internal MDMC (usulan)
                    </span>
                  </th>
                  <th className="px-3 py-3">Dampak &amp; Ground Check</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.items.map((inc) => {
                  const unverified = isUnverifiedTier3(inc);
                  const sevMeta = SEVERITY_BADGE_MAP[inc.severity];
                  const tierMeta = getTrustTierVisualMeta(inc.trustTier);
                  const lcMeta = getLifecycleVisualMeta(inc.lifecycleStatus);
                  const gcBucket = resolveDirectoryGroundCheckBucket(inc);
                  const gcChip = groundCheckChipMeta(gcBucket);

                  return (
                    <tr
                      key={inc.id}
                      data-testid={`directory-row-${inc.id}`}
                      className="align-top hover:bg-slate-50/80 transition"
                    >
                      {/* Kolom 1: Kejadian & Wilayah */}
                      <td className="px-4 py-3 max-w-[360px]">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {HAZARD_LABELS_ID[inc.hazard] ?? inc.hazard}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold ${tierMeta.badgeClassName}`}
                          >
                            {tierMeta.shortLabel}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold ${lcMeta.badgeClassName}`}
                          >
                            {lcMeta.label}
                          </span>
                        </div>

                        <Link
                          href={`/kejadian/${encodeURIComponent(inc.id)}`}
                          className="font-extrabold text-slate-950 hover:text-emerald-800 hover:underline leading-snug block"
                        >
                          {inc.title}
                        </Link>

                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3 text-slate-400" aria-hidden="true" />
                            {inc.kabupatenNames.join(", ")} ·{" "}
                            {inc.provinceName ?? "Indonesia"}
                          </span>
                          <span className="font-mono text-[10.5px] text-slate-500">
                            {formatIncidentTimeShort(inc.occurredAt)}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-slate-500">
                          Sumber: <strong>{inc.sourceName}</strong>
                        </div>
                      </td>

                      {/* Kolom 2: Status Resmi Pemerintah (Terpisah Mutlak) */}
                      <td
                        data-testid={`row-official-status-${inc.id}`}
                        className="px-3 py-3 bg-blue-50/35 max-w-[240px]"
                      >
                        <div className="text-[10px] font-bold uppercase tracking-wide text-blue-900 mb-0.5">
                          Status Resmi
                        </div>
                        <p className="text-[11px] font-semibold text-slate-900 leading-snug">
                          {inc.officialStatus ??
                            "Kosong (menunggu penetapan resmi)"}
                        </p>
                      </td>

                      {/* Kolom 3: Tingkat Siaga Internal MDMC (usulan) */}
                      <td className="px-3 py-3 whitespace-nowrap">
                        {unverified ? (
                          <span className="inline-flex rounded border border-dashed border-amber-400 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                            Belum diverifikasi (Tier 3)
                          </span>
                        ) : (
                          <div className="space-y-1">
                            <span
                              className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold ${sevMeta.className}`}
                            >
                              {sevMeta.label}
                            </span>
                            <div className="text-[9.5px] font-bold text-slate-600">
                              Internal MDMC (usulan)
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Kolom 4: Dampak & Ground Check */}
                      <td className="px-3 py-3 space-y-1.5">
                        <span
                          className={`inline-flex rounded px-2 py-0.5 text-[10px] font-bold ${gcChip.className}`}
                        >
                          {gcChip.label}
                        </span>
                        {inc.mode === "live" ? (
                          <LiveImpactHeadline incident={inc} />
                        ) : unverified ? (
                          <div className="text-[10.5px] text-slate-500">
                            Estimasi dampak dikunci hingga terkonfirmasi
                          </div>
                        ) : (
                          <div className="space-y-0.5 text-[11px] text-slate-700 font-mono">
                            <div>
                              Terdampak:{" "}
                              <strong>
                                {inc.affected.toLocaleString("id-ID")}
                              </strong>{" "}
                              jiwa
                            </div>
                            {inc.displaced > 0 && (
                              <div>
                                Pengungsi:{" "}
                                <strong>
                                  {inc.displaced.toLocaleString("id-ID")}
                                </strong>{" "}
                                jiwa
                              </div>
                            )}
                            {typeof inc.submergedHouses === "number" &&
                              inc.submergedHouses > 0 && (
                                <div className="text-[10.5px] text-sky-900">
                                  Rumah terendam:{" "}
                                  <strong>
                                    {inc.submergedHouses.toLocaleString("id-ID")}
                                  </strong>
                                  {typeof inc.waterLevelCm === "number"
                                    ? ` · Air ${inc.waterLevelCm} cm`
                                    : ""}
                                </div>
                              )}
                          </div>
                        )}
                      </td>

                      {/* Kolom 5: Aksi */}
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="flex flex-col items-end gap-1.5">
                          <Link
                            href={`/kejadian/${encodeURIComponent(inc.id)}`}
                            data-testid={`btn-view-timeline-${inc.id}`}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 transition"
                          >
                            <span>Lihat Kronologi</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </Link>
                          <Link
                            href={`/?focusIncident=${encodeURIComponent(inc.id)}`}
                            data-testid={`btn-focus-map-${inc.id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:bg-slate-100 transition"
                          >
                            <MapPin className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                            <span>Pusatkan di Peta</span>
                          </Link>
                          <NewsFeedbackControl
                            incident={inc}
                            testId={`btn-news-feedback-${inc.id}`}
                            onSubmitted={(result) =>
                              handleNewsFeedbackSubmitted(inc.id, inc.title, result)
                            }
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Paginasi */}
        {paged.totalItems > 0 && (
          <div
            data-testid="directory-pagination"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700"
          >
            <div>
              Menampilkan{" "}
              <strong>
                {paged.startIndex + 1}–{paged.endIndex}
              </strong>{" "}
              dari <strong>{paged.totalItems}</strong> kejadian · Halaman{" "}
              <strong>{paged.page}</strong> / {paged.totalPages}
            </div>
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                data-testid="directory-page-prev"
                disabled={paged.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Sebelumnya
              </button>
              <button
                type="button"
                data-testid="directory-page-next"
                disabled={paged.page >= paged.totalPages}
                onClick={() => setPage((p) => Math.min(paged.totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-40"
              >
                Berikutnya
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
