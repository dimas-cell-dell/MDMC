"use client";

import React, { useState } from "react";

export type MitigationIconKind =
  | "gempa"
  | "tsunami"
  | "banjir"
  | "cuaca_ekstrem"
  | "erupsi"
  | "lahar_dingin"
  | "radio_darurat";

export interface MitigationHazardIconProps {
  kind: MitigationIconKind;
  size?: number;
  className?: string;
}

const ICON_LABELS: Record<MitigationIconKind, string> = {
  gempa: "Ikon peringatan dini gelombang seismik gempa bumi",
  tsunami: "Ikon peringatan dini gelombang tsunami naik",
  banjir: "Ikon peringatan dini banjir dan luapan sungai",
  cuaca_ekstrem: "Ikon peringatan dini awan petir cuaca ekstrem",
  erupsi: "Ikon peringatan dini gunung berapi erupsi",
  lahar_dingin: "Ikon peringatan dini aliran lahar dingin",
  radio_darurat: "Ikon sinyal radio darurat ORARI/RAPI saat sinyal putus",
};

/**
 * Koleksi ikon peringatan dini vektor SVG 100% luring dengan animasi CSS halus
 * (pengganti Rive/Lottie tanpa CDN eksternal & menghormati prefers-reduced-motion).
 */
export function MitigationHazardIcon({
  kind,
  size = 44,
  className = "",
}: MitigationHazardIconProps) {
  const label = ICON_LABELS[kind];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label={label}
      className={`shrink-0 ${className}`}
    >
      {kind === "gempa" && (
        <g>
          <circle
            cx="32"
            cy="32"
            r="26"
            fill="rgba(244, 63, 94, 0.14)"
            stroke="#F43F5E"
            strokeWidth="1.5"
            strokeOpacity="0.45"
          />
          <circle
            cx="32"
            cy="32"
            r="19"
            fill="none"
            stroke="#FB7185"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            className="animate-mdis-dash"
          />
          <path
            d="M8 33 L18 33 L23 17 L30 47 L37 22 L42 38 L47 33 L56 33"
            fill="none"
            stroke="#F43F5E"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-mdis-seismic"
          />
        </g>
      )}

      {(kind === "tsunami" || kind === "banjir") && (
        <g>
          <circle
            cx="32"
            cy="32"
            r="26"
            fill="rgba(6, 182, 212, 0.14)"
            stroke="#06B6D4"
            strokeWidth="1.5"
            strokeOpacity="0.45"
          />
          <path
            d="M12 37 C18 21, 32 19, 41 25 C34 28, 34 34, 42 37 L52 37"
            fill="none"
            stroke="#22D3EE"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-mdis-wave"
          />
          <path
            d="M12 45 Q22 40 32 45 T52 45"
            fill="none"
            stroke="#06B6D4"
            strokeWidth="2.8"
            strokeLinecap="round"
            className="animate-mdis-wave"
          />
        </g>
      )}

      {kind === "cuaca_ekstrem" && (
        <g>
          <circle
            cx="32"
            cy="32"
            r="26"
            fill="rgba(245, 158, 11, 0.14)"
            stroke="#F59E0B"
            strokeWidth="1.5"
            strokeOpacity="0.45"
          />
          <path
            d="M20 34 H45 A7 7 0 0 0 46 20 A10 10 0 0 0 27 18 A8 8 0 0 0 20 34 Z"
            fill="rgba(148, 163, 184, 0.25)"
            stroke="#E2E8F0"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M34 30 L26 42 H33 L29 52 L41 38 H34 Z"
            fill="#F59E0B"
            className="animate-mdis-wave"
          />
        </g>
      )}

      {(kind === "erupsi" || kind === "lahar_dingin") && (
        <g>
          <circle
            cx="32"
            cy="32"
            r="26"
            fill="rgba(245, 158, 11, 0.14)"
            stroke="#F97316"
            strokeWidth="1.5"
            strokeOpacity="0.45"
          />
          <path
            d="M12 48 L26 24 H38 L52 48 Z"
            fill="rgba(249, 115, 22, 0.22)"
            stroke="#FB923C"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path
            d="M28 24 C29 33, 33 36, 36 48"
            fill="none"
            stroke={kind === "lahar_dingin" ? "#06B6D4" : "#F43F5E"}
            strokeWidth="3"
            strokeLinecap="round"
            className="animate-mdis-dash"
          />
          <circle
            cx="32"
            cy="15"
            r="4.5"
            fill="#F59E0B"
            fillOpacity="0.85"
            className="animate-mdis-wave"
          />
          <circle
            cx="39"
            cy="12"
            r="3"
            fill="#94A3B8"
            fillOpacity="0.7"
            className="animate-mdis-wave"
          />
        </g>
      )}

      {kind === "radio_darurat" && (
        <g>
          <circle
            cx="32"
            cy="32"
            r="26"
            fill="rgba(16, 185, 129, 0.14)"
            stroke="#10B981"
            strokeWidth="1.5"
            strokeOpacity="0.45"
          />
          <path
            d="M20 24 A17 17 0 0 0 20 40 M44 24 A17 17 0 0 1 44 40"
            fill="none"
            stroke="#34D399"
            strokeWidth="2.4"
            strokeLinecap="round"
            className="animate-mdis-wave"
          />
          <path
            d="M25 28 A10 10 0 0 0 25 36 M39 28 A10 10 0 0 1 39 36"
            fill="none"
            stroke="#06B6D4"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="32" cy="32" r="4" fill="#10B981" />
          <line
            x1="32"
            y1="36"
            x2="32"
            y2="49"
            stroke="#10B981"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      )}
    </svg>
  );
}

