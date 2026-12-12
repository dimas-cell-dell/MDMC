import type { RoleId } from "@/lib/auth/roles";

export const TOUR_BROADCAST_CHANNEL = "mdis-tour-presenter-v1" as const;

export interface TourModuleNode {
  id: string;
  label: string;
  shortLabel: string;
  route: string;
  /** Posisi persentase/koordinat SVG pada kanvas 360x180 */
  x: number;
  y: number;
  chapters: readonly number[];
}

export const TOUR_MODULES_14: readonly TourModuleNode[] = [
  { id: "peta", label: "Peta DIY & Sungai", shortLabel: "Peta", route: "/", x: 34, y: 36, chapters: [1, 14] },
  { id: "siaga", label: "Tingkat Siaga BMKG", shortLabel: "Siaga", route: "/siaga", x: 94, y: 24, chapters: [2] },
  { id: "aturan", label: "Pustaka Aturan", shortLabel: "Aturan", route: "/aturan", x: 158, y: 24, chapters: [3] },
  { id: "jalur", label: "Dua Jalur & Eskalasi", shortLabel: "Jalur", route: "/jalur", x: 222, y: 24, chapters: [3, 4, 5, 15] },
  { id: "field", label: "Laporan Lapangan", shortLabel: "Field", route: "/field", x: 286, y: 36, chapters: [6] },
  { id: "asesmen", label: "Asesmen I–X", shortLabel: "Asesmen", route: "/asesmen", x: 326, y: 82, chapters: [7] },
  { id: "dampak", label: "Dampak & Bahaya", shortLabel: "Dampak", route: "/dampak", x: 268, y: 92, chapters: [8, 14] },
  { id: "kebutuhan", label: "Kebutuhan 7 Bencana", shortLabel: "Kebutuhan", route: "/kebutuhan", x: 204, y: 92, chapters: [9] },
  { id: "kelas", label: "Kelas Respons C/B/A", shortLabel: "Kelas", route: "/kelas-respons", x: 140, y: 92, chapters: [10, 15] },
  { id: "qrd", label: "QRD & Sinyal Putus", shortLabel: "QRD", route: "/qrd", x: 76, y: 92, chapters: [11, 20] },
  { id: "posko", label: "Poskor/Posyan/Relawan", shortLabel: "Posko", route: "/posko", x: 42, y: 148, chapters: [10, 13, 15, 16] },
  { id: "lazismu", label: "Lazismu & Logistik", shortLabel: "Lazismu", route: "/lazismu", x: 128, y: 156, chapters: [17] },
  { id: "meal", label: "Hoaks & MEAL (FIKIH)", shortLabel: "MEAL", route: "/meal", x: 214, y: 156, chapters: [12, 18] },
  { id: "sitrep", label: "Rapat & SITREP A–L", shortLabel: "SITREP", route: "/sitrep", x: 300, y: 148, chapters: [19] },
] as const;

export const TOUR_CONSTELLATION_EDGES: ReadonlyArray<readonly [string, string]> = [
  ["peta", "siaga"],
  ["siaga", "aturan"],
  ["aturan", "jalur"],
  ["jalur", "field"],
  ["field", "asesmen"],
  ["asesmen", "dampak"],
  ["dampak", "kebutuhan"],
  ["kebutuhan", "kelas"],
  ["kelas", "qrd"],
  ["qrd", "posko"],
  ["posko", "lazismu"],
  ["lazismu", "meal"],
  ["meal", "sitrep"],
  ["kelas", "posko"],
  ["dampak", "peta"],
  ["sitrep", "qrd"],
] as const;

export interface TourStageStep {
  /** Rute halaman MDIS asli (tanpa tourStage & role, ditambahkan otomatis oleh Stage.tsx) */
  route: string;
  roleId: RoleId;
  /** Klik opsional sebelum menyorot elemen (mis. membuka tab tertentu) */
  clickSelectors?: readonly string[];
  /** Selector target untuk Spotlight.tsx */
  spotlightSelector: string;
  spotlightLabel: string;
  /** Scroll target opsional */
  scrollSelector?: string;
}

export interface TourFactPillSpec {
  key: string;
  label: string;
  suffix?: string;
  format?: "number" | "idr" | "pct" | "text";
}

export interface TourCauseEffect {
  trigger: string;
  systemAction: string;
  decisionImpact: string;
}

export interface TourMobileSplitConfig {
  presetId: "lahar_gendol" | "banjir_code" | "longsor_menoreh" | "gempa_bantul";
  offlineSignalMode?: boolean;
}

export interface TourChapterConfig {
  bab: number;
  targetTime: string;
  title: string;
  roleId: RoleId;
  secondaryRoleId?: RoleId;
  screenLabel: string;
  moduleIds: readonly string[];
  steps: readonly TourStageStep[];
  /**
   * Templat narasi berbasis fakta dari src/lib/world/facts.ts.
   * DILARANG mengetik angka dinamis secara statis (AGENTS.md §4.5).
   */
  narrativeTemplates: readonly string[];
  factPills: readonly TourFactPillSpec[];
  keyTakeaway: string;
  causeEffect?: TourCauseEffect;
  mobileSplit?: TourMobileSplitConfig;
}

