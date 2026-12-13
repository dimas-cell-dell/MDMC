/**
 * N21-4 — tipe & konstanta notifikasi relawan.
 *
 * Aturan domain (AGENTS §4.4): pesan dari unit MDMC hanya berjenis KOORDINASI; Instruksi hanya diterbitkan Pimpinan
 * Persyarikatan. PCM/PRM tidak pernah dihubungi langsung oleh MDMC (hanya lewat jalur Pimpinan).
 */
import type { ConsentChannel } from "@/lib/privacy/consent";

export const NOTIFY_CHANNELS = ["web_push", "telegram", "whatsapp"] as const satisfies readonly ConsentChannel[];
export type NotifyChannel = (typeof NOTIFY_CHANNELS)[number];

export const OUTBOX_STATUSES = ["DIANTRIKAN", "TERKIRIM", "GAGAL", "DITAHAN_BELUM_SETUJU"] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

/** Empat jenis Koordinasi (SK PP 264/2012; Qaidah UPP Ps. 7). */
export const COORDINATION_KINDS = ["informasi", "peringatan", "permintaan_data", "tawaran_asistensi"] as const;
export type CoordinationKind = (typeof COORDINATION_KINDS)[number];

export const TEMPLATE_IDS = ["ground_check_ditugaskan", "eskalasi_merah_30", "kelas_respons_berubah", "pengingat_sumber_daya", "pengingat_tindak_lanjut_aar", "pengingat_tindak_lanjut_rapat"] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

/** Tingkat organisasi penerima. `cabang` (PCM) dan `ranting` (PRM) tidak boleh dihubungi langsung oleh MDMC. */
export const UNIT_LEVELS = ["pusat", "wilayah", "daerah", "cabang", "ranting"] as const;
export type UnitLevel = (typeof UNIT_LEVELS)[number];
export const MDMC_DIRECT_UNIT_LEVELS: readonly UnitLevel[] = ["pusat", "wilayah", "daerah"];

export const INSTRUCTION_FORBIDDEN_MESSAGE = "Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)";

/** Maksimum percobaan pengiriman sebelum baris ditandai GAGAL. */
export const MAX_DELIVERY_ATTEMPTS = 3;

export interface OutboundMessage {
  title: string;
  body: string;
  /** Jalur dalam-aplikasi yang dibuka saat notifikasi diketuk. */
  url: string;
}

export type AdapterResult = { ok: true } | { ok: false; error: string; permanent?: boolean };

export interface ChannelAdapter {
  channel: NotifyChannel;
  send(message: OutboundMessage, address: string): Promise<AdapterResult>;
}

export type AdapterSet = Partial<Record<NotifyChannel, ChannelAdapter>>;

export function isNotifyChannel(value: string): value is NotifyChannel {
  return (NOTIFY_CHANNELS as readonly string[]).includes(value);
}

export function isUnitLevel(value: string): value is UnitLevel {
  return (UNIT_LEVELS as readonly string[]).includes(value);
}
