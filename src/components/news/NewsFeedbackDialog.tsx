"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Ban, CheckCircle2, Loader2, X, XCircle } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import {
  NEWS_FEEDBACK_REASON_LABELS,
  NEWS_FEEDBACK_REJECTING_REASONS,
  canSubmitNewsFeedback,
  isNewsFeedbackReason,
  type NewsFeedbackReason,
  type NewsFeedbackRejectingReason,
} from "@/lib/live/newsFeedbackReasons";
import { HAZARD_LABELS_ID } from "@/lib/radar/commandHelpers";
import type { IncidentRecord, LifecycleStatus } from "@/lib/types/incident";

/** Potret insiden yang dikirim bersama umpan balik (agar antrean tinjauan tetap terbaca setelah berita hilang). */
export type NewsFeedbackIncidentSnapshot = Pick<
  IncidentRecord,
  "id" | "title" | "hazard" | "sourceName" | "occurredAt" | "mode" | "sourceType"
>;

export interface NewsFeedbackSubmitResult {
  reason: NewsFeedbackReason;
  /** `DITOLAK_NON_KEJADIAN` bila insiden kini ditolak; `null` bila tidak ada penolakan (mis. `SUDAH_BENAR`). */
  lifecycleStatus: LifecycleStatus | null;
  duplicate: boolean;
}

export interface NewsFeedbackDialogProps {
  open: boolean;
  onClose: () => void;
  incident: NewsFeedbackIncidentSnapshot;
  onSubmitted?: (result: NewsFeedbackSubmitResult) => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), a[href], select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface SubmitResponse {
  ok?: boolean;
  error?: string;
  reason?: string;
  lifecycleStatus?: LifecycleStatus | null;
  duplicate?: boolean;
}