export const TOUR_CHAPTERS: readonly TourChapterConfig[] = [
  {
    bab: 1,
    targetTime: "05:30",
    title: "Hujan lebat di lereng Merapi",
    roleId: "operator_diy",
    screenLabel: "Peta DIY + Pemantauan Koridor",
    moduleIds: ["peta"],
    steps: [
      {
        route: "/?mode=simulasi",
        roleId: "operator_diy",
        spotlightSelector: '[data-testid="map-diy-card"]',
        spotlightLabel: "Peta Wilayah DIY Luring — Koridor Merapi & Sungai Utama",
      },
    ],
    narrativeTemplates: [
      "Hujan di lereng selatan Merapi tercatat {{rainCurrentMm}} mm/jam dan diproyeksikan memuncak {{rainPeakMm}} mm/jam pada pukul {{rainPeakTime}} WIB (SIMULASI).",
      "Peluang hujan ekstrem 6 jam di Sleman mencapai {{probSlemanPct}}% dan menyebar ke DAS Opak pada jendela {{opakWindow}} WIB.",
    ],
    factPills: [
      { key: "rainCurrentMm", label: "Hujan Awal Merapi", suffix: " mm/jam" },
      { key: "rainPeakMm", label: "Puncak Proyeksi", suffix: " mm/jam" },
      { key: "probSlemanPct", label: "Peluang 6 Jam Sleman", format: "pct" },
    ],
    keyTakeaway: "Wilayah dan sungainya nyata, sedangkan angka sensor diberi label SIMULASI secara jujur.",
  },
  {
    bab: 2,
    targetTime: "05:50",
    title: "Tingkat Siaga MDMC naik",
    roleId: "ketua_mdmc_diy",
    screenLabel: "/siaga",
    moduleIds: ["siaga"],
    steps: [
      {
        route: "/siaga",
        roleId: "ketua_mdmc_diy",
        spotlightSelector: '[data-testid="siaga-badge-sleman"]',
        spotlightLabel: "Tingkat Siaga Internal MDMC (Oranye) — Terpisah dari Status Resmi",
      },
    ],
    narrativeTemplates: [
      "Tingkat Siaga Internal MDMC Kabupaten Sleman naik menjadi {{slemanSiagaLevel}} (indeks risiko {{slemanRiskIndex}}, kode warna {{slemanSiagaRgb}}) dengan lencana {{internalLabel}}.",
      "Kolom Status Resmi BMKG/PVMBG/BNPB/BPBD tetap terpisah penuh dan tidak pernah diisi otomatis oleh mesin.",
    ],
    factPills: [
      { key: "slemanSiagaLevel", label: "Siaga Sleman (Internal)", format: "text" },
      { key: "slemanRiskIndex", label: "Indeks Risiko Sleman" },
      { key: "bantulSiagaLevel", label: "Siaga Bantul (Internal)", format: "text" },
    ],
    keyTakeaway: "MDIS tidak pernah mencampur atau mengklaim diri sebagai status resmi pemerintah.",
  },
  {
    bab: 3,
    targetTime: "06:05",
    title: "Aturan disahkan, Pusat mengabari Wilayah",
    roleId: "admin_pusat",
    secondaryRoleId: "operator_pusat",
    screenLabel: "/aturan → /jalur",
    moduleIds: ["aturan", "jalur"],
    steps: [
      {
        route: "/aturan",
        roleId: "admin_pusat",
        spotlightSelector: '[data-testid="demo-ratification-banner"]',
        spotlightLabel: "Pustaka Aturan — Verifikasi Kutipan & Pengesahan Demo Manusia",
      },
      {
        route: "/jalur",
        roleId: "operator_pusat",
        spotlightSelector: '[data-testid="lane-koordinasi-column"]',
        spotlightLabel: "Jalur Kiri: Koordinasi MDMC PP ke MDMC PWM DIY",
      },
    ],
    narrativeTemplates: [
      "Pustaka Aturan memuat {{rulesTotalCount}} aturan korpus persyarikatan yang seluruhnya lahir berstatus USULAN dan wajib lolos verifikasi kutipan sebelum disahkan pimpinan.",
      "Meja Tanggap Darurat ({{coordFromUnit}}) mengirim koordinasi jenis {{coordKind}} kepada {{coordToUnit}} dengan dasar {{coordRuleBasis}}.",
    ],
    factPills: [
      { key: "rulesTotalCount", label: "Aturan Korpus" },
      { key: "coordKind", label: "Jenis Kiriman MDMC", format: "text" },
      { key: "coordToUnit", label: "Tujuan Koordinasi", format: "text" },
    ],
    keyTakeaway: "Sistem tidak mengarang kewenangan; kiriman MDMC PP ke MDMC PWM adalah koordinasi, bukan perintah.",
  },
  {
    bab: 4,
    targetTime: "06:20",
    title: "Instruksi siaga lewat jalur pimpinan",
    roleId: "pimpinan_pwm",
    screenLabel: "/jalur",
    moduleIds: ["jalur"],
    steps: [
      {
        route: "/jalur",
        roleId: "pimpinan_pwm",
        spotlightSelector: '[data-testid="lane-instruksi-column"]',
        spotlightLabel: "Jalur Kanan: Instruksi Berjenjang PWM → PDM → PCM → PRM",
      },
    ],
    narrativeTemplates: [
      "Sesuai {{instRuleRef}}, instruksi siaga diterbitkan oleh Pimpinan Wilayah ({{instFromUnit}}) menjangkau {{instTargetCount}} simpul berjenjang PDM → PCM → PRM.",
      "Setiap penerima instruksi memiliki tenggat tanda terima selama {{instAckDeadlineMinutes}} menit; upaya penerbitan instruksi atas nama lembaga MDMC ditolak backend (HTTP 422).",
    ],
    factPills: [
      { key: "instFromUnit", label: "Penerbit Instruksi", format: "text" },
      { key: "instTargetCount", label: "Simpul Penerima" },
      { key: "instAckDeadlineMinutes", label: "Tenggat Tanda Terima", suffix: " menit" },
    ],
    keyTakeaway: "Sistem menjaga disiplin garis persyarikatan, bukan mengambil jalan pintas.",
  },
  {
    bab: 5,
    targetTime: "06:51",
    title: "Ranting bersiap, satu belum menjawab",
    roleId: "prm_glagaharjo",
    screenLabel: "/jalur",
    moduleIds: ["jalur"],
    steps: [
      {
        route: "/jalur",
        roleId: "prm_glagaharjo",
        spotlightSelector: '[data-testid="lanes-escalated-count"]',
        spotlightLabel: "Eskalasi Otomatis Tanda Terima Terlambat (≥ 30 Menit)",
      },
    ],
    narrativeTemplates: [
      "Setelah {{ackElapsedMinutes}} menit berlalu, unit {{ackOverdueUnit}} belum mengonfirmasi tanda terima instruksi siaga.",
      "Sistem otomatis menandai keterlambatan berwarna merah dan menaikkan eskalasi ke pimpinan induk langsungnya ({{ackEscalatedParent}}).",
    ],
    factPills: [
      { key: "ackElapsedMinutes", label: "Waktu Berlalu", suffix: " menit" },
      { key: "ackOverdueUnit", label: "Unit Terlambat", format: "text" },
      { key: "ackEscalatedParent", label: "Eskalasi ke Induk", format: "text" },
    ],
    keyTakeaway: "Tidak ada cabang atau ranting yang terlewat diam-diam di masa kritis.",
  },
  {
    bab: 6,
    targetTime: "08:10",
    title: "Lahar dingin menerjang",
    roleId: "relawan_sleman",
    secondaryRoleId: "koordinator_sleman",
    screenLabel: "/field",
    moduleIds: ["field"],
    steps: [
      {
        route: "/field",
        roleId: "relawan_sleman",
        spotlightSelector: '[data-testid="toggle-field-offline"]',
        spotlightLabel: "Laporan Lapangan Luring & Verifikasi Berjenjang Koordinator",
      },
    ],
    narrativeTemplates: [
      "Model konseptual {{laharModelName}} (probability_validated = false) mendeteksi aliran lahar dingin di {{laharRiversLabel}} dengan buffer {{laharBufferUpstream}} m hulu hingga {{laharBufferDownstream}} m hilir.",
      "Luas zona bahaya konseptual mencapai {{laharAreaKm2}} km² di {{laharKabupaten}}; laporan lapangan relawan dapat disimpan luring dan diverifikasi berjenjang oleh koordinator.",
    ],
    factPills: [
      { key: "laharModelName", label: "Model Bahaya", format: "text" },
      { key: "laharAreaKm2", label: "Luas Zona Lahar", suffix: " km²" },
      { key: "laharReachKm", label: "Panjang Aliran", suffix: " km" },
    ],
    keyTakeaway: "Alur verifikasi berjenjang mencegah data mentah langsung memicu pengerahan salah sasaran.",
  },
  {
    bab: 7,
    targetTime: "08:30",
    title: "Kaji cepat 3–12 jam",
    roleId: "operator_sleman",
    screenLabel: "/asesmen",
    moduleIds: ["asesmen"],
    steps: [
      {
        route: "/asesmen?tab=VIII",
        roleId: "operator_sleman",
        clickSelectors: ['[data-testid="asesmen-tab-VIII"]'],
        spotlightSelector: '[data-testid="asesmen-section-viii"]',
        spotlightLabel: "Formulir Asesmen I–X — Bagian VIII Kondisi AUM & Lapor Naik",
      },
    ],
    narrativeTemplates: [
      "MDMC PDM {{asesmenKabupaten}} mengirim Formulir Asesmen Kaji Cepat lengkap {{asesmenSectionCount}} bagian (I–X), termasuk Bagian VIII kondisi AUM dan warga Muhammadiyah.",
      "Laporan kaji cepat otomatis menempuh jalur Lapor Naik berjenjang melalui {{asesmenRouteCount}} tingkat hingga MDMC Pimpinan Pusat.",
    ],
    factPills: [
      { key: "asesmenSectionCount", label: "Bagian Terisi", suffix: " bagian (I–X)" },
      { key: "asesmenRouteCount", label: "Jenjang Lapor Naik", suffix: " tingkat" },
      { key: "asesmenKabupaten", label: "Wilayah Kaji Cepat", format: "text" },
    ],
    keyTakeaway: "Pimpinan Pusat mendapat visibilitas kaji cepat secara berjenjang dan terstruktur.",
  },
  {
    bab: 8,
    targetTime: "09:00",
    title: "Berapa yang terdampak",
    roleId: "operator_sleman",
    screenLabel: "/dampak",
    moduleIds: ["dampak"],
    steps: [
      {
        route: "/dampak",
        roleId: "operator_sleman",
        spotlightSelector: '[data-testid="impact-affected"]',
        spotlightLabel: "Estimasi Terdampak & Pengungsi Sleman (±20% Rentang Ketidakpastian)",
      },
    ],
    narrativeTemplates: [
      "Interseksi spasial Turf.js mencatat {{slemanKalurahanCount}} kalurahan terdampak di Sleman seluas {{slemanAreaKm2}} km² (SIMULASI).",
      "Estimasi warga terdampak {{slemanAffected}} jiwa (rentang {{slemanAffectedLow}}–{{slemanAffectedHigh}}), pengungsi {{slemanDisplaced}} jiwa (rentang {{slemanDisplacedLow}}–{{slemanDisplacedHigh}}), luka {{slemanInjured}} jiwa, serta {{slemanVulnerableTotal}} kelompok rentan.",
    ],
    factPills: [
      { key: "slemanKalurahanCount", label: "Kalurahan Sleman" },
      { key: "slemanAffected", label: "Terdampak Sleman", suffix: " jiwa" },
      { key: "slemanDisplaced", label: "Pengungsi Sleman", suffix: " jiwa" },
      { key: "slemanAreaKm2", label: "Luas Dampak", suffix: " km²" },
    ],
    keyTakeaway: "Transparansi ketidakpastian data untuk mendukung keputusan pimpinan.",
  },
  {
    bab: 9,
    targetTime: "09:15",
    title: "Kebutuhan: dari angka ke orang",
    roleId: "operator_sleman",
    screenLabel: "/kebutuhan (3 Tab)",
    moduleIds: ["kebutuhan"],
    steps: [
      {
        route: "/kebutuhan",
        roleId: "operator_sleman",
        clickSelectors: ['[data-testid="needs-tab-spm"]'],
        spotlightSelector: '[data-testid="unknown-capacity-warning"]',
        spotlightLabel: "Kebutuhan 7 Bencana — 10 Kompetensi, 4 SPM, & Kejujuran Kapasitas Unknown",
      },
    ],
    narrativeTemplates: [
      "Mesin Kebutuhan memetakan dampak Sleman ke {{needsRelawanTotal}} kebutuhan kompetensi relawan, {{needsMedisTotal}} tenaga medis, dan {{needsPosyanCount}} Posyan (maks 2 kalurahan/Posyan).",
      "Standar Sphere 2018 (BERSUMBER) menghitung kebutuhan air bersih {{needsWaterLiters}} L/hari, ruang hunian {{needsShelterSqm}} m², dan {{needsLatrines}} jamban; {{needsUnknownUnits}} unit berkapasitas unknown tidak dihitung tersedia.",
    ],
    factPills: [
      { key: "needsPosyanCount", label: "Posyan Dibutuhkan" },
      { key: "needsRelawanTotal", label: "Kompetensi Relawan" },
      { key: "needsWaterLiters", label: "Air Bersih (Sphere)", suffix: " L/hari" },
      { key: "needsUnknownUnits", label: "Unit Unknown (Tidak Dihitung)" },
    ],
    keyTakeaway: "Setiap angka kebutuhan dapat diaudit rumusnya dan jujur terhadap kekosongan data.",
  },
  {
    bab: 10,
    targetTime: "09:30",
    title: "Kelas Respons C, Poskorda dibentuk",
    roleId: "pimpinan_pdm_sleman",
    screenLabel: "/kelas-respons",
    moduleIds: ["kelas", "posko"],
    steps: [
      {
        route: "/kelas-respons",
        roleId: "pimpinan_pdm_sleman",
        spotlightSelector: '[data-testid="kelas-respons-badge"]',
        spotlightLabel: "Kelas Respons C (Daerah) — Gaya Visual Terpisah dari Warna Siaga",
      },
    ],
    narrativeTemplates: [
      "Dengan rasio kecukupan daerah {{kelasCRasioDaerahPct}}% (≥ 80%), sistem mengusulkan Kelas Respons {{kelasCName}} (Skala {{kelasCSkala}} · Internal MDMC).",
      "Persetujuan oleh PDM Sleman otomatis menyusun draf SK {{kelasCPoskorType}} berwatermark DRAF · SIMULASI dan memicu pengerahan cepat QRD.",
    ],
    factPills: [
      { key: "kelasCName", label: "Kelas Respons", format: "text" },
      { key: "kelasCRasioDaerahPct", label: "Rasio Cukup Daerah", format: "pct" },
      { key: "kelasCPoskorType", label: "Pos Komando", format: "text" },
    ],
    keyTakeaway: "Penentuan skala objektif dan langsung menghasilkan dokumen administratif siap tanda tangan.",
  },
  {
    bab: 11,
    targetTime: "10:00",
    title: "Unit terdekat bergerak",
    roleId: "operator_sleman",
    screenLabel: "/qrd",
    moduleIds: ["qrd"],
    steps: [
      {
        route: "/qrd",
        roleId: "operator_sleman",
        spotlightSelector: '[data-testid="qrd-why-panel"]',
        spotlightLabel: "Quick Response Dispatch (≤ 5 Detik) & Panel Mengapa Unit Ini?",
      },
    ],
    narrativeTemplates: [
      "Quick Response Dispatch (QRD) menyeleksi {{qrdUnitCount}} unit persyarikatan terdekat (MDMC, RS PKU, dan AUM kesehatan) dalam waktu eksekusi {{qrdElapsedMs}} ms (≤ 5.000 ms).",
      "Setiap unit disertai alasan jarak, estimasi menit tempuh, kapasitas tersedia, serta draf Surat Tugas relawan siap cetak.",
    ],
    factPills: [
      { key: "qrdUnitCount", label: "Unit Terpilih QRD" },
      { key: "qrdElapsedMs", label: "Waktu Hitung QRD", suffix: " ms" },
    ],
    keyTakeaway: "Bantuan diterjunkan paling cepat dan efisien dengan rekam jejak tugas yang jelas.",
  },
  {
    bab: 12,
    targetTime: "10:40",
    title: "Hoaks \"Merapi erupsi besar\"",
    roleId: "operator_sleman",
    screenLabel: "/meal (Data-Informasi)",
    moduleIds: ["meal"],
    steps: [
      {
        route: "/meal?tab=hoax",
        roleId: "operator_sleman",
        clickSelectors: ['[data-testid="meal-tab-hoax"]'],
        spotlightSelector: '[data-testid="meal-tab-hoax"]',
        spotlightLabel: "Panel Data-Informasi & Klarifikasi Hoaks Cepat",
      },
    ],
    narrativeTemplates: [
      "Bagian Data-Informasi mendeteksi isu {{hoaxTitle}} yang beredar melalui {{hoaxChannel}}.",
      "Unit {{hoaxUnit}} segera menyusun draf klarifikasi terverifikasi merujuk status resmi PVMBG/BMKG agar warga dan relawan tidak panik.",
    ],
    factPills: [
      { key: "hoaxFactStatus", label: "Status Verifikasi", format: "text" },
      { key: "hoaxUnit", label: "Unit Klarifikasi", format: "text" },
    ],
    keyTakeaway: "Pengendalian informasi di lapangan menjadi bagian dari sistem komando.",
  },
  {
    bab: 13,
    targetTime: "11:30",
    title: "Posyan dibuka di amal usaha",
    roleId: "operator_sleman",
    screenLabel: "/posko (Posyan)",
    moduleIds: ["posko"],
    steps: [
      {
        route: "/posko?tab=posyan",
        roleId: "operator_sleman",
        clickSelectors: ['[data-testid="posko-tab-posyan"]'],
        spotlightSelector: '[data-testid="posko-tab-posyan"]',
        spotlightLabel: "Posyan di Aset AUM Aman — Maks 2 Kalurahan & Psikososial 8–20",
      },
    ],
    narrativeTemplates: [
      "Pos Pelayanan dibuka di amal usaha Muhammadiyah yang terverifikasi aman di luar poligon bahaya untuk melayani kebutuhan {{needsPosyanCount}} titik Posyan.",
      "Validasi sistem menegakkan batas Pedoman 2019: maksimal 2 kalurahan per Posyan (ditolak HTTP 422 bila berlebih) dan tim psikososial 8–20 relawan.",
    ],
    factPills: [
      { key: "needsPosyanCount", label: "Target Posyan" },
      { key: "kelasCPoskorType", label: "Induk Koordinasi", format: "text" },
    ],
    keyTakeaway: "Standar layanan Pedoman dijaga langsung oleh validasi sistem.",
  },
  {
    bab: 14,
    targetTime: "13:00",
    title: "Banjir Opak meluas ke Bantul",
    roleId: "operator_bantul",
    screenLabel: "/dampak (Peta & Gabungan DIY)",
    moduleIds: ["peta", "dampak"],
    steps: [
      {
        route: "/dampak",
        roleId: "operator_bantul",
        spotlightSelector: '[data-testid="impact-affected"]',
        spotlightLabel: "Dampak Gabungan 2 Kabupaten (Sleman + Bantul) dari Satu Sumber Fakta",
      },
    ],
    narrativeTemplates: [
      "Banjir Kali Opak & Oyo menambah {{bantulKalurahanCount}} kalurahan di Bantul ({{bantulAffected}} jiwa terdampak, {{bantulDisplaced}} pengungsi, {{bantulAreaKm2}} km²).",
      "Total dampak gabungan DIY kini mencapai {{combinedKalurahanCount}} kalurahan di {{combinedKabupatenCount}} kabupaten: {{combinedAffected}} jiwa terdampak dan {{combinedDisplaced}} pengungsi ({{combinedAreaKm2}} km²).",
    ],
    factPills: [
      { key: "combinedKabupatenCount", label: "Kabupaten Terdampak" },
      { key: "combinedKalurahanCount", label: "Total Kalurahan" },
      { key: "combinedAffected", label: "Total Terdampak", suffix: " jiwa" },
      { key: "combinedDisplaced", label: "Total Pengungsi", suffix: " jiwa" },
    ],
    keyTakeaway: "Eskalasi skala berjalan dinamis saat situasi lapangan memburuk.",
  },
  {
    bab: 15,
    targetTime: "13:20",
    title: "Kelas B disahkan PWM, Poskorwil",
    roleId: "pimpinan_pwm",
    screenLabel: "/kelas-respons → /jalur",
    moduleIds: ["kelas", "posko", "jalur"],
    steps: [
      {
        route: "/kelas-respons",
        roleId: "pimpinan_pwm",
        spotlightSelector: '[data-testid="kelas-respons-badge"]',
        spotlightLabel: "Eskalasi Kelas B (Skala Wilayah DIY) — Disahkan PWM DIY",
      },
    ],
    narrativeTemplates: [
      "Karena {{kelasBKabupatenCount}} kabupaten terdampak dan rasio kecukupan daerah turun ke {{kelasBRasioDaerahPct}}% (< 80%), PWM DIY mengesahkan kenaikan ke Kelas Respons {{kelasBName}} (Skala {{kelasBSkala}}).",
      "Poskorwil aktif di lokasi AUM aman dan MDMC PWM DIY mengirim koordinasi tawaran asistensi ke MDMC PP tanpa pengambilalihan sepihak.",
    ],
    factPills: [
      { key: "kelasBName", label: "Kelas Aktif", format: "text" },
      { key: "kelasBKabupatenCount", label: "Kabupaten Terdampak" },
      { key: "kelasBRasioDaerahPct", label: "Rasio Cukup Daerah", format: "pct" },
      { key: "kelasBRasioWilayahPct", label: "Rasio Cukup Wilayah", format: "pct" },
    ],
    keyTakeaway: "Kenaikan kewenangan dari Daerah ke Wilayah hingga koordinasi ke Pusat berjalan mulus.",
  },
  {
    bab: 16,
    targetTime: "14:00",
    title: "Relawan lintas daerah dan ortom",
    roleId: "ketua_mdmc_diy",
    screenLabel: "/posko (Relawan)",
    moduleIds: ["posko"],
    steps: [
      {
        route: "/posko?tab=relawan",
        roleId: "ketua_mdmc_diy",
        clickSelectors: ['[data-testid="posko-tab-relawan"]'],
        spotlightSelector: '[data-testid="posko-tab-relawan"]',
        spotlightLabel: "Relawan Lintas PDM & Ortom — 3 Syarat Wajib Bertugas",
      },
    ],
    narrativeTemplates: [
      "Poskorwil mengerahkan dukungan dari {{supportingUnitsCount}} unit lintas PDM dan ortom menuju {{targetKabupatenCount}} kabupaten terdampak.",
      "Status relawan ditahan sebelum menjadi 'bertugas' hingga 3 syarat Pedoman terpenuhi: Surat Tugas terbit, pemeriksaan kesehatan, dan orientasi keselamatan.",
    ],
    factPills: [
      { key: "supportingUnitsCount", label: "Unit Pendukung Lintas PDM/Ortom" },
      { key: "targetKabupatenCount", label: "Kabupaten Tujuan" },
    ],
    keyTakeaway: "Keselamatan dan kesiapan relawan terlindungi sebelum masuk zona bencana.",
  },
  {
    bab: 17,
    targetTime: "15:00",
    title: "Lazismu dan logistik",
    roleId: "lazismu_diy",
    secondaryRoleId: "logistik_bantul",
    screenLabel: "/lazismu",
    moduleIds: ["lazismu"],
    steps: [
      {
        route: "/lazismu",
        roleId: "lazismu_diy",
        spotlightSelector: '[data-testid="lazismu-daily-public-report"]',
        spotlightLabel: "Lazismu DIY — Rekening Fiktif SIMULASI, Laporan Publik Harian, & Audit LPPK",
      },
    ],
    narrativeTemplates: [
      "Penghimpunan dana bencana mengalir melalui rekening fiktif {{lazismuRekening}} dengan penerimaan {{lazismuCashIdr}} dan {{lazismuNaturaPackages}} paket natura (SIMULASI).",
      "Laporan publik harian siap cetak langsung diperbarui dengan status Diaudit LPPK: {{lazismuAuditLppk}} serta tembusan otomatis ke MDMC PP dan Lazismu Pusat.",
    ],
    factPills: [
      { key: "lazismuCashIdr", label: "Donasi Uang (SIMULASI)", format: "idr" },
      { key: "lazismuNaturaPackages", label: "Paket Natura", suffix: " paket" },
      { key: "lazismuAuditLppk", label: "Diaudit LPPK", format: "text" },
    ],
    keyTakeaway: "Transparansi keuangan One Muhammadiyah One Response (OMOR) terjaga sejak hari pertama.",
  },
  {
    bab: 18,
    targetTime: "16:30",
    title: "Suara warga dan kelompok rentan",
    roleId: "koordinator_sleman",
    screenLabel: "/meal",
    moduleIds: ["meal"],
    steps: [
      {
        route: "/meal",
        roleId: "koordinator_sleman",
        spotlightSelector: '[data-testid="meal-fikih-citation"]',
        spotlightLabel: "Antrean Umpan Balik Warga MEAL & Kutipan Fikih Kebencanaan",
      },
    ],
    narrativeTemplates: [
      "Keluhan warga dari {{mealPosyan}} mengenai {{mealTopic}} masuk ke antrean akuntabilitas MEAL untuk tindak lanjut langsung.",
      "Prioritas layanan bagi lansia, disabilitas, ibu hamil, dan anak mengacu pada kutipan {{mealFikihRef}} (Fikih Kebencanaan Munas Tarjih XXIX).",
    ],
    factPills: [
      { key: "mealPosyan", label: "Sumber Posyan", format: "text" },
      { key: "mealFikihRef", label: "Rujukan Fikih", format: "text" },
    ],
    keyTakeaway: "Respons berorientasi pada martabat penyintas, bukan sekadar distribusi barang.",
  },
  {
    bab: 19,
    targetTime: "19:00",
    title: "Rapat harian dan SITREP #1",
    roleId: "ketua_mdmc_diy",
    secondaryRoleId: "pimpinan_pwm",
    screenLabel: "/sitrep",
    moduleIds: ["sitrep"],
    steps: [
      {
        route: "/sitrep",
        roleId: "ketua_mdmc_diy",
        spotlightSelector: '[data-testid="sitrep-metric-affected"]',
        spotlightLabel: "SITREP #1 Format MDMC Bagian A–L & Versi WA (≤ 1.500 Karakter)",
      },
    ],
    narrativeTemplates: [
      "Setelah rapat koordinasi harian ditutup, sistem menyusun SITREP #{{sitrepNumber}} lengkap {{sitrepSectionCount}} bagian (A–L) beserta versi WhatsApp ringkas (batas ≤ {{sitrepWaMaxChars}} karakter).",
      "Seluruh angka SITREP identik dengan layar: {{combinedKalurahanCount}} kalurahan, {{combinedAffected}} jiwa terdampak, dan {{combinedDisplaced}} pengungsi (SIMULASI).",
    ],
    factPills: [
      { key: "sitrepNumber", label: "Nomor SITREP", suffix: " (A–L)" },
      { key: "combinedAffected", label: "Terdampak (SITREP)", suffix: " jiwa" },
      { key: "combinedDisplaced", label: "Pengungsi (SITREP)", suffix: " jiwa" },
      { key: "sitrepWaMaxChars", label: "Batas Versi WA", suffix: " kar" },
    ],
    keyTakeaway: "Menghemat jam kerja relawan data-informasi tanpa mengorbankan konsistensi angka.",
  },
  {
    bab: 20,
    targetTime: "21:30",
    title: "Malam: gempa M5,9 dan sinyal putus",
    roleId: "operator_diy",
    screenLabel: "/qrd (Mode Sinyal Putus & Radio)",
    moduleIds: ["qrd"],
    steps: [
      {
        route: "/qrd?scenario=gempa_bantul&comms=sinyal_putus",
        roleId: "operator_diy",
        spotlightSelector: '[data-testid="qrd-radio-panel"]',
        spotlightLabel: "Gempa M5,9 Bantul — QRD ≤ 5 Detik & Mode Sinyal Putus (Naskah Radio)",
      },
    ],
    narrativeTemplates: [
      "Gempa bumi simulasi magnitudo M{{quakeMagnitude}} kedalaman {{quakeDepthKm}} km mengguncang Bantul; QRD merespons dalam {{qrdQuakeElapsedMs}} ms (≤ 5.000 ms).",
      "Saat jaringan seluler terputus ({{quakeCommsStatus}}), sistem otomatis mengaktifkan Mode Sinyal Putus dan menyiapkan naskah siaran radio di kanal {{radioChannel}}.",
    ],
    factPills: [
      { key: "quakeMagnitude", label: "Magnitudo Gempa", suffix: " M" },
      { key: "qrdQuakeElapsedMs", label: "Respons QRD", suffix: " ms" },
      { key: "radioChannel", label: "Kanal Radio", format: "text" },
    ],
    keyTakeaway: "Sistem tetap berguna di kondisi darurat paling ekstrem saat internet padam.",
  },
] as const;

