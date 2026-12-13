"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  HeartHandshake,
  Megaphone,
  MessageCircleWarning,
  PackageCheck,
  RefreshCw,
  Send,
  ShieldAlert,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { DasarAturan } from "@/components/DasarAturan";
import type {
  FeedbackCategory,
  FeedbackStatus,
  MealAndHoaxSnapshot,
} from "@/lib/engines/meal";

interface MealApiPayload extends MealAndHoaxSnapshot {
  ok: boolean;
}

const VULNERABLE_OPTIONS = [
  { id: "lansia", label: "Lansia" },
  { id: "disabilitas", label: "Penyandang Disabilitas" },
  { id: "ibu_hamil_menyusui", label: "Ibu Hamil & Menyusui" },
  { id: "anak", label: "Anak-anak & Balita" },
] as const;

export function MealPanel() {
  const { activeRole, apiFetch } = useMdis();
  const searchParams = useSearchParams();
  const urlTab = searchParams.get("tab");
  const [data, setData] = useState<MealApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"meal" | "hoax" | "monitoring">(() =>
    urlTab === "meal" || urlTab === "hoax" || urlTab === "monitoring"
      ? urlTab
      : "meal"
  );
  const [banner, setBanner] = useState<{
    type: "ok" | "error";
    message: string;
  } | null>(null);

  // Form umpan balik MEAL baru
  const [fbPosyan, setFbPosyan] = useState("Posyan SD Muhammadiyah Cangkringan");
  const [fbKab, setFbKab] = useState("Sleman");
  const [fbCategory, setFbCategory] = useState<FeedbackCategory>("keluhan");
  const [fbReporter, setFbReporter] = useState("Warga Penyintas Fiktif");
  const [fbTopic, setFbTopic] = useState("");
  const [fbDetail, setFbDetail] = useState("");
  const [fbGroups, setFbGroups] = useState<string[]>(["lansia", "disabilitas"]);
  const [fbAdjust, setFbAdjust] = useState("");
  const [submittingFb, setSubmittingFb] = useState(false);

  // Form tindak lanjut umpan balik
  const [responseNotes, setResponseNotes] = useState<Record<string, string>>({});
  const [updatingFbId, setUpdatingFbId] = useState<string | null>(null);

  // Form hoaks baru & klarifikasi
  const [hoaxTitle, setHoaxTitle] = useState("");
  const [hoaxChannel, setHoaxChannel] = useState("Grup pesan warga (SIMULASI)");
  const [hoaxExcerpt, setHoaxExcerpt] = useState("");
  const [hoaxRef, setHoaxRef] = useState(
    "Verifikasi silang Poskor MDMC & status resmi PVMBG/BMKG"
  );
  const [clarifyDrafts, setClarifyDrafts] = useState<Record<string, string>>({});
  const [busyHoaxId, setBusyHoaxId] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/meal", { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as MealApiPayload;
        if (body.ok) {
          setData(body);
          setClarifyDrafts((prev) => {
            const next = { ...prev };
            for (const h of body.hoaxItems) {
              if (!next[h.id]) {
                next[h.id] = h.publishedClarification ?? h.clarificationDraft;
              }
            }
            return next;
          });
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const toggleGroup = (id: string) => {
    setFbGroups((prev) =>
      prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]
    );
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingFb(true);
    setBanner(null);
    try {
      const res = await apiFetch("/api/v1/meal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          posyanName: fbPosyan,
          kabupaten: fbKab,
          category: fbCategory,
          reporterLabel: fbReporter,
          topic: fbTopic,
          detail: fbDetail,
          vulnerableGroups: fbGroups,
          needsAdjustment: fbAdjust || undefined,
        }),
      });
      const body = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setBanner({
          type: "error",
          message: body.error ?? `Gagal mencatat umpan balik (HTTP ${res.status}).`,
        });
        return;
      }
      setFbTopic("");
      setFbDetail("");
      setFbAdjust("");
      setBanner({
        type: "ok",
        message:
          "Umpan balik warga berhasil masuk antrean akuntabilitas MEAL dengan rujukan Fikih Kebencanaan (FIKIH-RENTAN).",
      });
      await loadSnapshot();
    } finally {
      setSubmittingFb(false);
    }
  };

  const handleUpdateFeedbackStatus = async (
    feedbackId: string,
    status: FeedbackStatus
  ) => {
    setUpdatingFbId(feedbackId);
    setBanner(null);
    const note =
      responseNotes[feedbackId]?.trim() ||
      (status === "selesai"
        ? "Tindak lanjut selesai dilaksanakan tim Posyan & diverifikasi koordinator lapangan."
        : "Sedang ditindaklanjuti oleh tim WASH, Logistik, dan Psikososial Posyan.");

    try {
      const res = await apiFetch(`/api/v1/meal/feedback/${feedbackId}/status`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status, responseNote: note }),
      });
      const body = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setBanner({
          type: "error",
          message:
            body.error ??
            `Gagal memperbarui status (HTTP ${res.status}). Gunakan peran Koordinator Lapangan atau Operator MDMC.`,
        });
        return;
      }
      setBanner({
        type: "ok",
        message: `Status umpan balik warga diperbarui menjadi '${status.toUpperCase()}'.`,
      });
      await loadSnapshot();
    } finally {
      setUpdatingFbId(null);
    }
  };

  const handleCreateHoax = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const res = await apiFetch("/api/v1/meal/hoax", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        rumorTitle: hoaxTitle,
        channel: hoaxChannel,
        rumorExcerpt: hoaxExcerpt,
        verificationRef: hoaxRef,
      }),
    });
    const body = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !body.ok) {
      setBanner({
        type: "error",
        message: body.error ?? `Gagal mencatat laporan isu (HTTP ${res.status}).`,
      });
      return;
    }
    setHoaxTitle("");
    setHoaxExcerpt("");
    setBanner({
      type: "ok",
      message: "Laporan isu/hoaks tercatat di Panel Data-Informasi Poskor.",
    });
    await loadSnapshot();
  };

  const handlePublishClarification = async (hoaxId: string) => {
    setBusyHoaxId(hoaxId);
    setBanner(null);
    try {
      const res = await apiFetch(`/api/v1/meal/hoax/${hoaxId}/clarify`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clarificationText: clarifyDrafts[hoaxId] ?? "",
        }),
      });
      const body = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setBanner({
          type: "error",
          message:
            body.error ?? `Gagal menerbitkan klarifikasi (HTTP ${res.status}).`,
        });
        return;
      }
      setBanner({
        type: "ok",
        message:
          "Klarifikasi Data-Informasi Poskor (SIMULASI) berhasil diterbitkan dan tercatat di log audit.",
      });
      await loadSnapshot();
    } finally {
      setBusyHoaxId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                SIMULASI · BAB 12 (HOAKS 10:40) &amp; BAB 18 (MEAL 16:30)
              </span>
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                Rujukan Fikih Kebencanaan (FIKIH-RENTAN)
              </span>
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              MEAL (Suara Warga &amp; Kelompok Rentan) + Panel Hoaks Data-Informasi (`/meal`)
            </h1>
            <p className="text-xs text-slate-600 max-w-3xl">
              Mengelola akuntabilitas kepada penyintas (keluhan, saran, apresiasi), prioritas kelompok rentan berdasarkan <strong>Fikih Kebencanaan Munas Tarjih XXIX</strong>, monitoring distribusi logistik Posyan, serta klarifikasi hoaks oleh Data-Informasi Poskor.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-mono font-bold text-slate-900">
              <Clock className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
              {data?.hhmm ?? "05:30"} WIB
            </span>
            <button
              type="button"
              onClick={() => void loadSnapshot()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Segarkan
            </button>
          </div>
        </div>

        {/* Kartu Kutipan Fikih Kebencanaan (selalu terlihat menonjol) */}
        {data?.fikihCitation && (
          <div
            data-testid="meal-fikih-citation"
            className="rounded-lg border border-emerald-300 bg-emerald-50/70 p-4 space-y-1.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                <BookOpenCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                {data.fikihCitation.docTitle} ({data.fikihCitation.refId})
              </div>
              <span className="rounded bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-emerald-900 border border-emerald-200">
                {data.fikihCitation.citation}
              </span>
            </div>
            <blockquote className="border-l-2 border-emerald-600 pl-3 text-xs italic text-slate-800 leading-relaxed">
              &ldquo;{data.fikihCitation.quoteText}&rdquo;
            </blockquote>
            <p className="text-[10px] text-emerald-900/80">
              {data.fikihCitation.disclaimer}
            </p>
          </div>
        )}

        {/* Navigasi 3 Tab MEAL */}
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setActiveTab("meal")}
            data-testid="meal-tab-feedback"
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold ${
              activeTab === "meal"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <HeartHandshake className="h-3.5 w-3.5" aria-hidden="true" />
            Antrean Suara Warga &amp; Kelompok Rentan ({data?.feedbackQueue.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("hoax")}
            data-testid="meal-tab-hoax"
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold ${
              activeTab === "hoax"
                ? "bg-red-700 text-white"
                : "bg-red-50 text-red-900 border border-red-200 hover:bg-red-100"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            Panel Hoaks Data-Informasi ({data?.hoaxItems.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("monitoring")}
            data-testid="meal-tab-monitoring"
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold ${
              activeTab === "monitoring"
                ? "bg-emerald-800 text-white"
                : "bg-emerald-50 text-emerald-900 border border-emerald-200 hover:bg-emerald-100"
            }`}
          >
            <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Monitoring Distribusi Posyan ({data?.distributionMonitoring.length ?? 0})
          </button>
        </div>
      </section>

      <DasarAturan decision="meal" compact />

      {banner && (
        <div
          role="status"
          data-testid="meal-feedback-banner"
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

      {/* TAB 1: ANTREAN UMPAN BALIK WARGA & KELOMPOK RENTAN */}
      {activeTab === "meal" && (
        <div className="space-y-6">
          {/* Statistik Kelompok Rentan */}
          {data?.vulnerableSummary.available && (
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  Total Kelompok Rentan
                </div>
                <div className="mt-1 text-lg font-extrabold text-emerald-900">
                  {data.vulnerableSummary.totalRentan.toLocaleString("id-ID")}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  Anak &amp; Balita
                </div>
                <div className="mt-1 text-lg font-extrabold text-slate-900">
                  {data.vulnerableSummary.totalAnak.toLocaleString("id-ID")}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  Lansia
                </div>
                <div className="mt-1 text-lg font-extrabold text-slate-900">
                  {data.vulnerableSummary.lansia.toLocaleString("id-ID")}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  Ibu Hamil / Menyusui
                </div>
                <div className="mt-1 text-lg font-extrabold text-slate-900">
                  {data.vulnerableSummary.ibuHamilMenyusui.toLocaleString("id-ID")}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  Penyandang Disabilitas
                </div>
                <div className="mt-1 text-lg font-extrabold text-slate-900">
                  {data.vulnerableSummary.disabilitas.toLocaleString("id-ID")}
                </div>
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Form Input Umpan Balik Warga */}
            <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
                Catat Umpan Balik Warga (Keluhan / Saran / Apresiasi)
              </h2>
              <form onSubmit={handleSubmitFeedback} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label htmlFor="mea-f1" className="block font-semibold text-slate-700 mb-1">
                      Posyan
                    </label>
                    <input id="mea-f1"
                      type="text"
                      required
                      value={fbPosyan}
                      onChange={(e) => setFbPosyan(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label htmlFor="mea-f2" className="block font-semibold text-slate-700 mb-1">
                      Kategori
                    </label>
                    <select id="mea-f2"
                      value={fbCategory}
                      onChange={(e) =>
                        setFbCategory(e.target.value as FeedbackCategory)
                      }
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                    >
                      <option value="keluhan">Keluhan</option>
                      <option value="saran">Saran Perbaikan</option>
                      <option value="apresiasi">Apresiasi</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label htmlFor="mea-f3" className="block font-semibold text-slate-700 mb-1">
                      Kabupaten
                    </label>
                    <select id="mea-f3"
                      value={fbKab}
                      onChange={(e) => setFbKab(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                    >
                      <option value="Sleman">Sleman</option>
                      <option value="Bantul">Bantul</option>
                      <option value="Kota Yogyakarta">Kota Yogyakarta</option>
                      <option value="Kulon Progo">Kulon Progo</option>
                      <option value="Gunungkidul">Gunungkidul</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="mea-f4" className="block font-semibold text-slate-700 mb-1">
                      Pelapor (Fiktif / Anonim)
                    </label>
                    <input id="mea-f4"
                      type="text"
                      value={fbReporter}
                      onChange={(e) => setFbReporter(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="mea-f5" className="block font-semibold text-slate-700 mb-1">
                    Topik Umpan Balik
                  </label>
                  <input id="mea-f5"
                    type="text"
                    required
                    value={fbTopic}
                    onChange={(e) => setFbTopic(e.target.value)}
                    placeholder="Contoh: Akses air bersih & jalur ramah lansia"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>

                <div>
                  <label htmlFor="mea-f6" className="block font-semibold text-slate-700 mb-1">
                    Uraian Suara Warga
                  </label>
                  <textarea id="mea-f6"
                    rows={3}
                    required
                    value={fbDetail}
                    onChange={(e) => setFbDetail(e.target.value)}
                    placeholder="Sampaikan keluhan, saran, atau apresiasi penyintas..."
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>

                <div>
                  <span className="block font-semibold text-slate-700 mb-1">
                    Prioritas Kelompok Rentan (Fikih Kebencanaan)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {VULNERABLE_OPTIONS.map((opt) => (
                      <label
                        key={opt.id}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px]"
                      >
                        <input
                          type="checkbox"
                          checked={fbGroups.includes(opt.id)}
                          onChange={() => toggleGroup(opt.id)}
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="mea-f7" className="block font-semibold text-slate-700 mb-1">
                    Usulan Penyesuaian Kebutuhan (Opsional)
                  </label>
                  <input id="mea-f7"
                    type="text"
                    value={fbAdjust}
                    onChange={(e) => setFbAdjust(e.target.value)}
                    placeholder="Contoh: Tambah tangki air 15 L/org/hari & kursi tunggu lansia"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingFb}
                  data-testid="meal-submit-feedback-btn"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  {submittingFb ? "Menyimpan..." : "Masukkan ke Antrean MEAL"}
                </button>
              </form>
            </section>

            {/* Antrean Umpan Balik */}
            <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Antrean Akuntabilitas MEAL ({data?.feedbackQueue.length ?? 0})
                </h2>
                <span className="text-[11px] text-slate-500">
                  Peran aktif: <strong>{activeRole.jabatan}</strong>
                </span>
              </div>

              {loading && !data ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  Memuat antrean MEAL...
                </div>
              ) : data && data.feedbackQueue.length > 0 ? (
                <div className="space-y-3">
                  {data.feedbackQueue.map((fb) => (
                    <article
                      key={fb.id}
                      data-testid={`meal-feedback-item-${fb.id}`}
                      className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                                fb.status === "selesai"
                                  ? "bg-emerald-700 text-white"
                                  : fb.status === "diproses"
                                    ? "bg-blue-700 text-white"
                                    : "bg-amber-500 text-slate-950"
                              }`}
                            >
                              {fb.status}
                            </span>
                            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-800">
                              {fb.category}
                            </span>
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                              {fb.fikihRef}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              {fb.submittedAtWorldTime.slice(11, 16)} WIB
                            </span>
                          </div>
                          <h3 className="mt-1 font-bold text-slate-900">{fb.topic}</h3>
                          <p className="text-[11px] text-slate-600">
                            {fb.posyanName} ({fb.kabupaten}) · {fb.reporterLabel}
                          </p>
                        </div>
                      </div>

                      <p className="text-slate-800 leading-relaxed">{fb.detail}</p>

                      {fb.vulnerableGroups.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {fb.vulnerableGroups.map((g) => (
                            <span
                              key={g}
                              className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-semibold text-purple-900"
                            >
                              Prioritas: {g}
                            </span>
                          ))}
                        </div>
                      )}

                      {fb.needsAdjustment && (
                        <div className="rounded bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-950">
                          <strong>Penyesuaian Kebutuhan:</strong> {fb.needsAdjustment}
                        </div>
                      )}

                      {fb.responseNote && (
                        <div className="rounded bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] text-emerald-950">
                          <strong>Tindak Lanjut ({fb.handledByJabatan ?? "Koordinator"}):</strong>{" "}
                          {fb.responseNote}
                        </div>
                      )}

                      {fb.status !== "selesai" && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={responseNotes[fb.id] ?? ""}
                            onChange={(e) =>
                              setResponseNotes((prev) => ({
                                ...prev,
                                [fb.id]: e.target.value,
                              }))
                            }
                            placeholder="Catatan tindak lanjut Posyan..."
                            className="flex-1 min-w-[180px] rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                          />
                          <button
                            type="button"
                            disabled={updatingFbId === fb.id}
                            onClick={() => void handleUpdateFeedbackStatus(fb.id, "diproses")}
                            className="rounded bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                          >
                            Proses
                          </button>
                          <button
                            type="button"
                            disabled={updatingFbId === fb.id}
                            onClick={() => void handleUpdateFeedbackStatus(fb.id, "selesai")}
                            className="rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            Tandai Selesai
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                  Belum ada umpan balik warga pada pukul {data?.hhmm ?? "05:30"} WIB. Majukan jam dunia ke 16:30 WIB atau tambahkan lewat formulir di samping.
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: PANEL HOAKS DATA-INFORMASI (BAB 12) */}
      {activeTab === "hoax" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="lg:col-span-7 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <MessageCircleWarning className="h-4 w-4 text-red-700" aria-hidden="true" />
              Laporan Isu &amp; Klarifikasi Data-Informasi Poskor (Bab 12 · 10:40 WIB)
            </h2>

            {data && data.hoaxItems.length > 0 ? (
              data.hoaxItems.map((h) => (
                <article
                  key={h.id}
                  data-testid={`hoax-item-${h.id}`}
                  className="rounded-xl border border-red-200 bg-white p-4 shadow-xs space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                            h.factStatus === "KLARIFIKASI_TERBIT"
                              ? "bg-emerald-700 text-white"
                              : "bg-red-700 text-white"
                          }`}
                        >
                          {h.factStatus === "KLARIFIKASI_TERBIT"
                            ? "KLARIFIKASI TERBIT"
                            : "TERINDIKASI HOAKS"}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {h.detectedAtWorldTime.slice(11, 16)} WIB · {h.channel}
                        </span>
                      </div>
                      <h3 className="mt-1 text-sm font-bold text-slate-900">
                        {h.rumorTitle}
                      </h3>
                    </div>
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                      SIMULASI
                    </span>
                  </div>

                  <p className="text-slate-700">{h.rumorExcerpt}</p>
                  <div className="rounded bg-blue-50 border border-blue-200 px-3 py-2 text-[11px] text-blue-950">
                    <strong>Cek Fakta Silang:</strong> {h.verificationRef}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="mea-f8" className="block font-semibold text-slate-800">
                      Naskah Klarifikasi Data-Informasi Poskor:
                    </label>
                    <textarea id="mea-f8"
                      rows={3}
                      value={clarifyDrafts[h.id] ?? h.clarificationDraft}
                      onChange={(e) =>
                        setClarifyDrafts((prev) => ({
                          ...prev,
                          [h.id]: e.target.value,
                        }))
                      }
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {h.publishedAtWorldTime ? (
                        <span className="text-[11px] font-semibold text-emerald-800">
                          Diterbitkan pukul {h.publishedAtWorldTime.slice(11, 16)} WIB oleh{" "}
                          {h.publishedByJabatan ?? "Operator Data-Informasi"}
                        </span>
                      ) : (
                        <span className="text-[11px] text-amber-800">
                          Status: Draf klarifikasi menunggu penerbitan
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={busyHoaxId === h.id}
                        onClick={() => void handlePublishClarification(h.id)}
                        data-testid={`publish-clarify-btn-${h.id}`}
                        className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                        {busyHoaxId === h.id
                          ? "Menerbitkan..."
                          : "Terbitkan Klarifikasi Data-Informasi"}
                      </button>
                    </div>
                  </div>
                </article>
              ))
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
                Belum ada hoaks terdeteksi pada pukul {data?.hhmm ?? "05:30"} WIB. Majukan jam dunia ke 10:40 WIB atau laporkan isu baru di panel kanan.
              </div>
            )}
          </section>

          <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 h-fit">
            <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
              Catat Laporan Isu / Rumor Baru
            </h2>
            <form onSubmit={handleCreateHoax} className="space-y-3 text-xs">
              <div>
                <label htmlFor="mea-f9" className="block font-semibold text-slate-700 mb-1">
                  Judul Isu / Pesan Berantai
                </label>
                <input id="mea-f9"
                  type="text"
                  required
                  value={hoaxTitle}
                  onChange={(e) => setHoaxTitle(e.target.value)}
                  placeholder="Contoh: Pesan palsu bendungan jebol"
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="mea-f10" className="block font-semibold text-slate-700 mb-1">
                  Kanal Beredar
                </label>
                <input id="mea-f10"
                  type="text"
                  value={hoaxChannel}
                  onChange={(e) => setHoaxChannel(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="mea-f11" className="block font-semibold text-slate-700 mb-1">
                  Kutipan Pesan Berantai
                </label>
                <textarea id="mea-f11"
                  rows={3}
                  required
                  value={hoaxExcerpt}
                  onChange={(e) => setHoaxExcerpt(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="mea-f12" className="block font-semibold text-slate-700 mb-1">
                  Rujukan Verifikasi Silang
                </label>
                <input id="mea-f12"
                  type="text"
                  value={hoaxRef}
                  onChange={(e) => setHoaxRef(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-md bg-red-700 px-3 py-2 text-xs font-bold text-white hover:bg-red-800"
              >
                Catat Isu &amp; Susun Draf Klarifikasi
              </button>
            </form>
          </section>
        </div>
      )}

      {/* TAB 3: MONITORING DISTRIBUSI POSYAN */}
      {activeTab === "monitoring" && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Monitoring Distribusi Logistik &amp; SPM ke Posyan (Reaksi W16)
              </h2>
              <p className="text-[11px] text-slate-500">
                Tersinkronisasi otomatis dengan pencatatan distribusi Lazismu &amp; logistik di modul <code>/lazismu</code>.
              </p>
            </div>
            <Link
              href="/lazismu"
              className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Catat Distribusi di /lazismu →
            </Link>
          </div>

          {data && data.distributionMonitoring.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Waktu</th>
                    <th className="px-3 py-2 font-semibold">Posyan &amp; Kab</th>
                    <th className="px-3 py-2 font-semibold">Sektor SPM</th>
                    <th className="px-3 py-2 font-semibold">Barang / Paket</th>
                    <th className="px-3 py-2 font-semibold">Jumlah</th>
                    <th className="px-3 py-2 font-semibold">Penerima Manfaat</th>
                    <th className="px-3 py-2 font-semibold">Prioritas Rentan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.distributionMonitoring.map((d) => (
                    <tr key={d.id}>
                      <td className="px-3 py-2 font-mono text-slate-600">
                        {d.distributedAtWorldTime.slice(11, 16)} WIB
                      </td>
                      <td className="px-3 py-2 font-semibold text-slate-900">
                        {d.posyanName}{" "}
                        <span className="font-normal text-slate-500">({d.kabupaten})</span>
                      </td>
                      <td className="px-3 py-2 uppercase text-[11px] font-semibold text-slate-700">
                        {d.spmSector}
                      </td>
                      <td className="px-3 py-2 text-slate-800">{d.itemName}</td>
                      <td className="px-3 py-2 font-bold text-slate-900">
                        {d.quantity.toLocaleString("id-ID")} {d.unit}
                      </td>
                      <td className="px-3 py-2 text-slate-800">
                        {d.beneficiariesCount.toLocaleString("id-ID")} jiwa
                      </td>
                      <td className="px-3 py-2">
                        {d.vulnerablePrioritized ? (
                          <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                            YA (FIKIH-RENTAN)
                          </span>
                        ) : (
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                            Umum
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
              Belum ada distribusi tercatat pada pukul {data?.hhmm ?? "05:30"} WIB. Majukan jam dunia ke 15:00 WIB atau catat distribusi di `/lazismu`.
            </div>
          )}
        </section>
      )}
    </div>
  );
}
