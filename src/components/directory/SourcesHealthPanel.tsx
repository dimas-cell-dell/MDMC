"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Database,
  ExternalLink,
  PauseCircle,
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
import { OfficialImportPanel } from "@/components/directory/OfficialImportPanel";
import { FilterReviewPanel } from "@/components/news/FilterReviewPanel";
import { StorageBanner } from "@/components/StorageBanner";
import { useOptionalMdis } from "@/components/shell/MdisProvider";
import { ROLE_MAP, isValidRoleId } from "@/lib/auth/roles";
import type { LiveSourceHealthStatus } from "@/lib/live/singleFlight";
import {
  SOURCE_ALERT_TITLES,
  SOURCE_MONITOR_CONFIG,
  type SourceMonitorEntry,
  type SourceMonitorReport,
} from "@/lib/live/sourceMonitor";
import { LIVE_SOURCE_CATEGORIES, summarizeRegistry } from "@/lib/live/sourceRegistry";
import { formatIncidentTimeShort } from "@/lib/radar/commandHelpers";

type SourceMonitorPayload = SourceMonitorReport & { canResume: boolean };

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
  /** N20-5: kesehatan & mutu per sumber; `null`/hilang bila DB pemantau tidak terbaca (halaman tetap berfungsi). */
  monitor?: SourceMonitorPayload | null;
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

type SourcesTab = "sumber" | "tinjauan" | "impor";
const TINJAUAN_HASH = "#tinjauan-filter";
const IMPOR_HASH = "#impor-laporan-resmi";

/** Tanpa `MdisProvider` (render statis pada tes) peran tidak diketahui: permintaan jalan tanpa header peran. */
const plainFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => fetch(input, init);

const PRECISION_PERCENT = Math.round(SOURCE_MONITOR_CONFIG.precisionThreshold * 100);