export const TOUR_CHAPTER_CAUSE_EFFECT: Record<number, TourCauseEffect> = {
  1: {
    trigger: "Sensor curah hujan lereng Merapi melonjak pada dini hari (SIMULASI).",
    systemAction: "Peta DIY menandai koridor sungai hulu & proyeksi hujan 6 jam.",
    decisionImpact: "Operator DIY mengaktifkan pemantauan koridor rawan sejak awal.",
  },
  2: {
    trigger: "Ambang hujan lereng & peluang 6 jam melewati batas Waspada/Siaga.",
    systemAction: "Mesin Siaga menaikkan status Internal MDMC (Oranye) terpisah dari Status Resmi.",
    decisionImpact: "MDMC DIY bersiap dini tanpa mengklaim status resmi BMKG/BNPB.",
  },
  3: {
    trigger: "Aturan korpus masih berstatus USULAN sebelum operasi dimulai.",
    systemAction: "Pimpinan memverifikasi kutipan & mengesahkan aturan demo; Pusat mengirim koordinasi.",
    decisionImpact: "Seluruh keputusan operasi berdiri di atas rujukan pasal yang sah.",
  },
  4: {
    trigger: "Status Siaga internal memerlukan pengerahan struktur wilayah hingga ranting.",
    systemAction: "PWM menerbitkan Instruksi berjenjang PDM → PCM → PRM (MDMC dilarang 422).",
    decisionImpact: "Garis komando persyarikatan berjalan tertib sesuai SK PP 264/2012.",
  },
  5: {
    trigger: "Salah satu ranting belum mengirim tanda terima instruksi melewati tenggat.",
    systemAction: "Mesin eskalasi otomatis menandai merah & mengangkat notifikasi ke induk langsung.",
    decisionImpact: "Tidak ada PRM/PCM di zona rawan yang terlewat diam-diam.",
  },
  6: {
    trigger: "Aliran lahar dingin menerjang hulu Kali Gendol; relawan melapor via HP.",
    systemAction: "Laporan HP relawan terkirim ke Pusdalops → diverifikasi Koordinator → peta & QRD aktif.",
    decisionImpact: "Verifikasi berjenjang mencegah pengerahan salah sasaran.",
  },
  7: {
    trigger: "Laporan lapangan terverifikasi memicu kaji cepat 3–12 jam terstruktur.",
    systemAction: "Operator mengisi Asesmen I–X (termasuk Bag. VIII AUM) & mengirim Lapor Naik.",
    decisionImpact: "PWM DIY hingga MDMC PP memperoleh data kaji cepat seragam.",
  },
  8: {
    trigger: "Poligon bahaya lahar dingin memotong permukiman koridor lereng Merapi.",
    systemAction: "Interseksi spasial Turf.js menghitung warga terdampak, pengungsi, & rentang ±20%.",
    decisionImpact: "Pimpinan melihat skala dampak sekaligus batas ketidakpastiannya.",
  },
  9: {
    trigger: "Data dampak Sleman perlu diterjemahkan menjadi sumber daya operasional nyata.",
    systemAction: "Mesin Kebutuhan menghitung 10 kompetensi, 4 SPM Sphere 2018, & menandai unit unknown.",
    decisionImpact: "Perencanaan posko & logistik transparan, teraudit, dan jujur data.",
  },
  10: {
    trigger: "Evaluasi rasio kecukupan daerah memenuhi ambang skala Daerah.",
    systemAction: "Sistem mengusulkan Kelas C (Internal MDMC) & menyusun draf SK Poskorda.",
    decisionImpact: "PDM Sleman mengesahkan Poskorda dengan dokumen administratif siap cetak.",
  },
  11: {
    trigger: "Poskorda aktif membutuhkan unit pertolongan & medis secepat mungkin.",
    systemAction: "QRD menyeleksi unit MDMC, RS PKU, & AUM terdekat (≤ 5 dtk) + draf Surat Tugas.",
    decisionImpact: "Tim lapangan bergerak cepat dengan dasar tugas & rute terukur.",
  },
  12: {
    trigger: "Kabar bohong erupsi besar beredar di grup pesan dan memicu kepanikan warga.",
    systemAction: "Panel Data-Informasi menyusun klarifikasi cepat merujuk status resmi PVMBG/BMKG.",
    decisionImpact: "Informasi lapangan terkendali dan relawan tetap fokus menyelamatkan warga.",
  },
  13: {
    trigger: "Pengungsi memerlukan titik pelayanan dasar yang aman dan sesuai standar.",
    systemAction: "Posyan dibuka di aset AUM di luar zona bahaya (validasi maks 2 kalurahan/Posyan).",
    decisionImpact: "Standar layanan Pedoman MDMC 2019 terjaga otomatis oleh sistem.",
  },
  14: {
    trigger: "Hujan lebat di DAS Opak–Oyo meluaskan banjir ke wilayah Kabupaten Bantul.",
    systemAction: "Sistem menggabungkan dampak spasial Sleman + Bantul dari satu sumber fakta.",
    decisionImpact: "Skala gabungan 2 kabupaten langsung terdeteksi untuk evaluasi ulang.",
  },
  15: {
    trigger: "Dua kabupaten terdampak menurunkan rasio kecukupan daerah di bawah ambang.",
    systemAction: "PWM DIY mengesahkan eskalasi ke Kelas Respons B (Poskorwil) & koordinasi Pusat.",
    decisionImpact: "Kenaikan kendali dari Daerah ke Wilayah berlangsung mulus & terukur.",
  },
  16: {
    trigger: "Operasi lintas kabupaten membutuhkan mobilisasi relawan lintas PDM & Ortom.",
    systemAction: "Sistem memeriksa 3 syarat wajib relawan sebelum mengaktifkan status bertugas.",
    decisionImpact: "Keselamatan, kesehatan, dan legalitas tugas relawan terlindungi.",
  },
  17: {
    trigger: "Penghimpunan dana kemanusiaan & logistik mulai mengalir melalui Lazismu DIY.",
    systemAction: "Donasi rekening fiktif SIMULASI dicatat ke laporan publik harian & tembusan Pusat.",
    decisionImpact: "Akuntabilitas keuangan OMOR dan status audit LPPK transparan sejak hari ke-1.",
  },
  18: {
    trigger: "Warga penyintas menyampaikan kebutuhan khusus lansia & kelompok rentan.",
    systemAction: "Antrean MEAL mencatat keluhan & menautkan prioritas Fikih Kebencanaan Tarjih.",
    decisionImpact: "Respons kemanusiaan menjaga martabat penyintas, bukan sekadar distribusi barang.",
  },
  19: {
    trigger: "Rapat evaluasi harian ditutup dan pimpinan butuh laporan situasi baku.",
    systemAction: "SITREP #1 A–L & versi WhatsApp (≤ 1.500 kar) dirangkai otomatis dari facts.ts.",
    decisionImpact: "Angka laporan harian 100% identik dengan layar & siap dikirim berjenjang.",
  },
  20: {
    trigger: "Gempa malam M5,9 mengguncang Bantul saat jaringan seluler terputus.",
    systemAction: "HP relawan masuk Mode Luring Antre Radio; QRD menyiapkan naskah ORARI/RAPI ≤ 5 dtk.",
    decisionImpact: "Komando darurat tetap beroperasi penuh meski internet & seluler padam.",
  },
};

