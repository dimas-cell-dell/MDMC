"use client";

import React, { useState } from "react";
import { AlertTriangle, ExternalLink, Gauge } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { canManageLiveCards, CARD_ACTION_REQUIRED_NOTICE } from "@/lib/live/actions/cardPermissions";
import { buildImpactRows, officialColumnNote, NO_IMPACT_TEXT, type ImpactRow } from "@/lib/live/impact/impactView";
import { CORRECTION_REASON_MAX } from "@/lib/live/impact/impactCorrection";
import type { ImpactAssessment, ImpactCorrectionAction } from "@/lib/live/impact/impactTypes";

export interface ImpactAssessmentPanelProps {
  incidentId: string;
  assessment?: ImpactAssessment;
  /** Dipanggil setelah koreksi tersimpan agar induk memuat ulang kejadian. */
  onCorrected?: () => void;
}

function ConfidenceBar({ pct }: { pct: number }) {
  return (
    <div className="flex items-center gap-2" data-testid="impact-confidence">
      <div role="img" aria-label={`Keyakinan ${pct} persen`} className="h-2 w-16 overflow-hidden rounded bg-slate-200">
        <div className="h-full bg-slate-700" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      </div>
      <span className="text-xs font-bold tabular-nums text-slate-900">{pct}%</span>
    </div>
  );
}

