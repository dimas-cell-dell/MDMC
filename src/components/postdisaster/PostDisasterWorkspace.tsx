"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileDown } from "lucide-react";
import { DasarAturan } from "@/components/DasarAturan";
import { useMdis } from "@/components/shell/MdisProvider";
import {
  RECOVERY_CATEGORIES,
  RECOVERY_CATEGORY_LABEL,
  RECOVERY_STATUSES,
  RECOVERY_STATUS_LABEL,
  type AarAction,
  type AarRecord,
  type RecoveryCategory,
  type RecoveryItem,
  type RecoveryStatus,
} from "@/lib/postdisaster/types";
import { apiMode, inputClass, primaryButton, secondaryButton } from "./ui";

interface WorkspaceData {
  aar: AarRecord;
  recovery: RecoveryItem[];
  summary: { actionsTotal: number; actionsOpen: number; actionsOverdue: number; recoveryTotal: number; recoveryDone: number };
  overdueActionIds: string[];
}
interface GetResponse {
  ok: boolean;
  dataLabel: "SIMULASI" | "LIVE";
  opened: boolean;
  workspace?: WorkspaceData;
  canOpen?: boolean;
  reason?: string | null;
  incident?: { incidentId: string; title: string; hazard: string } | null;
}

function rupiah(value: number | null): string {
  return value === null ? "Belum diperkirakan" : `Rp ${value.toLocaleString("id-ID")}`;
}

