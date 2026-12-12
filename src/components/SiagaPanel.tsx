"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  CloudRain,
  HelpCircle,
  Info,
  RefreshCw,
  ShieldAlert,
  Sliders,
  Trash2,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { DasarAturan } from "@/components/DasarAturan";
import { EvacuationStepsWidget } from "@/components/animations/MitigationVectorIcons";
import type { SiagaAssessment, SiagaColorSpec } from "@/lib/engines/siaga";
import type { ManualOfficialStatusRecord } from "@/lib/world/simSnapshots";

interface SiagaApiResponse {
  ok: boolean;
  worldTime: string;
  hhmm: string;
  seed: number;
  highestLevel: string;
  internalLabel: string;
  officialStatus: null;
  colorPalette: SiagaColorSpec[];
  items: SiagaAssessment[];
  manualOfficialStatuses: Record<string, ManualOfficialStatusRecord>;
  dataStatus: "SIMULASI";
}

const TIME_PRESETS = [
  { at: "05:45", label: "05:45 · Bab 2 (Siaga Awal)" },
  { at: "07:30", label: "07:30 · Puncak 44 mm/jam" },
  { at: "13:00", label: "13:00 · Hujan DAS Opak" },
  { at: "21:30", label: "21:30 · Malam" },
  { at: "", label: "Ikuti Jam Dunia" },
] as const;

