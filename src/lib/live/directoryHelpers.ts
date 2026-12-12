import type { PvmbgVolcanoEntry } from "@/lib/constants/volcanoes";
import type {
  LiveSourceHealthStatus,
  LiveSourceStatusEntry,
} from "@/lib/live/singleFlight";
import {
  HAZARD_LABELS_ID,
  formatIncidentTimeShort,
  isUnverifiedTier3,
} from "@/lib/radar/commandHelpers";
import type {
  HazardType,
  IncidentRecord,
  LifecycleStatus,
  TrustTier,
} from "@/lib/types/incident";

/**
 * Daftar 38 Provinsi Indonesia (client-safe, tanpa impor modul Node/geocoder besar).
 */
export const DIRECTORY_38_PROVINCES: readonly string[] = [
  "Aceh",
  "Sumatra Utara",
  "Sumatra Barat",
  "Riau",
  "Kepulauan Riau",
  "Jambi",
  "Bengkulu",
  "Sumatra Selatan",
  "Kepulauan Bangka Belitung",
  "Lampung",
  "Banten",
  "DKI Jakarta",
  "Jawa Barat",
  "Jawa Tengah",
  "Daerah Istimewa Yogyakarta",
  "Jawa Timur",
  "Bali",
  "Nusa Tenggara Barat",
  "Nusa Tenggara Timur",
  "Kalimantan Barat",
  "Kalimantan Tengah",
  "Kalimantan Selatan",
  "Kalimantan Timur",
  "Kalimantan Utara",
  "Sulawesi Utara",
  "Gorontalo",
  "Sulawesi Tengah",
  "Sulawesi Barat",
  "Sulawesi Selatan",
  "Sulawesi Tenggara",
  "Maluku",
  "Maluku Utara",
  "Papua",
  "Papua Barat",
  "Papua Selatan",
  "Papua Tengah",
  "Papua Pegunungan",
  "Papua Barat Daya",
] as const;

export const DIRECTORY_12_HAZARDS: readonly HazardType[] = [
  "banjir",
  "banjir_bandang",
  "lahar_dingin",
  "longsor",
  "gempa",
  "tsunami",
  "likuifaksi",
  "erupsi",
  "cuaca_ekstrem",
  "gelombang_ekstrem",
  "kekeringan",
  "karhutla",
] as const;

export type DirectoryGroundCheckFilter =
  | "ALL"
  | "NEEDS_CHECK"
  | "ASSIGNED"
  | "CONFIRMED"
  | "SAFE";

export type DirectorySortKey = "latest" | "impact" | "severity";

export interface IncidentDirectoryFilters {
  query: string;
  province: string;
  hazard: "ALL" | HazardType;
  trustTier: "ALL" | TrustTier;
  lifecycle: "ALL" | LifecycleStatus;
  groundCheck: DirectoryGroundCheckFilter;
  sortBy: DirectorySortKey;
}

export interface DirectoryKpiSummary {
  activeCount: number;
  awasSiagaCount: number;
  awaitingGroundCheckCount: number;
  confirmedCount: number;
}

