"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Ban,
  CheckCircle2,
  Clock,
  Database,
  ExternalLink,
  RefreshCw,
  Server,
  ShieldCheck,
  Timer,
  WifiOff,
} from "lucide-react";
import {
  LIVE_SOURCE_GROUP_LABELS,
  getSourceStatusBadgeMeta,
  listUnavailableSources,
  mergeLiveSourceHealthEntries,
  summarizeSourceHealth,
  type LiveSourceCategory,
  type LiveSourceHealthViewItem,
} from "@/lib/live/sourceCatalog";
import { FilterReviewPanel } from "@/components/news/FilterReviewPanel";
import type { LiveSourceHealthStatus } from "@/lib/live/singleFlight";
import { LIVE_SOURCE_CATEGORIES, summarizeRegistry } from "@/lib/live/sourceRegistry";
import { formatIncidentTimeShort } from "@/lib/radar/commandHelpers";

interface SourcesApiPayload {
  ok: boolean;
  fetchedAt: string;
  connectionStatus: "online" | "partial" | "offline";
  summary: {
    total: number;
    ok: number;
    cached304: number;
    backoff: number;
    offline: number;
  };
  sources: LiveSourceHealthViewItem[];
  policies: {
    singleFlight: boolean;
    conditionalEtag304: boolean;
    refreshTtlSec: number;
    forceCooldownSec: number;
    backoffScheduleSec: number[];
    timeoutMs: number;
  };
  governanceStatement: string;
}

export interface SourcesHealthPanelProps {
  initialSources?: LiveSourceHealthViewItem[];
}

// N20-4: kategori dan jumlah sumber dibaca dari registri sumber tunggal (bukan daftar manual).
const CATEGORY_OPTIONS: ReadonlyArray<"ALL" | LiveSourceCategory> = ["ALL", ...LIVE_SOURCE_CATEGORIES];
const REGISTRY_SUMMARY = summarizeRegistry();
const UNAVAILABLE_SOURCES = listUnavailableSources();

const STATUS_OPTIONS: ReadonlyArray<{
  key: "ALL" | LiveSourceHealthStatus;
  label: string;
}> = [
  { key: "ALL", label: "Semua Status" },
  { key: "ok", label: "OK (Aktif)" },
  { key: "cached_304", label: "Cached 304" },
  { key: "backoff", label: "Backoff" },
  { key: "offline", label: "Offline / Siaga Luring" },
];

type SourcesTab = "sumber" | "tinjauan";
const TINJAUAN_HASH = "#tinjauan-filter";

const SOURCES_TABS: ReadonlyArray<{ key: SourcesTab; label: string }> = [
  { key: "sumber", label: "Kesehatan Sumber" },
  { key: "tinjauan", label: "Tinjauan Filter" },
];

