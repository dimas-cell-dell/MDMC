"use client";

import React from "react";
import {
  ArrowRightLeft,
  CheckCircle2,
  MapPin,
  ShieldAlert,
  Users,
} from "lucide-react";
import type { VolunteerMobilizationSummary } from "@/lib/engines/needsProfile";

export interface VolunteerMobilizationCardProps {
  mobilization: VolunteerMobilizationSummary;
  compact?: boolean;
}

/**
 * Ringkasan Kebutuhan, Ketersediaan Daerah Terdampak, & Mobilisasi Relawan dari Daerah Lain.
 * Dipakai pada Tab Kebutuhan Command Drawer dan halaman penuh /kebutuhan (Mode Live & Simulasi).
 */
export function VolunteerMobilizationCard({
  mobilization,
  compact = false,
}: VolunteerMobilizationCardProps) {
  const needsBackup = mobilization.needFromOtherRegions > 0;
  const localCoveragePct =
    mobilization.requiredVolunteers > 0
      ? Math.min(
          100,
          Math.round(
            (mobilization.availableLocalVolunteers /
              mobilization.requiredVolunteers) *
              100
          )
        )
      : 100;

  const activeBackups = mobilization.backupRegions.filter(
    (b) => b.suggestedContribution > 0
  );
  const displayBackups =
    activeBackups.length > 0
      ? activeBackups
      : mobilization.backupRegions.slice(0, 3);

  return (
    <section
      data-testid="volunteer-mobilization-card"
      aria-label="Ringkasan Kebutuhan dan Mobilisasi Relawan Antar-Daerah"
      className={`rounded-xl border p-3 text-xs space-y-2.5 ${
        needsBackup
          ? "border-amber-300 bg-amber-50/50"
          : "border-emerald-200 bg-emerald-50/50"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 font-bold text-slate-900">
          <Users className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          <span>Ringkasan Relawan &amp; Mobilisasi Daerah Lain</span>
        </div>
        <span
          data-testid="vol-summary-status-badge"
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
            needsBackup
              ? "bg-amber-200 text-amber-950"
              : "bg-emerald-200 text-emerald-950"
          }`}
        >
          {needsBackup ? (
            <>
              <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
              Perlu Bantuan Daerah Lain
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Cukup di Daerah Terdampak
            </>
          )}
        </span>
      </div>

      {/* 3 Kartu Angka Utama: Dibutuhkan · Tersedia Daerah · Ambil dari Daerah Lain */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Dibutuhkan
          </div>
          <div
            data-testid="vol-summary-required"
            className={`mt-0.5 font-mono font-extrabold text-slate-950 ${
              compact ? "text-base" : "text-lg"
            }`}
          >
            {mobilization.requiredVolunteers.toLocaleString("id-ID")}
          </div>
          <div className="text-[10px] text-slate-600">orang (10 komp.)</div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Tersedia Daerah
          </div>
          <div
            data-testid="vol-summary-available"
            className={`mt-0.5 font-mono font-extrabold text-emerald-900 ${
              compact ? "text-base" : "text-lg"
            }`}
          >
            {mobilization.availableLocalVolunteers.toLocaleString("id-ID")}
          </div>
          <div
            className="text-[10px] text-slate-600 truncate"
            title={mobilization.affectedKabupaten.join(", ")}
          >
            {mobilization.affectedKabupaten.join(", ")}
          </div>
        </div>

        <div
          className={`rounded-lg border p-2.5 ${
            needsBackup
              ? "border-red-300 bg-red-50/90"
              : "border-emerald-300 bg-emerald-50/90"
          }`}
        >
          <div
            className={`text-[10px] font-semibold uppercase tracking-wide ${
              needsBackup ? "text-red-800" : "text-emerald-800"
            }`}
          >
            Ambil Daerah Lain
          </div>
          <div
            data-testid="vol-summary-other-regions"
            className={`mt-0.5 font-mono font-extrabold ${
              compact ? "text-base" : "text-lg"
            } ${needsBackup ? "text-red-700" : "text-emerald-800"}`}
          >
            {needsBackup
              ? `+${mobilization.needFromOtherRegions.toLocaleString("id-ID")}`
              : "0"}
          </div>
          <div
            className={`text-[10px] font-semibold ${
              needsBackup ? "text-red-900" : "text-emerald-900"
            }`}
          >
            {needsBackup
              ? mobilization.shortfallReason === "defisit_kompetensi"
                ? "spesialis kurang"
                : "mobilisasi luar"
              : "cukup lokal"}
          </div>
        </div>
      </div>

      {/* Bar Rasio Ketercukupan Lokal */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px] text-slate-700">
          <span>
            Ketercukupan relawan daerah terdampak (unit <code>known</code>)
          </span>
          <span className="font-mono font-bold text-slate-900">
            {localCoveragePct}%
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className={`h-full rounded-full transition-all ${
              needsBackup
                ? localCoveragePct < 50
                  ? "bg-red-600"
                  : "bg-amber-500"
                : "bg-emerald-600"
            }`}
            style={{ width: `${localCoveragePct}%` }}
          />
        </div>
      </div>

      {/* Rincian Kekurangan Kompetensi Spesialis (jika ada) */}
      {mobilization.specialistShortfalls.length > 0 && (
        <div
          data-testid="vol-specialist-shortfalls"
          className="flex flex-wrap items-center gap-1 text-[10px]"
        >
          <span className="font-bold text-red-900">Kompetensi kurang di lokasi:</span>
          {mobilization.specialistShortfalls.map((sf) => (
            <span
              key={sf.key}
              className="rounded border border-red-200 bg-white px-1.5 py-0.5 font-mono font-semibold text-red-800"
            >
              {sf.label}: -{sf.gap.toLocaleString("id-ID")} org
            </span>
          ))}
        </div>
      )}

      {/* Rekomendasi Sumber Daerah Penyangga / Eskalasi Lintas PWM */}
      <div className="rounded-lg border border-slate-200/90 bg-white/90 p-2.5 text-[11px] space-y-1.5">
        <p className="text-slate-800 leading-snug">
          {mobilization.recommendationNote}
        </p>

        {needsBackup && displayBackups.length > 0 && (
          <div
            data-testid="vol-backup-regions"
            className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]"
          >
            <span className="font-bold text-slate-600">Daerah penyangga:</span>
            {displayBackups.map((b) => (
              <span
                key={b.kabupaten}
                className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-950"
              >
                <MapPin className="h-2.5 w-2.5 text-emerald-700" aria-hidden="true" />
                {b.kabupaten}:{" "}
                {b.suggestedContribution > 0
                  ? `ambil ${b.suggestedContribution.toLocaleString("id-ID")} / `
                  : ""}
                {b.availableVolunteers.toLocaleString("id-ID")} siap
              </span>
            ))}
          </div>
        )}

        {mobilization.needCrossProvinceEscalation > 0 && (
          <div className="flex items-center gap-1.5 rounded bg-red-50 border border-red-200 px-2 py-1 text-[10px] font-bold text-red-900">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-700" aria-hidden="true" />
            <span>
              Perlu eskalasi lintas PWM / MDMC PP untuk kekurangan{" "}
              {mobilization.needCrossProvinceEscalation.toLocaleString("id-ID")}{" "}
              relawan di luar kapasitas DIY.
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
