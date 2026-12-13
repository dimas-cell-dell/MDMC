/**
 * N21-3 — katalog klasifikasi data pribadi (UU PDP) untuk data relawan/warga/pengguna Mode Live.
 *
 * Katalog ini menjadi SUMBER TUNGGAL untuk halaman `/privasi`, retensi, ekspor/hapus data subjek, dan penjaga drift
 * (tes memindai skema `simDb` & `opsDb`: kolom bernuansa identitas yang tidak terdaftar di sini atau di
 * {@link NON_PERSONAL_NAME_COLUMNS} membuat tes gagal).
 *
 * Pernyataan "dasar pemrosesan" bersifat DRAF dan BELUM ditinjau penasihat hukum; tidak ada nomor pasal yang dikarang.
 * Data Mode Simulasi (relawan/warga fiktif dari `data/fiktif/nama.csv`) bukan data pribadi nyata dan di luar katalog.
 */
import type { RetentionEnvVar } from "./retentionPolicy";

/** Naikkan setiap kali isi kebijakan privasi berubah (dicatat pada rekam persetujuan). */
export const CURRENT_PRIVACY_POLICY_VERSION = "2026-12-draf-1";

export type PersonalDataStore = "sim" | "ops";
export type PersonalDataCategory = "identitas" | "kontak" | "kredensial" | "teks_bebas" | "pseudonim";
export type PersonalDataSubject = "relawan" | "pelapor" | "pengguna" | "penerima_notifikasi";
/** Penanganan saat masa simpan habis: `anonimkan`/`hapus` otomatis lewat `retention:run`; `manual` = atas permintaan. */
export type RetentionHandling = "anonimkan" | "hapus" | "manual";
/** Siapa yang boleh melihat nilai asli: peran berwenang (MDMC/Pimpinan wilayah-daerah), sistem saja, atau pemilik+admin. */
export type PersonalDataVisibility = "berwenang" | "internal_sistem" | "pemilik_dan_admin";

export interface PersonalDataField {
  store: PersonalDataStore;
  table: string;
  column: string;
  label: string;
  category: PersonalDataCategory;
  subject: PersonalDataSubject;
  purpose: string;
  handling: RetentionHandling;
  retentionEnv: RetentionEnvVar | null;
  visibility: PersonalDataVisibility;
}

