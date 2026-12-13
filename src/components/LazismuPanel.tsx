"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  HandCoins,
  Package,
  Printer,
  RefreshCw,
  Send,
  ShieldAlert,
  Truck,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { DasarAturan } from "@/components/DasarAturan";
import { LAZISMU_FICTIVE_ACCOUNTS } from "@/lib/constants/ops";
import type {
  DonationType,
  LazismuSnapshot,
  SpmSector,
} from "@/lib/engines/lazismu";

interface LazismuApiPayload extends LazismuSnapshot {
  ok: boolean;
}

function fmtIdr(n: number): string {
  return `Rp ${n.toLocaleString("id-ID")}`;
}

export function LazismuPanel() {
  const { activeRole, apiFetch } = useMdis();
  const [data, setData] = useState<LazismuApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    type: "ok" | "error";
    message: string;
  } | null>(null);

  // Form Donasi Baru
  const [donType, setDonType] = useState<DonationType>("uang");
  const [donorLabel, setDonorLabel] = useState("");
  const [accountNumber, setAccountNumber] = useState(
    LAZISMU_FICTIVE_ACCOUNTS[0]!.accountNumber
  );
  const [amountIdr, setAmountIdr] = useState("10000000");
  const [itemName, setItemName] = useState("Paket Sembako & Air Bersih (SIMULASI)");
  const [quantity, setQuantity] = useState("50");
  const [donNotes, setDonNotes] = useState("");
  const [submittingDon, setSubmittingDon] = useState(false);

  // Form Distribusi ke Posyan
  const [distPosyan, setDistPosyan] = useState("Posyan SD Muhammadiyah Pundong");
  const [distKab, setDistKab] = useState("Bantul");
  const [distSpm, setDistSpm] = useState<SpmSector>("pangan");
  const [distItem, setDistItem] = useState("Paket Dapur Umum & Air Bersih (SIMULASI)");
  const [distQty, setDistQty] = useState("25");
  const [distAmountIdr, setDistAmountIdr] = useState("5000000");
  const [distBeneficiaries, setDistBeneficiaries] = useState("120");
  const [submittingDist, setSubmittingDist] = useState(false);

  // Form Pertanggungjawaban ke Pimpinan + Tembusan Pusat
  const [repNotes, setRepNotes] = useState(
    "Laporan harian penghimpunan & distribusi OMOR MDMC–Lazismu DIY (SIMULASI)."
  );
  const [submittingRep, setSubmittingRep] = useState(false);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/lazismu", { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as LazismuApiPayload;
        if (body.ok) setData(body);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const handleRecordDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingDon(true);
    setBanner(null);
    try {
      const res = await apiFetch("/api/v1/lazismu", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          donationType: donType,
          donorLabel: donorLabel.trim() || "Donatur Warga Muhammadiyah Fiktif",
          accountNumber,
          amountIdr: donType === "uang" ? Number(amountIdr) || 0 : 0,
          itemName: donType === "natura" ? itemName : undefined,
          quantity: donType === "natura" ? Number(quantity) || 0 : 0,
          unit: "paket",
          notes: donNotes,
        }),
      });
      const body = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setBanner({
          type: "error",
          message:
            body.error ??
            `Gagal mencatat donasi (HTTP ${res.status}). Gunakan peran Pengurus Lazismu PWM DIY atau Admin MDMC PP.`,
        });
        return;
      }
      setDonorLabel("");
      setDonNotes("");
      setBanner({
        type: "ok",
        message:
          "Donasi fiktif berhasil masuk buku Lazismu DIY dan langsung memperbarui Laporan Publik Harian.",
      });
      await loadSnapshot();
    } finally {
      setSubmittingDon(false);
    }
  };

  const handleRecordDistribution = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingDist(true);
    setBanner(null);
    try {
      const res = await apiFetch("/api/v1/lazismu/distributions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          posyanName: distPosyan,
          kabupaten: distKab,
          spmSector: distSpm,
          itemName: distItem,
          quantity: Number(distQty) || 0,
          unit: "paket",
          amountIdr: Number(distAmountIdr) || 0,
          beneficiariesCount: Number(distBeneficiaries) || 0,
          vulnerablePrioritized: true,
        }),
      });
      const body = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setBanner({
          type: "error",
          message: body.error ?? `Gagal mencatat distribusi (HTTP ${res.status}).`,
        });
        return;
      }
      setBanner({
        type: "ok",
        message:
          "Distribusi ke Posyan tercatat: stok & saldo berkurang konsisten dan otomatis tersinkron ke Monitoring MEAL (/meal).",
      });
      await loadSnapshot();
    } finally {
      setSubmittingDist(false);
    }
  };

  const handleSubmitAccountability = async () => {
    setSubmittingRep(true);
    setBanner(null);
    try {
      const res = await apiFetch("/api/v1/lazismu/report", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          submittedToUnit: "pwm_diy",
          notes: repNotes,
        }),
      });
      const body = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setBanner({
          type: "error",
          message:
            body.error ??
            `Gagal mengirim pertanggungjawaban (HTTP ${res.status}). Gunakan peran Pengurus Lazismu PWM DIY.`,
        });
        return;
      }
      setBanner({
        type: "ok",
        message:
          "Laporan pertanggungjawaban harian terkirim ke PWM DIY dengan tembusan resmi LPB (mdmc_pp) & Lazismu Pusat (lazismu_pp).",
      });
      await loadSnapshot();
    } finally {
      setSubmittingRep(false);
    }
  };

  const report = data?.dailyPublicReport ?? null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                SIMULASI · BAB 17 (15:00 WIB)
              </span>
              <span
                data-testid="lazismu-audit-lppk-badge"
                className="rounded border border-amber-400 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-950"
              >
                {report?.auditLppkBadge ?? "Diaudit LPPK: Belum"}
              </span>
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                SE PP 02/2013 · OMOR Satu Pintu
              </span>
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              Lazismu &amp; Logistik Kemanusiaan (`/lazismu`) — Transparansi Harian
            </h1>
            <p className="text-xs text-slate-600 max-w-3xl">
              Penghimpunan dana bencana mengalir satu pintu melalui rekening <strong>Lazismu (seluruh nomor rekening di bawah ini FIKTIF / SIMULASI)</strong>. Setiap penerimaan &amp; distribusi ke Posyan otomatis tercatat pada Laporan Publik Harian, dipertanggungjawabkan ke PWM DIY dengan tembusan <strong>LPB &amp; Lazismu Pusat</strong>, serta siap diaudit <strong>LPPK</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-mono font-bold text-slate-900">
              <Clock className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
              {data?.hhmm ?? "05:30"} WIB
            </span>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 print:hidden"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Cetak Laporan Publik Harian
            </button>
            <button
              type="button"
              onClick={() => void loadSnapshot()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 print:hidden"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Segarkan
            </button>
          </div>
        </div>

        {/* Kartu Rekening Fiktif Lazismu DIY */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {LAZISMU_FICTIVE_ACCOUNTS.map((acc) => (
            <div
              key={acc.id}
              data-testid={`lazismu-account-${acc.id}`}
              className="rounded-lg border border-orange-200 bg-orange-50/50 p-3.5 text-xs space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-orange-950">
                  <CreditCard className="h-3.5 w-3.5 text-orange-700" aria-hidden="true" />
                  {acc.bankName}
                </span>
                <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-950">
                  REKENING FIKTIF · SIMULASI
                </span>
              </div>
              <div className="font-mono text-sm font-extrabold text-slate-900">
                {acc.accountNumber}
              </div>
              <div className="text-[11px] font-semibold text-slate-700">
                {acc.accountHolder}
              </div>
              <p className="text-[10px] text-slate-600">{acc.purpose}</p>
            </div>
          ))}
        </div>
      </section>

      <DasarAturan decision="lazismu" compact />

      {banner && (
        <div
          role="status"
          data-testid="lazismu-feedback-banner"
          className={`rounded-lg border px-4 py-3 text-xs font-medium flex items-start gap-2 ${
            banner.type === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : "border-red-300 bg-red-50 text-red-950"
          }`}
        >
          {banner.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-700" aria-hidden="true" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {/* LAPORAN PUBLIK HARIAN SIAP CETAK */}
      {report && (
        <section
          data-testid="lazismu-daily-public-report"
          className="rounded-xl border-2 border-emerald-700/30 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Laporan Publik Harian Lazismu PWM DIY — {report.reportDate} ({report.hhmm} WIB)
              </h2>
              <p className="text-[11px] text-slate-600">
                {report.ruleRef} · Sidik Jejak Dunia: <code>{report.fingerprintShort}</code>
              </p>
            </div>
            <span className="rounded-full border border-amber-400 bg-amber-100 px-3 py-1 text-xs font-bold text-amber-950">
              {report.auditLppkBadge}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
              <div className="text-[10px] font-semibold uppercase text-emerald-900">
                Dana Masuk
              </div>
              <div
                data-testid="lazismu-cash-in"
                className="mt-1 text-sm font-extrabold text-emerald-950"
              >
                {fmtIdr(report.totalCashInIdr)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-600">
                Dana Tersalurkan
              </div>
              <div className="mt-1 text-sm font-extrabold text-slate-900">
                {fmtIdr(report.totalCashOutIdr)}
              </div>
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3">
              <div className="text-[10px] font-semibold uppercase text-blue-900">
                Saldo Dana Siap Salur
              </div>
              <div className="mt-1 text-sm font-extrabold text-blue-950">
                {fmtIdr(report.remainingCashIdr)}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
              <div className="text-[10px] font-semibold uppercase text-emerald-900">
                Natura Masuk
              </div>
              <div
                data-testid="lazismu-natura-in"
                className="mt-1 text-sm font-extrabold text-emerald-950"
              >
                {report.totalNaturaIn.toLocaleString("id-ID")} paket
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-600">
                Natura Tersalurkan
              </div>
              <div className="mt-1 text-sm font-extrabold text-slate-900">
                {report.totalNaturaOut.toLocaleString("id-ID")} paket
              </div>
            </div>
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3">
              <div className="text-[10px] font-semibold uppercase text-blue-900">
                Stok Natura Tersedia
              </div>
              <div className="mt-1 text-sm font-extrabold text-blue-950">
                {report.remainingNaturaPackages.toLocaleString("id-ID")} paket
              </div>
            </div>
          </div>

          {/* Pertanggungjawaban & Tembusan Pusat */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-slate-900">
                <Building2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Pertanggungjawaban: {report.accountabilityTo}
              </div>
              <p className="text-[11px] text-slate-700">
                <strong>Tembusan Wajib:</strong> {report.ccLabels.join(" · ")} |{" "}
                <strong>Penerima Manfaat Terlayani:</strong>{" "}
                {report.totalBeneficiariesServed.toLocaleString("id-ID")} jiwa di{" "}
                {report.posyanServedCount} Posyan
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <input
                type="text"
                value={repNotes}
                onChange={(e) => setRepNotes(e.target.value)}
                aria-label="Catatan laporan pertanggungjawaban"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs min-w-[240px]"
              />
              <button
                type="button"
                disabled={submittingRep}
                onClick={() => void handleSubmitAccountability()}
                data-testid="lazismu-submit-report-btn"
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {submittingRep
                  ? "Mengirim..."
                  : "Kirim Pertanggungjawaban & Tembusan Pusat"}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* FORM INPUT DONASI & DISTRIBUSI */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 print:hidden">
        {/* Form Catat Donasi */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <HandCoins className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              Catat Donasi Masuk (Uang / Natura)
            </h2>
            <span className="text-[11px] text-slate-500">
              Peran: <strong>{activeRole.jabatan}</strong>
            </span>
          </div>

          <form onSubmit={handleRecordDonation} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDonType("uang")}
                className={`rounded-md py-1.5 font-bold border ${
                  donType === "uang"
                    ? "bg-emerald-700 text-white border-emerald-700"
                    : "bg-slate-50 text-slate-700 border-slate-300"
                }`}
              >
                Donasi Uang (IDR)
              </button>
              <button
                type="button"
                onClick={() => setDonType("natura")}
                className={`rounded-md py-1.5 font-bold border ${
                  donType === "natura"
                    ? "bg-emerald-700 text-white border-emerald-700"
                    : "bg-slate-50 text-slate-700 border-slate-300"
                }`}
              >
                Donasi Natura (Paket)
              </button>
            </div>

            <div>
              <label htmlFor="lzm-f1" className="block font-semibold text-slate-700 mb-1">
                Donatur (Fiktif / Lembaga)
              </label>
              <input id="lzm-f1"
                type="text"
                required
                value={donorLabel}
                onChange={(e) => setDonorLabel(e.target.value)}
                placeholder="Contoh: Kantor Layanan Lazismu PDM Bantul (Fiktif)"
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
              />
            </div>

            <div>
              <label htmlFor="lzm-f2" className="block font-semibold text-slate-700 mb-1">
                Rekening Fiktif Lazismu DIY (Wajib berlabel SIMULASI)
              </label>
              <select id="lzm-f2"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
              >
                {LAZISMU_FICTIVE_ACCOUNTS.map((a) => (
                  <option key={a.id} value={a.accountNumber}>
                    {a.accountNumber}
                  </option>
                ))}
              </select>
            </div>

            {donType === "uang" ? (
              <div>
                <label htmlFor="lzm-f3" className="block font-semibold text-slate-700 mb-1">
                  Nominal Uang (Rp — SIMULASI)
                </label>
                <input id="lzm-f3"
                  type="number"
                  min={10000}
                  step={50000}
                  value={amountIdr}
                  onChange={(e) => setAmountIdr(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="lzm-f4" className="block font-semibold text-slate-700 mb-1">
                    Nama Barang / Paket Natura
                  </label>
                  <input id="lzm-f4"
                    type="text"
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label htmlFor="lzm-f5" className="block font-semibold text-slate-700 mb-1">
                    Jumlah (paket)
                  </label>
                  <input id="lzm-f5"
                    type="number"
                    min={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="lzm-f6" className="block font-semibold text-slate-700 mb-1">
                Catatan (Opsional)
              </label>
              <input id="lzm-f6"
                type="text"
                value={donNotes}
                onChange={(e) => setDonNotes(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
              />
            </div>

            <button
              type="submit"
              disabled={submittingDon}
              data-testid="lazismu-add-donation-btn"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Package className="h-3.5 w-3.5" aria-hidden="true" />
              {submittingDon ? "Mencatat..." : "Catat ke Buku Donasi Lazismu"}
            </button>
          </form>
        </section>

        {/* Form Distribusi ke Posyan */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Truck className="h-4 w-4 text-blue-700" aria-hidden="true" />
              Catat Distribusi Logistik ke Posyan (Reaksi W16 → MEAL)
            </h2>
            <Link
              href="/meal"
              className="text-[11px] font-semibold text-emerald-800 hover:underline"
            >
              Cek MEAL →
            </Link>
          </div>

          <form onSubmit={handleRecordDistribution} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor="lzm-f7" className="block font-semibold text-slate-700 mb-1">
                  Posyan Tujuan
                </label>
                <input id="lzm-f7"
                  type="text"
                  required
                  value={distPosyan}
                  onChange={(e) => setDistPosyan(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="lzm-f8" className="block font-semibold text-slate-700 mb-1">
                  Kabupaten
                </label>
                <select id="lzm-f8"
                  value={distKab}
                  onChange={(e) => setDistKab(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                >
                  <option value="Sleman">Sleman</option>
                  <option value="Bantul">Bantul</option>
                  <option value="Kota Yogyakarta">Kota Yogyakarta</option>
                  <option value="Kulon Progo">Kulon Progo</option>
                  <option value="Gunungkidul">Gunungkidul</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor="lzm-f9" className="block font-semibold text-slate-700 mb-1">
                  Sektor 4 SPM
                </label>
                <select id="lzm-f9"
                  value={distSpm}
                  onChange={(e) => setDistSpm(e.target.value as SpmSector)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                >
                  <option value="pangan">Pangan / Dapur Umum</option>
                  <option value="air_sanitasi">Air Bersih &amp; Sanitasi</option>
                  <option value="kesehatan">Kesehatan Darurat</option>
                  <option value="hunian">Hunian Sementara</option>
                </select>
              </div>
              <div>
                <label htmlFor="lzm-f10" className="block font-semibold text-slate-700 mb-1">
                  Uraian Paket / Bantuan
                </label>
                <input id="lzm-f10"
                  type="text"
                  required
                  value={distItem}
                  onChange={(e) => setDistItem(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="lzm-f11" className="block font-semibold text-slate-700 mb-1">
                  Jumlah Paket
                </label>
                <input id="lzm-f11"
                  type="number"
                  min={0}
                  value={distQty}
                  onChange={(e) => setDistQty(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="lzm-f12" className="block font-semibold text-slate-700 mb-1">
                  Dukungan Dana (Rp)
                </label>
                <input id="lzm-f12"
                  type="number"
                  min={0}
                  step={500000}
                  value={distAmountIdr}
                  onChange={(e) => setDistAmountIdr(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="lzm-f13" className="block font-semibold text-slate-700 mb-1">
                  Penerima (Jiwa)
                </label>
                <input id="lzm-f13"
                  type="number"
                  min={0}
                  value={distBeneficiaries}
                  onChange={(e) => setDistBeneficiaries(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingDist}
              data-testid="lazismu-add-dist-btn"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              {submittingDist
                ? "Menyalurkan..."
                : "Catat Distribusi & Sinkron ke MEAL"}
            </button>
          </form>
        </section>
      </div>

      {/* TABEL BUKU DONASI & TABEL DISTRIBUSI */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            Buku Donasi Masuk ({data?.donations.length ?? 0})
          </h2>
          {loading && !data ? (
            <div className="py-6 text-center text-xs text-slate-500">Memuat...</div>
          ) : data && data.donations.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-2.5 py-2">Jam</th>
                    <th className="px-2.5 py-2">Donatur (Fiktif)</th>
                    <th className="px-2.5 py-2">Jenis &amp; Nilai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.donations.map((d) => (
                    <tr key={d.id}>
                      <td className="px-2.5 py-2 font-mono text-slate-600">
                        {d.receivedAtWorldTime.slice(11, 16)}
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="font-semibold text-slate-900">{d.donorLabel}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {d.accountNumber}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 font-bold text-emerald-900">
                        {d.donationType === "uang"
                          ? fmtIdr(d.amountIdr)
                          : `${d.quantity} ${d.unit ?? "paket"} (${d.itemName})`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
              <ShieldAlert className="mx-auto h-5 w-5 text-slate-400 mb-1" aria-hidden="true" />
              Belum ada donasi pada pukul {data?.hhmm ?? "05:30"} WIB. Majukan jam dunia ke 15:00 WIB atau catat donasi baru di atas.
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            Riwayat Distribusi ke Posyan ({data?.distributions.length ?? 0})
          </h2>
          {data && data.distributions.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-2.5 py-2">Jam</th>
                    <th className="px-2.5 py-2">Posyan &amp; SPM</th>
                    <th className="px-2.5 py-2">Penyaluran</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.distributions.map((d) => (
                    <tr key={d.id}>
                      <td className="px-2.5 py-2 font-mono text-slate-600">
                        {d.distributedAtWorldTime.slice(11, 16)}
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="font-semibold text-slate-900">{d.posyanName}</div>
                        <div className="text-[10px] text-slate-500 uppercase">
                          {d.kabupaten} · SPM {d.spmSector} · {d.beneficiariesCount} jiwa
                        </div>
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="font-bold text-slate-900">
                          {d.quantity} {d.unit} ({d.itemName})
                        </div>
                        {d.amountIdr > 0 && (
                          <div className="text-[11px] font-semibold text-blue-900">
                            {fmtIdr(d.amountIdr)}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
              Belum ada distribusi logistik pada pukul {data?.hhmm ?? "05:30"} WIB.
            </div>
          )}

          {/* Riwayat Laporan Pertanggungjawaban */}
          {data && data.accountabilityReports.length > 0 && (
            <div className="border-t border-slate-100 pt-3 space-y-2">
              <h3 className="text-xs font-bold text-slate-800">
                Arsip Laporan Pertanggungjawaban Terkirim ({data.accountabilityReports.length})
              </h3>
              <ul className="space-y-1.5 text-[11px]">
                {data.accountabilityReports.map((r) => (
                  <li
                    key={r.id}
                    className="rounded border border-emerald-200 bg-emerald-50/50 p-2"
                  >
                    <div className="flex items-center justify-between font-bold text-emerald-950">
                      <span>Kepada: {r.submittedToLabel}</span>
                      <span>{r.auditLppkBadge}</span>
                    </div>
                    <div className="text-slate-700">
                      Tembusan: {r.ccLabels.join(" & ")} · Dana Masuk {fmtIdr(r.totalCashInIdr)}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
