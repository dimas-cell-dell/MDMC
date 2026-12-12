"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Fingerprint,
  FlaskConical,
  Lock,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { DasarAturan } from "@/components/DasarAturan";
import type {
  ResponseClassCode,
  ResponseClassEvaluation,
  WhatIfResult,
} from "@/lib/engines/responseClass";
import type { PersistedClassApproval } from "@/lib/world/simSnapshots";

interface KelasResponsApiResponse {
  ok: boolean;
  eventId: string;
  worldTime: string;
  hhmm: string;
  seed: number;
  activeApprovedClass: ResponseClassCode | null;
  persistedApproval: PersistedClassApproval | null;
  evaluation: ResponseClassEvaluation;
  ruleNotice: string;
  internalLabel: string;
  officialStatus: null;
  dataStatus: "SIMULASI";
}

const CHECKPOINTS = [
  { at: "09:30", label: "09:30 · Bab 10 Sleman (Kelas C)" },
  { at: "13:20", label: "13:20 · Bab 15 Sleman+Bantul (Kelas B)" },
  { at: "", label: "Ikuti Jam Dunia" },
] as const;

export function ResponseClassPanel() {
  const { activeRole, apiFetch, isTourStage, isTourHandoff } = useMdis();
  // Panggung tur dan "Penuh" dari tur mengikuti jam dunia; kunjungan biasa mulai dari titik 09:30.
  const [selectedAt, setSelectedAt] = useState<string>(() =>
    isTourStage || isTourHandoff ? "" : "09:30"
  );
  const [data, setData] = useState<KelasResponsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Persetujuan Demo & Uji Anti-Turun Otomatis
  const [approveBusy, setApproveBusy] = useState(false);
  const [approveResult, setApproveResult] = useState<{
    status: number;
    ok: boolean;
    message: string;
  } | null>(null);

  // Panel "Bagaimana Jika" (What-If Kelas A — Sandbox Memori)
  const [faktorDampak, setFaktorDampak] = useState<number>(3);
  const [tambahProvinsi, setTambahProvinsi] = useState<boolean>(true);
  const [whatIfResult, setWhatIfResult] = useState<WhatIfResult | null>(null);
  const [whatIfBusy, setWhatIfBusy] = useState(false);

  const loadEvaluation = useCallback(async (atValue: string) => {
    setLoading(true);
    setError(null);
    try {
      const url = atValue
        ? `/api/v1/kelas-respons?at=${encodeURIComponent(atValue)}`
        : "/api/v1/kelas-respons";
      const res = await fetch(url, { cache: "no-store" });
      const body = (await res.json()) as KelasResponsApiResponse & { error?: string };
      if (!res.ok || !body.ok) {
        setError(body.error ?? "Gagal mengevaluasi Kelas Respons.");
        return;
      }
      setData(body);
    } catch {
      setError("Gagal terhubung ke mesin Kelas Respons lokal.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvaluation(selectedAt);
  }, [loadEvaluation, selectedAt]);

  const runWhatIf = useCallback(
    async (factor: number, addProv: boolean) => {
      setWhatIfBusy(true);
      try {
        const res = await fetch(
          "/api/v1/events/evt-diy-2026-12-07/kelas-respons/what-if",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              faktor_dampak: factor,
              tambah_provinsi: addProv,
              at: selectedAt === "09:30" ? "13:20" : selectedAt || "13:20",
            }),
          }
        );
        if (res.ok) {
          const body = (await res.json()) as WhatIfResult & { ok: boolean };
          if (body.ok) {
            setWhatIfResult(body);
          }
        }
      } finally {
        setWhatIfBusy(false);
      }
    },
    [selectedAt]
  );

  useEffect(() => {
    void runWhatIf(faktorDampak, tambahProvinsi);
  }, [runWhatIf, faktorDampak, tambahProvinsi]);

  const handleApproveClass = async (
    targetClass: ResponseClassCode,
    downgradeApprovedByPreviousLevel = false
  ) => {
    setApproveBusy(true);
    setApproveResult(null);
    try {
      const res = await apiFetch(
        "/api/v1/events/evt-diy-2026-12-07/kelas-respons/approve",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            targetClass,
            downgradeApprovedByPreviousLevel,
          }),
        }
      );
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        approval?: PersistedClassApproval;
      };
      if (res.ok && body.ok && body.approval) {
        setApproveResult({
          status: res.status,
          ok: true,
          message: `Kelas ${body.approval.approvedClass} disetujui secara demo oleh ${body.approval.approvedByJabatan} (${body.approval.demoNotice}).`,
        });
        await loadEvaluation(selectedAt);
      } else {
        setApproveResult({
          status: res.status,
          ok: false,
          message: body.error ?? `Ditolak oleh backend (HTTP ${res.status}).`,
        });
      }
    } finally {
      setApproveBusy(false);
    }
  };

  const ev = data?.evaluation ?? null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-950 border border-amber-300">
                Internal MDMC (usulan)
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                SIMULASI · Skala Daerah (C) / Wilayah (B) / Nasional (A)
              </span>
              {data && (
                <span className="font-mono text-[11px] text-slate-500">
                  Evaluasi {data.hhmm} WIB · Seed {data.seed}
                </span>
              )}
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              Kelas Respons MDMC (C / B / A) &amp; Simulasi What-If Kelas A
            </h1>
            <p className="text-xs text-slate-600 max-w-3xl">
              Penentuan skala komando internal MDMC setelah kejadian berdasarkan perbandingan 5 kebutuhan inti terhadap kapasitas tersedia (unit{" "}
              <code>unknown</code> tidak pernah dihitung tersedia). Gaya visual lencana Kelas Respons dibedakan penuh dari palet warna Siaga BMKG.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/siaga"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Tingkat Siaga BMKG
            </Link>
            <button
              type="button"
              onClick={() => void loadEvaluation(selectedAt)}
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

        {/* Checkpoint Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {CHECKPOINTS.map((cp) => (
              <button
                key={cp.label}
                type="button"
                onClick={() => {
                  setSelectedAt(cp.at);
                  setApproveResult(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  selectedAt === cp.at
                    ? "bg-slate-900 text-white shadow-xs"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {cp.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-600">
            Peran aktif:{" "}
            <strong className="text-slate-900">{activeRole.jabatan}</strong>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
          {error}
        </div>
      )}

      {/* Row 1: Ringkasan Kelas Respons + Dasar Aturan & Persetujuan Demo */}
      {ev && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Status Kelas Respons */}
          <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    data-testid="kelas-respons-badge"
                    className="kelas-respons-badge inline-flex items-center rounded-md px-3.5 py-1.5 text-sm"
                  >
                    {ev.badgeLabel}
                  </span>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                    {ev.internalLabel}
                  </span>
                </div>
                <h2 className="text-base font-bold text-slate-900">{ev.title}</h2>
                <p className="text-xs text-slate-600">
                  Posko Komando: <strong className="text-slate-900">{ev.poskorType}</strong> · Pengusul:{" "}
                  <strong className="text-slate-900">{ev.proposerUnit}</strong> · Penyetuju:{" "}
                  <strong className="text-slate-900">{ev.approverUnit}</strong>
                </p>
              </div>

              {/* Kolom Terpisah Status Resmi Pemerintah */}
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs max-w-[240px]">
                <div className="text-[10px] font-bold uppercase tracking-wide text-blue-900">
                  Status Resmi (BNPB / BPBD)
                </div>
                <p className="mt-0.5 text-[11px] text-slate-700">
                  Kosong (<code>null</code>) — penetapan status darurat pemerintah terpisah dan tidak diisi otomatis oleh mesin.
                </p>
              </div>
            </div>

            {/* Key Ratio Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Rasio Cukup Daerah
                </div>
                <div
                  data-testid="rasio-cukup-daerah"
                  className={`mt-1 font-mono text-xl font-extrabold ${
                    ev.rasioCukupDaerah < 0.8 ? "text-amber-700" : "text-emerald-800"
                  }`}
                >
                  {ev.rasioCukupDaerah.toFixed(2)}
                </div>
                <div className="text-[10px] text-slate-500">
                  ({Math.round(ev.rasioCukupDaerah * 100)}% · ambang B &lt; 80%)
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Rasio Cukup Wilayah DIY
                </div>
                <div
                  data-testid="rasio-cukup-wilayah"
                  className={`mt-1 font-mono text-xl font-extrabold ${
                    ev.rasioCukupWilayah < 0.5 ? "text-red-700" : "text-emerald-800"
                  }`}
                >
                  {ev.rasioCukupWilayah.toFixed(2)}
                </div>
                <div className="text-[10px] text-slate-500">
                  ({Math.round(ev.rasioCukupWilayah * 100)}% · ambang A &lt; 50%)
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Kabupaten / Provinsi
                </div>
                <div className="mt-1 font-mono text-xl font-extrabold text-slate-900">
                  {ev.kabupatenCount} / {ev.provinsiCount}
                </div>
                <div className="text-[10px] text-slate-500 truncate">
                  {ev.kabupatenList.join(", ") || "-"}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Pengungsi / Luka
                </div>
                <div className="mt-1 font-mono text-xl font-extrabold text-slate-900">
                  {ev.displacedPeople.toLocaleString("id-ID")} / {ev.injuredPeople}
                </div>
                <div className="text-[10px] text-slate-500">
                  {ev.kalurahanCount} kalurahan (SIMULASI)
                </div>
              </div>
            </div>

            {/* Unknown Capacity Honesty Alert */}
            {(ev.daerahCapacity.unknownWarning || ev.wilayahCapacity.unknownWarning) && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <div>
                  <strong>Kejujuran Kapasitas Unknown:</strong> Daerah:{" "}
                  <span className="font-semibold">
                    {ev.daerahCapacity.unknownWarning ?? "0 unit unknown"}
                  </span>{" "}
                  · Wilayah DIY:{" "}
                  <span className="font-semibold">
                    {ev.wilayahCapacity.unknownWarning ?? "0 unit unknown"}
                  </span>
                  . Unit berstatus <code>unknown</code> tidak pernah dihitung sebagai tersedia dan tidak boleh menurunkan Kelas Respons.
                </div>
              </div>
            )}

            {/* Rationale & Governance Protections */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Alasan Penentuan Kelas
              </div>
              <ul className="space-y-1 text-xs text-slate-700">
                {ev.rationale.map((line, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Dasar Aturan + Aksi Persetujuan Demo + Anti-Turun Otomatis */}
          <aside className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="border-b border-slate-100 pb-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <BookOpen className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Dasar Aturan &amp; Persetujuan Pimpinan
              </div>
              <DasarAturan
                decision="kelas_respons"
                level={
                  ev.proposedClass === "A"
                    ? "pusat"
                    : ev.proposedClass === "B"
                      ? "wilayah"
                      : "daerah"
                }
                compact
              />
            </div>

            {/* Banner Pengesahan Demo */}
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
              <strong>Pengesahan demo, bukan pengesahan resmi MDMC.</strong>{" "}
              Backend tetap memvalidasi peran penyetuju (<code>{ev.approverRoleIds.join(", ")}</code>).
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={approveBusy}
                onClick={() => void handleApproveClass(ev.proposedClass, false)}
                data-testid="approve-class-btn"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-800 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Setujui Kelas {ev.proposedClass} ({ev.skala}) — Demo
              </button>

              {data?.persistedApproval && data.persistedApproval.approvedClass !== "PANTAU" && (
                <button
                  type="button"
                  disabled={approveBusy}
                  onClick={() =>
                    void handleApproveClass(
                      data.persistedApproval?.approvedClass === "B" ? "C" : "PANTAU",
                      false
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Uji Anti-Turun Otomatis (HTTP 422)
                </button>
              )}
            </div>

            {approveResult && (
              <div
                data-testid="approve-class-result"
                className={`rounded-md border p-2.5 text-xs ${
                  approveResult.ok
                    ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                    : "border-red-300 bg-red-50 text-red-950"
                }`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span className="inline-flex items-center gap-1">
                    {approveResult.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-red-700" />
                    )}
                    HTTP {approveResult.status}
                  </span>
                </div>
                <p className="mt-1 text-[11px]">{approveResult.message}</p>
              </div>
            )}

            {/* Aturan Eskalasi > 60 Menit & Anti-Turun */}
            <div className="space-y-2 border-t border-slate-100 pt-3 text-[11px] text-slate-600">
              <div className="flex items-start gap-1.5">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                <span>
                  <strong>Tidak turun otomatis:</strong> Penurunan kelas hanya sah dengan persetujuan eksplisit pimpinan level sebelumnya.
                </span>
              </div>
              <div className="flex items-start gap-1.5">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                <span>
                  <strong>Eskalasi &gt; 60 menit dunia:</strong>{" "}
                  {ev.escalation
                    ? ev.escalation.message
                    : `Bila usulan tak dijawab > 60 menit, pengingat & eskalasi otomatis dikirim ke ${ev.deputyTitle}.`}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-2">
                <Link
                  href="/posko"
                  className="flex-1 text-center rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  Buka Poskor &amp; Posyan
                </Link>
                <a
                  href={`/api/v1/docs/export?type=sk_poskor&format=docx&postType=${ev.proposedClass === "B" ? "poskorwil" : "poskorda"}`}
                  className="flex-1 text-center rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-800 hover:bg-slate-50"
                >
                  Unduh SK Poskor (DOCX)
                </a>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Row 2: Panel Tabel Kriteria & Tabel 5 Kebutuhan Inti */}
      {ev && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Panel Tabel Kriteria Penentuan Kelas */}
          <section
            data-testid="criteria-table-panel"
            className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden"
          >
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-slate-700" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900">
                  Tabel Kriteria Penentuan Kelas Respons
                </h2>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                A → B → C → PANTAU
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-white text-[11px] uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Kode</th>
                    <th className="px-4 py-2.5 font-semibold">Kriteria &amp; Ambang</th>
                    <th className="px-4 py-2.5 font-semibold">Nilai Aktual</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ev.criteriaTable.map((row) => (
                    <tr
                      key={row.id}
                      className={row.met ? "bg-emerald-50/50" : "bg-white"}
                    >
                      <td className="px-4 py-2.5 font-mono font-bold text-slate-900">
                        {row.id}
                        <span className="ml-1 rounded border border-slate-300 px-1 py-0.5 text-[10px]">
                          Kelas {row.targetClass}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{row.criterion}</div>
                        <div className="text-[10px] text-slate-500">
                          Ambang: {row.threshold}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-800">
                        {row.actualValue}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {row.met ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Terpenuhi
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            Belum
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Tabel 5 Kebutuhan Inti vs Kapasitas Daerah & Wilayah */}
          <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                5 Kebutuhan Inti vs. Kapasitas Terdata (Known)
              </h2>
              <span className="text-[11px] text-slate-500">
                Bottleneck Daerah: <code>{ev.bottleneckDaerahKey}</code>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-white text-[11px] uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Kebutuhan Inti</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Butuh</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Daerah</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Wilayah DIY</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ev.coreNeeds.map((row) => (
                    <tr key={row.key}>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{row.label}</div>
                        <div className="text-[10px] text-slate-500">satuan: {row.unit}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900">
                        {row.required.toLocaleString("id-ID")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        <div className="font-semibold text-slate-900">
                          {row.availableDaerah.toLocaleString("id-ID")}
                        </div>
                        <div
                          className={`text-[10px] font-bold ${
                            row.ratioDaerah < 0.8
                              ? "text-amber-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {Math.round(row.ratioDaerah * 100)}%
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        <div className="font-semibold text-slate-900">
                          {row.availableWilayah.toLocaleString("id-ID")}
                        </div>
                        <div
                          className={`text-[10px] font-bold ${
                            row.ratioWilayah < 0.5
                              ? "text-red-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {Math.round(row.ratioWilayah * 100)}%
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Row 3: Panel "Bagaimana Jika" (What-If Kelas A — Sandbox Memori) */}
      <section
        data-testid="what-if-panel"
        className="rounded-xl border-2 border-slate-800 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                <FlaskConical className="h-3 w-3" aria-hidden="true" />
                Panel &ldquo;Bagaimana Jika&rdquo; (What-If Kelas A)
              </span>
              <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                <Fingerprint className="h-3 w-3" aria-hidden="true" />
                Sandbox Memori · Non-Mutatif · Sidik Jejak Tidak Berubah
              </span>
            </div>
            <h2 className="mt-1.5 text-base font-bold text-slate-900">
              Simulasi Eskalasi Skala Nasional (Kelas A · Poskornas · Penyetuju PP Muhammadiyah)
            </h2>
            <p className="text-xs text-slate-600">
              Demonstrasikan kepada Pimpinan MDMC PP bagaimana sistem mendeteksi eskalasi ke{" "}
              <strong>Kelas A</strong> ketika dampak meluas lintas provinsi (mis. Jawa Tengah) atau kapasitas Wilayah DIY turun di bawah 50%.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Controls */}
          <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div>
              <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                <label htmlFor="whatif-faktor">Faktor Pengali Dampak (1× – 5×)</label>
                <span className="font-mono text-sm text-slate-950">
                  ×{faktorDampak}
                </span>
              </div>
              <input
                id="whatif-faktor"
                data-testid="whatif-faktor-slider"
                type="range"
                min={1}
                max={5}
                step={1}
                value={faktorDampak}
                onChange={(e) => setFaktorDampak(Number(e.target.value))}
                className="mt-2 w-full accent-slate-900"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                <span>×1 (Dasar)</span>
                <span>×2</span>
                <span>×3</span>
                <span>×4 (&lt;50%)</span>
                <span>×5 (Kritis)</span>
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-md border border-slate-300 bg-white p-3 text-xs cursor-pointer">
              <input
                type="checkbox"
                data-testid="whatif-tambah-provinsi"
                checked={tambahProvinsi}
                onChange={(e) => setTambahProvinsi(e.target.checked)}
                className="mt-0.5 rounded border-slate-400"
              />
              <span>
                <strong className="block text-slate-900">
                  Tambah Provinsi Terdampak (Lintas Provinsi)
                </strong>
                <span className="text-[11px] text-slate-600">
                  Simulasikan luapan meluas ke Klaten, Jawa Tengah (2 provinsi → langsung Kelas A).
                </span>
              </span>
            </label>

            <button
              type="button"
              disabled={whatIfBusy}
              onClick={() => void runWhatIf(faktorDampak, tambahProvinsi)}
              data-testid="whatif-run-btn"
              className="w-full rounded-md bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {whatIfBusy ? "Menghitung Sandbox..." : "Hitung Ulang What-If (Non-Mutatif)"}
            </button>
          </div>

          {/* Comparison Output */}
          {whatIfResult && (
            <div className="lg:col-span-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Baseline Dunia ({whatIfResult.input.baseHhmm} WIB · ×1)
                </div>
                <span className="kelas-respons-badge inline-block rounded px-2.5 py-1 text-xs">
                  {whatIfResult.baseline.badgeLabel}
                </span>
                <div className="text-xs text-slate-700 space-y-1 pt-1">
                  <div>
                    Posko: <strong>{whatIfResult.baseline.poskorType}</strong>
                  </div>
                  <div>
                    Penyetuju: <strong>{whatIfResult.baseline.approverUnit}</strong>
                  </div>
                  <div>
                    Pengungsi:{" "}
                    <strong className="font-mono">
                      {whatIfResult.baseline.displacedPeople.toLocaleString("id-ID")}
                    </strong>{" "}
                    ({whatIfResult.baseline.provinsiCount} provinsi)
                  </div>
                  <div>
                    Rasio Wilayah DIY:{" "}
                    <strong className="font-mono">
                      {Math.round(whatIfResult.baseline.rasioCukupWilayah * 100)}%
                    </strong>
                  </div>
                </div>
              </div>

              <div
                data-testid="whatif-result-card"
                className="rounded-lg border-2 border-slate-900 bg-white p-4 space-y-2 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-slate-900">
                    Hasil What-If (×{whatIfResult.input.faktor_dampak}
                    {whatIfResult.input.tambah_provinsi ? " + Lintas Provinsi" : ""})
                  </span>
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                    {whatIfResult.internalLabel}
                  </span>
                </div>
                <span
                  data-testid="whatif-kelas-badge"
                  className="kelas-respons-badge inline-block rounded px-3 py-1 text-sm"
                >
                  {whatIfResult.whatIf.badgeLabel}
                </span>
                <div className="text-xs text-slate-800 space-y-1 pt-1">
                  <div>
                    Posko: <strong>{whatIfResult.whatIf.poskorType}</strong>
                  </div>
                  <div>
                    Penyetuju: <strong>{whatIfResult.whatIf.approverUnit}</strong>
                  </div>
                  <div>
                    Pengusul: <strong>{whatIfResult.whatIf.proposerUnit}</strong>
                  </div>
                  <div>
                    Pengungsi:{" "}
                    <strong className="font-mono">
                      {whatIfResult.whatIf.displacedPeople.toLocaleString("id-ID")}
                    </strong>{" "}
                    ({whatIfResult.whatIf.provinsiCount} provinsi)
                  </div>
                  <div>
                    Rasio Wilayah DIY:{" "}
                    <strong
                      className={`font-mono ${
                        whatIfResult.whatIf.rasioCukupWilayah < 0.5
                          ? "text-red-700"
                          : "text-emerald-800"
                      }`}
                    >
                      {whatIfResult.whatIf.rasioCukupWilayah.toFixed(2)} (
                      {Math.round(whatIfResult.whatIf.rasioCukupWilayah * 100)}%)
                    </strong>
                  </div>
                </div>
                <div className="mt-2 rounded bg-slate-100 px-2.5 py-1.5 text-[11px] text-slate-700 flex items-start gap-1.5">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-700" aria-hidden="true" />
                  <span>{whatIfResult.whatIf.rationale[0]}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
