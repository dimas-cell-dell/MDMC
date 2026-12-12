"use client";

import React, { useId, useRef } from "react";
import {
  isSheetDrag,
  nextSnapOnHandleClick,
  pointerVelocity,
  sheetGeometry,
  sheetOffsetFor,
  snapAfterDrag,
  type PointerSample,
  type SheetGeometry,
  type SheetSnap,
} from "@/lib/tour/layout";

export interface BottomSheetProps {
  /** `id` elemen sheet (target tautan lompat "Ke kontrol tur"); sheet dapat difokuskan program. */
  id?: string;
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  /** Baris peek (selalu tampil di bawah pegangan). */
  peek: React.ReactNode;
  /** Isi posisi `half` (≈ 50 dvh). */
  half?: React.ReactNode;
  /** Isi posisi `full` (daftar bab). */
  full?: React.ReactNode;
  className?: string;
}

interface DragState {
  pointerId: number;
  startY: number;
  baseOffset: number;
  geometry: SheetGeometry;
  samples: PointerSample[];
  moved: boolean;
}

/** Waktu (ms) animasi akhir seretan sebelum gaya sebaris dilepas kembali ke CSS. */
const SETTLE_MS = 280;

/**
 * Bottom sheet ponsel 3 posisi (N19-3, G4): `peek` ±120 px, `half` ≈ 50 dvh, `full` penuh.
 * Posisi diatur CSS (`.tour-sheet[data-snap]` di globals.css — hanya `transform`); seretan pada
 * pegangan (pointer events, `touch-action: none`) menulis `translateY` langsung ke DOM tanpa render
 * ulang, lalu memilih posisi lewat `snapAfterDrag` (jarak + kecepatan). Isi `half`/`full` hanya
 * dirender saat terbuka sehingga tidak ada kontrol tersembunyi yang dapat difokuskan.
 */
export function BottomSheet({
  id,
  snap,
  onSnapChange,
  peek,
  half,
  full,
  className = "",
}: BottomSheetProps) {
  const bodyId = useId();
  const sheetRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const settleTimerRef = useRef<number | null>(null);

  const clearInline = () => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    sheet.style.transition = "";
    sheet.style.transform = "";
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const sheet = sheetRef.current;
    if (!sheet) return;
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const geometry = sheetGeometry(window.innerHeight, sheet.offsetHeight);
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      baseOffset: sheetOffsetFor(snap, geometry),
      geometry,
      samples: [{ t: event.timeStamp, y: event.clientY }],
      moved: false,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    const sheet = sheetRef.current;
    if (!drag || !sheet || drag.pointerId !== event.pointerId) return;
    drag.samples.push({ t: event.timeStamp, y: event.clientY });
    if (drag.samples.length > 12) drag.samples.shift();
    const deltaY = event.clientY - drag.startY;
    if (!drag.moved && !isSheetDrag(deltaY)) return;
    drag.moved = true;
    const maxOffset = sheetOffsetFor("peek", drag.geometry);
    const offset = Math.min(maxOffset, Math.max(0, drag.baseOffset + deltaY));
    sheet.style.transition = "none";
    sheet.style.transform = `translateY(${offset}px)`;
  };

  const endDrag = (event: React.PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    const sheet = sheetRef.current;
    if (!drag.moved || !sheet) return;

    // Klik sintetis yang menyusul seretan tidak boleh memutar posisi lagi.
    suppressClickRef.current = true;
    const next: SheetSnap = cancelled
      ? snap
      : snapAfterDrag({
          snap,
          dragY: event.clientY - drag.startY,
          velocityY: pointerVelocity(drag.samples),
          geometry: drag.geometry,
        });

    // Animasikan dari posisi seret ke posisi akhir lewat gaya sebaris, lalu lepas ke CSS.
    sheet.style.transition = "";
    sheet.style.transform = `translateY(${sheetOffsetFor(next, drag.geometry)}px)`;
    if (next !== snap) onSnapChange(next);
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      clearInline();
    }, SETTLE_MS);
  };

  const handleClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    onSnapChange(nextSnapOnHandleClick(snap));
  };

  return (
    <section
      ref={sheetRef}
      id={id}
      tabIndex={id ? -1 : undefined}
      data-testid="tour-bottom-sheet"
      data-snap={snap}
      role="region"
      aria-label="Panel tur"
      className={`tour-sheet absolute inset-x-0 bottom-0 z-30 flex h-full flex-col rounded-t-2xl border border-b-0 border-slate-700 bg-[#0B1222] text-slate-100 shadow-[0_-8px_24px_rgba(0,0,0,0.45)] ${className}`}
    >
      <button
        type="button"
        data-testid="tour-sheet-handle"
        aria-expanded={snap !== "peek"}
        aria-controls={bodyId}
        aria-label={snap === "full" ? "Kecilkan panel tur" : "Perbesar panel tur"}
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => endDrag(event, false)}
        onPointerCancel={(event) => endDrag(event, true)}
        className="flex min-h-11 w-full shrink-0 touch-none items-center justify-center rounded-t-2xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-300"
      >
        <span aria-hidden="true" className="h-1.5 w-12 rounded-full bg-slate-500" />
      </button>

      <div data-testid="tour-sheet-peek" className="shrink-0 px-3 pb-2">
        {peek}
      </div>

      <div
        id={bodyId}
        data-testid="tour-sheet-body"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4"
      >
        {snap === "half" && <div data-testid="tour-sheet-half">{half}</div>}
        {snap === "full" && <div data-testid="tour-sheet-full">{full}</div>}
      </div>
    </section>
  );
}
