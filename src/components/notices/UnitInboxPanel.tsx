"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCheck, Inbox, Send } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { useAppMode } from "@/contexts/AppModeContext";
import type { UnitNotice } from "@/lib/notices/noticeStore";

interface InboxPayload {
  ok: boolean;
  error?: string;
  scope: "simulasi" | "live";
  unit: { id: string; name: string; level: string; orgType: string };
  role: { id: string; jabatan: string };
  notices: UnitNotice[];
  unread: number;
  forwardTargets: Array<{ id: string; name: string; level: string }>;
}

const CHANNEL_LABEL: Record<UnitNotice["channel"], string> = {
  koordinasi: "Koordinasi MDMC",
  tembusan_pimpinan: "Tembusan Pimpinan",
  jalur_pimpinan: "Jalur Pimpinan",
};

const STATUS_LABEL: Record<UnitNotice["status"], string> = {
  baru: "Baru",
  dibaca: "Dibaca",
  dikonfirmasi: "Siap (dikonfirmasi)",
  diteruskan: "Diteruskan",
};

const POLL_MS = 30_000;

export function UnitInboxPanel(): React.ReactElement {
  const { apiFetch, activeRole } = useMdis();
  const { isLive } = useAppMode();
  const scope = isLive ? "live" : "simulasi";
  const [data, setData] = useState<InboxPayload | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [forwardFor, setForwardFor] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/v1/unit-notices?scope=${scope}`, { cache: "no-store" });
      const json = (await res.json()) as InboxPayload;
      if (res.ok && json.ok) {
        setData(json);
        setError(null);
      } else {
        setData(null);
        setError({ status: res.status, message: json.error ?? `Gagal memuat (HTTP ${res.status}).` });
      }
    } catch {
      setError({ status: 0, message: "Gagal menghubungi server." });
    }
  }, [apiFetch, scope]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
    // `activeRole.id` ikut menjadi pemicu: ganti peran demo = ganti kotak masuk.
  }, [load, activeRole.id]);

  const act = async (id: string, action: "dibaca" | "dikonfirmasi" | "teruskan", toUnitIds?: string[]) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/v1/unit-notices/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scope, action, toUnitIds }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string; forwardedTo?: string[] };
      if (res.ok && json.ok) {
        if (action === "teruskan") {
          setFeedback(`Diteruskan lewat Jalur Pimpinan ke ${json.forwardedTo?.length ?? 0} unit.`);
          setForwardFor(null);
          setPicked([]);
        }
        await load();
      } else {
        setFeedback(`HTTP ${res.status} · ${json.error ?? "Aksi ditolak."}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section data-testid="unit-inbox-page" className="mx-auto max-w-3xl space-y-4 p-4" aria-labelledby="unit-inbox-h">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Inbox className="h-5 w-5 text-emerald-800" aria-hidden="true" />
          <h1 id="unit-inbox-h" className="text-xl font-bold text-slate-900">
            Kotak Masuk Unit
          </h1>
          <span
            data-testid="unit-inbox-scope"
            className="rounded border border-slate-500 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-800"
          >
            {scope === "live" ? "LIVE" : "SIMULASI"}
          </span>
          <span className="rounded border-2 border-slate-700 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-900">
            Internal MDMC (usulan)
          </span>
        </div>
        <p className="text-sm text-slate-700">
          Pemberitahuan pengerahan QRD yang dialamatkan ke <strong>unit akun Anda</strong>. Unit MDMC menerima Koordinasi;
          Pimpinan menerima tembusan dan dapat meneruskannya ke anak langsungnya lewat Jalur Pimpinan (PDM → PCM → PRM).
          MDMC tidak menghubungi PCM/PRM secara langsung, dan pemberitahuan ini bukan Instruksi.
        </p>
        {data && (
          <p className="text-sm text-slate-900" data-testid="unit-inbox-unit">
            Unit: <strong>{data.unit.name}</strong> · Peran: {data.role.jabatan} ·{" "}
            <span data-testid="unit-inbox-unread">{data.unread}</span> belum dibaca
          </p>
        )}
      </header>

      {feedback && (
        <p role="status" data-testid="unit-inbox-feedback" className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
          {feedback}
        </p>
      )}

      {error && (
        <div role="alert" data-testid="unit-inbox-error" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-950">
          {error.status === 401 ? (
            <>
              Mode Live memerlukan login.{" "}
              <Link href="/masuk" className="font-bold underline">
                Masuk
              </Link>{" "}
              untuk melihat kotak masuk unit akun Anda.
            </>
          ) : (
            error.message
          )}
        </div>
      )}

      {data && data.notices.length === 0 && (
        <p data-testid="unit-inbox-empty" className="rounded-md border border-slate-300 bg-white px-3 py-4 text-sm text-slate-700">
          Belum ada notifikasi untuk unit ini. Notifikasi muncul saat unit Anda termasuk yang dikerahkan lewat QRD, atau saat
          Pimpinan di atas Anda meneruskan pemberitahuan.
        </p>
      )}

      <ul data-testid="unit-inbox-list" className="space-y-3">
        {data?.notices.map((n) => {
          const canForward = n.channel !== "koordinasi" && n.status !== "diteruskan" && data.forwardTargets.length > 0;
          return (
            <li
              key={n.id}
              data-testid={`unit-notice-${n.id}`}
              data-status={n.status}
              className={`rounded-lg border bg-white p-3 text-sm shadow-xs ${n.status === "baru" ? "border-emerald-600" : "border-slate-300"}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border-2 border-slate-800 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-slate-900">
                  {CHANNEL_LABEL[n.channel]}
                </span>
                <span className="text-[11px] font-semibold text-slate-700">{STATUS_LABEL[n.status]}</span>
                <span className="ml-auto text-[11px] text-slate-600">{n.createdAt}</span>
              </div>
              <h2 className="mt-1 font-bold text-slate-900">{n.title}</h2>
              <p className="mt-1 text-slate-800">{n.body}</p>
              <p className="mt-1 text-[11px] text-slate-600">
                Dari unit: {n.fromUnitId} · Pengerahan: {n.dispatchId}
              </p>

              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid={`unit-notice-read-${n.id}`}
                  disabled={busyId === n.id || n.status !== "baru"}
                  title={n.status !== "baru" ? "Sudah dibaca" : undefined}
                  onClick={() => void act(n.id, "dibaca")}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-400 bg-white min-h-11 px-3 py-1.5 text-xs font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-50"
                >
                  Tandai dibaca
                </button>
                {n.channel === "koordinasi" && (
                  <button
                    type="button"
                    data-testid={`unit-notice-ack-${n.id}`}
                    disabled={busyId === n.id || n.status === "dikonfirmasi"}
                    title={n.status === "dikonfirmasi" ? "Sudah dikonfirmasi" : undefined}
                    onClick={() => void act(n.id, "dikonfirmasi")}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-700 min-h-11 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Konfirmasi siap
                  </button>
                )}
                {canForward && (
                  <button
                    type="button"
                    data-testid={`unit-notice-forward-open-${n.id}`}
                    onClick={() => {
                      setForwardFor(forwardFor === n.id ? null : n.id);
                      setPicked([]);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-700 bg-white min-h-11 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-50"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Teruskan lewat Jalur Pimpinan
                  </button>
                )}
              </div>

              {forwardFor === n.id && (
                <fieldset className="mt-2 rounded-md border border-slate-300 p-2" data-testid={`unit-notice-forward-form-${n.id}`}>
                  <legend className="px-1 text-xs font-bold text-slate-900">Pilih unit tujuan (anak langsung)</legend>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {data.forwardTargets.map((t) => (
                      <label key={t.id} className="inline-flex min-h-11 items-center gap-1.5 text-xs text-slate-900">
                        <input
                          type="checkbox"
                          checked={picked.includes(t.id)}
                          onChange={(e) => setPicked((prev) => (e.target.checked ? [...prev, t.id] : prev.filter((x) => x !== t.id)))}
                        />
                        {t.name}
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    data-testid={`unit-notice-forward-send-${n.id}`}
                    disabled={busyId === n.id || picked.length === 0}
                    title={picked.length === 0 ? "Pilih minimal satu unit tujuan" : undefined}
                    onClick={() => void act(n.id, "teruskan", picked)}
                    className="mt-2 min-h-11 rounded-md bg-slate-900 px-4 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    Teruskan
                  </button>
                </fieldset>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
