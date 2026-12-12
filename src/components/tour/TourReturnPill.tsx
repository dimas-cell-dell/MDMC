"use client";

import React, { useEffect, useMemo } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { parseHandoff, returnHref, returnLabel } from "@/lib/tour/handoff";

/** Lama entitas yang disorot sekilas (ms) dan batas menunggu elemennya muncul. */
const HIGHLIGHT_MS = 3000;
const POLL_MS = 200;
const POLL_MAX = 40;

/**
 * Pil "Kembali ke tur · Bab N" pada halaman modul yang dibuka lewat tombol "Penuh" panggung tur
 * (N19-5, G13). Hanya dipasang bila URL memuat `?from=tur-N`. Selain tombol kembali (→
 * `/tur/N?resume=1`), pil menyorot sekilas entitas `?focus=<data-testid>` — pengunjung melihat
 * entitas yang sama seperti di panggung tur. Sorotan statis (outline), tanpa animasi.
 * Untuk modul yang dibuka dari "Coba sendiri" (`?from=tur-ringkasan`, G18) pilnya berbunyi
 * "Kembali ke Ringkasan" dan menuju `/tur/ringkasan`.
 */
export function TourReturnPill() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const handoff = useMemo(() => parseHandoff(searchParams), [searchParams]);
  const focus = handoff?.focus ?? null;

  useEffect(() => {
    if (focus === null) return;
    let cancelled = false;
    let attempts = 0;
    let pollTimer: number | undefined;
    let clearTimer: number | undefined;
    let highlighted: HTMLElement | null = null;

    const tryHighlight = () => {
      if (cancelled) return;
      const el = document.querySelector<HTMLElement>(`[data-testid="${focus}"]`);
      if (el) {
        el.scrollIntoView({ block: "center", inline: "nearest" });
        el.setAttribute("data-tour-handoff", "active");
        highlighted = el;
        clearTimer = window.setTimeout(() => {
          el.removeAttribute("data-tour-handoff");
          highlighted = null;
        }, HIGHLIGHT_MS);
        return;
      }
      attempts += 1;
      if (attempts < POLL_MAX) pollTimer = window.setTimeout(tryHighlight, POLL_MS);
    };

    tryHighlight();
    return () => {
      cancelled = true;
      window.clearTimeout(pollTimer);
      window.clearTimeout(clearTimer);
      highlighted?.removeAttribute("data-tour-handoff");
    };
  }, [focus, pathname]);

  if (handoff === null) return null;

  return (
    <nav
      data-testid="tour-return-pill"
      aria-label="Kembali ke tur"
      className="fixed bottom-4 left-4 z-[60] flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-emerald-400/60 bg-slate-950/95 py-1.5 pl-4 pr-1.5 text-xs text-white shadow-2xl backdrop-blur max-sm:bottom-3 max-sm:left-3"
    >
      <span className="hidden text-emerald-200 sm:inline">Anda sedang di luar tur</span>
      <Link
        href={returnHref(handoff)}
        data-testid="tour-return-btn"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-emerald-400 px-4 font-extrabold text-slate-950 hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {returnLabel(handoff)}
      </Link>
    </nav>
  );
}
