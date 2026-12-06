"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Globe2,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PilotReadinessSnapshot } from "@/lib/engines/pilotReadiness";
import type { PwmProvince } from "@/lib/live/pwm-roadmap";

interface PilotApiPayload extends PilotReadinessSnapshot {
  ok: boolean;
}

const REGIONS: ReadonlyArray<"Semua" | PwmProvince["region"]> = [
  "Semua",
  "Jawa",
  "Sumatra",
  "Bali & Nusa Tenggara",
  "Kalimantan",
  "Sulawesi",
  "Maluku & Papua",
];

/**
 * Proyeksi koordinat geografis Indonesia (94°–142° BT, 7° LU–12° LS) ke SVG luring 800×320
 * agar Peta Jalan Nasional 38 PWM tampil visual penuh 100% tanpa internet.
 */
function projectIndonesiaPoint(lat: number, lng: number): { x: number; y: number } {
  const minLng = 94.5;
  const maxLng = 141.5;
  const maxLat = 6.5;
  const minLat = -11.5;
  const x = 30 + ((lng - minLng) / (maxLng - minLng)) * 740;
  const y = 25 + ((maxLat - lat) / (maxLat - minLat)) * 270;
  return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
}

export function PilotReadinessPanel() {
  const [data, setData] = useState<PilotApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [regionFilter, setRegionFilter] = useState<"Semua" | PwmProvince["region"]>("Semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPwm, setSelectedPwm] = useState<PwmProvince | null>(null);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/pilot-readiness", { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as PilotApiPayload;
        if (body.ok) {
          setData(body);
          const diy = body.nationalOverview.pwmList.find((p) => p.code === "ID-YO") ?? null;
          setSelectedPwm((prev) => prev ?? diy);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const filteredPwm = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.nationalOverview.pwmList.filter((p) => {
      const matchRegion = regionFilter === "Semua" || p.region === regionFilter;
      const matchQuery =
        q.length === 0 ||
        p.name.toLowerCase().includes(q) ||
        p.pilotNote.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q);
      return matchRegion && matchQuery;
    });
  }, [data, regionFilter, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header & 3 Permohonan Persetujuan Pimpinan MDMC PP */}
      <section className="rounded-xl border border-emerald-300 bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900 p-6 text-white shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[11px] font-bold text-emerald-100">
                PENUTUP PRESENTASI PIMPINAN MDMC PP
              </span>
              <span className="rounded bg-amber-400/20 border border-amber-300/40 px-2 py-0.5 text-[11px] font-semibold text-amber-100">
                PILOT 3 BULAN DIY → REPLIKASI 38 PWM
              </span>
            </div>
            <h1 className="text-xl font-extrabold tracking-tight">
              Kesiapan Pilot MDMC Wilayah DIY &amp; Peta Jalan Nasional 38 PWM
            </h1>
            <p className="text-xs text-emerald-100/90 leading-relaxed">
              Seluruh skor kesiapan 5 PDM DIY dihitung langsung dari data unit organisasi, aset AUM, dan kejujuran status kapasitas <code>unknown</code> di basis data MDIS, dilengkapi transparansi keterbatasan prototipe dan arsitektur <em>Region Pack</em> nasional.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadSnapshot()}
              className="inline-flex items-center gap-1 rounded-md border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Muat Ulang
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-md bg-white px-3 py-1.5 text-xs font-bold text-emerald-950 hover:bg-emerald-50"
            >
              Kembali ke Beranda
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* 3 Permohonan Keputusan Pimpinan */}
        {data && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 pt-2">
            {data.decisionRequests.map((req, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-white/15 bg-white/10 p-3.5 text-xs space-y-1"
              >
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Permohonan Persetujuan #{idx + 1}
                </div>
                <p className="text-emerald-50 leading-relaxed">{req}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {loading && !data ? (
        <div className="py-12 text-center text-xs text-slate-500">
          Menghitung skor kesiapan data 5 PDM DIY dan Peta Jalan 38 PWM...
        </div>
      ) : data ? (
        <>
          {/* RINGKASAN METRIK & SKOR 5 PDM DIY */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Database className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  Skor Kesiapan Data 5 PDM Wilayah DIY (SIMULASI)
                </h2>
                <p className="text-xs text-slate-600">
                  Formula transparan: 25% unit MDMC aktif + 30% rasio kapasitas <code>known</code> + 20% aset AUM terdata + 15% struktur PCM/PRM + 10% relawan terpetakan.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-emerald-100 px-3 py-1 font-bold text-emerald-950">
                  Rata-rata DIY: {data.averageDiyScorePct}%
                </span>
                <span className="rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-950">
                  {data.totalUnknownUnits} unit berstatus unknown
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Grafik Recharts 5 PDM */}
              <div className="lg:col-span-5 h-64 rounded-lg border border-slate-200 bg-slate-50/50 p-3">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  Perbandingan Skor Kesiapan 5 PDM DIY (%)
                </p>
                <ResponsiveContainer width="100%" height="88%">
                  <BarChart
                    data={data.pdmScores}
                    margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="kabupaten"
                      tick={{ fontSize: 10 }}
                      interval={0}
                    />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar
                      dataKey="scorePct"
                      name="Skor Kesiapan (%)"
                      fill="#047857"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Tabel Detail 5 PDM */}
              <div className="lg:col-span-7 overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">PDM DIY</th>
                      <th className="px-3 py-2 font-semibold">Skor</th>
                      <th className="px-3 py-2 font-semibold">Known / Unknown</th>
                      <th className="px-3 py-2 font-semibold">PCM / PRM</th>
                      <th className="px-3 py-2 font-semibold">AUM / Relawan</th>
                      <th className="px-3 py-2 font-semibold">Status Pilot</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.pdmScores.map((pdm) => (
                      <tr key={pdm.pdmId} data-testid={`pilot-pdm-row-${pdm.pdmId}`}>
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-slate-900">{pdm.name}</div>
                          <div className="text-[10px] text-slate-500">
                            {pdm.nextAction}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-sm font-extrabold text-emerald-900">
                          {pdm.scorePct}%
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="font-semibold text-emerald-800">
                            {pdm.knownUnits} known
                          </span>{" "}
                          /{" "}
                          <span className="font-semibold text-amber-800">
                            {pdm.unknownUnits} unknown
                          </span>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                          {pdm.pcmCount} PCM · {pdm.prmCount} PRM
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                          {pdm.aumCount} AUM · {pdm.personnelCount} rel
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              pdm.readinessTier === "Siap Pilot"
                                ? "bg-emerald-100 text-emerald-900"
                                : pdm.readinessTier === "Perlu Lengkapi Kapasitas"
                                  ? "bg-amber-100 text-amber-950"
                                  : "bg-slate-200 text-slate-800"
                            }`}
                          >
                            {pdm.readinessTier}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* 3 KEBUTUHAN PILOT 3 BULAN DIY */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <ClipboardCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">
                Daftar 3 Kebutuhan Utama Pilot 3 Bulan MDMC Wilayah DIY
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {data.pilotRequirements.map((req) => (
                <article
                  key={req.id}
                  data-testid={`pilot-req-${req.id}`}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-800 text-xs font-extrabold text-white">
                      {req.order}
                    </span>
                    <span className="rounded bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-900 border border-emerald-200">
                      {req.timeline}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{req.title}</h3>
                  <p className="text-[11px] font-semibold text-emerald-900">
                    PIC: {req.owner}
                  </p>
                  <p className="text-slate-700 leading-relaxed">{req.deliverable}</p>
                </article>
              ))}
            </div>
          </section>

          {/* TRANSPARANSI KETERBATASAN (LIMITATIONS) */}
          <section
            data-testid="pilot-limitations-section"
            className="rounded-xl border border-amber-300 bg-amber-50/40 p-5 shadow-xs space-y-4"
          >
            <div className="flex items-center gap-2 border-b border-amber-200 pb-3">
              <ShieldAlert className="h-4 w-4 text-amber-800" aria-hidden="true" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Transparansi Keterbatasan Prototipe (`LIMITATIONS`)
                </h2>
                <p className="text-xs text-slate-700">
                  Kejujuran batas sistem di hadapan Pimpinan MDMC PP agar keputusan pilot didasarkan pada ekspektasi yang realistis.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {data.limitations.map((lim) => (
                <article
                  key={lim.id}
                  className="rounded-lg border border-amber-200 bg-white p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                      {lim.category}
                    </span>
                  </div>
                  <h3 className="font-bold text-slate-900">{lim.title}</h3>
                  <p className="text-slate-700 leading-relaxed">{lim.detail}</p>
                  <p className="rounded bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-950 border border-emerald-200">
                    <strong>Rencana Pilot/Produksi:</strong> {lim.mitigation}
                  </p>
                </article>
              ))}
            </div>
          </section>

          {/* NATIONAL OVERVIEW — 38 PWM INDONESIA */}
          <section
            data-testid="pilot-national-38-pwm"
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Globe2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                  National Overview — Peta Jalan Ekspansi {data.nationalOverview.totalPwm} PWM Indonesia
                </h2>
                <p className="text-xs text-slate-600">
                  Arsitektur <em>Region Pack</em> modular + jalur migrasi PostgreSQL/PostGIS memungkinkan replikasi terukur dari DIY ke 37 PWM lainnya.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-bold text-emerald-900">
                  {data.nationalOverview.pilotActiveCount} Pilot Aktif (DIY)
                </span>
                <span className="rounded-full bg-blue-100 px-2.5 py-1 font-semibold text-blue-900">
                  {data.nationalOverview.readyReplicationCount} Gelombang 2 Siap Replikasi
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
                  {data.nationalOverview.mappingStageCount} Gelombang 3 Tahap Pemetaan
                </span>
              </div>
            </div>

            {/* Visualisasi Peta Titik 38 PWM 100% Luring (SVG) + Info PWM Terpilih */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-slate-950 p-4 text-white space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                  <span className="font-semibold">
                    Peta Sebaran Geografis 38 PWM Muhammadiyah (Luring · Klik titik untuk detail)
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                      Pilot DIY
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
                      Gelombang 2
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
                      Gelombang 3
                    </span>
                  </span>
                </div>

                <svg
                  viewBox="0 0 800 320"
                  role="img"
                  aria-label="Peta Sebaran 38 PWM Muhammadiyah se-Indonesia"
                  className="w-full h-auto rounded-lg bg-slate-900/80 border border-slate-800"
                >
                  {/* Garis lintang khatulistiwa & grid ringan */}
                  <line
                    x1="20"
                    y1={projectIndonesiaPoint(0, 100).y}
                    x2="780"
                    y2={projectIndonesiaPoint(0, 100).y}
                    stroke="#334155"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                  <text
                    x="26"
                    y={projectIndonesiaPoint(0, 100).y - 6}
                    fill="#64748b"
                    fontSize="9"
                  >
                    0° Khatulistiwa
                  </text>

                  {data.nationalOverview.pwmList.map((pwm) => {
                    const pt = projectIndonesiaPoint(pwm.lat, pwm.lng);
                    const isPilot = pwm.status === "pilot_aktif";
                    const isSelected = selectedPwm?.code === pwm.code;
                    const fill = isPilot
                      ? "#34d399"
                      : pwm.status === "siap_replikasi"
                        ? "#38bdf8"
                        : "#94a3b8";

                    return (
                      <g
                        key={pwm.code}
                        onClick={() => setSelectedPwm(pwm)}
                        className="cursor-pointer"
                      >
                        {isPilot && (
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={13}
                            fill="#10b981"
                            fillOpacity="0.28"
                          />
                        )}
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isPilot ? 7 : isSelected ? 6.5 : 4.5}
                          fill={fill}
                          stroke={isSelected || isPilot ? "#ffffff" : "#0f172a"}
                          strokeWidth={isSelected || isPilot ? 2 : 1}
                        />
                        {isPilot && (
                          <text
                            x={pt.x + 10}
                            y={pt.y + 3}
                            fill="#a7f3d0"
                            fontSize="10"
                            fontWeight="bold"
                          >
                            DIY (PILOT)
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
                {selectedPwm ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-slate-500">
                        {selectedPwm.code} · {selectedPwm.region}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          selectedPwm.status === "pilot_aktif"
                            ? "bg-emerald-700 text-white"
                            : selectedPwm.status === "siap_replikasi"
                              ? "bg-blue-700 text-white"
                              : "bg-slate-600 text-white"
                        }`}
                      >
                        {selectedPwm.status === "pilot_aktif"
                          ? "PILOT AKTIF"
                          : selectedPwm.status === "siap_replikasi"
                            ? "GELOMBANG 2"
                            : "GELOMBANG 3"}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {selectedPwm.name}
                    </h3>
                    <p className="text-slate-700">{selectedPwm.pilotNote}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      Koordinat pusat: {selectedPwm.lat}, {selectedPwm.lng}
                    </p>
                  </>
                ) : null}

                <div className="border-t border-slate-200 pt-3 space-y-1.5">
                  <div className="font-bold text-slate-800">Sebaran 38 PWM per Kawasan:</div>
                  {data.nationalOverview.byRegion.map((r) => (
                    <div
                      key={r.region}
                      className="flex items-center justify-between text-[11px] text-slate-700"
                    >
                      <span>{r.region}</span>
                      <span className="font-mono font-bold text-slate-900">
                        {r.total} PWM
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Filter & Daftar Lengkap 38 PWM */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {REGIONS.map((reg) => (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => setRegionFilter(reg)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      regionFilter === reg
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {reg}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari PWM / risiko wilayah..."
                  aria-label="Cari PWM di daftar 38 PWM"
                  className="rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1 text-xs text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {filteredPwm.map((pwm) => {
                const isPilot = pwm.status === "pilot_aktif";
                return (
                  <button
                    key={pwm.code}
                    type="button"
                    onClick={() => setSelectedPwm(pwm)}
                    className={`text-left rounded-lg border p-3 text-xs transition ${
                      isPilot
                        ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500"
                        : selectedPwm?.code === pwm.code
                          ? "border-blue-500 bg-blue-50/50"
                          : "border-slate-200 bg-slate-50/40 hover:bg-slate-100/60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-bold text-slate-900">
                        {isPilot ? (
                          <CheckCircle2
                            className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                            aria-hidden="true"
                          />
                        ) : (
                          <MapPin
                            className="h-3.5 w-3.5 shrink-0 text-slate-400"
                            aria-hidden="true"
                          />
                        )}
                        {pwm.name}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {pwm.code}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">{pwm.pilotNote}</p>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
