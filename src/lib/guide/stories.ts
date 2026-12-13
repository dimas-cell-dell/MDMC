/**
 * N23-4 - Cerita Modul: skrip DSL (mesin tur N19-4) per modul, 60-90 detik, DIPUTAR di `/bantuan`. Bukan bab tur baru.
 *
 * Skrip memakai tipe `TourOp` yang sama dengan `src/lib/tour/scripts.ts` dan dijalankan oleh `Stage` + `runOps` yang sama
 * (selector hilang => fallback dihitung; Cerita harus selesai dengan `fallbacks === 0`). Caption berupa teks statis tanpa
 * angka (aturan 5: angka hanya dari `facts.ts`). Skrip tidak mengubah keadaan dunia: hanya menyorot, menggulir, dan
 * bertanya (baca saja). Jam dunia tidak diubah.
 */
import type { RoleId } from "@/lib/auth/roles";
import type { TourOp } from "@/lib/tour/types";

export interface StoryPage {
  readonly route: string;
  readonly roleId: RoleId;
  readonly ops: readonly TourOp[];
}

export interface ModuleStory {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly pages: readonly StoryPage[];
  /** Indeks `caption` pada op merujuk ke larik ini (lintas halaman). */
  readonly captions: readonly string[];
}

export const STORY_MIN_MS = 60_000;
export const STORY_MAX_MS = 90_000;

const tid = (id: string): string => `[data-testid="${id}"]`;
const at = (id: string, label: string): TourOp => ({ op: "focus", sel: tid(id), label });
const rest = (ms: number): TourOp => ({ op: "wait", ms });
const cap = (i: number): TourOp => ({ op: "caption", cap: i });