function BasisChip({ row, testPrefix = "impact-basis" }: { row: ImpactRow; testPrefix?: string }) {
  return (
    <span
      data-testid={`${testPrefix}-${row.field}`}
      title={row.basisDescription}
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] ${row.basisClassName}`}
    >
      <span aria-hidden="true">{row.basisIcon}</span>
      {row.basisLabel}
    </span>
  );
}

function SourceList({ row }: { row: ImpactRow }) {
  return (
    <ul className="space-y-0.5 text-xs">
      {row.sources.map((s) => (
        <li key={`${s.name}-${s.url ?? ""}`}>
          {s.url ? (
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sky-800 underline">
              {s.name} <ExternalLink className="h-3 w-3" aria-hidden="true" />
              <span className="sr-only">(tautan sumber, tab baru)</span>
            </a>
          ) : (
            s.name
          )}
        </li>
      ))}
    </ul>
  );
}

export function ImpactAssessmentPanel({ incidentId, assessment, onCorrected }: ImpactAssessmentPanelProps) {
  const { apiFetch, session, activeRole } = useMdis();
  const rows = assessment ? buildImpactRows(assessment) : [];
  const canCorrect = Boolean(session) && canManageLiveCards(activeRole);
  const [editing, setEditing] = useState<ImpactRow | null>(null);
  const [action, setAction] = useState<ImpactCorrectionAction>("setujui");
  const [minV, setMinV] = useState("");
  const [maxV, setMaxV] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const open = (row: ImpactRow): void => {
    setEditing(row);
    setAction("setujui");
    setMinV("");
    setMaxV("");
    setReason("");
    setFormError(null);
  };

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setFormError(null);
    try {
      const body: Record<string, unknown> = { field: editing.field, action, reason };
      if (action === "koreksi") {
        body.min = Number(minV);
        body.max = Number(maxV === "" ? minV : maxV);
      }
      const res = await apiFetch(`/api/v1/live/incidents/${encodeURIComponent(incidentId)}/impact/correction`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; label?: string };
      if (!res.ok || !out.ok) {
        setFormError(out.error ?? (res.status === 401 ? "Masuk terlebih dahulu untuk mengoreksi." : "Koreksi gagal disimpan."));
        return;
      }
      setNotice(`${out.label ?? "Koreksi tersimpan"}. Tercatat di audit; tetap Internal MDMC (usulan), bukan Status Resmi.`);
      setEditing(null);
      onCorrected?.();
    } catch {
      setFormError("Koreksi gagal: jaringan tidak tersedia.");
    } finally {
      setBusy(false);
    }
  };

  const correctButton = (row: ImpactRow, prefix = "impact-correct"): React.ReactNode => {
    const official = row.basis === "RESMI";
    const reasonText = official ? "Angka RESMI tidak dapat dikoreksi dari panel ini." : !canCorrect ? CARD_ACTION_REQUIRED_NOTICE : undefined;
    return (
      <button
        type="button"
        data-testid={`${prefix}-${row.field}`}
        disabled={official || !canCorrect}
        title={reasonText}
        onClick={() => open(row)}
        className="min-h-11 rounded-lg border border-slate-500 bg-white px-3 text-xs font-bold text-slate-900 disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-500"
      >
        Koreksi
      </button>
    );
  };

  return (
    <section data-testid="impact-assessment-panel" aria-labelledby="impact-heading" className="rounded-2xl border border-slate-300 bg-white p-4 shadow-xs sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="impact-heading" className="flex items-center gap-2 text-base font-black text-slate-950">
          <Gauge className="h-5 w-5" aria-hidden="true" /> Penilaian Dampak
        </h2>
        <span className="rounded border-2 border-slate-700 px-2 py-0.5 text-[11px] font-black uppercase text-slate-900">Internal MDMC (usulan)</span>
      </div>

      {assessment?.uncalibrated && rows.some((r) => r.basis === "TURUNAN" || r.basis === "MODEL") && (
        <p className="flex items-start gap-1 rounded-lg border border-dashed border-violet-700 bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-950">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          BELUM TERKALIBRASI: angka turunan memakai asumsi bawaan, bukan data paparan wilayah/kalibrasi riwayat.
        </p>
      )}

      {rows.length === 0 ? (
        <p data-testid="impact-empty" className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-900">
          {assessment?.headline.label && assessment.headline.label !== NO_IMPACT_TEXT ? assessment.headline.label : NO_IMPACT_TEXT}
          <span className="mt-1 block text-xs font-normal text-slate-700">Angka tidak ditampilkan sebagai nol. Lihat kartu “Yang perlu dilakukan” untuk langkah mendapatkan data.</span>
        </p>
      ) : (
        <>
          {assessment && assessment.conflicts.length > 0 && (
            <p data-testid="impact-conflict-warning" role="alert" className="flex items-start gap-1 rounded-lg border-2 border-slate-800 bg-white px-3 py-2 text-xs font-bold text-slate-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Angka bertentangan antar-sumber pada: {assessment.conflicts.map((c) => c.field).join(", ")}. Verifikasi sebelum dipakai.
            </p>
          )}

          <div className="hidden md:block">
            <table data-testid="impact-table" className="w-full table-fixed border-collapse text-left text-sm">
              <caption className="sr-only">Penilaian dampak per bidang dengan dasar, keyakinan, sumber, waktu, dan fase</caption>
              <thead>
                <tr className="border-b-2 border-slate-800 text-xs">
                  <th scope="col" className="w-[15%] py-2 pr-2">Bidang</th>
                  <th scope="col" className="w-[17%] py-2 pr-2">Nilai</th>
                  <th scope="col" className="w-[11%] py-2 pr-2">Dasar</th>
                  <th scope="col" className="w-[12%] py-2 pr-2">Keyakinan</th>
                  <th scope="col" className="w-[17%] py-2 pr-2">Sumber</th>
                  <th scope="col" className="w-[13%] py-2 pr-2">Waktu dan fase</th>
                  <th scope="col" className="w-[8%] py-2 pr-2">Status Resmi</th>
                  <th scope="col" className="w-[7%] py-2">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.field} data-testid={`impact-row-${row.field}`} className="border-b border-slate-200 align-top">
                    <th scope="row" className="py-2 pr-2 font-bold text-slate-900">{row.label}</th>
                    <td className="py-2 pr-2">
                      <span data-testid={`impact-value-${row.field}`} className="font-black text-slate-950">{row.peakText ?? row.valueText}</span>
                      {row.peakText && <span className="block text-[11px] text-slate-600">puncak → sekarang</span>}
                      {row.derivation && <span data-testid={`impact-derivation-${row.field}`} className="mt-1 block text-[11px] text-violet-900">{row.derivation}</span>}
                      {row.conflictNote && <span className="mt-1 block text-[11px] font-bold text-slate-900">Konflik: {row.conflictNote}</span>}
                      {row.verificationText && <span className="mt-1 block text-[11px] text-slate-700">{row.verificationText}</span>}
                    </td>
                    <td className="py-2 pr-2"><BasisChip row={row} /></td>
                    <td className="py-2 pr-2"><ConfidenceBar pct={row.confidencePct} /></td>
                    <td className="py-2 pr-2"><SourceList row={row} /></td>
                    <td className="py-2 pr-2 text-xs">
                      <span className="block">{row.asOfText}</span>
                      <span data-testid={`impact-phase-${row.field}`} className="block font-semibold">{row.phaseText}</span>
                    </td>
                    <td className="py-2 pr-2 text-xs text-slate-600">{row.basis === "RESMI" ? "Angka resmi (lihat sumber)" : "—"}</td>
                    <td className="py-2">{correctButton(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="space-y-3 md:hidden" data-testid="impact-list-mobile">
            {rows.map((row) => (
              <li key={row.field} className="space-y-1 rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm text-slate-950">{row.label}</strong>
                  <BasisChip row={row} testPrefix="impact-basis-m" />
                </div>
                <p className="text-base font-black text-slate-950">{row.peakText ?? row.valueText}</p>
                {row.derivation && <p className="text-[11px] text-violet-900">{row.derivation}</p>}
                {row.conflictNote && <p className="text-[11px] font-bold text-slate-900">Konflik: {row.conflictNote}</p>}
                <ConfidenceBar pct={row.confidencePct} />
                <SourceList row={row} />
                <p className="text-xs">{row.asOfText} · {row.phaseText}</p>
                <p className="text-[11px] text-slate-600">Status Resmi: {row.basis === "RESMI" ? "angka resmi (lihat sumber)" : "—"}</p>
                {correctButton(row, "impact-correct-m")}
              </li>
            ))}
          </ul>

          <p data-testid="impact-official-note" className="text-xs text-slate-700">{officialColumnNote()}</p>
          {!canCorrect && <p data-testid="impact-correct-reason" className="text-xs text-slate-800">{CARD_ACTION_REQUIRED_NOTICE}</p>}
        </>
      )}

      <div role="status" aria-live="polite">
        {notice && <p data-testid="impact-notice" className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950">{notice}</p>}
      </div>

      {editing && (
        <form data-testid="impact-correction-form" onSubmit={(e) => void submit(e)} className="space-y-3 rounded-xl border-2 border-slate-800 bg-slate-50 p-3">
          <p className="text-sm font-black text-slate-950">Koreksi: {editing.label} (nilai sumber {editing.valueText}, {editing.basisLabel})</p>
          <fieldset className="flex flex-wrap gap-3 text-sm">
            <legend className="sr-only">Jenis koreksi</legend>
            {(["setujui", "koreksi", "tolak"] as const).map((a) => (
              <label key={a} className="inline-flex min-h-11 items-center gap-1">
                <input type="radio" name="correction-action" value={a} checked={action === a} onChange={() => setAction(a)} data-testid={`impact-action-${a}`} />
                {a === "setujui" ? "Setujui angka" : a === "koreksi" ? "Ganti nilai" : "Tolak angka"}
              </label>
            ))}
          </fieldset>
          {action === "koreksi" && (
            <div className="flex flex-wrap gap-3">
              <label className="text-xs font-bold">Minimum
                <input data-testid="impact-min" type="number" inputMode="decimal" step="any" value={minV} onChange={(e) => setMinV(e.target.value)} required className="mt-1 block min-h-11 w-28 rounded-md border border-slate-400 px-2 text-sm" />
              </label>
              <label className="text-xs font-bold">Maksimum (opsional)
                <input data-testid="impact-max" type="number" inputMode="decimal" step="any" value={maxV} onChange={(e) => setMaxV(e.target.value)} className="mt-1 block min-h-11 w-28 rounded-md border border-slate-400 px-2 text-sm" />
              </label>
            </div>
          )}
          <label className="block text-xs font-bold">Alasan (wajib, 5–{CORRECTION_REASON_MAX} karakter; jangan memuat nama atau nomor kontak)
            <textarea data-testid="impact-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={CORRECTION_REASON_MAX} required className="mt-1 w-full rounded-md border border-slate-400 p-2 text-sm font-normal" />
          </label>
          {formError && <p data-testid="impact-form-error" role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900">{formError}</p>}
          <div className="flex gap-2">
            <button type="submit" data-testid="impact-submit" disabled={busy || reason.trim().length < 5} className="min-h-11 rounded-lg bg-slate-900 px-4 text-xs font-bold text-white disabled:bg-slate-300 disabled:text-slate-600">
              Simpan koreksi
            </button>
            <button type="button" onClick={() => setEditing(null)} className="min-h-11 rounded-lg border border-slate-400 bg-white px-4 text-xs font-bold text-slate-800">Batal</button>
          </div>
          <p className="text-[11px] text-slate-700">Koreksi tidak menghapus nilai sumber, tercatat di audit berantai, dan hasilnya tetap Internal MDMC (usulan): bukan Status Resmi dan bukan Instruksi.</p>
        </form>
      )}
    </section>
  );
}
