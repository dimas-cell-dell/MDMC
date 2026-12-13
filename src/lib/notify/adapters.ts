/**
 * N21-4 — adapter kanal. Semua pengirim dapat diinjeksi (`fetchImpl` / `send`) sehingga tes TIDAK PERNAH memakai
 * jaringan sungguhan. Kredensial hanya diterima lewat argumen (dibaca dari env oleh pemanggil) dan tidak pernah
 * dimasukkan ke pesan galat.
 */
import type { NotifyConfig } from "./config";
import type { AdapterResult, AdapterSet, ChannelAdapter, OutboundMessage } from "./types";

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

const REQUEST_TIMEOUT_MS = 10_000;

function plainText(message: OutboundMessage): string {
  return `${message.title}\n${message.body}`;
}

/** Menghapus sembarang rahasia yang mungkin ikut dalam pesan galat pustaka/jaringan. */
function scrub(error: unknown, secrets: readonly string[]): string {
  let message = error instanceof Error ? error.message : String(error);
  for (const secret of secrets) {
    if (secret) message = message.split(secret).join("[disamarkan]");
  }
  return message.slice(0, 200) || "Galat tidak dikenal.";
}

export function createTelegramAdapter(options: { token: string; fetchImpl?: FetchLike }): ChannelAdapter {
  const doFetch: FetchLike = options.fetchImpl ?? ((url, init) => fetch(url, init));
  return {
    channel: "telegram",
    async send(message, address): Promise<AdapterResult> {
      try {
        const response = await doFetch(`https://api.telegram.org/bot${options.token}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: address, text: plainText(message) }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (response.ok) return { ok: true };
        const permanent = response.status === 400 || response.status === 403;
        return { ok: false, error: `Telegram HTTP ${response.status}`, permanent };
      } catch (error) {
        return { ok: false, error: scrub(error, [options.token]) };
      }
    },
  };
}

export function createWhatsappAdapter(options: { token: string; phoneNumberId: string; fetchImpl?: FetchLike }): ChannelAdapter {
  const doFetch: FetchLike = options.fetchImpl ?? ((url, init) => fetch(url, init));
  return {
    channel: "whatsapp",
    async send(message, address): Promise<AdapterResult> {
      try {
        const response = await doFetch(`https://graph.facebook.com/v20.0/${options.phoneNumberId}/messages`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${options.token}` },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: address.replace(/^\+/, ""),
            type: "text",
            text: { body: plainText(message) },
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (response.ok) return { ok: true };
        return { ok: false, error: `WhatsApp HTTP ${response.status}`, permanent: response.status === 400 };
      } catch (error) {
        return { ok: false, error: scrub(error, [options.token]) };
      }
    },
  };
}

type WebPushSender = (
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string
) => Promise<unknown>;

export function createWebPushAdapter(options: {
  send?: WebPushSender;
  vapid?: { publicKey: string; privateKey: string; subject: string };
}): ChannelAdapter {
  return {
    channel: "web_push",
    async send(message, address): Promise<AdapterResult> {
      try {
        const subscription = JSON.parse(address) as { endpoint: string; keys: { p256dh: string; auth: string } };
        const payload = JSON.stringify({ title: message.title, body: message.body, url: message.url });
        if (options.send) {
          await options.send(subscription, payload);
        } else {
          if (!options.vapid) return { ok: false, error: "Kunci VAPID belum dikonfigurasi." };
          // Impor dinamis: pustaka (JS murni) hanya dimuat saat benar-benar mengirim (tidak menambah JS beranda).
          const webpush = (await import("web-push")).default;
          await webpush.sendNotification(subscription, payload, {
            vapidDetails: {
              subject: options.vapid.subject,
              publicKey: options.vapid.publicKey,
              privateKey: options.vapid.privateKey,
            },
            TTL: 3600,
            timeout: REQUEST_TIMEOUT_MS,
          });
        }
        return { ok: true };
      } catch (error) {
        const status = (error as { statusCode?: number } | null)?.statusCode;
        const secrets = options.vapid ? [options.vapid.privateKey] : [];
        // 404/410 = langganan sudah tidak berlaku: gagal permanen (titik akhir akan dibersihkan).
        return { ok: false, error: scrub(error, secrets), permanent: status === 404 || status === 410 };
      }
    },
  };
}

/** Adapter nyata sesuai kredensial yang ada di env (kanal tanpa kredensial tidak dibuat). */
export function buildAdaptersFromConfig(config: NotifyConfig): AdapterSet {
  const set: AdapterSet = {};
  if (config.vapid) set.web_push = createWebPushAdapter({ vapid: config.vapid });
  if (config.telegramToken) set.telegram = createTelegramAdapter({ token: config.telegramToken });
  if (config.whatsapp) set.whatsapp = createWhatsappAdapter(config.whatsapp);
  return set;
}
