"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  CloudOff,
  Plus,
  Radio,
  Send,
  Trash2,
  UploadCloud,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { DasarAturan } from "@/components/DasarAturan";
import {
  ASSESSMENT_SECTIONS_ORDER,
  evaluateConditionalAlerts,
  type AssessmentSectionKey,
} from "@/lib/constants/ops";
import type {
  AssessmentDto,
  AssessmentSectionsPayload,
} from "@/lib/engines/assessment";

const DRAFT_KEY = "mdis_asesmen_ix_draft_v1";
const QUEUE_KEY = "mdis_asesmen_ix_offline_queue_v1";

const SECTION_TITLES: Record<AssessmentSectionKey, string> = {
  I: "I. Identitas Kejadian",
  II: "II. Lokasi Terdampak",
  III: "III. Korban & Pilah Gender/Usia",
  IV: "IV. Infrastruktur & Sinyal",
  V: "V. Pengungsian & Evakuasi",
  VI: "VI. Kebutuhan 4 SPM",
  VII: "VII. Layanan Publik & Ekonomi",
  VIII: "VIII. Kondisi AUM & Warga",
  IX: "IX. Kapasitas Lokal & MDMC",
  X: "X. Rekomendasi & Lapor Naik",
};

function createDefaultSections(): AssessmentSectionsPayload {
  return {
    I: {
      kejadianTitle: "Kaji Cepat Lahar Dingin Koridor Merapi (Sleman)",
      waktuKejadian: "2026-12-07T08:10:00+07:00",
      jenisBencana: "lahar_dingin",
      kabupaten: "Sleman",
      statusResmiPemerintah: "",
    },
    II: {
      affectedAreas: [
        {
          kalurahan: "Glagaharjo",
          kapanewon: "Cangkringan",
          aksesJalan: "Jembatan dusun tertimbun pasir lahar",
        },
        {
          kalurahan: "Kepuharjo",
          kapanewon: "Cangkringan",
          aksesJalan: "Terbatas — dialihkan lewat selatan",
        },
      ],
    },
    III: {
      lakiLaki: 320,
      perempuan: 336,
      anakBalita: 196,
      lansia: 92,
      ibuHamilMenyusui: 26,
      disabilitas: 16,
      mengungsi: 656,
      lukaRingan: 7,
      lukaBerat: 2,
      meninggal: 0,
      hilang: 0,
    },
    IV: {
      jembatanRusak: 2,
      jalanPutusKm: 1.8,
      listrikPadam: false,
      airBersihTerganggu: true,
      sinyalSeluler: "terganggu",
    },
    V: {
      evacuationSites: [
        {
          namaTitik: "SD Muhammadiyah Cangkringan (SIMULASI)",
          jiwa: 360,
          kapasitas: 450,
          airDanJamban: "Perlu tambahan tandon air 15 L/org/hari",
        },
      ],
    },
    VI: {
      pangan: "1.968 porsi/hari dapur umum",
      kesehatan: "Tim medis RS PKU Gamping & Klinik Cangkringan",
      hunian: "2.296 m² ruang hunian layak (Sphere 2018 BERSUMBER)",
      airSanitasi: "9.840 L/hari air bersih & 33 jamban darurat",
    },
    VII: {
      pasarTerganggu: true,
      puskesmasBeroperasi: true,
      sekolahUmumLibur: 4,
      catatanEkonomi: "Aktivitas pertanian & jalur angkut lereng selatan terhenti sementara.",
    },
    VIII: {
      aumImpacts: [
        {
          namaAum: "SD Muhammadiyah Cangkringan",
          kategori: "sekolah",
          kondisi: "Aman di luar zona bahaya — layak jadi Posyan",
          wargaMuhammadiyahTerdampak: 140,
        },
        {
          namaAum: "Klinik Pratama Muhammadiyah Cangkringan",
          kategori: "kesehatan",
          kondisi: "Beroperasi penuh — titik triase awal",
          wargaMuhammadiyahTerdampak: 18,
        },
      ],
    },
    IX: {
      relawanLokalAktif: 84,
      logistikAwalTersedia: "120 paket sembako, 2 dapur umum, 5 ambulans",
      pdmHasMdmc: true,
    },
    X: {
      rekomendasiTindakLanjut:
        "Usulkan Kelas Respons C kepada PDM Sleman, buka Poskorda di GDM Sleman, dan kirim Lapor Naik berjenjang PDM → PWM → MDMC PP.",
      usulanSkala: "Kelas C (Daerah Sleman) — Internal MDMC (usulan)",
    },
  };
}

