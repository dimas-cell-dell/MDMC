"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  GitBranch,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { DasarAturan } from "@/components/DasarAturan";
import type {
  CoordinationKind,
  DualLanesSnapshot,
  ReportUpType,
} from "@/lib/engines/lanes";

interface LanesApiPayload extends DualLanesSnapshot {
  ok: boolean;
  coordinationKinds: Array<{ id: CoordinationKind; label: string }>;
}

interface ActionAlert {
  ok: boolean;
  status: number;
  title: string;
  detail: string;
}

const TIME_CHECKPOINTS = [
  { at: "06:05", label: "06:05 · Bab 3 (Koordinasi PP→DIY)" },
  { at: "06:20", label: "06:20 · Bab 4 (Instruksi PWM)" },
  { at: "06:51", label: "06:51 · Bab 5 (Eskalasi Merah ≥30m)" },
  { at: "08:30", label: "08:30 · Bab 7 (Lapor Naik)" },
  { at: "13:20", label: "13:20 · Bab 15 (Asistensi PP)" },
  { at: "19:00", label: "19:00 · Bab 19 (SITREP #1)" },
  { at: "", label: "Ikuti Jam Dunia" },
] as const;

function formatHhmm(iso: string | null): string {
  if (!iso) return "-";
  const match = /T(\d{2}:\d{2})/.exec(iso);
  return match?.[1] ? `${match[1]} WIB` : iso;
}

