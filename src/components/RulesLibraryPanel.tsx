"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FilePlus2,
  FileWarning,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  WifiOff,
  XCircle,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { DasarAturan } from "@/components/DasarAturan";
import type {
  ExtractionPresetInfo,
  GovernanceRuleDto,
} from "@/lib/engines/rules";

interface RulesApiPayload {
  ok: boolean;
  disclaimer: string;
  demoBanner: string;
  hierarchy: Array<{ rank: number; name: string; label: string }>;
  presets: ExtractionPresetInfo[];
  counts: {
    total: number;
    usulan: number;
    disahkan: number;
    konflik: number;
    citationOk: number;
  };
  documents: Array<{
    docId: string;
    title: string;
    shortTitle: string;
    rank: number;
    category: string;
  }>;
  rules: GovernanceRuleDto[];
}

interface ActionFeedback {
  ok: boolean;
  status: number;
  title: string;
  detail: string;
}

const STATUS_TABS = [
  { id: "SEMUA", label: "Semua" },
  { id: "USULAN", label: "USULAN" },
  { id: "DISAHKAN", label: "DISAHKAN" },
  { id: "KONFLIK", label: "KONFLIK" },
] as const;

const PREVIEW_DECISIONS = [
  { id: "koordinasi", label: "Koordinasi MDMC" },
  { id: "instruksi", label: "Instruksi Pimpinan" },
  { id: "kelas_respons", label: "Kelas Respons C/B/A" },
  { id: "siaga", label: "Tingkat Siaga BMKG" },
  { id: "posko", label: "Poskor & Posyan" },
  { id: "lapor_naik", label: "Lapor Naik & Kaji Cepat" },
  { id: "lazismu", label: "Lazismu & Donasi" },
  { id: "meal", label: "MEAL & Fikih Rentan" },
] as const;

