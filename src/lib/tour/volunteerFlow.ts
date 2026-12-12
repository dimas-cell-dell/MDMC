import type { PhoneDeliveryStatus } from "@/components/tour/MobileVolunteerPhone";

export type VolunteerFlowStage = 1 | 2 | 3 | 4 | 5;

export interface VolunteerFlowStepSpec {
  step: VolunteerFlowStage;
  shortTitle: string;
  fullTitle: string;
  description: string;
}

export const VOLUNTEER_FLOW_STEPS: readonly VolunteerFlowStepSpec[] = [
  {
    step: 1,
    shortTitle: "Input Relawan (HP)",
    fullTitle: "Tahap 1 — Input Relawan (HP)",
    description:
      "Relawan memilih jenis bencana, mengisi kondisi lapangan & lokasi GPS (online maupun luring).",
  },
  {
    step: 2,
    shortTitle: "Transmisi Sinyal",
    fullTitle: "Tahap 2 — Transmisi Sinyal",
    description:
      "Paket data meluncur dari HP Relawan ke server Pusdalops MDIS (atau antre naskah radio jika sinyal putus).",
  },
  {
    step: 3,
    shortTitle: "Verifikasi Koordinator",
    fullTitle: "Tahap 3 — Verifikasi Koordinator",
    description:
      "Laporan masuk sebagai Sinyal Awal dan diverifikasi koordinator untuk mencegah data mentah/hoaks.",
  },
  {
    step: 4,
    shortTitle: "Kalkulasi Otomatis MDIS",
    fullTitle: "Tahap 4 — Kalkulasi Otomatis MDIS",
    description:
      "Peta dark mode flyTo ke lokasi, menampilkan zona bahaya, Dampak, 10 Kompetensi, 4 SPM, & Usulan Kelas (C/B/A).",
  },
  {
    step: 5,
    shortTitle: "Pengerahan QRD & Rute",
    fullTitle: "Tahap 5 — Pengerahan QRD & Rute",
    description:
      "Mesin QRD memilih unit MDMC/RS PKU terdekat (≤ 5 detik), menggambar arc rute bantuan, & menyiapkan draf Surat Tugas.",
  },
] as const;

export interface DeriveVolunteerFlowStageInput {
  deliveryStatus: PhoneDeliveryStatus;
  transmitting: boolean;
  hasReaction: boolean;
  verified: boolean;
  qrdArcCount: number;
  qrdDispatchSettled?: boolean;
}

/**
 * Menentukan tahap aktif (1..5) alur end-to-end Simulasi HP Relawan -> Sistem Utama MDIS.
 */
export function deriveVolunteerFlowStage(
  input: DeriveVolunteerFlowStageInput
): VolunteerFlowStage {
  if (!input.hasReaction) {
    if (input.deliveryStatus === "sending" || input.transmitting) {
      return 2;
    }
    return 1;
  }

  if (!input.verified) {
    return 3;
  }

  if (input.qrdDispatchSettled === false || input.qrdArcCount <= 0) {
    return 4;
  }

  return 5;
}

export interface VolunteerExplainerContext {
  reporterUnit?: string;
  kalurahan?: string;
  offlineSignalMode?: boolean;
  proposedClass?: "C" | "B" | "A";
  qrdCount?: number;
}

export interface VolunteerExplainerCopy {
  stage: VolunteerFlowStage;
  badge: string;
  headline: string;
  body: string;
  voiceNarration: string;
}

/**
 * Menghasilkan teks Kartu Penjelasan Kontekstual ("Apa yang terjadi di sistem?")
 * dan naskah suara singkat saat tahap berpindah 1 -> 3 -> 5.
 */
