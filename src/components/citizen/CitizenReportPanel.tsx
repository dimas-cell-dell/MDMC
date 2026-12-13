"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Camera, LocateFixed, Mic, Send } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { apiMode, inputClass, primaryButton, secondaryButton } from "@/components/postdisaster/ui";
import { HAZARD_LABELS_ID } from "@/lib/radar/commandHelpers";
import { CITIZEN_HAZARDS, MAX_DETAIL_LENGTH, MAX_PHOTO_BYTES, MAX_PLACE_LENGTH, type CitizenTicket } from "@/lib/citizen/types";
import type { HazardType } from "@/lib/types/incident";

const DEVICE_KEY = "mdis_citizen_device_v1";
const QUEUE_KEY = "mdis_citizen_queue_v1";
const MAX_QUEUE = 20;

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

function randomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function deviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_KEY);
    if (existing && /^[A-Za-z0-9_-]{8,80}$/.test(existing)) return existing;
    const fresh = randomId();
    window.localStorage.setItem(DEVICE_KEY, fresh);
    return fresh;
  } catch {
    return randomId();
  }
}

type QueuedReport = Record<string, unknown> & { clientRef: string; mode: "live" | "simulation" };

function readQueue(): QueuedReport[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(QUEUE_KEY) ?? "[]") as unknown;
    return Array.isArray(parsed) ? (parsed as QueuedReport[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: QueuedReport[]): void {
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(0, MAX_QUEUE)));
  } catch {
    /* penyimpanan penuh: laporan tetap ditampilkan sebagai gagal oleh pemanggil */
  }
}

/** Foto diperkecil di klien. Menggambar ulang ke kanvas membuang seluruh metadata (EXIF/GPS) sejak di perangkat. */
async function downscalePhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  let maxSide = 800;
  let quality = 0.7;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("kanvas tidak tersedia");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", quality);
    const approxBytes = Math.floor(((url.length - url.indexOf(",") - 1) * 3) / 4);
    if (approxBytes <= MAX_PHOTO_BYTES) {
      bitmap.close();
      return url;
    }
    maxSide = Math.round(maxSide * 0.75);
    quality = Math.max(0.4, quality - 0.1);
  }
  bitmap.close();
  throw new Error("foto terlalu besar");
}

interface ClusterView {
  id: string;
  hazard: HazardType;
  reportCount: number;
  deviceCount: number;
  placeLabel: string;
  kabupaten: string;
  triggersGroundCheck: boolean;
  assignmentId: string | null;
  proposal: { label?: string } | null;
}

interface ViewBody {
  ok: boolean;
  dataLabel: "SIMULASI" | "LIVE";
  authorized: boolean;
  tickets: CitizenTicket[];
  clusters: ClusterView[];
  summary: { total: number; clustered: number; assigned: number; triggered: number };
  verificationNotice: string;
}

const STATUS_LABEL: Record<CitizenTicket["status"], string> = {
  BARU: "Baru",
  TERKLASTER: "Tergabung klaster",
  DITUGASKAN: "Ground check ditugaskan",
};

