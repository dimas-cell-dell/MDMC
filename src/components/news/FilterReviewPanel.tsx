"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Loader2, RefreshCw, Undo2, XCircle } from "lucide-react";
import { DasarAturan } from "@/components/DasarAturan";
import { useMdis } from "@/components/shell/MdisProvider";
import {
  DICTIONARY_DECISION_KEY,
  DICTIONARY_RATIFICATION_NOTICE,
  NEWS_FEEDBACK_REASON_LABELS,
  canSubmitNewsFeedback,
  type DictionaryCandidateStatus,
} from "@/lib/live/newsFeedbackReasons";
import type { FilterReview, FilterReviewCandidate } from "@/lib/live/newsFeedbackStore";
import { formatIncidentTimeShort } from "@/lib/radar/commandHelpers";

type ReviewPayload = FilterReview & { ok: boolean };

const STATUS_BADGE: Record<DictionaryCandidateStatus, { label: string; className: string }> = {
  USULAN: {
    label: "USULAN",
    className: "border border-dashed border-slate-500 bg-slate-50 text-slate-800",
  },
  DISAHKAN: {
    label: "DISAHKAN",
    className: "border border-emerald-600 bg-emerald-50 text-emerald-950",
  },
  DITOLAK: {
    label: "DITOLAK",
    className: "border border-rose-400 bg-rose-50 text-rose-900",
  },
};

interface Banner {
  ok: boolean;
  text: string;
}

/**
 * Antrean "Tinjauan Filter" (N20-3): umpan balik manusia pada berita Live dikelompokkan per alasan, ditambah kandidat
 * frasa kamus penolak judul. Kandidat lahir USULAN dan hanya berlaku setelah DISAHKAN oleh peran berwenang
 * (`rule:ratify`) — tidak ada pembelajaran otomatis. Setiap keputusan tercatat di audit log.
 */
