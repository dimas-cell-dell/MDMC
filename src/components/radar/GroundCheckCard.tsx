"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  ExternalLink,
  Radio,
  Send,
  ShieldCheck,
  UserCheck,
  XCircle,
} from "lucide-react";
import { HAZARD_LABELS_ID } from "@/lib/radar/commandHelpers";
import {
  ALL_12_HAZARD_OPTIONS,
  DEFAULT_GROUND_CHECK_CHECKLIST,
  GROUND_CHECK_CHECKLIST_ITEMS,
  GROUND_CHECK_CHECKLIST_LABELS,
  GROUND_CHECK_DEADLINE_OPTIONS,
  describeGroundCheckAssignee,
  formatGroundCheckCountdown,
  recommendVerificationUnitClient,
  resolveGroundCheckUiState,
  type GroundCheckAssignmentClientDto,
  type GroundCheckAssignmentStatus,
} from "@/lib/radar/groundCheckHelpers";
import type { HazardType, IncidentRecord } from "@/lib/types/incident";

export interface GroundCheckAssignFormPayload {
  assignedUnit: string;
  assigneeName: string;
  assigneeContact: string;
  deadlineMinutes: number;
  checklist: string[];
  notes: string;
  regionName: string;
}

export interface GroundCheckConfirmFormPayload {
  status: Extract<
    GroundCheckAssignmentStatus,
    "CONFIRMED_DISASTER" | "CONFIRMED_SAFE"
  >;
  confirmedHazardType: HazardType | null;
  confirmedAffected: number | null;
  confirmedDisplaced: number | null;
  resultSummary: string;
}

export interface GroundCheckActionResult {
  ok: boolean;
  status: number;
  message?: string;
}