export const TOUR_MOBILE_SPLIT_CHAPTERS: Readonly<
  Record<number, TourMobileSplitConfig>
> = {
  6: { presetId: "lahar_gendol", offlineSignalMode: false },
  7: { presetId: "lahar_gendol", offlineSignalMode: false },
  20: { presetId: "gempa_bantul", offlineSignalMode: true },
};

export function getChapterCauseEffect(bab: number): TourCauseEffect {
  return (
    TOUR_CHAPTER_CAUSE_EFFECT[bab] ?? {
      trigger: "Peristiwa lapangan terdeteksi dalam skenario simulasi.",
      systemAction: "MDIS memproses data secara deterministik dari satu sumber fakta.",
      decisionImpact: "Pimpinan memperoleh rekomendasi transparan berbasis aturan.",
    }
  );
}

export function getTourChapter(bab: number): TourChapterConfig | undefined {
  return TOUR_CHAPTERS.find((c) => c.bab === bab);
}

export function formatFactValue(
  key: string,
  value: string | number | boolean | string[],
  hintFormat?: "number" | "idr" | "pct" | "text"
): string {
  if (Array.isArray(value)) {
    return value.join(", ");
  }
  if (typeof value === "boolean") {
    return value ? "Ya" : "Tidak";
  }
  if (typeof value === "number") {
    if (hintFormat === "idr" || key.toLowerCase().includes("cashidr")) {
      return `Rp ${value.toLocaleString("id-ID")}`;
    }
    if (hintFormat === "pct") {
      return `${value.toLocaleString("id-ID")}%`;
    }
    return value.toLocaleString("id-ID");
  }
  return value;
}