export const PERSONAL_DATA_FIELDS: readonly PersonalDataField[] = [
  {
    store: "ops",
    table: "verification_assignments",
    column: "assignee_name",
    label: "Nama petugas konfirmasi lapangan",
    category: "identitas",
    subject: "relawan",
    purpose: "Menugaskan dan mengenali petugas ground check atas kejadian Mode Live.",
    handling: "anonimkan",
    retentionEnv: "MDIS_RETENTION_ASSIGNMENT_DAYS",
    visibility: "berwenang",
  },
  {
    store: "ops",
    table: "verification_assignments",
    column: "assignee_contact",
    label: "Kontak petugas konfirmasi lapangan",
    category: "kontak",
    subject: "relawan",
    purpose: "Menghubungi petugas ground check selama penugasan berlangsung.",
    handling: "anonimkan",
    retentionEnv: "MDIS_RETENTION_ASSIGNMENT_DAYS",
    visibility: "berwenang",
  },
  {
    store: "ops",
    table: "verification_assignments",
    column: "notes",
    label: "Catatan koordinator pada penugasan",
    category: "teks_bebas",
    subject: "relawan",
    purpose: "Menyampaikan arahan tambahan; teks bebas dapat memuat nama atau kontak sehingga diperlakukan sebagai data pribadi.",
    handling: "anonimkan",
    retentionEnv: "MDIS_RETENTION_ASSIGNMENT_DAYS",
    visibility: "berwenang",
  },
  {
    store: "ops",
    table: "live_incident_timeline",
    column: "summary",
    label: "Ringkasan linimasa (salinan lama nama petugas)",
    category: "teks_bebas",
    subject: "relawan",
    purpose:
      "Linimasa kejadian. Sejak N21-3 tidak lagi memuat nama petugas; baris lama bertipe GROUND_CHECK_* dibersihkan oleh retensi/penghapusan.",
    handling: "anonimkan",
    retentionEnv: "MDIS_RETENTION_ASSIGNMENT_DAYS",
    visibility: "berwenang",
  },
  {
    store: "ops",
    table: "live_incident_timeline",
    column: "source_name",
    label: "Sumber linimasa (salinan lama nama petugas)",
    category: "teks_bebas",
    subject: "relawan",
    purpose:
      "Sumber peristiwa linimasa. Sejak N21-3 hanya memuat nama unit; baris lama bertipe GROUND_CHECK_* dibersihkan oleh retensi/penghapusan.",
    handling: "anonimkan",
    retentionEnv: "MDIS_RETENTION_ASSIGNMENT_DAYS",
    visibility: "berwenang",
  },
  {
    store: "sim",
    table: "field_reports",
    column: "reporter_name",
    label: "Nama pelapor lapangan (laporan Live)",
    category: "identitas",
    subject: "pelapor",
    purpose: "Mengenali pelapor laporan lapangan Mode Live untuk verifikasi koordinator.",
    handling: "manual",
    retentionEnv: null,
    visibility: "berwenang",
  },
  {
    store: "ops",
    table: "users",
    column: "username",
    label: "Nama pengguna (masuk)",
    category: "identitas",
    subject: "pengguna",
    purpose: "Mengotentikasi pengguna Mode Live.",
    handling: "anonimkan",
    retentionEnv: "MDIS_RETENTION_INACTIVE_USER_DAYS",
    visibility: "pemilik_dan_admin",
  },
  {
    store: "ops",
    table: "users",
    column: "display_name",
    label: "Nama tampilan pengguna",
    category: "identitas",
    subject: "pengguna",
    purpose: "Menampilkan identitas pengguna pada antarmuka dan jejak tindakan.",
    handling: "anonimkan",
    retentionEnv: "MDIS_RETENTION_INACTIVE_USER_DAYS",
    visibility: "pemilik_dan_admin",
  },
  {
    store: "ops",
    table: "users",
    column: "password_hash",
    label: "Hash kata sandi (scrypt)",
    category: "kredensial",
    subject: "pengguna",
    purpose: "Memverifikasi kata sandi; kata sandi mentah tidak pernah disimpan dan hash tidak pernah masuk cadangan.",
    handling: "anonimkan",
    retentionEnv: "MDIS_RETENTION_INACTIVE_USER_DAYS",
    visibility: "internal_sistem",
  },
  {
    store: "ops",
    table: "consent_records",
    column: "subject_ref",
    label: "Rujukan pseudonim pemberi persetujuan notifikasi",
    category: "pseudonim",
    subject: "penerima_notifikasi",
    purpose: "Membuktikan persetujuan eksplisit sebelum notifikasi dikirim; berupa id pseudonim, bukan nomor/kontak.",
    handling: "hapus",
    retentionEnv: "MDIS_RETENTION_CONSENT_WITHDRAWN_DAYS",
    visibility: "pemilik_dan_admin",
  },
  {
    store: "ops",
    table: "live_citizen_report",
    column: "contact_info",
    label: "Kontak opsional pelapor warga",
    category: "kontak",
    subject: "pelapor",
    purpose: "Menghubungi pelapor warga untuk klarifikasi laporan hanya bila pelapor memberi kontak secara sukarela.",
    handling: "anonimkan",
    retentionEnv: "MDIS_RETENTION_FIELD_REPORT_DAYS",
    visibility: "berwenang",
  },
  {
    store: "ops",
    table: "live_citizen_report",
    column: "detail_text",
    label: "Uraian laporan warga",
    category: "teks_bebas",
    subject: "pelapor",
    purpose: "Menjelaskan kejadian yang dilaporkan; teks bebas dapat memuat nama atau kontak sehingga diperlakukan sebagai data pribadi.",
    handling: "anonimkan",
    retentionEnv: "MDIS_RETENTION_FIELD_REPORT_DAYS",
    visibility: "berwenang",
  },
  {
    store: "ops",
    table: "live_citizen_report",
    column: "device_hash",
    label: "Sidik perangkat pelapor warga (pseudonim)",
    category: "pseudonim",
    subject: "pelapor",
    purpose: "Pembatas laju dan deteksi duplikat tanpa menyimpan identitas; berupa sidik satu arah, bukan id perangkat.",
    handling: "anonimkan",
    retentionEnv: "MDIS_RETENTION_FIELD_REPORT_DAYS",
    visibility: "internal_sistem",
  },  {
    store: "ops",
    table: "notification_endpoints",
    column: "address",
    label: "Alamat kanal notifikasi (langganan Web Push / chat id Telegram / nomor WhatsApp)",
    category: "kontak",
    subject: "penerima_notifikasi",
    purpose: "Mengirim notifikasi Koordinasi kepada penerima yang telah memberi persetujuan.",
    handling: "hapus",
    retentionEnv: "MDIS_RETENTION_CONSENT_WITHDRAWN_DAYS",
    visibility: "internal_sistem",
  },
];

