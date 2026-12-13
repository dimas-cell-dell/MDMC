"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Backpack,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  MapPin,
  PhoneCall,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { ActionCardsPanel } from "@/components/actions/ActionCardsPanel";
import { ImpactAssessmentPanel } from "@/components/impact/ImpactAssessmentPanel";
import { liveImpactHeadline, valueText as impactValueText } from "@/lib/live/impact/impactView";
import { NewsFeedbackControl } from "@/components/news/NewsFeedbackControl";
import type { NewsFeedbackSubmitResult } from "@/components/news/NewsFeedbackDialog";
import {
  GroundCheckCard,
  type GroundCheckActionResult,
  type GroundCheckAssignFormPayload,
  type GroundCheckConfirmFormPayload,
} from "@/components/radar/GroundCheckCard";
import {
  EMERGENCY_HOTLINES,
  TAS_SIAGA_72H_ITEMS,
  getEvacuationGuideForHazard,
} from "@/lib/live/directoryHelpers";
import {
  HAZARD_LABELS_ID,
  SEVERITY_BADGE_MAP,
  formatIncidentTimeShort,
  getLifecycleVisualMeta,
  getTrustTierVisualMeta,
  isUnverifiedTier3,
} from "@/lib/radar/commandHelpers";
import {
  resolveBmkgCapDisplay,
  type GroundCheckAssignmentClientDto,
} from "@/lib/radar/groundCheckHelpers";
import type { IncidentRecord } from "@/lib/types/incident";

export interface IncidentTimelineEntryDto {
  id: string;
  incidentId: string;
  eventType: string;
  sourceName: string;
  summary: string;
  sourceUrl: string | null;
  occurredAt: string;
}

export interface IncidentDetailPanelProps {
  incidentId: string;
  initialIncident?: IncidentRecord | null;
  initialTimeline?: IncidentTimelineEntryDto[];
  initialAssignment?: GroundCheckAssignmentClientDto | null;
}

function getTimelineEventMeta(eventType: string): {
  label: string;
  badgeClass: string;
  dotClass: string;
} {
  switch (eventType) {
    case "BMKG_ALERT":
      return {
        label: "Peringatan Resmi BMKG",
        badgeClass: "border border-blue-300 bg-blue-50 text-blue-950",
        dotClass: "bg-blue-600",
      };
    case "IMPACT_SNAPSHOT":
      return {
        label: "Penilaian Dampak (Internal MDMC usulan)",
        badgeClass: "border border-teal-300 bg-teal-50 text-teal-950",
        dotClass: "bg-teal-600",
      };
    case "IMPACT_CORRECTION":
      return {
        label: "Koreksi Dampak Koordinator (Internal MDMC usulan)",
        badgeClass: "border border-violet-300 bg-violet-50 text-violet-950",
        dotClass: "bg-violet-600",
      };
    case "NEWS_FUSION":
      return {
        label: "Fusi Berita Kredibel",
        badgeClass: "border border-indigo-300 bg-indigo-50 text-indigo-950",
        dotClass: "bg-indigo-600",
      };
    case "GROUND_CHECK_ASSIGNED":
      return {
        label: "Penugasan Ground Check",
        badgeClass: "border border-sky-300 bg-sky-50 text-sky-950",
        dotClass: "bg-sky-600",
      };
    case "CITIZEN_REPORT":
      return {
        label: "Laporan Warga (Belum diverifikasi)",
        badgeClass: "border border-amber-300 bg-amber-50 text-amber-950",
        dotClass: "bg-amber-600",
      };
    case "GROUND_CHECK_CONFIRMED":
      return {
        label: "Konfirmasi Lapangan TRC",
        badgeClass: "border border-emerald-300 bg-emerald-50 text-emerald-950",
        dotClass: "bg-emerald-600",
      };
    case "QRD_DISPATCHED":
      return {
        label: "Pengerahan QRD MDMC",
        badgeClass: "border border-rose-300 bg-rose-50 text-rose-950",
        dotClass: "bg-rose-600",
      };
    case "RESOLVED":
      return {
        label: "Selesai / Diarsipkan",
        badgeClass: "border border-slate-300 bg-slate-100 text-slate-800",
        dotClass: "bg-slate-500",
      };
    default:
      return {
        label: "Deteksi Awal",
        badgeClass: "border border-amber-300 bg-amber-50 text-amber-950",
        dotClass: "bg-amber-500",
      };
  }
}

