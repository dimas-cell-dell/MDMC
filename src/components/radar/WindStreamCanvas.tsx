"use client";

import React, { useEffect, useRef } from "react";

export interface WindStreamCanvasProps {
  visible: boolean;
  windDirDeg: number; // meteorologi: arah DATANG angin (0=Utara, 90=Timur, 180=Selatan, 270=Barat)
  windKmh: number;
  darkBackdrop?: boolean;
}

interface Particle {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  speedMult: number;
}

function createDeterministicRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Lapisan kanvas aliran angin (Zoom Earth-style wind streamlines) super ringan (60fps, pointer-events-none).
 * Mengalir sesuai vektor angin aktual (Live Open-Meteo atau Simulasi 7 Des 2026).
 */
export function WindStreamCanvas({
  visible,
  windDirDeg,
  windKmh,
  darkBackdrop = true,
}: WindStreamCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const rng = createDeterministicRng(20260712);
    const particleCount = 110;
    const getDims = () => ({
      w: canvas.clientWidth || 800,
      h: canvas.clientHeight || 500,
    });

    const resetParticle = (p: Particle, w: number, h: number) => {
      p.x = rng() * w;
      p.y = rng() * h;
      p.age = 0;
      p.maxAge = 48 + Math.floor(rng() * 55);
      p.speedMult = 0.75 + rng() * 0.6;
    };

    const { w: initW, h: initH } = getDims();
    const particles: Particle[] = Array.from({ length: particleCount }, () => {
      const p: Particle = { x: 0, y: 0, age: 0, maxAge: 80, speedMult: 1 };
      resetParticle(p, initW, initH);
      p.age = Math.floor(rng() * p.maxAge);
      return p;
    });

    // Konversi arah DATANG angin meteorologi ke arah GERAK di kanvas (x kanan, y bawah)
    const flowBearingRad = (((windDirDeg + 180) % 360) * Math.PI) / 180;
    const baseVx = Math.sin(flowBearingRad);
    const baseVy = -Math.cos(flowBearingRad);
    const baseSpeed = Math.max(0.75, Math.min(3.4, windKmh / 11));

    let rafId = 0;
    let tick = 0;

    const strokeColor = darkBackdrop
      ? "rgba(226, 244, 255, 0.52)"
      : "rgba(15, 23, 42, 0.34)";

    const renderFrame = () => {
      const { w, h } = getDims();
      tick += 0.012;

      // Memudarkan jejak sebelumnya secara halus
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = "rgba(0, 0, 0, 0.91)";
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.25;
      ctx.lineCap = "round";

      ctx.beginPath();
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const prevX = p.x;
        const prevY = p.y;

        // Sedikit lengkungan gelombang atmosfer agar terasa realistis seperti Zoom Earth
        const swirl =
          Math.sin(p.y * 0.008 + tick) * 0.22 +
          Math.cos(p.x * 0.006 - tick * 0.8) * 0.18;
        const vx = (baseVx * Math.cos(swirl) - baseVy * Math.sin(swirl)) * baseSpeed * p.speedMult;
        const vy = (baseVx * Math.sin(swirl) + baseVy * Math.cos(swirl)) * baseSpeed * p.speedMult;

        p.x += vx;
        p.y += vy;
        p.age += 1;

        if (
          p.age > p.maxAge ||
          p.x < -12 ||
          p.x > w + 12 ||
          p.y < -12 ||
          p.y > h + 12
        ) {
          resetParticle(p, w, h);
        } else {
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(p.x, p.y);
        }
      }
      ctx.stroke();

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [visible, windDirDeg, windKmh, darkBackdrop]);

  if (!visible) return null;

  return (
    <canvas
      ref={canvasRef}
      data-testid="wind-stream-canvas"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
    />
  );
}
