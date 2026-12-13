/**
 * Umpan balik manusia pada berita Live (N20-3) — BAGIAN RINGAN & AMAN-KLIEN.
 *
 * Berisi hanya konstanta, label, tipe, dan predikat kewenangan peran. TIDAK mengimpor geokoder, mesin saringan,
 * maupun DB, sehingga komponen React boleh mengimpornya tanpa membengkakkan bundel halaman beranda (master I-18).
 * Logika ekstraksi kandidat kamus ada di `newsFeedback.ts` (hanya sisi server/tes).
 */

import type { RoleDefinition } from "@/lib/auth/roles";

/* -------------------------------------------------------------------------------------------------
 * Alasan umpan balik (spesifikasi L2 N20-3)
 * ----------------------------------------------------------------------------------------------- */

export const NEWS_FEEDBACK_REASONS = [
  "BUKAN_BENCANA_ALAM",
  "METAFORA",
  "SEREMONIAL",
  "USANG",
  "LUAR_CAKUPAN",
  "SUDAH_BENAR",
] as const;
export type NewsFeedbackReason = (typeof NEWS_FEEDBACK_REASONS)[number];

/** Lima alasan yang MENOLAK insiden; `SUDAH_BENAR` hanya mengonfirmasi bahwa saringan sudah tepat. */
export const NEWS_FEEDBACK_REJECTING_REASONS = [
  "BUKAN_BENCANA_ALAM",
  "METAFORA",
  "SEREMONIAL",
  "USANG",
  "LUAR_CAKUPAN",
] as const satisfies readonly NewsFeedbackReason[];
export type NewsFeedbackRejectingReason = (typeof NEWS_FEEDBACK_REJECTING_REASONS)[number];

export const NEWS_FEEDBACK_REASON_LABELS: Record<NewsFeedbackReason, string> = {
  BUKAN_BENCANA_ALAM: "Bukan bencana alam (kecelakaan, kriminal, kebakaran gedung, dll.)",
  METAFORA: "Kiasan atau metafora (mis. “banjir promo”, “gempa politik”)",
  SEREMONIAL: "Seremonial atau latihan (apel, simulasi, sosialisasi)",
  USANG: "Berita usang atau kilas balik, bukan kejadian terkini",
  LUAR_CAKUPAN: "Di luar cakupan pantauan (mis. bencana luar negeri)",
  SUDAH_BENAR: "Sudah benar — ini memang kejadian bencana alam",
};

export function isNewsFeedbackReason(value: unknown): value is NewsFeedbackReason {
  return typeof value === "string" && (NEWS_FEEDBACK_REASONS as readonly string[]).includes(value);
}

export function isRejectingReason(value: unknown): value is NewsFeedbackRejectingReason {
  return typeof value === "string" && (NEWS_FEEDBACK_REJECTING_REASONS as readonly string[]).includes(value);
}

/**
 * Insiden yang layak diberi umpan balik: HANYA berita media pada Mode Live. Sinyal otoritas (BMKG/USGS/BNPB/
 * PVMBG/VAAC), relawan, OSINT, dan insiden Simulasi tidak melewati saringan judul berita sehingga umpan balik ini
 * tidak berarti bagi mereka (dan tidak boleh mencemari Mode Simulasi — AGENTS.md §4.7).
 */
export function isNewsFeedbackEligible(incident: {
  mode?: string;
  sourceType?: string;
}): boolean {
  return incident.mode === "live" && incident.sourceType === "BERITA";
}

/* -------------------------------------------------------------------------------------------------
 * Kewenangan peran
 * ----------------------------------------------------------------------------------------------- */

/**
 * Siapa boleh mengirim/mencabut umpan balik: SAMA dengan yang boleh mengubah siklus hidup insiden Live
 * (izin `koordinasi:send` ∨ `posko:manage` ∨ `meal:manage`; lihat `canManageLiveLifecycleStatus`). Ditulis ulang di
 * sini agar modul tetap bebas impor DB; kesetaraannya dijaga tes (`tests/unit/n20-news-feedback.test.ts`).
 */
export function canSubmitNewsFeedback(role: Pick<RoleDefinition, "permissions">): boolean {
  return (
    role.permissions.includes("koordinasi:send") ||
    role.permissions.includes("posko:manage") ||
    role.permissions.includes("meal:manage")
  );
}

/**
 * Siapa boleh MENGESAHKAN atau MENOLAK kandidat kamus: pemegang izin `rule:ratify` (hanya `admin_pusat` dan
 * `pimpinan_pwm`; AGENTS.md §4.3). Peran lain hanya dapat MELIHAT antrean tinjauan.
 */
export function canRatifyNewsDictionary(role: Pick<RoleDefinition, "permissions">): boolean {
  return role.permissions.includes("rule:ratify");
}

/* -------------------------------------------------------------------------------------------------
 * Kandidat kamus
 * ----------------------------------------------------------------------------------------------- */

/** Status kandidat: lahir `USULAN`; hanya klik manusia berwenang yang menjadikannya `DISAHKAN`/`DITOLAK`. */
export const DICTIONARY_CANDIDATE_STATUSES = ["USULAN", "DISAHKAN", "DITOLAK"] as const;
export type DictionaryCandidateStatus = (typeof DICTIONARY_CANDIDATE_STATUSES)[number];

export const DICTIONARY_CANDIDATE_KINDS = ["non_alam", "metafora", "seremonial", "luar_cakupan"] as const;
export type DictionaryCandidateKind = (typeof DICTIONARY_CANDIDATE_KINDS)[number];

export const DICTIONARY_KIND_LABELS: Record<DictionaryCandidateKind, string> = {
  non_alam: "Bukan bencana alam",
  metafora: "Metafora / kiasan",
  seremonial: "Seremonial / latihan",
  luar_cakupan: "Luar cakupan",
};

export function isDictionaryCandidateStatus(value: unknown): value is DictionaryCandidateStatus {
  return typeof value === "string" && (DICTIONARY_CANDIDATE_STATUSES as readonly string[]).includes(value);
}

export function isDictionaryCandidateKind(value: unknown): value is DictionaryCandidateKind {
  return typeof value === "string" && (DICTIONARY_CANDIDATE_KINDS as readonly string[]).includes(value);
}

/** Satu butir umpan balik (potret judul saat dikirim, agar antrean tinjauan tetap terbaca setelah berita hilang). */
export interface NewsFeedbackEntry {
  id: string;
  incidentId: string;
  incidentTitle: string;
  hazardType: string;
  sourceName: string;
  occurredAt: string;
  reason: NewsFeedbackReason;
  reportedByRole: string;
  createdAt: string;
}

/** Banner wajib pada setiap tampilan pengesahan (AGENTS.md §4.3). */
export const DICTIONARY_RATIFICATION_NOTICE = "Pengesahan demo, bukan pengesahan resmi MDMC";

/** Kunci keputusan untuk `<DasarAturan />` pada panel pengesahan kamus. */
export const DICTIONARY_DECISION_KEY = "kamus_filter_berita";