export function IncidentDetailPanel({
  incidentId,
  initialIncident,
  initialTimeline,
  initialAssignment,
}: IncidentDetailPanelProps) {
  const { activeRole, apiFetch } = useMdis();

  const [incident, setIncident] = useState<IncidentRecord | null>(
    initialIncident ?? null
  );
  const [timeline, setTimeline] = useState<IncidentTimelineEntryDto[]>(
    initialTimeline ?? []
  );
  const [assignment, setAssignment] =
    useState<GroundCheckAssignmentClientDto | null>(initialAssignment ?? null);
  const [loading, setLoading] = useState<boolean>(!initialIncident);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [shakemapFailed, setShakemapFailed] = useState<boolean>(false);
  const [assignFormOpen, setAssignFormOpen] = useState<boolean>(false);
  const [confirmFormOpen, setConfirmFormOpen] = useState<boolean>(false);
  const [newsFeedbackNotice, setNewsFeedbackNotice] = useState<string | null>(null);
  const [checkedTasSiaga, setCheckedTasSiaga] = useState<string[]>([
    "air_minum",
    "dokumen_penting",
  ]);

  const loadDetail = useCallback(async (options?: { silent?: boolean }) => {
    // `silent`: muat ulang tanpa membongkar panel (mis. setelah koreksi dampak) agar catatan hasil tetap tampil.
    if (!options?.silent) setLoading(true);
    setNotFound(false);
    try {
      const liveRes = await fetch(
        `/api/v1/live/incidents/${encodeURIComponent(incidentId)}`,
        { cache: "no-store" }
      );
      if (liveRes.ok) {
        const body = (await liveRes.json()) as {
          ok: boolean;
          incident?: IncidentRecord;
          timeline?: IncidentTimelineEntryDto[];
          assignment?: GroundCheckAssignmentClientDto | null;
        };
        if (body.ok && body.incident) {
          setIncident(body.incident);
          setTimeline(Array.isArray(body.timeline) ? body.timeline : []);
          setAssignment(body.assignment ?? null);
          setLoading(false);
          return;
        }
      }

      // Fallback bila pengguna membuka kejadian katalog Mode Simulasi dari /kejadian
      if (!incidentId.startsWith("live_")) {
        const simRes = await fetch("/api/v1/sim/incidents", { cache: "no-store" });
        if (simRes.ok) {
          const simBody = (await simRes.json()) as {
            ok: boolean;
            incidents?: IncidentRecord[];
          };
          const matched = simBody.incidents?.find((i) => i.id === incidentId);
          if (matched) {
            setIncident(matched);
            setTimeline([
              {
                id: `sim_${matched.id}`,
                incidentId: matched.id,
                eventType: "INGESTED",
                sourceName: matched.sourceName,
                summary: `${matched.title} — ${matched.summary}`,
                sourceUrl: null,
                occurredAt: matched.occurredAt,
              },
            ]);
            setAssignment(null);
            setLoading(false);
            return;
          }
        }
      }

      setNotFound(true);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [incidentId]);

  useEffect(() => {
    if (initialIncident) return;
    void loadDetail();
  }, [initialIncident, loadDetail]);

  const handleSubmitAssignment = async (
    payload: GroundCheckAssignFormPayload
  ): Promise<GroundCheckActionResult> => {
    if (!incident) {
      return { ok: false, status: 422, message: "Kejadian tidak tersedia." };
    }
    try {
      const res = await apiFetch("/api/v1/verification-assignments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          incidentId: incident.id,
          incidentTitle: incident.title,
          regionName: payload.regionName,
          hazardType: incident.hazard,
          assignedUnit: payload.assignedUnit,
          assigneeName: payload.assigneeName,
          assigneeContact: payload.assigneeContact || null,
          deadlineMinutes: payload.deadlineMinutes,
          checklist: payload.checklist,
          notes: payload.notes || null,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        assignment?: GroundCheckAssignmentClientDto;
      };
      if (res.ok && body.ok && body.assignment) {
        setAssignment(body.assignment);
        setIncident((prev) =>
          prev ? { ...prev, confirmationState: "ASSIGNED" } : prev
        );
        void loadDetail();
        return {
          ok: true,
          status: res.status,
          message: `Tiket ${body.assignment.id} berhasil dikirim ke ${body.assignment.assignedUnit}.`,
        };
      }
      return {
        ok: false,
        status: res.status,
        message: body.error ?? `Penugasan ditolak (HTTP ${res.status}).`,
      };
    } catch {
      return {
        ok: false,
        status: 500,
        message: "Gagal menghubungi endpoint penugasan konfirmasi lapangan.",
      };
    }
  };

  const handleSubmitConfirmation = async (
    payload: GroundCheckConfirmFormPayload
  ): Promise<GroundCheckActionResult> => {
    if (!incident || !assignment) {
      return { ok: false, status: 422, message: "Belum ada tiket penugasan aktif." };
    }
    try {
      const res = await apiFetch(
        `/api/v1/verification-assignments/${encodeURIComponent(assignment.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            status: payload.status,
            resultSummary: payload.resultSummary,
            confirmedHazardType: payload.confirmedHazardType,
            confirmedAffected: payload.confirmedAffected,
            confirmedDisplaced: payload.confirmedDisplaced,
            confirmedSource: "RELAWAN",
          }),
        }
      );
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        assignment?: GroundCheckAssignmentClientDto;
      };
      if (res.ok && body.ok && body.assignment) {
        setAssignment(body.assignment);
        void loadDetail();
        return {
          ok: true,
          status: res.status,
          message:
            payload.status === "CONFIRMED_DISASTER"
              ? "Konfirmasi bencana tersimpan dan tercatat pada linimasa kronologi."
              : "Hasil konfirmasi aman tersimpan pada linimasa kronologi.",
        };
      }
      return {
        ok: false,
        status: res.status,
        message: body.error ?? `Pembaruan konfirmasi ditolak (HTTP ${res.status}).`,
      };
    } catch {
      return {
        ok: false,
        status: 500,
        message: "Gagal menghubungi endpoint konfirmasi relawan.",
      };
    }
  };

  const toggleTasSiagaItem = (key: string) => {
    setCheckedTasSiaga((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 text-center text-sm text-slate-600">
        Memuat detail kejadian &amp; linimasa kronologi persisten...
      </div>
    );
  }

  if (notFound || !incident) {
    return (
      <div
        data-testid="incident-detail-not-found"
        className="mx-auto max-w-3xl px-4 py-12"
      >
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs space-y-3">
          <AlertTriangle
            className="mx-auto h-10 w-10 text-amber-600"
            aria-hidden="true"
          />
          <h1 className="text-xl font-black text-slate-900">
            Kejadian Tidak Ditemukan di Arsip
          </h1>
          <p className="text-xs text-slate-600">
            ID kejadian <code className="rounded bg-slate-100 px-1.5 py-0.5">{incidentId}</code>{" "}
            belum tercatat di arsip persisten MDIS atau telah dihapus.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-2">
            <Link
              href="/kejadian"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Kembali ke Direktori Bencana
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
            >
              Buka Peta Radar
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const unverified = isUnverifiedTier3(incident);
  const sevMeta = SEVERITY_BADGE_MAP[incident.severity];
  const tierMeta = getTrustTierVisualMeta(incident.trustTier);
  const lcMeta = getLifecycleVisualMeta(incident.lifecycleStatus);
  const capDisplay = resolveBmkgCapDisplay(incident);
  const evacuationGuide = getEvacuationGuideForHazard(incident.hazard);

  // N20-3: umpan balik "Bukan bencana alam" — penolakan memperbarui lencana siklus hidup di halaman ini.
  const handleNewsFeedbackSubmitted = (result: NewsFeedbackSubmitResult) => {
    if (result.lifecycleStatus === "DITOLAK_NON_KEJADIAN") {
      setIncident((prev) => (prev ? { ...prev, lifecycleStatus: "DITOLAK_NON_KEJADIAN" } : prev));
      setNewsFeedbackNotice(
        "Umpan balik tersimpan: berita ini ditandai bukan bencana alam dan disembunyikan dari peta & daftar Live (catatan internal MDMC; Status Resmi pemerintah tidak berubah)."
      );
    } else {
      setNewsFeedbackNotice("Umpan balik tersimpan: berita ini dikonfirmasi sudah benar sebagai kejadian bencana alam.");
    }
  };

  const effectiveTimeline: IncidentTimelineEntryDto[] =
    timeline.length > 0
      ? timeline
      : [
          {
            id: `initial_${incident.id}`,
            incidentId: incident.id,
            eventType: incident.sourceType === "BMKG" ? "BMKG_ALERT" : "INGESTED",
            sourceName: incident.sourceName,
            summary: incident.officialStatus ?? incident.title,
            sourceUrl: incident.sourceUrl ?? null,
            occurredAt: incident.occurredAt,
          },
        ];

  return (
    <div
      data-testid="incident-detail-page"
      className="mx-auto max-w-[1320px] space-y-5 px-4 py-6 sm:px-6"
    >
      {/* Top Bar Navigasi */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/kejadian"
          data-testid="detail-back-to-directory"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Kembali ke Direktori Bencana
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/?focusIncident=${encodeURIComponent(incident.id)}`}
            data-testid="detail-focus-map-link"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 transition"
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            Pusatkan di Peta Radar
          </Link>
          <Link
            href={`/dampak?incident=${encodeURIComponent(incident.id)}&mode=${incident.mode}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 transition"
          >
            Analisis Dampak (/dampak)
          </Link>
          <Link
            href={`/kebutuhan?hazard=${encodeURIComponent(incident.hazard)}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 transition"
          >
            Hitung Kebutuhan
          </Link>
          {incident.lifecycleStatus !== "DITOLAK_NON_KEJADIAN" && (
            <NewsFeedbackControl
              incident={incident}
              testId="detail-news-feedback-btn"
              onSubmitted={handleNewsFeedbackSubmitted}
            />
          )}
        </div>
      </div>

      <div role="status" aria-live="polite">
        {newsFeedbackNotice && (
          <div
            data-testid="detail-news-feedback-notice"
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950"
          >
            {newsFeedbackNotice}
          </div>
        )}
      </div>

      {/* Header Metadata & Pemisahan Mutlak Status Resmi vs Internal MDMC */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-slate-900 px-2 py-0.5 text-[10.5px] font-bold text-white">
            {HAZARD_LABELS_ID[incident.hazard] ?? incident.hazard}
          </span>
          <span
            className={`rounded px-2 py-0.5 text-[10.5px] font-bold ${tierMeta.badgeClassName}`}
          >
            {tierMeta.badgeText}
          </span>
          <span
            className={`rounded px-2 py-0.5 text-[10.5px] font-bold ${lcMeta.badgeClassName}`}
          >
            {lcMeta.label}
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            ID: {incident.id}
          </span>
        </div>

        <h1
          data-testid="detail-incident-title"
          className="text-2xl font-black tracking-tight text-slate-950"
        >
          {incident.title}
        </h1>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <strong>{incident.kabupatenNames.join(", ")}</strong>,{" "}
            {incident.provinceName ?? "Indonesia"} ({incident.coordinates[1].toFixed(4)},{" "}
            {incident.coordinates[0].toFixed(4)})
          </span>
          <span className="inline-flex items-center gap-1 font-mono">
            <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            {formatIncidentTimeShort(incident.occurredAt)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Radio className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
            Sumber Utama: <strong>{incident.sourceName}</strong>
          </span>
        </div>

        {/* Dua Kolom Terpisah Mutlak */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Kolom A: Status Resmi Pemerintah */}
          <div
            data-testid="detail-official-status-column"
            className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="rounded bg-blue-700 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">
                Status Resmi
              </span>
              <span className="font-mono text-[10px] text-blue-900">
                BMKG / PVMBG / BNPB / BPBD / VAAC
              </span>
            </div>
            <p className="text-sm font-bold text-slate-950">
              {incident.officialStatus ?? "Kosong (menunggu penetapan resmi)"}
            </p>
            {capDisplay && (
              <div className="rounded-lg border border-blue-200 bg-white/90 p-2.5 text-[11px] text-slate-700 space-y-1">
                <div className="font-bold text-blue-950">
                  Metadata BMKG CAP (WIB):
                </div>
                <div>Diterbitkan: {capDisplay.sentWib}</div>
                {(capDisplay.effectiveWib || capDisplay.expiresWib) && (
                  <div>
                    Masa berlaku: {capDisplay.effectiveWib ?? capDisplay.sentWib} –{" "}
                    {capDisplay.expiresWib ?? "s.d. dicabut"}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                  {capDisplay.primaryOfficialUrl && (
                    <a
                      href={capDisplay.primaryOfficialUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-blue-800 underline"
                    >
                      Buka Halaman Resmi BMKG Nowcast
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                  {capDisplay.rawCapXmlUrl && (
                    <a
                      href={capDisplay.rawCapXmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-slate-700 underline"
                    >
                      XML CAP Resmi
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            )}
            <p className="text-[11px] text-slate-600">
              Kolom ini hanya diisi oleh feed otoritas resmi pemerintah atau input manual pejabat; tidak pernah disalin dari status internal MDMC.
            </p>
          </div>

          {/* Kolom B: Internal MDMC (usulan) */}
          <div
            data-testid="detail-internal-status-column"
            className="rounded-xl border border-amber-300 bg-amber-50/50 p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-950">
                Internal MDMC (usulan)
              </span>
              <span className="text-[10px] font-semibold text-amber-950">
                Bukan Penetapan Resmi Pemerintah
              </span>
            </div>

            {unverified ? (
              <div className="rounded-lg border border-dashed border-amber-400 bg-white p-2.5 text-xs text-amber-950">
                <strong>Belum diverifikasi (Tier 3)</strong> — Estimasi dampak, lencana
                Siaga/Awas, Kelas Respons C/B/A, dan pengerahan QRD ditahan hingga
                dikonfirmasi koordinator atau relawan lapangan.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded px-2.5 py-0.5 text-xs font-extrabold ${sevMeta.className}`}
                  >
                    {sevMeta.label}
                  </span>
                  <span className="text-xs font-semibold text-slate-700">
                    Internal MDMC (usulan)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-center">
                  <div className="rounded-lg border border-slate-200 bg-white p-2">
                    <div className="text-[10px] text-slate-500">Terdampak</div>
                    <div className="font-mono text-sm font-black text-slate-950" data-testid="detail-metric-affected">
                      {incident.mode === "live"
                        ? liveImpactHeadline(incident).text
                        : incident.affected.toLocaleString("id-ID")}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2">
                    <div className="text-[10px] text-slate-500">Pengungsi</div>
                    <div className="font-mono text-sm font-black text-emerald-900" data-testid="detail-metric-displaced">
                      {incident.mode === "live"
                        ? incident.impactAssessment?.fields.mengungsiJiwa
                          ? impactValueText(incident.impactAssessment.fields.mengungsiJiwa)
                          : !incident.impactAssessment && incident.displaced > 0
                            ? incident.displaced.toLocaleString("id-ID")
                            : "Belum ada angka"
                        : incident.displaced.toLocaleString("id-ID")}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2">
                    <div className="text-[10px] text-slate-500">Rumah Terendam</div>
                    <div className="font-mono text-sm font-black text-sky-900">
                      {typeof incident.submergedHouses === "number"
                        ? incident.submergedHouses.toLocaleString("id-ID")
                        : "—"}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2">
                    <div className="text-[10px] text-slate-500">Tinggi Air</div>
                    <div className="font-mono text-sm font-black text-slate-900">
                      {typeof incident.waterLevelCm === "number"
                        ? `${incident.waterLevelCm} cm`
                        : "Tdk tertulis"}
                    </div>
                  </div>
                </div>
              </>
            )}

            <p className="text-xs text-slate-700 leading-relaxed">
              {incident.summary}
            </p>
          </div>
        </div>
      </section>

      {/* N25-9: Mode Live saja. "Yang perlu dilakukan" (kartu tindakan) di atas tabel angka, lalu Penilaian Dampak. */}
      {incident.mode === "live" && (
        <>
          <ActionCardsPanel
            incidentId={incident.id}
            hazard={incident.hazard}
            regionLabel={incident.kabupatenNames[0] ?? incident.provinceName ?? "wilayah terdampak"}
            assessment={incident.impactAssessment}
          />
          <ImpactAssessmentPanel
            incidentId={incident.id}
            assessment={incident.impactAssessment}
            onCorrected={() => void loadDetail({ silent: true })}
          />
        </>
      )}

      {/* Grid Utama 2 Kolom: Kiri (ShakeMap, Ground Check, Linimasa, Sumber) · Kanan (Panduan Evakuasi, Hotline, Tas Siaga) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-5">
          {/* Pratinjau ShakeMap BMKG (Khusus Gempa / Tsunami) */}
          {(incident.hazard === "gempa" || incident.hazard === "tsunami") &&
            (incident.shakemapUrl || incident.feltReport) && (
              <section
                data-testid="detail-bmkg-shakemap-card"
                className="rounded-2xl border border-sky-200 bg-white p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-black text-sky-950">
                    Peta Guncangan BMKG (ShakeMap &amp; Skala MMI)
                  </h2>
                  {incident.shakemapUrl && (
                    <a
                      href={incident.shakemapUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-sky-800 underline"
                    >
                      Buka Gambar Asli BMKG
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
                {incident.feltReport && (
                  <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-slate-800">
                    <strong className="text-sky-950">Dirasakan (MMI):</strong>{" "}
                    {incident.feltReport}
                  </div>
                )}
                {incident.shakemapUrl && !shakemapFailed ? (
                  <div className="overflow-hidden rounded-xl border border-sky-200 bg-slate-950">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={incident.shakemapUrl}
                      alt={`BMKG ShakeMap ${incident.title}`}
                      loading="lazy"
                      onError={() => setShakemapFailed(true)}
                      className="mx-auto max-h-[360px] w-full object-contain"
                    />
                  </div>
                ) : incident.shakemapUrl ? (
                  <div
                    data-testid="detail-shakemap-offline-fallback"
                    className="rounded-lg border border-dashed border-sky-300 bg-sky-50/50 p-3 text-xs text-slate-600"
                  >
                    Pratinjau gambar ShakeMap BMKG tidak dapat dimuat saat luring; koordinat pusat gempa dan laporan MMI resmi tetap tersedia di atas.
                  </div>
                ) : null}
              </section>
            )}

          {/* Kartu Penugasan Konfirmasi Lapangan (Ground Check N17) */}
          {incident.mode === "live" && (
            <GroundCheckCard
              incident={incident}
              assignment={assignment}
              loading={false}
              activeRoleJabatan={activeRole.jabatan}
              assignFormOpen={assignFormOpen}
              onOpenAssignForm={() => {
                setConfirmFormOpen(false);
                setAssignFormOpen(true);
              }}
              onCloseAssignForm={() => setAssignFormOpen(false)}
              confirmFormOpen={confirmFormOpen}
              onOpenConfirmForm={() => {
                setAssignFormOpen(false);
                setConfirmFormOpen(true);
              }}
              onCloseConfirmForm={() => setConfirmFormOpen(false)}
              onSubmitAssignment={handleSubmitAssignment}
              onSubmitConfirmation={handleSubmitConfirmation}
            />
          )}

          {/* Linimasa Kronologi Persisten (live_incident_timeline) */}
          <section
            data-testid="incident-timeline-section"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <h2 className="text-sm font-black text-slate-950">
                  Linimasa Kronologi Persisten ({effectiveTimeline.length} tahapan)
                </h2>
              </div>
              <span className="text-[11px] font-medium text-slate-500">
                BMKG / Deteksi → Fusi Media → Ground Check → QRD → Arsip
              </span>
            </div>

            <ol className="relative space-y-4 border-l-2 border-slate-200 pl-5">
              {effectiveTimeline.map((entry) => {
                const meta = getTimelineEventMeta(entry.eventType);
                return (
                  <li
                    key={entry.id}
                    data-testid={`timeline-item-${entry.eventType}`}
                    className="relative"
                  >
                    <span
                      className={`absolute -left-[27px] top-1 h-3 w-3 rounded-full ring-4 ring-white ${meta.dotClass}`}
                    />
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-extrabold ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        <span className="font-mono text-[10.5px] text-slate-500">
                          {formatIncidentTimeShort(entry.occurredAt)}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 leading-relaxed">
                        {entry.summary}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                        <span>Sumber: {entry.sourceName}</span>
                        {entry.sourceUrl && (
                          <a
                            href={entry.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-bold text-emerald-800 hover:underline"
                          >
                            Rujukan Sumber
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* Daftar Sumber Koroborasi */}
          {incident.corroboratingSources &&
            incident.corroboratingSources.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <h2 className="text-sm font-black text-slate-950">
                    Sumber Koroborasi &amp; Rujukan ({incident.corroboratingSources.length})
                  </h2>
                </div>
                <ul className="space-y-2">
                  {incident.corroboratingSources.map((src, idx) => (
                    <li
                      key={`${src.sourceName}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900">
                          {src.sourceName}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {src.title}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="font-mono text-slate-500">
                          {formatIncidentTimeShort(src.publishedAt)}
                        </span>
                        {src.sourceUrl && (
                          <a
                            href={src.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-bold text-emerald-800 underline"
                          >
                            Buka
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
        </div>

        {/* Kolom Kanan: Panduan Evakuasi, Hotline Darurat 112/115/117/119, & Checklist Tas Siaga 72 Jam */}
        <aside className="space-y-5">
          {/* Panduan Evakuasi Spesifik Bahaya */}
          <section
            data-testid="evacuation-guide-section"
            className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-xs space-y-3"
          >
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <h2 className="text-sm font-black text-slate-950">
                {evacuationGuide.title}
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {evacuationGuide.summary}
            </p>
            <ol className="space-y-2 text-xs text-slate-800">
              {evacuationGuide.steps.map((step, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2.5"
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-[10px] font-black text-white">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-[11px] font-semibold text-emerald-950">
              <strong>Catatan Operasi MDMC:</strong> {evacuationGuide.mdmcNote}
            </div>
          </section>

          {/* Hotline Darurat Nasional (tel:112 / 115 / 117 / 119) */}
          <section
            data-testid="emergency-hotlines-section"
            className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 shadow-xs space-y-3"
          >
            <div className="flex items-center gap-2">
              <PhoneCall className="h-4 w-4 text-rose-700" aria-hidden="true" />
              <h2 className="text-sm font-black text-rose-950">
                Hotline Darurat Nasional
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {EMERGENCY_HOTLINES.map((hotline) => (
                <a
                  key={hotline.number}
                  href={hotline.href}
                  data-testid={`hotline-${hotline.number}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-white px-3 py-2.5 hover:border-rose-400 hover:bg-rose-50 transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-950">
                      {hotline.label}
                    </div>
                    <div className="text-[10.5px] text-slate-600">
                      {hotline.agency}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-rose-600 px-2.5 py-1 font-mono text-sm font-black text-white">
                    {hotline.number}
                  </span>
                </a>
              ))}
            </div>
          </section>

          {/* Checklist Tas Siaga Bencana 72 Jam */}
          <section
            data-testid="tas-siaga-checklist"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Backpack className="h-4 w-4 text-amber-700" aria-hidden="true" />
                <h2 className="text-sm font-black text-slate-950">
                  Tas Siaga Bencana 72 Jam
                </h2>
              </div>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10.5px] font-extrabold text-amber-950">
                {checkedTasSiaga.length}/{TAS_SIAGA_72H_ITEMS.length} siap
              </span>
            </div>
            <div className="space-y-1.5">
              {TAS_SIAGA_72H_ITEMS.map((item) => {
                const isChecked = checkedTasSiaga.includes(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    data-testid={`tas-siaga-item-${item.key}`}
                    aria-pressed={isChecked}
                    onClick={() => toggleTasSiagaItem(item.key)}
                    className={`flex w-full items-start gap-2.5 rounded-lg border p-2 text-left transition ${
                      isChecked
                        ? "border-emerald-300 bg-emerald-50/70"
                        : "border-slate-200 bg-slate-50/50 hover:bg-slate-100"
                    }`}
                  >
                    {isChecked ? (
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                    ) : (
                      <ShieldCheck
                        className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-bold ${
                          isChecked
                            ? "text-emerald-950 line-through"
                            : "text-slate-900"
                        }`}
                      >
                        {item.label}
                      </div>
                      <div className="text-[10.5px] text-slate-600">
                        {item.detail}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