export function DualLanesPanel() {
  const { activeRole, apiFetch } = useMdis();
  const [selectedAt, setSelectedAt] = useState<string>("06:51");
  const [data, setData] = useState<LanesApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState<ActionAlert | null>(null);

  // Form Jalur Kiri: Koordinasi MDMC
  const [coordFrom, setCoordFrom] = useState<string>("mdmc_pp");
  const [coordTo, setCoordTo] = useState<string>("mdmc_pwm_diy");
  const [coordKind, setCoordKind] = useState<CoordinationKind>("peringatan");
  const [coordBasis, setCoordBasis] = useState<string>(
    "Sepengetahuan Pimpinan Persyarikatan setingkat (Qaidah UPP Ps. 7(2))"
  );
  const [coordSubject, setCoordSubject] = useState<string>(
    "Koordinasi Pemutakhiran Kesiapsiagaan Lereng Merapi"
  );
  const [coordBody, setCoordBody] = useState<string>(
    "Mohon MDMC PWM DIY memutakhirkan kesiapan tim SAR dan mengusulkan instruksi siaga ke Pimpinan Wilayah."
  );
  const [coordBusy, setCoordBusy] = useState(false);

  // Form Jalur Kanan: Instruksi Pimpinan
  const [instFrom, setInstFrom] = useState<string>("pwm_diy");
  const [instTo, setInstTo] = useState<string>("pdm_sleman");
  const [instCascade, setInstCascade] = useState<boolean>(true);
  const [instDeadline, setInstDeadline] = useState<number>(30);
  const [instSubject, setInstSubject] = useState<string>(
    "Instruksi Siaga Evakuasi Koridor Merapi"
  );
  const [instBody, setInstBody] = useState<string>(
    "Aktifkan sekolah dan masjid Muhammadiyah di zona aman serta kirim tanda terima dalam 30 menit."
  );
  const [instBusy, setInstBusy] = useState(false);

  // Form Lapor Naik (ReportUp)
  const [repOrigin, setRepOrigin] = useState<string>("pdm_uji_non_mdmc");
  const [repType, setRepType] = useState<ReportUpType>("asesmen_kaji_cepat");
  const [repSubject, setRepSubject] = useState<string>(
    "Kaji Cepat 3–12 Jam Perbukitan Menoreh (Uji Fallback PWM)"
  );
  const [repSummary, setRepSummary] = useState<string>(
    "PDM belum memiliki unit MDMC aktif — menguji pengambilalihan kaji cepat oleh MDMC PWM DIY sesuai R-PDB-KAJICEPAT-ALT."
  );
  const [repBusy, setRepBusy] = useState(false);

  const loadLanes = useCallback(async (atVal: string) => {
    setLoading(true);
    try {
      const url = atVal
        ? `/api/v1/lanes?at=${encodeURIComponent(atVal)}`
        : "/api/v1/lanes";
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as LanesApiPayload;
        if (body.ok) {
          setData(body);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLanes(selectedAt);
  }, [loadLanes, selectedAt]);

  const mdmcUnits = useMemo(
    () =>
      (data?.orgUnits ?? []).filter(
        (u) => u.orgType === "mdmc" || u.orgType === "lazismu"
      ),
    [data]
  );

  const pimpinanUnits = useMemo(
    () => (data?.orgUnits ?? []).filter((u) => u.orgType === "pimpinan"),
    [data]
  );

  const reportOriginOptions = useMemo(
    () =>
      (data?.orgUnits ?? []).filter(
        (u) =>
          (u.level === "daerah" && u.orgType === "pimpinan") ||
          u.id === "mdmc_pwm_diy"
      ),
    [data]
  );

  const handleSendCoordination = async (e: React.FormEvent) => {
    e.preventDefault();
    setCoordBusy(true);
    setAlert(null);
    try {
      const res = await apiFetch("/api/v1/lanes/koordinasi", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fromUnitId: coordFrom,
          toUnitId: coordTo,
          kind: coordKind,
          dasarPersetujuan: coordBasis,
          subject: coordSubject,
          body: coordBody,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        code?: string;
      };
      if (res.ok && body.ok) {
        setAlert({
          ok: true,
          status: res.status,
          title: "Koordinasi MDMC terkirim (HTTP 201)",
          detail: `Tercatat pada Jalur Koordinasi dengan dasar persetujuan: "${coordBasis}".`,
        });
        await loadLanes(selectedAt);
      } else {
        setAlert({
          ok: false,
          status: res.status,
          title: `Koordinasi DITOLAK (HTTP ${res.status} · ${body.code ?? "ERROR"})`,
          detail: body.error ?? "Pengiriman koordinasi ditolak backend.",
        });
      }
    } finally {
      setCoordBusy(false);
    }
  };

  const handleIssueInstruction = async (
    overridePayload?: { fromUnitId: string; toUnitId: string; subject: string; body: string }
  ) => {
    setInstBusy(true);
    setAlert(null);
    try {
      const payload = overridePayload ?? {
        fromUnitId: instFrom,
        toUnitId: instTo,
        subject: instSubject,
        body: instBody,
        cascadeDown: instCascade,
        ackDeadlineMinutes: instDeadline,
      };
      const res = await apiFetch("/api/v1/lanes/instruksi", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        code?: string;
        instructions?: unknown[];
      };
      if (res.ok && body.ok) {
        setAlert({
          ok: true,
          status: res.status,
          title: `Instruksi Pimpinan diterbitkan (HTTP 201 · ${body.instructions?.length ?? 1} kiriman)`,
          detail:
            "Setiap pengiriman mengalir ketat dari pimpinan induk langsung ke anak langsungnya dengan tenggat tanda terima 30 menit.",
        });
        await loadLanes(selectedAt);
      } else {
        setAlert({
          ok: false,
          status: res.status,
          title: `Instruksi DITOLAK (HTTP ${res.status} · ${body.code ?? "ERROR"})`,
          detail: body.error ?? "Penerbitan instruksi ditolak backend.",
        });
      }
    } finally {
      setInstBusy(false);
    }
  };

  const handleAckInstruction = async (instructionId: string) => {
    setAlert(null);
    const res = await apiFetch(
      `/api/v1/lanes/instructions/${encodeURIComponent(instructionId)}/ack`,
      { method: "POST" }
    );
    const body = (await res.json()) as { ok: boolean; error?: string };
    if (res.ok && body.ok) {
      setAlert({
        ok: true,
        status: res.status,
        title: "Tanda terima tercatat (HTTP 200)",
        detail: `Instruksi ${instructionId} ditandai DITERIMA oleh ${activeRole.jabatan}.`,
      });
      await loadLanes(selectedAt);
    } else {
      setAlert({
        ok: false,
        status: res.status,
        title: `Gagal mencatat tanda terima (HTTP ${res.status})`,
        detail: body.error ?? "Terjadi kesalahan.",
      });
    }
  };

  const handleCheckEscalations = async () => {
    setAlert(null);
    const res = await apiFetch("/api/v1/lanes/escalations/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        selectedAt ? { nowIso: `2026-12-07T${selectedAt}:00+07:00` } : {}
      ),
    });
    const body = (await res.json()) as {
      ok: boolean;
      escalated?: unknown[];
      checkedCount?: number;
      error?: string;
    };
    if (res.ok && body.ok) {
      setAlert({
        ok: true,
        status: res.status,
        title: `Cek Eskalasi ≥ 30 Menit selesai (${body.escalated?.length ?? 0} dieskalasi baru)`,
        detail: `Memeriksa ${body.checkedCount ?? 0} instruksi menunggu pada waktu evaluasi ${selectedAt || data?.hhmm || "-"} WIB.`,
      });
      await loadLanes(selectedAt);
    }
  };

  const handleSubmitReportUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setRepBusy(true);
    setAlert(null);
    try {
      const res = await apiFetch("/api/v1/lanes/report-up", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reportType: repType,
          originUnitId: repOrigin,
          subject: repSubject,
          summary: repSummary,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        reportUp?: {
          fallbackTriggered: boolean;
          fallbackRuleCode: string | null;
          executorUnitName: string;
        };
      };
      if (res.ok && body.ok && body.reportUp) {
        setAlert({
          ok: true,
          status: res.status,
          title: body.reportUp.fallbackTriggered
            ? `Lapor Naik berhasil dengan FALLBACK PWM (${body.reportUp.fallbackRuleCode})`
            : "Lapor Naik berhasil mengalir PDM → PWM → PP (HTTP 201)",
          detail: `Pelaksana kaji cepat: ${body.reportUp.executorUnitName}. Laporan tercatat berjenjang hingga MDMC PP & PP Muhammadiyah.`,
        });
        await loadLanes(selectedAt);
      } else {
        setAlert({
          ok: false,
          status: res.status,
          title: `Lapor Naik ditolak (HTTP ${res.status})`,
          detail: body.error ?? "Gagal memproses Lapor Naik.",
        });
      }
    } finally {
      setRepBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-950 border border-emerald-300">
                SK PP 264/2012 · Qaidah UPP Ps. 7(2) · AD/ART
              </span>
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                SIMULASI · {data?.hhmm ?? "06:51"} WIB
              </span>
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              Dua Jalur Komunikasi Persyarikatan &amp; Lapor Naik (`ReportUp`)
            </h1>
            <p className="text-xs text-slate-600 max-w-3xl">
              <strong>Lembaga tidak menerbitkan instruksi.</strong> Unit MDMC berkomunikasi di{" "}
              <strong>Kolom Kiri (Koordinasi MDMC)</strong> dengan mencatat{" "}
              <code>dasarPersetujuan</code>, sedangkan <strong>Kolom Kanan (Instruksi Pimpinan)</strong>{" "}
              mengalir ketat <code>PP → PWM → PDM → PCM → PRM</code> kepada anak langsungnya dengan tenggat tanda terima{" "}
              <strong>30 menit</strong> dan eskalasi merah otomatis ke induk penerima.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/aturan"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Pustaka Aturan (/aturan)
            </Link>
            <button
              type="button"
              onClick={() => void loadLanes(selectedAt)}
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

        {/* Checkpoint Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {TIME_CHECKPOINTS.map((cp) => (
              <button
                key={cp.label}
                type="button"
                onClick={() => setSelectedAt(cp.at)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  selectedAt === cp.at
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {cp.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-600">
            Peran aktif:{" "}
            <strong className="text-slate-900">{activeRole.jabatan}</strong>{" "}
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] uppercase">
              {activeRole.orgType}
            </span>
          </div>
        </div>

        {/* KPI Bar */}
        {data && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3">
              <div className="text-[10px] font-semibold uppercase text-blue-900">
                Koordinasi MDMC
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-blue-950">
                {data.summary.coordinationsCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-600">
                Instruksi Pimpinan
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-slate-900">
                {data.summary.instructionsTotal}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
              <div className="text-[10px] font-semibold uppercase text-emerald-900">
                Tanda Terima (ACK)
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-emerald-900">
                {data.summary.instructionsAcked}
              </div>
            </div>
            <div className="rounded-lg border border-red-300 bg-red-50 p-3">
              <div className="text-[10px] font-semibold uppercase text-red-900">
                Eskalasi Merah (≥30m)
              </div>
              <div
                data-testid="lanes-escalated-count"
                className="mt-1 font-mono text-xl font-extrabold text-red-700"
              >
                {data.summary.instructionsEscalated}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-600">
                Lapor Naik (→ PP)
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-slate-900">
                {data.summary.reportUpsCount}
                {data.summary.fallbackReportsCount > 0 && (
                  <span className="ml-1 text-[11px] font-bold text-amber-700">
                    ({data.summary.fallbackReportsCount} fallback)
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Action Feedback */}
      {alert && (
        <div
          data-testid="lanes-action-alert"
          className={`rounded-xl border p-4 text-xs flex items-start gap-2.5 ${
            alert.ok
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : "border-red-300 bg-red-50 text-red-950"
          }`}
        >
          {alert.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          ) : (
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
          )}
          <div>
            <div className="font-bold">{alert.title}</div>
            <p className="mt-0.5">{alert.detail}</p>
          </div>
        </div>
      )}

      {/* DUA KOLOM UTAMA: KIRI KOORDINASI MDMC vs KANAN INSTRUKSI PIMPINAN */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* KOLOM KIRI: KOORDINASI MDMC */}
        <section
          data-testid="lane-koordinasi-column"
          className="rounded-xl border-2 border-blue-200 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="border-b border-blue-100 pb-3 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-900">
                <MessageSquare className="h-3 w-3" aria-hidden="true" />
                Jalur Kiri · Koordinasi MDMC
              </span>
              <span className="font-mono text-[10px] font-semibold text-blue-800">
                MDMC PP ↔ MDMC PWM ↔ MDMC PDM
              </span>
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Koordinasi Teknis &amp; Asistensi (Bukan Instruksi)
            </h2>
            <p className="text-[11px] text-slate-600">
              Wajib mencatat <code>dasarPersetujuan</code> pimpinan setingkat. PCM dan PRM tidak pernah dihubungi langsung oleh MDMC.
            </p>
          </div>

          <DasarAturan decision="koordinasi" level="wilayah" compact />

          {/* Daftar Koordinasi */}
          <div className="space-y-2.5">
            {(data?.coordinations ?? []).length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                Belum ada catatan koordinasi pada pukul {data?.hhmm ?? "-"} WIB.
              </div>
            ) : (
              (data?.coordinations ?? []).map((item) => (
                <article
                  key={item.id}
                  data-testid={`coord-item-${item.id}`}
                  className="rounded-lg border border-blue-200 bg-blue-50/30 p-3 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="rounded bg-blue-700 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                      {item.kind.replace("_", " ")}
                    </span>
                    <span className="font-mono text-[10px] text-slate-600">
                      {formatHhmm(item.sentAtWorldTime)} · {item.source === "world" ? "Skenario" : "Manual"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900">
                    <span>{item.fromUnitName}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                    <span>{item.toUnitName}</span>
                  </div>
                  <div className="font-semibold text-slate-800">{item.subject}</div>
                  <p className="text-[11px] text-slate-600">{item.body}</p>
                  <div className="rounded bg-white border border-blue-200 px-2.5 py-1.5 text-[11px] text-blue-950">
                    <strong>Dasar Persetujuan:</strong> {item.dasarPersetujuan}
                  </div>
                </article>
              ))
            )}
          </div>

          {/* Form Kirim Koordinasi */}
          <form
            onSubmit={(e) => void handleSendCoordination(e)}
            className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2.5"
          >
            <div className="text-xs font-bold text-slate-900">
              Kirim Koordinasi MDMC Baru
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor="coord-from" className="block text-[10px] font-semibold text-slate-600">
                  Dari Unit MDMC
                </label>
                <select
                  id="coord-from"
                  value={coordFrom}
                  onChange={(e) => setCoordFrom(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  {mdmcUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="coord-to" className="block text-[10px] font-semibold text-slate-600">
                  Ke Unit Tujuan
                </label>
                <select
                  id="coord-to"
                  value={coordTo}
                  onChange={(e) => setCoordTo(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <optgroup label="Unit MDMC (Sah)">
                    {mdmcUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Uji Tolak HTTP 422 (PCM/PRM Dilarang)">
                    <option value="pcm_cangkringan">
                      PCM Cangkringan [Uji Tolak 422]
                    </option>
                    <option value="prm_glagaharjo">
                      PRM Glagaharjo [Uji Tolak 422]
                    </option>
                  </optgroup>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor="coord-kind" className="block text-[10px] font-semibold text-slate-600">
                  Jenis Koordinasi
                </label>
                <select
                  id="coord-kind"
                  value={coordKind}
                  onChange={(e) => setCoordKind(e.target.value as CoordinationKind)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  {(data?.coordinationKinds ?? []).map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="coord-basis" className="block text-[10px] font-semibold text-slate-600">
                  Dasar Persetujuan Pimpinan (Wajib)
                </label>
                <input
                  id="coord-basis"
                  type="text"
                  value={coordBasis}
                  onChange={(e) => setCoordBasis(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                />
              </div>
            </div>

            <div>
              <label htmlFor="coord-subject" className="block text-[10px] font-semibold text-slate-600">
                Perihal
              </label>
              <input
                id="coord-subject"
                type="text"
                value={coordSubject}
                onChange={(e) => setCoordSubject(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
            </div>

            <div>
              <label htmlFor="coord-body" className="block text-[10px] font-semibold text-slate-600">
                Isi Pesan Koordinasi
              </label>
              <textarea
                id="coord-body"
                rows={2}
                value={coordBody}
                onChange={(e) => setCoordBody(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={coordBusy}
              data-testid="send-coordination-btn"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {coordBusy ? "Mengirim..." : "Kirim Koordinasi MDMC"}
            </button>
          </form>
        </section>

        {/* KOLOM KANAN: INSTRUKSI PIMPINAN */}
        <section
          data-testid="lane-instruksi-column"
          className="rounded-xl border-2 border-emerald-200 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="border-b border-emerald-100 pb-3 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-950">
                <GitBranch className="h-3 w-3" aria-hidden="true" />
                Jalur Kanan · Instruksi Pimpinan
              </span>
              <span className="font-mono text-[10px] font-semibold text-emerald-800">
                PP → PWM → PDM → PCM → PRM
              </span>
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Garis Instruksi Persyarikatan &amp; Tanda Terima (30 Menit)
            </h2>
            <p className="text-[11px] text-slate-600">
              Hanya Pimpinan Persyarikatan ke anak langsungnya. MDMC menerbitkan instruksi otomatis ditolak <strong>HTTP 422</strong>. Tanda terima ≥ 30 menit belum dijawab ditandai merah &amp; dieskalasi ke induk.
            </p>
          </div>

          <DasarAturan decision="instruksi" level="wilayah" compact />

          {/* Status Tanda Terima & Eskalasi Merah */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-800">
              Daftar Kiriman &amp; Status Tanda Terima
            </div>
            <button
              type="button"
              onClick={() => void handleCheckEscalations()}
              data-testid="check-escalations-btn"
              className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-900 hover:bg-red-100"
            >
              <Clock className="h-3 w-3" aria-hidden="true" />
              Cek Eskalasi ≥ 30 Menit
            </button>
          </div>

          <div className="space-y-2">
            {(data?.instructions ?? []).length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                Belum ada instruksi pimpinan pada pukul {data?.hhmm ?? "-"} WIB.
              </div>
            ) : (
              (data?.instructions ?? []).map((inst) => {
                const isEscalated = inst.status === "terlambat_dieskalasi";
                const isAcked = inst.status === "diterima";
                return (
                  <article
                    key={inst.id}
                    data-testid={`inst-item-${inst.toUnitId}`}
                    className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                      isEscalated
                        ? "border-2 border-red-500 bg-red-50"
                        : isAcked
                          ? "border-emerald-200 bg-emerald-50/40"
                          : "border-amber-300 bg-amber-50/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1 font-bold text-slate-900">
                        <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-mono uppercase border border-slate-200">
                          {inst.fromLevel}
                        </span>
                        <span>{inst.fromUnitName}</span>
                        <ArrowDownRight className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        <span>{inst.toUnitName}</span>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isEscalated
                            ? "bg-red-600 text-white"
                            : isAcked
                              ? "bg-emerald-700 text-white"
                              : "bg-amber-200 text-amber-950"
                        }`}
                      >
                        {isEscalated
                          ? `ESKALASI MERAH (${inst.elapsedMinutes} mnt)`
                          : isAcked
                            ? `Diterima (${formatHhmm(inst.ackedAtWorldTime)})`
                            : `Menunggu (${inst.elapsedMinutes}/${inst.ackDeadlineMinutes} mnt)`}
                      </span>
                    </div>

                    <div className="text-[11px] font-semibold text-slate-800">
                      {inst.subject}
                    </div>

                    {isEscalated && (
                      <div
                        data-testid={`escalation-banner-${inst.toUnitId}`}
                        className="rounded border border-red-400 bg-white px-2.5 py-1.5 text-[11px] font-bold text-red-900 flex items-start gap-1.5"
                      >
                        <AlertOctagon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                        <span>
                          Tenggat ≥ {inst.ackDeadlineMinutes} menit terlampaui tanpa tanda terima — dieskalasi otomatis ke pimpinan induk:{" "}
                          <u>{inst.escalatedToParentName}</u> ({formatHhmm(inst.escalatedAtWorldTime)}).
                        </span>
                      </div>
                    )}

                    {inst.source === "user" && !isAcked && (
                      <button
                        type="button"
                        onClick={() => void handleAckInstruction(inst.id)}
                        className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Beri Tanda Terima (ACK)
                      </button>
                    )}
                  </article>
                );
              })
            )}
          </div>

          {/* Form Terbitkan Instruksi Pimpinan + Tombol Uji Tolak 422 */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900">
                Terbitkan Instruksi Pimpinan Baru
              </div>
              <button
                type="button"
                disabled={instBusy}
                onClick={() =>
                  void handleIssueInstruction({
                    fromUnitId: "mdmc_pwm_diy",
                    toUnitId: "pdm_sleman",
                    subject: "Uji Lembaga Menerbitkan Instruksi",
                    body: "Permintaan ini wajib ditolak HTTP 422 sesuai SK PP 264/2012 & Qaidah UPP Ps. 7.",
                  })
                }
                data-testid="test-mdmc-instruction-422-btn"
                className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-1 text-[10px] font-bold text-red-900 hover:bg-red-100"
              >
                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                Uji MDMC Terbitkan Instruksi (Wajib 422)
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor="inst-from" className="block text-[10px] font-semibold text-slate-600">
                  Pimpinan Penerbit
                </label>
                <select
                  id="inst-from"
                  value={instFrom}
                  onChange={(e) => setInstFrom(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  <optgroup label="Pimpinan Persyarikatan (Sah)">
                    {pimpinanUnits
                      .filter((u) => u.level !== "ranting")
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          [{u.level.toUpperCase()}] {u.name}
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label="Uji Tolak HTTP 422 (Lembaga)">
                    <option value="mdmc_pwm_diy">
                      MDMC PWM DIY [Wajib Tolak 422]
                    </option>
                  </optgroup>
                </select>
              </div>
              <div>
                <label htmlFor="inst-to" className="block text-[10px] font-semibold text-slate-600">
                  Penerima (Harus Anak Langsung)
                </label>
                <select
                  id="inst-to"
                  value={instTo}
                  onChange={(e) => setInstTo(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
                >
                  {pimpinanUnits
                    .filter((u) => u.level !== "pusat")
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        [{u.level.toUpperCase()}] {u.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 items-center">
              <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={instCascade}
                  onChange={(e) => setInstCascade(e.target.checked)}
                />
                Teruskan berjenjang per-induk (PDM→PCM→PRM)
              </label>
              <div>
                <label htmlFor="inst-deadline" className="block text-[10px] font-semibold text-slate-600">
                  Tenggat Tanda Terima (menit)
                </label>
                <input
                  id="inst-deadline"
                  type="number"
                  min={1}
                  max={240}
                  value={instDeadline}
                  onChange={(e) => setInstDeadline(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                />
              </div>
            </div>

            <div>
              <label htmlFor="inst-subject" className="block text-[10px] font-semibold text-slate-600">
                Perihal Instruksi
              </label>
              <input
                id="inst-subject"
                type="text"
                value={instSubject}
                onChange={(e) => setInstSubject(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
            </div>

            <div>
              <label htmlFor="inst-body" className="block text-[10px] font-semibold text-slate-600">
                Isi Instruksi Pimpinan
              </label>
              <textarea
                id="inst-body"
                rows={2}
                value={instBody}
                onChange={(e) => setInstBody(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-xs"
              />
            </div>

            <button
              type="button"
              disabled={instBusy}
              onClick={() => void handleIssueInstruction()}
              data-testid="issue-instruction-btn"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-800 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {instBusy ? "Menerbitkan..." : "Terbitkan Instruksi Pimpinan"}
            </button>
          </div>
        </section>
      </div>

      {/* SECTION BAWAH: LAPOR NAIK (ReportUp) & FALLBACK PWM R-PDB-KAJICEPAT-ALT */}
      <section
        data-testid="report-up-section"
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <ArrowUpRight className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-900">
                Lapor Naik Berjenjang (`ReportUp`: PDM → PWM → PP) &amp; Fallback PWM (`R-PDB-KAJICEPAT-ALT`)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              Kaji cepat 3–12 jam dan SITREP harian otomatis mengalir naik hingga MDMC PP &amp; PP Muhammadiyah. Apabila PDM belum memiliki unit MDMC aktif, MDMC PWM DIY otomatis mengambil alih kaji cepat (<code>PDB2019 hlm. 12</code>).
            </p>
          </div>
        </div>

        <DasarAturan decision="lapor_naik" level="wilayah" compact />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Daftar Jejak Lapor Naik */}
          <div className="lg:col-span-2 space-y-3">
            {(data?.reportUps ?? []).length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                Belum ada catatan Lapor Naik pada pukul {data?.hhmm ?? "-"} WIB. Pilih checkpoint 08:30 / 19:00 atau kirim uji Lapor Naik di sebelah kanan.
              </div>
            ) : (
              (data?.reportUps ?? []).map((rep) => (
                <article
                  key={rep.id}
                  data-testid={`report-up-${rep.id}`}
                  className={`rounded-lg border p-4 text-xs space-y-2.5 ${
                    rep.fallbackTriggered
                      ? "border-amber-400 bg-amber-50/40"
                      : "border-slate-200 bg-slate-50/60"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                        {rep.reportType.replace(/_/g, " ")}
                      </span>
                      {rep.fallbackTriggered && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          FALLBACK PWM · {rep.fallbackRuleCode}
                        </span>
                      )}
                      {rep.reachedPusat && (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                          Sampai Pusat (PP)
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">
                      {formatHhmm(rep.submittedAtWorldTime)}
                    </span>
                  </div>

                  <div>
                    <div className="font-bold text-slate-900">{rep.subject}</div>
                    <p className="mt-0.5 text-[11px] text-slate-600">{rep.summary}</p>
                    <div className="mt-1 text-[11px] text-slate-700">
                      Pelaksana:{" "}
                      <strong className="text-slate-950">{rep.executorUnitName}</strong>
                    </div>
                  </div>

                  {rep.fallbackTriggered && rep.fallbackReason && (
                    <div className="rounded border border-amber-300 bg-white px-2.5 py-1.5 text-[11px] text-amber-950">
                      <strong>Alasan Fallback:</strong> {rep.fallbackReason}
                    </div>
                  )}

                  {/* Rantai Step Berjenjang */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {rep.route.map((step, idx) => (
                      <React.Fragment key={`${rep.id}-${step.unitId}`}>
                        <div className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px]">
                          <div className="font-bold text-slate-900">
                            {step.step}. {step.unitName}
                          </div>
                          <div className="text-[9px] text-slate-500">{step.roleInFlow}</div>
                        </div>
                        {idx < rep.route.length - 1 && (
                          <ArrowRight
                            className="h-3.5 w-3.5 shrink-0 text-emerald-700"
                            aria-hidden="true"
                          />
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </article>
              ))
            )}
          </div>

          {/* Form Uji Lapor Naik & Fallback R-PDB-KAJICEPAT-ALT */}
          <form
            onSubmit={(e) => void handleSubmitReportUp(e)}
            className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3 h-fit"
          >
            <div className="text-xs font-bold text-slate-900">
              Kirim Lapor Naik / Uji Fallback PWM
            </div>
            <p className="text-[11px] text-slate-600">
              Pilih <strong>PDM Simulasi Uji Tanpa Unit MDMC Aktif</strong> untuk mendemonstrasikan aturan fallback{" "}
              <code>R-PDB-KAJICEPAT-ALT</code>.
            </p>

            <div>
              <label htmlFor="rep-origin" className="block text-[10px] font-semibold text-slate-600">
                Unit Asal Kejadian / Laporan
              </label>
              <select
                id="rep-origin"
                value={repOrigin}
                onChange={(e) => setRepOrigin(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                {reportOriginOptions.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} {!u.hasMdmcUnit ? "(Tanpa MDMC → Fallback PWM)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rep-type" className="block text-[10px] font-semibold text-slate-600">
                Jenis Laporan
              </label>
              <select
                id="rep-type"
                value={repType}
                onChange={(e) => setRepType(e.target.value as ReportUpType)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="asesmen_kaji_cepat">Kaji Cepat 3–12 Jam (Asesmen)</option>
                <option value="sitrep_harian">SITREP Harian (A–L)</option>
                <option value="laporan_lapangan">Laporan Lapangan Terverifikasi</option>
              </select>
            </div>

            <div>
              <label htmlFor="rep-subject" className="block text-[10px] font-semibold text-slate-600">
                Judul Laporan
              </label>
              <input
                id="rep-subject"
                type="text"
                value={repSubject}
                onChange={(e) => setRepSubject(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
            </div>

            <div>
              <label htmlFor="rep-summary" className="block text-[10px] font-semibold text-slate-600">
                Ringkasan Laporan
              </label>
              <textarea
                id="rep-summary"
                rows={3}
                value={repSummary}
                onChange={(e) => setRepSummary(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={repBusy}
              data-testid="submit-report-up-btn"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              {repBusy ? "Mengirim..." : "Kirim Lapor Naik (Sampai PP)"}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