export function getVolunteerExplainerCopy(
  stage: VolunteerFlowStage,
  ctx: VolunteerExplainerContext = {}
): VolunteerExplainerCopy {
  const unit = ctx.reporterUnit?.trim() || "PRM Glagaharjo";
  const kalurahan = ctx.kalurahan?.trim() || "Glagaharjo";
  const kelas = ctx.proposedClass ?? "C";
  const qrdCount = ctx.qrdCount ?? 4;

  switch (stage) {
    case 1:
      return {
        stage: 1,
        badge: "Apa yang terjadi di sistem?",
        headline: "Menunggu input laporan lapangan dari HP Relawan",
        body: `Aksi Anda: Klik tombol Kirim Laporan di HP Relawan untuk mensimulasikan laporan lapangan dari ${unit}. Formulir tetap bekerja baik saat sinyal 4G aktif maupun saat sinyal putus (luring).`,
        voiceNarration: `Tahap satu: silakan klik tombol Kirim Laporan pada HP relawan di sisi kiri untuk mensimulasikan laporan lapangan dari ${unit}.`,
      };
    case 2:
      return {
        stage: 2,
        badge: "Apa yang terjadi di sistem?",
        headline: ctx.offlineSignalMode
          ? "Sinyal putus — mengantrekan paket ke Naskah Radio VHF"
          : "Mengirim paket laporan GPS terenkripsi ke Pusdalops MDIS",
        body: ctx.offlineSignalMode
          ? `Karena jaringan seluler terputus, HP Relawan menyimpan laporan ${kalurahan} secara luring dan menyusun antrean siaran radio ORARI/RAPI.`
          : `Paket data laporan lapangan beserta koordinat GPS dari ${unit} sedang meluncur ke server Pusdalops MDIS secara real-time.`,
        voiceNarration: ctx.offlineSignalMode
          ? "Tahap dua: jaringan seluler terputus, perangkat otomatis menyimpan laporan luring dan menyiapkan naskah radio darurat."
          : "Tahap dua: paket data laporan beserta koordinat GPS sedang meluncur ke server Pusdalops MDIS.",
      };
    case 3:
      return {
        stage: 3,
        badge: "Apa yang terjadi di sistem?",
        headline: "Laporan masuk antrean Pusdalops — menunggu Verifikasi Koordinator",
        body: `Laporan diterima Pusdalops MDIS sebagai antrean verifikasi. Klik Verifikasi Koordinator di panel kanan untuk mengesahkan kejadian di Kalurahan ${kalurahan} agar data mentah/hoaks tidak memicu pengerahan salah sasaran.`,
        voiceNarration: `Tahap tiga: laporan dari ${unit} telah diterima Pusdalops MDIS sebagai antrean verifikasi. Klik Verifikasi Koordinator di panel kanan untuk mengesahkan kejadian.`,
      };
    case 4:
      return {
        stage: 4,
        badge: "Apa yang terjadi di sistem?",
        headline: "Kejadian terverifikasi — MDIS mengkalkulasi dampak, kebutuhan, & kelas",
        body: `Peta dark mode memfokuskan lokasi Kalurahan ${kalurahan}, menampilkan zona bahaya, lalu mengkalkulasi jiwa terdampak, 10 kompetensi relawan, 4 SPM Sphere 2018, dan Usulan Kelas Respons ${kelas} (Internal MDMC).`,
        voiceNarration: `Tahap empat: kejadian terverifikasi. Peta dark mode memfokuskan lokasi ${kalurahan} dan sistem otomatis menghitung dampak, kebutuhan relawan, serta mengusulkan Kelas Respons ${kelas}.`,
      };
    case 5:
    default:
      return {
        stage: 5,
        badge: "Apa yang terjadi di sistem?",
        headline: `QRD aktif — ${qrdCount} rute bantuan unit terdekat tergambar di peta`,
        body: `Sistem otomatis mengkalkulasi jiwa terdampak, kebutuhan relawan & SPM, mengusulkan Kelas Respons ${kelas} (Internal MDMC), dan menggambar ${qrdCount} arc rute QRD unit terdekat di peta lengkap dengan draf Surat Tugas.`,
        voiceNarration: `Tahap lima selesai: sistem telah mengkalkulasi dampak dan kebutuhan, mengusulkan Kelas Respons ${kelas}, serta menggambar ${qrdCount} rute QRD unit MDMC dan RS PKU terdekat di peta.`,
      };
  }
}

/**
 * Menentukan apakah tirai obsidian crossfade Stage.tsx harus tetap menutupi iframe.
 * Tirai pudar keluar segera setelah iframe mengirim `stage:ready` ATAU fallback timeout 900ms tercapai.
 */
export function shouldShowStageCurtain(
  stageReady: boolean,
  curtainTimedOut: boolean
): boolean {
  return !stageReady && !curtainTimedOut;
}