export function FilterReviewPanel() {
  const { activeRole, apiFetch } = useMdis();
  const [review, setReview] = useState<ReviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch("/api/v1/live/filter-review", { cache: "no-store" });
      const body = (await res.json().catch(() => null)) as ReviewPayload | null;
      if (res.ok && body?.ok) setReview(body);
      else setLoadError("Gagal memuat antrean tinjauan filter.");
    } catch {
      setLoadError("Gagal menghubungi server. Antrean tinjauan tidak tersedia saat luring.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (candidate: FilterReviewCandidate, decision: DictionaryCandidateStatus) => {
    if (busyKey) return;
    setBusyKey(candidate.id);
    setBanner(null);
    try {
      const res = await apiFetch(`/api/v1/live/filter-review/candidates/${encodeURIComponent(candidate.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        notice?: string;
        removed?: boolean;
      } | null;
      if (res.ok && body?.ok) {
        let text: string;
        if (decision === "DISAHKAN") {
          text = `Frasa "${candidate.phrase}" DISAHKAN — berita berjudul memuat frasa ini kini ditolak otomatis. ${body.notice ?? DICTIONARY_RATIFICATION_NOTICE}.`;
        } else if (decision === "USULAN") {
          text = body.removed
            ? `Frasa "${candidate.phrase}" dibuka kembali, tetapi tidak ada lagi umpan balik pendukung sehingga dihapus dari antrean.`
            : `Frasa "${candidate.phrase}" dibuka kembali ke antrean sebagai USULAN — belum berlaku sampai disahkan.`;
        } else {
          text = `Frasa "${candidate.phrase}" ${candidate.status === "DISAHKAN" ? "dicabut persetujuannya" : "DITOLAK"} dan tidak berlaku di saringan.`;
        }
        setBanner({ ok: true, text });
        await load();
      } else {
        setBanner({ ok: false, text: body?.error ?? `Keputusan ditolak server (HTTP ${res.status}).` });
      }
    } catch {
      setBanner({ ok: false, text: "Gagal menghubungi server saat menyimpan keputusan." });
    } finally {
      setBusyKey(null);
    }
  };

  const revoke = async (incidentId: string, title: string) => {
    if (busyKey) return;
    setBusyKey(`fb:${incidentId}`);
    setBanner(null);
    try {
      const res = await apiFetch(`/api/v1/live/incidents/${encodeURIComponent(incidentId)}/feedback`, {
        method: "DELETE",
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; lifecycleRestored?: boolean } | null;
      if (res.ok && body?.ok) {
        setBanner({
          ok: true,
          text: `Umpan balik untuk "${title}" dicabut${body.lifecycleRestored ? "; berita kembali muncul di peta Live" : ""}.`,
        });
        await load();
      } else {
        setBanner({ ok: false, text: body?.error ?? `Pencabutan ditolak server (HTTP ${res.status}).` });
      }
    } catch {
      setBanner({ ok: false, text: "Gagal menghubungi server saat mencabut umpan balik." });
    } finally {
      setBusyKey(null);
    }
  };

  const canRatify = review?.canRatify ?? false;
  const canRevoke = canSubmitNewsFeedback(activeRole);

  return (
    <div data-testid="filter-review-panel" className="space-y-6">
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-50 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-900">
              <ClipboardCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              TINJAUAN FILTER BERITA · MODE LIVE
            </div>
            <h2 className="text-xl font-black tracking-tight text-slate-950">Umpan balik manusia &amp; usulan kamus</h2>
            <p className="max-w-3xl text-xs leading-relaxed text-slate-600">
              Koordinator menandai berita Live yang salah lolos (bukan bencana alam, metafora, seremonial, usang, atau di
              luar cakupan). Frasa yang berulang pada ≥ {review?.minSupport ?? 2} berita berbeda menjadi{" "}
              <strong>USULAN</strong> kamus saringan. Tidak ada pembelajaran otomatis: usulan baru berlaku setelah
              disahkan oleh Pimpinan PWM DIY atau Admin MDMC PP.
            </p>
          </div>
          <button
            type="button"
            data-testid="filter-review-refresh"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-emerald-400 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Muat Ulang
          </button>
        </div>

        <div
          data-testid="filter-review-ratify-banner"
          className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <div className="font-extrabold">{DICTIONARY_RATIFICATION_NOTICE}</div>
            <p className="mt-0.5 text-[11.5px] leading-relaxed">
              Pengesahan di sini hanya mengubah saringan judul berita internal MDMC. Ini tidak mengubah Status Resmi
              BMKG/PVMBG/BNPB/BPBD dan tidak menerbitkan instruksi apa pun.
            </p>
          </div>
        </div>

        <DasarAturan decision={DICTIONARY_DECISION_KEY} compact showManageLink />

        <div role="status" aria-live="polite">
          {banner && (
            <div
              data-testid="filter-review-banner"
              className={`flex items-start gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                banner.ok
                  ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                  : "border-red-300 bg-red-50 text-red-950"
              }`}
            >
              {banner.ok ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
              ) : (
                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700" aria-hidden="true" />
              )}
              <span>{banner.text}</span>
            </div>
          )}
        </div>
      </section>

      {loading && !review && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Memuat antrean tinjauan…
        </div>
      )}

      {loadError && (
        <div role="alert" data-testid="filter-review-error" className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-950">
          {loadError}
        </div>
      )}

      {review && (
        <>
          <section data-testid="filter-review-summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { key: "total", label: "Umpan balik masuk", value: review.summary.total },
              { key: "rejecting", label: "Menolak berita", value: review.summary.rejecting },
              { key: "confirmed", label: "Dikonfirmasi benar", value: review.summary.confirmed },
              { key: "incidents", label: "Berita berbeda", value: review.summary.distinctIncidents },
            ].map((card) => (
              <div key={card.key} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">{card.label}</div>
                <div data-testid={`filter-review-count-${card.key}`} className="font-mono text-2xl font-black text-slate-950">
                  {card.value}
                </div>
              </div>
            ))}
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-950">Kandidat frasa kamus ({review.candidates.length})</h3>
              <div className="flex flex-wrap gap-1.5 text-[10.5px] font-bold">
                {(Object.keys(STATUS_BADGE) as DictionaryCandidateStatus[]).map((status) => (
                  <span key={status} className={`rounded px-2 py-0.5 ${STATUS_BADGE[status].className}`}>
                    {STATUS_BADGE[status].label}: {review.candidateCounts[status]}
                  </span>
                ))}
              </div>
            </div>

            {!canRatify && (
              <p data-testid="filter-review-readonly-note" className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] text-slate-700">
                Peran aktif <strong>{activeRole.jabatan}</strong> hanya dapat melihat antrean. Pengesahan dan penolakan
                kandidat hanya untuk Ketua PWM DIY atau Admin MDMC PP.
              </p>
            )}

            {review.candidates.length === 0 ? (
              <p data-testid="filter-review-candidates-empty" className="rounded-md border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">
                Belum ada kandidat. Kandidat muncul bila ≥ {review.minSupport} berita berbeda ditolak dengan alasan sejenis
                dan berbagi frasa 2–3 kata yang khas (bukan kosakata bencana atau nama tempat).
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table data-testid="filter-review-candidates" className="w-full min-w-[720px] text-left text-xs">
                  <thead className="border-b border-slate-200 text-[10.5px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-2 py-2">Frasa</th>
                      <th className="px-2 py-2">Jenis</th>
                      <th className="px-2 py-2">Dukungan</th>
                      <th className="px-2 py-2">Contoh judul</th>
                      <th className="px-2 py-2">Status</th>
                      <th className="px-2 py-2 text-right">Keputusan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {review.candidates.map((candidate) => (
                      <tr key={candidate.id} data-testid={`filter-candidate-${candidate.id}`} className="align-top">
                        <td className="px-2 py-2 font-mono font-bold text-slate-950">{candidate.phrase}</td>
                        <td className="px-2 py-2 text-slate-700">{candidate.kindLabel}</td>
                        <td className="px-2 py-2 font-mono">{candidate.supportCount} berita</td>
                        <td className="max-w-[280px] px-2 py-2 text-[11px] text-slate-600">
                          <ul className="list-disc space-y-0.5 pl-4">
                            {candidate.exampleTitles.map((title) => (
                              <li key={title}>{title}</li>
                            ))}
                          </ul>
                        </td>
                        <td className="px-2 py-2">
                          <span
                            data-testid={`filter-candidate-status-${candidate.id}`}
                            className={`inline-flex rounded px-2 py-0.5 text-[10.5px] font-extrabold ${STATUS_BADGE[candidate.status].className}`}
                          >
                            {STATUS_BADGE[candidate.status].label}
                          </span>
                          {candidate.decidedAt && (
                            <div className="mt-1 text-[10px] text-slate-500">
                              {candidate.decidedByJabatan ?? candidate.decidedByRole} ·{" "}
                              {formatIncidentTimeShort(candidate.decidedAt)}
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right">
                          {canRatify && candidate.status === "USULAN" && (
                            <div className="flex flex-col items-end gap-1.5">
                              <button
                                type="button"
                                data-testid={`filter-candidate-ratify-${candidate.id}`}
                                disabled={busyKey !== null}
                                onClick={() => void decide(candidate, "DISAHKAN")}
                                className="inline-flex min-h-[44px] items-center rounded-md bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                              >
                                Sahkan (demo)
                              </button>
                              <button
                                type="button"
                                data-testid={`filter-candidate-reject-${candidate.id}`}
                                disabled={busyKey !== null}
                                onClick={() => void decide(candidate, "DITOLAK")}
                                className="inline-flex min-h-[44px] items-center rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                              >
                                Tolak usulan
                              </button>
                            </div>
                          )}
                          {canRatify && candidate.status === "DISAHKAN" && (
                            <button
                              type="button"
                              data-testid={`filter-candidate-revoke-${candidate.id}`}
                              disabled={busyKey !== null}
                              onClick={() => void decide(candidate, "DITOLAK")}
                              className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-900 hover:bg-rose-100 disabled:opacity-50"
                            >
                              <Undo2 className="h-3 w-3" aria-hidden="true" />
                              Cabut persetujuan
                            </button>
                          )}
                          {canRatify && candidate.status === "DITOLAK" && (
                            <button
                              type="button"
                              data-testid={`filter-candidate-reopen-${candidate.id}`}
                              disabled={busyKey !== null}
                              onClick={() => void decide(candidate, "USULAN")}
                              className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                            >
                              <Undo2 className="h-3 w-3" aria-hidden="true" />
                              Buka kembali
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <h3 className="text-sm font-extrabold text-slate-950">Umpan balik terbaru per alasan</h3>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {review.groups.map((group) => (
                <div key={group.reason} data-testid={`filter-group-${group.reason}`} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900">{NEWS_FEEDBACK_REASON_LABELS[group.reason]}</div>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-slate-700">
                      {group.count}
                    </span>
                  </div>
                  {group.items.length === 0 ? (
                    <p className="mt-1.5 text-[11px] text-slate-400">Belum ada.</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {group.items.map((item) => (
                        <li key={item.id} className="flex items-start justify-between gap-2 rounded-md bg-slate-50 px-2 py-1.5 text-[11px]">
                          <div className="min-w-0">
                            <div className="font-semibold leading-snug text-slate-900">{item.incidentTitle}</div>
                            <div className="text-[10px] text-slate-500">
                              {item.sourceName || "Sumber tidak tercatat"} · {item.reportedByRole} ·{" "}
                              {formatIncidentTimeShort(item.createdAt)}
                            </div>
                          </div>
                          {canRevoke && (
                            <button
                              type="button"
                              data-testid={`filter-feedback-revoke-${item.incidentId}`}
                              aria-label={`Cabut seluruh umpan balik berita: ${item.incidentTitle}`}
                              disabled={busyKey !== null}
                              onClick={() => void revoke(item.incidentId, item.incidentTitle)}
                              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                            >
                              <Undo2 className="h-3 w-3" aria-hidden="true" />
                              Cabut
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">
              Butir yang dikonfirmasi &quot;sudah benar&quot; dan yang ditolak dapat diekspor sebagai kandidat golden set
              lewat <code>npm run audit:news -- --export-feedback</code>; tulis ulang judulnya sebelum masuk ke
              <code> data/fixtures/news-golden.json</code>.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
