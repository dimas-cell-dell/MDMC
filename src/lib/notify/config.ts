/**
 * N21-4 — konfigurasi notifikasi dari variabel lingkungan. Tidak ada rahasia di repo: kredensial hanya dibaca dari env
 * dan TIDAK PERNAH muncul pada `publicSummary`. Mode bawaan `DRY_RUN` (tidak ada pesan keluar dari mesin ini).
 */
import { NOTIFY_CHANNELS, type NotifyChannel } from "./types";

export const NOTIFY_ENV_VARS = [
  "MDIS_NOTIFY_MODE",
  "MDIS_NOTIFY_QUIET_HOURS",
  "MDIS_NOTIFY_TZ_OFFSET_MINUTES",
  "MDIS_NOTIFY_RATE_PER_HOUR",
  "MDIS_VAPID_PUBLIC_KEY",
  "MDIS_VAPID_PRIVATE_KEY",
  "MDIS_VAPID_SUBJECT",
  "MDIS_TELEGRAM_BOT_TOKEN",
  "MDIS_WHATSAPP_TOKEN",
  "MDIS_WHATSAPP_PHONE_NUMBER_ID",
] as const;

export interface QuietHours {
  /** Menit sejak tengah malam (waktu setempat, lihat `tzOffsetMinutes`). */
  startMinutes: number;
  endMinutes: number;
}

export interface NotifyConfig {
  mode: "DRY_RUN" | "LIVE";
  quietHours: QuietHours | null;
  /** Selisih zona waktu penerima terhadap UTC dalam menit (bawaan 420 = WIB). */
  tzOffsetMinutes: number;
  ratePerHour: number;
  vapid: { publicKey: string; privateKey: string; subject: string } | null;
  telegramToken: string | null;
  whatsapp: { token: string; phoneNumberId: string } | null;
  channelsConfigured: Record<NotifyChannel, boolean>;
  warnings: string[];
  /** Ringkasan yang aman ditampilkan ke klien (tanpa rahasia). */
  publicSummary: {
    mode: "DRY_RUN" | "LIVE";
    vapidPublicKey: string | null;
    channels: Array<{ channel: NotifyChannel; configured: boolean }>;
    quietHours: string | null;
    ratePerHour: number;
  };
}

export type NotifyEnv = Record<string, string | undefined>;

const DEFAULT_QUIET: QuietHours = { startMinutes: 22 * 60, endMinutes: 5 * 60 };
const DEFAULT_RATE_PER_HOUR = 5;
const DEFAULT_TZ_OFFSET = 420;

function clean(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function parseQuiet(raw: string | null, warnings: string[]): QuietHours | null {
  if (raw === null) return DEFAULT_QUIET;
  if (raw.toLowerCase() === "off") return null;
  const match = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(raw);
  if (match) {
    const [sh, sm, eh, em] = match.slice(1).map(Number);
    if (sh <= 23 && eh <= 23 && sm <= 59 && em <= 59) {
      const start = sh * 60 + sm;
      const end = eh * 60 + em;
      if (start !== end) return { startMinutes: start, endMinutes: end };
    }
  }
  warnings.push("MDIS_NOTIFY_QUIET_HOURS tidak sah (format HH:MM-HH:MM atau 'off'); memakai 22:00-05:00.");
  return DEFAULT_QUIET;
}

function parseInteger(raw: string | null, min: number, max: number, fallback: number, name: string, warnings: string[]): number {
  if (raw === null) return fallback;
  if (/^-?\d+$/.test(raw)) {
    const n = Number(raw);
    if (n >= min && n <= max) return n;
  }
  warnings.push(`${name} harus bilangan bulat ${min}–${max}; memakai ${fallback}.`);
  return fallback;
}

function formatMinutes(minutes: number): string {
  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
  const m = String(minutes % 60).padStart(2, "0");
  return `${h}:${m}`;
}

export function resolveNotifyConfig(env: NotifyEnv = process.env): NotifyConfig {
  const warnings: string[] = [];
  const mode = env.MDIS_NOTIFY_MODE === "LIVE" ? "LIVE" : "DRY_RUN";
  const quietHours = parseQuiet(clean(env.MDIS_NOTIFY_QUIET_HOURS), warnings);
  const tzOffsetMinutes = parseInteger(
    clean(env.MDIS_NOTIFY_TZ_OFFSET_MINUTES),
    -720,
    840,
    DEFAULT_TZ_OFFSET,
    "MDIS_NOTIFY_TZ_OFFSET_MINUTES",
    warnings
  );
  const ratePerHour = parseInteger(clean(env.MDIS_NOTIFY_RATE_PER_HOUR), 1, 100, DEFAULT_RATE_PER_HOUR, "MDIS_NOTIFY_RATE_PER_HOUR", warnings);

  const vapidPublic = clean(env.MDIS_VAPID_PUBLIC_KEY);
  const vapidPrivate = clean(env.MDIS_VAPID_PRIVATE_KEY);
  const vapidSubject = clean(env.MDIS_VAPID_SUBJECT);
  const vapid = vapidPublic && vapidPrivate && vapidSubject ? { publicKey: vapidPublic, privateKey: vapidPrivate, subject: vapidSubject } : null;
  const telegramToken = clean(env.MDIS_TELEGRAM_BOT_TOKEN);
  const waToken = clean(env.MDIS_WHATSAPP_TOKEN);
  const waPhone = clean(env.MDIS_WHATSAPP_PHONE_NUMBER_ID);
  const whatsapp = waToken && waPhone ? { token: waToken, phoneNumberId: waPhone } : null;

  const channelsConfigured: Record<NotifyChannel, boolean> = {
    web_push: vapid !== null,
    telegram: telegramToken !== null,
    whatsapp: whatsapp !== null,
  };

  return {
    mode,
    quietHours,
    tzOffsetMinutes,
    ratePerHour,
    vapid,
    telegramToken,
    whatsapp,
    channelsConfigured,
    warnings,
    publicSummary: {
      mode,
      vapidPublicKey: vapid ? vapid.publicKey : null,
      channels: NOTIFY_CHANNELS.map((channel) => ({ channel, configured: channelsConfigured[channel] })),
      quietHours: quietHours ? `${formatMinutes(quietHours.startMinutes)}-${formatMinutes(quietHours.endMinutes)}` : null,
      ratePerHour,
    },
  };
}
