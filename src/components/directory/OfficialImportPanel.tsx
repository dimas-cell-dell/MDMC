"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardPaste, FileWarning, Loader2, RefreshCw, ShieldAlert, XCircle } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { IMPACT_FIELD_LABEL } from "@/lib/live/impact/impactView";
import type { ImpactField } from "@/lib/live/impact/impactTypes";
import { OFFICIAL_MANUAL_NOTICE, OFFICIAL_RATIFY_BANNER, type OfficialImportRow } from "@/lib/live/officialImport/officialImportTypes";

interface ImportResponse {
  ok: boolean;
  error?: string;
  rows?: OfficialImportRow[];
  newCount?: number;
  existingCount?: number;
  warnings?: string[];
  skipped?: Array<{ line: number; reason: string; text: string }>;
  privacy?: { masked: number; contactLinesDropped: number };
  meta?: { title: string | null; publisher: string | null; documentDate: string | null; period: string | null };
}

interface ListResponse {
  ok: boolean;
  canManage: boolean;
  rows: OfficialImportRow[];
}

const STATUS_STYLE: Record<OfficialImportRow["status"], string> = {
  USULAN: "border border-dashed border-slate-500 bg-slate-50 text-slate-800",
  DISAHKAN: "border border-emerald-600 bg-emerald-50 text-emerald-950",
  DITOLAK: "border border-rose-400 bg-rose-50 text-rose-900",
};

const HAZARD_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "banjir", label: "Banjir" },
  { value: "banjir_bandang", label: "Banjir bandang" },
  { value: "longsor", label: "Tanah longsor / bergerak" },
  { value: "gempa", label: "Gempa bumi" },
  { value: "erupsi", label: "Erupsi gunung api" },
  { value: "cuaca_ekstrem", label: "Cuaca ekstrem / puting beliung" },
  { value: "gelombang_ekstrem", label: "Gelombang ekstrem / abrasi" },
  { value: "kekeringan", label: "Kekeringan" },
  { value: "karhutla", label: "Kebakaran hutan dan lahan" },
  { value: "tsunami", label: "Tsunami" },
  { value: "likuifaksi", label: "Likuifaksi" },
  { value: "lahar_dingin", label: "Lahar dingin" },
];

const SKIP_REASON: Record<string, string> = {
  total: "baris total (dikecualikan agar tidak terhitung ganda)",
  kosong: "baris kosong",
  kelompok: "baris pengelompokan wilayah",
  tak_terurai: "TIDAK dapat diurai (kabupaten/kota tidak terbaca)",
};

function formatNumber(value: number): string {
  return value.toLocaleString("id-ID");
}

interface RowCardProps {
  row: OfficialImportRow;
  canManage: boolean;
  busy: boolean;
  onSave: (row: OfficialImportRow, values: Record<string, number | null>, hazard: string) => Promise<void>;
  onDecide: (row: OfficialImportRow, decision: "DISAHKAN" | "DITOLAK") => Promise<void>;
}

