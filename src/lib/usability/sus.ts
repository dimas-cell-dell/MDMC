/**
 * N22-4 - instrumen uji pengguna: 10 butir SUS (System Usability Scale) berbahasa Indonesia, rumus standar SUS 0-100,
 * skrip tugas, dan validasi kiriman ANONIM (tanpa nama/kontak; kolom asing dibuang).
 */
export const SUS_ITEMS: readonly string[] = [
  "Saya pikir saya akan sering menggunakan sistem ini.",
  "Saya merasa sistem ini terlalu rumit tanpa perlu.",
  "Saya merasa sistem ini mudah digunakan.",
  "Saya merasa perlu bantuan orang teknis untuk dapat menggunakan sistem ini.",
  "Saya merasa fungsi-fungsi pada sistem ini terpadu dengan baik.",
  "Saya merasa ada terlalu banyak ketidakkonsistenan pada sistem ini.",
  "Saya membayangkan kebanyakan orang akan cepat belajar menggunakan sistem ini.",
  "Saya merasa sistem ini sangat merepotkan untuk digunakan.",
  "Saya merasa sangat percaya diri menggunakan sistem ini.",
  "Saya perlu belajar banyak hal sebelum dapat menggunakan sistem ini.",
];

export interface UsabilityTask {
  id: string;
  title: string;
  instruction: string;
}

export const USABILITY_TASKS: readonly UsabilityTask[] = [
  { id: "t1_cari_banjir", title: "Temukan insiden banjir terbaru", instruction: "Buka Direktori Kejadian atau Peta Radar dan temukan insiden banjir paling baru, lalu sebutkan lokasinya." },
  { id: "t2_tandai_berita", title: "Tandai berita bukan bencana alam", instruction: "Di Mode Live, temukan sebuah berita yang bukan bencana alam dan tandai sebagai bukan bencana (butuh masuk dengan akun uji)." },
  { id: "t3_surat_tugas_qrd", title: "Buat draf Surat Tugas QRD", instruction: "Buka halaman QRD dan buat draf Surat Tugas untuk satu pengiriman bantuan." },
  { id: "t4_perbarui_kapasitas", title: "Perbarui kapasitas unit", instruction: "Buka Sumber Daya Unit dan perbarui jumlah satu jenis sumber daya milik unit Anda." },
  { id: "t5_cari_arsip", title: "Cari arsip pascabencana", instruction: "Buka Arsip Pascabencana dan cari satu insiden dengan kolom pencarian." },
];
export const USABILITY_GROUPS = ["pengurus", "relawan", "lainnya", "tidak_disebut"] as const;
export type UsabilityGroup = (typeof USABILITY_GROUPS)[number];
export const MAX_TASK_SECONDS = 3600;

/**
 * Skor SUS standar: butir ganjil (1,3,5,7,9) = jawaban - 1; butir genap (2,4,6,8,10) = 5 - jawaban; jumlah x 2,5.
 * Hasil 0-100 (kelipatan 2,5). Semua netral (3) = 50; semua ideal = 100.
 */
export function scoreSus(answers: readonly number[]): number {
  if (answers.length !== SUS_ITEMS.length) throw new Error(`SUS memerlukan ${SUS_ITEMS.length} jawaban.`);
  let sum = 0;
  answers.forEach((answer, index) => {
    if (!Number.isInteger(answer) || answer < 1 || answer > 5) throw new Error("Jawaban SUS harus bilangan bulat 1-5.");
    sum += index % 2 === 0 ? answer - 1 : 5 - answer;
  });
  return sum * 2.5;
}

export interface TaskResult {
  taskId: string;
  seconds: number;
  success: boolean;
}

export interface UsabilitySubmission {
  group: UsabilityGroup;
  answers: number[];
  tasks: TaskResult[];
}

export type ParsedSubmission = { ok: true; value: UsabilitySubmission } | { ok: false; error: string };

/** Hanya `consent`, `group`, `answers`, `tasks` yang dibaca; bidang lain (nama, email, telepon) diabaikan. */
export function parseSubmission(input: unknown): ParsedSubmission {
  const raw = (input ?? {}) as Record<string, unknown>;
  if (raw.consent !== true) return { ok: false, error: "Persetujuan partisipasi wajib dicentang." };
  const group = raw.group;
  if (typeof group !== "string" || !(USABILITY_GROUPS as readonly string[]).includes(group)) {
    return { ok: false, error: "Kelompok partisipan tidak sah." };
  }
  if (!Array.isArray(raw.answers) || raw.answers.length !== SUS_ITEMS.length || raw.answers.some((a) => !Number.isInteger(a) || a < 1 || a > 5)) {
    return { ok: false, error: "Jawab seluruh 10 butir SUS dengan angka 1-5." };
  }
  if (!Array.isArray(raw.tasks) || raw.tasks.length > USABILITY_TASKS.length) return { ok: false, error: "Data tugas tidak sah." };
  const known = new Set(USABILITY_TASKS.map((t) => t.id));
  const seen = new Set<string>();
  const tasks: TaskResult[] = [];
  for (const item of raw.tasks as Array<Record<string, unknown>>) {
    const taskId = typeof item?.taskId === "string" ? item.taskId : "";
    const seconds = item?.seconds;
    if (!known.has(taskId) || seen.has(taskId)) return { ok: false, error: "Tugas tidak dikenal atau ganda." };
    if (typeof seconds !== "number" || !Number.isInteger(seconds) || seconds < 0 || seconds > MAX_TASK_SECONDS) {
      return { ok: false, error: `Waktu tugas harus bilangan bulat detik 0-${MAX_TASK_SECONDS}.` };
    }
    if (typeof item.success !== "boolean") return { ok: false, error: "Keberhasilan tugas harus benar/salah." };
    seen.add(taskId);
    tasks.push({ taskId, seconds, success: item.success });
  }
  return { ok: true, value: { group: group as UsabilityGroup, answers: raw.answers as number[], tasks } };
}