export interface EvacuationStepItem {
  step: number;
  title: string;
  action: string;
  note: string;
}

export interface EvacuationGuide {
  hazard: "gempa" | "lahar_dingin" | "banjir" | "radio_darurat";
  label: string;
  steps: readonly EvacuationStepItem[];
}

export const EVACUATION_GUIDES: readonly EvacuationGuide[] = [
  {
    hazard: "gempa",
    label: "Gempa Bumi",
    steps: [
      {
        step: 1,
        title: "Merunduk & Berlindung",
        action: "Drop, Cover, Hold On di bawah meja kokoh; jauhi kaca dan lemari tinggi.",
        note: "Jangan berlari keluar saat guncangan kuat masih berlangsung.",
      },
      {
        step: 2,
        title: "Keluar Tertib ke Lapangan",
        action: "Setelah guncangan reda, evakuasi melalui jalur tangga menuju titik kumpul terbuka.",
        note: "Waspadai gempa susulan dan kabel listrik jatuh.",
      },
      {
        step: 3,
        title: "Prioritaskan Kelompok Rentan",
        action: "Dampingi lansia, disabilitas, balita, dan ibu hamil (rujukan Fikih Kebencanaan).",
        note: "Catat jumlah warga di titik kumpul AUM / masjid aman.",
      },
      {
        step: 4,
        title: "Kirim Laporan & Pantau Radio",
        action: "Laporkan kondisi melalui MDMC Field App; jika seluler putus, pindah ke kanal ORARI/RAPI.",
        note: "Tunggu rilis resmi BMKG sebelum kembali ke bangunan.",
      },
    ],
  },
  {
    hazard: "lahar_dingin",
    label: "Lahar Dingin",
    steps: [
      {
        step: 1,
        title: "Jauhi Alur Sungai Hulu",
        action: "Segera naik minimal 300–500 m menjauhi bantaran Kali Gendol, Boyong, dan Kuning.",
        note: "Hujan lebat di puncak Merapi memicu aliran cepat meski hilir cerah.",
      },
      {
        step: 2,
        title: "Hindari Jembatan & Sabo Dam",
        action: "Jangan melintasi jembatan rendah yang tergenang material pasir dan batu.",
        note: "Gunakan jalur evakuasi tinggi menuju SD Muhammadiyah / Posyan aman.",
      },
      {
        step: 3,
        title: "Amankan Dokumen & Tas Siaga",
        action: "Bawa obat rutin, air minum, senter, dan identitas keluarga dalam tas siaga.",
        note: "Matikan sakelar listrik rumah sebelum mengungsi.",
      },
      {
        step: 4,
        title: "Verifikasi ke Koordinator",
        action: "Relawan PRM mengirim lokasi & foto kondisi ke Pusdalops MDMC untuk kaji cepat.",
        note: "Verifikasi berjenjang mencegah pengerahan salah sasaran.",
      },
    ],
  },
  {
    hazard: "banjir",
    label: "Banjir Sungai",
    steps: [
      {
        step: 1,
        title: "Putus Arus Listrik Rumah",
        action: "Matikan MCB listrik sebelum air memasuki lantai rumah untuk mencegah sengatan.",
        note: "Pindahkan barang penting dan obat ke tempat tinggi.",
      },
      {
        step: 2,
        title: "Evakuasi Sebelum Arus Deras",
        action: "Bergerak ke titik aman sebelum ketinggian air melebihi lutut dewasa.",
        note: "Hindari berjalan atau berkendara menerobos arus luapan sungai.",
      },
      {
        step: 3,
        title: "Buka Posyan AUM Aman",
        action: "Gunakan masjid atau sekolah Muhammadiyah di luar poligon bahaya (maks 2 kalurahan/Posyan).",
        note: "Pastikan akses air bersih 15 L/orang/hari (Sphere 2018).",
      },
      {
        step: 4,
        title: "Pantau Debit & Sanitasi",
        action: "Laporkan tinggi muka air berkala dan jaga kebersihan jamban darurat.",
        note: "Cegah penyakit pascabanjir pada anak dan lansia.",
      },
    ],
  },
  {
    hazard: "radio_darurat",
    label: "Sinyal Putus",
    steps: [
      {
        step: 1,
        title: "Aktifkan Mode Luring Field App",
        action: "Simpan seluruh laporan lapangan ke antrean luring lokal perangkat.",
        note: "ID unik menjaga data tidak ganda saat jaringan pulih.",
      },
      {
        step: 2,
        title: "Pindah ke Kanal Radio Darurat",
        action: "Gunakan frekuensi VHF/UHF ORARI/RAPI yang disiapkan modul QRD MDIS.",
        note: "Siapkan naskah pendek berisi lokasi, koordinat, korban, dan kebutuhan.",
      },
      {
        step: 3,
        title: "Hemat Daya Perangkat",
        action: "Aktifkan mode hemat baterai dan catat jam kronologi pada log kertas cadangan.",
        note: "Tunjuk 1 relawan khusus penjaga komunikasi posko.",
      },
      {
        step: 4,
        title: "Sinkronisasi Otomatis",
        action: "Begitu jaringan kembali, sinkronkan antrean luring ke Pusdalops MDMC.",
        note: "Lakukan pengecekan ulang angka bersama Poskor.",
      },
    ],
  },
] as const;