export const MODULE_STORIES: readonly ModuleStory[] = [
  {
    id: "siaga",
    title: "Tingkat Siaga: Internal MDMC dan Status Resmi",
    summary: "Mengapa Tingkat Siaga MDMC selalu berlabel usulan dan terpisah dari status resmi pemerintah.",
    captions: [
      "Halaman Tingkat Siaga menampilkan penilaian internal MDMC per wilayah dengan warna baku Perban BMKG.",
      "Setiap lencana memuat label Internal MDMC usulan: ini bukan status resmi BMKG, PVMBG, maupun BNPB.",
      "Status resmi hanya tampil di kolom terpisah bernama Status Resmi, diisi dari feed resmi atau input manusia.",
      "Mesin tidak pernah menyalin nilai internal ke status resmi, atau sebaliknya. Pemisahan ini mutlak.",
    ],
    pages: [
      {
        route: "/siaga",
        roleId: "ketua_mdmc_diy",
        ops: [
          cap(0),
          at("siaga-badge-sleman", "Tingkat Siaga Internal MDMC per wilayah"),
          rest(16000),
          cap(1),
          at("siaga-internal-badge", "Lencana Internal MDMC (usulan), bukan status resmi"),
          rest(16000),
          cap(2),
          rest(16000),
          cap(3),
          rest(16000),
        ],
      },
    ],
  },
  {
    id: "aturan",
    title: "Aturan dan Dua Jalur Komunikasi",
    summary: "Aturan lahir sebagai usulan; Lembaga hanya berkoordinasi, instruksi hanya dari Pimpinan.",
    captions: [
      "Pustaka Aturan memuat kutipan pasal lengkap dengan dokumen sumbernya. Semua aturan baru lahir sebagai usulan.",
      "Aturan baru berlaku setelah disahkan oleh klik manusia berperan berwenang, dengan spanduk pengesahan demo dan jejak audit.",
      "Jalur kiri adalah Koordinasi MDMC: informasi, peringatan, permintaan data, dan tawaran asistensi.",
      "Jalur kanan adalah Instruksi berjenjang yang hanya diterbitkan Pimpinan Persyarikatan kepada anak langsungnya.",
      "Lembaga tidak menerbitkan instruksi. Cabang dan ranting hanya dijangkau melalui jalur Pimpinan.",
    ],
    pages: [
      {
        route: "/aturan",
        roleId: "admin_pusat",
        ops: [
          cap(0),
          at("demo-ratification-banner", "Spanduk pengesahan demo, bukan pengesahan resmi"),
          rest(13000),
          cap(1),
          rest(13000),
        ],
      },
      {
        route: "/jalur",
        roleId: "operator_pusat",
        ops: [
          cap(2),
          at("lane-koordinasi-column", "Jalur kiri: Koordinasi MDMC"),
          rest(13000),
          cap(3),
          at("lane-instruksi-column", "Jalur kanan: Instruksi Pimpinan"),
          rest(13000),
          cap(4),
          rest(13000),
        ],
      },
    ],
  },
  {
    id: "kelas-respons",
    title: "Kelas Respons C, B, dan A",
    summary: "Lencana Kelas Respons bergaya berbeda dari warna Siaga agar tidak tertukar.",
    captions: [
      "Kelas Respons menentukan tingkat penggerakan sumber daya MDMC, dari C sampai A.",
      "Lencananya memakai bingkai tebal dan huruf besar, bukan palet warna Siaga, supaya tidak pernah tertukar.",
      "Kapasitas yang berstatus unknown tidak pernah dihitung tersedia dan tidak menurunkan Kelas Respons.",
      "Eskalasi ke kelas yang lebih tinggi disahkan Pimpinan berwenang; mesin hanya memberi usulan.",
    ],
    pages: [
      {
        route: "/kelas-respons",
        roleId: "pimpinan_pwm",
        ops: [
          cap(0),
          at("kelas-respons-badge", "Lencana Kelas Respons, gaya terpisah dari warna Siaga"),
          rest(16000),
          cap(1),
          rest(16000),
          cap(2),
          rest(16000),
          cap(3),
          rest(16000),
        ],
      },
    ],
  },
  {
    id: "briefing",
    title: "Briefing Pagi dan Tanya Data",
    summary: "Ringkasan pagi yang bersumber, plus tanya jawab baca-saja dari data yang sama.",
    captions: [
      "Briefing Pagi merangkum keadaan dari sumber data yang sama dengan seluruh layar, dalam urutan penting.",
      "Setiap butir menyertakan tautan sumber. Bagian yang datanya belum ada ditahan, bukan diisi angka kosong.",
      "Tanya Data menjawab pertanyaan dengan aturan baku, hanya dari data yang ada, selalu beserta sumbernya.",
      "Bila tidak dapat dijawab, sistem berkata jujur dan memberi saran pertanyaan yang dapat dijawab.",
    ],
    pages: [
      {
        route: "/briefing",
        roleId: "ketua_mdmc_diy",
        ops: [
          cap(0),
          at("briefing-sections", "Butir briefing bersumber"),
          rest(16000),
          cap(1),
          rest(16000),
          cap(2),
          {
            op: "ask",
            sel: tid("briefing-ask-input"),
            text: "Apa Kelas Respons saat ini dan alasannya?",
            submit: tid("briefing-ask-submit"),
          },
          { op: "await", sel: tid("briefing-ask-answer"), timeoutMs: 10000 },
          at("briefing-ask-answer", "Jawaban Tanya Data beserta sumber"),
          rest(16000),
          cap(3),
          rest(16000),
        ],
      },
    ],
  },
  {
    id: "rapat",
    title: "Rapat Harian: Notulen dan Tindak Lanjut",
    summary: "Hasil rapat menjadi butir usulan yang baru berlaku setelah disahkan.",
    captions: [
      "Rapat Harian mengubah hasil rapat menjadi butir Keputusan, Tindak lanjut, dan Disposisi dengan aturan baku.",
      "Penanggung jawab ditulis sebagai jabatan, bukan nama orang. Kalimat ambigu tidak dijadikan butir dan alasannya ditampilkan.",
      "Semua butir lahir sebagai usulan dan baru berlaku setelah disahkan oleh Pimpinan PWM atau Admin Pusat.",
      "Butir yang disahkan muncul di Briefing Pagi dan SITREP bagian L. Tindak lanjut Lembaga hanya berupa Koordinasi.",
    ],
    pages: [
      {
        route: "/rapat",
        roleId: "pimpinan_pwm",
        ops: [
          cap(0),
          at("meeting-text", "Kolom teks hasil rapat"),
          rest(16000),
          cap(1),
          at("meeting-fill-sample", "Skrip contoh fiktif untuk latihan"),
          rest(16000),
          cap(2),
          at("meeting-extract", "Ekstrak butir, semua berstatus usulan"),
          rest(16000),
          cap(3),
          rest(16000),
        ],
      },
    ],
  },
  {
    id: "laporan-warga",
    title: "Laporan Warga: dari Suara dan Foto menjadi Tiket",
    summary: "Laporan belum diverifikasi; klaster hanya memicu ground check, tidak pernah konfirmasi otomatis.",
    captions: [
      "Formulir Laporan Warga terbuka untuk umum, ramah ponsel, dan tetap dapat dipakai saat luring.",
      "Warga memilih jenis kejadian, menyebut lokasi, lalu menulis atau mengucapkan uraian. Rekaman suara tidak disimpan.",
      "Persetujuan eksplisit wajib. Foto diperkecil di perangkat dan data lokasi pada foto dibuang.",
      "Setiap laporan menjadi tiket berstatus Belum diverifikasi. Laporan sejenis dari banyak perangkat membentuk klaster.",
      "Klaster memicu penugasan ground check oleh relawan setempat, tidak pernah konfirmasi otomatis.",
    ],
    pages: [
      {
        route: "/laporan-warga",
        roleId: "operator_diy",
        ops: [
          cap(0),
          at("citizen-form", "Formulir laporan warga"),
          rest(13000),
          cap(1),
          at("citizen-hazard", "Jenis kejadian"),
          rest(13000),
          cap(2),
          at("citizen-consent", "Persetujuan eksplisit wajib"),
          rest(13000),
          cap(3),
          at("citizen-list-section", "Tiket dan klaster, Belum diverifikasi"),
          rest(13000),
          cap(4),
          rest(13000),
        ],
      },
    ],
  },
  {
    id: "sitrep",
    title: "SITREP: Satu Dunia, Satu Angka",
    summary: "Angka SITREP selalu sama dengan angka di layar karena satu sumber fakta.",
    captions: [
      "SITREP berformat MDMC disusun dari fungsi fakta terpusat yang sama dengan layar dan Tur.",
      "Jiwa terdampak dan pengungsi pada laporan ini sama persis dengan angka pada layar estimasi dampak.",
      "Placeholder tanpa data tidak pernah tampil sebagai nol atau kosong; barisnya ditahan sampai fakta tersedia.",
      "Versi WhatsApp dan dokumen resmi memakai angka yang sama, berwatermark draf sampai disetujui.",
    ],
    pages: [
      {
        route: "/sitrep",
        roleId: "ketua_mdmc_diy",
        ops: [
          cap(0),
          at("sitrep-metric-affected", "Jiwa terdampak, sama dengan layar"),
          rest(16000),
          cap(1),
          at("sitrep-metric-displaced", "Pengungsi, sama dengan layar"),
          rest(16000),
          cap(2),
          rest(16000),
          cap(3),
          rest(16000),
        ],
      },
    ],
  },
];

export const STORY_IDS: readonly string[] = MODULE_STORIES.map((s) => s.id);

export function storyById(id: string): ModuleStory | undefined {
  return MODULE_STORIES.find((s) => s.id === id);
}

/** Total jeda `wait` virtual (ms): durasi cerita pada laju 1x. */
export function storyDurationMs(story: ModuleStory): number {
  let total = 0;
  for (const page of story.pages) for (const op of page.ops) if (op.op === "wait") total += op.ms;
  return total;
}

/** Seluruh selector `data-testid` yang dipakai skrip (untuk tes statis keberadaan elemen). */
export function storyTestIds(story: ModuleStory): string[] {
  const ids = new Set<string>();
  const grab = (sel: string | undefined) => {
    const m = sel ? /^\[data-testid="([^"]+)"\]$/.exec(sel) : null;
    if (m) ids.add(m[1]);
  };
  for (const page of story.pages) {
    for (const op of page.ops) {
      if ("sel" in op) grab(op.sel);
      if (op.op === "ask") grab(op.submit);
    }
  }
  return [...ids];
}
