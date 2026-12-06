"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  CloudOff,
  Clock,
  RefreshCw,
  Send,
  ShieldCheck,
  UploadCloud,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { useAppMode } from "@/contexts/AppModeContext";
import type { FieldReportDto } from "@/lib/engines/assessment";

const DRAFT_KEY = "mdis_field_report_draft_v1";
const QUEUE_KEY = "mdis_field_report_offline_queue_v1";

interface FieldDraftForm {
  kalurahan: string;
  kapanewon: string;
  kabupaten: string;
  hazardType: string;
  reporterName: string;
  reporterUnit: string;
  severity: "rendah" | "sedang" | "tinggi";
  summary: string;
}

interface QueuedFieldReport extends FieldDraftForm {
  clientTempId: string;
  queuedAt: string;
}

const DEFAULT_FORM: FieldDraftForm = {
  kalurahan: "Glagaharjo",
  kapanewon: "Cangkringan",
  kabupaten: "Sleman",
  hazardType: "lahar_dingin",
  reporterName: "Rizki Pratama (Relawan Fiktif)",
  reporterUnit: "PRM Glagaharjo / Relawan MDMC Sleman",
  severity: "tinggi",
  summary: "",
};

interface FieldApiPayload {
  ok: boolean;
  worldTime: string;
  hhmm: string;
  items: FieldReportDto[];
  pendingCount: number;
  verifiedCount: number;
}