export function SiagaPanel() {
  const { apiFetch, isTourStage, isTourHandoff } = useMdis();
  // Panggung tur dan "Penuh" dari tur mengikuti jam dunia; kunjungan biasa mulai dari titik 05:45.
  const [selectedAt, setSelectedAt] = useState<string>(() =>
    isTourStage || isTourHandoff ? "" : "05:45"
  );
  const [data, setData] = useState<SiagaApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [whyKab, setWhyKab] = useState<string>("Sleman");

  // Manual Official Status form state (kolom terpisah, hanya oleh manusia)
  const [manualKab, setManualKab] = useState<string | null>(null);
  const [manualAgency, setManualAgency] = useState<"BMKG" | "PVMBG" | "BNPB" | "BPBD">("BMKG");
  const [manualText, setManualText] = useState<string>("");
  const [manualBusy, setManualBusy] = useState(false);
  const [manualFeedback, setManualFeedback] = useState<string | null>(null);

  // Simulator ambang (sandbox memori)
  const [simRain, setSimRain] = useState<number>(44);
  const [simProb, setSimProb] = useState<number>(0.68);
  const [simVolcano, setSimVolcano] = useState<number>(0);
  const [simExceeded, setSimExceeded] = useState<boolean>(false);
  const [simResult, setSimResult] = useState<SiagaAssessment | null>(null);
  const [simBusy, setSimBusy] = useState(false);

  const loadSiaga = useCallback(async (atValue: string) => {
    setLoading(true);
    setError(null);
    try {
      const url = atValue ? `/api/v1/siaga?at=${encodeURIComponent(atValue)}` : "/api/v1/siaga";
      const res = await fetch(url, { cache: "no-store" });
      const body = (await res.json()) as SiagaApiResponse & { error?: string };
      if (!res.ok || !body.ok) {
        setError(body.error ?? "Gagal memuat data Tingkat Siaga.");
        return;
      }
      setData(body);
    } catch {
      setError("Gagal terhubung ke layanan Tingkat Siaga lokal.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSiaga(selectedAt);
  }, [loadSiaga, selectedAt]);

  const runThresholdSimulator = useCallback(async () => {
    setSimBusy(true);
    try {
      const res = await fetch("/api/v1/siaga", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kabupaten: "Sleman (Simulasi Ambang)",
          rainfallMmPerHour: simRain,
          probability6h: simProb,
          isSlopeCorridor: true,
          volcanoStatusManual:
            simVolcano >= 1 && simVolcano <= 4
              ? (simVolcano as 1 | 2 | 3 | 4)
              : null,
          thresholdExceeded: simExceeded,
        }),
      });
      if (res.ok) {
        const body = (await res.json()) as { ok: boolean; assessment: SiagaAssessment };
        if (body.ok) {
          setSimResult(body.assessment);
        }
      }
    } finally {
      setSimBusy(false);
    }
  }, [simRain, simProb, simVolcano, simExceeded]);

  useEffect(() => {
    void runThresholdSimulator();
  }, [runThresholdSimulator]);

  const handleSaveManualOfficial = async (
    kabupaten: string,
    statusText: string | null,
    agency: "BMKG" | "PVMBG" | "BNPB" | "BPBD" = manualAgency
  ) => {
    setManualBusy(true);
    setManualFeedback(null);
    try {
      const res = await apiFetch("/api/v1/siaga/official-status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kabupaten,
          agency,
          statusText,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        note?: string;
      };
      if (!res.ok || !body.ok) {
        setManualFeedback(body.error ?? "Gagal menyimpan Status Resmi manual.");
        return;
      }
      setManualFeedback(
        statusText
          ? `Status Resmi manual untuk ${kabupaten} (${agency}) berhasil dicatat di kolom terpisah.`
          : `Status Resmi manual untuk ${kabupaten} dikosongkan.`
      );
      setManualKab(null);
      setManualText("");
      await loadSiaga(selectedAt);
    } finally {
      setManualBusy(false);
    }
  };

  const selectedItem =
    data?.items.find((i) => i.kabupaten === whyKab) ?? data?.items[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Header & Governance Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="siaga-internal-badge"
                className="rounded bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-950 border border-amber-300"
              >
                Internal MDMC (usulan)
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                SIMULASI · Perban BMKG No. 9/2022 Ps. 8–11
              </span>
              {data && (
                <span className="font-mono text-[11px] text-slate-500">
                  Jam Evaluasi: {data.hhmm} WIB · Seed {data.seed}
                </span>
              )}
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              Tingkat Siaga Internal MDMC DIY (Pra-Kejadian)
            </h1>
            <p className="text-xs text-slate-600 max-w-3xl">
              Mengadopsi 4 kode warna baku Perban BMKG No. 9/2022 untuk kesiapsiagaan internal persyarikatan.{" "}
              <strong>Kolom Status Resmi BMKG/PVMBG/BNPB/BPBD selalu terpisah</strong> dan tidak pernah diisi otomatis oleh mesin.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadSiaga(selectedAt)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Segarkan
            </button>
            <Link
              href="/kelas-respons"
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Kelas Respons C/B/A &amp; What-If
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Time checkpoint switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {TIME_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setSelectedAt(preset.at)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  selectedAt === preset.at
                    ? "bg-amber-600 text-white shadow-xs"
                    : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* 4-Color BMKG Legend */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
            <span className="siaga-badge-normal rounded px-2 py-0.5">
              Normal · rgb(102,255,51)
            </span>
            <span className="siaga-badge-waspada rounded px-2 py-0.5">
              Waspada · rgb(255,255,0)
            </span>
            <span className="siaga-badge-siaga rounded px-2 py-0.5">
              Siaga · rgb(255,192,0)
            </span>
            <span className="siaga-badge-awas rounded px-2 py-0.5">
              Awas · rgb(255,0,0)
            </span>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
          {error}
        </div>
      )}

      {manualFeedback && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-950 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <Info className="h-4 w-4 text-blue-700" aria-hidden="true" />
            {manualFeedback}
          </span>
          <button
            type="button"
            onClick={() => setManualFeedback(null)}
            className="text-blue-800 underline font-semibold"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Tabel 5 Kabupaten/Kota DIY: Pemisahan Mutlak Tingkat Siaga Internal vs Status Resmi */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CloudRain className="h-4 w-4 text-amber-700" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">
              Pemantauan 5 Kabupaten/Kota DIY — Internal MDMC vs. Status Resmi Pemerintah
            </h2>
          </div>
          <span className="text-[11px] font-medium text-slate-600">
            Klik <strong>Mengapa?</strong> pada baris mana pun untuk audit ambang &amp; rumus Indeks Risiko
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-white text-[11px] uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Kabupaten / Kota</th>
                <th className="px-4 py-3 font-semibold">
                  Tingkat Siaga MDMC
                  <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold normal-case text-amber-950">
                    Internal MDMC (usulan)
                  </span>
                </th>
                <th className="px-4 py-3 font-semibold">Hujan &amp; Peluang 6 Jam</th>
                <th className="px-4 py-3 font-semibold">Indeks Risiko</th>
                <th
                  data-testid="official-status-column-header"
                  className="px-4 py-3 font-semibold bg-blue-50/70 border-l border-blue-200 text-blue-950"
                >
                  Status Resmi (BMKG / PVMBG / BNPB / BPBD)
                </th>
                <th className="px-4 py-3 font-semibold text-right">Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && !data ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Memuat evaluasi Tingkat Siaga DIY...
                  </td>
                </tr>
              ) : (
                data?.items.map((item) => {
                  const manualRec = data.manualOfficialStatuses[item.kabupaten];
                  const isSelected = selectedItem?.kabupaten === item.kabupaten;

                  return (
                    <tr
                      key={item.kabupaten}
                      data-testid={`siaga-row-${item.kabupaten.toLowerCase().replace(/\s+/g, "-")}`}
                      className={`transition ${
                        isSelected ? "bg-amber-50/40" : "hover:bg-slate-50/70"
                      }`}
                    >
                      <td className="px-4 py-3 align-top">
                        <div className="font-bold text-slate-900">{item.kabupaten}</div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {item.hazardFocus}
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            data-testid={`siaga-badge-${item.kabupaten.toLowerCase().replace(/\s+/g, "-")}`}
                            className={`${item.color.cssClass} inline-flex items-center rounded px-2.5 py-1 text-xs font-extrabold shadow-2xs`}
                          >
                            {item.color.label.toUpperCase()}
                          </span>
                          <span className="text-[10px] font-semibold text-amber-900">
                            {item.internalLabel} · {item.color.rgb}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">
                          {item.rainfallMmPerHour.toFixed(1)} mm/jam
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Peluang 6 jam: <strong>{Math.round(item.probability6h * 100)}%</strong>
                        </div>
                        <span className="mt-0.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {item.dataStatus}
                        </span>
                      </td>

                      <td className="px-4 py-3 align-top">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-extrabold text-slate-900">
                            {item.riskIndex}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-600">
                            / 100 ({item.riskCategory})
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-28 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-slate-800"
                            style={{ width: `${item.riskIndex}%` }}
                          />
                        </div>
                      </td>

                      {/* Kolom Terpisah: Status Resmi Pemerintah */}
                      <td
                        data-testid={`official-status-cell-${item.kabupaten.toLowerCase().replace(/\s+/g, "-")}`}
                        className="px-4 py-3 align-top bg-blue-50/30 border-l border-blue-200"
                      >
                        {manualRec ? (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-950">
                                {manualRec.agency} · Input Manual Manusia
                              </span>
                              <button
                                type="button"
                                disabled={manualBusy}
                                onClick={() =>
                                  void handleSaveManualOfficial(item.kabupaten, null)
                                }
                                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-red-700 hover:underline"
                                title="Kosongkan catatan manual"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                                Hapus
                              </button>
                            </div>
                            <p className="text-xs font-medium text-slate-900">
                              {manualRec.statusText}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              Dicatat oleh: {manualRec.enteredByRole}
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <p className="text-[11px] italic text-slate-500">
                              Kosong — belum ada pengumuman resmi pemerintah (tidak diisi otomatis oleh mesin).
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setManualKab(item.kabupaten);
                                setManualText("");
                              }}
                              className="rounded border border-blue-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-blue-900 hover:bg-blue-50"
                            >
                              Catat Status Resmi (Manual)
                            </button>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top text-right">
                        <button
                          type="button"
                          onClick={() => setWhyKab(item.kabupaten)}
                          data-testid={`why-btn-${item.kabupaten.toLowerCase().replace(/\s+/g, "-")}`}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                            isSelected
                              ? "bg-slate-900 text-white"
                              : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                          }`}
                        >
                          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Mengapa?
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Form Inline Input Manual Status Resmi Pemerintah */}
      {manualKab && (
        <section className="rounded-xl border-2 border-blue-300 bg-blue-50/70 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="rounded bg-blue-200 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-950">
                Input Manual Manusia · Kolom Status Resmi
              </span>
              <h3 className="mt-1 text-sm font-bold text-slate-900">
                Catat Status Resmi Pemerintah untuk {manualKab}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setManualKab(null)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label
                htmlFor="manual-agency"
                className="block text-[11px] font-semibold text-slate-700"
              >
                Instansi Resmi
              </label>
              <select
                id="manual-agency"
                value={manualAgency}
                onChange={(e) =>
                  setManualAgency(
                    e.target.value as "BMKG" | "PVMBG" | "BNPB" | "BPBD"
                  )
                }
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="BMKG">BMKG</option>
                <option value="PVMBG">PVMBG</option>
                <option value="BNPB">BNPB</option>
                <option value="BPBD">BPBD DIY / Kabupaten</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label
                htmlFor="manual-status-text"
                className="block text-[11px] font-semibold text-slate-700"
              >
                Kutipan / Ringkasan Buletin Resmi Pemerintah (Mode Simulasi)
              </label>
              <input
                id="manual-status-text"
                type="text"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder="Contoh: Peringatan Dini Cuaca Ekstrem BMKG DIY berlaku s.d. 11:00 WIB"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-blue-900">
              Catatan ini hanya mengisi kolom <strong>Status Resmi</strong> dan tidak mengubah mesin Tingkat Siaga Internal MDMC.
            </p>
            <button
              type="button"
              disabled={manualBusy || manualText.trim().length === 0}
              onClick={() =>
                void handleSaveManualOfficial(manualKab, manualText.trim(), manualAgency)
              }
              className="rounded-md bg-blue-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 disabled:opacity-50"
            >
              Simpan Status Resmi Manual
            </button>
          </div>
        </section>
      )}

      {/* Row 2: Panel "Mengapa?" + Rekomendasi PDB2019 hlm. 4 & Simulator Ambang */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Panel Mengapa & Rekomendasi */}
        {selectedItem && (
          <section
            data-testid="siaga-why-panel"
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Panel &ldquo;Mengapa?&rdquo; · Audit Transparan
                </span>
                <h2 className="text-sm font-bold text-slate-900">
                  {selectedItem.kabupaten} — {selectedItem.color.bmkgCategory}
                </h2>
              </div>
              <span
                className={`${selectedItem.color.cssClass} rounded px-2.5 py-1 text-xs font-extrabold`}
              >
                {selectedItem.color.label.toUpperCase()}
              </span>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Pemicu Ambang Aktif
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-800">
                {selectedItem.triggeredRules.map((rule, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2"
                  >
                    <ShieldAlert
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700"
                      aria-hidden="true"
                    />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                Rumus Indeks Risiko (Deterministik · SIMULASI)
              </div>
              <code className="block font-mono text-[11px] text-slate-900">
                {selectedItem.riskFormula}
              </code>
            </div>

            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                <BookOpen className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Rekomendasi Kesiapsiagaan Internal (PDB2019 hlm. 4)
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-700">
                {selectedItem.recommendations.map((rec, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    />
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
              <p className="pt-1 text-[11px] text-slate-500">
                Rujukan: {selectedItem.sourceRefs.join(" · ")}
              </p>
            </div>
          </section>
        )}

        {/* Interactive Threshold Sandbox Simulator */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900">
                Uji Ambang Tingkat Siaga (Sandbox Memori · Non-Mutatif)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              Ubah curah hujan, peluang 6 jam, atau status gunung input manual untuk memverifikasi transisi warna Perban BMKG No. 9/2022 secara langsung.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between font-semibold text-slate-700">
                <label htmlFor="sim-rain">Curah Hujan Lereng (mm/jam)</label>
                <span className="font-mono text-slate-900">{simRain} mm/jam</span>
              </div>
              <input
                id="sim-rain"
                type="range"
                min={0}
                max={100}
                step={1}
                value={simRain}
                onChange={(e) => setSimRain(Number(e.target.value))}
                className="mt-1 w-full accent-amber-600"
              />
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>0 (Normal)</span>
                <span>20 (Waspada)</span>
                <span>40–44 (Siaga)</span>
                <span>80+ (Awas)</span>
              </div>
            </div>

            <div>
              <div className="flex justify-between font-semibold text-slate-700">
                <label htmlFor="sim-prob">Peluang Kejadian 6 Jam</label>
                <span className="font-mono text-slate-900">
                  {Math.round(simProb * 100)}% ({simProb.toFixed(2)})
                </span>
              </div>
              <input
                id="sim-prob"
                type="range"
                min={0}
                max={100}
                step={2}
                value={Math.round(simProb * 100)}
                onChange={(e) => setSimProb(Number(e.target.value) / 100)}
                className="mt-1 w-full accent-amber-600"
              />
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>0%</span>
                <span>30% (Waspada)</span>
                <span>50% (Siaga)</span>
                <span>80% (Awas)</span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="sim-volcano"
                  className="block font-semibold text-slate-700"
                >
                  Status Gunung (Input Manual Manusia)
                </label>
                <select
                  id="sim-volcano"
                  value={simVolcano}
                  onChange={(e) => setSimVolcano(Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value={0}>Tidak diisi</option>
                  <option value={1}>Level I (Normal)</option>
                  <option value={2}>Level II (Waspada)</option>
                  <option value={3}>Level III (Siaga → picu Siaga)</option>
                  <option value={4}>Level IV (Awas → picu Awas)</option>
                </select>
              </div>
              <div className="flex items-end">
                <label className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-800 cursor-pointer w-full">
                  <input
                    type="checkbox"
                    checked={simExceeded}
                    onChange={(e) => setSimExceeded(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Ambang Kritis Terlampaui (Awas)
                </label>
              </div>
            </div>
          </div>

          {simResult && (
            <div
              data-testid="siaga-simulator-result"
              className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`${simResult.color.cssClass} rounded px-2.5 py-1 text-xs font-extrabold`}
                  >
                    {simResult.color.label.toUpperCase()}
                  </span>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                    {simResult.internalLabel}
                  </span>
                </div>
                <span className="font-mono text-xs font-bold text-slate-800">
                  {simBusy ? "Menghitung..." : `Indeks Risiko ${simResult.riskIndex}/100`}
                </span>
              </div>
              <p className="text-xs text-slate-700">
                {simResult.triggeredRules[0]}
              </p>
              <div className="flex items-center gap-1.5 rounded bg-blue-50 border border-blue-200 px-2.5 py-1.5 text-[11px] text-blue-950">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-blue-700" aria-hidden="true" />
                <span>
                  <strong>Status Resmi Pemerintah:</strong>{" "}
                  {simResult.officialStatus === null
                    ? "Kosong (null — tidak pernah diisi otomatis oleh mesin)"
                    : String(simResult.officialStatus)}
                </span>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Modul 4: Edukasi Mitigasi & Langkah Evakuasi Vektor Interaktif (100% Luring) */}
      <EvacuationStepsWidget defaultHazard="lahar_dingin" />

      {/* Dasar Aturan Pra-Kejadian (Perban BMKG No. 9/2022 & PDB2019 hlm. 4) */}
      <DasarAturan decision="siaga" level="wilayah" compact />
    </div>
  );
}
