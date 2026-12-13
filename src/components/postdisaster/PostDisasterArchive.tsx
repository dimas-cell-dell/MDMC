"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Archive } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { apiMode, inputClass, primaryButton, secondaryButton } from "./ui";

interface ArchiveEntry {
  incidentId: string;
  title: string;
  hazard: string;
  closedAt: string;
  summary: { actionsTotal: number; actionsOpen: number; actionsOverdue: number; recoveryTotal: number; recoveryDone: number };
}
interface Candidate {
  incidentId: string;
  title: string;
  hazard: string;
  opened: boolean;
}
interface Overdue {
  incidentId: string;
  incidentTitle: string;
  actionId: string;
  text: string;
  ownerTitle: string;
  dueDate: string;
}
interface SitrepEntry {
  id: string;
  sitrepNumber: number;
  title: string;
  status: string;
  createdAtWorldTime: string;
  watermark: string;
}
interface ListResponse {
  ok: boolean;
  dataLabel: "SIMULASI" | "LIVE";
  today: string;
  archive: ArchiveEntry[];
  candidates: Candidate[];
  overdue: Overdue[];
  sitreps: SitrepEntry[];
}

export function PostDisasterArchive() {
  const { mode, sessionReady, session, apiFetch } = useMdis();
  const m = apiMode(mode);
  const [data, setData] = useState<ListResponse | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [hazard, setHazard] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams({ mode: m });
    if (q.trim()) params.set("q", q.trim());
    if (hazard !== "all") params.set("hazard", hazard);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    try {
      const res = await fetch(`/api/v1/postdisaster?${params.toString()}`, { cache: "no-store" });
      const body = (await res.json()) as ListResponse;
      if (res.ok && body.ok) {
        setData(body);
        setLoadError(false);
      } else setLoadError(true);
    } catch {
      setLoadError(true);
    }
  }, [m, q, hazard, from, to]);

  useEffect(() => {
    if (!sessionReady) return;
    void load();
  }, [load, sessionReady, session]);

  async function openWorkspace(candidate: Candidate) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiFetch(`/api/v1/postdisaster/${encodeURIComponent(candidate.incidentId)}?mode=${m}`, { method: "POST" });
      const body = (await res.json()) as { ok: boolean; error?: string };
      setMessage(res.ok && body.ok ? { tone: "ok", text: "Ruang kerja pascabencana dibuka." } : { tone: "error", text: body.error ?? "Permintaan gagal." });
      if (res.ok && body.ok) await load();
    } catch {
      setMessage({ tone: "error", text: "Permintaan gagal. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  const hazards = Array.from(new Set((data?.candidates ?? []).map((c) => c.hazard))).sort();
  const open = (data?.candidates ?? []).filter((c) => !c.opened);

  return (
    <section data-testid="arsip-page" className="mx-auto max-w-5xl space-y-5 px-3">
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <Archive className="h-5 w-5" aria-hidden="true" /> Arsip dan Pemulihan Pascabencana
          <span data-testid="arsip-mode-badge" className="rounded border border-slate-400 px-2 py-0.5 text-xs font-bold text-slate-800">
            {data?.dataLabel ?? (m === "live" ? "LIVE" : "SIMULASI")}
          </span>
        </h1>
        <p className="text-sm text-slate-700">
          Setelah insiden ditutup, tim menyusun After Action Review (AAR), tindak lanjut dengan penanggung jawab berupa jabatan, dan rencana
          rehabilitasi-rekonstruksi. Isi di sini adalah catatan internal MDMC (usulan), bukan status resmi BMKG/BNPB/BPBD.
          {m === "simulation" ? " Seluruh angka dan biaya pada mode ini berlabel SIMULASI." : " Insiden Live baru dapat dibuka setelah koordinator menandainya Selesai/Arsip."}
        </p>
      </header>

      <div role="status" aria-live="polite" data-testid="arsip-message">
        {message && <p className={message.tone === "ok" ? "text-sm font-semibold text-emerald-800" : "text-sm font-semibold text-red-800"}>{message.text}</p>}
        {loadError && <p className="text-sm font-semibold text-red-800">Data arsip belum dapat dimuat.</p>}
      </div>

      <form
        data-testid="arsip-filter"
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          void load();
        }}
      >
        <label className="text-sm font-semibold text-slate-800 sm:col-span-2">
          Cari insiden
          <input data-testid="arsip-search" className={inputClass} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Judul atau jenis bahaya" />
        </label>
        <label className="text-sm font-semibold text-slate-800">
          Jenis bahaya
          <select data-testid="arsip-hazard" className={inputClass} value={hazard} onChange={(e) => setHazard(e.target.value)}>
            <option value="all">Semua</option>
            {hazards.map((h) => (
              <option key={h} value={h}>
                {h.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end">
          <button type="submit" className={primaryButton} data-testid="arsip-apply">
            Terapkan
          </button>
        </div>
        <label className="text-sm font-semibold text-slate-800">
          Dari tanggal
          <input type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm font-semibold text-slate-800">
          Sampai tanggal
          <input type="date" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </form>

      <section aria-labelledby="arsip-overdue-h" data-testid="arsip-overdue" className="rounded-xl border border-amber-300 bg-amber-50 p-4">
        <h2 id="arsip-overdue-h" className="text-base font-bold text-amber-950">
          Tindak lanjut lewat tenggat ({data?.overdue.length ?? 0})
        </h2>
        {data && data.overdue.length === 0 ? (
          <p className="mt-1 text-sm text-slate-700">Tidak ada tindak lanjut yang lewat tenggat pada {data.today}.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm text-slate-900">
            {data?.overdue.map((item) => (
              <li key={`${item.incidentId}-${item.actionId}`}>
                <Link className="font-semibold underline" href={`/arsip/${encodeURIComponent(item.incidentId)}`}>
                  {item.incidentTitle}
                </Link>
                : {item.text} ({item.ownerTitle}, tenggat {item.dueDate})
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="arsip-list-h" className="space-y-2">
        <h2 id="arsip-list-h" className="text-base font-bold text-slate-900">
          Ruang kerja terbuka ({data?.archive.length ?? 0})
        </h2>
        {data && data.archive.length === 0 && <p className="text-sm text-slate-700">Belum ada ruang kerja pascabencana yang cocok dengan filter ini.</p>}
        <ul data-testid="arsip-list" className="space-y-2">
          {data?.archive.map((entry) => (
            <li key={entry.incidentId} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
              <Link className="font-bold text-emerald-800 underline" href={`/arsip/${encodeURIComponent(entry.incidentId)}`}>
                {entry.title}
              </Link>
              <p className="text-slate-700">
                {entry.hazard.replace(/_/g, " ")} | ditutup {entry.closedAt.slice(0, 10)} | tindak lanjut {entry.summary.actionsTotal - entry.summary.actionsOpen}/{entry.summary.actionsTotal} selesai
                {entry.summary.actionsOverdue > 0 ? `, ${entry.summary.actionsOverdue} lewat tenggat` : ""} | pemulihan {entry.summary.recoveryDone}/{entry.summary.recoveryTotal} butir selesai
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="arsip-sitrep-h" className="space-y-2">
        <h2 id="arsip-sitrep-h" className="text-base font-bold text-slate-900">
          Arsip SITREP ({data?.sitreps.length ?? 0})
        </h2>
        {m === "live" ? (
          <p className="text-sm text-slate-700">Mode Live belum menyimpan SITREP; arsip SITREP tersedia pada Mode Simulasi.</p>
        ) : data && data.sitreps.length === 0 ? (
          <p className="text-sm text-slate-700">Belum ada SITREP tersimpan yang cocok dengan filter ini. SITREP dibuat dari rapat harian di Mode Simulasi.</p>
        ) : null}
        <ul data-testid="arsip-sitrep-list" className="space-y-2">
          {data?.sitreps.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm">
              <span>
                <span className="font-semibold text-slate-900">SITREP #{entry.sitrepNumber}: {entry.title}</span>{" "}
                <span className="text-slate-600">({entry.status}, {entry.createdAtWorldTime.slice(0, 16).replace("T", " ")}, {entry.watermark})</span>
              </span>
            </li>
          ))}
        </ul>
        {m === "simulation" && (
          <div className="flex flex-wrap gap-2">
            <a className={secondaryButton} href="/api/v1/docs/export?type=sitrep&format=docx" data-testid="sitrep-export-docx">
              Unduh SITREP terbaru (DOCX)
            </a>
            <a className={secondaryButton} href="/api/v1/docs/export?type=sitrep&format=pdf" data-testid="sitrep-export-pdf">
              Unduh SITREP terbaru (PDF)
            </a>
          </div>
        )}
      </section>

      <section aria-labelledby="arsip-cand-h" className="space-y-2">
        <h2 id="arsip-cand-h" className="text-base font-bold text-slate-900">
          Insiden yang dapat ditutup ({open.length})
        </h2>
        {open.length === 0 && <p className="text-sm text-slate-700">{m === "live" ? "Belum ada insiden Live berstatus Selesai/Arsip tanpa ruang kerja." : "Semua insiden simulasi sudah memiliki ruang kerja."}</p>}
        <ul data-testid="arsip-candidates" className="space-y-2">
          {open.map((candidate) => (
            <li key={candidate.incidentId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm">
              <span>
                <span className="font-semibold text-slate-900">{candidate.title}</span> <span className="text-slate-600">({candidate.hazard.replace(/_/g, " ")})</span>
              </span>
              <button type="button" className={secondaryButton} disabled={busy} data-testid={`btn-open-${candidate.incidentId}`} onClick={() => void openWorkspace(candidate)}>
                Tutup insiden dan buka ruang kerja
              </button>
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}