export function FieldReportPanel() {
  const { activeRole, apiFetch } = useMdis();
  const { mode: appMode } = useAppMode();
  const [data, setData] = useState<FieldApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<FieldDraftForm>(DEFAULT_FORM);
  const [queue, setQueue] = useState<QueuedFieldReport[]>([]);
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error" | "warn";
    message: string;
  } | null>(null);

  const isOfflineMode = simulateOffline || !browserOnline;

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/field", { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as FieldApiPayload;
        if (body.ok) setData(body);
      }
    } catch {
      // Tetap aman saat offline
    } finally {
      setLoading(false);
    }
  }, []);

  // Muat draf & antrean luring dari localStorage
  useEffect(() => {
    try {
      const savedDraft = window.localStorage.getItem(DRAFT_KEY);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft) as Partial<FieldDraftForm>;
        setForm((prev) => ({ ...prev, ...parsed }));
      }
      const savedQueue = window.localStorage.getItem(QUEUE_KEY);
      if (savedQueue) {
        const parsedQ = JSON.parse(savedQueue) as QueuedFieldReport[];
        if (Array.isArray(parsedQ)) setQueue(parsedQ);
      }
    } catch {
      // Abaikan jika storage tidak tersedia
    }
    setBrowserOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    void loadSnapshot();
  }, [loadSnapshot]);

  // Simpan otomatis draf ke localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    } catch {
      // Abaikan
    }
  }, [form]);

  const persistQueue = useCallback((nextQueue: QueuedFieldReport[]) => {
    setQueue(nextQueue);
    try {
      window.localStorage.setItem(QUEUE_KEY, JSON.stringify(nextQueue));
    } catch {
      // Abaikan
    }
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    if (queue.length === 0 || isOfflineMode) return;
    setSyncing(true);
    setFeedback(null);
    const remaining: QueuedFieldReport[] = [];
    let syncedCount = 0;

    for (const item of queue) {
      try {
        const res = await apiFetch("/api/v1/field", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...item, mode: appMode }),
        });
        if (res.ok) {
          syncedCount += 1;
        } else {
          remaining.push(item);
        }
      } catch {
        remaining.push(item);
      }
    }

    persistQueue(remaining);
    await loadSnapshot();
    setSyncing(false);

    if (syncedCount > 0) {
      setFeedback({
        type: "ok",
        message: `${syncedCount} laporan dari antrean luring berhasil disinkronkan ke server MDIS.`,
      });
    } else if (remaining.length > 0) {
      setFeedback({
        type: "warn",
        message:
          "Sinkronisasi belum berhasil (periksa peran aktif atau koneksi). Laporan tetap aman di penyimpanan lokal.",
      });
    }
  }, [apiFetch, appMode, isOfflineMode, loadSnapshot, persistQueue, queue]);

  // Sinkronisasi otomatis ketika koneksi browser kembali online
  useEffect(() => {
    const onOnline = () => {
      setBrowserOnline(true);
    };
    const onOffline = () => {
      setBrowserOnline(false);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!isOfflineMode && queue.length > 0) {
      void syncOfflineQueue();
    }
  }, [isOfflineMode, queue.length, syncOfflineQueue]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (form.summary.trim().length < 10) {
      setFeedback({
        type: "error",
        message: "Ringkasan kejadian lapangan minimal 10 karakter.",
      });
      return;
    }

    const tempId = `fld_offline_${Date.now()}_${form.kalurahan.toLowerCase()}`;

    if (isOfflineMode) {
      const nextItem: QueuedFieldReport = {
        ...form,
        clientTempId: tempId,
        queuedAt: data?.hhmm ? `${data.hhmm} WIB` : "Luring",
      };
      persistQueue([nextItem, ...queue]);
      setForm({ ...form, summary: "" });
      setFeedback({
        type: "warn",
        message:
          "Perangkat dalam mode luring — laporan disimpan aman di antrean lokal (localStorage) dan akan tersinkron otomatis saat daring.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch("/api/v1/field", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, clientTempId: tempId, mode: appMode }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        report?: FieldReportDto;
      };
      if (!res.ok || !body.ok) {
        setFeedback({
          type: "error",
          message: body.error ?? `Gagal mengirim laporan (HTTP ${res.status}).`,
        });
        return;
      }

      setForm({ ...form, summary: "" });
      setFeedback({
        type: "ok",
        message:
          "Laporan lapangan terkirim (status: menunggu verifikasi Koordinator Lapangan/Operator MDMC).",
      });
      await loadSnapshot();
    } catch {
      const nextItem: QueuedFieldReport = {
        ...form,
        clientTempId: tempId,
        queuedAt: data?.hhmm ? `${data.hhmm} WIB` : "Luring",
      };
      persistQueue([nextItem, ...queue]);
      setFeedback({
        type: "warn",
        message:
          "Koneksi terputus saat mengirim — laporan diamankan ke antrean luring lokal.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (reportId: string) => {
    setVerifyingId(reportId);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/v1/field/${reportId}/verify`, {
        method: "POST",
      });
      const body = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setFeedback({
          type: "error",
          message:
            body.error ??
            `Verifikasi ditolak (HTTP ${res.status}). Ganti peran ke Koordinator Lapangan atau Operator MDMC.`,
        });
        return;
      }
      setFeedback({
        type: "ok",
        message:
          "Laporan lapangan berhasil diverifikasi berjenjang menjadi kejadian terkonfirmasi.",
      });
      await loadSnapshot();
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                SIMULASI · BAB 6 (08:10 WIB)
              </span>
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                Siap Luring (localStorage + Sinkron Otomatis)
              </span>
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              Laporan Lapangan Relawan (`/field`) &amp; Verifikasi Berjenjang
            </h1>
            <p className="text-xs text-slate-600 max-w-3xl">
              Relawan PRM/MDMC dapat mengirim laporan awal kejadian meskipun sinyal terputus. Alur verifikasi berjenjang oleh Koordinator Lapangan / Operator MDMC mencegah data mentah langsung memicu pengerahan salah sasaran.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-mono font-bold text-slate-900">
              <Clock className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
              {data?.hhmm ?? "05:30"} WIB
            </span>
            <button
              type="button"
              onClick={() => setSimulateOffline((v) => !v)}
              data-testid="toggle-field-offline"
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition ${
                isOfflineMode
                  ? "border-amber-400 bg-amber-100 text-amber-950"
                  : "border-emerald-300 bg-emerald-50 text-emerald-900"
              }`}
            >
              {isOfflineMode ? (
                <>
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  Mode Luring Aktif
                </>
              ) : (
                <>
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                  Daring (Simulasi)
                </>
              )}
            </button>
            <Link
              href="/asesmen"
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Lanjut Kaji Cepat I–X
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          data-testid="field-feedback-banner"
          className={`rounded-lg border px-4 py-3 text-xs font-medium flex items-start gap-2 ${
            feedback.type === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : feedback.type === "warn"
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-red-300 bg-red-50 text-red-950"
          }`}
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Antrean Luring Lokal */}
      {queue.length > 0 && (
        <section className="rounded-xl border border-amber-300 bg-amber-50/80 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
              <CloudOff className="h-4 w-4 text-amber-700" aria-hidden="true" />
              Antrean Luring Lokal ({queue.length} laporan menunggu sinkronisasi)
            </div>
            <button
              type="button"
              disabled={isOfflineMode || syncing}
              onClick={() => void syncOfflineQueue()}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
              {syncing ? "Menyinkronkan..." : "Sinkronkan Sekarang"}
            </button>
          </div>
          <ul className="space-y-1 text-xs text-amber-900">
            {queue.map((q) => (
              <li key={q.clientTempId} className="rounded bg-white/80 px-2.5 py-1.5 border border-amber-200">
                <strong>
                  {q.kalurahan}, {q.kabupaten}
                </strong>{" "}
                ({q.hazardType}) — {q.summary}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Form Input Laporan Lapangan */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Kirim Laporan Lapangan Baru
              </h2>
              <p className="text-[11px] text-slate-500">
                Peran aktif: <strong>{activeRole.jabatan}</strong> ({activeRole.unit}) · Draf tersimpan otomatis di perangkat.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setForm({
                  kalurahan: "Kepuharjo",
                  kapanewon: "Cangkringan",
                  kabupaten: "Sleman",
                  hazardType: "lahar_dingin",
                  reporterName: "Bagus Setiawan (Relawan Fiktif)",
                  reporterUnit: "PRM Kepuharjo / Relawan MDMC Sleman",
                  severity: "tinggi",
                  summary:
                    "Aliran lahar dingin membawa bongkahan batu besar di jalur tambang Kali Gendol; 25 keluarga dusun selatan bersiap evakuasi (SIMULASI).",
                })
              }
              className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              Isi Contoh Demo
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="fld-kab" className="block font-semibold text-slate-700 mb-1">
                  Kabupaten/Kota
                </label>
                <select
                  id="fld-kab"
                  value={form.kabupaten}
                  onChange={(e) => setForm({ ...form, kabupaten: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-slate-900"
                >
                  <option value="Sleman">Sleman</option>
                  <option value="Bantul">Bantul</option>
                  <option value="Kota Yogyakarta">Kota Yogyakarta</option>
                  <option value="Kulon Progo">Kulon Progo</option>
                  <option value="Gunungkidul">Gunungkidul</option>
                </select>
              </div>
              <div>
                <label htmlFor="fld-kap" className="block font-semibold text-slate-700 mb-1">
                  Kapanewon/Kemantren
                </label>
                <input
                  id="fld-kap"
                  type="text"
                  value={form.kapanewon}
                  onChange={(e) => setForm({ ...form, kapanewon: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="fld-kal" className="block font-semibold text-slate-700 mb-1">
                  Kalurahan
                </label>
                <input
                  id="fld-kal"
                  type="text"
                  required
                  value={form.kalurahan}
                  onChange={(e) => setForm({ ...form, kalurahan: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="fld-haz" className="block font-semibold text-slate-700 mb-1">
                  Jenis Bahaya
                </label>
                <select
                  id="fld-haz"
                  value={form.hazardType}
                  onChange={(e) => setForm({ ...form, hazardType: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-slate-900"
                >
                  <option value="lahar_dingin">Lahar Dingin</option>
                  <option value="banjir">Banjir</option>
                  <option value="longsor">Tanah Longsor</option>
                  <option value="gempa">Gempa Bumi</option>
                  <option value="erupsi">Erupsi Gunungapi</option>
                  <option value="cuaca_ekstrem">Cuaca Ekstrem</option>
                  <option value="kekeringan">Kekeringan</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="fld-rep" className="block font-semibold text-slate-700 mb-1">
                  Pelapor (Nama Fiktif)
                </label>
                <input
                  id="fld-rep"
                  type="text"
                  value={form.reporterName}
                  onChange={(e) => setForm({ ...form, reporterName: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="fld-sev" className="block font-semibold text-slate-700 mb-1">
                  Tingkat Keparahan Awal
                </label>
                <select
                  id="fld-sev"
                  value={form.severity}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      severity: e.target.value as FieldDraftForm["severity"],
                    })
                  }
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-slate-900"
                >
                  <option value="rendah">Rendah</option>
                  <option value="sedang">Sedang</option>
                  <option value="tinggi">Tinggi / Mendesak</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="fld-sum" className="block font-semibold text-slate-700 mb-1">
                Uraian Kondisi Lapangan
              </label>
              <textarea
                id="fld-sum"
                rows={4}
                required
                value={form.summary}
                onChange={(e) => setForm({ ...form, summary: e.target.value })}
                placeholder="Laporkan kondisi aliran sungai, akses jalan/jembatan, kebutuhan evakuasi awal..."
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              data-testid="submit-field-report-btn"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {isOfflineMode
                ? "Simpan ke Antrean Luring (localStorage)"
                : submitting
                  ? "Mengirim..."
                  : "Kirim Laporan Lapangan"}
            </button>
          </form>
        </section>

        {/* Daftar Laporan Masuk & Verifikasi */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Antrean Laporan Lapangan &amp; Status Verifikasi
              </h2>
              <p className="text-[11px] text-slate-500">
                Menunggu verifikasi: <strong>{data?.pendingCount ?? 0}</strong> · Terverifikasi:{" "}
                <strong>{data?.verifiedCount ?? 0}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadSnapshot()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Muat Ulang
            </button>
          </div>

          {loading && !data ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Memuat laporan lapangan...
            </div>
          ) : data && data.items.length > 0 ? (
            <div className="space-y-3">
              {data.items.map((item) => {
                const isVerified = item.status === "terverifikasi";
                return (
                  <article
                    key={item.id}
                    data-testid={`field-report-card-${item.id}`}
                    className={`rounded-lg border p-3.5 space-y-2 ${
                      isVerified
                        ? "border-emerald-200 bg-emerald-50/40"
                        : "border-amber-300 bg-amber-50/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                              isVerified
                                ? "bg-emerald-700 text-white"
                                : "bg-amber-600 text-white"
                            }`}
                          >
                            {isVerified ? "Terverifikasi" : "Menunggu Verifikasi"}
                          </span>
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-800">
                            {item.hazardType}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">
                            {item.submittedAtWorldTime.slice(11, 16)} WIB
                          </span>
                        </div>
                        <h3 className="mt-1 text-xs font-bold text-slate-900">
                          Kal. {item.kalurahan}, Kap. {item.kapanewon}, Kab. {item.kabupaten}
                        </h3>
                        <p className="text-[11px] text-slate-600">
                          Pelapor: {item.reporterName} ({item.reporterUnit})
                        </p>
                      </div>

                      {!isVerified ? (
                        <button
                          type="button"
                          disabled={verifyingId === item.id}
                          onClick={() => void handleVerify(item.id)}
                          data-testid={`verify-field-btn-${item.id}`}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          {verifyingId === item.id ? "Memverifikasi..." : "Verifikasi"}
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {item.verifiedByJabatan ?? "Koordinator MDMC"}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-800 leading-relaxed">{item.summary}</p>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
              <ShieldCheck className="mx-auto h-6 w-6 text-slate-400 mb-1" aria-hidden="true" />
              Belum ada laporan lapangan pada pukul {data?.hhmm ?? "05:30"} WIB. Majukan jam dunia ke 08:10 WIB atau kirim laporan uji melalui formulir di samping.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