export function CitizenReportPanel() {
  // Di iframe panggung tur/Cerita Modul sesi tidak dibaca (sessionReady tak pernah true) dan Mode selalu Simulasi: panel tetap memuat.
  const { mode, apiFetch, sessionReady: sessionLoaded, isTourStage } = useMdis();
  const sessionReady = sessionLoaded || isTourStage;
  const m = apiMode(mode);
  const [hazard, setHazard] = useState<HazardType>("banjir");
  const [placeLabel, setPlaceLabel] = useState("");
  const [kabupaten, setKabupaten] = useState("");
  const [detailText, setDetailText] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [contact, setContact] = useState("");
  const [consent, setConsent] = useState(false);
  const [inputMode, setInputMode] = useState<"ketik" | "suara">("ketik");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [queued, setQueued] = useState(0);
  const [online, setOnline] = useState(true);
  const [dictating, setDictating] = useState(false);
  const [canDictate, setCanDictate] = useState(false);
  const [view, setView] = useState<ViewBody | null>(null);
  const [photoUrl, setPhotoUrl] = useState<{ id: string; url: string } | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const syncingRef = useRef(false);

  const loadView = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/v1/citizen-reports?mode=${m}`, { cache: "no-store" });
      const body = (await res.json()) as ViewBody;
      if (res.ok && body.ok) setView(body);
    } catch {
      /* luring: daftar tidak dimuat; formulir tetap berfungsi */
    }
  }, [apiFetch, m]);

  const syncQueue = useCallback(async () => {
    if (syncingRef.current) return;
    const queue = readQueue();
    if (queue.length === 0) return;
    syncingRef.current = true;
    const remaining: QueuedReport[] = [];
    let sent = 0;
    for (const item of queue) {
      try {
        const res = await fetch(`/api/v1/citizen-reports?mode=${item.mode}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(item) });
        if (res.ok) sent += 1;
        else if (res.status >= 500 || res.status === 429) remaining.push(item);
        /* 4xx lain: laporan tidak sah, dibuang agar antrean tidak macet */
      } catch {
        remaining.push(item);
      }
    }
    writeQueue(remaining);
    setQueued(remaining.length);
    syncingRef.current = false;
    if (sent > 0) {
      setMessage({ tone: "ok", text: `${sent} laporan dari antrean luring berhasil dikirim. Status: Belum diverifikasi.` });
      await loadView();
    }
  }, [loadView]);

  useEffect(() => {
    setCanDictate(speechCtor() !== null);
    setOnline(navigator.onLine);
    setQueued(readQueue().length);
    const goOnline = () => {
      setOnline(true);
      void syncQueue();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    if (navigator.onLine) void syncQueue();
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      recognitionRef.current?.stop();
    };
  }, [syncQueue]);

  useEffect(() => {
    if (sessionReady) void loadView();
  }, [sessionReady, loadView]);

  function takeLocation() {
    if (!("geolocation" in navigator)) {
      setMessage({ tone: "error", text: "Perangkat tidak mendukung lokasi. Isi nama tempat saja." });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: Math.round(pos.coords.latitude * 1e4) / 1e4, lng: Math.round(pos.coords.longitude * 1e4) / 1e4 });
        setMessage({ tone: "ok", text: "Lokasi perangkat dipakai (dibulatkan ±10 m)." });
      },
      () => setMessage({ tone: "error", text: "Lokasi tidak dapat diambil. Isi nama tempat saja." }),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 }
    );
  }

  async function onPhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      setPhoto(await downscalePhoto(file));
      setMessage({ tone: "ok", text: "Foto diperkecil di perangkat Anda; data lokasi/kamera pada foto dibuang." });
    } catch {
      setPhoto(null);
      setMessage({ tone: "error", text: "Foto tidak dapat diproses atau terlalu besar. Kirim laporan tanpa foto." });
    }
    event.target.value = "";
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
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      let added = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) added += `${event.results[i][0].transcript.trim()} `;
      }
      if (added) {
        setInputMode("suara");
        setDetailText((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}${added.trim()}`.slice(0, MAX_DETAIL_LENGTH));
      }
    };
    recognition.onend = () => setDictating(false);
    recognition.onerror = () => {
      setDictating(false);
      setMessage({ tone: "error", text: "Dikte suara tidak tersedia (mungkin perlu internet atau izin mikrofon). Silakan ketik." });
    };
    recognitionRef.current = recognition;
    recognition.start();
    setDictating(true);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!consent) {
      setMessage({ tone: "error", text: "Centang persetujuan terlebih dahulu." });
      return;
    }
    const payload: QueuedReport = {
      mode: m,
      clientRef: randomId(),
      deviceId: deviceId(),
      hazard,
      placeLabel: placeLabel.trim(),
      kabupaten: kabupaten.trim(),
      detailText: detailText.trim(),
      ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      ...(photo ? { photo } : {}),
      ...(contact.trim() ? { contactInfo: contact.trim() } : {}),
      inputMode,
      consent: true,
    };
    setBusy(true);
    setMessage(null);
    const enqueue = () => {
      const queue = [...readQueue(), payload];
      writeQueue(queue);
      setQueued(readQueue().length);
      setMessage({ tone: "ok", text: "Anda sedang luring. Laporan disimpan di perangkat dan dikirim otomatis saat tersambung." });
      resetForm();
    };
    if (!navigator.onLine) {
      enqueue();
      setBusy(false);
      return;
    }
    try {
      const res = await fetch(`/api/v1/citizen-reports?mode=${m}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = (await res.json()) as { ok: boolean; error?: string; deduplicated?: boolean; ticket?: { code: string }; verificationNotice?: string };
      if (res.ok && body.ok) {
        setMessage({
          tone: "ok",
          text: `${body.deduplicated ? "Laporan serupa sudah tercatat" : "Laporan diterima"}: tiket ${body.ticket?.code ?? ""}. ${body.verificationNotice ?? "Belum diverifikasi."}`,
        });
        resetForm();
        await loadView();
      } else if (res.status >= 500) {
        enqueue();
      } else {
        setMessage({ tone: "error", text: body.error ?? "Laporan ditolak." });
      }
    } catch {
      enqueue();
    } finally {
      setBusy(false);
    }
  }

  function resetForm() {
    setPlaceLabel("");
    setKabupaten("");
    setDetailText("");
    setCoords(null);
    setPhoto(null);
    setContact("");
    setConsent(false);
    setInputMode("ketik");
  }

  async function showPhoto(id: string) {
    try {
      const res = await apiFetch(`/api/v1/citizen-reports/${encodeURIComponent(id)}/photo?mode=${m}`);
      if (!res.ok) throw new Error("tidak berwenang");
      const blob = await res.blob();
      setPhotoUrl({ id, url: URL.createObjectURL(blob) });
    } catch {
      setMessage({ tone: "error", text: "Foto hanya dapat dilihat oleh peran berwenang." });
    }
  }

  const label = m === "live" ? "LIVE" : "SIMULASI";
  const clusterById = new Map((view?.clusters ?? []).map((c) => [c.id, c]));

  return (
    <section data-testid="laporan-warga-page" className="mx-auto max-w-2xl space-y-5 px-3">
      <header className="space-y-2">
        <h1 className="text-xl font-bold text-slate-900">
          Laporan Warga{" "}
          <span data-testid="citizen-mode-badge" className="ml-1 rounded border border-slate-400 px-2 py-0.5 align-middle text-xs font-bold text-slate-800">
            {label}
          </span>
        </h1>
        <p className="text-sm text-slate-700">
          Kirim kabar kejadian di sekitar Anda lewat teks, suara, atau foto. Semua laporan berstatus <strong>Belum diverifikasi</strong>; konfirmasi hanya oleh relawan atau otoritas. Bila beberapa warga dari perangkat berbeda melaporkan hal yang sama, relawan setempat diminta memeriksa (ground check).
        </p>
        {m === "simulation" ? (
          <p className="rounded border border-amber-300 bg-amber-50 p-2 text-xs font-semibold text-amber-900">SIMULASI: data latihan; jangan isi kontak atau foto nyata. Kontak yang diisi akan diberi tanda SIMULASI.</p>
        ) : null}
        <p className="text-xs text-slate-600" data-testid="citizen-connection">
          {online ? "Tersambung." : "Luring: laporan disimpan di perangkat."} Antrean menunggu kirim: <strong data-testid="citizen-queue-count">{queued}</strong>
        </p>
      </header>

      <div role="status" aria-live="polite" data-testid="citizen-message">
        {message ? <p className={message.tone === "ok" ? "text-sm font-semibold text-emerald-800" : "text-sm font-semibold text-red-800"}>{message.text}</p> : null}
      </div>

      <form onSubmit={(event) => void submit(event)} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="citizen-form" aria-label="Formulir laporan warga">
        <label className="block text-sm font-semibold text-slate-800">
          Jenis kejadian
          <select className={inputClass} value={hazard} onChange={(event) => setHazard(event.target.value as HazardType)} data-testid="citizen-hazard">
            {CITIZEN_HAZARDS.map((h) => (
              <option key={h} value={h}>
                {HAZARD_LABELS_ID[h]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-semibold text-slate-800">
          Nama tempat / dusun
          <input className={inputClass} value={placeLabel} maxLength={MAX_PLACE_LENGTH} onChange={(event) => setPlaceLabel(event.target.value)} data-testid="citizen-place" autoComplete="off" />
        </label>
        <label className="block text-sm font-semibold text-slate-800">
          Kabupaten/kota (opsional)
          <input className={inputClass} value={kabupaten} maxLength={60} onChange={(event) => setKabupaten(event.target.value)} data-testid="citizen-kabupaten" autoComplete="off" />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={secondaryButton} onClick={takeLocation} data-testid="citizen-gps">
            <LocateFixed className="h-4 w-4" aria-hidden="true" /> Pakai lokasi saya
          </button>
          <span className="text-xs text-slate-700" data-testid="citizen-coords">
            {coords ? `Lokasi terpakai: ${coords.lat}, ${coords.lng}` : "Lokasi perangkat tidak dipakai"}
          </span>
        </div>
        <label className="block text-sm font-semibold text-slate-800">
          Uraian singkat
          <textarea
            className={`${inputClass} min-h-[110px] py-2`}
            value={detailText}
            maxLength={MAX_DETAIL_LENGTH}
            onChange={(event) => setDetailText(event.target.value)}
            data-testid="citizen-detail"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {canDictate ? (
            <button type="button" className={secondaryButton} onClick={toggleDictation} aria-pressed={dictating} data-testid="citizen-dictate">
              <Mic className="h-4 w-4" aria-hidden="true" /> {dictating ? "Berhenti merekam" : "Ucapkan uraian"}
            </button>
          ) : (
            <span className="text-xs text-slate-600" data-testid="citizen-dictate-unavailable">
              Dikte suara tidak tersedia di peramban ini; silakan ketik.
            </span>
          )}
          <span className="text-xs text-slate-600">Hanya teks hasil dikte yang dikirim; rekaman suara tidak disimpan.</span>
        </div>
        <div className="space-y-1">
          <label className="block text-sm font-semibold text-slate-800">
            <span className="inline-flex items-center gap-1">
              <Camera className="h-4 w-4" aria-hidden="true" /> Foto (opsional)
            </span>
            <input type="file" accept="image/*" onChange={(event) => void onPhoto(event)} className="mt-1 block min-h-[44px] w-full text-sm" data-testid="citizen-photo" />
          </label>
          {photo ? (
            <div className="flex items-center gap-2" data-testid="citizen-photo-preview">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo} alt="Pratinjau foto laporan (sudah diperkecil)" className="h-16 w-16 rounded border border-slate-300 object-cover" />
              <button type="button" className={secondaryButton} onClick={() => setPhoto(null)} data-testid="citizen-photo-remove">
                Hapus foto
              </button>
            </div>
          ) : null}
          <p className="text-xs text-slate-600">Foto diperkecil di perangkat. Data lokasi dan kamera pada foto dibuang dan tidak pernah dikirim. Jangan memotret wajah orang.</p>
        </div>
        <label className="block text-sm font-semibold text-slate-800">
          Kontak (opsional{m === "simulation" ? ", gunakan nomor fiktif" : ""})
          <input className={inputClass} value={contact} maxLength={60} onChange={(event) => setContact(event.target.value)} data-testid="citizen-contact" autoComplete="off" inputMode="text" />
        </label>
        <label className="flex min-h-[44px] items-start gap-2 text-sm text-slate-800">
          <input type="checkbox" className="mt-1 h-5 w-5" checked={consent} onChange={(event) => setConsent(event.target.checked)} data-testid="citizen-consent" />
          <span>Saya setuju laporan ini (teks, lokasi, dan foto bila ada) diproses oleh relawan/otoritas untuk verifikasi, dan disimpan sesuai kebijakan retensi.</span>
        </label>
        <button type="submit" className={`${primaryButton} w-full`} disabled={busy} data-testid="citizen-submit">
          <Send className="h-4 w-4" aria-hidden="true" /> Kirim laporan
        </button>
      </form>

      <section aria-labelledby="citizen-list-title" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4" data-testid="citizen-list-section">
        <h2 id="citizen-list-title" className="text-base font-bold text-slate-900">
          Laporan masuk{" "}
          <span className="text-xs font-semibold text-slate-700" data-testid="citizen-summary">
            {view ? `${view.summary.total} laporan · ${view.summary.clustered} dalam klaster · ${view.summary.assigned} ditugaskan` : "memuat…"}
          </span>
        </h2>
        <p className="text-xs text-slate-700">
          Perlu klarifikasi isu? Buka <Link className="font-semibold text-emerald-800 underline" href="/meal">Panel Hoaks (MEAL &amp; Hoaks)</Link>.
        </p>
        {view && view.clusters.length > 0 ? (
          <ul className="space-y-2" data-testid="citizen-clusters">
            {view.clusters.map((c) => (
              <li key={c.id} className="rounded-lg border border-slate-300 bg-white p-3 text-sm" data-testid={`citizen-cluster-${c.id}`}>
                <p className="font-semibold text-slate-900">
                  Klaster {HAZARD_LABELS_ID[c.hazard]}: {c.reportCount} laporan dari {c.deviceCount} perangkat {c.placeLabel ? `· ${c.placeLabel}` : ""}
                </p>
                <p className="text-xs text-slate-700">
                  {c.assignmentId ? "Ground check sudah ditugaskan ke relawan setempat." : c.triggersGroundCheck ? c.proposal?.label ?? "Usulan ground check." : "Belum mencapai ambang ground check."} Belum diverifikasi.
                </p>
              </li>
            ))}
          </ul>
        ) : null}
        {view && view.tickets.length === 0 ? <p className="text-sm text-slate-700" data-testid="citizen-empty">Belum ada laporan.</p> : null}
        <ul className="space-y-2" data-testid="citizen-tickets">
          {(view?.tickets ?? []).map((t) => (
            <li key={t.id} className="rounded-lg border border-slate-200 bg-white p-3 text-sm" data-testid={`citizen-ticket-${t.code}`} data-status={t.status}>
              <p className="font-semibold text-slate-900">
                {t.code} · {t.hazardLabel} {t.kabupaten ? `· ${t.kabupaten}` : ""}
              </p>
              <p className="text-xs text-slate-700">
                {STATUS_LABEL[t.status]}
                {t.clusterId && clusterById.has(t.clusterId) ? " (klaster)" : ""} ·{" "}
                <span className="rounded border border-slate-400 px-1 font-bold">{t.verification}</span>
                {t.hasPhoto ? " · ada foto" : ""}
              </p>
              {t.detail ? (
                <div className="mt-1 space-y-1 text-xs text-slate-800" data-testid={`citizen-detail-${t.code}`}>
                  <p>{t.detail.detailText}</p>
                  <p>{t.detail.placeLabel}{t.detail.lat !== null ? ` · ${t.detail.lat}, ${t.detail.lng}` : ""}</p>
                  {t.hasPhoto ? (
                    <button type="button" className={secondaryButton} onClick={() => void showPhoto(t.id)} data-testid={`citizen-show-photo-${t.code}`}>
                      Lihat foto
                    </button>
                  ) : null}
                  {photoUrl?.id === t.id ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photoUrl.url} alt="Foto laporan warga (belum diverifikasi)" className="max-h-48 rounded border border-slate-300" />
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