export interface EvacuationStepsWidgetProps {
  defaultHazard?: EvacuationGuide["hazard"];
  compact?: boolean;
  className?: string;
}

/**
 * Modul 4 — Kartu Langkah Evakuasi Interaktif dengan ilustrasi vektor SVG beranimasi (100% luring).
 */
export function EvacuationStepsWidget({
  defaultHazard = "gempa",
  compact = false,
  className = "",
}: EvacuationStepsWidgetProps) {
  const [selectedHazard, setSelectedHazard] =
    useState<EvacuationGuide["hazard"]>(defaultHazard);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);

  const guide =
    EVACUATION_GUIDES.find((g) => g.hazard === selectedHazard) ??
    EVACUATION_GUIDES[0]!;
  const activeStep = guide.steps[activeStepIdx] ?? guide.steps[0]!;

  return (
    <section
      data-testid="evacuation-steps-widget"
      aria-label="Edukasi Mitigasi & Langkah Evakuasi Interaktif"
      className={`rounded-2xl border border-slate-700/80 bg-[#0B1222] text-slate-100 shadow-lg ${
        compact ? "p-2.5 space-y-2" : "p-4 space-y-3"
      } ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MitigationHazardIcon kind={guide.hazard} size={compact ? 30 : 38} />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
              Edukasi Mitigasi &amp; Relawan · Luring
            </div>
            <h3 className={`${compact ? "text-xs" : "text-sm"} font-extrabold text-white`}>
              Langkah Evakuasi: {guide.label}
            </h3>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Pilih skenario mitigasi"
          className="flex flex-wrap gap-1"
        >
          {EVACUATION_GUIDES.map((g) => {
            const active = g.hazard === selectedHazard;
            return (
              <button
                key={g.hazard}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`mitigation-hazard-${g.hazard}`}
                onClick={() => {
                  setSelectedHazard(g.hazard);
                  setActiveStepIdx(0);
                }}
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
                  active
                    ? "bg-emerald-500 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {g.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4 Langkah Interaktif */}
      <div className="grid grid-cols-4 gap-1.5">
        {guide.steps.map((st, idx) => {
          const isCurrent = idx === activeStepIdx;
          return (
            <button
              key={st.step}
              type="button"
              data-testid={`evac-step-btn-${st.step}`}
              aria-pressed={isCurrent}
              onClick={() => setActiveStepIdx(idx)}
              className={`rounded-lg border px-2 py-1.5 text-left transition ${
                isCurrent
                  ? "border-emerald-400 bg-emerald-500/20 text-white shadow-xs"
                  : "border-slate-700/70 bg-slate-900/70 text-slate-300 hover:border-slate-500"
              }`}
            >
              <div className="flex items-center gap-1">
                <span
                  className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-extrabold ${
                    isCurrent
                      ? "bg-emerald-400 text-slate-950"
                      : "bg-slate-700 text-slate-200"
                  }`}
                >
                  {st.step}
                </span>
                <span className="truncate text-[10px] font-bold">{st.title}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Detail Langkah Aktif */}
      <div
        data-testid="evac-active-step-detail"
        className="flex items-start gap-3 rounded-xl border border-cyan-500/30 bg-slate-900/90 p-2.5 text-xs animate-mdis-fade-up"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 font-mono text-sm font-black text-emerald-300 border border-emerald-400/40">
          0{activeStep.step}
        </div>
        <div className="min-w-0 space-y-0.5">
          <div className="font-bold text-white">{activeStep.title}</div>
          <p className="text-[11px] leading-snug text-slate-200">{activeStep.action}</p>
          <p className="text-[10px] text-cyan-300">{activeStep.note}</p>
        </div>
      </div>
    </section>
  );
}
