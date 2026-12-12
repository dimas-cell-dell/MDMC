"use client";

import React, { useEffect, useRef, useState } from "react";

export interface AnimatedCounterProps {
  value: number;
  durationMs?: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  className?: string;
  testId?: string;
  ariaLabel?: string;
}

function formatNumberId(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return "0";
  if (decimals > 0) {
    return value.toLocaleString("id-ID", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
  return Math.round(value).toLocaleString("id-ID");
}

/**
 * Komponen angka bergulir halus (gaya Magic UI / React Bits) yang 100% SSR-safe,
 * luring, dan menghormati preferensi `prefers-reduced-motion: reduce`.
 */
export function AnimatedCounter({
  value,
  durationMs = 480,
  prefix = "",
  suffix = "",
  decimals = 0,
  className = "",
  testId,
  ariaLabel,
}: AnimatedCounterProps) {
  const safeTarget = Number.isFinite(value) ? value : 0;
  // SSR & render awal langsung menampilkan angka akurat untuk aksesibilitas dan pengujian deterministik
  const [displayValue, setDisplayValue] = useState<number>(safeTarget);
  const prevTargetRef = useRef<number>(safeTarget);
  const mountedRef = useRef<boolean>(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const fromValue = mountedRef.current ? prevTargetRef.current : 0;
    mountedRef.current = true;
    prevTargetRef.current = safeTarget;

    if (prefersReduced || durationMs <= 0 || fromValue === safeTarget) {
      setDisplayValue(safeTarget);
      return;
    }

    let frameId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Ease-out cubic untuk perlambatan akhir yang natural
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = fromValue + (safeTarget - fromValue) * eased;
      setDisplayValue(progress >= 1 ? safeTarget : current);
      if (progress < 1) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);
    return () => {
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, [safeTarget, durationMs]);

  const formatted = `${prefix}${formatNumberId(displayValue, decimals)}${suffix}`;

  return (
    <span
      data-testid={testId}
      aria-label={ariaLabel}
      className={`tabular-nums ${className}`}
    >
      {formatted}
    </span>
  );
}
