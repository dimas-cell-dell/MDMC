"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, RefreshCw } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { NOTIFY_CHANNELS, OUTBOX_STATUSES, type NotifyChannel, type OutboxStatus } from "@/lib/notify/types";

interface PublicConfig {
  mode: "DRY_RUN" | "LIVE";
  vapidPublicKey: string | null;
  channels: Array<{ channel: NotifyChannel; configured: boolean }>;
  quietHours: string | null;
  ratePerHour: number;
}

interface OutboxItem {
  id: string;
  channel: NotifyChannel;
  templateId: string;
  kind: string;
  status: OutboxStatus;
  attempts: number;
  lastError: string | null;
  notBefore: string | null;
  createdAt: string;
  message: { title: string; body: string };
}

interface MyChannel {
  channel: NotifyChannel;
  unitLabel: string;
  unitLevel: string;
}

const CHANNEL_LABEL: Record<NotifyChannel, string> = {
  web_push: "Web Push (perangkat ini)",
  telegram: "Telegram (chat id)",
  whatsapp: "WhatsApp (nomor)",
};

const STATUS_LABEL: Record<OutboxStatus, string> = {
  DIANTRIKAN: "Diantrikan",
  TERKIRIM: "Terkirim",
  GAGAL: "Gagal",
  DITAHAN_BELUM_SETUJU: "Ditahan — belum setuju",
};

const STATUS_STYLE: Record<OutboxStatus, string> = {
  DIANTRIKAN: "bg-sky-100 text-sky-900 border-sky-300",
  TERKIRIM: "bg-emerald-100 text-emerald-900 border-emerald-300",
  GAGAL: "bg-rose-100 text-rose-900 border-rose-300",
  DITAHAN_BELUM_SETUJU: "bg-amber-100 text-amber-900 border-amber-300",
};

const RUN_ROLES = ["admin_pusat", "operator_pusat", "operator_diy", "ketua_mdmc_diy"];

const inputClass =
  "mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm focus:border-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";
const primaryButton =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white transition hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButton =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

/** Mengambil langganan Web Push perangkat ini (membutuhkan kunci publik VAPID dari server). */
async function subscribeThisDevice(vapidPublicKey: string): Promise<string> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error("Peramban ini tidak mendukung Web Push.");
  }
  if ((await Notification.requestPermission()) !== "granted") {
    throw new Error("Izin notifikasi peramban tidak diberikan.");
  }
  await navigator.serviceWorker.register("/field-sw.js");
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
    }));
  return JSON.stringify(subscription.toJSON());
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" });
}

