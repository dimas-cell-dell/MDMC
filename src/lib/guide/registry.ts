/**
 * N23-4 - Pemandu Modul: registri perintah untuk Palet Perintah (Ctrl+K). Murni (tanpa React/DOM).
 *
 * Setiap perintah membuka rute MDIS asli. Perintah aksi cepat yang berkaitan dengan wewenang peran memuat `requires`
 * (izin yang sama dengan guard peran N21-2): peran tanpa izin itu TIDAK melihat perintahnya (bukan sekadar dimatikan).
 * Perintah tidak pernah mengeksekusi aksi tulis; hanya membuka halaman tempat aksi itu dilakukan dengan guard aslinya.
 */
import type { Permission } from "@/lib/auth/roles";

export type GuideCommandKind = "rute" | "aksi";

export interface GuideCommand {
  readonly id: string;
  readonly kind: GuideCommandKind;
  readonly label: string;
  readonly path: string;
  readonly keywords: readonly string[];
  readonly requires?: Permission;
}

const route = (id: string, label: string, path: string, keywords: readonly string[]): GuideCommand => ({ id, kind: "rute", label, path, keywords });
const action = (id: string, label: string, path: string, keywords: readonly string[], requires?: Permission): GuideCommand =>
  requires ? { id, kind: "aksi", label, path, keywords, requires } : { id, kind: "aksi", label, path, keywords };

