"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Ban,
  ExternalLink,
  Filter,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";
import type { RejectedNewsAuditItem } from "@/lib/live/newsScraper";
import type { IncidentRegionScope } from "@/lib/types/incident";
import {
  HAZARD_LABELS_ID,
  formatIncidentTimeShort,
} from "@/lib/radar/commandHelpers";

export interface NewsFilterAuditModalProps {
  open: boolean;
  onClose: () => void;
  rejectedItems: readonly RejectedNewsAuditItem[];
  lifecycleCounts: {
    aktif: number;
    pemantauan: number;
    selesai: number;
    ditolak: number;
  };
  defaultRegionScope: IncidentRegionScope;
  refreshing?: boolean;
  onRefresh?: () => void;
}

type AuditScopeFilter = "ALL" | IncidentRegionScope;

export function NewsFilterAuditModal({
  open,
  onClose,
  rejectedItems,
  lifecycleCounts,
  defaultRegionScope,
  refreshing = false,
  onRefresh,
}: NewsFilterAuditModalProps) {
  const [scopeFilter, setScopeFilter] = useState<AuditScopeFilter>("ALL");

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const countsByScope = useMemo(() => {
    let diy = 0;
    let nasional = 0;
    for (const item of rejectedItems) {
      if (item.regionScope === "DIY") diy += 1;
      else nasional += 1;
    }
    return { all: rejectedItems.length, diy, nasional };
  }, [rejectedItems]);

  const filteredItems = useMemo(() => {
    if (scopeFilter === "ALL") return rejectedItems;
    return rejectedItems.filter((item) => item.regionScope === scopeFilter);
  }, [rejectedItems, scopeFilter]);

  if (!open) return null;

  return (
    <div
      data-testid="news-filter-audit-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="filter-audit-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header Modal */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-rose-300">
              <Filter className="h-4 w-4" aria-hidden="true" />
              Audit Transparansi Saringan Berita (Fase N13)
            </div>
            <h2
              id="filter-audit-modal-title"
              className="text-base font-extrabold text-white"
            >
              Log Saringan Berita Non-Kejadian ({rejectedItems.length} ditolak)
            </h2>
            <p className="text-[11px] text-slate-300 leading-snug">
              Berita mitigasi/penanaman pohon, imbauan kawasan rawan, luar negeri,
              lokasi tidak dikenal, kliping/anggaran, simulasi/seremonial, dan metafora
              disaring fail-closed agar tidak mencemari pin bencana aktif di peta,
              tetapi tetap tercatat transparan di sini untuk ditinjau pimpinan.
            </p>
          </div>
          <button
            type="button"
            data-testid="btn-close-filter-audit-modal"
            aria-label="Tutup modal Log Saringan"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-slate-300 hover:bg-white/15 hover:text-white transition"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Ringkasan 4 Status Siklus Hidup */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3 text-center text-xs">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2">
            <div className="text-[10px] font-bold uppercase text-emerald-800">
              Aktif (Pin Peta)
            </div>
            <div
              data-testid="audit-count-aktif"
              className="font-mono text-base font-extrabold text-emerald-950"
            >
              {lifecycleCounts.aktif}
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-2">
            <div className="text-[10px] font-bold uppercase text-slate-700">
              Pemantauan
            </div>
            <div
              data-testid="audit-count-pemantauan"
              className="font-mono text-base font-extrabold text-slate-900"
            >
              {lifecycleCounts.pemantauan}
            </div>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2">
            <div className="text-[10px] font-bold uppercase text-zinc-600">
              Selesai / Arsip
            </div>
            <div
              data-testid="audit-count-selesai"
              className="font-mono text-base font-extrabold text-zinc-900"
            >
              {lifecycleCounts.selesai}
            </div>
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2">
            <div className="text-[10px] font-bold uppercase text-rose-800">
              Ditolak Saringan
            </div>
            <div
              data-testid="audit-count-ditolak"
              className="font-mono text-base font-extrabold text-rose-950"
            >
              {lifecycleCounts.ditolak}
            </div>
          </div>
        </div>

        {/* Filter Wilayah & Segarkan */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-5 py-2.5 text-xs">
          <div className="flex items-center gap-1.5">
            {(
              [
                { key: "ALL", label: `Semua (${countsByScope.all})` },
                { key: "DIY", label: `DIY (${countsByScope.diy})` },
                { key: "NASIONAL", label: `Nasional (${countsByScope.nasional})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                data-testid={`audit-scope-${opt.key.toLowerCase()}`}
                aria-pressed={scopeFilter === opt.key}
                onClick={() => setScopeFilter(opt.key)}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                  scopeFilter === opt.key
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {onRefresh && (
            <button
              type="button"
              data-testid="btn-refresh-filter-audit"
              disabled={refreshing}
              onClick={onRefresh}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 transition"
            >
              <RefreshCw
                className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Segarkan Audit
            </button>
          )}
        </div>

        {/* Daftar Artikel yang Ditolak */}
        <div
          data-testid="filter-audit-list"
          className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/60"
        >
          {filteredItems.length === 0 ? (
            <div
              data-testid="filter-audit-empty"
              className="rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-700 space-y-2.5"
            >
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <ShieldAlert className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Belum ada artikel berita non-kejadian yang ditolak pada filter{" "}
                {scopeFilter === "ALL"
                  ? "semua wilayah"
                  : scopeFilter === "DIY"
                    ? "DIY"
                    : "Nasional"}{" "}
                saat ini.
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Mesin Saringan 2-Tingkat tetap aktif pada setiap siklus agregasi
                Live ({defaultRegionScope === "DIY" ? "Fokus DIY" : "Nasional"}):
                menolak otomatis domain non-operasional (<code>bpk.go.id</code>,{" "}
                <code>ppid.</code>, e-commerce/olahraga), frasa{" "}
                <strong>Hard Reject</strong> (metafora, simulasi/apel siaga,
                kliping/arsip <em>Dari Media</em>), serta berita anggaran/rapat
                dengan skor relevansi <code>&lt; 2</code> tanpa bukti{" "}
                <em>Event Verb</em> atau <em>Impact Cue</em>.
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const audit = item.filterAudit;
              const hasValidUrl =
                typeof item.sourceUrl === "string" &&
                /^https?:\/\//i.test(item.sourceUrl.trim());
              return (
                <article
                  key={item.id}
                  data-testid={`filter-audit-item-${item.id}`}
                  className="rounded-xl border border-rose-200/80 bg-white p-3.5 shadow-xs space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                        <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-rose-900">
                          <Ban className="h-3 w-3" aria-hidden="true" />
                          {audit.rejectCode ?? "DITOLAK_NON_KEJADIAN"}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                          {item.regionScope}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                          {HAZARD_LABELS_ID[item.hazard]}
                        </span>
                        <span className="text-slate-500 font-medium">
                          {item.sourceName} · {formatIncidentTimeShort(item.publishedAt)}
                        </span>
                      </div>
                      <h3 className="text-xs font-extrabold text-slate-900 leading-snug">
                        {item.title}
                      </h3>
                    </div>

                    <span
                      data-testid={`filter-audit-score-${item.id}`}
                      className="shrink-0 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 font-mono text-[11px] font-extrabold text-rose-900"
                    >
                      Skor: {audit.score}
                    </span>
                  </div>

                  <p
                    data-testid={`filter-audit-reason-${item.id}`}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-800"
                  >
                    {audit.reason}
                  </p>

                  {/* Rincian Chip Kecocokan Kamus */}
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    {audit.matchedBlockedDomains.map((dom) => (
                      <span
                        key={`dom-${dom}`}
                        className="rounded-full border border-red-300 bg-red-100 px-2 py-0.5 font-bold text-red-950"
                      >
                        Domain Terblokir: {dom}
                      </span>
                    ))}
                    {audit.matchedHardRejects.map((hr) => (
                      <span
                        key={`hr-${hr}`}
                        className="rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 font-bold text-rose-900"
                      >
                        Hard Reject: {hr}
                      </span>
                    ))}
                    {audit.matchedSoftPenalties.map((sp) => (
                      <span
                        key={`sp-${sp}`}
                        className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-950"
                      >
                        Soft Penalty (-3): {sp}
                      </span>
                    ))}
                    {audit.matchedEventVerbs.map((ev) => (
                      <span
                        key={`ev-${ev}`}
                        className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-900"
                      >
                        Event Verb (+3): {ev}
                      </span>
                    ))}
                    {audit.matchedImpactCues.map((ic) => (
                      <span
                        key={`ic-${ic}`}
                        className="rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 font-semibold text-sky-900"
                      >
                        Impact Cue (+3): {ic}
                      </span>
                    ))}
                  </div>

                  {hasValidUrl && (
                    <div className="pt-0.5">
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 hover:text-slate-900 hover:underline"
                      >
                        Tinjau Tautan Sumber Asli
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white px-5 py-3 text-[11px] text-slate-600">
          <span>
            Sensor otoritas resmi (BMKG &amp; USGS) melewati filter teks media.
          </span>
          <button
            type="button"
            data-testid="btn-done-filter-audit-modal"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 transition"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
