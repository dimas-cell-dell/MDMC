"use client";

import React from "react";
import type { PwmProvince } from "@/lib/live/pwm-roadmap";

export interface MissionGlobeMapProps {
  pwmList: readonly PwmProvince[];
  selectedCode?: string | null;
  onSelectPwm?: (pwm: PwmProvince) => void;
  className?: string;
}

/**
 * Proyeksi melengkung (pseudo-globe horizon) Indonesia (94°–142° BT, 7° LU–12° LS)
 * ke kanvas SVG 840×340 yang 100% luring dan menyorot DIY sebagai pusat pilot
 * dengan pancaran kurva Bezier ke seluruh 38 PWM Muhammadiyah.
 */
function projectArchipelagoGlobe(
  lat: number,
  lng: number
): { x: number; y: number } {
  const minLng = 94.5;
  const maxLng = 141.5;
  const maxLat = 6.5;
  const minLat = -11.5;
  const normX = (lng - minLng) / (maxLng - minLng);
  const normY = (maxLat - lat) / (maxLat - minLat);

  // Kelengkungan halus horizon bola bumi di tepi barat/timur
  const edgeBend = Math.pow((normX - 0.5) * 2, 2) * 22;
  const x = 44 + normX * 752;
  const y = 36 + normY * 248 + edgeBend;

  return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
}

function buildCurvedSvgArc(
  from: { x: number; y: number },
  to: { x: number; y: number }
): string {
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const lift = Math.min(72, Math.max(16, dist * 0.22));
  const cy = Math.max(12, my - lift);
  return `M ${from.x} ${from.y} Q ${mx.toFixed(1)} ${cy.toFixed(1)} ${to.x} ${to.y}`;
}

export function MissionGlobeMap({
  pwmList,
  selectedCode = "ID-YO",
  onSelectPwm,
  className = "",
}: MissionGlobeMapProps) {
  const diyPwm =
    pwmList.find((p) => p.code === "ID-YO" || p.status === "pilot_aktif") ??
    pwmList[0];
  const diyPt = diyPwm
    ? projectArchipelagoGlobe(diyPwm.lat, diyPwm.lng)
    : { x: 300, y: 210 };

  return (
    <div
      data-testid="mission-globe-map"
      className={`relative overflow-hidden rounded-2xl border border-slate-700/80 bg-[#060A13] p-4 text-slate-100 shadow-xl ${className}`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="font-bold text-emerald-300">
            Jaringan Misi Nasional 38 PWM — Pusat Pilot DIY → Replikasi Nusantara
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-300">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#10B981]" />
            Pilot Aktif (DIY)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
            Gelombang 2
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
            Gelombang 3
          </span>
        </div>
      </div>

      <svg
        viewBox="0 0 840 340"
        role="group"
        aria-label="Peta globe sebaran misi 38 PWM Muhammadiyah Indonesia dengan DIY sebagai pusat pilot"
        className="h-auto w-full rounded-xl border border-slate-800/90 bg-[#080F1E]"
      >
        <defs>
          <radialGradient id="mdis-globe-halo" cx="38%" cy="62%" r="60%">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
            <stop offset="50%" stopColor="#06B6D4" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#060A13" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="mdis-arc-wave2" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#06B6D4" stopOpacity="0.65" />
          </linearGradient>
        </defs>

        {/* Pendaran horizon globe */}
        <rect x="0" y="0" width="840" height="340" fill="url(#mdis-globe-halo)" />

        {/* Lengkungan garis lintang & bujur gaya Stripe Globe */}
        {[85, 165, 245].map((gy) => (
          <path
            key={`lat-${gy}`}
            d={`M 24 ${gy + 16} Q 420 ${gy - 18} 816 ${gy + 16}`}
            fill="none"
            stroke="#1E293B"
            strokeWidth="1"
            strokeDasharray={gy === 165 ? "4 4" : undefined}
          />
        ))}
        {[160, 320, 480, 640].map((gx) => (
          <path
            key={`lng-${gx}`}
            d={`M ${gx} 18 Q ${gx + (420 - gx) * 0.1} 170 ${gx} 322`}
            fill="none"
            stroke="#1E293B"
            strokeWidth="0.9"
            strokeOpacity="0.7"
          />
        ))}

        <text x="30" y="156" fill="#64748B" fontSize="9.5" fontFamily="monospace">
          0° KHATULISTIWA
        </text>

        {/* Garis pancar arc dari DIY (Pusat Pilot) menuju 37 PWM lainnya */}
        {pwmList.map((pwm) => {
          if (diyPwm && pwm.code === diyPwm.code) return null;
          const pt = projectArchipelagoGlobe(pwm.lat, pwm.lng);
          const isWave2 = pwm.status === "siap_replikasi";
          const isSelected = selectedCode === pwm.code;
          const pathD = buildCurvedSvgArc(diyPt, pt);

          return (
            <path
              key={`arc-${pwm.code}`}
              d={pathD}
              fill="none"
              stroke={
                isSelected
                  ? "#F59E0B"
                  : isWave2
                    ? "url(#mdis-arc-wave2)"
                    : "#334155"
              }
              strokeWidth={isSelected ? 2.2 : isWave2 ? 1.35 : 0.75}
              strokeOpacity={isSelected ? 0.95 : isWave2 ? 0.65 : 0.35}
              className={isWave2 || isSelected ? "animate-mdis-dash" : undefined}
            />
          );
        })}

        {/* 38 Simpul PWM Indonesia */}
        {pwmList.map((pwm) => {
          const pt = projectArchipelagoGlobe(pwm.lat, pwm.lng);
          const isPilot = pwm.status === "pilot_aktif";
          const isSelected = selectedCode === pwm.code;
          const fill = isPilot
            ? "#10B981"
            : pwm.status === "siap_replikasi"
              ? "#06B6D4"
              : "#94A3B8";

          return (
            <g
              key={pwm.code}
              data-testid={`globe-pwm-${pwm.code}`}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              aria-label={`${isPilot ? "DIY (PILOT) " : ""}${pwm.name} (${pwm.code}) — ${pwm.pilotNote}`}
              onClick={() => onSelectPwm?.(pwm)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelectPwm?.(pwm);
                }
              }}
              className="cursor-pointer"
            >
              {isPilot && (
                <>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={17}
                    fill="#10B981"
                    fillOpacity="0.18"
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={11}
                    fill="none"
                    stroke="#34D399"
                    strokeWidth="1.5"
                    strokeOpacity="0.8"
                  />
                </>
              )}
              {isSelected && !isPilot && (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={10}
                  fill="#F59E0B"
                  fillOpacity="0.24"
                />
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isPilot ? 6.5 : isSelected ? 6 : 4}
                fill={isSelected && !isPilot ? "#F59E0B" : fill}
                stroke={isSelected || isPilot ? "#F8FAFC" : "#060A13"}
                strokeWidth={isSelected || isPilot ? 2 : 1}
              />
              {isPilot && (
                <text
                  aria-hidden="true"
                  x={pt.x + 12}
                  y={pt.y + 4}
                  fill="#A7F3D0"
                  fontSize="10.5"
                  fontWeight="800"
                >
                  DIY (PILOT)
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