export function PostDisasterWorkspace({ incidentId }: { incidentId: string }) {
  const { mode, sessionReady, session, apiFetch } = useMdis();
  const m = apiMode(mode);
  const base = `/api/v1/postdisaster/${encodeURIComponent(incidentId)}`;
  const [data, setData] = useState<GetResponse | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [fields, setFields] = useState({ planned: "", happened: "", gap: "", cause: "" });
  const [actions, setActions] = useState<AarAction[]>([]);
  const [newAction, setNewAction] = useState({ text: "", ownerTitle: "", ownerUnit: "", dueDate: "" });
  const [rec, setRec] = useState<{ category: RecoveryCategory; description: string; status: RecoveryStatus; cost: string; lazismu: string }>({
    category: "hunian",
    description: "",
    status: "rencana",
    cost: "",
    lazismu: "",
  });

  const syncFrom = useCallback((ws: WorkspaceData) => {
    setFields({ planned: ws.aar.planned, happened: ws.aar.happened, gap: ws.aar.gap, cause: ws.aar.cause });
    setActions(ws.aar.actions);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${base}?mode=${m}`, { cache: "no-store" });
      const body = (await res.json()) as GetResponse;
      if (res.ok && body.ok) {
        setData(body);
        setLoadError(false);
        if (body.workspace) syncFrom(body.workspace);
      } else setLoadError(true);
    } catch {
      setLoadError(true);
    }
  }, [base, m, syncFrom]);

  useEffect(() => {
    if (!sessionReady) return;
    void load();
  }, [load, sessionReady, session]);

  async function send(path: string, method: string, payload: unknown, okText: string) {
    if (busy) return false;
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiFetch(`${path}?mode=${m}`, { method, headers: { "content-type": "application/json" }, body: payload === undefined ? undefined : JSON.stringify(payload) });
      const body = (await res.json()) as { ok: boolean; error?: string; workspace?: WorkspaceData };
      if (res.ok && body.ok) {
        setMessage({ tone: "ok", text: okText });
        if (body.workspace) {
          setData((prev) => ({ ...(prev ?? { ok: true, dataLabel: m === "live" ? "LIVE" : "SIMULASI" }), opened: true, workspace: body.workspace }));
          syncFrom(body.workspace);
        }
        return true;
      }
      setMessage({ tone: "error", text: body.error ?? "Permintaan gagal." });
      return false;
    } catch {
      setMessage({ tone: "error", text: "Permintaan gagal. Periksa koneksi lalu coba lagi." });
      return false;
    } finally {
      setBusy(false);
    }
  }

  function addAction() {
    if (newAction.text.trim().length < 3 || !newAction.ownerTitle.trim() || !newAction.dueDate) {
      setMessage({ tone: "error", text: "Isi uraian tindakan, jabatan penanggung jawab, dan tenggat." });
      return;
    }
    setActions((prev) => [
      ...prev,
      { id: `act_${Math.random().toString(36).slice(2, 10)}`, text: newAction.text.trim(), ownerTitle: newAction.ownerTitle.trim(), ownerUnit: newAction.ownerUnit.trim() || null, dueDate: newAction.dueDate, done: false },
    ]);
    setNewAction({ text: "", ownerTitle: "", ownerUnit: "", dueDate: "" });
    setMessage({ tone: "ok", text: "Tindakan ditambahkan ke daftar. Klik Simpan AAR untuk menyimpan." });
  }

  async function saveRecovery(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload: Record<string, unknown> = { category: rec.category, description: rec.description, status: rec.status };
    if (rec.cost.trim() !== "") payload.estimatedCostIdr = Number(rec.cost);
    if (rec.lazismu.trim() !== "") payload.lazismuReference = rec.lazismu;
    if (await send(`${base}/recovery`, "PUT", payload, "Butir pemulihan disimpan.")) setRec({ ...rec, description: "", cost: "", lazismu: "" });
  }

  const ws = data?.workspace;
  const label = data?.dataLabel ?? (m === "live" ? "LIVE" : "SIMULASI");

  return (
    <section data-testid="arsip-workspace" className="mx-auto max-w-4xl space-y-5 px-3">
      <nav aria-label="Navigasi arsip">
        <Link className="text-sm font-semibold text-emerald-800 underline" href="/arsip">
          Kembali ke arsip pascabencana
        </Link>
      </nav>
      <header className="space-y-2">
        <h1 className="text-xl font-bold text-slate-900">
          {ws?.aar.incidentTitle ?? data?.incident?.title ?? "Ruang kerja pascabencana"}{" "}
          <span data-testid="workspace-mode-badge" className="ml-1 rounded border border-slate-400 px-2 py-0.5 align-middle text-xs font-bold text-slate-800">
            {label}
          </span>
        </h1>
        <p className="text-sm text-slate-700">
          Catatan <strong>Internal MDMC (usulan)</strong>. Penanggung jawab tindak lanjut diisi dengan <strong>jabatan</strong>, bukan nama orang.
          {m === "simulation" ? " Angka biaya pada mode ini berlabel SIMULASI." : ""}
        </p>
      </header>

      <div role="status" aria-live="polite" data-testid="workspace-message">
        {message && <p className={message.tone === "ok" ? "text-sm font-semibold text-emerald-800" : "text-sm font-semibold text-red-800"}>{message.text}</p>}
        {loadError && <p className="text-sm font-semibold text-red-800">Ruang kerja belum dapat dimuat.</p>}
      </div>

      {data && !data.opened && (
        <div data-testid="workspace-closed" className="rounded-xl border border-slate-300 bg-white p-4 text-sm">
          {data.canOpen ? (
            <>
              <p className="text-slate-800">Ruang kerja pascabencana untuk insiden ini belum dibuka.</p>
              <button type="button" className={`${primaryButton} mt-3`} disabled={busy} data-testid="btn-open-workspace" onClick={() => void send(base, "POST", undefined, "Ruang kerja pascabencana dibuka.")}>
                Tutup insiden dan buka ruang kerja
              </button>
            </>
          ) : (
            <p className="font-semibold text-amber-900">{data.reason ?? "Ruang kerja belum dapat dibuka."}</p>
          )}
        </div>
      )}

      {ws && (
        <>
          <p data-testid="workspace-summary" className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-800">
            Tindak lanjut: {ws.summary.actionsTotal - ws.summary.actionsOpen} dari {ws.summary.actionsTotal} selesai
            {ws.summary.actionsOverdue > 0 ? `, ${ws.summary.actionsOverdue} lewat tenggat` : ""}. Pemulihan: {ws.summary.recoveryDone} dari {ws.summary.recoveryTotal} butir selesai.
          </p>

          <form
            data-testid="aar-form"
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void send(`${base}/aar`, "PUT", { ...fields, actions }, "AAR disimpan.");
            }}
          >
            <h2 className="text-base font-bold text-slate-900">After Action Review (AAR)</h2>
            {(
              [
                ["planned", "Apa yang direncanakan?"],
                ["happened", "Apa yang sebenarnya terjadi?"],
                ["gap", "Apa kesenjangannya?"],
                ["cause", "Mengapa terjadi (penyebab)?"],
              ] as const
            ).map(([key, text]) => (
              <label key={key} className="block text-sm font-semibold text-slate-800">
                {text}
                <textarea className={`${inputClass} min-h-[88px] py-2`} maxLength={2000} value={fields[key]} onChange={(e) => setFields((prev) => ({ ...prev, [key]: e.target.value }))} data-testid={`aar-${key}`} />
              </label>
            ))}

            <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3">
              <legend className="px-1 text-sm font-bold text-slate-900">Tindakan perbaikan</legend>
              <ul data-testid="aar-actions" className="space-y-2">
                {actions.length === 0 && <li className="text-sm text-slate-600">Belum ada tindakan perbaikan.</li>}
                {actions.map((action) => (
                  <li key={action.id} className="flex flex-wrap items-center gap-2 rounded border border-slate-200 p-2 text-sm">
                    <label className="flex min-h-[44px] items-center gap-2">
                      <input type="checkbox" className="h-5 w-5" checked={action.done} onChange={(e) => setActions((prev) => prev.map((a) => (a.id === action.id ? { ...a, done: e.target.checked } : a)))} />
                      <span className={action.done ? "text-slate-500 line-through" : "text-slate-900"}>{action.text}</span>
                    </label>
                    <span className="text-slate-700">
                      {action.ownerTitle} | tenggat {action.dueDate}
                      {ws.overdueActionIds.includes(action.id) && !action.done ? " | LEWAT TENGGAT" : ""}
                    </span>
                    <button type="button" className={secondaryButton} onClick={() => setActions((prev) => prev.filter((a) => a.id !== action.id))}>
                      Hapus
                    </button>
                  </li>
                ))}
              </ul>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-sm font-semibold text-slate-800 sm:col-span-2">
                  Uraian tindakan
                  <input className={inputClass} value={newAction.text} maxLength={500} onChange={(e) => setNewAction((p) => ({ ...p, text: e.target.value }))} data-testid="action-text" />
                </label>
                <label className="text-sm font-semibold text-slate-800">
                  Penanggung jawab (jabatan)
                  <input className={inputClass} value={newAction.ownerTitle} placeholder="mis. Koordinator Logistik" onChange={(e) => setNewAction((p) => ({ ...p, ownerTitle: e.target.value }))} data-testid="action-owner" />
                </label>
                <label className="text-sm font-semibold text-slate-800">
                  Tenggat
                  <input type="date" className={inputClass} value={newAction.dueDate} onChange={(e) => setNewAction((p) => ({ ...p, dueDate: e.target.value }))} data-testid="action-due" />
                </label>
                {m === "live" && (
                  <label className="text-sm font-semibold text-slate-800 sm:col-span-2">
                    Unit penerima pengingat (opsional, nama unit seperti pada pendaftaran notifikasi)
                    <input className={inputClass} value={newAction.ownerUnit} onChange={(e) => setNewAction((p) => ({ ...p, ownerUnit: e.target.value }))} />
                  </label>
                )}
              </div>
              <button type="button" className={secondaryButton} onClick={addAction} data-testid="btn-add-action">
                Tambah tindakan
              </button>
            </fieldset>

            <button type="submit" className={primaryButton} disabled={busy} data-testid="btn-save-aar">
              Simpan AAR
            </button>
          </form>

          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" aria-labelledby="rehab-h">
            <h2 id="rehab-h" className="text-base font-bold text-slate-900">
              Rehabilitasi dan rekonstruksi
            </h2>
            <ul data-testid="recovery-list" className="space-y-2">
              {ws.recovery.length === 0 && <li className="text-sm text-slate-600">Belum ada butir pemulihan.</li>}
              {ws.recovery.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-2 rounded border border-slate-200 p-2 text-sm">
                  <span className="font-semibold text-slate-900">{RECOVERY_CATEGORY_LABEL[item.category]}</span>
                  <span className="text-slate-800">{item.description}</span>
                  <span className="rounded border border-slate-300 px-2 text-xs font-bold">{RECOVERY_STATUS_LABEL[item.status]}</span>
                  <span className="text-slate-700">
                    {rupiah(item.estimatedCostIdr)}
                    {m === "simulation" && item.estimatedCostIdr !== null ? " (SIMULASI)" : ""}
                  </span>
                  {item.status !== "selesai" && (
                    <button
                      type="button"
                      className={secondaryButton}
                      disabled={busy}
                      onClick={() => void send(`${base}/recovery`, "PUT", { id: item.id, category: item.category, description: item.description, status: item.status === "rencana" ? "berjalan" : "selesai", estimatedCostIdr: item.estimatedCostIdr, lazismuReference: item.lazismuReference }, "Status pemulihan diperbarui.")}
                    >
                      {item.status === "rencana" ? "Mulai" : "Tandai selesai"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <form onSubmit={(event) => void saveRecovery(event)} className="grid gap-2 sm:grid-cols-2" data-testid="recovery-form">
              <label className="text-sm font-semibold text-slate-800">
                Kategori
                <select className={inputClass} value={rec.category} onChange={(e) => setRec((p) => ({ ...p, category: e.target.value as RecoveryCategory }))} data-testid="recovery-category">
                  {RECOVERY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {RECOVERY_CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-slate-800">
                Status
                <select className={inputClass} value={rec.status} onChange={(e) => setRec((p) => ({ ...p, status: e.target.value as RecoveryStatus }))}>
                  {RECOVERY_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {RECOVERY_STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-slate-800 sm:col-span-2">
                Kebutuhan
                <input className={inputClass} value={rec.description} maxLength={500} onChange={(e) => setRec((p) => ({ ...p, description: e.target.value }))} data-testid="recovery-description" />
              </label>
              <label className="text-sm font-semibold text-slate-800">
                Perkiraan biaya (Rp{m === "simulation" ? ", SIMULASI" : ""}; kosongkan bila belum diperkirakan)
                <input type="number" min={0} step={1} inputMode="numeric" className={inputClass} value={rec.cost} onChange={(e) => setRec((p) => ({ ...p, cost: e.target.value }))} data-testid="recovery-cost" />
              </label>
              <label className="text-sm font-semibold text-slate-800">
                Rujukan Lazismu (opsional, tanpa nomor rekening)
                <input className={inputClass} value={rec.lazismu} maxLength={120} onChange={(e) => setRec((p) => ({ ...p, lazismu: e.target.value }))} />
              </label>
              <div className="sm:col-span-2">
                <button type="submit" className={primaryButton} disabled={busy} data-testid="btn-save-recovery">
                  Simpan butir pemulihan
                </button>
              </div>
            </form>
          </section>

          <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4" aria-labelledby="export-h">
            <h2 id="export-h" className="text-base font-bold text-slate-900">
              Laporan pascabencana (draf)
            </h2>
            <div className="flex flex-wrap gap-2">
              <a className={secondaryButton} href={`${base}/export?mode=${m}&format=docx`} data-testid="export-docx">
                <FileDown className="h-4 w-4" aria-hidden="true" /> Unduh DOCX
              </a>
              <a className={secondaryButton} href={`${base}/export?mode=${m}&format=pdf`} data-testid="export-pdf">
                <FileDown className="h-4 w-4" aria-hidden="true" /> Unduh PDF
              </a>
            </div>
          </section>
        </>
      )}

      <DasarAturan decision="pascabencana" compact />
    </section>
  );
}