function RowCard({ row, canManage, busy, onSave, onDecide }: RowCardProps) {
  const editable = row.status === "USULAN";
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(row.values).map(([field, value]) => [field, String(value)]))
  );
  const [hazard, setHazard] = useState<string>(row.hazard);
  useEffect(() => {
    setDraft(Object.fromEntries(Object.entries(row.values).map(([field, value]) => [field, String(value)])));
    setHazard(row.hazard);
  }, [row.values, row.hazard]);

  const buildValues = (): Record<string, number | null> => {
    const out: Record<string, number | null> = {};
    for (const field of Object.keys(row.values)) {
      const text = (draft[field] ?? "").trim();
      out[field] = text === "" ? null : Number(text);
    }
    return out;
  };
  const dirty =
    hazard !== row.hazard || Object.entries(row.values).some(([field, value]) => (draft[field] ?? "").trim() !== String(value));

  return (
    <li
      data-testid={`official-row-${row.id}`}
      className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-black text-slate-950">
            {row.regency}
            {row.province ? <span className="font-semibold text-slate-600"> · {row.province}</span> : null}
          </p>
          <p className="text-[11px] text-slate-600">
            {row.sourceLabel}
            {row.docDate ? ` · dokumen ${row.docDate}` : ""}
            {row.period ? ` · ${row.period}` : ""}
          </p>
        </div>
        <span
          data-testid={`official-row-status-${row.id}`}
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${STATUS_STYLE[row.status]}`}
        >
          {row.status}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">Teks asli (disamarkan bila perlu)</p>
          <pre
            data-testid={`official-row-raw-${row.id}`}
            className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-800"
          >
            {row.rawLine}
          </pre>
        </div>
        <div className="space-y-2">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600">Hasil ekstraksi (dapat dikoreksi)</p>
          <label className="flex items-center gap-2 text-xs text-slate-800">
            <span className="w-28 shrink-0 font-semibold">Jenis bahaya</span>
            <select
              data-testid={`official-row-hazard-${row.id}`}
              value={hazard}
              disabled={!editable || !canManage}
              onChange={(event) => setHazard(event.target.value)}
              className="min-h-[36px] flex-1 rounded-md border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">(pilih)</option>
              {HAZARD_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {Object.keys(row.values).length === 0 ? (
            <p className="text-xs text-slate-600">Tidak ada angka dampak terbaca pada baris ini.</p>
          ) : (
            <ul className="space-y-1">
              {Object.entries(row.values).map(([field, value]) => (
                <li key={field} className="flex items-center gap-2 text-xs text-slate-800">
                  <label htmlFor={`official-${row.id}-${field}`} className="w-28 shrink-0 font-semibold">
                    {IMPACT_FIELD_LABEL[field as ImpactField] ?? field}
                  </label>
                  {editable && canManage ? (
                    <input
                      id={`official-${row.id}-${field}`}
                      data-testid={`official-row-value-${row.id}-${field}`}
                      inputMode="numeric"
                      value={draft[field] ?? ""}
                      onChange={(event) => setDraft((current) => ({ ...current, [field]: event.target.value }))}
                      className="min-h-[36px] w-28 rounded-md border border-slate-300 px-2 font-mono text-xs"
                    />
                  ) : (
                    <span className="font-mono font-bold">{formatNumber(value as number)}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {row.warnings.length > 0 ? (
            <ul data-testid={`official-row-warnings-${row.id}`} className="space-y-0.5 text-[11px] text-amber-900">
              {row.warnings.map((warning) => (
                <li key={warning} className="flex items-start gap-1">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                  {warning}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      {row.status === "DISAHKAN" ? (
        <div className="flex flex-wrap items-center gap-3">
        <p className="text-[11px] text-emerald-900" data-testid={`official-row-result-${row.id}`}>
          Disahkan{row.decidedByRole ? ` oleh peran ${row.decidedByRole}` : ""}; menjadi bidang RESMI pada insiden{" "}
          <span className="font-mono">{row.incidentId}</span>
          {row.createdIncident ? " (insiden dibuat dari laporan ini)" : " (ditautkan ke klaster kejadian yang cocok)"}.
        </p>
        <button
          type="button"
          data-testid={`official-row-withdraw-${row.id}`}
          disabled={!canManage || busy}
          title={!canManage ? "Masuk sebagai peran berwenang untuk mencabut." : "Mencabut pengesahan bila ada kesalahan; angka berhenti dipakai."}
          onClick={() => void onDecide(row, "DITOLAK")}
          className="min-h-[44px] rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-rose-900 hover:bg-rose-50 disabled:opacity-50"
        >
          Cabut pengesahan
        </button>
        </div>
      ) : null}

      {editable ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid={`official-row-save-${row.id}`}
            disabled={!canManage || busy || !dirty}
            title={!canManage ? "Masuk sebagai peran berwenang untuk mengoreksi." : !dirty ? "Belum ada koreksi." : undefined}
            onClick={() => void onSave(row, buildValues(), hazard)}
            className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-50"
          >
            Simpan koreksi
          </button>
          <button
            type="button"
            data-testid={`official-row-ratify-${row.id}`}
            disabled={!canManage || busy || dirty}
            title={!canManage ? "Masuk sebagai peran berwenang untuk mengesahkan." : dirty ? "Simpan koreksi dahulu." : undefined}
            onClick={() => void onDecide(row, "DISAHKAN")}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Sahkan baris ini
          </button>
          <button
            type="button"
            data-testid={`official-row-reject-${row.id}`}
            disabled={!canManage || busy}
            title={!canManage ? "Masuk sebagai peran berwenang untuk menolak." : undefined}
            onClick={() => void onDecide(row, "DITOLAK")}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-rose-900 hover:bg-rose-50 disabled:opacity-50"
          >
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
            Tolak
          </button>
        </div>
      ) : null}
    </li>
  );
}

/**
 * N25-10 - tab "Impor Laporan Resmi" (/sumber-data). Manusia berwenang menempel tabel "Laporan Penanganan" BNPB/BPBD;
 * hasil ekstraksi tampil berdampingan dengan teks asli, setiap baris lahir USULAN, lalu dikoreksi dan disahkan per baris.
 * Hanya baris DISAHKAN menjadi bidang RESMI. Ini input manual, bukan umpan otomatis dan bukan Status Resmi.
 */
export function OfficialImportPanel() {
  const { apiFetch } = useMdis();
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [publisher, setPublisher] = useState("");
  const [documentDate, setDocumentDate] = useState("");
  const [period, setPeriod] = useState("");
  const [rows, setRows] = useState<OfficialImportRow[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [lastImport, setLastImport] = useState<ImportResponse | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/v1/live/official-import", { cache: "no-store" });
      const body = (await res.json().catch(() => null)) as ListResponse | null;
      if (res.ok && body?.ok) {
        setRows(body.rows);
        setCanManage(body.canManage);
      } else {
        setBanner({ ok: false, text: "Gagal memuat daftar baris impor." });
      }
    } catch {
      setBanner({ ok: false, text: "Gagal menghubungi server. Daftar impor tidak tersedia saat luring." });
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    if (busy || text.trim() === "") return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await apiFetch("/api/v1/live/official-import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text,
          ...(title.trim() ? { title: title.trim() } : {}),
          ...(publisher.trim() ? { publisher: publisher.trim() } : {}),
          ...(documentDate ? { documentDate } : {}),
          ...(period.trim() ? { period: period.trim() } : {}),
        }),
      });
      const body = (await res.json().catch(() => null)) as ImportResponse | null;
      if (res.ok && body?.ok) {
        setLastImport(body);
        setBanner({
          ok: true,
          text: `${body.newCount ?? 0} baris baru disimpan sebagai USULAN${body.existingCount ? `, ${body.existingCount} baris sudah ada` : ""}. Periksa hasil ekstraksi lalu sahkan per baris.`,
        });
        setText("");
        await load();
      } else {
        setBanner({ ok: false, text: body?.error ?? `Impor ditolak server (HTTP ${res.status}). Masuk (login) sebagai peran berwenang.` });
      }
    } catch {
      setBanner({ ok: false, text: "Gagal menghubungi server saat mengimpor." });
    } finally {
      setBusy(false);
    }
  };

  const save = async (row: OfficialImportRow, values: Record<string, number | null>, hazard: string) => {
    if (busy) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await apiFetch(`/api/v1/live/official-import/${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ values, ...(hazard ? { hazard } : {}) }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      setBanner(res.ok && body?.ok ? { ok: true, text: `Koreksi baris ${row.regency} disimpan (masih USULAN).` } : { ok: false, text: body?.error ?? `Koreksi ditolak (HTTP ${res.status}).` });
      await load();
    } catch {
      setBanner({ ok: false, text: "Gagal menghubungi server saat menyimpan koreksi." });
    } finally {
      setBusy(false);
    }
  };

  const decide = async (row: OfficialImportRow, decision: "DISAHKAN" | "DITOLAK") => {
    if (busy) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await apiFetch(`/api/v1/live/official-import/${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; created?: boolean } | null;
      if (res.ok && body?.ok) {
        setBanner({
          ok: true,
          text:
            decision === "DISAHKAN"
              ? `Baris ${row.regency} DISAHKAN (${OFFICIAL_RATIFY_BANNER}); angkanya kini berbasis RESMI pada ${body.created ? "insiden baru dari laporan" : "insiden klaster yang cocok"}.`
              : row.status === "DISAHKAN"
                ? `Pengesahan baris ${row.regency} DICABUT; angkanya tidak lagi dipakai.`
                : `Baris ${row.regency} DITOLAK dan tidak dipakai.`,
        });
      } else {
        setBanner({ ok: false, text: body?.error ?? `Keputusan ditolak server (HTTP ${res.status}).` });
      }
      await load();
    } catch {
      setBanner({ ok: false, text: "Gagal menghubungi server saat menyimpan keputusan." });
    } finally {
      setBusy(false);
    }
  };

  const sorted = useMemo(() => {
    const order: Record<OfficialImportRow["status"], number> = { USULAN: 0, DISAHKAN: 1, DITOLAK: 2 };
    return [...rows].sort((a, b) => order[a.status] - order[b.status]);
  }, [rows]);

  return (
    <div data-testid="official-import-panel" className="space-y-6">
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-50 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-900">
            <ClipboardPaste className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            IMPOR LAPORAN RESMI BNPB/BPBD · INPUT MANUAL
          </div>
          <h2 className="text-xl font-black tracking-tight text-slate-950">Tempel tabel &quot;Laporan Penanganan&quot;</h2>
          <p data-testid="official-import-manual-notice" className="max-w-3xl text-xs leading-relaxed text-slate-600">
            {OFFICIAL_MANUAL_NOTICE}
          </p>
        </div>

        <div
          data-testid="official-import-ratify-banner"
          className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <strong>{OFFICIAL_RATIFY_BANNER}.</strong> Semua baris lahir USULAN dan tidak berlaku sampai manusia berwenang
            mengesahkannya satu per satu. Nomor telepon/rekening disamarkan dan baris kontak dibuang sebelum disimpan. Penilaian ini
            bukan Status Resmi dan tidak mengubah Tingkat Siaga atau Kelas Respons.
          </p>
        </div>

        {!canManage && !loading ? (
          <p data-testid="official-import-login-note" className="rounded-lg border border-slate-300 bg-slate-50 p-3 text-xs text-slate-800">
            Anda belum masuk sebagai peran berwenang (Admin Pusat, Koordinator, Operator Pusdalops, atau Pimpinan MDMC). Daftar
            dapat dibaca, tetapi menempel, mengoreksi, dan mengesahkan memerlukan login.
          </p>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-semibold text-slate-800">
            Judul dokumen (opsional)
            <input
              data-testid="official-import-title"
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
              className="min-h-[40px] w-full rounded-md border border-slate-300 px-2 text-xs font-normal"
            />
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-800">
            Penerbit (BNPB atau BPBD …, opsional)
            <input
              data-testid="official-import-publisher"
              value={publisher}
              maxLength={120}
              onChange={(event) => setPublisher(event.target.value)}
              className="min-h-[40px] w-full rounded-md border border-slate-300 px-2 text-xs font-normal"
            />
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-800">
            Tanggal dokumen (opsional)
            <input
              data-testid="official-import-date"
              type="date"
              value={documentDate}
              onChange={(event) => setDocumentDate(event.target.value)}
              className="min-h-[40px] w-full rounded-md border border-slate-300 px-2 text-xs font-normal"
            />
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-800">
            Periode laporan (opsional)
            <input
              data-testid="official-import-period"
              value={period}
              maxLength={120}
              onChange={(event) => setPeriod(event.target.value)}
              className="min-h-[40px] w-full rounded-md border border-slate-300 px-2 text-xs font-normal"
            />
          </label>
        </div>
        <label className="block space-y-1 text-xs font-semibold text-slate-800">
          Teks/CSV tabel (kepala tabel + baris per kabupaten/provinsi)
          <textarea
            data-testid="official-import-text"
            value={text}
            rows={8}
            onChange={(event) => setText(event.target.value)}
            placeholder={"Provinsi\tKabupaten/Kota\tJenis Kejadian\tKecamatan\tDesa\tKK\tJiwa\n…"}
            className="w-full rounded-md border border-slate-300 p-2 font-mono text-xs font-normal"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="official-import-submit"
            disabled={!canManage || busy || text.trim() === ""}
            title={!canManage ? "Masuk sebagai peran berwenang untuk mengimpor." : text.trim() === "" ? "Tempel teks tabel dahulu." : undefined}
            onClick={() => void submit()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <ClipboardPaste className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />}
            Urai &amp; simpan sebagai USULAN
          </button>
          <button
            type="button"
            data-testid="official-import-refresh"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Muat ulang
          </button>
        </div>

        {banner ? (
          <p
            role="status"
            data-testid="official-import-banner"
            className={`rounded-lg border p-3 text-xs ${banner.ok ? "border-emerald-300 bg-emerald-50 text-emerald-950" : "border-rose-300 bg-rose-50 text-rose-950"}`}
          >
            {banner.text}
          </p>
        ) : null}

        {lastImport ? (
          <div data-testid="official-import-report" className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
            <p className="font-extrabold">
              Ringkasan impor terakhir{lastImport.meta?.title ? `: ${lastImport.meta.title}` : ""}
              {lastImport.meta?.publisher ? ` · ${lastImport.meta.publisher}` : ""}
              {lastImport.meta?.documentDate ? ` · ${lastImport.meta.documentDate}` : ""}
            </p>
            {(lastImport.warnings ?? []).length > 0 ? (
              <ul className="space-y-0.5 text-amber-900">
                {(lastImport.warnings ?? []).map((warning) => (
                  <li key={warning} className="flex items-start gap-1">
                    <FileWarning className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    {warning}
                  </li>
                ))}
              </ul>
            ) : null}
            {(lastImport.skipped ?? []).filter((item) => item.reason !== "kosong").length > 0 ? (
              <ul data-testid="official-import-skipped" className="space-y-0.5">
                {(lastImport.skipped ?? [])
                  .filter((item) => item.reason !== "kosong")
                  .map((item) => (
                    <li key={`${item.line}-${item.reason}`}>
                      Baris sumber {item.line}: {SKIP_REASON[item.reason] ?? item.reason}
                      <span className="block truncate font-mono text-[11px] text-slate-600">{item.text}</span>
                    </li>
                  ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="space-y-3" aria-label="Baris hasil ekstraksi">
        <h3 className="text-sm font-black text-slate-950">Baris hasil ekstraksi ({rows.length})</h3>
        {sorted.length === 0 ? (
          <p data-testid="official-import-empty" className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-xs text-slate-600">
            Belum ada baris. Tempel tabel laporan di atas untuk memulai.
          </p>
        ) : (
          <ul className="space-y-3">
            {sorted.map((row) => (
              <RowCard key={row.id} row={row} canManage={canManage} busy={busy} onSave={save} onDecide={decide} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