export function normalizeProvinceNameForFilter(raw?: string | null): string {
  return (raw ?? "")
    .toLowerCase()
    .replace(/\bd\.?\s*i\.?\s*yogyakarta\b/g, "daerah istimewa yogyakarta")
    .replace(/\bdiy\b/g, "daerah istimewa yogyakarta")
    .replace(/\bsumatera\b/g, "sumatra")
    .replace(/\bkep\.\s*/g, "kepulauan ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveDirectoryGroundCheckBucket(
  inc: IncidentRecord
): Exclude<DirectoryGroundCheckFilter, "ALL"> {
  if (inc.confirmationState === "CONFIRMED_SAFE") {
    return "SAFE";
  }
  if (
    inc.confirmationState === "ASSIGNED" ||
    inc.confirmationState === "IN_PROGRESS"
  ) {
    return "ASSIGNED";
  }
  if (
    inc.confirmationState === "UNCONFIRMED_EARLY_WARNING" ||
    (inc.capMeta?.isNowcast && !inc.confirmationState) ||
    inc.lifecycleStatus === "PERLU_VERIFIKASI" ||
    isUnverifiedTier3(inc)
  ) {
    return "NEEDS_CHECK";
  }
  if (
    inc.confirmationState === "CONFIRMED_BY_VOLUNTEER" ||
    inc.confirmationState === "CONFIRMED_BY_NEWS" ||
    inc.trustTier === "TIER_1_OTORITAS" ||
    inc.trustTier === "TIER_2_TERKONFIRMASI"
  ) {
    return "CONFIRMED";
  }
  return "NEEDS_CHECK";
}

export function computeDirectoryKpis(
  incidents: readonly IncidentRecord[]
): DirectoryKpiSummary {
  let activeCount = 0;
  let awasSiagaCount = 0;
  let awaitingGroundCheckCount = 0;
  let confirmedCount = 0;

  for (const inc of incidents) {
    const lifecycle = inc.lifecycleStatus ?? "AKTIF_TERKONFIRMASI";
    const unverified = isUnverifiedTier3(inc);
    const gcBucket = resolveDirectoryGroundCheckBucket(inc);

    if (lifecycle === "AKTIF_TERKONFIRMASI") {
      activeCount += 1;
    }

    // Lencana Awas / Siaga hanya dihitung pada kejadian aktif/pemantauan yang terverifikasi (bukan Tier 3 mentah)
    if (
      !unverified &&
      (lifecycle === "AKTIF_TERKONFIRMASI" ||
        lifecycle === "PEMANTAUAN_LANJUTAN") &&
      (inc.severity === "awas" || inc.severity === "siaga")
    ) {
      awasSiagaCount += 1;
    }

    if (
      lifecycle !== "SELESAI_ARSIP" &&
      (gcBucket === "NEEDS_CHECK" || gcBucket === "ASSIGNED")
    ) {
      awaitingGroundCheckCount += 1;
    }

    if (lifecycle !== "SELESAI_ARSIP" && gcBucket === "CONFIRMED") {
      confirmedCount += 1;
    }
  }

  return {
    activeCount,
    awasSiagaCount,
    awaitingGroundCheckCount,
    confirmedCount,
  };
}

const SEVERITY_RANK: Record<"waspada" | "siaga" | "awas", number> = {
  waspada: 1,
  siaga: 2,
  awas: 3,
};

export function filterAndSortDirectoryIncidents(
  incidents: readonly IncidentRecord[],
  filters: IncidentDirectoryFilters
): IncidentRecord[] {
  const q = filters.query.trim().toLowerCase();
  const targetProvinceNorm =
    filters.province && filters.province !== "ALL"
      ? normalizeProvinceNameForFilter(filters.province)
      : "";

  const filtered = incidents.filter((inc) => {
    if (q) {
      const haystack = [
        inc.title,
        inc.provinceName ?? "",
        inc.localMention ?? "",
        inc.sourceName,
        inc.officialStatus ?? "",
        inc.summary,
        HAZARD_LABELS_ID[inc.hazard] ?? inc.hazard,
        ...inc.kabupatenNames,
        ...inc.kalurahanNames,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    if (targetProvinceNorm) {
      const incProvNorm = normalizeProvinceNameForFilter(inc.provinceName);
      if (incProvNorm !== targetProvinceNorm) return false;
    }

    if (filters.hazard !== "ALL" && inc.hazard !== filters.hazard) {
      return false;
    }

    if (
      filters.trustTier !== "ALL" &&
      (inc.trustTier ?? "TIER_3_PERLU_VERIFIKASI") !== filters.trustTier
    ) {
      return false;
    }

    if (
      filters.lifecycle !== "ALL" &&
      (inc.lifecycleStatus ?? "AKTIF_TERKONFIRMASI") !== filters.lifecycle
    ) {
      return false;
    }

    if (filters.groundCheck !== "ALL") {
      const bucket = resolveDirectoryGroundCheckBucket(inc);
      if (filters.groundCheck === "NEEDS_CHECK") {
        if (bucket !== "NEEDS_CHECK" && bucket !== "ASSIGNED") return false;
      } else if (bucket !== filters.groundCheck) {
        return false;
      }
    }

    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    const tA = Date.parse(a.occurredAt) || 0;
    const tB = Date.parse(b.occurredAt) || 0;

    if (filters.sortBy === "impact") {
      const impA =
        (isUnverifiedTier3(a) ? 0 : a.affected) + (a.submergedHouses ?? 0);
      const impB =
        (isUnverifiedTier3(b) ? 0 : b.affected) + (b.submergedHouses ?? 0);
      if (impB !== impA) return impB - impA;
      return tB - tA;
    }

    if (filters.sortBy === "severity") {
      const sevA = isUnverifiedTier3(a) ? 0 : SEVERITY_RANK[a.severity];
      const sevB = isUnverifiedTier3(b) ? 0 : SEVERITY_RANK[b.severity];
      if (sevB !== sevA) return sevB - sevA;
      return tB - tA;
    }

    return tB - tA;
  });

  return sorted;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
}

export function paginateItems<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number
): PaginatedResult<T> {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const page = Math.min(Math.max(1, Math.floor(requestedPage)), totalPages);
  const startIndex = (page - 1) * safePageSize;
  const endIndex = Math.min(startIndex + safePageSize, totalItems);
  return {
    items: items.slice(startIndex, endIndex),
    page,
    pageSize: safePageSize,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Menghasilkan CSV RFC-4180 dari daftar insiden direktori.
 * Mematuhi pemisahan tegas Status Resmi Pemerintah vs Tingkat Siaga Internal MDMC (usulan)
 * dan Anti-Bug #1 (memisahkan Rumah Terendam, Rumah Rusak, & Tinggi Air cm).
 */
export function buildIncidentsCsv(incidents: readonly IncidentRecord[]): string {
  const headers = [
    "ID",
    "Waktu Kejadian (WIB)",
    "Judul Kejadian",
    "Jenis Bahaya",
    "Provinsi",
    "Kabupaten/Kota",
    "Trust Tier",
    "Siklus Hidup",
    "Status Ground Check",
    "Status Resmi Pemerintah",
    "Tingkat Siaga Internal MDMC (usulan)",
    "Estimasi Terdampak (Jiwa)",
    "Estimasi Pengungsi (Jiwa)",
    "Rumah Terendam",
    "Rumah Rusak",
    "Tinggi Air (cm)",
    "Sumber Utama",
    "Tautan Sumber",
  ];

  const rows = incidents.map((inc) => {
    const unverified = isUnverifiedTier3(inc);
    const internalLevel = unverified
      ? "Belum diverifikasi (Tier 3)"
      : `${inc.severity.toUpperCase()} — Internal MDMC (usulan)`;
    const official =
      inc.officialStatus?.trim() || "Kosong (belum ada penetapan resmi)";
    const gcState = inc.confirmationState ?? resolveDirectoryGroundCheckBucket(inc);

    return [
      inc.id,
      formatIncidentTimeShort(inc.occurredAt),
      inc.title,
      HAZARD_LABELS_ID[inc.hazard] ?? inc.hazard,
      inc.provinceName ?? "Indonesia (Nasional)",
      inc.kabupatenNames.join("; "),
      inc.trustTier ?? "TIER_3_PERLU_VERIFIKASI",
      inc.lifecycleStatus ?? "AKTIF_TERKONFIRMASI",
      gcState,
      official,
      internalLevel,
      unverified ? 0 : inc.affected,
      unverified ? 0 : inc.displaced,
      typeof inc.submergedHouses === "number" ? inc.submergedHouses : "",
      typeof inc.damagedHouses === "number" ? inc.damagedHouses : "",
      typeof inc.waterLevelCm === "number" ? inc.waterLevelCm : "",
      inc.sourceName,
      inc.sourceUrl ?? "",
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  return [headers.map(escapeCsvCell).join(","), ...rows].join("\r\n");
}

// ============================================================================
// Panduan Evakuasi, Hotline Darurat, & Checklist Tas Siaga 72 Jam (/kejadian/[id])
// ============================================================================

export interface EmergencyHotlineItem {
  number: string;
  href: string;
  label: string;
  agency: string;
  note: string;
}

export const EMERGENCY_HOTLINES: readonly EmergencyHotlineItem[] = [
  {
    number: "112",
    href: "tel:112",
    label: "Panggilan Darurat 112",
    agency: "Layanan Darurat Nasional Bebas Pulsa",
    note: "Polisi, Ambulans, Damkar, & Kedaruratan Terpadu",
  },
  {
    number: "115",
    href: "tel:115",
    label: "BASARNAS 115",
    agency: "Badan Nasional Pencarian dan Pertolongan",
    note: "Evakuasi banjir, runtuhan bangunan, & penyelamatan SAR",
  },
  {
    number: "117",
    href: "tel:117",
    label: "BNPB 117",
    agency: "Call Center Penanggulangan Bencana Nasional",
    note: "Laporan kebencanaan & koordinasi BPBD setempat",
  },
  {
    number: "119",
    href: "tel:119",
    label: "Medis Darurat 119",
    agency: "Public Safety Center (PSC) Kemenkes RI",
    note: "Bantuan ambulans & penanganan medis gawat darurat",
  },
] as const;

export interface TasSiagaItem {
  key: string;
  label: string;
  detail: string;
}

export const TAS_SIAGA_72H_ITEMS: readonly TasSiagaItem[] = [
  {
    key: "air_minum",
    label: "Air minum bersih (min. 3 liter/orang/hari)",
    detail: "Sesuai standar kebutuhan dasar darurat 72 jam pertama",
  },
  {
    key: "makanan_siap",
    label: "Makanan tahan lama / siap saji 3 hari",
    detail: "Biskuit energi, kurma, makanan kaleng + pembuka",
  },
  {
    key: "p3k_obat",
    label: "Kotak P3K & obat pribadi (lansia/kronis)",
    detail: "Antiseptik, perban, oralit, obat rutin, resep dokter",
  },
  {
    key: "dokumen_penting",
    label: "Dokumen penting dalam plastik kedap air",
    detail: "KTP, KK, BPJS, buku nikah, ijazah, uang tunai secukupnya",
  },
  {
    key: "masker_peluit",
    label: "Masker N95/KN95 & peluit darurat",
    detail: "Perlindungan abu vulkanik/asap karhutla & penanda lokasi SAR",
  },
  {
    key: "senter_radio",
    label: "Senter LED, powerbank penuh, & radio baterai",
    detail: "Tetap terhubung saat listrik & jaringan seluler padam",
  },
  {
    key: "pakaian_selimut",
    label: "Pakaian ganti, jas hujan, & selimut darurat",
    detail: "Prioritaskan perlengkapan balita, ibu hamil, & lansia",
  },
  {
    key: "kontak_keluarga",
    label: "Kartu kontak darurat keluarga & titik kumpul",
    detail: "Tulis nomor keluarga & jalur evakuasi desa/Posyan MDMC",
  },
] as const;

export interface HazardEvacuationGuide {
  hazard: HazardType;
  title: string;
  summary: string;
  steps: readonly string[];
  mdmcNote: string;
}

const EVACUATION_GUIDES: Record<HazardType, HazardEvacuationGuide> = {
  banjir: {
    hazard: "banjir",
    title: "Panduan Evakuasi Banjir",
    summary: "Utamakan keselamatan jiwa, matikan listrik, dan bergerak menuju dataran lebih tinggi.",
    steps: [
      "Matikan aliran listrik dari MCB utama serta cabut regulator gas sebelum meninggalkan rumah.",
      "Ambil Tas Siaga 72 Jam dan evakuasi lebih awal kelompok rentan (lansia, balita, ibu hamil, disabilitas).",
      "Jangan berjalan atau menerobos arus banjir setinggi lutut maupun jembatan yang terendam.",
      "Pantau debit sungai hulu & arahan BPBD / Posyan MDMC terdekat.",
    ],
    mdmcNote: "Koordinasikan perahu penyelamat, layanan dapur umum, dan logistik air bersih melalui Poskor MDMC.",
  },
  banjir_bandang: {
    hazard: "banjir_bandang",
    title: "Panduan Evakuasi Banjir Bandang",
    summary: "Banjir bandang datang sangat cepat membawa lumpur dan kayu — evakuasi tegak lurus menjauhi alur sungai.",
    steps: [
      "Segera menjauh dari bantaran sungai dan lembah begitu terdengar gemuruh, air berubah keruh pekat, atau hujan deras di hulu.",
      "Bergerak cepat ke tempat tinggi secara tegak lurus dari arah aliran sungai, jangan menunggu air surut.",
      "Hindari melintasi jembatan sempit atau jalan yang tertutup material lumpur dan potongan kayu.",
      "Laporkan warga terjebak atau akses terputus melalui layanan darurat 115 / Posko TRC MDMC.",
    ],
    mdmcNote: "Siagakan tim SAR Air & alat berat pembersih material kayu/lumpur pada akses jalur utama.",
  },
  lahar_dingin: {
    hazard: "lahar_dingin",
    title: "Panduan Evakuasi Banjir Lahar Dingin",
    summary: "Hujan deras di puncak gunung api dapat memicu aliran lahar hujan bercampur batu dan pasir berkecepatan tinggi.",
    steps: [
      "Segera hentikan seluruh aktivitas di badan dan sempadan sungai berhulu puncak (penambangan, penyeberangan, wisata).",
      "Evakuasi ke dataran tinggi minimal 300–500 meter dari bibir tanggul sungai koridor lahar.",
      "Waspadai getaran tanah dan suara gemuruh dari arah hulu meski di hilir tidak sedang turun hujan.",
      "Ikuti status resmi PVMBG/BPPTKG serta rute evakuasi kalurahan.",
    ],
    mdmcNote: "Aktifkan pos pantau hulu–hilir dan siagakan evakuasi kelompok rentan di luar zona bahaya sungai.",
  },
  longsor: {
    hazard: "longsor",
    title: "Panduan Evakuasi Tanah Longsor",
    summary: "Waspadai retakan tanah, pohon miring, atau mata air keruh tiba-tiba di lereng curam saat hujan lebat.",
    steps: [
      "Segera tinggalkan rumah di kaki atau tepi tebing saat hujan deras berlangsung > 2 jam atau muncul retakan baru.",
      "Bergerak menyamping keluar dari jalur luncuran lereng menuju tanah lapang stabil.",
      "Waspadai longsor susulan — jangan langsung kembali mengambil barang di area timbunan.",
      "Jauhi tiang listrik, pohon besar, dan saluran air yang tersumbat material tanah.",
    ],
    mdmcNote: "Utamakan pencarian korban tertimbun bersama BASARNAS 115 dan pengamanan akses evakuasi.",
  },
  gempa: {
    hazard: "gempa",
    title: "Panduan Keselamatan Gempa Bumi",
    summary: "Lindungi kepala saat guncangan (Drop, Cover, Hold On) lalu keluar tenang ke ruang terbuka.",
    steps: [
      "Saat guncangan: MERUNDUK, BERLINDUNG di bawah meja kokoh/sisi kolom struktural, dan BERPEGANGAN menjauh dari kaca/lemari.",
      "Setelah guncangan reda: keluar teratur melalui tangga darurat menuju titik kumpul lapang, jangan gunakan lift.",
      "Periksa potensi kebocoran gas, korsleting listrik, dan kerusakan struktur sebelum masuk kembali.",
      "Waspadai gempa susulan serta pantau info resmi BMKG TEWS (potensi tsunami bila berada di pesisir).",
    ],
    mdmcNote: "Aktifkan triase medis RS PKU/AUM, hunian darurat, serta pengecekan struktur fasilitas umum.",
  },
  tsunami: {
    hazard: "tsunami",
    title: "Panduan Evakuasi Tsunami (20–20–20)",
    summary: "Gempa kuat atau lama di pesisir adalah peringatan alami pertama — segera menuju dataran tinggi.",
    steps: [
      "Jika gempa terasa kuat atau berlangsung > 20 detik di pantai, segera evakuasi tanpa menunggu air laut surut.",
      "Lari/berjalan cepat menuju perbukitan atau bangunan tinggi tahan gempa (TES) minimal ketinggian > 10–20 m.",
      "Hindari menggunakan kendaraan pribadi yang dapat memicu kemacetan jalur evakuasi.",
      "Tetap berada di tempat aman hingga BMKG resmi menyatakan peringatan tsunami telah berakhir (gelombang berikutnya bisa lebih besar).",
    ],
    mdmcNote: "Fokus pada SAR pesisir, layanan medis darurat, serta titik kumpul pengungsian zona aman.",
  },
  likuifaksi: {
    hazard: "likuifaksi",
    title: "Panduan Evakuasi Likuifaksi",
    summary: "Gempa kuat di tanah jenuh air dapat menyebabkan tanah kehilangan daya dukung dan bergerak seperti lumpur.",
    steps: [
      "Segera tinggalkan bangunan dan bergerak cepat menuju tanah keras/perbukitan di luar dataran aluvial jenuh air.",
      "Jauhi retakan tanah yang menyemburkan pasir/lumpur serta jaringan kabel listrik yang tumbang.",
      "Jangan melintasi permukaan tanah yang amblas atau bergelombang karena dapat menjebak kendaraan.",
      "Lapor posisi pengungsian dan warga yang terpisah ke Poskor MDMC/BPBD.",
    ],
    mdmcNote: "Koordinasikan penyelamatan vertikal/lumpur bersama BASARNAS serta pemetaan zona aman hunian.",
  },
  erupsi: {
    hazard: "erupsi",
    title: "Panduan Evakuasi Erupsi & Hujan Abu Vulkanik",
    summary: "Patuhi radius bahaya PVMBG, lindungi pernapasan dengan Masker N95, dan jauhi alur sungai berhulu kawah.",
    steps: [
      "Patuhi zona larangan radius bahaya kawah PVMBG dan segera evakuasi bila status naik atau awan panas mengarah ke pemukiman.",
      "Kenakan Masker N95/KN95 dan kacamata pelindung saat hujan abu; tutup pintu, jendela, dan penampungan air bersih.",
      "Jangan berkendara saat jarak pandang tertutup abu tebal; bersihkan atap rumah berkala agar tidak roboh menahan beban abu basah.",
      "Periksa layanan kesehatan bila muncul sesak napas/ISPA, terutama pada anak dan lansia.",
    ],
    mdmcNote: "Siagakan distribusi Masker N95, oksigen/layanan ISPA RS PKU, serta penampungan pengungsi luar radius bahaya.",
  },
  cuaca_ekstrem: {
    hazard: "cuaca_ekstrem",
    title: "Panduan Keselamatan Cuaca Ekstrem & Angin Kencang",
    summary: "Hindari pohon tua, baliho, dan saluran air meluap selama hujan petir dan angin puting beliung.",
    steps: [
      "Masuk ke dalam bangunan kokoh dan jauhi jendela kaca saat angin kencang atau hujan es terjadi.",
      "Jangan berteduh di bawah pohon besar, tiang listrik, baliho, atau menara telekomunikasi.",
      "Cabut perangkat elektronik sensitif petir dan siapkan penerangan darurat untuk antisipasi pemadaman listrik.",
      "Waspadai genangan mendadak dan pohon tumbang di ruas jalan utama.",
    ],
    mdmcNote: "Siagakan tim ground check TRC, gergaji mesin untuk pohon tumbang, dan terpal darurat rumah rusak.",
  },
  gelombang_ekstrem: {
    hazard: "gelombang_ekstrem",
    title: "Panduan Keselamatan Gelombang Ekstrem & Rob",
    summary: "Jauhi bibir pantai, tanggul rob, dan tunda pelayaran kapal kecil saat peringatan gelombang tinggi BMKG.",
    steps: [
      "Hentikan aktivitas melaut perahu nelayan kecil dan menjauh dari kawasan bibir pantai serta dermaga terbuka.",
      "Pindahkan barang berharga dan matikan sumber listrik pada rumah pesisir yang terdampak banjir rob.",
      "Patuhi rambu larangan berenang dan arahan petugas SAR pantai / BPBD.",
      "Pantau buletin gelombang tinggi dan pasang maksimum dari BMKG Maritim.",
    ],
    mdmcNote: "Koordinasikan peringatan dini komunitas nelayan dan posko bantuan pesisir bila terjadi abrasi/rob luas.",
  },
  kekeringan: {
    hazard: "kekeringan",
    title: "Panduan Menghadapi Kekeringan & Krisis Air Bersih",
    summary: "Hemat cadangan air rumah tangga, jaga higienitas sumber air, dan laporkan kebutuhan droping air bersih.",
    steps: [
      "Prioritaskan pemakaian air bersih untuk minum, memasak, dan kebersihan dasar (standar minimum 15 L/jiwa/hari).",
      "Simpan cadangan air dalam wadah tertutup bersih untuk mencegah kontaminasi dan penyakit diare.",
      "Hindari membakar sampah/lahan kering agar tidak memicu kebakaran lahan di sekitar permukiman.",
      "Ajukan permintaan droping truk tangki air melalui pemerintah desa/BPBD/Posko MDMC setempat.",
    ],
    mdmcNote: "Fokus operasi pada droping truk tangki air bersih, tandon komunal, dan edukasi sanitasi (WASH).",
  },
  karhutla: {
    hazard: "karhutla",
    title: "Panduan Keselamatan Karhutla & Kabut Asap",
    summary: "Kurangi aktivitas luar ruang saat ISPU memburuk, gunakan Masker N95, dan awasi ancaman ISPA.",
    steps: [
      "Kurangi aktivitas di luar ruangan saat indeks ISPU memasuki kategori Tidak Sehat hingga Berbahaya.",
      "Wajib kenakan Masker N95 (bukan masker kain biasa) jika terpaksa keluar rumah; tutup celah ventilasi dan nyalakan penyaring udara bila tersedia.",
      "Segera bawa balita, lansia, ibu hamil, atau penderita asma/ISPA ke fasilitas kesehatan atau rumah singgah oksigen bila mengalami sesak.",
      "Laporkan titik api baru di lahan gambut/hutan ke 112 / 117 / Manggala Agni setempat.",
    ],
    mdmcNote: "Kerahkan pompa pemadam karhutla, posko rumah singgah bebas asap, Masker N95, dan suplai oksigen ISPA.",
  },
};

export function getEvacuationGuideForHazard(
  hazard: HazardType
): HazardEvacuationGuide {
  return EVACUATION_GUIDES[hazard] ?? EVACUATION_GUIDES.cuaca_ekstrem;
}

// ============================================================================
// Direktori Gunung Api (/gunung-api) Helpers
// ============================================================================

export type VolcanoLevelFilter = "ALL" | "ELEVATED" | "4" | "3" | "2" | "1";

export interface VolcanoFilterOptions {
  query: string;
  level: VolcanoLevelFilter;
  province: string;
}

export function sortVolcanoCatalogMerapiFirst(
  catalog: readonly PvmbgVolcanoEntry[]
): PvmbgVolcanoEntry[] {
  return [...catalog].sort((a, b) => {
    const aMerapi = a.id === "pvmbg_merapi" || a.name.toLowerCase() === "gunung merapi";
    const bMerapi = b.id === "pvmbg_merapi" || b.name.toLowerCase() === "gunung merapi";
    if (aMerapi && !bMerapi) return -1;
    if (!aMerapi && bMerapi) return 1;
    if (b.levelNumber !== a.levelNumber) return b.levelNumber - a.levelNumber;
    return a.name.localeCompare(b.name, "id-ID");
  });
}

export function filterVolcanoCatalog(
  catalog: readonly PvmbgVolcanoEntry[],
  options: VolcanoFilterOptions
): PvmbgVolcanoEntry[] {
  const q = options.query.trim().toLowerCase();
  const targetProv =
    options.province && options.province !== "ALL"
      ? normalizeProvinceNameForFilter(options.province)
      : "";

  return catalog.filter((v) => {
    if (options.level === "ELEVATED" && v.levelNumber < 2) return false;
    if (
      (options.level === "1" ||
        options.level === "2" ||
        options.level === "3" ||
        options.level === "4") &&
      v.levelNumber !== Number(options.level)
    ) {
      return false;
    }

    if (targetProv) {
      if (normalizeProvinceNameForFilter(v.provinceName) !== targetProv) {
        return false;
      }
    }

    if (q) {
      const hay = [
        v.name,
        v.provinceName,
        v.activityLevel,
        v.recommendation,
        ...v.kabupatenNames,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

export function getVolcanoLevelBadgeMeta(levelNumber: 1 | 2 | 3 | 4): {
  shortLabel: string;
  className: string;
  bgStyle: string;
  textStyle: string;
} {
  switch (levelNumber) {
    case 4:
      return {
        shortLabel: "Level IV · Awas",
        className: "border border-red-700 bg-red-600 text-white",
        bgStyle: "rgb(255, 0, 0)",
        textStyle: "#ffffff",
      };
    case 3:
      return {
        shortLabel: "Level III · Siaga",
        className: "border border-amber-600 bg-amber-400 text-slate-950",
        bgStyle: "rgb(255, 192, 0)",
        textStyle: "#0f172a",
      };
    case 2:
      return {
        shortLabel: "Level II · Waspada",
        className: "border border-yellow-500 bg-yellow-300 text-slate-950",
        bgStyle: "rgb(255, 255, 0)",
        textStyle: "#0f172a",
      };
    default:
      return {
        shortLabel: "Level I · Normal",
        className: "border border-emerald-600 bg-emerald-100 text-emerald-950",
        bgStyle: "rgb(102, 255, 51)",
        textStyle: "#0f172a",
      };
  }
}

// ============================================================================
// Dashboard Transparansi Sumber Data (/sumber-data) Helpers
// ============================================================================

export type LiveSourceCategory =
  | "Otoritas Resmi Indonesia"
  | "Otoritas & Kemanusiaan Global"
  | "Kualitas Udara & Lingkungan"
  | "Media Kredibel Terverifikasi";

export interface LiveSourceCatalogDef {
  key: string;
  name: string;
  provider: string;
  category: LiveSourceCategory;
  trustTierLabel: string;
  endpointUrl: string;
  refreshCadence: string;
  description: string;
}

export const MDIS_LIVE_SOURCE_CATALOG: readonly LiveSourceCatalogDef[] = [
  {
    key: "bmkg_autogempa",
    name: "BMKG TEWS Autogempa",
    provider: "BMKG Indonesia",
    category: "Otoritas Resmi Indonesia",
    trustTierLabel: "Tier 1 · Otoritas",
    endpointUrl: "https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json",
    refreshCadence: "60 detik (ETag/304)",
    description: "Gempa bumi terbaru (M ≥ 5,0), koordinat, potensi tsunami, MMI, & ShakeMap resmi.",
  },
  {
    key: "bmkg_dirasakan",
    name: "BMKG Gempa Dirasakan",
    provider: "BMKG Indonesia",
    category: "Otoritas Resmi Indonesia",
    trustTierLabel: "Tier 1 · Otoritas",
    endpointUrl: "https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json",
    refreshCadence: "60 detik (ETag/304)",
    description: "Daftar 15 gempa bumi dirasakan di Indonesia lengkap dengan laporan skala MMI.",
  },
  {
    key: "bmkg_nowcast",
    name: "BMKG Nowcast Cuaca (CAP XML)",
    provider: "BMKG Indonesia",
    category: "Otoritas Resmi Indonesia",
    trustTierLabel: "Tier 1 · Otoritas",
    endpointUrl: "https://www.bmkg.go.id/alerts/nowcast/id",
    refreshCadence: "60 detik (ETag/304)",
    description: "Peringatan dini cuaca ekstrem format Common Alerting Protocol (WIB + masa berlaku).",
  },
  {
    key: "bnpb_geoportal",
    name: "BNPB Geoportal ArcGIS",
    provider: "BNPB Indonesia",
    category: "Otoritas Resmi Indonesia",
    trustTierLabel: "Tier 1 · Otoritas",
    endpointUrl: "https://gis.bnpb.go.id/server/rest/services/Bencana/",
    refreshCadence: "60 detik (ETag/304)",
    description: "Data kejadian resmi BNPB/BPBD dengan pemisahan ketat rumah terendam vs tinggi air cm.",
  },
  {
    key: "pvmbg_magma",
    name: "PVMBG / MAGMA Indonesia",
    provider: "PVMBG — Kementerian ESDM",
    category: "Otoritas Resmi Indonesia",
    trustTierLabel: "Tier 1 · Otoritas",
    endpointUrl: "https://magma.esdm.go.id/v1/gunung-api/tingkat-aktivitas",
    refreshCadence: "60 detik + katalog luring jujur",
    description: "Status aktivitas 45 gunung api Indonesia (Level I–IV) & radius bahaya kawah.",
  },
  {
    key: "darwin_vaac",
    name: "Darwin VAAC Abu Vulkanik",
    provider: "Bureau of Meteorology Australia (ICAO)",
    category: "Otoritas & Kemanusiaan Global",
    trustTierLabel: "Tier 1 · Otoritas",
    endpointUrl: "https://www.bom.gov.au/aviation/volcanic-ash/darwin-va-advisory/",
    refreshCadence: "60 detik (ETag/304)",
    description: "Poligon sebaran abu vulkanik observed & prakiraan +6/+12/+18 jam; buletin berakhir diarsipkan.",
  },
  {
    key: "usgs",
    name: "USGS Earthquake GeoJSON",
    provider: "U.S. Geological Survey",
    category: "Otoritas & Kemanusiaan Global",
    trustTierLabel: "Tier 1 · Otoritas",
    endpointUrl: "https://earthquake.usgs.gov/fdsnws/event/1/query",
    refreshCadence: "60 detik (ETag/304)",
    description: "Cross-check gempa seismik regional kotak geografis Indonesia (M ≥ 4,5).",
  },
  {
    key: "gdacs",
    name: "GDACS Global Disaster Alert",
    provider: "UN OCHA & European Commission",
    category: "Otoritas & Kemanusiaan Global",
    trustTierLabel: "Tier 1 · Otoritas",
    endpointUrl: "https://www.gdacs.org/xml/rss.xml",
    refreshCadence: "60 detik (ETag/304)",
    description: "Peringatan bencana global tersaring ketat khusus koordinat & wilayah Indonesia.",
  },
  {
    key: "reliefweb",
    name: "ReliefWeb OCHA Indonesia",
    provider: "UN OCHA ReliefWeb",
    category: "Otoritas & Kemanusiaan Global",
    trustTierLabel: "Tier 1 · Otoritas",
    endpointUrl: "https://api.reliefweb.int/v1/disasters",
    refreshCadence: "60 detik (ETag/304)",
    description: "Buletin dan klasifikasi darurat kemanusiaan internasional untuk Indonesia.",
  },
  {
    key: "open_meteo_air_quality",
    name: "Open-Meteo Air Quality (ISPU)",
    provider: "Open-Meteo (Gratis / Tanpa API Key)",
    category: "Kualitas Udara & Lingkungan",
    trustTierLabel: "Sensor Lingkungan",
    endpointUrl: "https://air-quality-api.open-meteo.com/v1/air-quality",
    refreshCadence: "15 menit (cache + fallback luring)",
    description: "Konsentrasi PM2.5, PM10, CO, NO2, SO2, O3 dikonversi ke indeks ISPU Permen LHK 14/2020.",
  },
  {
    key: "antara_jogja_terkini",
    name: "ANTARA Yogyakarta — Terkini",
    provider: "LKBN ANTARA DIY",
    category: "Media Kredibel Terverifikasi",
    trustTierLabel: "Tier 2/3 · Media",
    endpointUrl: "https://jogja.antaranews.com/rss/terkini.xml",
    refreshCadence: "60 detik (ETag/304)",
    description: "Berita daerah DIY disaring mesin Fail-Closed anti-false positive N13.",
  },
  {
    key: "antara_jogja_peristiwa",
    name: "ANTARA Yogyakarta — Peristiwa",
    provider: "LKBN ANTARA DIY",
    category: "Media Kredibel Terverifikasi",
    trustTierLabel: "Tier 2/3 · Media",
    endpointUrl: "https://jogja.antaranews.com/rss/peristiwa.xml",
    refreshCadence: "60 detik (ETag/304)",
    description: "Kanal peristiwa lokal DIY untuk deteksi banjir, lahar, longsor, & cuaca ekstrem.",
  },
  {
    key: "google_news_diy",
    name: "Google News RSS — Bencana DIY",
    provider: "Agregasi Berita DIY",
    category: "Media Kredibel Terverifikasi",
    trustTierLabel: "Tier 2/3 · Media",
    endpointUrl: "https://news.google.com/rss/search",
    refreshCadence: "60 detik (ETag/304)",
    description: "Kueri terkurasi kebencanaan DIY dengan filter morfologi & validasi lokasi ketat.",
  },
  {
    key: "antara_terkini",
    name: "ANTARA News — Nasional",
    provider: "LKBN ANTARA",
    category: "Media Kredibel Terverifikasi",
    trustTierLabel: "Tier 2/3 · Media",
    endpointUrl: "https://www.antaranews.com/rss/terkini.xml",
    refreshCadence: "60 detik (ETag/304)",
    description: "Feed kantor berita nasional untuk koroborasi multi-media dan fusi BMKG × Berita.",
  },
  {
    key: "cnn_indonesia",
    name: "CNN Indonesia — Nasional",
    provider: "CNN Indonesia",
    category: "Media Kredibel Terverifikasi",
    trustTierLabel: "Tier 2/3 · Media",
    endpointUrl: "https://www.cnnindonesia.com/nasional/rss",
    refreshCadence: "60 detik (ETag/304)",
    description: "Media nasional kredibel untuk koroborasi kejadian bencana skala provinsi/nasional.",
  },
  {
    key: "google_news_nasional",
    name: "Google News RSS — Bencana Nasional",
    provider: "Agregasi Berita Nasional",
    category: "Media Kredibel Terverifikasi",
    trustTierLabel: "Tier 2/3 · Media",
    endpointUrl: "https://news.google.com/rss/search",
    refreshCadence: "60 detik (ETag/304)",
    description: "Pemantauan nasional 72 jam terakhir terhadap 12 kategori bencana Indonesia.",
  },
  {
    key: "google_news_banjir_longsor",
    name: "Google News RSS — Banjir & Longsor",
    provider: "Agregasi Media Regional",
    category: "Media Kredibel Terverifikasi",
    trustTierLabel: "Tier 2/3 · Media",
    endpointUrl: "https://news.google.com/rss/search",
    refreshCadence: "60 detik (ETag/304)",
    description: "Kueri khusus banjir bandang, longsor, dan jalan terputus di seluruh 38 provinsi.",
  },
  {
    key: "google_news_credible_regional",
    name: "Google News RSS — Whitelist Media Kredibel",
    provider: "Kompas / Tempo / Detik / Antara / Republika",
    category: "Media Kredibel Terverifikasi",
    trustTierLabel: "Tier 2/3 · Media",
    endpointUrl: "https://news.google.com/rss/search",
    refreshCadence: "60 detik (ETag/304)",
    description: "Fusi cepat berita dampak nyata (korban/akses putus) dengan peringatan BMKG Nowcast.",
  },
] as const;

export interface LiveSourceHealthViewItem extends LiveSourceCatalogDef {
  status: LiveSourceHealthStatus;
  lastSuccessAt: string | null;
  nextRetryAt: string | null;
}

export function mergeLiveSourceHealthEntries(
  sourcesStatus: Record<string, LiveSourceStatusEntry>
): LiveSourceHealthViewItem[] {
  const knownKeys = new Set<string>();
  const list: LiveSourceHealthViewItem[] = MDIS_LIVE_SOURCE_CATALOG.map((def) => {
    knownKeys.add(def.key);
    const live = sourcesStatus[def.key];
    return {
      ...def,
      status: live?.status ?? "offline",
      lastSuccessAt: live?.lastSuccessAt ?? null,
      nextRetryAt: live?.nextRetryAt ?? null,
    };
  });

  // Sertakan juga sumber tambahan dinamis jika ada di sourcesStatus
  for (const [key, entry] of Object.entries(sourcesStatus)) {
    if (knownKeys.has(key)) continue;
    list.push({
      key,
      name: key,
      provider: "Eksternal",
      category: "Media Kredibel Terverifikasi",
      trustTierLabel: "Feed Live",
      endpointUrl: "",
      refreshCadence: "60 detik (ETag/304)",
      description: "Sumber feed dinamis terdaftar pada mesin Single-Flight MDIS.",
      status: entry.status,
      lastSuccessAt: entry.lastSuccessAt,
      nextRetryAt: entry.nextRetryAt,
    });
  }

  return list;
}

export interface LiveSourceHealthSummary {
  total: number;
  ok: number;
  cached304: number;
  backoff: number;
  offline: number;
}

export function summarizeSourceHealth(
  items: readonly LiveSourceHealthViewItem[]
): LiveSourceHealthSummary {
  let ok = 0;
  let cached304 = 0;
  let backoff = 0;
  let offline = 0;

  for (const item of items) {
    if (item.status === "ok") ok += 1;
    else if (item.status === "cached_304") cached304 += 1;
    else if (item.status === "backoff") backoff += 1;
    else offline += 1;
  }

  return {
    total: items.length,
    ok,
    cached304,
    backoff,
    offline,
  };
}

export function getSourceStatusBadgeMeta(status: LiveSourceHealthStatus): {
  label: string;
  className: string;
  dotClass: string;
} {
  switch (status) {
    case "ok":
      return {
        label: "OK (Aktif)",
        className: "border border-emerald-300 bg-emerald-100 text-emerald-950",
        dotClass: "bg-emerald-500",
      };
    case "cached_304":
      return {
        label: "Cached 304",
        className: "border border-sky-300 bg-sky-100 text-sky-950",
        dotClass: "bg-sky-500",
      };
    case "backoff":
      return {
        label: "Backoff",
        className: "border border-amber-400 bg-amber-100 text-amber-950",
        dotClass: "bg-amber-500",
      };
    default:
      return {
        label: "Offline / Siaga Luring",
        className: "border border-slate-300 bg-slate-100 text-slate-700",
        dotClass: "bg-slate-400",
      };
  }
}