export const GUIDE_COMMANDS: readonly GuideCommand[] = [
  // Aksi cepat
  action("aksi-radar", "Buka Peta Radar", "/", ["peta", "radar", "beranda", "insiden", "cuaca"]),
  action("aksi-laporan-lapangan", "Buat Laporan Lapangan", "/field", ["laporan", "lapangan", "relawan", "luring", "buat"], "field:report"),
  action("aksi-ekspor-sitrep", "Ekspor SITREP", "/sitrep", ["ekspor", "sitrep", "laporan situasi", "wa", "unduh"]),
  action("aksi-setujui-sitrep", "Setujui SITREP", "/sitrep", ["setujui", "sitrep", "approve"], "sitrep:approve"),
  action("aksi-koordinasi", "Kirim Koordinasi", "/jalur", ["koordinasi", "kirim", "jalur", "informasi", "peringatan"], "koordinasi:send"),
  action("aksi-instruksi", "Terbitkan Instruksi (Pimpinan)", "/jalur", ["instruksi", "pimpinan", "terbitkan", "jalur"], "instruksi:issue"),
  action("aksi-sahkan-aturan", "Sahkan Aturan (demo)", "/aturan", ["sahkan", "aturan", "disahkan", "usulan", "ratifikasi"], "rule:ratify"),
  action("aksi-qrd", "Kirim Quick Response Dispatch", "/qrd", ["qrd", "dispatch", "kirim", "tanggap cepat"], "qrd:dispatch"),
  action("aksi-asesmen", "Isi Formulir Asesmen", "/asesmen", ["asesmen", "formulir", "isi", "kaji cepat"], "asesmen:submit"),
  action("aksi-lazismu", "Kelola Lazismu", "/lazismu", ["lazismu", "donasi", "kelola"], "lazismu:manage"),
  action("aksi-meal", "Kelola MEAL & Hoaks", "/meal", ["meal", "hoaks", "klarifikasi", "kelola"], "meal:manage"),
  action("aksi-posko", "Kelola Posko", "/posko", ["posko", "poskor", "posyan", "kelola"], "posko:manage"),
  action("aksi-briefing", "Dengarkan Briefing Pagi", "/briefing", ["briefing", "dengarkan", "pagi", "ketua"]),
  action("aksi-tanya-data", "Tanya Data (di Briefing)", "/briefing", ["tanya", "data", "pertanyaan", "briefing"]),
  action("aksi-rapat", "Ubah Hasil Rapat menjadi Notulen", "/rapat", ["rapat", "notulen", "tindak lanjut", "dikte"]),
  action("aksi-laporan-warga", "Kirim Laporan Warga", "/laporan-warga", ["warga", "laporan", "foto", "suara", "tiket"]),
  action("aksi-cerita-modul", "Putar Cerita Modul", "/bantuan#cerita", ["cerita", "modul", "pemandu", "bantuan"]),
  action("aksi-misi", "Lihat Misi Terpandu", "/bantuan#misi", ["misi", "terpandu", "panduan", "bantuan"]),
  // Rute
  route("rute-beranda", "Beranda: Peta Radar & Mode", "/", ["beranda", "home", "peta", "radar"]),
  route("rute-tur", "Tur 20 Bab", "/tur", ["tur", "bab", "demo", "presentasi"]),
  route("rute-siaga", "Tingkat Siaga", "/siaga", ["siaga", "waspada", "awas", "bmkg", "internal"]),
  route("rute-aturan", "Pustaka Aturan", "/aturan", ["aturan", "pustaka", "pasal", "sk pp"]),
  route("rute-jalur", "Dua Jalur Komunikasi", "/jalur", ["jalur", "koordinasi", "instruksi", "lapor naik"]),
  route("rute-field", "Laporan Lapangan Luring", "/field", ["field", "lapangan", "luring"]),
  route("rute-asesmen", "Formulir Asesmen I-X", "/asesmen", ["asesmen", "formulir"]),
  route("rute-dampak", "Estimasi Dampak & Model Bahaya", "/dampak", ["dampak", "terdampak", "pengungsi", "model"]),
  route("rute-kebutuhan", "Mesin Kebutuhan", "/kebutuhan", ["kebutuhan", "logistik", "sphere"]),
  route("rute-kelas-respons", "Kelas Respons & What-If", "/kelas-respons", ["kelas", "respons", "what-if", "eskalasi"]),
  route("rute-qrd", "Quick Response Dispatch & Radio", "/qrd", ["qrd", "dispatch", "radio"]),
  route("rute-posko", "Posko, Posyan, & Relawan", "/posko", ["posko", "posyan", "relawan", "draf", "docx"]),
  route("rute-lazismu", "Lazismu & Laporan Publik", "/lazismu", ["lazismu", "donasi", "publik"]),
  route("rute-meal", "MEAL & Klarifikasi Hoaks", "/meal", ["meal", "hoaks", "umpan balik", "fikih"]),
  route("rute-sitrep", "SITREP A-L & Versi WA", "/sitrep", ["sitrep", "laporan situasi", "wa"]),
  route("rute-kesiapan", "Kesiapan Pilot", "/kesiapan-pilot", ["kesiapan", "pilot", "pdm", "pwm"]),
  route("rute-kejadian", "Direktori Kejadian", "/kejadian", ["kejadian", "direktori", "bencana", "insiden"]),
  route("rute-gunung-api", "Direktori Gunung Api", "/gunung-api", ["gunung api", "merapi", "vaac", "abu"]),
  route("rute-sumber-data", "Kesehatan Sumber Data", "/sumber-data", ["sumber", "data", "kesehatan", "mati"]),
  route("rute-privasi", "Privasi & Pelindungan Data", "/privasi", ["privasi", "data pribadi", "persetujuan", "retensi"]),
  route("rute-notifikasi", "Notifikasi Relawan", "/notifikasi", ["notifikasi", "pesan", "kanal"]),
  route("rute-sumber-daya", "Sumber Daya Unit", "/sumber-daya", ["sumber daya", "kapasitas", "unit"]),
  route("rute-arsip", "Arsip Pascabencana", "/arsip", ["arsip", "pascabencana", "aar", "evaluasi"]),
  route("rute-latihan", "Mode Latihan", "/latihan", ["latihan", "tabletop", "inject"]),
  route("rute-uji-pengguna", "Uji Pengguna", "/uji-pengguna", ["uji", "pengguna", "sus", "survei"]),
  route("rute-briefing", "Briefing Pagi & Tanya Data", "/briefing", ["briefing", "pagi", "tanya data"]),
  route("rute-rapat", "Rapat Harian", "/rapat", ["rapat", "notulen", "tindak lanjut"]),
  route("rute-laporan-warga", "Laporan Warga", "/laporan-warga", ["warga", "laporan", "klaster", "tiket"]),
  route("rute-bantuan", "Bantuan: Misi & Cerita Modul", "/bantuan", ["bantuan", "misi", "cerita", "pemandu", "panduan"]),
  route("rute-masuk", "Masuk (Mode Live)", "/masuk", ["masuk", "login", "akun"]),
];

export const GUIDE_COMMAND_IDS: readonly string[] = GUIDE_COMMANDS.map((c) => c.id);
