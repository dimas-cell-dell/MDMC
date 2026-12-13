"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Download, Mic, MicOff, Sparkles } from "lucide-react";
import { DasarAturan } from "@/components/DasarAturan";
import { apiMode, inputClass, primaryButton, secondaryButton } from "@/components/postdisaster/ui";
import { useMdis } from "@/components/shell/MdisProvider";
import {
  MAIN_BADGE,
  MAX_MEETING_TEXT,
  RATIFY_BANNER,
  SKIP_REASON_LABEL,
  type MeetingDto,
  type MeetingItemDto,
  type SkippedSentence,
} from "@/lib/meeting/types";

const INSTRUCTION_MESSAGE = "Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)";
const KINDS: ReadonlyArray<{ id: string; label: string }> = [
  { id: "informasi", label: "Informasi" },
  { id: "peringatan", label: "Peringatan" },
  { id: "permintaan_data", label: "Permintaan data" },
  { id: "tawaran_asistensi", label: "Tawaran asistensi" },
];

interface MeetingSummary {
  id: string;
  title: string;
  itemCount: number;
  ratifiedCount: number;
  openActionCount: number;
  meetingDate: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechCtor = new () => SpeechRecognitionLike;

function speechCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function ItemCard({
  item,
  canRatify,
  canDispatch,
  busy,
  onAction,
}: {
  item: MeetingItemDto;
  canRatify: boolean;
  canDispatch: boolean;
  busy: boolean;
  onAction: (item: MeetingItemDto, body: Record<string, unknown>) => void;
}) {
  const [kind, setKind] = useState("informasi");
  const [unit, setUnit] = useState(item.ownerUnit ?? "");
  const [dasar, setDasar] = useState("");
  const [showRule, setShowRule] = useState(false);
  const ratified = item.status === "DISAHKAN";
  const flagged = item.flag === "instruksi_mdmc";
  const dispatchable = !flagged && ratified && item.type !== "keputusan";
  return (
    <li className="rounded-lg border border-slate-200 bg-white p-3" data-testid={`meeting-item-${item.seq}`} data-status={item.status} data-type={item.type}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded border border-slate-500 px-2 py-0.5 font-bold text-slate-800">{item.typeLabel}</span>
        <span className="rounded border border-sky-700 px-2 py-0.5 font-bold text-sky-900">{MAIN_BADGE}</span>
        <span
          className={ratified ? "rounded border border-emerald-700 bg-emerald-50 px-2 py-0.5 font-bold text-emerald-900" : "rounded border border-amber-700 bg-amber-50 px-2 py-0.5 font-bold text-amber-900"}
          data-testid={`meeting-status-${item.seq}`}
        >
          {item.status}
        </span>
        {item.done ? <span className="rounded border border-slate-500 px-2 py-0.5 font-bold text-slate-800">Selesai</span> : null}
        {item.dispatchedAt ? <span className="rounded border border-slate-500 px-2 py-0.5 font-bold text-slate-800">Dikirim sebagai Koordinasi: {item.dispatchedKind}</span> : null}
      </div>
      <p className="mt-2 text-sm text-slate-900">{item.text}</p>
      <dl className="mt-1 grid gap-x-4 gap-y-0.5 text-xs text-slate-700 sm:grid-cols-3">
        <div>
          <dt className="inline font-semibold">Penanggung jawab: </dt>
          <dd className="inline">{item.ownerTitle ?? "—"}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">Unit: </dt>
          <dd className="inline">{item.ownerUnit ?? "—"}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">Tenggat: </dt>
          <dd className="inline">{item.dueDate ?? "belum disebut"}</dd>
        </div>
      </dl>

      {flagged ? (
        <p role="alert" className="mt-2 rounded border border-red-300 bg-red-50 p-2 text-xs font-semibold text-red-900" data-testid={`meeting-flag-${item.seq}`}>
          Butir ini tidak dapat disahkan atau dikirim. {INSTRUCTION_MESSAGE}. Instruksi hanya diterbitkan oleh Pimpinan Persyarikatan.
        </p>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {!ratified && canRatify ? (
            <button type="button" className={primaryButton} disabled={busy} onClick={() => onAction(item, { action: "ratify" })} data-testid={`meeting-ratify-${item.seq}`}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Sahkan (demo)
            </button>
          ) : null}
          {!ratified && !canRatify ? <p className="text-xs text-slate-600">Menunggu pengesahan Pimpinan PWM atau Admin Pusat.</p> : null}
          {item.type !== "keputusan" ? (
            <button type="button" className={secondaryButton} disabled={busy} onClick={() => onAction(item, { action: item.done ? "reopen" : "done" })} data-testid={`meeting-done-${item.seq}`}>
              {item.done ? "Buka kembali" : "Tandai selesai"}
            </button>
          ) : null}
          <button type="button" className={secondaryButton} onClick={() => setShowRule((v) => !v)} aria-expanded={showRule} data-testid={`meeting-rule-toggle-${item.seq}`}>
            {showRule ? "Sembunyikan dasar aturan" : "Dasar aturan"}
          </button>
        </div>
      )}

      {showRule ? (
        <div className="mt-2">
          <DasarAturan decision="koordinasi" level="wilayah" compact showManageLink={false} />
        </div>
      ) : null}

      {dispatchable && canDispatch && !item.dispatchedAt ? (
        <form
          className="mt-3 grid gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3"
          onSubmit={(event) => {
            event.preventDefault();
            onAction(item, { action: "dispatch", kind, dasar, toUnit: unit });
          }}
          data-testid={`meeting-dispatch-form-${item.seq}`}
        >
          <label className="text-xs font-semibold text-slate-800">
            Jenis Koordinasi
            <select className={inputClass} value={kind} onChange={(event) => setKind(event.target.value)} data-testid={`meeting-kind-${item.seq}`}>
              {KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-800">
            Unit tujuan
            <input className={inputClass} value={unit} onChange={(event) => setUnit(event.target.value)} placeholder="mis. PDM Bantul" maxLength={80} />
          </label>
          <label className="text-xs font-semibold text-slate-800">
            Dasar persetujuan
            <input className={inputClass} value={dasar} onChange={(event) => setDasar(event.target.value)} placeholder="Sepengetahuan pimpinan setingkat" maxLength={200} />
          </label>
          <div className="sm:col-span-3">
            <button type="submit" className={primaryButton} disabled={busy} data-testid={`meeting-dispatch-${item.seq}`}>
              Kirim sebagai Koordinasi
            </button>
            <p className="mt-1 text-xs text-slate-600">Koordinasi, bukan instruksi. PCM dan PRM tidak dihubungi langsung oleh MDMC.</p>
          </div>
        </form>
      ) : null}
    </li>
  );
}

export function MeetingPanel() {
  // Di iframe panggung tur/Cerita Modul sesi tidak dibaca (sessionReady tak pernah true) dan Mode selalu Simulasi: panel tetap memuat.
  const { mode, apiFetch, activeRole, sessionReady: sessionLoaded, isTourStage } = useMdis();
  const sessionReady = sessionLoaded || isTourStage;
  const m = apiMode(mode);
  const [meetings, setMeetings] = useState<MeetingSummary[]>([]);
  const [sample, setSample] = useState<string | null>(null);
  const [selected, setSelected] = useState<MeetingDto | null>(null);
  const [skipped, setSkipped] = useState<SkippedSentence[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [dictating, setDictating] = useState(false);
  const [canDictate, setCanDictate] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const sourceRef = useRef<"skrip" | "tempel" | "dikte">("tempel");

  const canRatify = activeRole.permissions.includes("rule:ratify");
  const canDispatch = activeRole.permissions.includes("koordinasi:send");

  const loadList = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/meeting?mode=${m}`, { cache: "no-store" });
      const body = (await res.json()) as { ok: boolean; meetings: MeetingSummary[]; sampleScript: string | null };
      if (res.ok && body.ok) {
        setMeetings(body.meetings);
        setSample(body.sampleScript);
      }
    } catch {
      setMessage({ tone: "error", text: "Daftar rapat belum dapat dimuat." });
    }
  }, [m]);

  const loadOne = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/v1/meeting/${encodeURIComponent(id)}?mode=${m}`, { cache: "no-store" });
        const body = (await res.json()) as { ok: boolean; meeting: MeetingDto };
        if (res.ok && body.ok) setSelected(body.meeting);
      } catch {
        setMessage({ tone: "error", text: "Rapat belum dapat dimuat." });
      }
    },
    [m]
  );

  useEffect(() => {
    setCanDictate(speechCtor() !== null);
  }, []);

  useEffect(() => {
    recognitionRef.current?.stop();
    setDictating(false);
    setSelected(null);
    setSkipped([]);
    setBanner(null);
    setMessage(null);
    if (sessionReady) void loadList();
  }, [loadList, sessionReady]);

  async function send(url: string, body: unknown): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
    const res = await apiFetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    let json: Record<string, unknown> = {};
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      json = {};
    }
    return { ok: res.ok && json.ok === true, status: res.status, json };
  }

  async function extract() {
    if (busy) return;
    if (!text.trim()) {
      setMessage({ tone: "error", text: "Tempel atau ketik hasil rapat terlebih dahulu." });
      return;
    }
    setBusy(true);
    setMessage(null);
    setBanner(null);
    try {
      const out = await send(`/api/v1/meeting?mode=${m}`, { text, source: sourceRef.current });
      if (!out.ok) {
        setMessage({ tone: "error", text: String(out.json.error ?? "Ekstraksi gagal.") });
        return;
      }
      const meeting = out.json.meeting as MeetingDto;
      setSelected(meeting);
      setSkipped((out.json.skipped as SkippedSentence[]) ?? []);
      setMessage({
        tone: "ok",
        text: out.json.created
          ? `Ekstraksi selesai: ${meeting.items.length} butir USULAN. Teks mentah tidak disimpan.`
          : `Teks yang sama sudah pernah diekstraksi; menampilkan rapat yang ada (${meeting.items.length} butir).`,
      });
      await loadList();
    } catch {
      setMessage({ tone: "error", text: "Ekstraksi gagal. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  async function onItemAction(item: MeetingItemDto, payload: Record<string, unknown>) {
    if (!selected || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const out = await send(`/api/v1/meeting/${encodeURIComponent(selected.id)}/items/${encodeURIComponent(item.id)}?mode=${m}`, payload);
      if (!out.ok) {
        setMessage({ tone: "error", text: String(out.json.error ?? "Aksi gagal.") });
        return;
      }
      if (payload.action === "ratify") {
        setBanner(String(out.json.banner ?? RATIFY_BANNER));
        setMessage({ tone: "ok", text: "Butir disahkan (demo)." });
      } else if (payload.action === "dispatch") {
        setMessage({ tone: "ok", text: "Koordinasi tercatat terkirim (bukan instruksi)." });
      } else {
        setMessage({ tone: "ok", text: "Status butir diperbarui." });
      }
      await loadOne(selected.id);
      await loadList();
    } catch {
      setMessage({ tone: "error", text: "Aksi gagal. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  function toggleDictation() {
    if (dictating) {
      recognitionRef.current?.stop();
      setDictating(false);
      return;
    }
    const Ctor = speechCtor();
    if (!Ctor) return;
    const recognition = new Ctor();
    recognition.lang = "id-ID";
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      let added = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) added += `${event.results[i][0].transcript.trim()}. `;
      }
      if (added) {
        sourceRef.current = "dikte";
        setText((prev) => `${prev}${prev && !prev.endsWith("\n") ? "\n" : ""}${added.trim()}`.slice(0, MAX_MEETING_TEXT));
      }
    };
    recognition.onend = () => setDictating(false);
    recognition.onerror = () => {
      setDictating(false);
      setMessage({ tone: "error", text: "Dikte tidak tersedia (mungkin perlu internet atau izin mikrofon). Gunakan tempel/ketik." });
    };
    recognitionRef.current = recognition;
    recognition.start();
    setDictating(true);
  }

  const label = m === "live" ? "LIVE" : "SIMULASI";
  const hasProposed = selected?.items.some((i) => i.status === "USULAN") ?? false;

  return (
    <section data-testid="rapat-page" className="mx-auto max-w-4xl space-y-5 px-3">
      <header className="space-y-2">
        <h1 className="text-xl font-bold text-slate-900">
          Rapat Harian: Notulen, Tindak Lanjut, &amp; Koordinasi{" "}
          <span data-testid="meeting-mode-badge" className="ml-1 rounded border border-slate-400 px-2 py-0.5 align-middle text-xs font-bold text-slate-800">
            {label}
          </span>
        </h1>
        <p className="text-sm text-slate-700">
          Hasil rapat diubah menjadi butir <strong>Keputusan</strong>, <strong>Tindak lanjut</strong>, dan <strong>Disposisi</strong> dengan aturan baku (tanpa AI generatif). Semua butir adalah{" "}
          <strong>{MAIN_BADGE}</strong>: berlaku hanya setelah disahkan klik peran berwenang. Penanggung jawab ditulis sebagai jabatan, bukan nama orang. MDMC hanya mengirim Koordinasi, bukan instruksi.
        </p>
      </header>

      <div role="status" aria-live="polite" data-testid="meeting-message">
        {message ? <p className={message.tone === "ok" ? "text-sm font-semibold text-emerald-800" : "text-sm font-semibold text-red-800"}>{message.text}</p> : null}
      </div>

      <section aria-labelledby="meeting-input-title" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 id="meeting-input-title" className="text-base font-bold text-slate-900">
          1. Masukan hasil rapat
        </h2>
        <label className="block text-sm font-semibold text-slate-800">
          Teks hasil rapat
          <textarea
            className={`${inputClass} min-h-[160px] py-2`}
            value={text}
            maxLength={MAX_MEETING_TEXT}
            onChange={(event) => {
              sourceRef.current = "tempel";
              setText(event.target.value);
            }}
            placeholder="Tempel atau ketik notulen: satu kalimat per baris. Gunakan jabatan, bukan nama orang."
            data-testid="meeting-text"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {m === "simulation" && sample ? (
            <button
              type="button"
              className={secondaryButton}
              onClick={() => {
                sourceRef.current = "skrip";
                setText(sample);
              }}
              data-testid="meeting-fill-sample"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" /> Isi skrip contoh
            </button>
          ) : null}
          {canDictate ? (
            <button type="button" className={secondaryButton} onClick={toggleDictation} aria-pressed={dictating} data-testid="meeting-dictate">
              {dictating ? <MicOff className="h-4 w-4" aria-hidden="true" /> : <Mic className="h-4 w-4" aria-hidden="true" />}
              {dictating ? "Hentikan dikte" : "Dikte (id-ID)"}
            </button>
          ) : null}
          <button type="button" className={primaryButton} disabled={busy} onClick={() => void extract()} data-testid="meeting-extract">
            Ekstrak butir
          </button>
        </div>
        <p className="text-xs text-slate-600">
          Audio dikte tidak disimpan; hanya teksnya yang masuk kotak ini. Dikte memakai layanan peramban dan dapat memerlukan internet; saat luring gunakan tempel/ketik. Teks mentah rapat tidak disimpan di server, hanya butir hasil ekstraksi.
        </p>
      </section>

      {meetings.length > 0 ? (
        <section aria-labelledby="meeting-list-title" className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
          <h2 id="meeting-list-title" className="text-base font-bold text-slate-900">
            Rapat tersimpan ({label})
          </h2>
          <ul className="space-y-2" data-testid="meeting-list">
            {meetings.map((meeting) => (
              <li key={meeting.id}>
                <button type="button" className={secondaryButton} onClick={() => void loadOne(meeting.id)} data-testid={`meeting-select-${meeting.id}`}>
                  {meeting.title}: {meeting.itemCount} butir, {meeting.ratifiedCount} disahkan, {meeting.openActionCount} tindak lanjut terbuka
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {selected ? (
        <section aria-labelledby="meeting-items-title" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4" data-testid="meeting-items">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="meeting-items-title" className="text-base font-bold text-slate-900">
              2. Butir hasil ekstraksi: {selected.title}
            </h2>
            <div className="flex flex-wrap gap-2">
              <a className={secondaryButton} href={`/api/v1/meeting/${encodeURIComponent(selected.id)}/export?mode=${m}&format=docx`} download data-testid="meeting-export-docx">
                <Download className="h-4 w-4" aria-hidden="true" /> Notulen DOCX
              </a>
              <a className={secondaryButton} href={`/api/v1/meeting/${encodeURIComponent(selected.id)}/export?mode=${m}&format=pdf`} download data-testid="meeting-export-pdf">
                <Download className="h-4 w-4" aria-hidden="true" /> Notulen PDF
              </a>
            </div>
          </div>
          <p className="text-xs text-slate-700">
            Watermark dokumen: <strong>{selected.watermark}</strong>. Tindak lanjut yang sudah disahkan dan belum selesai muncul di{" "}
            <a className="font-semibold text-emerald-800 underline" href="/briefing">
              Briefing Pagi
            </a>{" "}
            dan bagian L pada{" "}
            <a className="font-semibold text-emerald-800 underline" href="/sitrep">
              SITREP
            </a>
            .
          </p>
          {hasProposed || banner ? (
            <p className="rounded border border-amber-400 bg-amber-50 p-2 text-xs font-bold text-amber-950" data-testid="meeting-ratify-banner">
              {banner ?? RATIFY_BANNER}
            </p>
          ) : null}
          {selected.items.length === 0 ? (
            <p className="text-sm text-slate-700">Tidak ada keputusan, tindak lanjut, atau disposisi yang terbaca dari teks ini.</p>
          ) : (
            <ul className="space-y-3">
              {selected.items.map((item) => (
                <ItemCard key={item.id} item={item} canRatify={canRatify} canDispatch={canDispatch} busy={busy} onAction={(it, body) => void onItemAction(it, body)} />
              ))}
            </ul>
          )}
          <div data-testid="meeting-rule-basis">
            <DasarAturan decision="koordinasi" level="wilayah" compact />
          </div>
        </section>
      ) : null}

      {skipped.length > 0 ? (
        <section aria-labelledby="meeting-skipped-title" className="space-y-2 rounded-xl border border-slate-200 bg-white p-4" data-testid="meeting-skipped">
          <h2 id="meeting-skipped-title" className="text-base font-bold text-slate-900">
            Kalimat yang tidak dijadikan butir
          </h2>
          <ul className="space-y-1 text-sm text-slate-800">
            {skipped.map((s, index) => (
              <li key={`${index}-${s.reason}`}>
                <span className="font-semibold">{SKIP_REASON_LABEL[s.reason]}:</span> {s.reason === "nama_orang" ? "(isi tidak ditampilkan)" : s.excerpt}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
