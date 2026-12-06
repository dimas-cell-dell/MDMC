"use client";

import React, { useState } from "react";
import { AlertCircle, CheckCircle2, Globe2, Send, X } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import type {
  HazardType,
  IncidentRecord,
  OsintPlatform,
  OsintVerificationState,
} from "@/lib/types/incident";
import { HAZARD_LABELS_ID } from "@/lib/radar/commandHelpers";

const PLATFORMS: readonly OsintPlatform[] = [
  "X/Twitter",
  "Instagram",
  "TikTok",
  "WhatsApp Grup",
  "RSS Komunitas",
];

const HAZARDS: readonly HazardType[] = [
  "banjir",
  "banjir_bandang",
  "lahar_dingin",
  "longsor",
  "gempa",
  "tsunami",
  "likuifaksi",
  "erupsi",
  "cuaca_ekstrem",
  "gelombang_ekstrem",
  "kekeringan",
  "karhutla",
];

export interface OsintQuickModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (incident: IncidentRecord) => void;
}

export function OsintQuickModal({
  open,
  onClose,
  onCreated,
}: OsintQuickModalProps) {
  const { apiFetch } = useMdis();

  const [platform, setPlatform] = useState<OsintPlatform>("X/Twitter");
  const [title, setTitle] = useState("");
  const [locationText, setLocationText] = useState("Kali Code, Kota Yogyakarta");
  const [hazardType, setHazardType] = useState<HazardType>("banjir");
  const [postUrl, setPostUrl] = useState("");
  const [summary, setSummary] = useState("");
  const [osintStatus, setOsintStatus] =
    useState<OsintVerificationState>("BELUM_DIVERIFIKASI");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch("/api/v1/live/osint", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          platform,
          title: title.trim(),
          locationText: locationText.trim(),
          hazardType,
          postUrl: postUrl.trim() || undefined,
          summary: summary.trim(),
          osintStatus,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        incident?: IncidentRecord;
      };
      if (!res.ok || !body.ok || !body.incident) {
        setError(body.error ?? "Gagal menyimpan sinyal OSINT.");
        return;
      }
      setSuccessMsg("Sinyal medsos/OSINT tercatat dan dipetakan di Radar Live.");
      onCreated(body.incident);
      setTitle("");
      setSummary("");
      setPostUrl("");
      onClose();
    } catch {
      setError("Gagal menghubungi endpoint /api/v1/live/osint.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="osint-modal-title"
      data-testid="osint-quick-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <div>
              <h2 id="osint-modal-title" className="text-sm font-bold">
                Catat Sinyal Media Sosial / OSINT (Mode Live)
              </h2>
              <p className="text-[10px] text-slate-300">
                Lokasi di-geocode otomatis ke koordinat DIY/Indonesia · Terisolasi dari Mode Simulasi
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="osint-modal-close"
            aria-label="Tutup form OSINT"
            onClick={onClose}
            className="rounded-md p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-4 space-y-3 text-xs">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-900">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          {successMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="font-semibold text-slate-700">Platform Sumber</span>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as OsintPlatform)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="font-semibold text-slate-700">Jenis Bencana</span>
              <select
                value={hazardType}
                onChange={(e) => setHazardType(e.target.value as HazardType)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              >
                {HAZARDS.map((h) => (
                  <option key={h} value={h}>
                    {HAZARD_LABELS_ID[h]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="font-semibold text-slate-700">Judul Laporan / Sinyal</span>
            <input
              type="text"
              required
              minLength={4}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Mis. Debit Kali Code naik mendekati talud Gondolayu"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="font-semibold text-slate-700">Lokasi / Sungai / Kalurahan</span>
              <input
                type="text"
                required
                minLength={2}
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                placeholder="Mis. Kali Code, Sleman, Imogiri"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              />
            </label>

            <label className="block">
              <span className="font-semibold text-slate-700">Status Verifikasi Awal</span>
              <select
                value={osintStatus}
                onChange={(e) =>
                  setOsintStatus(e.target.value as OsintVerificationState)
                }
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              >
                <option value="BELUM_DIVERIFIKASI">BELUM DIVERIFIKASI</option>
                <option value="TERVERIFIKASI">TERVERIFIKASI</option>
                <option value="HOAKS">HOAKS</option>
              </select>
            </label>
          </div>

          <label className="block">
            <span className="font-semibold text-slate-700">
              Tautan Postingan (Opsional)
            </span>
            <input
              type="url"
              value={postUrl}
              onChange={(e) => setPostUrl(e.target.value)}
              placeholder="https://x.com/..."
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Ringkasan Pantauan</span>
            <textarea
              required
              minLength={6}
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Catat kondisi lapangan dari postingan/grup, jangan masukkan nama pribadi warga."
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
            />
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="osint-submit-btn"
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {submitting ? "Menyimpan..." : "Petakan ke Radar Live"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
