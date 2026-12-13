"use client";

import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { EarlyWarningPanel } from "./EarlyWarningPanel";

/** Dialog modal pembungkus panel Pemantauan Dini untuk Peta Radar: Esc menutup, fokus kembali ke pemicu. */
export function EarlyWarningDialog({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-950/60 p-3" role="presentation" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pemantauan Dini hidrologi dan cuaca"
        data-testid="early-warning-dialog"
        className="mt-10 w-full max-w-3xl rounded-xl bg-white p-4 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-2 flex justify-end">
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup Pemantauan Dini"
            data-testid="early-warning-close"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <EarlyWarningPanel />
      </div>
    </div>
  );
}

export default EarlyWarningDialog;