interface QueuedAssessment {
  clientTempId: string;
  kabupaten: string;
  originUnitId: string;
  hazardType: string;
  windowHours: string;
  sections: AssessmentSectionsPayload;
}

interface AssessmentsApiPayload {
  ok: boolean;
  worldTime: string;
  hhmm: string;
  items: AssessmentDto[];
  totalSubmitted: number;
}

export function AssessmentPanel() {
  const { activeRole, apiFetch } = useMdis();
  const searchParams = useSearchParams();
  const urlTab = searchParams.get("tab");
  const [data, setData] = useState<AssessmentsApiPayload | null>(null);
  const [sections, setSections] = useState<AssessmentSectionsPayload>(() =>
    createDefaultSections()
  );
  const [activeTab, setActiveTab] = useState<AssessmentSectionKey>(() =>
    urlTab && (ASSESSMENT_SECTIONS_ORDER as readonly string[]).includes(urlTab)
      ? (urlTab as AssessmentSectionKey)
      : "I"
  );
  const [originUnitId, setOriginUnitId] = useState("mdmc_pdm_sleman");
  const [windowHours, setWindowHours] = useState("3-12 jam");
  const [queue, setQueue] = useState<QueuedAssessment[]>([]);
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error" | "warn";
    message: string;
  } | null>(null);

  const isOfflineMode = simulateOffline || !browserOnline;
  const conditionalAlerts = evaluateConditionalAlerts(sections);

  const loadSnapshot = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/asesmen", { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as AssessmentsApiPayload;
        if (body.ok) setData(body);
      }
    } catch {
      // Aman saat offline
    }
  }, []);

  useEffect(() => {
    try {
      const rawDraft = window.localStorage.getItem(DRAFT_KEY);
      if (rawDraft) {
        const parsed = JSON.parse(rawDraft) as AssessmentSectionsPayload;
        if (parsed && parsed.I && parsed.VIII && parsed.X) {
          setSections(parsed);
        }
      }
      const rawQ = window.localStorage.getItem(QUEUE_KEY);
      if (rawQ) {
        const parsedQ = JSON.parse(rawQ) as QueuedAssessment[];
        if (Array.isArray(parsedQ)) setQueue(parsedQ);
      }
    } catch {
      // Abaikan
    }
    setBrowserOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    void loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(sections));
    } catch {
      // Abaikan
    }
  }, [sections]);

  const persistQueue = useCallback((nextQueue: QueuedAssessment[]) => {
    setQueue(nextQueue);
    try {
      window.localStorage.setItem(QUEUE_KEY, JSON.stringify(nextQueue));
    } catch {
      // Abaikan
    }
  }, []);

  const syncQueue = useCallback(async () => {
    if (queue.length === 0 || isOfflineMode) return;
    setSyncing(true);
    const remaining: QueuedAssessment[] = [];
    let synced = 0;

    for (const item of queue) {
      try {
        const res = await apiFetch("/api/v1/asesmen", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(item),
        });
        if (res.ok) synced += 1;
        else remaining.push(item);
      } catch {
        remaining.push(item);
      }
    }

    persistQueue(remaining);
    await loadSnapshot();
    setSyncing(false);

    if (synced > 0) {
      setFeedback({
        type: "ok",
        message: `${synced} formulir Asesmen I–X dari antrean luring berhasil disinkronkan dan memicu Lapor Naik hingga MDMC PP.`,
      });
    }
  }, [apiFetch, isOfflineMode, loadSnapshot, persistQueue, queue]);

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!isOfflineMode && queue.length > 0) {
      void syncQueue();
    }
  }, [isOfflineMode, queue.length, syncQueue]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const payload: QueuedAssessment = {
      clientTempId: `asm_offline_${Date.now()}`,
      kabupaten: sections.I.kabupaten,
      originUnitId,
      hazardType: sections.I.jenisBencana,
      windowHours,
      sections,
    };

    if (isOfflineMode) {
      persistQueue([payload, ...queue]);
      setFeedback({
        type: "warn",
        message:
          "Mode luring aktif — Formulir Asesmen I–X diamankan di localStorage dan akan dikirim otomatis (termasuk Lapor Naik ke PP) saat daring.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch("/api/v1/asesmen", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        reportUp?: { reachedPusat: boolean; fallbackTriggered: boolean } | null;
      };
      if (!res.ok || !body.ok) {
        setFeedback({
          type: "error",
          message: body.error ?? `Gagal mengirim asesmen (HTTP ${res.status}).`,
        });
        return;
      }

      const fallbackNote = body.reportUp?.fallbackTriggered
        ? " (Fallback PWM R-PDB-KAJICEPAT-ALT otomatis aktif!)"
        : "";
      setFeedback({
        type: "ok",
        message: `Formulir Asesmen I–X berhasil dikirim dan Lapor Naik mengalir berjenjang PDM → PWM → MDMC PP${fallbackNote}.`,
      });
      await loadSnapshot();
    } catch {
      persistQueue([payload, ...queue]);
      setFeedback({
        type: "warn",
        message:
          "Jaringan terputus — Formulir Asesmen I–X tersimpan ke antrean luring lokal.",
      });
    } finally {
      setSubmitting(false);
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
                SIMULASI · BAB 7 (08:30 WIB)
              </span>
              <span className="rounded bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-900">
                Kaji Cepat 3–12 Jam · Bagian I–X Lengkap
              </span>
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              Formulir Asesmen MDMC Bagian I–X (`/asesmen`) &amp; Lapor Naik
            </h1>
            <p className="text-xs text-slate-600 max-w-3xl">
              Mencakup pilah gender/usia (Bagian III), logika bersyarat sinyal putus &amp; fallback PWM, tabel berulang lokasi/pengungsian, serta <strong>Bagian VIII kondisi Amal Usaha Muhammadiyah (AUM) &amp; warga Persyarikatan</strong>. Tersimpan luring otomatis di perangkat.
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
              data-testid="toggle-asesmen-offline"
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold ${
                isOfflineMode
                  ? "border-amber-400 bg-amber-100 text-amber-950"
                  : "border-emerald-300 bg-emerald-50 text-emerald-900"
              }`}
            >
              {isOfflineMode ? (
                <>
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  Luring Lokal
                </>
              ) : (
                <>
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                  Daring (Simulasi)
                </>
              )}
            </button>
            <Link
              href="/jalur"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Lihat Jejak Lapor Naik
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          data-testid="asesmen-feedback-banner"
          className={`rounded-lg border px-4 py-3 text-xs font-medium flex items-start gap-2 ${
            feedback.type === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : feedback.type === "warn"
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-red-300 bg-red-50 text-red-950"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{feedback.message}</span>
        </div>
      )}

      {queue.length > 0 && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
            <CloudOff className="h-4 w-4 text-amber-700" aria-hidden="true" />
            {queue.length} formulir Asesmen I–X tersimpan di antrean luring lokal.
          </div>
          <button
            type="button"
            disabled={isOfflineMode || syncing}
            onClick={() => void syncQueue()}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
            {syncing ? "Menyinkronkan..." : "Sinkronkan Antrean"}
          </button>
        </section>
      )}

      {/* Peringatan Logika Bersyarat */}
      {conditionalAlerts.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
            <Radio className="h-4 w-4 text-amber-700" aria-hidden="true" />
            Logika Bersyarat Aktif ({conditionalAlerts.length})
          </div>
          <ul className="list-disc pl-5 text-xs text-amber-950 space-y-1">
            {conditionalAlerts.map((alert, idx) => (
              <li key={idx}>{alert}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Navigasi Tab I - X */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
          <div className="flex flex-wrap gap-1.5 border-b border-slate-100 pb-3">
            {ASSESSMENT_SECTIONS_ORDER.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                data-testid={`asesmen-tab-${key}`}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === key
                    ? "bg-slate-900 text-white"
                    : key === "VIII"
                      ? "bg-emerald-50 text-emerald-900 border border-emerald-200 hover:bg-emerald-100"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {SECTION_TITLES[key]}
              </button>
            ))}
          </div>

          {/* BAGIAN I */}
          {activeTab === "I" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div className="sm:col-span-2">
                <label htmlFor="asm-f1" className="block font-semibold text-slate-700 mb-1">
                  Judul Kejadian &amp; Kaji Cepat
                </label>
                <input id="asm-f1"
                  type="text"
                  value={sections.I.kejadianTitle}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      I: { ...sections.I, kejadianTitle: e.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="asm-f2" className="block font-semibold text-slate-700 mb-1">
                  Kabupaten / Kota
                </label>
                <select id="asm-f2"
                  value={sections.I.kabupaten}
                  onChange={(e) => {
                    const kab = e.target.value;
                    setSections({
                      ...sections,
                      I: { ...sections.I, kabupaten: kab },
                    });
                    if (kab === "Bantul") setOriginUnitId("mdmc_pdm_bantul");
                    else if (kab === "Sleman") setOriginUnitId("mdmc_pdm_sleman");
                  }}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5"
                >
                  <option value="Sleman">Sleman</option>
                  <option value="Bantul">Bantul</option>
                  <option value="Kota Yogyakarta">Kota Yogyakarta</option>
                  <option value="Kulon Progo">Kulon Progo</option>
                  <option value="Gunungkidul">Gunungkidul</option>
                </select>
              </div>
              <div>
                <label htmlFor="asm-f3" className="block font-semibold text-slate-700 mb-1">
                  Jenis Bencana (7 Profil MDIS)
                </label>
                <select id="asm-f3"
                  value={sections.I.jenisBencana}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      I: { ...sections.I, jenisBencana: e.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5"
                >
                  <option value="lahar_dingin">Lahar Dingin</option>
                  <option value="banjir">Banjir</option>
                  <option value="longsor">Longsor</option>
                  <option value="gempa">Gempa Bumi</option>
                  <option value="erupsi">Erupsi</option>
                  <option value="cuaca_ekstrem">Cuaca Ekstrem</option>
                  <option value="kekeringan">Kekeringan</option>
                </select>
              </div>
              <div>
                <label htmlFor="asm-f4" className="block font-semibold text-slate-700 mb-1">
                  Jendela Kaji Cepat
                </label>
                <select id="asm-f4"
                  value={windowHours}
                  onChange={(e) => setWindowHours(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5"
                >
                  <option value="3-12 jam">3–12 jam pertama (Kaji Cepat)</option>
                  <option value="12-24 jam">12–24 jam (Pemutakhiran)</option>
                  <option value="24-72 jam">24–72 jam (Operasi Awal)</option>
                </select>
              </div>
              <div>
                <label htmlFor="asm-f5" className="block font-semibold text-blue-900 mb-1">
                  Status Resmi BMKG/PVMBG/BPBD (Input Manual Terpisah)
                </label>
                <input id="asm-f5"
                  type="text"
                  value={sections.I.statusResmiPemerintah}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      I: { ...sections.I, statusResmiPemerintah: e.target.value },
                    })
                  }
                  placeholder="Kosongkan bila belum ada penetapan resmi pemerintah"
                  className="w-full rounded-md border border-blue-300 bg-blue-50/40 px-3 py-1.5"
                />
              </div>
            </div>
          )}

          {/* BAGIAN II */}
          {activeTab === "II" && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-slate-800">
                  Tabel Berulang Wilayah Terdampak ({sections.II.affectedAreas.length} baris)
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setSections({
                      ...sections,
                      II: {
                        affectedAreas: [
                          ...sections.II.affectedAreas,
                          { kalurahan: "", kapanewon: "", aksesJalan: "" },
                        ],
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  Tambah Wilayah
                </button>
              </div>
              {sections.II.affectedAreas.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    placeholder="Kalurahan"
                    value={row.kalurahan}
                    onChange={(e) => {
                      const next = [...sections.II.affectedAreas];
                      next[idx] = { ...row, kalurahan: e.target.value };
                      setSections({ ...sections, II: { affectedAreas: next } });
                    }}
                    className="sm:col-span-3 rounded border border-slate-300 px-2 py-1"
                  />
                  <input
                    type="text"
                    placeholder="Kapanewon"
                    value={row.kapanewon}
                    onChange={(e) => {
                      const next = [...sections.II.affectedAreas];
                      next[idx] = { ...row, kapanewon: e.target.value };
                      setSections({ ...sections, II: { affectedAreas: next } });
                    }}
                    className="sm:col-span-3 rounded border border-slate-300 px-2 py-1"
                  />
                  <input
                    type="text"
                    placeholder="Kondisi Akses Jalan/Jembatan"
                    value={row.aksesJalan}
                    onChange={(e) => {
                      const next = [...sections.II.affectedAreas];
                      next[idx] = { ...row, aksesJalan: e.target.value };
                      setSections({ ...sections, II: { affectedAreas: next } });
                    }}
                    className="sm:col-span-5 rounded border border-slate-300 px-2 py-1"
                  />
                  <button
                    type="button"
                    disabled={sections.II.affectedAreas.length <= 1}
                    onClick={() => {
                      const next = sections.II.affectedAreas.filter((_, i) => i !== idx);
                      setSections({ ...sections, II: { affectedAreas: next } });
                    }}
                    aria-label="Hapus baris wilayah"
                    className="sm:col-span-1 inline-flex items-center justify-center rounded border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* BAGIAN III */}
          {activeTab === "III" && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              {(
                [
                  ["lakiLaki", "Laki-laki"],
                  ["perempuan", "Perempuan"],
                  ["anakBalita", "Anak & Balita"],
                  ["lansia", "Lansia"],
                  ["ibuHamilMenyusui", "Ibu Hamil & Menyusui"],
                  ["disabilitas", "Penyandang Disabilitas"],
                  ["mengungsi", "Total Pengungsi"],
                  ["lukaRingan", "Luka Ringan"],
                  ["lukaBerat", "Luka Berat"],
                  ["meninggal", "Meninggal"],
                  ["hilang", "Hilang"],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label htmlFor="asm-f6" className="block font-semibold text-slate-700 mb-1">
                    {label} (SIMULASI)
                  </label>
                  <input id="asm-f6"
                    type="number"
                    min={0}
                    value={sections.III[field]}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        III: { ...sections.III, [field]: Number(e.target.value) || 0 },
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
              ))}
            </div>
          )}

          {/* BAGIAN IV */}
          {activeTab === "IV" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <div>
                <label htmlFor="asm-f7" className="block font-semibold text-slate-700 mb-1">
                  Jembatan Rusak / Tertimbun (unit)
                </label>
                <input id="asm-f7"
                  type="number"
                  min={0}
                  value={sections.IV.jembatanRusak}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      IV: { ...sections.IV, jembatanRusak: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="asm-f8" className="block font-semibold text-slate-700 mb-1">
                  Jalan Terputus / Tergenang (km)
                </label>
                <input id="asm-f8"
                  type="number"
                  min={0}
                  step="0.1"
                  value={sections.IV.jalanPutusKm}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      IV: { ...sections.IV, jalanPutusKm: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="asm-f9" className="block font-semibold text-slate-700 mb-1">
                  Status Sinyal Seluler (Logika Bersyarat)
                </label>
                <select id="asm-f9"
                  value={sections.IV.sinyalSeluler}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      IV: {
                        ...sections.IV,
                        sinyalSeluler: e.target.value as "normal" | "terganggu" | "putus",
                      },
                    })
                  }
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                >
                  <option value="normal">Normal</option>
                  <option value="terganggu">Terganggu</option>
                  <option value="putus">Putus Total (Picu Mode Radio ORARI/RAPI)</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={sections.IV.listrikPadam}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      IV: { ...sections.IV, listrikPadam: e.target.checked },
                    })
                  }
                />
                Listrik PLN Padam
              </label>
              <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={sections.IV.airBersihTerganggu}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      IV: { ...sections.IV, airBersihTerganggu: e.target.checked },
                    })
                  }
                />
                Pasokan Air Bersih Terganggu
              </label>
            </div>
          )}

          {/* BAGIAN V */}
          {activeTab === "V" && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-slate-800">
                  Tabel Berulang Titik Pengungsian ({sections.V.evacuationSites.length} titik)
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setSections({
                      ...sections,
                      V: {
                        evacuationSites: [
                          ...sections.V.evacuationSites,
                          { namaTitik: "", jiwa: 0, kapasitas: 200, airDanJamban: "" },
                        ],
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  Tambah Titik
                </button>
              </div>
              {sections.V.evacuationSites.map((site, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    placeholder="Nama Titik Pengungsian"
                    value={site.namaTitik}
                    onChange={(e) => {
                      const next = [...sections.V.evacuationSites];
                      next[idx] = { ...site, namaTitik: e.target.value };
                      setSections({ ...sections, V: { evacuationSites: next } });
                    }}
                    className="sm:col-span-4 rounded border border-slate-300 px-2 py-1"
                  />
                  <input
                    type="number"
                    placeholder="Jiwa"
                    value={site.jiwa}
                    onChange={(e) => {
                      const next = [...sections.V.evacuationSites];
                      next[idx] = { ...site, jiwa: Number(e.target.value) || 0 };
                      setSections({ ...sections, V: { evacuationSites: next } });
                    }}
                    className="sm:col-span-2 rounded border border-slate-300 px-2 py-1"
                  />
                  <input
                    type="number"
                    placeholder="Kapasitas"
                    value={site.kapasitas}
                    onChange={(e) => {
                      const next = [...sections.V.evacuationSites];
                      next[idx] = { ...site, kapasitas: Number(e.target.value) || 0 };
                      setSections({ ...sections, V: { evacuationSites: next } });
                    }}
                    className="sm:col-span-2 rounded border border-slate-300 px-2 py-1"
                  />
                  <input
                    type="text"
                    placeholder="Kondisi Air & Jamban"
                    value={site.airDanJamban}
                    onChange={(e) => {
                      const next = [...sections.V.evacuationSites];
                      next[idx] = { ...site, airDanJamban: e.target.value };
                      setSections({ ...sections, V: { evacuationSites: next } });
                    }}
                    className="sm:col-span-3 rounded border border-slate-300 px-2 py-1"
                  />
                  <button
                    type="button"
                    disabled={sections.V.evacuationSites.length <= 1}
                    onClick={() => {
                      const next = sections.V.evacuationSites.filter((_, i) => i !== idx);
                      setSections({ ...sections, V: { evacuationSites: next } });
                    }}
                    aria-label="Hapus titik evakuasi"
                    className="sm:col-span-1 inline-flex items-center justify-center rounded border border-red-200 text-red-700 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* BAGIAN VI */}
          {activeTab === "VI" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              {(
                [
                  ["pangan", "1. SPM Pangan / Makanan"],
                  ["kesehatan", "2. SPM Kesehatan Darurat"],
                  ["hunian", "3. SPM Hunian Sementara (3,5 m²/org Sphere 2018)"],
                  ["airSanitasi", "4. SPM Air Bersih (15 L/org/hr) & Sanitasi (1/20 org)"],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label htmlFor="asm-f10" className="block font-semibold text-slate-700 mb-1">
                    {label}
                  </label>
                  <textarea id="asm-f10"
                    rows={2}
                    value={sections.VI[field]}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        VI: { ...sections.VI, [field]: e.target.value },
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
              ))}
            </div>
          )}

          {/* BAGIAN VII */}
          {activeTab === "VII" && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-6">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={sections.VII.pasarTerganggu}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        VII: { ...sections.VII, pasarTerganggu: e.target.checked },
                      })
                    }
                  />
                  Pasar Lokal Terganggu
                </label>
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={sections.VII.puskesmasBeroperasi}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        VII: { ...sections.VII, puskesmasBeroperasi: e.target.checked },
                      })
                    }
                  />
                  Puskesmas / Faskes Umum Beroperasi
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="asm-f11" className="block font-semibold text-slate-700 mb-1">
                    Sekolah Umum Libur/Terdampak
                  </label>
                  <input id="asm-f11"
                    type="number"
                    min={0}
                    value={sections.VII.sekolahUmumLibur}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        VII: {
                          ...sections.VII,
                          sekolahUmumLibur: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="asm-f12" className="block font-semibold text-slate-700 mb-1">
                    Catatan Dampak Ekonomi &amp; Mata Pencaharian
                  </label>
                  <input id="asm-f12"
                    type="text"
                    value={sections.VII.catatanEkonomi}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        VII: { ...sections.VII, catatanEkonomi: e.target.value },
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
              </div>
            </div>
          )}

          {/* BAGIAN VIII — KONDISI AUM & WARGA MUHAMMADIYAH (BAB 7 HIGHLIGHT) */}
          {activeTab === "VIII" && (
            <div data-testid="asesmen-section-viii" className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                <div className="flex items-center gap-2 font-bold text-emerald-950">
                  <Building2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  Bagian VIII: Kondisi Amal Usaha Muhammadiyah (AUM) &amp; Warga Persyarikatan
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSections({
                      ...sections,
                      VIII: {
                        aumImpacts: [
                          ...sections.VIII.aumImpacts,
                          {
                            namaAum: "",
                            kategori: "sekolah",
                            kondisi: "",
                            wargaMuhammadiyahTerdampak: 0,
                          },
                        ],
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 rounded bg-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-900"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  Tambah Catatan AUM
                </button>
              </div>
              {sections.VIII.aumImpacts.map((aum, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    placeholder="Nama AUM (RS PKU / SD Muh / Masjid)"
                    value={aum.namaAum}
                    onChange={(e) => {
                      const next = [...sections.VIII.aumImpacts];
                      next[idx] = { ...aum, namaAum: e.target.value };
                      setSections({ ...sections, VIII: { aumImpacts: next } });
                    }}
                    className="sm:col-span-3 rounded border border-slate-300 px-2 py-1"
                  />
                  <select
                    value={aum.kategori}
                    onChange={(e) => {
                      const next = [...sections.VIII.aumImpacts];
                      next[idx] = {
                        ...aum,
                        kategori: e.target.value as AssessmentSectionsPayload["VIII"]["aumImpacts"][number]["kategori"],
                      };
                      setSections({ ...sections, VIII: { aumImpacts: next } });
                    }}
                    className="sm:col-span-2 rounded border border-slate-300 px-2 py-1"
                  >
                    <option value="sekolah">Sekolah</option>
                    <option value="kesehatan">RS PKU / Klinik</option>
                    <option value="masjid">Masjid</option>
                    <option value="gedung_dakwah">Gedung Dakwah</option>
                    <option value="universitas">Universitas</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Kondisi & Kelayakan Posko/Posyan"
                    value={aum.kondisi}
                    onChange={(e) => {
                      const next = [...sections.VIII.aumImpacts];
                      next[idx] = { ...aum, kondisi: e.target.value };
                      setSections({ ...sections, VIII: { aumImpacts: next } });
                    }}
                    className="sm:col-span-4 rounded border border-slate-300 px-2 py-1"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Warga Muh terdampak"
                    value={aum.wargaMuhammadiyahTerdampak}
                    onChange={(e) => {
                      const next = [...sections.VIII.aumImpacts];
                      next[idx] = {
                        ...aum,
                        wargaMuhammadiyahTerdampak: Number(e.target.value) || 0,
                      };
                      setSections({ ...sections, VIII: { aumImpacts: next } });
                    }}
                    className="sm:col-span-2 rounded border border-slate-300 px-2 py-1"
                  />
                  <button
                    type="button"
                    disabled={sections.VIII.aumImpacts.length <= 1}
                    onClick={() => {
                      const next = sections.VIII.aumImpacts.filter((_, i) => i !== idx);
                      setSections({ ...sections, VIII: { aumImpacts: next } });
                    }}
                    aria-label="Hapus catatan AUM"
                    className="sm:col-span-1 inline-flex items-center justify-center rounded border border-red-200 text-red-700 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* BAGIAN IX */}
          {activeTab === "IX" && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="asm-f13" className="block font-semibold text-slate-700 mb-1">
                    Relawan Lokal MDMC / Ortom Aktif
                  </label>
                  <input id="asm-f13"
                    type="number"
                    min={0}
                    value={sections.IX.relawanLokalAktif}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        IX: {
                          ...sections.IX,
                          relawanLokalAktif: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label htmlFor="asm-f14" className="block font-semibold text-slate-700 mb-1">
                    Logistik Awal Tersedia
                  </label>
                  <input id="asm-f14"
                    type="text"
                    value={sections.IX.logistikAwalTersedia}
                    onChange={(e) =>
                      setSections({
                        ...sections,
                        IX: { ...sections.IX, logistikAwalTersedia: e.target.value },
                      })
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={sections.IX.pdmHasMdmc}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      IX: { ...sections.IX, pdmHasMdmc: e.target.checked },
                    })
                  }
                />
                PDM setempat memiliki unit MDMC aktif (jika tidak dicentang, otomatis aktifkan fallback PWM R-PDB-KAJICEPAT-ALT)
              </label>
            </div>
          )}

          {/* BAGIAN X */}
          {activeTab === "X" && (
            <div className="space-y-4 text-xs">
              <div>
                <label htmlFor="asm-f15" className="block font-semibold text-slate-700 mb-1">
                  Usulan Skala Respons Internal MDMC (usulan)
                </label>
                <input id="asm-f15"
                  type="text"
                  value={sections.X.usulanSkala}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      X: { ...sections.X, usulanSkala: e.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="asm-f16" className="block font-semibold text-slate-700 mb-1">
                  Rekomendasi Tindak Lanjut &amp; Pengesahan Pengiriman
                </label>
                <textarea id="asm-f16"
                  rows={3}
                  value={sections.X.rekomendasiTindakLanjut}
                  onChange={(e) =>
                    setSections({
                      ...sections,
                      X: { ...sections.X, rekomendasiTindakLanjut: e.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <DasarAturan decision="asesmen" compact />
            </div>
          )}

          {/* Footer tombol navigasi & kirim */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <div className="text-[11px] text-slate-500">
              Peran pengirim: <strong>{activeRole.jabatan}</strong> · Semua 10 bagian I–X tersimpan luring otomatis.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeTab !== "X" && (
                <button
                  type="button"
                  onClick={() => {
                    const idx = ASSESSMENT_SECTIONS_ORDER.indexOf(activeTab);
                    const next = ASSESSMENT_SECTIONS_ORDER[idx + 1];
                    if (next) setActiveTab(next);
                  }}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Bagian Berikutnya →
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                data-testid="submit-asesmen-btn"
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {isOfflineMode
                  ? "Simpan Luring I–X"
                  : submitting
                    ? "Mengirim..."
                    : "Kirim Asesmen I–X & Lapor Naik"}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Riwayat Asesmen Terkirim (termasuk proyeksi 08:30 Sleman) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">
              Arsip Asesmen I–X Terkirim &amp; Lapor Naik ({data?.totalSubmitted ?? 0})
            </h2>
          </div>
          <span className="text-[11px] text-slate-500">
            Alur otomatis: PDM → PWM → MDMC PP
          </span>
        </div>

        {data && data.items.length > 0 ? (
          <div className="space-y-3">
            {data.items.map((asm) => (
              <article
                key={asm.id}
                data-testid={`asesmen-item-${asm.id}`}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                        I–X LENGKAP · {asm.windowHours}
                      </span>
                      <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-900">
                        Lapor Naik → PP ({asm.reportUpId ?? "tercatat"})
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {asm.submittedAtWorldTime.slice(11, 16)} WIB
                      </span>
                    </div>
                    <h3 className="mt-1 text-sm font-bold text-slate-900">
                      {asm.sections.I.kejadianTitle}
                    </h3>
                  </div>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                    SIMULASI
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
                  <div className="rounded border border-slate-200 bg-white p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Bagian II &amp; III (Dampak &amp; Rentan)
                    </div>
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {asm.sections.II.affectedAreas.length} kalurahan ·{" "}
                      {asm.sections.III.mengungsi.toLocaleString("id-ID")} pengungsi
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Lansia: {asm.sections.III.lansia} · Anak/Balita: {asm.sections.III.anakBalita} · Disabilitas: {asm.sections.III.disabilitas}
                    </p>
                  </div>
                  <div className="rounded border border-emerald-200 bg-emerald-50/40 p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-emerald-800">
                      Bagian VIII (Kondisi AUM &amp; Warga)
                    </div>
                    <ul className="mt-0.5 space-y-0.5 text-[11px] text-slate-800">
                      {asm.sections.VIII.aumImpacts.slice(0, 3).map((a, idx) => (
                        <li key={idx}>
                          <strong>{a.namaAum}</strong>: {a.kondisi}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded border border-slate-200 bg-white p-2.5">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Bagian X (Rekomendasi)
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-800">
                      {asm.sections.X.rekomendasiTindakLanjut}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
            <AlertTriangle className="mx-auto h-5 w-5 text-slate-400 mb-1" aria-hidden="true" />
            Belum ada asesmen kaji cepat pada pukul {data?.hhmm ?? "05:30"} WIB. Majukan jam dunia ke 08:30 WIB atau kirim Formulir Asesmen I–X di atas.
          </div>
        )}
      </section>
    </div>
  );
}
