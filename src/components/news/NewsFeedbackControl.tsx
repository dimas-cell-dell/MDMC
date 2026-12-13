"use client";

import React, { useState } from "react";
import { Ban } from "lucide-react";
import {
  NewsFeedbackDialog,
  type NewsFeedbackIncidentSnapshot,
  type NewsFeedbackSubmitResult,
} from "@/components/news/NewsFeedbackDialog";
import { isNewsFeedbackEligible } from "@/lib/live/newsFeedbackReasons";

export interface NewsFeedbackControlProps {
  incident: NewsFeedbackIncidentSnapshot;
  /** Dipanggil setelah umpan balik berhasil disimpan (penolakan maupun "sudah benar"). */
  onSubmitted?: (result: NewsFeedbackSubmitResult) => void;
  label?: string;
  testId?: string;
  className?: string;
}

/**
 * Tombol "Bukan bencana alam" + dialog alasan untuk satu berita Live (N20-3). Tidak tampil untuk insiden yang
 * bukan berita media Mode Live (otoritas/relawan/OSINT/simulasi).
 */
export function NewsFeedbackControl({
  incident,
  onSubmitted,
  label = "Bukan bencana alam",
  testId,
  className,
}: NewsFeedbackControlProps) {
  const [open, setOpen] = useState(false);
  if (!isNewsFeedbackEligible(incident)) return null;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        data-testid={testId ?? `btn-news-feedback-${incident.id}`}
        onClick={() => setOpen(true)}
        className={
          className ??
          "inline-flex min-h-[44px] items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-900 transition hover:bg-rose-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-800"
        }
      >
        <Ban className="h-3 w-3 text-rose-700" aria-hidden="true" />
        <span>{label}</span>
      </button>
      <NewsFeedbackDialog
        open={open}
        onClose={() => setOpen(false)}
        incident={incident}
        onSubmitted={(result) => {
          setOpen(false);
          onSubmitted?.(result);
        }}
      />
    </>
  );
}
