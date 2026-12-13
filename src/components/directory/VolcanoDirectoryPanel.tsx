"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Archive,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Flame,
  MapPin,
  Mountain,
  RefreshCw,
  Search,
  Wind,
} from "lucide-react";
import {
  PVMBG_CATALOG_RELEASE_DATE,
  PVMBG_VOLCANO_CATALOG,
  type PvmbgVolcanoEntry,
} from "@/lib/constants/volcanoes";
import type { DarwinVaacAdvisoryRecord } from "@/lib/live/darwinVaacSource";
import {
  filterVolcanoCatalog,
  getVolcanoLevelBadgeMeta,
  sortVolcanoCatalogMerapiFirst,
  type VolcanoLevelFilter,
} from "@/lib/live/directoryHelpers";
import { formatIncidentTimeShort } from "@/lib/radar/commandHelpers";

export interface VolcanoDirectoryPanelProps {
  initialVolcanoes?: PvmbgVolcanoEntry[];
  initialAdvisories?: DarwinVaacAdvisoryRecord[];
}

export function VolcanoDirectoryPanel({
  initialVolcanoes,
  initialAdvisories,
}: VolcanoDirectoryPanelProps) {
  const defaultSorted = useMemo(
    () => sortVolcanoCatalogMerapiFirst(initialVolcanoes ?? PVMBG_VOLCANO_CATALOG),
    [initialVolcanoes]
  );

  const [volcanoes, setVolcanoes] = useState<PvmbgVolcanoEntry[]>(defaultSorted);
  const [vaacAdvisories, setVaacAdvisories] = useState<DarwinVaacAdvisoryRecord[]>(
    initialAdvisories ?? []
  );
  const [pvmbgStatus, setPvmbgStatus] = useState<"live" | "cached" | "offline">(
    "offline"
  );
  const [vaacStatus, setVaacStatus] = useState<"live" | "cached" | "offline">(
    "offline"
  );
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Filter direktori
  const [query, setQuery] = useState<string>("");
  const [levelFilter, setLevelFilter] = useState<VolcanoLevelFilter>("ELEVATED");
  const [provinceFilter, setProvinceFilter] = useState<string>("ALL");
  const [expandedIcaoIds, setExpandedIcaoIds] = useState<Record<string, boolean>>(
    {}
  );

  const loadVolcanoData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const res = await fetch("/api/v1/live/volcanoes", { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as {
          ok: boolean;
          pvmbgStatus?: "live" | "cached" | "offline";
          vaacStatus?: "live" | "cached" | "offline";
          volcanoes?: PvmbgVolcanoEntry[];
          vaacAdvisories?: DarwinVaacAdvisoryRecord[];
        };
        if (body.ok) {
          if (Array.isArray(body.volcanoes) && body.volcanoes.length > 0) {
            setVolcanoes(sortVolcanoCatalogMerapiFirst(body.volcanoes));
          }
          if (Array.isArray(body.vaacAdvisories)) {
            setVaacAdvisories(body.vaacAdvisories);
          }
          setPvmbgStatus(body.pvmbgStatus ?? "offline");
          setVaacStatus(body.vaacStatus ?? "offline");
        }
      }
    } catch {
      // Tetap gunakan katalog PVMBG lokal luring secara aman
      setPvmbgStatus("offline");
      setVaacStatus("offline");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (initialVolcanoes) return;
    void loadVolcanoData(false);
  }, [initialVolcanoes, loadVolcanoData]);

  const merapi = useMemo(
    () =>
      volcanoes.find((v) => v.id === "pvmbg_merapi") ??
      volcanoes[0] ??
      PVMBG_VOLCANO_CATALOG[0],
    [volcanoes]
  );

  const provinces = useMemo(() => {
    const set = new Set(volcanoes.map((v) => v.provinceName));
    return Array.from(set).sort((a, b) => a.localeCompare(b, "id-ID"));
  }, [volcanoes]);

  const levelCounts = useMemo(
    () => ({
      level4: volcanoes.filter((v) => v.levelNumber === 4).length,
      level3: volcanoes.filter((v) => v.levelNumber === 3).length,
      level2: volcanoes.filter((v) => v.levelNumber === 2).length,
      level1: volcanoes.filter((v) => v.levelNumber === 1).length,
    }),
    [volcanoes]
  );

  const filteredVolcanoes = useMemo(
    () =>
      filterVolcanoCatalog(volcanoes, {
        query,
        level: levelFilter,
        province: provinceFilter,
      }),
    [volcanoes, query, levelFilter, provinceFilter]
  );

  const toggleIcaoText = (id: string) => {
    setExpandedIcaoIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const merapiLevelMeta = getVolcanoLevelBadgeMeta(merapi.levelNumber);

  return (
    <div
      data-testid="volcano-directory-page"
      className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6"
    >
      {/* Header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-300 bg-blue-50 px-2.5 py-0.5 text-[11px] font-extrabold text-blue-950">
                <Mountain className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                STATUS RESMI PVMBG / MAGMA ESDM &amp; DARWIN VAAC
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-700">
                Anti-Timestamp Sintetis · Tanggal Rilis Jujur
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-slate-950">
              Direktori Gunung Api Aktif Indonesia &amp; Buletin Abu Vulkanik
            </h1>
            <p className="max-w-3xl text-xs text-slate-600 leading-relaxed">
              Pemantauan {volcanoes.length} gunung api aktif Indonesia dari PVMBG/MAGMA
              Kementerian ESDM (prioritas koridor Merapi DIY–Jateng) serta riwayat buletin
              sebaran abu vulkanik Darwin VAAC (ICAO). Status resmi PVMBG selalu dipisahkan
              dari kesiapsiagaan internal MDMC.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="volcano-refresh-btn"
              onClick={() => void loadVolcanoData(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Periksa Pembaruan Live
            </button>
            <Link
              href="/kebutuhan?hazard=erupsi"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Kalkulator Kebutuhan Erupsi
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-600">
          <span>
            Feed PVMBG/MAGMA:{" "}
            <strong className="uppercase">{pvmbgStatus}</strong>
          </span>
          <span>·</span>
          <span>
            Feed Darwin VAAC:{" "}
            <strong className="uppercase">{vaacStatus}</strong>
          </span>
          <span>·</span>
          <span>
            Tanggal rujukan katalog luring:{" "}
            <strong className="font-mono">
              {formatIncidentTimeShort(PVMBG_CATALOG_RELEASE_DATE)}
            </strong>
          </span>
        </div>
      </section>

      {/* Sorotan Utama: Gunung Merapi (DIY - Jawa Tengah) */}
      <section
        data-testid="volcano-merapi-spotlight"
        className="rounded-2xl border-2 border-orange-300 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 p-5 text-white shadow-md space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/20 border border-orange-400/50 px-2.5 py-0.5 text-[10.5px] font-extrabold text-orange-200">
                <Flame className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
                PRIORITAS PILOT DIY · KORIDOR MERAPI
              </span>
              <span
                className={`rounded px-2.5 py-0.5 text-xs font-black ${merapiLevelMeta.className}`}
              >
                {merapi.activityLevel}
              </span>
              <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10.5px] text-slate-200">
                Asal: {merapi.dataOrigin === "live_magma" ? "Live MAGMA" : "katalog_pvmbg"}
              </span>
            </div>
            <h2 className="text-2xl font-black text-white">
              {merapi.name} — DIY &amp; Jawa Tengah
            </h2>
            <p className="text-xs text-slate-300">
              Wilayah pengawasan: <strong>{merapi.kabupatenNames.join(", ")}</strong> ·
              Elevasi <strong className="font-mono">{merapi.elevationM.toLocaleString("id-ID")} mdpl</strong> ·
              Koordinat <span className="font-mono">{merapi.coordinates[1].toFixed(4)}, {merapi.coordinates[0].toFixed(4)}</span>
            </p>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <div className="rounded-xl border border-orange-400/40 bg-orange-500/15 px-4 py-2 text-right">
              <div className="text-[10px] font-bold uppercase tracking-wide text-orange-200">
                Radius Bahaya Kawah (PVMBG)
              </div>
              <div className="font-mono text-2xl font-black text-white">
                {merapi.dangerRadiusKm} km
              </div>
            </div>
            <span className="font-mono text-[10.5px] text-slate-400">
              Rilis: {formatIncidentTimeShort(merapi.releasedAt)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
          <div className="md:col-span-2 rounded-xl border border-white/15 bg-white/5 p-3.5 space-y-1">
            <div className="text-[10.5px] font-bold uppercase tracking-wide text-blue-300">
              Status Resmi PVMBG / BPPTKG &amp; Rekomendasi
            </div>
            <p className="font-semibold text-white">{merapi.officialStatus}</p>
            <p className="text-slate-300 leading-relaxed">{merapi.recommendation}</p>
          </div>
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 space-y-2 flex flex-col justify-between">
            <div>
              <div className="text-[10.5px] font-bold uppercase tracking-wide text-amber-300">
                Kesiapsiagaan Internal MDMC (usulan)
              </div>
              <p className="mt-1 text-[11px] text-amber-100 leading-relaxed">
                Pantau hujan puncak untuk ancaman lahar dingin Kali Gendol, Boyong,
                Krasak, dan siagakan Masker N95 serta jalur evakuasi Sleman.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link
                href="/"
                className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                <MapPin className="h-3 w-3" aria-hidden="true" />
                Peta Radar DIY
              </Link>
              <a
                href={merapi.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/20"
              >
                MAGMA ESDM
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Ringkasan Level Aktivitas & Filter */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <button
            type="button"
            data-testid="volcano-quick-level-4"
            onClick={() => setLevelFilter(levelFilter === "4" ? "ELEVATED" : "4")}
            className={`rounded-xl border p-3 text-left transition ${
              levelFilter === "4"
                ? "border-red-600 bg-red-50 ring-2 ring-red-500/30"
                : "border-red-200 bg-red-50/40 hover:bg-red-50"
            }`}
          >
            <div className="text-[11px] font-bold text-red-900">Level IV · Awas</div>
            <div className="mt-1 font-mono text-2xl font-black text-red-700">
              {levelCounts.level4}
            </div>
          </button>

          <button
            type="button"
            data-testid="volcano-quick-level-3"
            onClick={() => setLevelFilter(levelFilter === "3" ? "ELEVATED" : "3")}
            className={`rounded-xl border p-3 text-left transition ${
              levelFilter === "3"
                ? "border-orange-600 bg-orange-50 ring-2 ring-orange-500/30"
                : "border-orange-200 bg-orange-50/40 hover:bg-orange-50"
            }`}
          >
            <div className="text-[11px] font-bold text-orange-950">Level III · Siaga</div>
            <div className="mt-1 font-mono text-2xl font-black text-orange-700">
              {levelCounts.level3}
            </div>
          </button>

          <button
            type="button"
            data-testid="volcano-quick-level-2"
            onClick={() => setLevelFilter(levelFilter === "2" ? "ELEVATED" : "2")}
            className={`rounded-xl border p-3 text-left transition ${
              levelFilter === "2"
                ? "border-yellow-600 bg-yellow-50 ring-2 ring-yellow-500/30"
                : "border-yellow-300 bg-yellow-50/50 hover:bg-yellow-50"
            }`}
          >
            <div className="text-[11px] font-bold text-slate-900">Level II · Waspada</div>
            <div className="mt-1 font-mono text-2xl font-black text-amber-800">
              {levelCounts.level2}
            </div>
          </button>

          <button
            type="button"
            data-testid="volcano-quick-level-all"
            onClick={() => setLevelFilter(levelFilter === "ALL" ? "ELEVATED" : "ALL")}
            className={`rounded-xl border p-3 text-left transition ${
              levelFilter === "ALL"
                ? "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/30"
                : "border-slate-200 bg-slate-50 hover:bg-slate-100"
            }`}
          >
            <div className="text-[11px] font-bold text-slate-700">
              Total Katalog (Termasuk Level I: {levelCounts.level1})
            </div>
            <div className="mt-1 font-mono text-2xl font-black text-slate-950">
              {volcanoes.length}
            </div>
          </button>
        </div>

        {/* Kontrol Pencarian & Select Filter */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="md:col-span-2">
            <label
              htmlFor="volcano-search-input"
              className="mb-1 block text-[10.5px] font-bold text-slate-600"
            >
              Cari Gunung Api / Kabupaten / Provinsi
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="volcano-search-input"
                data-testid="volcano-search-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Mis. Merapi, Semeru, Lewotobi, Ibu, Marapi..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="volcano-level-filter"
              className="mb-1 block text-[10.5px] font-bold text-slate-600"
            >
              Filter Tingkat Aktivitas
            </label>
            <select
              id="volcano-level-filter"
              data-testid="volcano-level-filter"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as VolcanoLevelFilter)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
            >
              <option value="ELEVATED">Level II–IV (Waspada s.d. Awas)</option>
              <option value="ALL">Semua Level (I–IV · {volcanoes.length} gunung)</option>
              <option value="4">Level IV — Awas</option>
              <option value="3">Level III — Siaga</option>
              <option value="2">Level II — Waspada</option>
              <option value="1">Level I — Normal</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="volcano-province-filter"
              className="mb-1 block text-[10.5px] font-bold text-slate-600"
            >
              Provinsi
            </label>
            <select
              id="volcano-province-filter"
              data-testid="volcano-province-filter"
              value={provinceFilter}
              onChange={(e) => setProvinceFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
            >
              <option value="ALL">Semua Provinsi</option>
              {provinces.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Daftar Gunung Api */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table
            data-testid="volcano-catalog-table"
            className="w-full text-left text-xs"
          >
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700">
              <tr>
                <th className="px-4 py-2.5">Gunung Api &amp; Lokasi</th>
                <th className="px-3 py-2.5 bg-blue-50/70 text-blue-950">
                  Status Resmi PVMBG
                </th>
                <th className="px-3 py-2.5">Radius Bahaya</th>
                <th className="px-3 py-2.5">Rekomendasi Keselamatan</th>
                <th className="px-3 py-2.5">Asal Data &amp; Rilis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredVolcanoes.map((v) => {
                const badge = getVolcanoLevelBadgeMeta(v.levelNumber);
                return (
                  <tr
                    key={v.id}
                    data-testid={`volcano-row-${v.id}`}
                    className="align-top hover:bg-slate-50/80"
                  >
                    <td className="px-4 py-3">
                      <div className="font-extrabold text-slate-950">{v.name}</div>
                      <div className="text-[11px] text-slate-600">
                        {v.kabupatenNames.join(", ")} · {v.provinceName}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {v.elevationM.toLocaleString("id-ID")} mdpl ·{" "}
                        {v.coordinates[1].toFixed(3)}, {v.coordinates[0].toFixed(3)}
                      </div>
                    </td>
                    <td className="px-3 py-3 bg-blue-50/30 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded px-2 py-0.5 text-[10.5px] font-extrabold ${badge.className}`}
                      >
                        {badge.shortLabel}
                      </span>
                      <div className="mt-1 text-[10px] text-blue-950 font-semibold">
                        Otoritas PVMBG/MAGMA
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap font-mono font-extrabold text-slate-900">
                      {v.dangerRadiusKm} km
                    </td>
                    <td className="px-3 py-3 max-w-[360px] text-[11px] text-slate-700 leading-relaxed">
                      {v.recommendation}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-[10.5px] text-slate-600">
                      <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-slate-800">
                        {v.dataOrigin}
                      </span>
                      <div className="mt-1 font-mono text-[10px] text-slate-500">
                        {formatIncidentTimeShort(v.releasedAt)}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Riwayat Buletin Darwin VAAC & Teks Mentah ICAO */}
      <section
        data-testid="vaac-history-section"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wind className="h-4 w-4 text-orange-600" aria-hidden="true" />
            <h2 className="text-base font-black text-slate-950">
              Riwayat Buletin Sebaran Abu Vulkanik (Darwin VAAC / ICAO)
            </h2>
          </div>
          <span className="rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-[10.5px] font-bold text-orange-950">
            Aturan Anti-Bug #2: ADVISORY TERMINATED → SELESAI_ARSIP
          </span>
        </div>

        {vaacAdvisories.length === 0 ? (
          <div
            data-testid="vaac-empty-state"
            className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-700 space-y-1.5"
          >
            <div className="flex items-center gap-1.5 font-bold text-slate-900">
              <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Belum ada buletin Darwin VAAC aktif atau tersimpan pada siklus saat ini (status feed: {vaacStatus}).
            </div>
            <p className="text-[11.5px] text-slate-600 leading-relaxed">
              Saat buletin abu vulkanik resmi Darwin VAAC untuk gunung api Indonesia terbit, poligon
              sebaran <code>observed</code> serta prakiraan <code>+6h / +12h / +18h</code> tampil otomatis
              di sini dan dapat diaktifkan pada layer <strong>Abu Vulkanik (VAAC)</strong> di Peta Radar.
              Buletin yang memuat <code>ADVISORY TERMINATED</code> atau <code>NO VA EXP</code> otomatis
              ditandai sebagai <strong>SELESAI_ARSIP</strong> agar tidak memicu alarm kritis palsu.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {vaacAdvisories.map((adv) => {
              const expanded = Boolean(expandedIcaoIds[adv.id]);
              return (
                <article
                  key={adv.id}
                  data-testid={`vaac-advisory-card-${adv.id}`}
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    adv.terminated
                      ? "border-slate-200 bg-slate-50/80"
                      : "border-orange-300 bg-orange-50/40"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-sm text-slate-950">
                        {adv.volcanoName} — {adv.advisoryNumber}
                      </span>
                      <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        {adv.flightLevel}
                      </span>
                      {adv.terminated ? (
                        <span className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-200 px-2 py-0.5 text-[10px] font-extrabold text-slate-800">
                          <Archive className="h-3 w-3" aria-hidden="true" />
                          SELESAI_ARSIP (TERMINATED / NO VA EXP)
                        </span>
                      ) : (
                        <span className="rounded border border-orange-400 bg-orange-500 px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                          AKTIF_TERKONFIRMASI
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {formatIncidentTimeShort(adv.issuedAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600">
                      Provinsi: <strong>{adv.provinceName}</strong> · Poligon tersedia:{" "}
                      {[
                        adv.polygons.observed ? "Observed" : null,
                        adv.polygons.forecast6h ? "+6h" : null,
                        adv.polygons.forecast12h ? "+12h" : null,
                        adv.polygons.forecast18h ? "+18h" : null,
                      ]
                        .filter(Boolean)
                        .join(", ") || "Kosong (Berakhir)"}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid={`vaac-toggle-icao-${adv.id}`}
                        aria-expanded={expanded}
                        onClick={() => toggleIcaoText(adv.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                      >
                        {expanded ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                            Sembunyikan Teks ICAO
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            Lihat Teks Mentah ICAO
                          </>
                        )}
                      </button>
                      <a
                        href={adv.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 underline"
                      >
                        Darwin VAAC
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </div>
                  </div>

                  {expanded && (
                    <pre
                      data-testid={`vaac-icao-raw-${adv.id}`}
                      className="overflow-x-auto rounded-lg border border-slate-300 bg-slate-950 p-3 font-mono text-[11px] text-emerald-200 leading-relaxed whitespace-pre-wrap"
                    >
                      {adv.rawIcaoText}
                    </pre>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