/** Jabatan peran untuk tampilan (id internal → nama jabatan); id tak dikenal ditampilkan apa adanya. */
function roleLabel(roleId: string): string {
  return isValidRoleId(roleId) ? ROLE_MAP[roleId].jabatan : roleId;
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/**
 * Status terakhir yang DIKETAHUI untuk sumber yang tidak punya snapshot pada proses server ini (luring / server
 * baru dimulai): kembali ke keadaan tersimpan di DB, bukan sekadar "offline".
 */
function lastKnownFor(entry: SourceMonitorEntry | undefined): { label: string } | null {
  if (!entry || entry.statusOrigin !== "tersimpan" || entry.status === null) return null;
  return { label: getSourceStatusBadgeMeta(entry.status).label };
}

const SOURCES_TABS: ReadonlyArray<{ key: SourcesTab; label: string }> = [
  { key: "sumber", label: "Kesehatan Sumber" },
  { key: "tinjauan", label: "Tinjauan Filter" },
  { key: "impor", label: "Impor Laporan Resmi" },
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
  const [monitor, setMonitor] = useState<SourceMonitorPayload | null>(null);
  const [resumingId, setResumingId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{ ok: boolean; text: string } | null>(null);
  // Header peran (`x-mdis-role`) dibutuhkan agar server menentukan `canResume`; tanpa provider = fetch biasa.
  const apiFetch = useOptionalMdis()?.apiFetch ?? plainFetch;

  // Tautan langsung ke tab ("/sumber-data#tinjauan-filter"); dibaca setelah mount agar SSR tetap stabil.
  useEffect(() => {
    if (window.location.hash === TINJAUAN_HASH) setActiveTab("tinjauan");
    else if (window.location.hash === IMPOR_HASH) setActiveTab("impor");
  }, []);

  const selectTab = useCallback((tab: SourcesTab) => {
    setActiveTab(tab);
    const nextHash = tab === "tinjauan" ? TINJAUAN_HASH : tab === "impor" ? IMPOR_HASH : "";
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${nextHash}`);
  }, []);

  const loadSources = useCallback(async (forceRefresh = false) => {
    setRefreshing(true);
    try {
      const url = forceRefresh
        ? "/api/v1/live/sources?refresh=1"
        : "/api/v1/live/sources";
      const res = await apiFetch(url, { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as SourcesApiPayload;
        if (body.ok && Array.isArray(body.sources)) {
          setSources(body.sources);
          setFetchedAt(body.fetchedAt);
          setConnectionStatus(body.connectionStatus);
          setMonitor(body.monitor ?? null);
          if (body.policies) setPolicies(body.policies);
        }
      }
    } catch {
      setConnectionStatus("offline");
    } finally {
      setRefreshing(false);
    }
  }, [apiFetch]);

  const resumeSource = useCallback(
    async (sourceId: string, sourceName: string) => {
      if (resumingId) return;
      setResumingId(sourceId);
      setActionBanner(null);
      try {
        const res = await apiFetch(`/api/v1/live/sources/${encodeURIComponent(sourceId)}/resume`, { method: "POST" });
        const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
        if (res.ok && body?.ok) {
          setActionBanner({
            ok: true,
            text: `${sourceName} diaktifkan kembali dan akan diambil pada siklus Live berikutnya. Tindakan tercatat di audit log.`,
          });
          await loadSources(false);
        } else {
          setActionBanner({
            ok: false,
            text: body?.error ?? `Pengaktifan kembali ditolak server (HTTP ${res.status}).`,
          });
        }
      } catch {
        setActionBanner({ ok: false, text: "Gagal menghubungi server saat mengaktifkan kembali sumber." });
      } finally {
        setResumingId(null);
      }
    },
    [apiFetch, loadSources, resumingId]
  );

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
      {/* N21-1: spanduk jujur bila riwayat operasional tidak dijamin persisten (tidak tampil bila persisten). */}
      <StorageBanner testId="sources-storage-banner" />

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
              const at = SOURCES_TABS.findIndex((t) => t.key === tab.key);
              const step = ev.key === "ArrowRight" ? 1 : -1;
              const other = SOURCES_TABS[(at + step + SOURCES_TABS.length) % SOURCES_TABS.length];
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

      {activeTab === "impor" && (
        <div
          role="tabpanel"
          id="sources-panel-impor"
          aria-labelledby="sources-tab-impor"
          data-testid="sources-panel-impor"
        >
          <OfficialImportPanel />
        </div>
      )}

      <div
        role="tabpanel"
        id="sources-panel-sumber"
        aria-labelledby="sources-tab-sumber"
        hidden={activeTab !== "sumber"}
        className="space-y-6"
      >
      {/* N20-5: peringatan otomatis pemantau sumber (banner + audit log di server). Wilayah `status` agar pembaca layar mengumumkan perubahan. */}
      <section
        data-testid="sources-alert-banner"
        role="status"
        aria-live="polite"
        aria-label="Peringatan pemantau sumber data"
        className="space-y-2"
      >
        {monitor && monitor.alerts.length > 0 && (
          <div className="rounded-2xl border border-amber-400 bg-amber-50 p-4 text-amber-950 shadow-xs">
            <div className="flex items-center gap-2 text-sm font-black">
              <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden="true" />
              Peringatan Pemantau Sumber ({monitor.alerts.length})
            </div>
            <ul className="mt-2 space-y-1.5">
              {monitor.alerts.map((alert) => (
                <li
                  key={`${alert.sourceId}-${alert.code}`}
                  data-testid={`source-alert-${alert.sourceId}-${alert.code}`}
                  className="flex flex-wrap items-start gap-2 break-words text-[11.5px] leading-snug"
                >
                  <span className="rounded border border-amber-500 bg-white px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-amber-950">
                    {SOURCE_ALERT_TITLES[alert.code]}
                  </span>
                  <span className="min-w-0 flex-1">{alert.message}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[10.5px] leading-snug text-amber-900">
              Peringatan ini informatif bagi pengelola dan dicatat di audit log. Peringatan tidak mengubah Status Resmi
              BMKG/PVMBG/BNPB/BPBD maupun Tingkat Siaga atau Kelas Respons Internal MDMC (usulan).
            </p>
          </div>
        )}
        {monitor && monitor.alerts.length === 0 && (
          <div
            data-testid="sources-alert-none"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-[11.5px] font-semibold text-emerald-950"
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Tidak ada peringatan pemantau sumber yang aktif.
          </div>
        )}
        {actionBanner && (
          <div
            data-testid="sources-action-banner"
            className={`rounded-xl border px-3.5 py-2 text-[11.5px] font-semibold ${
              actionBanner.ok
                ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                : "border-red-300 bg-red-50 text-red-900"
            }`}
          >
            {actionBanner.text}
          </div>
        )}
      </section>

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
                <th className="px-3 py-2.5">Butir {SOURCE_MONITOR_CONFIG.windowDays} Hari</th>
                <th className="px-3 py-2.5">Presisi (Umpan Balik Manusia)</th>
                <th className="px-3 py-2.5">Peringatan &amp; Jeda</th>
                <th className="px-3 py-2.5">Kebijakan Cache</th>
                <th className="px-4 py-2.5 text-right">Endpoint</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSources.map((src) => {
                const badge = getSourceStatusBadgeMeta(src.status);
                const entry = monitor?.sources[src.key];
                const known = lastKnownFor(entry);
                // Tanpa sukses di proses ini (luring/server baru), tampilkan sukses terakhir yang tersimpan.
                const lastSuccessAt = src.lastSuccessAt ?? entry?.lastSuccessAt ?? null;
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
                      {known && (
                        <div
                          data-testid={`source-last-known-${src.key}`}
                          className="mt-1 max-w-[200px] whitespace-normal text-[10.5px] leading-snug text-slate-600"
                        >
                          Terakhir diketahui (tersimpan): <strong>{known.label}</strong>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap font-mono text-[11px] text-slate-700">
                      <div data-testid={`source-last-success-${src.key}`}>
                        Sukses:{" "}
                        {lastSuccessAt ? formatIncidentTimeShort(lastSuccessAt) : "Belum tercatat"}
                        {lastSuccessAt && !src.lastSuccessAt && (
                          <span className="font-sans text-[10px] text-slate-500"> (tersimpan)</span>
                        )}
                      </div>
                      {src.nextRetryAt && (
                        <div className="text-amber-800 text-[10.5px]">
                          Retry: {formatIncidentTimeShort(src.nextRetryAt)}
                        </div>
                      )}
                      {entry?.newestItemAt && (
                        <div
                          data-testid={`source-newest-item-${src.key}`}
                          className="font-sans text-[10.5px] text-slate-600"
                        >
                          Butir terbaru: {formatIncidentTimeShort(entry.newestItemAt)}
                        </div>
                      )}
                    </td>
                    <td
                      data-testid={`source-window-${src.key}`}
                      className="px-3 py-3 text-[11px] leading-snug text-slate-700"
                    >
                      {!entry ? (
                        <span className="text-slate-500">—</span>
                      ) : entry.kind === "adaptor" ? (
                        <span className="text-slate-500">Bukan feed berita (tanpa hitungan butir)</span>
                      ) : entry.window.fetched === 0 ? (
                        <span className="text-slate-500">Belum ada butir tercatat</span>
                      ) : (
                        <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 whitespace-nowrap">
                          <dt className="text-slate-500">Diambil</dt>
                          <dd className="font-mono font-bold text-slate-900">{entry.window.fetched}</dd>
                          <dt className="text-slate-500">Lolos</dt>
                          <dd className="font-mono font-bold text-emerald-800">{entry.window.passed}</dd>
                          <dt className="text-slate-500">Ditolak</dt>
                          <dd className="font-mono font-bold text-slate-900">{entry.window.rejected}</dd>
                          <dt className="text-slate-500">Dibuang awal</dt>
                          <dd className="font-mono font-bold text-slate-900">{entry.window.filteredEarly}</dd>
                        </dl>
                      )}
                    </td>
                    <td
                      data-testid={`source-precision-${src.key}`}
                      className="px-3 py-3 text-[11px] leading-snug text-slate-700"
                    >
                      {!entry || entry.kind === "adaptor" ? (
                        <span className="text-slate-500">—</span>
                      ) : entry.precision.value === null ? (
                        <span className="text-slate-500">Belum ada penilaian manusia</span>
                      ) : (
                        <div className="space-y-0.5">
                          <div
                            className={`font-mono text-sm font-black ${
                              entry.precision.belowThreshold ? "text-red-800" : "text-slate-900"
                            }`}
                          >
                            {formatPercent(entry.precision.value)}
                          </div>
                          <div className="text-[10.5px] text-slate-600">
                            {entry.precision.correct} benar · {entry.precision.wrong} salah dari {entry.precision.judged}{" "}
                            insiden dinilai
                          </div>
                          {entry.precision.belowThreshold ? (
                            <div className="text-[10.5px] font-bold text-red-800">
                              Di bawah ambang {PRECISION_PERCENT}%
                            </div>
                          ) : (
                            entry.precision.judged < entry.precision.minJudged && (
                              <div className="text-[10.5px] text-slate-500">
                                Sampel kecil (peringatan berlaku mulai {entry.precision.minJudged} penilaian)
                              </div>
                            )
                          )}
                        </div>
                      )}
                    </td>
                    <td
                      data-testid={`source-alerts-${src.key}`}
                      className="px-3 py-3 text-[11px] leading-snug"
                    >
                      {!entry ? (
                        <span className="text-slate-500">—</span>
                      ) : (
                        <div className="space-y-1.5">
                          {entry.paused.paused && (
                            <div
                              data-testid={`source-paused-${src.key}`}
                              className="max-w-[240px] space-y-1.5 rounded-lg border border-red-300 bg-red-50 p-2 text-red-950"
                            >
                              <div className="flex items-center gap-1 text-[10.5px] font-extrabold uppercase tracking-wide">
                                <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                Dijeda otomatis
                              </div>
                              {entry.paused.reason && (
                                <div className="break-words text-[10.5px] leading-snug">{entry.paused.reason}</div>
                              )}
                              {monitor?.canResume ? (
                                <button
                                  type="button"
                                  data-testid={`source-resume-${src.key}`}
                                  disabled={resumingId !== null}
                                  onClick={() => void resumeSource(src.key, src.name)}
                                  className="inline-flex min-h-[44px] items-center rounded-lg bg-slate-900 px-3 py-2 text-[11px] font-bold text-white hover:bg-slate-800 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                                >
                                  {resumingId === src.key ? "Mengaktifkan…" : "Aktifkan kembali"}
                                </button>
                              ) : (
                                <div
                                  data-testid={`source-resume-note-${src.key}`}
                                  className="text-[10.5px] leading-snug text-red-900"
                                >
                                  Hanya Administrator MDMC PP yang dapat mengaktifkan kembali sumber ini.
                                </div>
                              )}
                            </div>
                          )}
                          {entry.alerts
                            .filter((alert) => alert.code !== "DIJEDA_OTOMATIS")
                            .map((alert) => (
                              <div
                                key={alert.code}
                                data-testid={`source-alert-chip-${src.key}-${alert.code}`}
                                className="inline-flex max-w-[240px] items-start gap-1 rounded border border-amber-400 bg-amber-50 px-1.5 py-1 text-[10.5px] font-bold text-amber-950"
                              >
                                <AlertTriangle className="mt-px h-3 w-3 shrink-0 text-amber-700" aria-hidden="true" />
                                {SOURCE_ALERT_TITLES[alert.code]}
                              </div>
                            ))}
                          {!entry.paused.paused && entry.alerts.length === 0 && (
                            <span className="text-slate-500">—</span>
                          )}
                          {entry.paused.resumedAt && !entry.paused.paused && (
                            <div className="text-[10px] text-slate-500">
                              Diaktifkan kembali {formatIncidentTimeShort(entry.paused.resumedAt)}
                              {entry.paused.resumedByRole ? ` oleh ${roleLabel(entry.paused.resumedByRole)}` : ""}
                            </div>
                          )}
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

        {/* N20-5: cara membaca kolom pemantau — ambang dibaca dari konfigurasi, bukan diketik ulang */}
        <div
          data-testid="sources-monitor-legend"
          className="rounded-xl border border-slate-200 bg-white p-3.5 text-[11px] leading-relaxed text-slate-700 space-y-1.5"
        >
          <div className="font-extrabold text-slate-900">Cara membaca kolom pemantau</div>
          <p>
            <strong>Butir {SOURCE_MONITOR_CONFIG.windowDays} hari</strong>: butir feed yang pertama terlihat dalam{" "}
            {SOURCE_MONITOR_CONFIG.windowDays} hari terakhir (tanpa hitung ganda). <em>Lolos</em> = melewati seluruh
            saringan; <em>Ditolak</em> = ditolak saringan relevansi/lokasi/kamus; <em>Dibuang awal</em> = prasaring kosakata
            bahaya, usang, atau judul kembar.
          </p>
          <p>
            <strong>Presisi</strong> = insiden yang dinilai manusia &quot;sudah benar&quot; dibagi seluruh insiden yang dinilai
            ({SOURCE_MONITOR_CONFIG.precisionWindowDays} hari terakhir, lewat tombol umpan balik pada berita). Peringatan
            presisi baru berlaku bila ada minimal {SOURCE_MONITOR_CONFIG.precisionMinJudged} penilaian dan hasilnya di bawah{" "}
            {PRECISION_PERCENT}%.
          </p>
          <p>
            <strong>Peringatan otomatis</strong> (banner di atas dan audit log): umpan aktif tetapi butir terbarunya lebih
            tua dari ambang sumber (bawaan {SOURCE_MONITOR_CONFIG.defaultQuietHours} jam; sumber yang memang jarang terbit
            memiliki ambang lebih panjang), atau sumber gagal diambil {SOURCE_MONITOR_CONFIG.fetchDeadHours} jam atau lebih
            sementara sumber lain berfungsi. Saat jaringan lokal mati, tidak ada peringatan per sumber.
          </p>
          <p>
            <strong>Jeda otomatis</strong>: sumber feed yang gagal {SOURCE_MONITOR_CONFIG.autoPauseMinFailures} kali berturut-turut
            selama minimal {SOURCE_MONITOR_CONFIG.autoPauseMinDeadHours} jam (sementara sumber lain berfungsi) tidak diambil lagi
            sampai diaktifkan kembali oleh Administrator MDMC PP. Adaptor otoritas (BMKG, BNPB, PVMBG, USGS, GDACS, ReliefWeb,
            Darwin VAAC) tidak pernah dijeda otomatis.
          </p>
          <p>
            Saat luring atau server baru dimulai, kolom status dan sukses terakhir menampilkan keadaan terakhir yang tersimpan
            (ditandai &quot;tersimpan&quot;).
          </p>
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
                    <span
                      data-testid={`source-na-badge-${src.key}`}
                      className="mt-1 inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-700"
                    >
                      <Ban className="h-3 w-3" aria-hidden="true" />
                      Tidak tersedia
                    </span>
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