function NewsFeedbackDialogBody({
  incident,
  onClose,
  onSubmitted,
}: Omit<NewsFeedbackDialogProps, "open">) {
  const { activeRole, apiFetch } = useMdis();
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [reason, setReason] = useState<NewsFeedbackRejectingReason | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const permitted = canSubmitNewsFeedback(activeRole);

  // Fokus masuk ke dialog saat dibuka dan kembali ke pemicu saat ditutup (WCAG 2.4.3).
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const firstRadio = dialogRef.current?.querySelector<HTMLElement>('input[type="radio"]');
    (firstRadio ?? dialogRef.current)?.focus();
    return () => {
      previous?.focus?.();
    };
  }, []);

  // Esc menutup dialog; Tab berputar di dalam dialog. Ditangkap pada fase capture di `document` agar Esc tidak
  // ikut menutup panel di belakangnya.
  useEffect(() => {
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        ev.preventDefault();
        onClose();
        return;
      }
      if (ev.key !== "Tab") return;
      const nodes = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR) ?? []
      );
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (ev.shiftKey && (active === first || !dialogRef.current?.contains(active))) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && active === last) {
        ev.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose]);

  const submit = async (chosen: NewsFeedbackReason) => {
    if (!permitted || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(
        `/api/v1/live/incidents/${encodeURIComponent(incident.id)}/feedback`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            reason: chosen,
            incidentTitle: incident.title,
            hazardType: incident.hazard,
            sourceName: incident.sourceName,
            occurredAt: incident.occurredAt,
          }),
        }
      );
      const body = (await res.json().catch(() => null)) as SubmitResponse | null;
      if (res.ok && body?.ok && isNewsFeedbackReason(body.reason)) {
        onSubmitted?.({
          reason: body.reason,
          lifecycleStatus: body.lifecycleStatus ?? null,
          duplicate: Boolean(body.duplicate),
        });
        onClose();
      } else {
        setError(body?.error ?? `Umpan balik ditolak server (HTTP ${res.status}).`);
      }
    } catch {
      setError("Gagal menghubungi server umpan balik. Periksa koneksi lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  };

  const dialog = (
    <div
      data-testid="news-feedback-dialog-overlay"
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/65 p-3 sm:items-center sm:p-4"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        data-testid="news-feedback-dialog"
        className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl outline-none"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-900 px-4 py-3 text-white">
          <div className="min-w-0 space-y-0.5">
            <div className="text-[10px] font-bold uppercase tracking-wide text-rose-300">
              Umpan balik saringan berita Live
            </div>
            <h2 id={titleId} className="text-base font-extrabold">
              Bukan bencana alam?
            </h2>
          </div>
          <button
            type="button"
            aria-label="Tutup dialog umpan balik"
            data-testid="news-feedback-close"
            onClick={onClose}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3 overflow-y-auto px-4 py-3 text-xs text-slate-800">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-500">Berita</div>
            <p data-testid="news-feedback-incident-title" className="mt-0.5 font-bold leading-snug text-slate-950">
              {incident.title}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600">
              {HAZARD_LABELS_ID[incident.hazard] ?? incident.hazard} · Sumber: {incident.sourceName}
            </p>
          </div>

          {!permitted && (
            <div
              role="alert"
              data-testid="news-feedback-forbidden"
              className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-950"
            >
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                Peran aktif <strong>{activeRole.jabatan}</strong> tidak berwenang memberi umpan balik pada berita
                Live. Ganti peran menjadi Koordinator, Operator Pusdalops, atau Pimpinan MDMC.
              </span>
            </div>
          )}

          <fieldset className="space-y-1.5" disabled={!permitted || busy}>
            <legend className="mb-1 text-[11px] font-bold text-slate-900">
              Mengapa berita ini bukan bencana alam?
            </legend>
            <div role="radiogroup" aria-label="Alasan penolakan" className="space-y-1.5">
              {NEWS_FEEDBACK_REJECTING_REASONS.map((value) => (
                <label
                  key={value}
                  className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-[12px] leading-snug transition focus-within:outline focus-within:outline-2 focus-within:outline-emerald-700 ${
                    reason === value
                      ? "border-rose-500 bg-rose-50 font-bold text-rose-950"
                      : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="news-feedback-reason"
                    value={value}
                    checked={reason === value}
                    onChange={() => setReason(value)}
                    data-testid={`news-feedback-reason-${value}`}
                    className="h-4 w-4 shrink-0 accent-rose-700"
                  />
                  <span>{NEWS_FEEDBACK_REASON_LABELS[value]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <p id={descId} className="text-[10.5px] leading-snug text-slate-600">
            Berita langsung disembunyikan dari peta Live dan tercatat di log audit. Ini catatan internal MDMC —
            Status Resmi BMKG/BNPB/BPBD tidak berubah. Pola yang berulang hanya menjadi <strong>USULAN</strong>{" "}
            kamus saringan; baru berlaku setelah disahkan Pimpinan/Admin (Sumber Data › Tinjauan Filter).
          </p>

          <div aria-live="polite" className="min-h-0">
            {error && (
              <div
                role="alert"
                data-testid="news-feedback-error"
                className="flex items-start gap-1.5 rounded-md border border-red-300 bg-red-50 p-2 text-[11px] text-red-950"
              >
                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
          <button
            type="button"
            data-testid="news-feedback-submit"
            disabled={!permitted || busy || reason === null}
            onClick={() => {
              if (reason) void submit(reason);
            }}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-rose-700 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-rose-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Ban className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {busy ? "Mengirim…" : "Kirim & Sembunyikan dari Peta"}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="news-feedback-confirm-correct"
              disabled={!permitted || busy}
              onClick={() => void submit("SUDAH_BENAR")}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-2.5 py-2 text-[11px] font-bold text-emerald-900 transition hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              Sudah benar (ini bencana)
            </button>
            <button
              type="button"
              data-testid="news-feedback-cancel"
              onClick={onClose}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-[11px] font-bold text-slate-800 transition hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
            >
              Batal
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  // Portal ke <body>: dialog tidak ikut terpotong/bergeser oleh transform atau overflow panel induk.
  return createPortal(dialog, document.body);
}

/**
 * Dialog umpan balik "Bukan bencana alam" (N20-3). Terkendali (`open`/`onClose`) agar tombol tolak yang sudah ada
 * di Command Drawer dapat memakainya. Badan dialog dipasang hanya saat terbuka sehingga statusnya selalu bersih
 * pada pembukaan berikutnya.
 */
export function NewsFeedbackDialog({ open, onClose, incident, onSubmitted }: NewsFeedbackDialogProps) {
  if (!open) return null;
  return <NewsFeedbackDialogBody incident={incident} onClose={onClose} onSubmitted={onSubmitted} />;
}