export function findPersonalDataField(
  store: PersonalDataStore,
  table: string,
  column: string
): PersonalDataField | undefined {
  return PERSONAL_DATA_FIELDS.find((f) => f.store === store && f.table === table && f.column === column);
}

/** Kolom yang namanya "mencurigakan" (identitas/kontak/kredensial) dan karenanya wajib diklasifikasikan atau dikecualikan. */
export const PERSONAL_DATA_SUSPECT_PATTERN =
  /(name|nama|contact|kontak|phone|telp|telepon|whatsapp|email|address|alamat|nik|reporter|assignee|username|password)/i;

export interface NonPersonalNameColumn {
  store: PersonalDataStore;
  table: string;
  column: string;
  /** Alasan kolom ini BUKAN data pribadi perorangan. */
  reason: string;
}

const REASON_ORG_UNIT = "Nama unit organisasi/lembaga (jabatan/lembaga), bukan nama perorangan.";
const REASON_FACILITY = "Nama posko/aset/fasilitas (lokasi atau barang), bukan nama perorangan.";
const REASON_REGION = "Nama wilayah administratif (kabupaten/kalurahan), bukan nama perorangan.";
const REASON_ITEM = "Nama barang/jenis bantuan dan nama posko (SIMULASI), bukan nama perorangan.";
const REASON_PUBLIC_SOURCE = "Nama penyedia data publik (model cuaca/hidrologi), bukan nama perorangan.";
const REASON_FICTIVE = "Data fiktif Mode Simulasi (data/fiktif/nama.csv), bukan orang nyata; nomor ditandai SIMULASI.";

/** Kolom bernama mirip identitas yang sebenarnya bukan data pribadi (nama wilayah/unit/aset/stasiun; data fiktif). */
export const NON_PERSONAL_NAME_COLUMNS: readonly NonPersonalNameColumn[] = [
  { store: "sim", table: "org_units", column: "name", reason: REASON_ORG_UNIT },
  { store: "sim", table: "aum_assets", column: "name", reason: REASON_FACILITY },
  { store: "sim", table: "command_posts", column: "name", reason: REASON_FACILITY },
  { store: "sim", table: "command_posts", column: "asset_name", reason: REASON_FACILITY },
  { store: "sim", table: "fictional_personnel", column: "name", reason: REASON_FICTIVE },
  { store: "sim", table: "fictional_personnel", column: "phone_fiktif", reason: REASON_FICTIVE },
  { store: "sim", table: "field_reports", column: "reporter_unit", reason: REASON_ORG_UNIT },
  { store: "sim", table: "sim_citizen_report", column: "contact_info", reason: REASON_FICTIVE },
  { store: "sim", table: "lazismu_distributions", column: "posyan_name", reason: REASON_ITEM },
  { store: "sim", table: "lazismu_distributions", column: "item_name", reason: REASON_ITEM },
  { store: "sim", table: "lazismu_donations", column: "item_name", reason: REASON_ITEM },
  { store: "sim", table: "meal_feedbacks", column: "posyan_name", reason: REASON_ITEM },
  { store: "sim", table: "meal_feedbacks", column: "reporter_label", reason: REASON_FICTIVE },
  { store: "sim", table: "volunteer_assignments", column: "posko_name", reason: REASON_FACILITY },
  {
    store: "ops",
    table: "news_feedback",
    column: "source_name",
    reason: "Nama media/sumber berita publik (organisasi), bukan nama perorangan.",
  },
  { store: "ops", table: "osint_signals", column: "kabupaten_names_json", reason: REASON_REGION },
  { store: "ops", table: "osint_signals", column: "kalurahan_names_json", reason: REASON_REGION },
  {
    store: "ops",
    table: "users",
    column: "must_change_password",
    reason: "Bendera boolean wajib ganti kata sandi; tidak memuat kata sandi maupun hash.",
  },
  { store: "ops", table: "verification_assignments", column: "region_name", reason: REASON_REGION },
  { store: "ops", table: "hydro_observations", column: "river", reason: "Nama sungai/DAS, bukan nama perorangan." },
  { store: "ops", table: "hydro_observations", column: "source_name", reason: REASON_PUBLIC_SOURCE },
];
