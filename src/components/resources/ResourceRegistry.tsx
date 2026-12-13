"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Layers } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import {
  RESOURCE_CONFIDENCE,
  RESOURCE_KINDS,
  RESOURCE_KIND_LABEL,
  RESOURCE_STATUSES,
  RESOURCE_STATUS_LABEL,
  type ResourceConfidence,
  type ResourceKind,
  type ResourceStatus,
} from "@/lib/resources/kinds";

interface ItemView {
  kind: ResourceKind;
  label: string;
  qty: number;
  status: ResourceStatus;
  effectiveStatus: ResourceStatus | "unknown";
  confidence: ResourceConfidence;
  updatedAt: string;
  ageHours: number;
}

interface UnitView {
  unitId: string;
  unitName: string;
  level: string;
  editable: boolean;
  items: ItemView[];
}

interface EditableUnit {
  id: string;
  name: string;
  level: string;
}

interface RegistryResponse {
  ok: boolean;
  staleHours: number;
  units: UnitView[];
  editableUnits: EditableUnit[];
  signedIn: boolean;
}

const inputClass =
  "mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm focus:border-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";
const primaryButton =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white transition hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButton =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

const STATUS_STYLE: Record<ResourceStatus | "unknown", string> = {
  tersedia: "bg-emerald-100 text-emerald-900 border-emerald-300",
  bertugas: "bg-sky-100 text-sky-900 border-sky-300",
  tidak_tersedia: "bg-slate-100 text-slate-800 border-slate-300",
  unknown: "bg-amber-100 text-amber-900 border-amber-400",
};

function ageLabel(hours: number): string {
  if (hours < 1) return "diperbarui kurang dari 1 jam lalu";
  if (hours < 48) return `diperbarui ${hours} jam lalu`;
  return `diperbarui ${Math.floor(hours / 24)} hari lalu`;
}

