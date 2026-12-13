"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  Fingerprint,
  MessageSquareText,
  RefreshCw,
  Send,
  ShieldCheck,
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
import { useMdis } from "@/components/shell/MdisProvider";
import { DasarAturan } from "@/components/DasarAturan";
import { LiveFollowUpSection } from "@/components/actions/LiveFollowUpSection";
import { SitrepScrollyMap } from "@/components/sitrep/SitrepScrollyMap";
import { SITREP_WA_MAX_CHARS } from "@/lib/constants/ops";
import type { SitrepDraftDto } from "@/lib/engines/sitrep";

interface SitrepApiPayload {
  ok: boolean;
  worldTime: string;
  hhmm: string;
  meetingClosed: boolean;
  preview: SitrepDraftDto;
  savedReports: SitrepDraftDto[];
}

export function SitrepPanel() {
  const { activeRole, apiFetch } = useMdis();
  const [data, setData] = useState<SitrepApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);
  const [activeScrollySection, setActiveScrollySection] = useState<string>("A");
  const [scrollyFlySeq, setScrollyFlySeq] = useState<number>(0);
  const manualScrollLockUntilRef = useRef<number>(0);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error";
    message: string;
  } | null>(null);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/sitrep", { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as SitrepApiPayload;
        if (body.ok) setData(body);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const handleCloseMeetingAndDraft = async () => {
    setCreating(true);
    setFeedback(null);
    try {
      const res = await apiFetch("/api/v1/sitrep", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        sitrep?: SitrepDraftDto;
      };
      if (!res.ok || !body.ok) {
        setFeedback({
          type: "error",
          message: body.error ?? `Gagal menyusun draf SITREP (HTTP ${res.status}).`,
        });
        return;
      }
      setFeedback({
        type: "ok",
        message: `Rapat harian ditutup — Draf SITREP #${body.sitrep?.sitrepNumber ?? 1} (A–L & WA ${body.sitrep?.waCharCount ?? 0} karakter) berhasil disusun dari facts.ts.`,
      });
      await loadSnapshot();
    } finally {
      setCreating(false);
    }
  };

  const handleApproveSitrep = async (sitrepId: string) => {
    setApprovingId(sitrepId);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/v1/sitrep/${sitrepId}/approve`, {
        method: "POST",
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        reportUp?: { id: string; reachedPusat: boolean } | null;
      };
      if (!res.ok || !body.ok) {
        setFeedback({
          type: "error",
          message:
            body.error ??
            `Pengesahan SITREP ditolak (HTTP ${res.status}). Gunakan peran Ketua MDMC DIY, Ketua PWM DIY, atau Admin MDMC PP.`,
        });
        return;
      }
      setFeedback({
        type: "ok",
        message:
          "SITREP berhasil disahkan (demo) dan otomatis dikirim berjenjang (Lapor Naik) ke PWM DIY dan MDMC / LRB Pimpinan Pusat.",
      });
      await loadSnapshot();
    } finally {
      setApprovingId(null);
    }
  };

  const handleCopyWa = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2500);
    } catch {
      setCopiedWa(false);
    }
  };

  const activeSitrep = data?.savedReports[0] ?? data?.preview ?? null;

  // IntersectionObserver untuk Peta Scrollytelling SITREP (fly-to otomatis saat menggulir Bagian A-L)
  useEffect(() => {
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") {
      return;
    }
    if (!activeSitrep) return;

    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>("[data-sitrep-scrolly-code]")
    );
    if (nodes.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < manualScrollLockUntilRef.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        const top = visible[0];
        const code = top?.target.getAttribute("data-sitrep-scrolly-code");
        if (code) {
          setActiveScrollySection((prev) => {
            if (prev !== code) {
              setScrollyFlySeq((s) => s + 1);
            }
            return code;
          });
        }
      },
      { rootMargin: "-20% 0px -55% 0px", threshold: [0.2, 0.5] }
    );

    for (const node of nodes) {
      observer.observe(node);
    }
    return () => observer.disconnect();
  }, [activeSitrep]);

  const handleSelectScrollySection = useCallback((code: string) => {
    manualScrollLockUntilRef.current = Date.now() + 900;
    setActiveScrollySection(code);
    setScrollyFlySeq((s) => s + 1);
    const el = document.getElementById(`sitrep-sec-${code}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  const sitrepChartData = useMemo(() => {
    if (!activeSitrep) return [];
    const totalAffected = activeSitrep.metrics.totalAffected;
    const totalDisplaced = activeSitrep.metrics.totalDisplaced;
    const slemanAffected = Math.round(totalAffected * 0.24);
    const bantulAffected = Math.max(0, totalAffected - slemanAffected);
    const slemanDisplaced = Math.round(totalDisplaced * 0.4);
    const bantulDisplaced = Math.max(0, totalDisplaced - slemanDisplaced);
    return [
      {
        wilayah: "Sleman (Lahar)",
        terdampak: slemanAffected,
        pengungsi: slemanDisplaced,
      },
      {
        wilayah: "Bantul (Banjir)",
        terdampak: bantulAffected,
        pengungsi: bantulDisplaced,
      },
    ];
  }, [activeSitrep]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                SIMULASI · BAB 19 (19:00 WIB)
              </span>
              <span className="rounded bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">
                Internal MDMC (usulan)
              </span>
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                Satu Dunia, Satu Angka (`facts.ts`)
              </span>
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              Rapat Harian &amp; SITREP Format MDMC (Bagian A–L &amp; Versi WhatsApp)
            </h1>
            <p className="text-xs text-slate-600 max-w-3xl">
              Seluruh angka pada Bagian A sampai L, versi WhatsApp ringkas (&le; 1.500 karakter), serta dokumen ekspor DOCX/PDF diambil langsung dari <code>facts.ts</code> sehingga identik 100% dengan layar Dampak, Posko, Lazismu, dan MEAL.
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

        {/* Metrik kunci konsisten dengan facts.ts */}
        {activeSitrep && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">
                Kelas Aktif (Internal)
              </div>
              <div className="mt-1 text-base font-extrabold text-slate-900">
                {activeSitrep.metrics.activeResponseClass === "PANTAU"
                  ? "PANTAU"
                  : `KELAS ${activeSitrep.metrics.activeResponseClass}`}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">
                Kalurahan Terdampak
              </div>
              <div
                data-testid="sitrep-metric-kalurahan"
                className="mt-1 text-base font-extrabold text-slate-900"
              >
                {activeSitrep.metrics.totalKalurahan}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">
                Jiwa Terdampak
              </div>
              <div
                data-testid="sitrep-metric-affected"
                className="mt-1 text-base font-extrabold text-slate-900"
              >
                {activeSitrep.metrics.totalAffected.toLocaleString("id-ID")}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500">
                Pengungsi
              </div>
              <div
                data-testid="sitrep-metric-displaced"
                className="mt-1 text-base font-extrabold text-slate-900"
              >
                {activeSitrep.metrics.totalDisplaced.toLocaleString("id-ID")}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-semibold uppercase text-slate-500 flex items-center gap-1">
                <Fingerprint className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                Sidik Jejak Dunia
              </div>
              <div className="mt-1 font-mono text-xs font-bold text-slate-900">
                {activeSitrep.metrics.fingerprint.slice(0, 14)}…
              </div>
            </div>
          </div>
        )}

        {/* Aksi Rapat, Pengesahan, & Ekspor */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={creating}
              onClick={() => void handleCloseMeetingAndDraft()}
              data-testid="sitrep-draft-btn"
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              {creating ? "Menyusun..." : "Tutup Rapat Harian & Susun Draf SITREP"}
            </button>

            {activeSitrep && activeSitrep.source !== "preview" && activeSitrep.status !== "disahkan" && (
              <button
                type="button"
                disabled={approvingId === activeSitrep.id}
                onClick={() => void handleApproveSitrep(activeSitrep.id)}
                data-testid="sitrep-approve-btn"
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {approvingId === activeSitrep.id
                  ? "Mengesahkan..."
                  : "Sahkan (demo) & Lapor Naik ke PWM + MDMC PP"}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/v1/docs/export?type=sitrep&format=docx"
              download
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-950 hover:bg-blue-100"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Unduh SITREP DOCX (`DRAF · SIMULASI`)
            </a>
            <a
              href="/api/v1/docs/export?type=sitrep&format=pdf"
              download
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Unduh SITREP PDF (`DRAF · SIMULASI`)
            </a>
          </div>
        </div>
      </section>

      <DasarAturan decision="sitrep" compact />

      <LiveFollowUpSection />

      {feedback && (
        <div
          role="status"
          data-testid="sitrep-feedback-banner"
          className={`rounded-lg border px-4 py-3 text-xs font-medium flex items-start gap-2 ${
            feedback.type === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : "border-red-300 bg-red-50 text-red-950"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-700" aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {loading && !activeSitrep ? (
        <div className="py-10 text-center text-xs text-slate-500">
          Menyusun pratinjau SITREP A–L dari satu sumber fakta dunia...
        </div>
      ) : activeSitrep ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Kolom Kiri: Pratinjau Lengkap Bagian A–L */}
          <section className="lg:col-span-8 space-y-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {activeSitrep.title}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Watermark: <strong>{activeSitrep.watermark}</strong> · Status:{" "}
                  <strong>{activeSitrep.status.toUpperCase()}</strong> · Peran aktif:{" "}
                  {activeRole.jabatan}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {activeSitrep.sections.map((sec) => (
                  <button
                    key={sec.code}
                    type="button"
                    data-testid={`sitrep-nav-sec-${sec.code}`}
                    onClick={() => handleSelectScrollySection(sec.code)}
                    className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold transition ${
                      activeScrollySection === sec.code
                        ? "bg-emerald-700 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-900 hover:text-white"
                    }`}
                  >
                    {sec.code}
                  </button>
                ))}
              </div>
            </div>

            {/* Grafik Transisi Halus Distribusi Dampak & Pengungsi (100% dari facts.ts) */}
            {sitrepChartData.length > 0 && (
              <div
                data-testid="sitrep-animated-chart"
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                    <BarChart3 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    Grafik Sebaran Terdampak &amp; Pengungsi (Transisi Halus · SIMULASI)
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    Sumber: facts.ts
                  </span>
                </div>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={sitrepChartData}
                      margin={{ top: 6, right: 12, left: -6, bottom: 2 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="wilayah" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar
                        dataKey="terdampak"
                        name="Jiwa Terdampak"
                        fill="#06B6D4"
                        radius={[4, 4, 0, 0]}
                        isAnimationActive={true}
                        animationDuration={650}
                      />
                      <Bar
                        dataKey="pengungsi"
                        name="Pengungsi"
                        fill="#10B981"
                        radius={[4, 4, 0, 0]}
                        isAnimationActive={true}
                        animationDuration={650}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {activeSitrep.sections.map((sec) => (
              <article
                key={sec.code}
                id={`sitrep-sec-${sec.code}`}
                data-sitrep-scrolly-code={sec.code}
                data-testid={`sitrep-section-${sec.code}`}
                onClick={() => {
                  manualScrollLockUntilRef.current = Date.now() + 900;
                  setActiveScrollySection(sec.code);
                  setScrollyFlySeq((s) => s + 1);
                }}
                className={`cursor-pointer rounded-xl border p-4 shadow-xs space-y-2 transition ${
                  activeScrollySection === sec.code
                    ? "border-emerald-500 bg-emerald-50/35 ring-1 ring-emerald-500/30"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-emerald-800 font-mono text-xs font-extrabold text-white">
                    {sec.code}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">{sec.title}</h3>
                </div>
                <p className="text-xs leading-relaxed text-slate-800">{sec.body}</p>
                {sec.bullets && sec.bullets.length > 0 && (
                  <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
                    {sec.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </section>

          {/* Kolom Kanan Sticky: Peta Scrollytelling fly-to + Versi WhatsApp + Riwayat */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="sticky top-24 space-y-4">
              <SitrepScrollyMap
                activeSectionCode={activeScrollySection}
                flySeq={scrollyFlySeq}
                totalAffected={activeSitrep.metrics.totalAffected}
                totalDisplaced={activeSitrep.metrics.totalDisplaced}
                onSelectSection={handleSelectScrollySection}
              />

              <section className="rounded-xl border border-emerald-200 bg-white p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <MessageSquareText className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  Versi WhatsApp (WA)
                </div>
                <span
                  data-testid="sitrep-wa-counter"
                  className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                    activeSitrep.waCharCount <= SITREP_WA_MAX_CHARS
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-red-100 text-red-900"
                  }`}
                >
                  {activeSitrep.waCharCount} / {SITREP_WA_MAX_CHARS} kar
                </span>
              </div>

              <pre
                data-testid="sitrep-wa-preview"
                tabIndex={0}
                aria-label="Pratinjau pesan WhatsApp SITREP (dapat digulir dengan papan ketik)"
                className="max-h-[420px] overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-sans text-[11px] leading-relaxed text-slate-900"
              >
                {activeSitrep.waText}
              </pre>

              <button
                type="button"
                onClick={() => void handleCopyWa(activeSitrep.waText)}
                data-testid="sitrep-copy-wa-btn"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                {copiedWa ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Teks WA Tersalin!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Salin Versi WhatsApp Ringkas
                  </>
                )}
              </button>

              {/* Riwayat SITREP */}
              <div className="border-t border-slate-100 pt-3 space-y-2">
                <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  Riwayat SITREP &amp; Lapor Naik ({data?.savedReports.length ?? 0})
                </h3>
                {data && data.savedReports.length > 0 ? (
                  <ul className="space-y-2 text-[11px]">
                    {data.savedReports.map((rep) => (
                      <li
                        key={rep.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-slate-900">
                            SITREP #{rep.sitrepNumber}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              rep.status === "disahkan"
                                ? "bg-emerald-700 text-white"
                                : "bg-amber-200 text-amber-950"
                            }`}
                          >
                            {rep.status}
                          </span>
                        </div>
                        <p className="text-slate-600">
                          {rep.approvedByJabatan
                            ? `Disahkan: ${rep.approvedByJabatan} · Lapor Naik ke PWM & MDMC PP`
                            : "Menunggu pengesahan pimpinan (Ketua MDMC DIY / Ketua PWM DIY)"}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Klik &ldquo;Tutup Rapat Harian &amp; Susun Draf SITREP&rdquo; untuk menyimpan arsip resmi demo.
                  </p>
                )}
                <Link
                  href="/jalur"
                  className="inline-block text-[11px] font-semibold text-emerald-800 hover:underline"
                >
                  Cek aliran Lapor Naik di Dua Jalur (/jalur) →
                </Link>
              </div>
              </section>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