export interface GroundCheckCardProps {
  incident: IncidentRecord;
  assignment: GroundCheckAssignmentClientDto | null;
  loading: boolean;
  activeRoleJabatan: string;
  assignFormOpen: boolean;
  onOpenAssignForm: () => void;
  onCloseAssignForm: () => void;
  confirmFormOpen: boolean;
  onOpenConfirmForm: () => void;
  onCloseConfirmForm: () => void;
  onSubmitAssignment: (
    payload: GroundCheckAssignFormPayload
  ) => Promise<GroundCheckActionResult>;
  onSubmitConfirmation: (
    payload: GroundCheckConfirmFormPayload
  ) => Promise<GroundCheckActionResult>;
}

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback textarea
  }
  try {
    if (typeof document !== "undefined") {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function GroundCheckCard({
  incident,
  assignment,
  loading,
  activeRoleJabatan,
  assignFormOpen,
  onOpenAssignForm,
  onCloseAssignForm,
  confirmFormOpen,
  onOpenConfirmForm,
  onCloseConfirmForm,
  onSubmitAssignment,
  onSubmitConfirmation,
}: GroundCheckCardProps) {
  const ui = resolveGroundCheckUiState(incident, assignment);
  const recommended = recommendVerificationUnitClient(incident);

  // State form penugasan relawan
  const [unitInput, setUnitInput] = useState(recommended.unit);
  const [assigneeInput, setAssigneeInput] = useState(
    recommended.defaultAssigneeName
  );
  const [contactInput, setContactInput] = useState(
    "0812-0000-0101 (SIMULASI) / VHF 145.000 MHz"
  );
  const [deadlineMinutes, setDeadlineMinutes] = useState<number>(45);
  const [checklist, setChecklist] = useState<string[]>([
    ...DEFAULT_GROUND_CHECK_CHECKLIST,
  ]);
  const [notesInput, setNotesInput] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);

  // State form input hasil konfirmasi relawan
  const [confirmChoice, setConfirmChoice] = useState<
    "CONFIRMED_DISASTER" | "CONFIRMED_SAFE"
  >("CONFIRMED_DISASTER");
  const [confirmHazard, setConfirmHazard] = useState<HazardType>(
    incident.hazard === "cuaca_ekstrem" ? "banjir_bandang" : incident.hazard
  );
  const [confirmAffected, setConfirmAffected] = useState<string>(
    String(Math.max(0, incident.affected))
  );
  const [confirmDisplaced, setConfirmDisplaced] = useState<string>(
    String(Math.max(0, incident.displaced))
  );
  const [confirmSummary, setConfirmSummary] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);

  // State feedback, clipboard, radio preview, & live countdown
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    status: number;
    message: string;
  } | null>(null);
  const [waCopied, setWaCopied] = useState(false);
  const [radioCopied, setRadioCopied] = useState(false);
  const [showRadioScript, setShowRadioScript] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

  // Reset form defaults when incident changes
  useEffect(() => {
    const rec = recommendVerificationUnitClient(incident);
    setUnitInput(rec.unit);
    setAssigneeInput(rec.defaultAssigneeName);
    setContactInput("0812-0000-0101 (SIMULASI) / VHF 145.000 MHz");
    setDeadlineMinutes(45);
    setChecklist([...DEFAULT_GROUND_CHECK_CHECKLIST]);
    setNotesInput("");
    setConfirmChoice("CONFIRMED_DISASTER");
    setConfirmHazard(
      incident.hazard === "cuaca_ekstrem" ? "banjir_bandang" : incident.hazard
    );
    setConfirmAffected(String(Math.max(0, incident.affected)));
    setConfirmDisplaced(String(Math.max(0, incident.displaced)));
    setConfirmSummary("");
    setFeedback(null);
    setWaCopied(false);
    setRadioCopied(false);
    setShowRadioScript(false);
  }, [incident.id]);

  // Countdown batas waktu lapor (berjalan di klien saat tiket ASSIGNED / IN_PROGRESS)
  useEffect(() => {
    if (ui.state !== "ASSIGNED" && ui.state !== "IN_PROGRESS") {
      return;
    }
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [ui.state, assignment?.id]);

  const toggleChecklistItem = (key: string) => {
    setChecklist((prev) =>
      prev.includes(key)
        ? prev.length > 1
          ? prev.filter((k) => k !== key)
          : prev
        : [...prev, key]
    );
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssignBusy(true);
    setFeedback(null);
    try {
      const res = await onSubmitAssignment({
        assignedUnit: unitInput.trim() || recommended.unit,
        assigneeName: assigneeInput.trim() || recommended.defaultAssigneeName,
        assigneeContact: contactInput.trim(),
        deadlineMinutes,
        checklist:
          checklist.length > 0 ? checklist : [...DEFAULT_GROUND_CHECK_CHECKLIST],
        notes: notesInput.trim(),
        regionName: recommended.regionName,
      });
      if (res.ok) {
        setFeedback({
          ok: true,
          status: res.status,
          message:
            res.message ??
            "Tiket penugasan konfirmasi lapangan (Ground Check) terkirim ke relawan setempat.",
        });
        onCloseAssignForm();
      } else {
        setFeedback({
          ok: false,
          status: res.status,
          message:
            res.message ??
            `Penugasan ditolak (HTTP ${res.status}). Periksa peran aktif.`,
        });
      }
    } finally {
      setAssignBusy(false);
    }
  };

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfirmBusy(true);
    setFeedback(null);
    try {
      const parsedAffected = Number(confirmAffected);
      const parsedDisplaced = Number(confirmDisplaced);
      const defaultSummary =
        confirmChoice === "CONFIRMED_DISASTER"
          ? `Terkonfirmasi ${HAZARD_LABELS_ID[confirmHazard]} oleh relawan lapangan di ${recommended.regionName}.`
          : `Hujan deras di ${recommended.regionName} terkonfirmasi aman tanpa korban jiwa maupun kerusakan berarti.`;

      const res = await onSubmitConfirmation({
        status: confirmChoice,
        confirmedHazardType:
          confirmChoice === "CONFIRMED_DISASTER" ? confirmHazard : null,
        confirmedAffected:
          confirmChoice === "CONFIRMED_DISASTER" && Number.isFinite(parsedAffected)
            ? Math.max(0, Math.round(parsedAffected))
            : 0,
        confirmedDisplaced:
          confirmChoice === "CONFIRMED_DISASTER" && Number.isFinite(parsedDisplaced)
            ? Math.max(0, Math.round(parsedDisplaced))
            : 0,
        resultSummary: confirmSummary.trim() || defaultSummary,
      });
      if (res.ok) {
        setFeedback({
          ok: true,
          status: res.status,
          message:
            res.message ??
            (confirmChoice === "CONFIRMED_DISASTER"
              ? "Konfirmasi bencana tersimpan — pengerahan penuh QRD & Surat Tugas kini dibuka."
              : "Hasil konfirmasi aman tersimpan (Pantau Cuaca)."),
        });
        onCloseConfirmForm();
      } else {
        setFeedback({
          ok: false,
          status: res.status,
          message:
            res.message ?? `Pembaruan konfirmasi ditolak (HTTP ${res.status}).`,
        });
      }
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleCopyWhatsapp = async () => {
    if (!assignment?.whatsappMessage) return;
    await copyTextSafely(assignment.whatsappMessage);
    setWaCopied(true);
    window.setTimeout(() => setWaCopied(false), 3000);
  };

  const handleCopyRadio = async () => {
    if (!assignment?.radioScript) return;
    await copyTextSafely(assignment.radioScript);
    setRadioCopied(true);
    window.setTimeout(() => setRadioCopied(false), 3000);
  };

  const countdown =
    assignment && (ui.state === "ASSIGNED" || ui.state === "IN_PROGRESS")
      ? formatGroundCheckCountdown(
          assignment.createdAt,
          assignment.deadlineMinutes,
          nowMs ?? Date.parse(assignment.createdAt)
        )
      : null;

  const statusBadgeMeta = (() => {
    switch (ui.state) {
      case "ASSIGNED":
        return {
          label: "Relawan Ditugaskan",
          className: "border border-sky-400 bg-sky-100 text-sky-950",
        };
      case "IN_PROGRESS":
        return {
          label: "Relawan Ditugaskan · Sedang Cek",
          className: "border border-sky-500 bg-sky-600 text-white",
        };
      case "CONFIRMED_DISASTER":
        return {
          label: "Bencana Terkonfirmasi",
          className: "border border-rose-600 bg-rose-600 text-white",
        };
      case "CONFIRMED_BY_NEWS":
        return {
          label: "Bencana Terkonfirmasi · Berita Resmi",
          className: "border border-emerald-600 bg-emerald-600 text-white",
        };
      case "CONFIRMED_SAFE":
        return {
          label: "Terkonfirmasi Aman (Pantau Cuaca)",
          className: "border border-emerald-500 bg-emerald-100 text-emerald-950",
        };
      default:
        return {
          label: "Belum Ditugaskan",
          className: "border border-amber-400 bg-amber-100 text-amber-950",
        };
    }
  })();

  const cardToneClass =
    ui.state === "CONFIRMED_DISASTER"
      ? "border-rose-300 bg-rose-50/60"
      : ui.state === "CONFIRMED_BY_NEWS" || ui.state === "CONFIRMED_SAFE"
        ? "border-emerald-300 bg-emerald-50/60"
        : ui.state === "ASSIGNED" || ui.state === "IN_PROGRESS"
          ? "border-sky-300 bg-sky-50/50"
          : "border-amber-300 bg-amber-50/60";

  const confirmedHazardKey = (assignment?.confirmedHazardType ??
    incident.hazard) as HazardType;
  const confirmedHazardLabel =
    HAZARD_LABELS_ID[confirmedHazardKey] ?? String(confirmedHazardKey);
  const initialHazardLabel =
    assignment?.hazardType &&
    assignment.hazardType in HAZARD_LABELS_ID
      ? HAZARD_LABELS_ID[assignment.hazardType as HazardType]
      : HAZARD_LABELS_ID[incident.hazard];

  return (
    <section
      data-testid="drawer-ground-check-card"
      data-ground-check-state={ui.state}
      className={`rounded-xl border p-3 space-y-2.5 ${cardToneClass}`}
    >
      {/* Header Kartu */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-slate-900">
          <UserCheck className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
          Verifikasi Lapangan &amp; Penugasan Relawan
        </span>
        <span
          data-testid="ground-check-status-badge"
          className={`rounded px-2 py-0.5 text-[10px] font-bold ${statusBadgeMeta.className}`}
        >
          {statusBadgeMeta.label}
        </span>
      </div>

      {loading && (
        <div className="text-[11px] text-slate-600">
          Memeriksa status tiket konfirmasi lapangan...
        </div>
      )}

      {/* KONDISI 1: UNASSIGNED */}
      {!loading && ui.state === "UNASSIGNED" && !assignFormOpen && (
        <div
          data-testid="ground-check-unassigned-box"
          className="rounded-lg border border-amber-200 bg-white/95 p-2.5 space-y-2"
        >
          <p className="text-[11px] text-slate-700 leading-relaxed">
            Belum ada konfirmasi bencana dari relawan lapangan atau berita resmi.
            Tugaskan <strong>{recommended.unit}</strong> untuk mengecek kondisi
            nyata di lapangan sebelum memicu pengerahan penuh QRD.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-semibold text-slate-500">
              Rekomendasi unit: <strong className="text-slate-800">{recommended.unit}</strong>
            </span>
            <button
              type="button"
              data-testid="btn-open-assign-ground-check-inline"
              onClick={onOpenAssignForm}
              className="inline-flex items-center gap-1 rounded-md border border-amber-500 bg-amber-400 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300 transition"
            >
              <Send className="h-3 w-3" aria-hidden="true" />
              Tugaskan Relawan
            </button>
          </div>
        </div>
      )}

      {/* KONDISI 2: ASSIGNED / IN_PROGRESS */}
      {!loading &&
        (ui.state === "ASSIGNED" || ui.state === "IN_PROGRESS") &&
        assignment && (
          <div
            data-testid="ground-check-assigned-box"
            className="rounded-lg border border-sky-200 bg-white p-2.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-extrabold text-slate-900">
                  {assignment.assignedUnit}
                </div>
                <div className="text-[11px] text-slate-700">
                  Petugas: <strong>{assignment.assigneeName}</strong>
                  {assignment.assigneeContact ? ` · ${assignment.assigneeContact}` : ""}
                </div>
                {assignment.personalDataRedacted && (
                  <div data-testid="gc-personal-data-note" className="text-[10px] text-slate-600">
                    Nama &amp; kontak petugas hanya tampil untuk peran berwenang yang sudah masuk (pelindungan data pribadi).
                  </div>
                )}
                <div className="font-mono text-[10px] text-slate-500">
                  Tiket: {assignment.id}
                </div>
              </div>
              {countdown && (
                <span
                  data-testid="gc-deadline-countdown"
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                    countdown.expired
                      ? "bg-rose-100 text-rose-900 border border-rose-300"
                      : "bg-sky-100 text-sky-950 border border-sky-300"
                  }`}
                >
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {countdown.label}
                </span>
              )}
            </div>

            {/* Daftar Cek Lapangan */}
            <div className="rounded-md border border-slate-200 bg-slate-50 p-2 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
                Daftar Cek Lapangan ({assignment.checklist.length} poin)
              </div>
              <ul className="space-y-1 text-[10.5px] text-slate-700">
                {assignment.checklist.map((key) => (
                  <li key={key} className="flex items-start gap-1.5">
                    <ClipboardCheck
                      className="h-3.5 w-3.5 shrink-0 mt-0.5 text-sky-700"
                      aria-hidden="true"
                    />
                    <span>{GROUND_CHECK_CHECKLIST_LABELS[key] ?? key}</span>
                  </li>
                ))}
              </ul>
              {assignment.notes && (
                <p className="pt-1 text-[10.5px] text-slate-600 border-t border-slate-200">
                  <strong>Catatan:</strong> {assignment.notes}
                </p>
              )}
            </div>

            {/* Tombol Aksi Tiket: Salin WA, Buka Form /field, Input Hasil Konfirmasi */}
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <button
                type="button"
                data-testid="btn-copy-wa-instruction"
                onClick={() => void handleCopyWhatsapp()}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-emerald-600 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-950 hover:bg-emerald-100 transition"
              >
                {waCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span data-testid="gc-wa-copied-badge">Tersalin ✓</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Salin Instruksi WhatsApp</span>
                  </>
                )}
              </button>

              <Link
                href={assignment.fieldReportUrl}
                data-testid="link-open-field-assignment"
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100 transition"
              >
                <ExternalLink className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                <span>Buka Form Lapangan (/field)</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                data-testid="btn-toggle-radio-script"
                onClick={() => setShowRadioScript((v) => !v)}
                className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-600 hover:text-slate-900 hover:underline"
              >
                <Radio className="h-3 w-3" aria-hidden="true" />
                {showRadioScript ? "Tutup Naskah Radio" : "Lihat Naskah Radio ORARI/RAPI"}
              </button>

              <button
                type="button"
                data-testid="btn-open-confirm-result-form"
                onClick={confirmFormOpen ? onCloseConfirmForm : onOpenConfirmForm}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-slate-800 transition"
              >
                <ClipboardCheck className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                {confirmFormOpen ? "Tutup Form Konfirmasi" : "Input Hasil Konfirmasi Relawan"}
              </button>
            </div>

            {showRadioScript && (
              <div className="rounded-md border border-slate-300 bg-slate-900 p-2 text-[10px] font-mono text-emerald-200 space-y-1.5">
                <pre className="whitespace-pre-wrap leading-relaxed">
                  {assignment.radioScript}
                </pre>
                <button
                  type="button"
                  onClick={() => void handleCopyRadio()}
                  className="inline-flex items-center gap-1 rounded bg-white/15 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-white/25"
                >
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  {radioCopied ? "Naskah Radio Tersalin ✓" : "Salin Naskah Radio"}
                </button>
              </div>
            )}
          </div>
        )}

      {/* KONDISI 3: CONFIRMED_DISASTER atau CONFIRMED_BY_NEWS */}
      {!loading &&
        (ui.state === "CONFIRMED_DISASTER" || ui.state === "CONFIRMED_BY_NEWS") && (
          <div
            data-testid="ground-check-confirmed-disaster-box"
            className="rounded-lg border border-emerald-300 bg-white p-2.5 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-rose-900">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                Bencana Nyata Terkonfirmasi — QRD Penuh Dibuka
              </span>
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                Sumber:{" "}
                {ui.state === "CONFIRMED_BY_NEWS"
                  ? "Berita Resmi Kredibel"
                  : assignment?.confirmedSource === "BERITA_RESMI"
                    ? "Berita Resmi"
                    : "Relawan MDMC"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 font-bold text-rose-950">
                Jenis Teraktual:{" "}
                {assignment?.confirmedHazardType &&
                assignment.confirmedHazardType !== assignment.hazardType
                  ? `${initialHazardLabel} → ${confirmedHazardLabel}`
                  : confirmedHazardLabel}
              </span>
              <span className="font-mono text-slate-800">
                Terdampak:{" "}
                <strong>
                  {(
                    assignment?.confirmedAffected ?? incident.affected
                  ).toLocaleString("id-ID")}{" "}
                  jiwa
                </strong>
              </span>
              <span className="font-mono text-slate-800">
                Pengungsi:{" "}
                <strong>
                  {(
                    assignment?.confirmedDisplaced ?? incident.displaced
                  ).toLocaleString("id-ID")}{" "}
                  jiwa
                </strong>
              </span>
            </div>

            <p className="text-[11px] text-slate-700 leading-relaxed">
              {assignment?.resultSummary || incident.summary}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 pt-1 border-t border-slate-100">
              <span>
                {assignment
                  ? `Dikonfirmasi oleh ${describeGroundCheckAssignee(assignment)}`
                  : "Fusi otomatis BMKG Nowcast CAP × Media Kredibel Whitelist"}
              </span>
              {!assignment && (
                <button
                  type="button"
                  data-testid="btn-assign-followup-volunteer"
                  onClick={onOpenAssignForm}
                  className="font-bold text-emerald-800 hover:underline"
                >
                  + Tugaskan TRC Kaji Cepat
                </button>
              )}
              {assignment && (
                <Link
                  href={assignment.fieldReportUrl}
                  data-testid="link-open-field-assignment"
                  className="font-bold text-emerald-800 hover:underline"
                >
                  Lihat Form /field
                </Link>
              )}
            </div>
          </div>
        )}

      {/* KONDISI 4: CONFIRMED_SAFE */}
      {!loading && ui.state === "CONFIRMED_SAFE" && (
        <div
          data-testid="ground-check-confirmed-safe-box"
          className="rounded-lg border border-emerald-300 bg-white p-2.5 space-y-2"
        >
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-900">
            <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            <span>Terkonfirmasi Aman (Pantau Cuaca)</span>
          </div>
          <p className="text-[11px] text-slate-700 leading-relaxed">
            {assignment?.resultSummary ||
              "Relawan melaporkan hujan deras tanpa korban jiwa atau kerusakan signifikan. Pantauan cuaca tetap aktif."}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 text-[10px] text-slate-500">
            <span>
              {assignment
                ? `Petugas: ${describeGroundCheckAssignee(assignment)}`
                : "Pantauan relawan MDMC"}
            </span>
            {assignment && (
              <button
                type="button"
                data-testid="btn-open-confirm-result-form"
                onClick={confirmFormOpen ? onCloseConfirmForm : onOpenConfirmForm}
                className="font-bold text-amber-800 hover:underline"
              >
                Eskalasi / Ubah Hasil Konfirmasi
              </button>
            )}
          </div>
        </div>
      )}

      {/* FORM PENUGASAN RELAWAN (INLINE PANEL DI DALAM DRAWER) */}
      {assignFormOpen && (
        <form
          data-testid="ground-check-assign-form"
          onSubmit={(e) => void handleAssignSubmit(e)}
          className="rounded-lg border-2 border-amber-400 bg-white p-3 space-y-2.5 text-[11px]"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
            <span className="font-extrabold text-slate-900">
              Form Penugasan Konfirmasi Lapangan (Ground Check)
            </span>
            <span className="text-[10px] text-slate-500">
              Peran: <strong>{activeRoleJabatan}</strong>
            </span>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="gc-input-unit"
              className="block text-[10.5px] font-bold text-slate-700"
            >
              Unit TRC MDMC Setempat (Otomatis sesuai Provinsi/Kabupaten)
            </label>
            <input
              id="gc-input-unit"
              data-testid="gc-input-unit"
              type="text"
              required
              value={unitInput}
              onChange={(e) => setUnitInput(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="gc-input-assignee"
                className="block text-[10.5px] font-bold text-slate-700"
              >
                Koordinator / Relawan (Jabatan / Fiktif)
              </label>
              <input
                id="gc-input-assignee"
                data-testid="gc-input-assignee"
                type="text"
                required
                value={assigneeInput}
                onChange={(e) => setAssigneeInput(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="gc-input-contact"
                className="block text-[10.5px] font-bold text-slate-700"
              >
                Kontak Fiktif / Kanal Radio
              </label>
              <input
                id="gc-input-contact"
                data-testid="gc-input-contact"
                type="text"
                value={contactInput}
                onChange={(e) => setContactInput(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          {/* Pilihan Batas Waktu 30 / 45 / 60 menit */}
          <div className="space-y-1">
            <div className="text-[10.5px] font-bold text-slate-700">
              Batas Waktu Lapor
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {GROUND_CHECK_DEADLINE_OPTIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  data-testid={`gc-deadline-${mins}`}
                  aria-pressed={deadlineMinutes === mins}
                  onClick={() => setDeadlineMinutes(mins)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-bold transition ${
                    deadlineMinutes === mins
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {mins} menit
                </button>
              ))}
            </div>
          </div>

          {/* Checklist Verifikasi */}
          <div className="space-y-1">
            <div className="text-[10.5px] font-bold text-slate-700">
              Checklist Verifikasi Lapangan
            </div>
            <div className="space-y-1 rounded-md border border-slate-200 bg-slate-50 p-2">
              {GROUND_CHECK_CHECKLIST_ITEMS.map((item) => (
                <label
                  key={item.key}
                  className="flex items-start gap-2 text-[10.5px] text-slate-800 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checklist.includes(item.key)}
                    onChange={() => toggleChecklistItem(item.key)}
                    className="mt-0.5 rounded border-slate-400"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="gc-input-notes"
              className="block text-[10.5px] font-bold text-slate-700"
            >
              Catatan Koordinator (Opsional)
            </label>
            <textarea
              id="gc-input-notes"
              data-testid="gc-input-notes"
              rows={2}
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder="Contoh: Fokus cek sungai, jalur nasional, dan potensi genangan permukiman..."
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              data-testid="btn-cancel-ground-check-assignment"
              onClick={onCloseAssignForm}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={assignBusy}
              data-testid="btn-submit-ground-check-assignment"
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {assignBusy ? "Mengirim Tiket..." : "Kirim Tugas Konfirmasi"}
            </button>
          </div>
        </form>
      )}

      {/* FORM INPUT HASIL KONFIRMASI RELAWAN (INLINE DI TEMPAT) */}
      {confirmFormOpen && assignment && (
        <form
          data-testid="ground-check-result-form"
          onSubmit={(e) => void handleConfirmSubmit(e)}
          className="rounded-lg border-2 border-slate-900 bg-white p-3 space-y-2.5 text-[11px]"
        >
          <div className="font-extrabold text-slate-900 border-b border-slate-100 pb-1.5">
            Input Hasil Konfirmasi Lapangan Relawan ({assignment.id})
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="btn-choice-confirmed-disaster"
              aria-pressed={confirmChoice === "CONFIRMED_DISASTER"}
              onClick={() => setConfirmChoice("CONFIRMED_DISASTER")}
              className={`rounded-md border px-2.5 py-2 text-[11px] font-extrabold transition ${
                confirmChoice === "CONFIRMED_DISASTER"
                  ? "border-rose-700 bg-rose-600 text-white"
                  : "border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100"
              }`}
            >
              Terkonfirmasi Bencana
            </button>
            <button
              type="button"
              data-testid="btn-choice-confirmed-safe"
              aria-pressed={confirmChoice === "CONFIRMED_SAFE"}
              onClick={() => setConfirmChoice("CONFIRMED_SAFE")}
              className={`rounded-md border px-2.5 py-2 text-[11px] font-extrabold transition ${
                confirmChoice === "CONFIRMED_SAFE"
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100"
              }`}
            >
              Terkonfirmasi Aman
            </button>
          </div>

          {confirmChoice === "CONFIRMED_DISASTER" && (
            <div className="space-y-2 rounded-md border border-rose-200 bg-rose-50/50 p-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="gc-result-hazard"
                  className="block text-[10.5px] font-bold text-slate-700"
                >
                  Jenis Bencana Teraktual (Eskalasi bila perlu)
                </label>
                <select
                  id="gc-result-hazard"
                  data-testid="gc-result-hazard"
                  value={confirmHazard}
                  onChange={(e) => setConfirmHazard(e.target.value as HazardType)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  {ALL_12_HAZARD_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label
                    htmlFor="gc-result-affected"
                    className="block text-[10.5px] font-bold text-slate-700"
                  >
                    Jiwa Terdampak
                  </label>
                  <input
                    id="gc-result-affected"
                    data-testid="gc-result-affected"
                    type="number"
                    min={0}
                    value={confirmAffected}
                    onChange={(e) => setConfirmAffected(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="gc-result-displaced"
                    className="block text-[10.5px] font-bold text-slate-700"
                  >
                    Pengungsi (Jiwa)
                  </label>
                  <input
                    id="gc-result-displaced"
                    data-testid="gc-result-displaced"
                    type="number"
                    min={0}
                    value={confirmDisplaced}
                    onChange={(e) => setConfirmDisplaced(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="gc-result-summary"
              className="block text-[10.5px] font-bold text-slate-700"
            >
              Ringkasan Fakta Lapangan Relawan
            </label>
            <textarea
              id="gc-result-summary"
              data-testid="gc-result-summary"
              rows={2}
              value={confirmSummary}
              onChange={(e) => setConfirmSummary(e.target.value)}
              placeholder={
                confirmChoice === "CONFIRMED_DISASTER"
                  ? "Contoh: Genangan 80 cm merendam 2 kelurahan, 140 jiwa mengungsi ke masjid..."
                  : "Contoh: Hujan deras sudah reda, debit sungai normal, tidak ada korban atau kerusakan."
              }
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              data-testid="btn-cancel-ground-check-result"
              onClick={onCloseConfirmForm}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={confirmBusy}
              data-testid="btn-submit-ground-check-result"
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              {confirmBusy ? "Menyimpan..." : "Simpan Hasil Konfirmasi"}
            </button>
          </div>
        </form>
      )}

      {/* Feedback HTTP */}
      {feedback && (
        <div
          data-testid="ground-check-feedback"
          className={`rounded-md border p-2 text-[11px] flex items-start gap-1.5 ${
            feedback.ok
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : "border-red-300 bg-red-50 text-red-950"
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700" />
          ) : (
            <XCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-red-700" />
          )}
          <span>
            <strong>HTTP {feedback.status}:</strong> {feedback.message}
          </span>
        </div>
      )}
    </section>
  );
}