export function NotificationCenter() {
  const { session, sessionReady, authConfigured } = useMdis();
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [mine, setMine] = useState<MyChannel[]>([]);
  const [rows, setRows] = useState<OutboxItem[]>([]);
  const [scope, setScope] = useState<"semua" | "milik_sendiri" | null>(null);
  const [counts, setCounts] = useState<Record<OutboxStatus, number> | null>(null);
  const [statusFilter, setStatusFilter] = useState<"" | OutboxStatus>("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [channel, setChannel] = useState<NotifyChannel>("telegram");
  const [address, setAddress] = useState("");
  const [unitLabel, setUnitLabel] = useState("");
  const [consent, setConsent] = useState(false);

  const roleId = session?.user.roleId ?? null;
  const canRun = roleId !== null && RUN_ROLES.includes(roleId);

  useEffect(() => {
    if (session && unitLabel === "") setUnitLabel(session.user.unit);
  }, [session, unitLabel]);

  const loadConfig = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/notifications/config", { cache: "no-store" });
      const body = (await res.json()) as { ok: boolean; config?: PublicConfig };
      if (body.ok && body.config) setConfig(body.config);
    } catch {
      setConfig(null);
    }
  }, []);

  const loadPrivate = useCallback(async () => {
    if (!session) return;
    try {
      const query = statusFilter ? `?status=${statusFilter}` : "";
      const [outboxRes, mineRes] = await Promise.all([
        fetch(`/api/v1/notifications/outbox${query}`, { cache: "no-store" }),
        fetch("/api/v1/notifications/subscribe", { cache: "no-store" }),
      ]);
      if (outboxRes.ok) {
        const body = (await outboxRes.json()) as { rows: OutboxItem[]; scope: "semua" | "milik_sendiri"; counts: Record<OutboxStatus, number> | null };
        setRows(body.rows);
        setScope(body.scope);
        setCounts(body.counts);
      }
      if (mineRes.ok) {
        const body = (await mineRes.json()) as { channels: MyChannel[] };
        setMine(body.channels);
      }
    } catch {
      setMessage({ tone: "error", text: "Gagal memuat kotak keluar. Periksa koneksi lalu coba lagi." });
    }
  }, [session, statusFilter]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    void loadPrivate();
  }, [loadPrivate]);

  async function fillWebPush() {
    if (!config?.vapidPublicKey) return;
    setBusy(true);
    setMessage(null);
    try {
      setAddress(await subscribeThisDevice(config.vapidPublicKey));
      setMessage({ tone: "ok", text: "Langganan perangkat ini siap. Centang persetujuan lalu aktifkan." });
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Gagal mengambil langganan perangkat." });
    } finally {
      setBusy(false);
    }
  }

  async function onSubscribe(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/v1/notifications/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channel, address: address.trim(), unitLabel: unitLabel.trim(), consent }),
      });
      const body = (await res.json()) as { ok: boolean; error?: string; directFromMdmc?: boolean };
      if (!res.ok || !body.ok) {
        setMessage({ tone: "error", text: body.error ?? "Pendaftaran gagal." });
      } else {
        setAddress("");
        setConsent(false);
        setMessage({
          tone: "ok",
          text: body.directFromMdmc
            ? "Notifikasi diaktifkan. Anda dapat menariknya kapan saja."
            : "Terdaftar, tetapi MDMC tidak mengirim langsung kepada PCM/PRM; Anda dijangkau lewat jalur Pimpinan (PDM → PCM → PRM).",
        });
        await loadPrivate();
      }
    } catch {
      setMessage({ tone: "error", text: "Pendaftaran gagal. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  async function onWithdraw(target: NotifyChannel) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/notifications/subscribe?channel=${target}`, { method: "DELETE" });
      const body = (await res.json()) as { ok: boolean; error?: string };
      setMessage(
        res.ok && body.ok
          ? { tone: "ok", text: `Persetujuan kanal ${CHANNEL_LABEL[target]} ditarik dan alamat dihapus.` }
          : { tone: "error", text: body.error ?? "Gagal menarik persetujuan." }
      );
      await loadPrivate();
    } catch {
      setMessage({ tone: "error", text: "Gagal menarik persetujuan. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  async function onRun() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/v1/notifications/run", { method: "POST" });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        mode?: string;
        escalation?: { enqueued: number; incidents: number };
        reminders?: { enqueued: number; units: number } | null;
        dispatch?: { sent: number; failed: number; pending: number };
      };
      if (!res.ok || !body.ok) {
        setMessage({ tone: "error", text: body.error ?? "Siklus gagal dijalankan." });
      } else {
        setMessage({
          tone: "ok",
          text: `Siklus selesai (mode ${body.mode}): ${body.escalation?.enqueued ?? 0} pesan eskalasi baru dari ${body.escalation?.incidents ?? 0} insiden, ${body.reminders?.enqueued ?? 0} pengingat sumber daya baru dari ${body.reminders?.units ?? 0} unit; terkirim ${body.dispatch?.sent ?? 0}, gagal ${body.dispatch?.failed ?? 0}, menunggu ${body.dispatch?.pending ?? 0}.`,
        });
        await loadPrivate();
      }
    } catch {
      setMessage({ tone: "error", text: "Siklus gagal dijalankan. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  const webPushReady = config?.channels.find((c) => c.channel === "web_push")?.configured === true && Boolean(config?.vapidPublicKey);

  return (
    <section data-testid="notifikasi-page" className="mx-auto max-w-4xl space-y-5 px-3">
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <BellRing className="h-6 w-6 text-emerald-700" aria-hidden="true" />
          Notifikasi Relawan
        </h1>
        <p className="text-sm text-slate-700">
          Pesan dari unit MDMC bersifat <strong>Koordinasi</strong> (informasi, peringatan, permintaan data, tawaran asistensi) —
          bukan instruksi. PCM/PRM tidak dihubungi langsung oleh MDMC; mereka dijangkau lewat jalur Pimpinan. Pesan hanya
          dikirim kepada penerima yang telah memberi persetujuan dan yang menyebut siaga/kelas selalu berlabel{" "}
          <strong>Internal MDMC (usulan)</strong>.
        </p>
        {config ? (
          <p
            data-testid="notifikasi-mode"
            className={`rounded-lg border px-3 py-2 text-sm font-semibold ${
              config.mode === "DRY_RUN" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-emerald-300 bg-emerald-50 text-emerald-900"
            }`}
          >
            {config.mode === "DRY_RUN"
              ? "Mode DRY_RUN — pesan hanya masuk Kotak Keluar dan TIDAK dikirim ke perangkat/layanan mana pun."
              : "Mode LIVE — pesan dikirim hanya ke penerima yang telah menyetujui, lewat kanal yang terkonfigurasi."}
          </p>
        ) : (
          <p className="text-sm text-slate-600">Memuat konfigurasi notifikasi…</p>
        )}
        {config ? (
          <p className="text-xs text-slate-600">
            Kanal terkonfigurasi di server:{" "}
            {config.channels.map((c) => `${CHANNEL_LABEL[c.channel]}: ${c.configured ? "ya" : "belum"}`).join(" · ")}. Jam tenang:{" "}
            {config.quietHours ?? "nonaktif"} (hanya pesan non-mendesak) · batas {config.ratePerHour} pesan/jam per penerima.
          </p>
        ) : null}
      </header>

      <div role="status" aria-live="polite" data-testid="notifikasi-message">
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

      {!sessionReady ? (
        <p className="text-sm text-slate-600">Memuat sesi…</p>
      ) : !session ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800" data-testid="notifikasi-login-needed">
          <p>
            {authConfigured
              ? "Masuk untuk mengatur kanal notifikasi dan melihat kotak keluar. Mode Simulasi tidak memerlukan login."
              : "Login belum dikonfigurasi di server ini."}
          </p>
          {authConfigured ? (
            <Link
              href="/masuk?next=/notifikasi"
              className="mt-3 inline-flex min-h-[44px] items-center rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800"
            >
              Masuk
            </Link>
          ) : null}
        </div>
      ) : (
        <>
          <form onSubmit={onSubscribe} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="notifikasi-form">
            <h2 className="text-base font-bold text-slate-900">Aktifkan kanal untuk akun ini</h2>
            <label className="block text-sm font-semibold text-slate-800">
              Kanal
              <select
                className={inputClass}
                value={channel}
                onChange={(event) => {
                  setChannel(event.target.value as NotifyChannel);
                  setAddress("");
                }}
              >
                {NOTIFY_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {CHANNEL_LABEL[c]}
                  </option>
                ))}
              </select>
            </label>
            {channel === "web_push" ? (
              <div className="space-y-2">
                {webPushReady ? (
                  <button type="button" onClick={() => void fillWebPush()} disabled={busy} className={secondaryButton}>
                    Ambil langganan perangkat ini
                  </button>
                ) : (
                  <p className="text-sm text-amber-900">
                    Web Push belum dikonfigurasi di server (kunci VAPID belum diatur), sehingga langganan perangkat belum dapat diambil.
                  </p>
                )}
                <p className="text-xs text-slate-600">{address ? "Langganan perangkat siap dipakai." : "Belum ada langganan perangkat."}</p>
              </div>
            ) : (
              <label className="block text-sm font-semibold text-slate-800">
                {channel === "telegram" ? "Chat id Telegram" : "Nomor WhatsApp (format 62…)"}
                <input
                  className={inputClass}
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  inputMode="numeric"
                  autoComplete="off"
                />
              </label>
            )}
            <label className="block text-sm font-semibold text-slate-800">
              Unit bertugas
              <input className={inputClass} value={unitLabel} onChange={(event) => setUnitLabel(event.target.value)} autoComplete="off" />
            </label>
            <label className="flex min-h-[44px] items-start gap-3 text-sm text-slate-800">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
              />
              <span>
                Saya setuju menerima notifikasi Koordinasi MDMC lewat kanal ini dan memahami alamat kanal saya disimpan hanya untuk tujuan
                itu. Saya dapat menarik persetujuan kapan saja (lihat{" "}
                <Link href="/privasi" className="underline">
                  halaman Privasi
                </Link>
                ).
              </span>
            </label>
            <button
              type="submit"
              disabled={busy || !consent || address.trim() === "" || unitLabel.trim().length < 2}
              className={primaryButton}
            >
              Aktifkan notifikasi
            </button>
          </form>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4" data-testid="notifikasi-mine">
            <h2 className="text-base font-bold text-slate-900">Kanal aktif akun ini</h2>
            {mine.length === 0 ? (
              <p className="text-sm text-slate-600">Belum ada kanal aktif.</p>
            ) : (
              <ul className="space-y-2">
                {mine.map((item) => (
                  <li key={item.channel} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 text-sm">
                    <span>
                      {CHANNEL_LABEL[item.channel]} · {item.unitLabel} ({item.unitLevel})
                    </span>
                    <button type="button" onClick={() => void onWithdraw(item.channel)} disabled={busy} className={secondaryButton}>
                      Tarik persetujuan & hapus
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="notifikasi-outbox">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Kotak Keluar {scope === "semua" ? "(semua penerima)" : "(milik akun ini)"}
              </h2>
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Status
                  <select
                    className={inputClass}
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value as "" | OutboxStatus)}
                  >
                    <option value="">Semua</option>
                    {OUTBOX_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" onClick={() => void loadPrivate()} disabled={busy} className={secondaryButton}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Muat ulang
                </button>
                {canRun ? (
                  <button type="button" onClick={() => void onRun()} disabled={busy} className={primaryButton}>
                    Jalankan siklus
                  </button>
                ) : null}
              </div>
            </div>
            {counts ? (
              <p className="text-xs text-slate-600">
                {OUTBOX_STATUSES.map((s) => `${STATUS_LABEL[s]}: ${counts[s]}`).join(" · ")}
              </p>
            ) : null}
            {rows.length === 0 ? (
              <p className="text-sm text-slate-600">Belum ada pesan di kotak keluar.</p>
            ) : (
              <ul className="space-y-2">
                {rows.map((row) => (
                  <li key={row.id} data-testid="notifikasi-row" className="rounded-lg border border-slate-200 p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${STATUS_STYLE[row.status]}`}>
                        {STATUS_LABEL[row.status]}
                      </span>
                      <span className="text-xs text-slate-600">
                        {CHANNEL_LABEL[row.channel]} · {row.kind.replace(/_/g, " ")} · {formatTime(row.createdAt)}
                        {row.attempts > 0 ? ` · percobaan ${row.attempts}` : ""}
                        {row.notBefore ? ` · ditunda sampai ${formatTime(row.notBefore)}` : ""}
                      </span>
                    </div>
                    <p className="mt-1 font-semibold text-slate-900">{row.message.title}</p>
                    <p className="text-slate-800">{row.message.body}</p>
                    {row.lastError ? <p className="mt-1 text-xs text-rose-800">Galat: {row.lastError}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
