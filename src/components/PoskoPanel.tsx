"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileDown,
  FileText,
  Lock,
  MapPin,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { DasarAturan } from "@/components/DasarAturan";
import type {
  CommandPostDto,
  PoskoSnapshotResult,
  VolunteerRequirementStatus,
} from "@/lib/engines/posko";

type PoskoTab = "poskor" | "posyan" | "relawan" | "dokumen";

const KALURAHAN_OPTIONS = [
  "Glagaharjo",
  "Kepuharjo",
  "Umbulharjo",
  "Argomulyo",
  "Hargobinangun",
  "Srihardono",
  "Seloharjo",
  "Imogiri",
  "Kebonagung",
  "Parangtritis",
] as const;

export function PoskoPanel() {
  const { activeRole, apiFetch } = useMdis();
  const searchParams = useSearchParams();
  const urlTab = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<PoskoTab>(() =>
    urlTab === "poskor" ||
    urlTab === "posyan" ||
    urlTab === "relawan" ||
    urlTab === "dokumen"
      ? urlTab
      : "poskor"
  );
  const [data, setData] = useState<PoskoSnapshotResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form Poskor
  const [poskorType, setPoskorType] = useState<"poskorda" | "poskorwil">("poskorda");
  const [poskorAssetId, setPoskorAssetId] = useState<string>("auto");
  const [poskorName, setPoskorName] = useState<string>("");
  const [poskorBusy, setPoskorBusy] = useState(false);
  const [poskorFeedback, setPoskorFeedback] = useState<{
    ok: boolean;
    status: number;
    message: string;
  } | null>(null);

  // Form Posyan
  const [posyanName, setPosyanName] = useState<string>("");
  const [posyanAssetId, setPosyanAssetId] = useState<string>("aum_sd_cangkringan");
  const [posyanKalurahan, setPosyanKalurahan] = useState<string[]>([
    "Glagaharjo",
    "Kepuharjo",
  ]);
  const [posyanChildren, setPosyanChildren] = useState<number>(320);
  const [posyanBusy, setPosyanBusy] = useState(false);
  const [posyanFeedback, setPosyanFeedback] = useState<{
    ok: boolean;
    status: number;
    message: string;
  } | null>(null);

  // Relawan filter & feedback
  const [volFilter, setVolFilter] = useState<"semua" | "ortom" | "mdmc" | "belum_lengkap">("semua");
  const [volBusyId, setVolBusyId] = useState<string | null>(null);
  const [volFeedback, setVolFeedback] = useState<{
    ok: boolean;
    status: number;
    message: string;
  } | null>(null);

  // Dokumen picker
  const [selectedDocVolunteerId, setSelectedDocVolunteerId] = useState<string>("prs_001");

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/posko", { cache: "no-store" });
      const body = (await res.json()) as PoskoSnapshotResult & {
        ok: boolean;
        error?: string;
      };
      if (!res.ok || !body.ok) {
        setError(body.error ?? "Gagal memuat data Poskor, Posyan, & Relawan.");
        return;
      }
      setData(body);
    } catch {
      setError("Gagal terhubung ke API Posko lokal.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const handleCreatePoskor = async (testHazardZone = false) => {
    setPoskorBusy(true);
    setPoskorFeedback(null);
    try {
      const payload = testHazardZone
        ? {
            postType: "poskorda" as const,
            kelas: "C" as const,
            name: "Poskorda Uji Dalam Zona Lahar Kali Gendol",
            customLocation: {
              label: "Titik Uji Tepi Kali Gendol (Dalam Poligon Lahar)",
              kabupaten: "Sleman",
              kapanewon: "Cangkringan",
              kalurahan: "Glagaharjo",
              lat: -7.602,
              lng: 110.454,
            },
          }
        : {
            postType: poskorType,
            kelas: poskorType === "poskorwil" ? ("B" as const) : ("C" as const),
            name: poskorName.trim() || undefined,
            assetId: poskorAssetId === "auto" ? undefined : poskorAssetId,
          };

      const res = await apiFetch("/api/v1/posko/poskor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        post?: CommandPostDto;
        recommendedSafeAssetName?: string;
      };
      if (res.ok && body.ok && body.post) {
        setPoskorFeedback({
          ok: true,
          status: res.status,
          message: `${body.post.name} dibentuk di ${body.post.assetName} (aman ${body.post.distanceToHazardKm} km di luar zona bahaya).`,
        });
        setPoskorName("");
        await loadSnapshot();
      } else {
        const rec = body.recommendedSafeAssetName
          ? ` Rekomendasi AUM aman: ${body.recommendedSafeAssetName}.`
          : "";
        setPoskorFeedback({
          ok: false,
          status: res.status,
          message: `${body.error ?? `Ditolak backend (HTTP ${res.status}).`}${rec}`,
        });
      }
    } finally {
      setPoskorBusy(false);
    }
  };

  const toggleKalurahan = (name: string) => {
    setPosyanKalurahan((prev) =>
      prev.includes(name) ? prev.filter((k) => k !== name) : [...prev, name]
    );
  };

  const handleCreatePosyan = async (overrideKalurahan?: string[]) => {
    setPosyanBusy(true);
    setPosyanFeedback(null);
    try {
      const targetKal = overrideKalurahan ?? posyanKalurahan;
      const res = await apiFetch("/api/v1/posko/posyan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: posyanName.trim() || undefined,
          assetId: posyanAssetId,
          servedKalurahan: targetKal,
          childrenCount: posyanChildren,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        post?: CommandPostDto;
      };
      if (res.ok && body.ok && body.post) {
        setPosyanFeedback({
          ok: true,
          status: res.status,
          message: `${body.post.name} dibuka melayani ${body.post.servedKalurahan.join(" & ")} dengan tim psikososial ${body.post.psychosocialTeamSize} relawan.`,
        });
        setPosyanName("");
        await loadSnapshot();
      } else {
        setPosyanFeedback({
          ok: false,
          status: res.status,
          message: body.error ?? `Ditolak backend (HTTP ${res.status}).`,
        });
      }
    } finally {
      setPosyanBusy(false);
    }
  };

  const handleUpdateVolunteer = async (
    vol: VolunteerRequirementStatus,
    patch: {
      issueSuratTugas?: boolean;
      healthChecked?: boolean;
      oriented?: boolean;
      targetStatus?: "siaga" | "draf_tugas" | "bertugas";
    }
  ) => {
    setVolBusyId(vol.personnelId);
    setVolFeedback(null);
    try {
      const res = await apiFetch(
        `/api/v1/posko/relawan/${encodeURIComponent(vol.personnelId)}/status`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(patch),
        }
      );
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        volunteer?: VolunteerRequirementStatus;
      };
      if (res.ok && body.ok && body.volunteer) {
        setVolFeedback({
          ok: true,
          status: res.status,
          message: `Relawan ${body.volunteer.name} diperbarui -> status: ${body.volunteer.status.toUpperCase()}${body.volunteer.suratTugasNumber ? ` (${body.volunteer.suratTugasNumber})` : ""}.`,
        });
        await loadSnapshot();
      } else {
        setVolFeedback({
          ok: false,
          status: res.status,
          message: body.error ?? `Ditolak backend (HTTP ${res.status}).`,
        });
      }
    } finally {
      setVolBusyId(null);
    }
  };

  const filteredVolunteers = useMemo(() => {
    const all = data?.volunteers ?? [];
    if (volFilter === "ortom") return all.filter((v) => v.orgType === "ortom");
    if (volFilter === "mdmc") return all.filter((v) => v.orgType === "mdmc");
    if (volFilter === "belum_lengkap") return all.filter((v) => !v.allThreeMet);
    return all;
  }, [data?.volunteers, volFilter]);

  const computedPsychosocialPreview = Math.max(
    8,
    Math.min(20, Math.ceil(Math.max(0, posyanChildren) / 50))
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-950 border border-amber-300">
                Internal MDMC (usulan)
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                PDB2019 hlm. 16, 24, 31–34, 37 · DRAF · SIMULASI
              </span>
              {data && (
                <span className="font-mono text-[11px] text-slate-500">
                  Jam Dunia {data.hhmm} WIB · {data.stats.totalPoskor} Poskor ·{" "}
                  {data.stats.totalPosyan} Posyan
                </span>
              )}
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              Poskor, Posyan, Relawan (3 Syarat Bertugas), &amp; Dokumen Draf
            </h1>
            <p className="text-xs text-slate-600 max-w-3xl">
              Lokasi Poskor dan Posyan diverifikasi secara spasial (Turf.js) di luar poligon zona bahaya; satu Posyan maksimal melayani{" "}
              <strong>2 kalurahan</strong> (HTTP 422 bila lebih); relawan baru berstatus <code>bertugas</code> setelah 3 syarat terpenuhi; serta ekspor DOCX &amp; PDF berwatermark{" "}
              <strong>&ldquo;DRAF · SIMULASI&rdquo;</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/qrd"
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              QRD &amp; Mode Radio
            </Link>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadSnapshot()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Segarkan
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "poskor", label: `Poskor (${data?.stats.totalPoskor ?? 0})`, icon: Building2 },
                { id: "posyan", label: `Posyan Maks 2 Kalurahan (${data?.stats.totalPosyan ?? 0})`, icon: MapPin },
                { id: "relawan", label: `Relawan & 3 Syarat (${data?.stats.volunteersBertugas ?? 0}/${data?.stats.totalVolunteers ?? 0})`, icon: Users },
                { id: "dokumen", label: "Dokumen Draf (DOCX/PDF)", icon: FileText },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`posko-tab-${t.id}`}
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    activeTab === t.id
                      ? "bg-slate-900 text-white shadow-xs"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {t.label}
                </button>
              );
            })}
          </div>
          <div className="text-xs text-slate-600">
            Peran aktif: <strong className="text-slate-900">{activeRole.jabatan}</strong>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
          {error}
        </div>
      )}

      {/* TAB 1: POSKOR (POSKORWIL & POSKORDA) */}
      {activeTab === "poskor" && data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-4">
            {data.poskorList.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-600">
                Belum ada Poskor aktif pada jam dunia {data.hhmm} WIB. Majukan jam dunia ke 09:30 (Kelas C / Poskorda) atau 13:20 (Kelas B / Poskorwil), atau bentuk Poskor baru di panel kanan.
              </div>
            ) : (
              data.poskorList.map((post) => (
                <section
                  key={post.id}
                  data-testid={`poskor-card-${post.id}`}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="kelas-respons-badge rounded px-2 py-0.5 text-[11px]">
                          KELAS {post.kelas} · {post.postType.toUpperCase()}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          Aman · {post.distanceToHazardKm} km di luar zona bahaya
                        </span>
                      </div>
                      <h2 className="text-base font-bold text-slate-900">{post.name}</h2>
                      <p className="text-xs text-slate-600">
                        AUM: <strong className="text-slate-900">{post.assetName}</strong> ·{" "}
                        {post.kalurahan}, {post.kapanewon}, {post.kabupaten} · SK:{" "}
                        <code className="font-mono">{post.skNumber ?? "-"}</code> ({post.ruleRef})
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <a
                        href={`/api/v1/docs/export?type=sk_poskor&format=docx&poskoId=${encodeURIComponent(post.id)}`}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-800 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-900"
                      >
                        <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                        SK DOCX
                      </a>
                      <a
                        href={`/api/v1/docs/export?type=sk_poskor&format=pdf&poskoId=${encodeURIComponent(post.id)}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-50"
                      >
                        <FileDown className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                        SK PDF
                      </a>
                    </div>
                  </div>

                  {/* Struktur Poskor PDB2019 */}
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Fungsi / Jabatan</th>
                          <th className="px-3 py-2 font-semibold">Unit Pengampu</th>
                          <th className="px-3 py-2 font-semibold">Rujukan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {post.structure.map((slot, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-slate-900">{slot.role}</div>
                              <div className="text-[11px] text-slate-600">{slot.responsibility}</div>
                            </td>
                            <td className="px-3 py-2 text-slate-800">{slot.unit}</td>
                            <td className="whitespace-nowrap px-3 py-2 font-mono text-[10px] text-slate-500">
                              {slot.reference}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))
            )}
          </div>

          <aside className="space-y-4">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <DasarAturan decision="posko" compact />

              <div className="border-t border-slate-100 pt-3 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <PlusCircle className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  Bentuk Poskor Baru (Aman Luar Zona Bahaya)
                </h3>

                <div className="space-y-2 text-xs">
                  <label className="block">
                    <span className="font-semibold text-slate-700">Skala Poskor</span>
                    <select
                      value={poskorType}
                      onChange={(e) =>
                        setPoskorType(e.target.value as "poskorda" | "poskorwil")
                      }
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="poskorda">Poskorda — Skala Daerah (Kelas C · PDB2019 hlm. 24)</option>
                      <option value="poskorwil">Poskorwil — Skala Wilayah (Kelas B · PDB2019 hlm. 16)</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="font-semibold text-slate-700">Lokasi Aset AUM</span>
                    <select
                      value={poskorAssetId}
                      onChange={(e) => setPoskorAssetId(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="auto">
                        Otomatis pilih AUM aman terbaik di luar zona bahaya
                      </option>
                      {data.assetEvaluations.map((a) => (
                        <option key={a.assetId} value={a.assetId}>
                          {a.name} ({a.kabupaten}) —{" "}
                          {a.safeFromHazard
                            ? `Aman ${a.distanceToHazardKm} km`
                            : "DALAM ZONA BAHAYA"}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="font-semibold text-slate-700">Nama Poskor (opsional)</span>
                    <input
                      type="text"
                      value={poskorName}
                      onChange={(e) => setPoskorName(e.target.value)}
                      placeholder="Mis. Poskorda MDMC PDM Bantul"
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={poskorBusy}
                    onClick={() => void handleCreatePoskor(false)}
                    data-testid="create-poskor-btn"
                    className="w-full rounded-md bg-emerald-800 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                  >
                    {poskorBusy ? "Memverifikasi Spasial..." : "Bentuk Poskor di Lokasi Aman"}
                  </button>

                  <button
                    type="button"
                    disabled={poskorBusy}
                    onClick={() => void handleCreatePoskor(true)}
                    data-testid="test-poskor-hazard-btn"
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100 disabled:opacity-50"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Uji Tolak Lokasi Dalam Zona Bahaya (HTTP 422)
                  </button>
                </div>

                {poskorFeedback && (
                  <div
                    data-testid="poskor-feedback"
                    className={`rounded-md border p-2.5 text-xs ${
                      poskorFeedback.ok
                        ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                        : "border-red-300 bg-red-50 text-red-950"
                    }`}
                  >
                    <div className="font-bold">HTTP {poskorFeedback.status}</div>
                    <p className="mt-0.5 text-[11px]">{poskorFeedback.message}</p>
                  </div>
                )}
              </div>
            </section>
          </aside>
        </div>
      )}

      {/* TAB 2: POSYAN (MAKS 2 KALURAHAN & PSIKOSOSIAL 8-20) */}
      {activeTab === "posyan" && data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-4">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Daftar Pos Pelayanan (Posyan) Aktif ({data.posyanList.length})
                  </h2>
                  <p className="text-xs text-slate-600">
                    Setiap Posyan dibatasi maksimal 2 kalurahan (PDB2019 hlm. 31) dengan tim psikososial 8–20 relawan (hlm. 34).
                  </p>
                </div>
              </div>

              {data.posyanList.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Belum ada Posyan aktif pada jam ini. Buka Posyan di formulir sebelah kanan atau majukan jam dunia ke 11:30 WIB.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {data.posyanList.map((py) => (
                    <div
                      key={py.id}
                      data-testid={`posyan-card-${py.id}`}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-slate-900">{py.name}</div>
                        <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                          Aman {py.distanceToHazardKm} km
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        AUM: <strong>{py.assetName}</strong> ({py.kabupaten})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {py.servedKalurahan.map((kal) => (
                          <span
                            key={kal}
                            className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-900"
                          >
                            Kalurahan {kal}
                          </span>
                        ))}
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-800">
                          {py.servedKalurahan.length}/2 maks
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[11px]">
                        <span>
                          Tim Psikososial:{" "}
                          <strong className="font-mono text-emerald-900">
                            {py.psychosocialTeamSize ?? 8} relawan
                          </strong>{" "}
                          (rentang 8–20)
                        </span>
                        <span>
                          Dapur Umum: <strong>{py.dapurUmumTeams} tim</strong>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-4">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <h3 className="text-sm font-bold text-slate-900">
                Buka Posyan Baru di Amal Usaha
              </h3>

              <div className="space-y-3 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-700">Lokasi Aset AUM</span>
                  <select
                    value={posyanAssetId}
                    onChange={(e) => setPosyanAssetId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    {data.assetEvaluations.map((a) => (
                      <option key={a.assetId} value={a.assetId}>
                        {a.name} ({a.kabupaten}) — Aman {a.distanceToHazardKm} km
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="font-semibold text-slate-700">Nama Posyan (opsional)</span>
                  <input
                    type="text"
                    value={posyanName}
                    onChange={(e) => setPosyanName(e.target.value)}
                    placeholder="Mis. Posyan Masjid Al-Falah Cangkringan"
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </label>

                <div>
                  <div className="flex items-center justify-between font-semibold text-slate-700">
                    <span>Kalurahan Dilayani (Maks 2)</span>
                    <span
                      className={`font-mono text-[11px] ${
                        posyanKalurahan.length > 2 ? "text-red-700 font-bold" : "text-emerald-800"
                      }`}
                    >
                      {posyanKalurahan.length} dipilih
                    </span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {KALURAHAN_OPTIONS.map((kal) => (
                      <label
                        key={kal}
                        className="flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={posyanKalurahan.includes(kal)}
                          onChange={() => toggleKalurahan(kal)}
                        />
                        <span>{kal}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <label className="block">
                  <div className="flex items-center justify-between font-semibold text-slate-700">
                    <span>Perkiraan Anak Penyintas</span>
                    <span className="font-mono text-emerald-900">
                      Tim Psikososial: {computedPsychosocialPreview} relawan
                    </span>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={2000}
                    value={posyanChildren}
                    onChange={(e) => setPosyanChildren(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                  />
                  <span className="text-[10px] text-slate-500">
                    Rumus PDB2019 hlm. 34: clamp(ceil(anak / 50), 8, 20)
                  </span>
                </label>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={posyanBusy}
                  onClick={() => void handleCreatePosyan()}
                  data-testid="create-posyan-btn"
                  className="w-full rounded-md bg-emerald-800 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  {posyanBusy ? "Membuka Posyan..." : "Buka Posyan di AUM Terpilih"}
                </button>

                <button
                  type="button"
                  disabled={posyanBusy}
                  onClick={() =>
                    void handleCreatePosyan(["Glagaharjo", "Kepuharjo", "Umbulharjo"])
                  }
                  data-testid="test-posyan-overlimit-btn"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100 disabled:opacity-50"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Uji Posyan 3 Kalurahan (Ditolak HTTP 422)
                </button>
              </div>

              {posyanFeedback && (
                <div
                  data-testid="posyan-feedback"
                  className={`rounded-md border p-2.5 text-xs ${
                    posyanFeedback.ok
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                      : "border-red-300 bg-red-50 text-red-950"
                  }`}
                >
                  <div className="font-bold">HTTP {posyanFeedback.status}</div>
                  <p className="mt-0.5 text-[11px]">{posyanFeedback.message}</p>
                </div>
              )}
            </section>
          </aside>
        </div>
      )}

      {/* TAB 3: RELAWAN & 3 SYARAT BERTUGAS (BAB 16: LINTAS DAERAH & 8 ORTOM) */}
      {activeTab === "relawan" && data && (
        <div className="space-y-6">
          {/* Ringkasan Lintas Daerah & 8 Ortom */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Mobilisasi Lintas Daerah &amp; 8 Ortom Wilayah DIY (Bab 16)
                </h2>
                <p className="text-xs text-slate-600">
                  Qaidah Ortom Ps. 6 &amp; PDB2019 hlm. 37 — relawan lintas PDM dan 8 ortom bergabung di bawah satu komando Poskor.
                </p>
              </div>
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                Hanya Nama Fiktif · Tanpa Nama Orang Nyata
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {data.crossDistrictOrtomSummary.map((unit) => (
                <div
                  key={unit.unitId}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-slate-900">{unit.name}</span>
                    <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                      {unit.orgType}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>
                      Bertugas: <strong className="font-mono">{unit.bertugasCount}</strong> / {unit.personnelTotal}
                    </span>
                    {unit.capacityStatus === "unknown" && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                        kapasitas unknown
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Tabel Relawan & 3 Syarat Bertugas */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Gerbang 3 Syarat Relawan Bertugas (PDB2019 hlm. 34 &amp; 37)
                </h2>
                <p className="text-xs text-slate-600">
                  Relawan hanya dapat berubah status ke <strong>BERTUGAS</strong> apabila memiliki (1) Surat Tugas, (2) Cek Kesehatan, dan (3) Orientasi. Kurang satu syarat → ditolak HTTP 422.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "semua", label: "Semua Relawan" },
                    { id: "belum_lengkap", label: "Belum 3 Syarat" },
                    { id: "ortom", label: "Ortom" },
                    { id: "mdmc", label: "MDMC" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setVolFilter(f.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      volFilter === f.id
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {volFeedback && (
              <div
                data-testid="volunteer-feedback"
                className={`rounded-md border p-3 text-xs flex items-start gap-2 ${
                  volFeedback.ok
                    ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                    : "border-red-300 bg-red-50 text-red-950"
                }`}
              >
                {volFeedback.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                )}
                <div>
                  <span className="font-bold">HTTP {volFeedback.status}:</span>{" "}
                  {volFeedback.message}
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Relawan (Fiktif)</th>
                    <th className="px-3 py-2.5 font-semibold">1. Surat Tugas</th>
                    <th className="px-3 py-2.5 font-semibold">2. Cek Kesehatan</th>
                    <th className="px-3 py-2.5 font-semibold">3. Orientasi</th>
                    <th className="px-3 py-2.5 font-semibold">Status &amp; Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredVolunteers.slice(0, 18).map((v) => {
                    const busy = volBusyId === v.personnelId;
                    return (
                      <tr key={v.personnelId} data-testid={`volunteer-row-${v.personnelId}`}>
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-slate-900">
                            {v.name}{" "}
                            <span className="font-mono text-[10px] font-normal text-slate-500">
                              ({v.personnelId})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {v.orgUnitName} · {v.competencies.join(", ")}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {v.phoneFiktif}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleUpdateVolunteer(v, {
                                issueSuratTugas: !v.suratTugasIssued,
                              })
                            }
                            className={`rounded px-2 py-1 text-[11px] font-semibold border ${
                              v.suratTugasIssued
                                ? "border-emerald-300 bg-emerald-100 text-emerald-950"
                                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            {v.suratTugasIssued
                              ? v.suratTugasNumber ?? "Terbit"
                              : "Terbitkan Surat Tugas"}
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleUpdateVolunteer(v, {
                                healthChecked: !v.healthChecked,
                              })
                            }
                            className={`rounded px-2 py-1 text-[11px] font-semibold border ${
                              v.healthChecked
                                ? "border-emerald-300 bg-emerald-100 text-emerald-950"
                                : "border-amber-300 bg-amber-50 text-amber-950"
                            }`}
                          >
                            {v.healthChecked ? "Lolos Cek Kesehatan" : "Belum Cek Kesehatan"}
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleUpdateVolunteer(v, {
                                oriented: !v.oriented,
                              })
                            }
                            className={`rounded px-2 py-1 text-[11px] font-semibold border ${
                              v.oriented
                                ? "border-emerald-300 bg-emerald-100 text-emerald-950"
                                : "border-amber-300 bg-amber-50 text-amber-950"
                            }`}
                          >
                            {v.oriented ? "Sudah Orientasi" : "Belum Orientasi"}
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                v.status === "bertugas"
                                  ? "bg-emerald-800 text-white"
                                  : v.status === "draf_tugas"
                                    ? "bg-blue-100 text-blue-900"
                                    : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {v.status}
                            </span>
                            {v.status !== "bertugas" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleUpdateVolunteer(v, {
                                    targetStatus: "bertugas",
                                  })
                                }
                                className="rounded bg-slate-900 px-2 py-1 text-[10px] font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                              >
                                Aktifkan Bertugas
                              </button>
                            )}
                            <a
                              href={`/api/v1/docs/export?type=surat_tugas&format=docx&personnelId=${encodeURIComponent(v.personnelId)}`}
                              className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-1.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <FileDown className="h-3 w-3" aria-hidden="true" />
                              DOCX
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: PUSAT DOKUMEN DRAF (DOCX & PDF BERWATERMARK "DRAF · SIMULASI") */}
      {activeTab === "dokumen" && data && (
        <div className="space-y-5">
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <strong>Watermark Mutlak &ldquo;DRAF · SIMULASI&rdquo;:</strong> Seluruh dokumen DOCX dan PDF yang dihasilkan MDIS memuat watermark <code>DRAF · SIMULASI</code> pada header, footer, dan badan dokumen, menggunakan angka tunggal dari dunia simulasi, serta bebas dari nama orang nyata.
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* 1. SK Pembentukan Poskor */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                  DRAF · SIMULASI
                </span>
                <h2 className="text-sm font-bold text-slate-900">
                  1. SK Pembentukan Poskor
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Mencakup dasar aturan persyarikatan, verifikasi lokasi aset AUM di luar zona bahaya, struktur Poskorwil (hlm. 16) / Poskorda (hlm. 24), dan kolom tanda tangan jabatan.
                </p>
              </div>
              <div className="space-y-2">
                <div className="flex gap-2">
                  <a
                    href="/api/v1/docs/export?type=sk_poskor&format=docx&postType=poskorda"
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-emerald-800 px-2.5 py-2 text-xs font-bold text-white hover:bg-emerald-900"
                  >
                    <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                    Poskorda DOCX
                  </a>
                  <a
                    href="/api/v1/docs/export?type=sk_poskor&format=pdf&postType=poskorda"
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    <FileDown className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                    Poskorda PDF
                  </a>
                </div>
                <div className="flex gap-2">
                  <a
                    href="/api/v1/docs/export?type=sk_poskor&format=docx&postType=poskorwil"
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
                  >
                    Poskorwil DOCX
                  </a>
                  <a
                    href="/api/v1/docs/export?type=sk_poskor&format=pdf&postType=poskorwil"
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Poskorwil PDF
                  </a>
                </div>
              </div>
            </section>

            {/* 2. Surat Tugas Relawan */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                  DRAF · SIMULASI · 000/TGS/III.0/H/2026
                </span>
                <h2 className="text-sm font-bold text-slate-900">
                  2. Surat Tugas Relawan
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Format nomor baku <code>000/TGS/III.0/H/2026</code> dengan nama relawan fiktif, kompetensi inti, kontak fiktif, dan matriks verifikasi 3 syarat bertugas.
                </p>
                <label className="block pt-1">
                  <span className="text-[11px] font-semibold text-slate-700">
                    Pilih Relawan Fiktif
                  </span>
                  <select
                    value={selectedDocVolunteerId}
                    onChange={(e) => setSelectedDocVolunteerId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  >
                    {data.volunteers.slice(0, 20).map((v) => (
                      <option key={v.personnelId} value={v.personnelId}>
                        {v.name} ({v.orgUnitName})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex gap-2">
                <a
                  href={`/api/v1/docs/export?type=surat_tugas&format=docx&personnelId=${encodeURIComponent(selectedDocVolunteerId)}`}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-emerald-800 px-2.5 py-2 text-xs font-bold text-white hover:bg-emerald-900"
                >
                  <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                  Unduh DOCX
                </a>
                <a
                  href={`/api/v1/docs/export?type=surat_tugas&format=pdf&personnelId=${encodeURIComponent(selectedDocVolunteerId)}`}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <FileDown className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                  Unduh PDF
                </a>
              </div>
            </section>

            {/* 3. Rencana Operasi 36-72 Jam */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                  DRAF · SIMULASI · 36–72 JAM
                </span>
                <h2 className="text-sm font-bold text-slate-900">
                  3. Rencana Operasi 36–72 Jam
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Berisi situasi &amp; rentang dampak dari fakta dunia, target 4 SPM (3 standar Sphere 2018 BERSUMBER), unit QRD terdekat, jaringan Posyan, dan protokol cadangan Mode Sinyal Putus.
                </p>
              </div>
              <div className="flex gap-2">
                <a
                  href="/api/v1/docs/export?type=rencana_operasi&format=docx"
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-emerald-800 px-2.5 py-2 text-xs font-bold text-white hover:bg-emerald-900"
                >
                  <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                  Unduh DOCX
                </a>
                <a
                  href="/api/v1/docs/export?type=rencana_operasi&format=pdf"
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <FileDown className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                  Unduh PDF
                </a>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