/**
 * Merender templat narasi dari facts.ts (AGENTS.md §4.5 — Satu Dunia, Satu Angka).
 * ATURAN MUTLAK:
 * - Placeholder yang nilainya tidak tersedia, undefined, NaN, atau string kosong
 *   TIDAK BOLEH tampil sebagai 0, NaN, undefined, atau "..."; seluruh baris ditahan.
 */
export function renderNarrativeLines(
  templates: readonly string[],
  facts: Record<string, string | number | boolean | string[]>
): string[] {
  const placeholderRegex = /\{\{([a-zA-Z0-9_.-]+)\}\}/g;
  const output: string[] = [];

  for (const tpl of templates) {
    let missingAny = false;
    const rendered = tpl.replace(placeholderRegex, (_match, rawKey: string) => {
      const val = facts[rawKey];
      if (val === undefined || val === null) {
        missingAny = true;
        return "";
      }
      if (typeof val === "number" && (Number.isNaN(val) || !Number.isFinite(val))) {
        missingAny = true;
        return "";
      }
      if (typeof val === "string" && (val.trim().length === 0 || val.trim() === "...")) {
        missingAny = true;
        return "";
      }
      if (Array.isArray(val) && val.length === 0) {
        missingAny = true;
        return "";
      }
      return formatFactValue(rawKey, val);
    });

    if (!missingAny && rendered.trim().length > 0) {
      output.push(rendered);
    }
  }

  return output;
}