export function SourcesHealthPanel({
  initialSources,
}: SourcesHealthPanelProps) {
  const defaultList = useMemo(
    () => initialSources ?? mergeLiveSourceHealthEntries({}),
    [initialSources]
  );

  const [sources, setSources] =
    useState<LiveSourceHealthViewItem[]>(defaultList);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<
    "online" | "partial" | "offline"
  >("offline");
  const [policies, setPolicies] = useState<SourcesApiPayload["policies"]>({
    singleFlight: true,
    conditionalEtag304: true,
    refreshTtlSec: 60,
    forceCooldownSec: 15,
    backoffScheduleSec: [120, 300, 600],
    timeoutMs: 6000,
  });
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [categoryFilter, setCategoryFilter] = useState<
    "ALL" | LiveSourceCategory
  >("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | LiveSourceHealthStatus
  >("ALL");
  const [activeTab, setActiveTab] = useState<SourcesTab>("sumber");

  // Tautan langsung ke tab ("/sumber-data#tinjauan-filter"); dibaca setelah mount agar SSR tetap stabil.
  useEffect(() => {
    if (window.location.hash === TINJAUAN_HASH) setActiveTab("tinjauan");
  }, []);

  const selectTab = useCallback((tab: SourcesTab) => {
    setActiveTab(tab);
    const nextHash = tab === "tinjauan" ? TINJAUAN_HASH : "";
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${nextHash}`);
  }, []);

  const loadSources = useCallback(async (forceRefresh = false) => {
    setRefreshing(true);
    try {
      const url = forceRefresh
        ? "/api/v1/live/sources?refresh=1"
        : "/api/v1/live/sources";
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as SourcesApiPayload;
        if (body.ok && Array.isArray(body.sources)) {
          setSources(body.sources);
          setFetchedAt(body.fetchedAt);
          setConnectionStatus(body.connectionStatus);
          if (body.policies) setPolicies(body.policies);
        }
      }
    } catch {
      setConnectionStatus("offline");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (initialSources) return;
    void loadSources(false);
  }, [initialSources, loadSources]);

  const summary = useMemo(() => summarizeSourceHealth(sources), [sources]);

  const filteredSources = useMemo(
    () =>
      sources.filter((s) => {
        if (categoryFilter !== "ALL" && s.category !== categoryFilter) {
          return false;
        }
        if (statusFilter !== "ALL" && s.status !== statusFilter) {
          return false;
        }
        return true;
      }),
    [sources, categoryFilter, statusFilter]
  );

  return (
    <div
      data-testid="sources-health-page"
      className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6"
    >
      {/* Header & Pernyataan Tata Kelola */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-950">
                <Activity className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                TRANSPARANSI &amp; KESEHATAN FEED REAL-TIME ({summary.total} SUMBER)
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-700">
                Single-Flight · Conditional ETag 304 · Per-Source Backoff
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-slate-950">
              Dashboard Kesehatan Sumber Data MDIS
            </h1>
            <p className="max-w-3xl text-xs text-slate-600 leading-relaxed">
              Pantau status real-time seluruh {summary.total} feed eksternal yang menopang Mode Live
              MDIS langsung dari mesin <code>singleFlight.ts</code> — meliputi otoritas resmi
              Indonesia (BMKG, BNPB, PVMBG), otoritas internasional (Darwin VAAC, USGS, GDACS,
              ReliefWeb), kualitas udara ISPU Open-Meteo, serta {REGISTRY_SUMMARY.feedAktif} feed berita dan siaran pers
              (media lokal &amp; nasional, BPBD DIY/kabupaten, dan kanal Persyarikatan).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="sources-refresh-btn"
              onClick={() => void loadSources(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-emerald-400 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Uji &amp; Segarkan Feed
            </button>
            <Link
              href="/kejadian"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
            >
              Direktori Bencana
            </Link>
          </div>
        </div>

        {/* Pernyataan Tegas Pemisahan Status Resmi Pemerintah vs Internal MDMC */}
        <div
          data-testid="sources-governance-banner"
          className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-blue-950 flex flex-wrap items-start gap-2.5"
        >
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-blue-700"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <div className="font-extrabold">
              Prinsip Tata Kelola Mutlak MDMC: Pemisahan Status Resmi Pemerintah vs. Internal MDMC (usulan)
            </div>
            <p className="text-[11.5px] leading-relaxed text-slate-800">
              Data resmi dari BMKG, PVMBG/MAGMA, BNPB/BPBD, Darwin VAAC, USGS, dan GDACS hanya
              mengisi kolom <strong>Status Resmi</strong>. Tingkat Siaga MDMC dan Kelas Respons
              (C/B/A) selalu berlabel <strong>Internal MDMC (usulan)</strong> dan tidak pernah
              disalin ke kolom status resmi maupun sebaliknya.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            Status Agregat Koneksi:{" "}
            <strong className="uppercase text-slate-800">{connectionStatus}</strong>
          </span>
          {fetchedAt && (
            <span className="inline-flex items-center gap-1 font-mono">
              <Clock className="h-3 w-3" aria-hidden="true" />
              Pemindaian terakhir: {formatIncidentTimeShort(fetchedAt)}
            </span>
          )}
        </div>
      </section>

      {/* Tab: Kesehatan Sumber | Tinjauan Filter (N20-3) */}
      <div
        role="tablist"
        aria-label="Bagian Sumber Data"
        className="flex flex-wrap gap-2"
      >
        {SOURCES_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`sources-tab-${tab.key}`}
            data-testid={`sources-tab-${tab.key}`}
            aria-selected={activeTab === tab.key}
            aria-controls={`sources-panel-${tab.key}`}
            tabIndex={activeTab === tab.key ? 0 : -1}
            onClick={() => selectTab(tab.key)}
            onKeyDown={(ev) => {
              if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
              ev.preventDefault();
              const other = SOURCES_TABS.find((t) => t.key !== tab.key);
              if (other) {
                selectTab(other.key);
                document.getElementById(`sources-tab-${other.key}`)?.focus();
              }
            }}
            className={`inline-flex min-h-[44px] items-center rounded-lg border px-4 py-2 text-xs font-extrabold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${
              activeTab === tab.key
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "tinjauan" && (
        <div
          role="tabpanel"
          id="sources-panel-tinjauan"
          aria-labelledby="sources-tab-tinjauan"
          data-testid="sources-panel-tinjauan"
        >
          <FilterReviewPanel />
        </div>
      )}

      <div
        role="tabpanel"
        id="sources-panel-sumber"
        aria-labelledby="sources-tab-sumber"
        hidden={activeTab !== "sumber"}
        className="space-y-6"
      >
      {/* 4 Kartu Ringkasan Status */}
      <section
        data-testid="sources-summary-grid"
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
      >
        <div
          data-testid="sources-count-ok"
          className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
            <span>OK (Aktif 200)</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-3xl font-black text-emerald-900">
            {summary.ok}
          </div>
          <div className="mt-1 text-[11px] text-emerald-800">
            Feed merespons segar dalam &lt; 6 detik
          </div>
        </div>

        <div
          data-testid="sources-count-cached304"
          className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-bold text-sky-950">
            <span>Cached 304 (ETag)</span>
            <Server className="h-4 w-4 text-sky-600" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-3xl font-black text-sky-900">
            {summary.cached304}
          </div>
          <div className="mt-1 text-[11px] text-sky-800">
            Hemat bandwidth via Conditional GET 304
          </div>
        </div>

        <div
          data-testid="sources-count-backoff"
          className="rounded-2xl border border-amber-300 bg-amber-50/60 p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-bold text-amber-950">
            <span>Backoff (Terisolasi)</span>
            <Timer className="h-4 w-4 text-amber-700" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-3xl font-black text-amber-900">
            {summary.backoff}
          </div>
          <div className="mt-1 text-[11px] text-amber-800">
            Menunggu jeda 120s → 300s → 600s tanpa ganggu feed lain
          </div>
        </div>

        <div
          data-testid="sources-count-offline"
          className="rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-bold text-slate-800">
            <span>Offline / Siaga Luring</span>
            <WifiOff className="h-4 w-4 text-slate-500" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-3xl font-black text-slate-900">
            {summary.offline}
          </div>
          <div className="mt-1 text-[11px] text-slate-600">
            Jatuh aman ke cache / katalog lokal (0 HTTP 500)
          </div>
        </div>
      </section>

      {/* Kebijakan Single-Flight / ETag / Backoff */}
      <section
        data-testid="sources-policy-card"
        className="rounded-2xl border border-slate-200 bg-slate-950 p-5 text-white shadow-xs"
      >
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-emerald-300 mb-3">
          <Database className="h-4 w-4" aria-hidden="true" />
          Kebijakan Ketahanan &amp; Efisiensi Jaringan (Single-Flight + Conditional ETag)
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="font-bold text-white">Single-Flight Lock</div>
            <p className="mt-1 text-[11px] text-slate-300">
              Permintaan paralel ke API Live berbagi 1 siklus eksekusi tunggal agar tidak membanjiri server BMKG/BNPB.
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="font-bold text-white">Conditional HTTP ETag / 304</div>
            <p className="mt-1 text-[11px] text-slate-300">
              Mengirim <code>If-None-Match</code> &amp; <code>If-Modified-Since</code>; bila <code>304</code>, cache dipertahankan tanpa parse ulang.
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="font-bold text-white">
              TTL {policies.refreshTtlSec} dtk · Cooldown {policies.forceCooldownSec} dtk
            </div>
            <p className="mt-1 text-[11px] text-slate-300">
              Silent polling berjalan tiap {policies.refreshTtlSec} detik khusus Mode Live; tombol Segarkan diproteksi cooldown {policies.forceCooldownSec} detik.
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="font-bold text-white">
              Backoff {policies.backoffScheduleSec.join("s → ")}s
            </div>
            <p className="mt-1 text-[11px] text-slate-300">
              HTTP 429/5xx atau timeout &gt; {policies.timeoutMs / 1000} detik diisolasi per-sumber dan otomatis pulih saat kembali normal.
            </p>
          </div>
        </div>
      </section>

      {/* Filter & Tabel Feed Real-Time (daftar dari registri sumber tunggal) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_OPTIONS.map((cat) => (
              <button
                key={cat}
                type="button"
                data-testid={`sources-cat-${cat === "ALL" ? "all" : cat.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                aria-pressed={categoryFilter === cat}
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                  categoryFilter === cat
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {cat === "ALL" ? `Semua Kategori (${sources.length})` : cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="sources-status-filter"
              className="text-[11px] font-bold text-slate-600"
            >
              Status:
            </label>
            <select
              id="sources-status-filter"
              data-testid="sources-status-filter"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "ALL" | LiveSourceHealthStatus)
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table
            data-testid="sources-health-table"
            className="w-full text-left text-xs"
          >
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700">
              <tr>
                <th className="px-4 py-2.5">Sumber Data &amp; Penyedia</th>
                <th className="px-3 py-2.5">Kategori &amp; Tier</th>
                <th className="px-3 py-2.5">Status Kesehatan</th>
                <th className="px-3 py-2.5">Sukses Terakhir / Coba Ulang</th>
                <th className="px-3 py-2.5">Kebijakan Cache</th>
                <th className="px-4 py-2.5 text-right">Endpoint</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSources.map((src) => {
                const badge = getSourceStatusBadgeMeta(src.status);
                return (
                  <tr
                    key={src.key}
                    data-testid={`source-row-${src.key}`}
                    className="align-top hover:bg-slate-50/80"
                  >
                    <td className="px-4 py-3 max-w-[340px]">
                      <div className="font-extrabold text-slate-950">
                        {src.name}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-600">
                        {src.provider} · <code className="text-[10px]">{src.key}</code>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                        {src.description}
                      </p>
                      {src.attribution && (
                        <p
                          data-testid={`source-attribution-${src.key}`}
                          className="mt-0.5 text-[10.5px] leading-snug text-slate-500"
                        >
                          {src.attribution}
                          {src.verifiedAt ? ` Diverifikasi ${src.verifiedAt}; tanpa API key.` : ""}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-800">
                        {src.category}
                      </div>
                      <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                        {src.trustTierLabel}
                      </span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        data-testid={`source-status-${src.key}`}
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${badge.className}`}
                      >
                        <span className={`h-2 w-2 rounded-full ${badge.dotClass}`} />
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap font-mono text-[11px] text-slate-700">
                      <div>
                        Sukses:{" "}
                        {src.lastSuccessAt
                          ? formatIncidentTimeShort(src.lastSuccessAt)
                          : "Belum tercatat"}
                      </div>
                      {src.nextRetryAt && (
                        <div className="text-amber-800 text-[10.5px]">
                          Retry: {formatIncidentTimeShort(src.nextRetryAt)}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-[11px] text-slate-600">
                      {src.refreshCadence}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {src.endpointUrl ? (
                        <a
                          href={src.endpointUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50"
                        >
                          Rujukan
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-[10.5px] text-slate-400">Internal</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Catatan Layer Peta & Sumber Internal Live DB */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-[11px] text-slate-700 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div>
            <strong className="text-slate-900">Radar Hujan HD:</strong> RainViewer API
            (tile 512px, TTL 5 menit) &amp; NASA GIBS IMERG (custom protocol{" "}
            <code>smooth-imerg://</code> LRU 120 tile, fallback PNG transparan luring).
          </div>
          <div>
            <strong className="text-slate-900">Basemap Bebas API Key:</strong> Esri
            World Imagery, Esri Dark Gray, OpenStreetMap Standard, Esri World Topo, &amp;
            vektor lokal DIY 100% luring (0 API key berbayar).
          </div>
          <div>
            <strong className="text-slate-900">Arsip &amp; Relawan Lokal DB:</strong>{" "}
            Tabel <code>live_incidents</code>, <code>live_incident_timeline</code>,{" "}
            <code>verification_assignments</code>, &amp; <code>osint_signals</code>{" "}
            terisolasi penuh dari tabel simulasi <code>world_events</code>.
          </div>
        </div>
      </section>

      {/* N20-4: Sumber yang diperiksa tetapi TIDAK tersedia — dicatat jujur, tidak dipaksakan, tidak ikut hitungan di atas */}
      <section
        data-testid="sources-unavailable-section"
        aria-labelledby="sources-unavailable-heading"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="sources-unavailable-heading"
            className="flex items-center gap-2 text-sm font-black text-slate-950"
          >
            <Ban className="h-4 w-4 text-slate-600" aria-hidden="true" />
            Sumber Tidak Tersedia ({UNAVAILABLE_SOURCES.length})
          </h2>
          <span
            data-testid="sources-registry-summary"
            className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-700"
          >
            Registri: {REGISTRY_SUMMARY.tersedia} tersedia ({REGISTRY_SUMMARY.adaptorKhusus} adaptor khusus +{" "}
            {REGISTRY_SUMMARY.feedAktif} feed) · {REGISTRY_SUMMARY.tidakTersedia} tidak tersedia
          </span>
        </div>
        <p className="max-w-4xl text-[11.5px] leading-relaxed text-slate-700">
          Kandidat berikut diperiksa dan terbukti tidak dapat dipakai (HTTP 403/404, koneksi gagal, tanpa feed RSS yang valid,
          atau izin belum terverifikasi). Sumber ini <strong>tidak diambil</strong>, tidak ikut hitungan kesehatan di atas, dan
          perlindungan bot situs tidak dielakkan. Kolom Rujukan memuat alamat yang diperiksa, bukan endpoint yang diambil.
        </p>
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table data-testid="sources-unavailable-table" className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700">
              <tr>
                <th className="px-4 py-2.5">Sumber</th>
                <th className="px-3 py-2.5">Kelompok</th>
                <th className="px-3 py-2.5">Alasan (hasil pemeriksaan)</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Diperiksa</th>
                <th className="px-4 py-2.5 text-right">Rujukan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {UNAVAILABLE_SOURCES.map((src) => (
                <tr
                  key={src.key}
                  data-testid={`source-unavailable-${src.key}`}
                  className="align-top hover:bg-slate-50/80"
                >
                  <td className="px-4 py-3 max-w-[260px]">
                    <div className="font-extrabold text-slate-950">{src.name}</div>
                    <div className="text-[11px] font-semibold text-slate-600">
                      {src.provider} · <code className="text-[10px]">{src.key}</code>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-[11px] text-slate-700">
                    <div className="font-semibold">{LIVE_SOURCE_GROUP_LABELS[src.group]}</div>
                    <div className="text-slate-500">{src.category}</div>
                  </td>
                  <td className="px-3 py-3 max-w-[460px] text-[11.5px] leading-snug text-slate-800">{src.reason}</td>
                  <td className="px-3 py-3 whitespace-nowrap font-mono text-[11px] text-slate-700">{src.verifiedAt}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <a
                      href={src.probedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                    >
                      Rujukan
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      </div>
    </div>
  );
}