export function ResourceRegistry() {
  const { session, sessionReady, authConfigured } = useMdis();
  const [data, setData] = useState<RegistryResponse | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [unitId, setUnitId] = useState("");
  const [kind, setKind] = useState<ResourceKind>("relawan");
  const [qty, setQty] = useState("");
  const [status, setStatus] = useState<ResourceStatus>("tersedia");
  const [confidence, setConfidence] = useState<ResourceConfidence>("sedang");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/resources", { cache: "no-store" });
      const body = (await res.json()) as RegistryResponse;
      if (res.ok && body.ok) {
        setData(body);
        setLoadError(false);
      } else {
        setLoadError(true);
      }
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    if (!sessionReady) return;
    void load();
  }, [load, sessionReady, session]);

  const editable = data?.editableUnits ?? [];
  useEffect(() => {
    if (editable.length > 0 && !editable.some((unit) => unit.id === unitId)) setUnitId(editable[0].id);
  }, [editable, unitId]);

  async function send(path: string, method: string, payload: unknown, okText: string) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = (await res.json()) as { ok: boolean; error?: string };
      setMessage(res.ok && body.ok ? { tone: "ok", text: okText } : { tone: "error", text: body.error ?? "Permintaan gagal." });
      if (res.ok && body.ok) await load();
    } catch {
      setMessage({ tone: "error", text: "Permintaan gagal. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(qty);
    if (!unitId || qty.trim() === "" || !Number.isInteger(amount) || amount < 0) {
      setMessage({ tone: "error", text: "Isi jumlah dengan bilangan bulat 0 atau lebih." });
      return;
    }
    void send("/api/v1/resources", "PUT", { unitId, kind, qty: amount, status, confidence }, `${RESOURCE_KIND_LABEL[kind]} disimpan.`).then(() => setQty(""));
  }

  const staleHours = data?.staleHours ?? 72;

  return (
    <section data-testid="sumber-daya-page" className="mx-auto max-w-4xl space-y-5 px-3">
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <Layers className="h-6 w-6 text-emerald-700" aria-hidden="true" />
          Sumber Daya Unit (Mode Live)
        </h1>
        <p className="text-sm text-slate-700">
          Registri kapasitas yang diisi sendiri oleh unit (atau Pimpinan induknya). Data ini <strong>bukan</strong> data Simulasi dan
          tidak mengubah dunia simulasi. Entri yang tidak diperbarui lebih dari <strong>{staleHours} jam</strong> dianggap{" "}
          <strong>unknown</strong>: tidak dihitung tersedia dan tidak menurunkan Kelas Respons{" "}
          <span className="font-semibold">Internal MDMC (usulan)</span>.
        </p>
      </header>

      <div role="status" aria-live="polite" data-testid="sumber-daya-message">
        {message ? (
          <p
            className={`rounded-lg border px-3 py-2 text-sm ${
              message.tone === "ok" ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-rose-300 bg-rose-50 text-rose-900"
            }`}
          >
            {message.text}
          </p>
        ) : null}
      </div>

      {sessionReady && !session ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800" data-testid="sumber-daya-login-needed">
          <p>
            {authConfigured
              ? "Anda dapat melihat registri tanpa masuk. Untuk memperbarui sumber daya unit, silakan masuk."
              : "Login belum dikonfigurasi di server ini; registri hanya dapat dibaca."}
          </p>
          {authConfigured ? (
            <Link
              href="/masuk?next=/sumber-daya"
              className="mt-3 inline-flex min-h-[44px] items-center rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800"
            >
              Masuk
            </Link>
          ) : null}
        </div>
      ) : null}

      {session && data && editable.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700" data-testid="sumber-daya-readonly">
          Akun ini hanya dapat membaca registri. Pembaruan dilakukan oleh unit pemilik atau Pimpinan induknya.
        </p>
      ) : null}

      {session && editable.length > 0 ? (
        <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="sumber-daya-form">
          <h2 className="text-base font-bold text-slate-900">Perbarui sumber daya</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-800">
              Unit
              <select className={inputClass} value={unitId} onChange={(e) => setUnitId(e.target.value)} data-testid="sumber-daya-unit">
                {editable.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold text-slate-800">
              Jenis
              <select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as ResourceKind)} data-testid="sumber-daya-kind">
                {RESOURCE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {RESOURCE_KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold text-slate-800">
              Jumlah
              <input
                className={inputClass}
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                data-testid="sumber-daya-qty"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-800">
              Status
              <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as ResourceStatus)} data-testid="sumber-daya-status">
                {RESOURCE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {RESOURCE_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold text-slate-800">
              Tingkat keyakinan
              <select
                className={inputClass}
                value={confidence}
                onChange={(e) => setConfidence(e.target.value as ResourceConfidence)}
                data-testid="sumber-daya-confidence"
              >
                {RESOURCE_CONFIDENCE.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button type="submit" className={primaryButton} disabled={busy} data-testid="sumber-daya-simpan">
            Simpan
          </button>
        </form>
      ) : null}

      <div className="space-y-3" data-testid="sumber-daya-daftar">
        {loadError ? (
          <p className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900">
            Registri belum dapat dimuat. Periksa koneksi lalu muat ulang halaman.
          </p>
        ) : !data ? (
          <p className="text-sm text-slate-600">Memuat registri sumber daya...</p>
        ) : data.units.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700" data-testid="sumber-daya-kosong">
            Belum ada unit yang mengisi registri. Unit tanpa data dianggap <strong>unknown</strong> pada perhitungan Mode Live.
          </p>
        ) : (
          data.units.map((unit) => (
            <article key={unit.unitId} className="rounded-xl border border-slate-200 bg-white p-4" data-testid={`sumber-daya-unit-${unit.unitId}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">{unit.unitName}</h2>
                {unit.editable ? (
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={busy}
                    onClick={() => void send("/api/v1/resources/confirm", "POST", { unitId: unit.unitId }, `Semua entri ${unit.unitName} dikonfirmasi masih benar.`)}
                    data-testid={`sumber-daya-konfirmasi-unit-${unit.unitId}`}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Konfirmasi semua masih benar
                  </button>
                ) : null}
              </div>
              <ul className="mt-3 divide-y divide-slate-100">
                {unit.items.map((item) => (
                  <li key={item.kind} className="flex flex-wrap items-center justify-between gap-2 py-2" data-testid={`sumber-daya-item-${unit.unitId}-${item.kind}`}>
                    <div className="min-w-0 text-sm text-slate-800">
                      <span className="font-semibold">{RESOURCE_KIND_LABEL[item.kind]}</span>{" "}
                      {item.effectiveStatus === "unknown" ? (
                        <span className="text-slate-600">(nilai terakhir {item.qty}, tidak dihitung)</span>
                      ) : (
                        <span>: {item.qty}</span>
                      )}
                      <span className="block text-xs text-slate-600">
                        {ageLabel(item.ageHours)} · keyakinan {item.confidence}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-xs font-bold ${STATUS_STYLE[item.effectiveStatus]}`}
                        data-testid={`sumber-daya-status-${unit.unitId}-${item.kind}`}
                      >
                        {item.effectiveStatus === "unknown" ? "unknown (data basi)" : RESOURCE_STATUS_LABEL[item.effectiveStatus]}
                      </span>
                      {unit.editable ? (
                        <button
                          type="button"
                          className={secondaryButton}
                          disabled={busy}
                          onClick={() =>
                            void send("/api/v1/resources/confirm", "POST", { unitId: unit.unitId, kind: item.kind }, `${RESOURCE_KIND_LABEL[item.kind]} dikonfirmasi masih benar.`)
                          }
                          data-testid={`sumber-daya-konfirmasi-${unit.unitId}-${item.kind}`}
                        >
                          Konfirmasi masih benar
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </article>
          ))
        )}
      </div>
    </section>
  );
}