/** Protokol pesan postMessage antara Stage.tsx (parent) dan TourStageBridge (iframe) */
export type StageToIframeMessage =
  | { type: "stage:ping" }
  | {
      type: "spotlight:focus";
      requestId: string;
      selector: string;
      timeoutMs?: number;
    }
  | { type: "spotlight:clear" }
  | {
      type: "step:click";
      requestId: string;
      selector: string;
      timeoutMs?: number;
    }
  | {
      type: "step:scroll";
      requestId: string;
      selector?: string;
      top?: number;
      timeoutMs?: number;
    };

export interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export type IframeToStageMessage =
  | {
      type: "stage:ready";
      path: string;
      search: string;
      role: string;
    }
  | {
      type: "spotlight:rect";
      requestId: string;
      found: boolean;
      selector: string;
      rect?: SpotlightRect;
      viewport?: { width: number; height: number };
    }
  | {
      type: "step:ack";
      requestId: string;
      action: "click" | "scroll";
      ok: boolean;
      selector?: string;
    };

/** Protokol BroadcastChannel antara Player.tsx dan Notes.tsx */
export type PresenterChannelMessage =
  | {
      type: "tour:state";
      view: "chapter" | "summary";
      bab: number;
      title: string;
      targetTime: string;
      worldTime: string;
      hhmm: string;
      roleId: RoleId;
      playing: boolean;
      speed: 0.75 | 1 | 1.5;
      takeover: boolean;
      fallbacks: number;
      fingerprint: string;
      facts: Record<string, string | number | boolean | string[]>;
    }
  | { type: "notes:hello" }
  | {
      type: "notes:command";
      action: "prev" | "next" | "togglePlay" | "goto" | "summary" | "replay";
      bab?: number;
    };