export function RulesLibraryPanel() {
  const { activeRole, apiFetch } = useMdis();
  const [data, setData] = useState<RulesApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("SEMUA");
  const [docFilter, setDocFilter] = useState<string>("SEMUA");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);
  const [dasarRefreshKey, setDasarRefreshKey] = useState(0);

  // Ekstraksi Dokumen Baru (AI opsional / Preset Luring)
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    "pedoman_lrb_2026_draf"
  );
  const [customDocTitle, setCustomDocTitle] = useState<string>("");
  const [customRank, setCustomRank] = useState<number>(5);
  const [customRawText, setCustomRawText] = useState<string>("");
  const [extractMode, setExtractMode] = useState<"preset" | "custom">("preset");
  const [extractBusy, setExtractBusy] = useState(false);
  const [extractResult, setExtractResult] = useState<{
    modeLabel: string;
    notes: string;
    proposals: GovernanceRuleDto[];
  } | null>(null);

  // Preview <DasarAturan />
  const [previewDecision, setPreviewDecision] = useState<string>("koordinasi");
  const [previewLevel, setPreviewLevel] = useState<string>("wilayah");

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "SEMUA") qs.set("status", statusFilter);
      if (docFilter !== "SEMUA") qs.set("docId", docFilter);
      if (searchQuery.trim().length > 0) qs.set("q", searchQuery.trim());
      const res = await fetch(`/api/v1/rules?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const body = (await res.json()) as RulesApiPayload;
        if (body.ok) {
          setData(body);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, docFilter, searchQuery]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const handleRatify = async (rule: GovernanceRuleDto) => {
    setBusyRuleId(rule.id);
    setFeedback(null);
    try {
      const res = await apiFetch(
        `/api/v1/rules/${encodeURIComponent(rule.id)}/ratify`,
        {
          method: "POST",
        }
      );
      const body = (await res.json()) as {
        ok: boolean;
        banner?: string;
        error?: string;
        code?: string;
      };

      if (res.ok && body.ok) {
        setFeedback({
          ok: true,
          status: res.status,
          title: `Aturan ${rule.code} DISAHKAN (HTTP 200)`,
          detail: `${body.banner ?? "Pengesahan demo, bukan pengesahan resmi MDMC"} — dicatat ke audit log oleh ${activeRole.jabatan}.`,
        });
        await loadRules();
        setDasarRefreshKey((k) => k + 1);
      } else {
        setFeedback({
          ok: false,
          status: res.status,
          title: `Pengesahan ${rule.code} DITOLAK (HTTP ${res.status} · ${body.code ?? "ERROR"})`,
          detail: body.error ?? "Pengesahan ditolak oleh backend.",
        });
      }
    } finally {
      setBusyRuleId(null);
    }
  };

  const handleRatifyAllSeed = async () => {
    setBatchBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch("/api/v1/rules/ratify-all", {
        method: "POST",
      });
      const body = (await res.json()) as {
        ok: boolean;
        ratifiedCount?: number;
        banner?: string;
        error?: string;
      };

      if (res.ok && body.ok) {
        setFeedback({
          ok: true,
          status: res.status,
          title: `${body.ratifiedCount ?? 0} aturan korpus terverifikasi DISAHKAN (HTTP 200)`,
          detail: `${body.banner ?? "Pengesahan demo, bukan pengesahan resmi MDMC"} — kini komponen <DasarAturan /> di seluruh modul menampilkan kutipan terverifikasi.`,
        });
        await loadRules();
        setDasarRefreshKey((k) => k + 1);
      } else {
        setFeedback({
          ok: false,
          status: res.status,
          title: `Pengesahan massal DITOLAK (HTTP ${res.status})`,
          detail: body.error ?? "Peran aktif tidak memiliki kewenangan pengesahan.",
        });
      }
    } finally {
      setBatchBusy(false);
    }
  };

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    setExtractBusy(true);
    setFeedback(null);
    setExtractResult(null);

    try {
      const payload =
        extractMode === "preset"
          ? { presetId: selectedPresetId, preferOffline: true }
          : {
              docTitle: customDocTitle.trim() || "Draf Dokumen Pedoman Unggahan",
              sourceRank: customRank,
              rawText: customRawText,
            };

      const res = await apiFetch("/api/v1/rules/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as {
        ok: boolean;
        modeLabel?: string;
        notes?: string;
        proposals?: GovernanceRuleDto[];
        error?: string;
      };

      if (res.ok && body.ok) {
        setExtractResult({
          modeLabel: body.modeLabel ?? "Mode Luring (Siap Pakai)",
          notes: body.notes ?? "Ekstraksi selesai.",
          proposals: body.proposals ?? [],
        });
        await loadRules();
      } else {
        setFeedback({
          ok: false,
          status: res.status,
          title: `Ekstraksi Gagal (HTTP ${res.status})`,
          detail: body.error ?? "Gagal mengekstrak usulan aturan.",
        });
      }
    } finally {
      setExtractBusy(false);
    }
  };

  const canRatify = activeRole.permissions.includes("rule:ratify");

  return (
    <div className="space-y-6">
      {/* Header & Mandatory Demo Governance Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="demo-ratification-banner"
                className="rounded bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-950 border border-amber-300"
              >
                {data?.demoBanner ?? "Pengesahan demo, bukan pengesahan resmi MDMC"}
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                {data?.disclaimer ??
                  "Ringkasan rujukan demo — verifikasi terhadap naskah resmi PP Muhammadiyah"}
              </span>
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              Pustaka Aturan Persyarikatan &amp; Verifikasi Kutipan (`SK PP 264/2012`)
            </h1>
            <p className="text-xs text-slate-600 max-w-3xl">
              Seluruh aturan bawaan maupun hasil ekstraksi dokumen baru lahir dengan status{" "}
              <strong>USULAN</strong>. Pengesahan menjadi <strong>DISAHKAN</strong> hanya dapat dilakukan oleh{" "}
              <strong>Ketua PWM DIY</strong> atau <strong>Administrator MDMC PP</strong> setelah lolos{" "}
              <code>verifyCitation === &quot;ok&quot;</code> dan bebas <strong>KONFLIK</strong> tata urutan{" "}
              <strong>SK PP 264/2012</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/jalur"
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-100"
            >
              Dua Jalur Komunikasi (/jalur)
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => void loadRules()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Segarkan
            </button>
          </div>
        </div>

        {/* Tata Urutan SK PP 264/2012 */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Tata Urutan Peraturan Muhammadiyah — SK PP No. 264/KEP/I.0/B/2012 (Tertinggi 1 → Terendah 8)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(data?.hierarchy ?? []).map((h) => (
              <span
                key={h.rank}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold ${
                  h.rank <= 3
                    ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                <span className="font-mono font-bold">{h.rank}.</span>
                {h.name}
              </span>
            ))}
          </div>
        </div>

        {/* KPI Cards */}
        {data && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">
                Total Aturan
              </div>
              <div
                data-testid="rules-count-total"
                className="mt-1 font-mono text-xl font-extrabold text-slate-900"
              >
                {data.counts.total}
              </div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
              <div className="text-[10px] font-semibold uppercase text-amber-900">
                USULAN (Menunggu)
              </div>
              <div
                data-testid="rules-count-usulan"
                className="mt-1 font-mono text-xl font-extrabold text-amber-900"
              >
                {data.counts.usulan}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
              <div className="text-[10px] font-semibold uppercase text-emerald-900">
                DISAHKAN (Demo)
              </div>
              <div
                data-testid="rules-count-disahkan"
                className="mt-1 font-mono text-xl font-extrabold text-emerald-900"
              >
                {data.counts.disahkan}
              </div>
            </div>
            <div className="rounded-lg border border-red-200 bg-red-50/70 p-3">
              <div className="text-[10px] font-semibold uppercase text-red-900">
                KONFLIK SK264
              </div>
              <div
                data-testid="rules-count-konflik"
                className="mt-1 font-mono text-xl font-extrabold text-red-900"
              >
                {data.counts.konflik}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">
                Kutipan Valid (ok)
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-emerald-800">
                {data.counts.citationOk}/{data.counts.total}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Action Feedback Alert */}
      {feedback && (
        <div
          data-testid="rule-action-feedback"
          className={`rounded-xl border p-4 text-xs flex items-start gap-2.5 ${
            feedback.ok
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : "border-red-300 bg-red-50 text-red-950"
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          ) : (
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
          )}
          <div>
            <div className="font-bold">{feedback.title}</div>
            <p className="mt-0.5">{feedback.detail}</p>
          </div>
        </div>
      )}

      {/* Bar Filter + Tombol Pengesahan Massal Demo (Bab 3) */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === tab.id
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            ))}

            <select
              aria-label="Filter dokumen rujukan"
              value={docFilter}
              onChange={(e) => setDocFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              <option value="SEMUA">Semua Dokumen Korpus</option>
              {(data?.documents ?? []).map((doc) => (
                <option key={doc.docId} value={doc.docId}>
                  [{doc.rank}] {doc.shortTitle}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kode, pasal, kutipan..."
                aria-label="Cari aturan"
                className="rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-600">
              Peran: <strong className="text-slate-900">{activeRole.jabatan}</strong>{" "}
              {canRatify ? (
                <span className="text-emerald-700 font-semibold">(Berwenang Sahkan)</span>
              ) : (
                <span className="text-amber-700 font-semibold">(Bukan Pengesah → 403)</span>
              )}
            </span>
            <button
              type="button"
              disabled={batchBusy}
              onClick={() => void handleRatifyAllSeed()}
              data-testid="ratify-all-seed-btn"
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {batchBusy
                ? "Mengesahkan..."
                : "Sahkan Semua Aturan Korpus Terverifikasi (demo)"}
            </button>
          </div>
        </div>
      </section>

      {/* Daftar Aturan */}
      <section className="space-y-3" aria-label="Daftar Aturan Persyarikatan">
        {loading && !data ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Memuat Pustaka Aturan...
          </div>
        ) : (data?.rules ?? []).length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Tidak ada aturan yang cocok dengan filter saat ini.
          </div>
        ) : (
          (data?.rules ?? []).map((rule) => {
            const isApproved = rule.status === "DISAHKAN";
            const isConflict = rule.status === "KONFLIK";
            const citationOk = rule.citationStatus === "ok";

            return (
              <article
                key={rule.id}
                data-testid={`rule-card-${rule.code}`}
                className={`rounded-xl border bg-white p-4 shadow-xs space-y-2.5 ${
                  isConflict
                    ? "border-red-300 bg-red-50/20"
                    : isApproved
                      ? "border-emerald-300"
                      : "border-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-slate-900">
                        {rule.code}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                          isApproved
                            ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                            : isConflict
                              ? "bg-red-100 text-red-900 border border-red-300"
                              : "bg-amber-100 text-amber-950 border border-amber-300"
                        }`}
                      >
                        {rule.status}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        <Scale className="h-3 w-3" aria-hidden="true" />
                        Peringkat {rule.sourceRank} · {rule.sourceCategory}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${
                          citationOk
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            : "bg-red-100 text-red-900 border border-red-300"
                        }`}
                      >
                        {citationOk ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            verifyCitation: ok
                          </>
                        ) : (
                          <>
                            <FileWarning className="h-3 w-3" aria-hidden="true" />
                            verifyCitation: {rule.citationStatus}
                          </>
                        )}
                      </span>
                    </div>
                    <h2 className="text-sm font-bold text-slate-900">{rule.title}</h2>
                    <p className="text-xs text-slate-600">{rule.summary}</p>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    {isApproved ? (
                      <div className="text-right text-[11px] text-emerald-900">
                        <div className="font-bold">Disahkan (Demo)</div>
                        <div className="text-[10px] text-slate-600">
                          {rule.ratifiedByJabatan ?? rule.ratifiedByRole}
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyRuleId === rule.id}
                        onClick={() => void handleRatify(rule)}
                        data-testid={`ratify-btn-${rule.code}`}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 ${
                          isConflict || !citationOk
                            ? "border border-red-300 bg-red-50 text-red-900 hover:bg-red-100"
                            : "bg-emerald-800 text-white hover:bg-emerald-900"
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        {busyRuleId === rule.id
                          ? "Memproses..."
                          : isConflict || !citationOk
                            ? "Uji Sahkan (Wajib Tolak 422)"
                            : "Sahkan (demo)"}
                      </button>
                    )}
                  </div>
                </div>

                {/* Kutipan Naskah Sumber */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-slate-800">
                      <BookOpen className="mr-1 inline h-3.5 w-3.5 text-emerald-700" />
                      {rule.docTitle}
                    </span>
                    <span className="font-mono font-semibold text-slate-700">
                      {rule.citation}
                    </span>
                  </div>
                  <blockquote className="border-l-2 border-slate-400 pl-3 text-xs italic text-slate-700 leading-relaxed">
                    &ldquo;{rule.quoteText}&rdquo;
                  </blockquote>
                </div>

                {/* Peringatan Konflik SK PP 264/2012 */}
                {isConflict && rule.conflictReason && (
                  <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-950 flex items-start gap-2">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                    <div>
                      <strong>Terdeteksi KONFLIK SK PP 264/2012:</strong>{" "}
                      {rule.conflictReason}
                    </div>
                  </div>
                )}

                {/* Tag Keputusan & Jenjang */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                  <span className="font-semibold text-slate-500">Keputusan:</span>
                  {rule.decisionTypes.map((d) => (
                    <span
                      key={d}
                      className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700"
                    >
                      {d}
                    </span>
                  ))}
                  <span className="ml-2 font-semibold text-slate-500">Jenjang:</span>
                  {rule.levels.map((lv) => (
                    <span
                      key={lv}
                      className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-blue-900"
                    >
                      {lv}
                    </span>
                  ))}
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Row Bawah: Ekstraksi Dokumen Baru (AI Opsional / Luring) + Pratinjau <DasarAturan /> */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Panel Ekstraksi Dokumen Baru */}
        <section
          data-testid="rules-extract-panel"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="flex items-center gap-1.5">
                <FilePlus2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900">
                  Ekstraksi Usulan dari Dokumen Pedoman Baru
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                Mendukung AI opsional (<code>GEMINI_API_KEY</code>/<code>OPENAI_API_KEY</code>) dengan fallback otomatis{" "}
                <strong>Mode Luring (Siap Pakai)</strong>. Semua hasil lahir sebagai <strong>USULAN/KONFLIK</strong>.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-900">
              <WifiOff className="h-3 w-3" aria-hidden="true" />
              Siap Luring 100%
            </span>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setExtractMode("preset")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                extractMode === "preset"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700"
              }`}
            >
              Preset Luring Terverifikasi
            </button>
            <button
              type="button"
              onClick={() => setExtractMode("custom")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                extractMode === "custom"
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700"
              }`}
            >
              Tempel Teks Pedoman Baru
            </button>
          </div>

          <form onSubmit={(e) => void handleExtract(e)} className="space-y-3">
            {extractMode === "preset" ? (
              <div className="space-y-2">
                {(data?.presets ?? []).map((preset) => (
                  <label
                    key={preset.id}
                    className={`block cursor-pointer rounded-lg border p-3 text-xs transition ${
                      selectedPresetId === preset.id
                        ? "border-emerald-600 bg-emerald-50/50 ring-1 ring-emerald-600"
                        : "border-slate-200 bg-slate-50/50 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="extractPreset"
                        value={preset.id}
                        checked={selectedPresetId === preset.id}
                        onChange={() => setSelectedPresetId(preset.id)}
                        className="mt-0.5"
                      />
                      <div className="space-y-0.5">
                        <div className="font-bold text-slate-900">{preset.label}</div>
                        <p className="text-[11px] text-slate-600">{preset.description}</p>
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="custom-doc-title"
                      className="block text-[11px] font-semibold text-slate-700"
                    >
                      Judul Dokumen Baru
                    </label>
                    <input
                      id="custom-doc-title"
                      type="text"
                      value={customDocTitle}
                      onChange={(e) => setCustomDocTitle(e.target.value)}
                      placeholder="Mis. Pedoman LRB Terbaru 2027"
                      className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custom-doc-rank"
                      className="block text-[11px] font-semibold text-slate-700"
                    >
                      Peringkat SK264 (1–8)
                    </label>
                    <select
                      id="custom-doc-rank"
                      value={customRank}
                      onChange={(e) => setCustomRank(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
                    >
                      {(data?.hierarchy ?? []).map((h) => (
                        <option key={h.rank} value={h.rank}>
                          {h.rank}. {h.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="custom-doc-text"
                    className="block text-[11px] font-semibold text-slate-700"
                  >
                    Teks Naskah Pedoman / Surat Edaran (min. 20 karakter)
                  </label>
                  <textarea
                    id="custom-doc-text"
                    rows={4}
                    value={customRawText}
                    onChange={(e) => setCustomRawText(e.target.value)}
                    placeholder="Tempel pasal atau butir pedoman di sini. Coba tulis 'MDMC diperbolehkan menerbitkan instruksi langsung ke PRM' untuk menguji deteksi KONFLIK SK264..."
                    className="mt-1 w-full rounded-md border border-slate-300 p-2.5 text-xs"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={extractBusy}
              data-testid="run-extract-btn"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {extractBusy
                ? "Mengekstrak Usulan..."
                : "Ekstrak Usulan Aturan (Status USULAN / Cek KONFLIK)"}
            </button>
          </form>

          {extractResult && (
            <div
              data-testid="extract-result-box"
              className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-emerald-950">
                  Hasil Ekstraksi ({extractResult.proposals.length} usulan)
                </span>
                <span className="rounded bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-900 border border-emerald-200">
                  {extractResult.modeLabel}
                </span>
              </div>
              <p className="text-[11px] text-slate-700">{extractResult.notes}</p>
            </div>
          )}
        </section>

        {/* Pratinjau Langsung Komponen <DasarAturan /> */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <div className="flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900">
                Pratinjau Langsung Komponen &lt;DasarAturan /&gt;
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              Setiap tombol persetujuan di MDIS (Kelas Respons, Dua Jalur, Posko, SITREP) menyematkan komponen ini agar tidak ada kewenangan tanpa kutipan aturan <strong>DISAHKAN</strong>.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label
                htmlFor="preview-decision"
                className="block text-[11px] font-semibold text-slate-700"
              >
                Jenis Keputusan (`decision`)
              </label>
              <select
                id="preview-decision"
                value={previewDecision}
                onChange={(e) => setPreviewDecision(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                {PREVIEW_DECISIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label} ({d.id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="preview-level"
                className="block text-[11px] font-semibold text-slate-700"
              >
                Tingkat Organisasi (`level`)
              </label>
              <select
                id="preview-level"
                value={previewLevel}
                onChange={(e) => setPreviewLevel(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="pusat">pusat (PP / MDMC PP)</option>
                <option value="wilayah">wilayah (PWM / MDMC DIY)</option>
                <option value="daerah">daerah (PDM / MDMC Kab)</option>
                <option value="cabang">cabang (PCM)</option>
                <option value="ranting">ranting (PRM)</option>
                <option value="semua">semua</option>
              </select>
            </div>
          </div>

          <DasarAturan
            decision={previewDecision}
            level={previewLevel}
            refreshKey={dasarRefreshKey}
            showManageLink={false}
          />
        </section>
      </div>
    </div>
  );
}
