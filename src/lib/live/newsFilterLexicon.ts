/**
 * Kamus Saringan Berita 2-Tingkat MDIS (Fase N13-1)
 *
 * Seluruh entri dinormalisasi (lowercase, tanda baca berlebih dibersihkan)
 * dan dicocokkan menggunakan pencocokan frasa utuh / batas kata agar bebas
 * false positive parsial (mis. "rp" tidak pernah cocok dengan "terputus").
 */

// ---------------------------------------------------------------------------
// 2.1 Hard Reject (Langsung ditolak -> DITOLAK_NON_KEJADIAN)
// ---------------------------------------------------------------------------

export const HARD_REJECT_METAPHOR: readonly string[] = [
  "banjir promo",
  "banjir diskon",
  "banjir orderan",
  "banjir pesanan",
  "banjir gol",
  "banjir pujian",
  "banjir hujatan",
  "banjir kritikan",
  "banjir air mata",
  "banjir darah",
  "gempa politik",
  "tsunami politik",
  "tsunami trofi",
  "badai cedera",
  "badai phk",
  "badai kritik",
  "kebakaran jenggot",
  "api semangat",
  "gunung utang",
  "longsor harga",
  "kekeringan ide",
  "kekeringan gol",
] as const;

export const HARD_REJECT_CEREMONIAL: readonly string[] = [
  "simulasi",
  "simulasi bencana",
  "gladi",
  "gladi bersih",
  "gladi lapang",
  "apel",
  "apel siaga",
  "apel gelar pasukan",
  "latihan gabungan",
  "pelatihan",
  "pelatihan relawan",
  "workshop",
  "seminar",
  "webinar",
  "bimtek",
  "fgd",
  "diklat",
  "sosialisasi",
  "sosialisasi kebencanaan",
  "rakor",
  "penyuluhan",
  "jambore",
  "lomba",
] as const;

/** Kata anggaran yang menjadi Hard Reject tegas bila muncul di judul TANPA bukti kejadian aktual di judul. */
export const HARD_REJECT_BUDGET_NO_EVENT: readonly string[] = [
  "anggaran",
  "gunakan rp",
  "apbd",
  "apbn",
  "btt",
  "dana",
  "rp",
  "juta",
  "miliar",
  "triliun",
] as const;

/** Khusus `destana`: ditolak hanya jika tidak ada satupun Event Verb atau Impact Cue. */
export const CONDITIONAL_HARD_REJECT_DESTANA = "destana" as const;

export const HARD_REJECT_ARCHIVE: readonly string[] = [
  "dari media",
  "kliping",
  "mengenang",
  "peringatan tahunan",
  "setahun lalu",
  "dua tahun lalu",
  "kilas balik",
  "napak tilas",
  "sejarah bencana",
  "dokumenter",
  "arsip berita",
  "hasil pemeriksaan",
  "lhp bpk",
  "rekapitulasi tahunan",
  "statistik tahun",
  "dua dasawarsa gempa",
] as const;

/** Penghijauan, penanaman pohon, & infrastruktur preventif (non-kejadian bencana aktif). */
export const HARD_REJECT_PREVENTION_INFRA: readonly string[] = [
  "penanaman pohon",
  "menanam pohon",
  "tanam pohon",
  "penanaman bibit",
  "tanam bibit",
  "penanaman mangrove",
  "tanam mangrove",
  "penanaman",
  "penghijauan",
  "reboisasi",
  "konservasi",
  "normalisasi sungai",
  "keruk sungai",
  "pengerukan",
  "pengerukan sungai",
  "bersih sungai",
  "giat bersih",
  "gotong royong",
  "kerja bakti",
  "bangun talud",
  "pembangunan talud",
  "perkuat tanggul",
  "perbaikan drainase",
  "sumur resapan",
  "pasang ews",
  "pemasangan ews",
] as const;

/** Pencegahan, mitigasi, imbauan umum, kawasan rawan, prakiraan, & seremonial donasi. */
export const HARD_REJECT_MITIGATION_ADVISORY: readonly string[] = [
  "cegah",
  "mencegah",
  "pencegahan",
  "cegah longsor",
  "cegah tanah longsor",
  "cegah banjir",
  "cegah karhutla",
  "cegah kekeringan",
  "cegah abrasi",
  "cegah bencana",
  "mencegah longsor",
  "mencegah tanah longsor",
  "mencegah banjir",
  "mencegah karhutla",
  "mencegah kekeringan",
  "pencegahan longsor",
  "pencegahan banjir",
  "pencegahan bencana",
  "antisipasi",
  "mengantisipasi",
  "mitigasi",
  "mitigasi potensi",
  "siagakan",
  "bersiaga",
  "kesiapsiagaan",
  "perkuat kesiapsiagaan",
  "perkuat sistem mitigasi",
  "apel kesiapsiagaan",
  "budaya tangguh bencana",
  "upaya menekan",
  "minimalisir",
  "kurangi risiko",
  "mengurangi risiko",
  "tangkal",
  "hadapi musim",
  "imbau",
  "mengimbau",
  "imbauan",
  "ingatkan warga",
  "minta warga waspada",
  "waspadai potensi",
  "rawan longsor",
  "rawan banjir",
  "zona merah",
  "peta rawan",
  "titik rawan",
  "prediksi cuaca",
  "prakiraan cuaca",
  "potensi hujan",
  "serahkan donasi",
  "salurkan donasi",
  "penyerahan bantuan rumah",
] as const;

/** Gabungan frasa pencegahan, mitigasi, penghijauan, & imbauan (backward-compatible export). */
export const HARD_REJECT_PREVENTION: readonly string[] = [
  ...HARD_REJECT_PREVENTION_INFRA,
  ...HARD_REJECT_MITIGATION_ADVISORY,
] as const;

/** Aturan khusus frasa awal judul pencegahan / mitigasi / imbauan (langsung ditolak DITOLAK_MITIGASI_PENCEGAHAN). */
export const TITLE_PREVENTION_PREFIX_REGEX =
  /^(?:cegah|mencegah|pencegahan|antisipasi|mengantisipasi|atasi|mengatasi|hadapi|menghadapi|waspada|waspadai|siaga\s+hadapi|mitigasi)\b/i;

/** Konflik / kerusuhan sosial (di luar 12 jenis bencana alam InaRISK/MDMC). */
export const HARD_REJECT_NON_NATURAL: readonly string[] = [
  "kerusuhan",
  "pascakerusuhan",
  "bentrokan",
  "tawuran",
  "demonstrasi ricuh",
  "unjuk rasa ricuh",
] as const;

/** Blocklist >= 100 nama negara & kota/wilayah luar negeri (MDIS hanya memetakan bencana wilayah Indonesia & DIY). */
export const FOREIGN_COUNTRY_TERMS: readonly string[] = [
  // Asia Selatan & Asia Timur
  "nepal",
  "kathmandu",
  "india",
  "mumbai",
  "new delhi",
  "delhi",
  "assam",
  "kerala",
  "pakistan",
  "karachi",
  "lahore",
  "islamabad",
  "bangladesh",
  "dhaka",
  "sri lanka",
  "kolombo",
  "colombo",
  "maladewa",
  "maldives",
  "bhutan",
  "afghanistan",
  "kabul",
  "china",
  "tiongkok",
  "beijing",
  "shanghai",
  "guangdong",
  "sichuan",
  "hunan",
  "hong kong",
  "makau",
  "taiwan",
  "taipei",
  "jepang",
  "japan",
  "tokyo",
  "osaka",
  "kyushu",
  "hokkaido",
  "noto",
  "fukushima",
  "korea selatan",
  "south korea",
  "seoul",
  "busan",
  "korea utara",
  "pyongyang",
  "mongolia",
  // Asia Tenggara (non-Indonesia) & Oseania
  "filipina",
  "philippines",
  "manila",
  "cebu",
  "luzon",
  "mindanao",
  "vietnam",
  "hanoi",
  "ho chi minh",
  "quang ngai",
  "da nang",
  "malaysia",
  "kuala lumpur",
  "sabah",
  "sarawak",
  "johor",
  "kelantan",
  "terengganu",
  "thailand",
  "bangkok",
  "chiang mai",
  "hat yai",
  "myanmar",
  "yangon",
  "mandalay",
  "kamboja",
  "cambodia",
  "phnom penh",
  "laos",
  "vientiane",
  "singapura",
  "singapore",
  "brunei",
  "timor leste",
  "dili",
  "papua nugini",
  "papua new guinea",
  "port moresby",
  "australia",
  "sydney",
  "melbourne",
  "queensland",
  "selandia baru",
  "new zealand",
  "auckland",
  "fiji",
  "vanuatu",
  "tonga",
  // Timur Tengah & Afrika
  "turki",
  "turkey",
  "istanbul",
  "ankara",
  "suriah",
  "syria",
  "damaskus",
  "iran",
  "teheran",
  "irak",
  "iraq",
  "baghdad",
  "palestina",
  "palestine",
  "gaza",
  "israel",
  "lebanon",
  "beirut",
  "yordania",
  "jordan",
  "arab saudi",
  "saudi arabia",
  "riyadh",
  "jeddah",
  "yaman",
  "yemen",
  "oman",
  "uni emirat arab",
  "dubai",
  "abu dhabi",
  "qatar",
  "kuwait",
  "mesir",
  "egypt",
  "kairo",
  "maroko",
  "morocco",
  "libya",
  "aljazair",
  "tunisia",
  "sudan",
  "ethiopia",
  "kenya",
  "somalia",
  "nigeria",
  "afrika selatan",
  "south africa",
  "mozambik",
  "madagaskar",
  // Eropa & Rusia
  "inggris",
  "britania",
  "united kingdom",
  "london",
  "spanyol",
  "spain",
  "madrid",
  "valencia",
  "italia",
  "italy",
  "roma",
  "sicilia",
  "prancis",
  "france",
  "paris",
  "jerman",
  "germany",
  "berlin",
  "belanda",
  "netherlands",
  "amsterdam",
  "belgia",
  "swiss",
  "austria",
  "portugal",
  "lisbon",
  "yunani",
  "greece",
  "athena",
  "polandia",
  "ukraina",
  "ukraine",
  "kyiv",
  "rusia",
  "russia",
  "moskow",
  "moscow",
  "kamchatka",
  "norwegia",
  "swedia",
  "finlandia",
  "islandia",
  // Amerika
  "amerika serikat",
  "united states",
  "california",
  "los angeles",
  "texas",
  "florida",
  "hawaii",
  "alaska",
  "new york",
  "kanada",
  "canada",
  "meksiko",
  "mexico",
  "brasil",
  "brazil",
  "chili",
  "chile",
  "argentina",
  "kolombia",
  "colombia",
  "peru",
  "ekuador",
  "ecuador",
  "venezuela",
  "kuba",
  "haiti",
] as const;

/** Pola regex dinamis untuk aktivitas pencegahan/penghijauan (termasuk angka di tengah, mis. "Tanam 6.260 Pohon"). */
export const PREVENTION_REGEX_RULES: ReadonlyArray<{
  label: string;
  regex: RegExp;
}> = [
  {
    label: "penanaman pohon/bibit",
    regex:
      /\b(?:me|pe)?nanam(?:an)?(?:\s+[a-z0-9]+){0,5}\s+(?:pohon|bibit|mangrove|bakau|vetiver)\b/i,
  },
  {
    label: "upaya pencegahan bencana",
    regex:
      /\b(?:men)?cegah\s+(?:terjadinya\s+|potensi\s+|ancaman\s+)?(?:bencana|banjir|longsor|tanah\s+longsor|karhutla|kekeringan|abrasi|erupsi)\b/i,
  },
  {
    label: "antisipasi/kesiapsiagaan non-kejadian",
    regex:
      /\b(?:meng)?antisipasi\s+(?:terjadinya\s+|potensi\s+|ancaman\s+|dampak\s+)?(?:bencana|banjir|longsor|tanah\s+longsor|karhutla|kekeringan|cuaca\s+ekstrem|erupsi)\b/i,
  },
  {
    label: "peringatan/refleksi tahunan gempa",
    regex: /\b(?:peringati|peringatan|refleksi)\s+\d+\s+tahun\s+gempa\b/i,
  },
];

/**
 * Daftar kata benda nama bencana yang DILARANG dihitung sebagai Event Verb (anti self-matching bug).
 */
export const HAZARD_NOUNS_EXCLUDED_FROM_VERBS: readonly string[] = [
  "banjir",
  "longsor",
  "gempa",
  "erupsi",
  "tsunami",
  "kekeringan",
  "karhutla",
  "badai",
  "angin kencang",
  "lahar",
] as const;

/** @deprecated Dipertahankan kosong untuk kompatibilitas impor lama; kata benda bencana tidak lagi masuk EVENT_VERBS. */
export const AMBIGUOUS_HAZARD_NOUN_VERBS: readonly string[] = [] as const;

export const HARD_REJECT_CORE_PHRASES: readonly string[] = [
  ...HARD_REJECT_METAPHOR,
  ...HARD_REJECT_CEREMONIAL,
  ...HARD_REJECT_ARCHIVE,
  ...HARD_REJECT_NON_NATURAL,
] as const;

export const HARD_REJECT_PHRASES: readonly string[] = [
  ...HARD_REJECT_CORE_PHRASES,
  ...HARD_REJECT_PREVENTION,
] as const;

export const BLOCKED_DOMAINS: readonly string[] = [
  "bpk.go.id",
  "ppid.",
  "tokopedia.com",
  "shopee.co.id",
  "blibli.com",
  // Perluasan N20-2: pasar daring/lapak dagang bukan penerbit berita (tangkapan RSS nyata memuat artikel
  // "advertorial" pada subdomain toko) — dicocokkan sebagai potongan nama domain/penerbit.
  "qoo10.",
  "lazada.",
  "bukalapak.com",
  "olx.co.id",
  "zalora.",
  "bolasport.com",
  "bola.net",
  "detik.com/sport",
  "kompas.com/bola",
] as const;

// ---------------------------------------------------------------------------
// 2.2 Soft Penalty (Penalti skor kuat: -3 per kecocokan)
// ---------------------------------------------------------------------------

export const SOFT_PENALTY_BUDGET: readonly string[] = [
  "anggaran",
  "dianggarkan",
  "alokasi dana",
  "pagu",
  "apbd",
  "apbn",
  "btt",
  "belanja tidak terduga",
  "dpa",
  "realisasi anggaran",
  "memperkirakan kebutuhan",
  "gunakan rp",
  "rp",
  "juta",
  "miliar",
  "triliun",
  "tender",
  "lelang",
  "pengadaan",
  "klaim asuransi",
  "audit",
] as const;

export const SOFT_PENALTY_POLICY: readonly string[] = [
  "rapat koordinasi",
  "rakor",
  "audiensi",
  "kunjungan kerja",
  "kunker",
  "reses",
  "perda",
  "perbup",
  "pergub",
  "draf",
  "rencana aksi",
  "kajian",
  "studi",
  "penelitian",
  "skripsi",
  "tesis",
  "jurnal",
  "opini",
  "tajuk",
  "editorial",
  "kolom",
] as const;

export const SOFT_PENALTY_POLITICS: readonly string[] = [
  "apresiasi",
  "sindir",
  "desak",
  "soroti",
  "kampanye",
  "pilkada",
  "pemilu",
  "pelantikan",
  "sertijab",
  "rekonstruksi selesai",
  "peresmian jembatan",
  "serah terima huntap",
  "renovasi rampung",
] as const;

export const SOFT_PENALTY_PHRASES: readonly string[] = [
  ...SOFT_PENALTY_BUDGET,
  ...SOFT_PENALTY_POLICY,
  ...SOFT_PENALTY_POLITICS,
] as const;

// ---------------------------------------------------------------------------
// 2.3 Event Verbs (Skor +3 per kecocokan — indikator kejadian aktif)
// ---------------------------------------------------------------------------

export const EVENT_VERBS: readonly string[] = [
  "melanda",
  "landa",
  "menerjang",
  "terjang",
  "menghantam",
  "hantam",
  "mengguyur",
  "guyur",
  "mengguncang",
  "guncang",
  "menggetarkan",
  // N20-6: gaya judul "Gempa Dangkal Berturut-turut Getarkan Wilayah ..." / "Pesisir Digetarkan Gempa".
  "getarkan",
  "digetarkan",
  "merendam",
  "rendam",
  "terendam",
  "menggenangi",
  "genangi",
  "membanjiri",
  "banjiri",
  "meluap",
  "menimbun",
  "menimpa",
  "jebol",
  "ambrol",
  "amblas",
  "runtuh",
  "roboh",
  "robohkan",
  "merobohkan",
  "ambruk",
  "tumbang",
  "tumbangkan",
  "menumbangkan",
  "tersapu",
  "hanyut",
  "terseret",
  "terbakar",
  "melahap",
  "membakar",
  "meletus",
  "menyemburkan",
  "memuntahkan",
  "menggugurkan",
  "meluncur",
  "mengering",
  "menyusut",
  "menutup akses",
  "tutup akses",
  "tutup jalan",
  "tutup jalur",
  "memutus jalur",
  "putus akses",
  "putus jalur",
  "mengisolasi",
  "melumpuhkan",
  "lumpuhkan",
  "diterjang",
  "dilanda",
  "direndam",
  "digenangi",
  "tergenang",
  "ditimbun",
  "tertimbun",
  "ditimpa",
  "tertimpa",
  "disapu",
  "menghanyutkan",
  "dihanyutkan",
  "diseret",
  "diguncang",
  "dihantam",
  "diguyur",
  "dibakar",
  "dilahap",
  // --- Perluasan N20-2 (hasil audit golden set + RSS nyata; lihat docs/AUDIT-FILTER-BERITA.md §5) ---
  // Kerusakan/kehancuran sebagai kata kerja ("Longsor ... Rusak 33 Rumah", "Puting Beliung Hancurkan 70 Rumah")
  "merusak",
  "rusak",
  "menghancurkan",
  "hancurkan",
  "hancur",
  "menghanguskan",
  "hanguskan",
  "hangus",
  "memporak porandakan",
  "porak poranda",
  "luluh lantak",
  // Pengepungan/penyebaran air & api ("Dikepung Banjir", "Api Meluas")
  "mengepung",
  "dikepung",
  "meluas",
  "meluber",
  "luber",
  "menggerus",
  "tergerus",
  // Angin & vulkanik ("Terhempas Angin", "Luncurkan Awan Panas", "Semburkan Lava Pijar")
  "menerbangkan",
  "diterbangkan",
  "terhempas",
  "meluncurkan",
  "luncurkan",
  "melontarkan",
  "semburkan",
  "menyembur",
  // Guncangan gempa ("Gempa Goyang Mentawai")
  "menggoyang",
  "goyang",
  // Api & asap yang menyelimuti ("Karhutla Lahap 40 Hektare ...", "Kabut Asap Selimuti Palembang")
  "lahap",
  "menyelimuti",
  "selimuti",
  "diselimuti",
] as const;

/**
 * Pencocokan morfologi kata kerja kejadian bencana (bentuk aktif `me-`, pasif `di-`/`ter-`,
 * serta bentuk singkat gaya judul berita Indonesia) + pola akses/jalur terputus (N17-1).
 * Kata benda bencana (`banjir`, `longsor`, `gempa`, dll.) tetap TIDAK pernah dicocokkan di sini.
 */
export const EVENT_VERB_MORPHOLOGY_RULES: ReadonlyArray<{
  stem: string;
  regex: RegExp;
}> = [
  { stem: "terjang", regex: /\b(?:me(?:nerjang)|di(?:terjang)|ter(?:terjang)|terjang(?:i|an)?)\b/g },
  { stem: "landa", regex: /\b(?:me(?:landa)|di(?:landa)|landa)\b/g },
  { stem: "rendam", regex: /\b(?:me(?:rendam)|di(?:rendam)|ter(?:rendam)|rendam)\b/g },
  { stem: "genang", regex: /\b(?:meng(?:genangi|genang)|di(?:genangi)|ter(?:genang)|genangi)\b/g },
  { stem: "timbun", regex: /\b(?:me(?:nimbun)|di(?:timbun)|ter(?:timbun)|timbun)\b/g },
  { stem: "timpa", regex: /\b(?:me(?:nimpa)|di(?:timpa)|ter(?:timpa)|timpa)\b/g },
  { stem: "sapu", regex: /\b(?:me(?:nyapu)|di(?:sapu)|ter(?:sapu)|sapu)\b/g },
  { stem: "hanyut", regex: /\b(?:meng(?:hanyutkan)|di(?:hanyutkan)|ter(?:hanyut)|hanyut)\b/g },
  { stem: "seret", regex: /\b(?:me(?:nyeret)|di(?:seret)|ter(?:seret))\b/g },
  { stem: "guncang", regex: /\b(?:meng(?:guncang)|di(?:guncang)|guncang)\b/g },
  { stem: "hantam", regex: /\b(?:meng(?:hantam)|di(?:hantam)|hantam)\b/g },
  { stem: "guyur", regex: /\b(?:meng(?:guyur)|di(?:guyur)|guyur)\b/g },
  { stem: "roboh", regex: /\b(?:me(?:robohkan)|di(?:robohkan)|robohkan|roboh)\b/g },
  { stem: "tumbang", regex: /\b(?:me(?:numbangkan)|di(?:tumbangkan)|tumbangkan|tumbang)\b/g },
  { stem: "bakar", regex: /\b(?:mem(?:bakar)|di(?:bakar)|ter(?:bakar)|me(?:lahap)|di(?:lahap))\b/g },
];

export const ACCESS_DISRUPTION_VERB_REGEX =
  /\b(?:tutup|menutup|ditutup|tertutup|putus|memutus|memutuskan|diputus|lumpuh|melumpuhkan|dilumpuhkan|lumpuhkan)\s+(?:total\s+)?(?:jalur|jalan|akses|jembatan|lintas)(?:\s+(?:nasional|provinsi|utama|sumatera|sumatra|trans|warga))?\b/g;

export function matchEventVerbsWithMorphology(normalizedText: string): string[] {
  if (!normalizedText) return [];
  const baseMatches = matchLexiconPhrases(normalizedText, EVENT_VERBS);
  const results = new Set<string>(baseMatches);

  // Jangan menambahkan token tambahan bila kata/frasa tersebut sudah terwakili di baseMatches
  const coveredTokens = new Set<string>(
    baseMatches.flatMap((m) => normalizeLexiconText(m).split(" "))
  );

  for (const rule of EVENT_VERB_MORPHOLOGY_RULES) {
    rule.regex.lastIndex = 0;
    let m = rule.regex.exec(normalizedText);
    while (m !== null) {
      const surface = m[0].trim();
      if (surface && !results.has(surface) && !coveredTokens.has(surface)) {
        results.add(surface);
        coveredTokens.add(surface);
      }
      m = rule.regex.exec(normalizedText);
    }
  }

  // Pola akses/jalur terputus: menangkap "tutup jalur nasional", "putus akses", "lumpuhkan jalan lintas"
  ACCESS_DISRUPTION_VERB_REGEX.lastIndex = 0;
  let accessMatch = ACCESS_DISRUPTION_VERB_REGEX.exec(normalizedText);
  while (accessMatch !== null) {
    const phrase = accessMatch[0].trim();
    if (phrase) {
      // Hindari penghitungan ganda bila frasa lebih pendek (mis. "tutup jalur" / "tutup jalan") sudah cocok
      for (const existing of Array.from(results)) {
        if (existing !== phrase && phrase.startsWith(`${existing} `)) {
          results.delete(existing);
        }
      }
      results.add(phrase);
    }
    accessMatch = ACCESS_DISRUPTION_VERB_REGEX.exec(normalizedText);
  }

  return Array.from(results);
}

// ---------------------------------------------------------------------------
// 2.4 Impact Cues (Skor +3 per kecocokan — dampak manusia, fisik, & darurat)
// ---------------------------------------------------------------------------

export const IMPACT_CUES_CASUALTY: readonly string[] = [
  "mengungsi",
  "pengungsi",
  "dievakuasi",
  "evakuasi",
  "terdampak",
  "korban jiwa",
  "meninggal dunia",
  "meninggal",
  "tewas",
  "luka-luka",
  "luka berat",
  "luka ringan",
  "hilang",
  "dinyatakan hilang",
  "dilaporkan hilang",
  "warga hilang",
  "korban hilang",
  "orang hilang",
  "tertimbun",
  "terjebak",
  "terseret arus",
  "terisolir",
  "terisolasi",
  "kk terdampak",
  "jiwa terdampak",
  "dilarikan ke rs",
  "sesak napas",
  "ispa",
  "krisis air bersih",
  "antre air bersih",
  "droping air bersih",
  // --- Perluasan N20-2 ---
  "menewaskan",
  "korban tewas",
  "terluka",
  "korban luka",
  "kesulitan air bersih",
  "kekurangan air bersih",
  "dropping air bersih",
  "dropping air",
  "droping air",
] as const;

export const IMPACT_CUES_DAMAGE: readonly string[] = [
  "rumah rusak",
  "rusak berat",
  "rusak sedang",
  "rusak ringan",
  "atap terbang",
  "genteng beterbangan",
  "jembatan putus",
  "jalan terputus",
  "jalan putus",
  "jalan amblas",
  "tanggul jebol",
  "talud longsor",
  "tebing longsor",
  "pohon tumbang",
  "tiang listrik roboh",
  "listrik padam",
  "sawah terendam",
  "hektare terbakar",
  "ketinggian air",
  "setinggi lutut",
  "setinggi pinggang",
  "setinggi dada",
  "menenggelamkan",
  "kayu dan lumpur",
  "material lumpur",
  "gelondongan kayu",
  "arus deras",
  "air bah",
  "jalur nasional",
  "jalan lintas",
  "jalur terputus",
  "akses terputus",
  // --- Perluasan N20-2 ---
  "rumah retak",
  "rumah miring",
  "bangunan rusak",
  "atap rusak",
  "rusak parah",
  "gagal panen",
] as const;

export const IMPACT_CUES_EMERGENCY_OPS: readonly string[] = [
  "tanggap darurat",
  "siaga darurat",
  "posko darurat",
  "dapur umum didirikan",
  "tim sar diterjunkan",
  "operasi sar",
  "pencarian korban",
  // Pencarian korban yang sedang berlangsung ("Alat Berat dan K9 Dikerahkan Cari Korban Longsor").
  "cari korban",
  "mencari korban",
  "trc bpbd di lokasi",
  "relawan dikerahkan",
] as const;

export const IMPACT_CUES: readonly string[] = [
  ...IMPACT_CUES_CASUALTY,
  ...IMPACT_CUES_DAMAGE,
  ...IMPACT_CUES_EMERGENCY_OPS,
] as const;

/**
 * Dampak "lemah" (N20-2): muncul juga pada berita bantuan/kunjungan/penyaluran sekalipun tidak ada kejadian
 * baru ("warga terdampak banjir menerima bantuan", "dropping air dilanjutkan"). Boleh menambah skor, tetapi
 * TIDAK cukup sebagai bukti kejadian kuat pada judul (dipakai lapisan tolak "respons" & "hoaks").
 */
export const WEAK_IMPACT_CUES: readonly string[] = [
  "terdampak",
  "kk terdampak",
  "jiwa terdampak",
  "pengungsi",
  "mengungsi",
  "evakuasi",
  "dievakuasi",
  "terisolir",
  "terisolasi",
  "krisis air bersih",
  "antre air bersih",
  "droping air bersih",
  "dropping air bersih",
  "dropping air",
  "droping air",
  "kesulitan air bersih",
  "kekurangan air bersih",
  "ketinggian air",
  "jalur nasional",
  "jalan lintas",
] as const;

/**
 * Impact cue KUAT = korban jiwa/luka dan kerusakan fisik (di luar `WEAK_IMPACT_CUES`).
 * Dihitung sekali saat modul dimuat (deterministik).
 */
export const STRONG_IMPACT_CUES: readonly string[] = [
  ...IMPACT_CUES_CASUALTY,
  ...IMPACT_CUES_DAMAGE,
].filter((cue) => !WEAK_IMPACT_CUES.includes(cue));

// ---------------------------------------------------------------------------
// 2.4b Kosakata bahaya terpusat untuk PRASARING (N20-2)
// ---------------------------------------------------------------------------

/**
 * Prasaring (gerbang paling murah, dijalankan sebelum `evaluateNewsRelevance`): sebuah butir berita hanya
 * dianalisis bila teksnya memuat setidaknya satu frasa di sini. Daftar ini MENGGANTIKAN regex sempit lama
 * `isDisasterRelevant` (hanya ±25 kata) yang membuang diam-diam kejadian nyata yang ditulis tanpa kata
 * "banjir/longsor/gempa" (mis. "Sungai Meluap, Rumah Terendam", "Gunung Meletus, Abu Vulkanik...",
 * "Sumur Mengering, Dropping Air"). Prasaring HANYA melebar: tidak menerima apa pun — keputusan akhir tetap
 * di saringan semantik fail-closed.
 */
export const HAZARD_VOCABULARY_PHRASES: readonly string[] = [
  // generik kebencanaan
  "bencana",
  "bpbd",
  "bnpb",
  "pengungsi",
  "tanggap darurat",
  // banjir & air
  "banjir",
  "banjir bandang",
  "banjir rob",
  "banjir lahar",
  "air bah",
  "rob",
  "meluap",
  "luapan",
  "terendam",
  "tergenang",
  "genangan",
  "kebanjiran",
  "dibanjiri",
  "tanggul jebol",
  "aliran deras",
  "kali code",
  // longsor & tanah
  "longsor",
  "tanah longsor",
  "tanah bergerak",
  "gerakan tanah",
  "pergerakan tanah",
  "amblas",
  "ambles",
  "likuifaksi",
  "pencairan tanah",
  // gempa & tsunami
  "gempa",
  "gempabumi",
  "gempa bumi",
  "magnitudo",
  "tsunami",
  // vulkanik
  "erupsi",
  "meletus",
  "letusan",
  "abu vulkanik",
  "awan panas",
  "lava pijar",
  "hujan abu",
  "merapi",
  "lahar",
  "lahar dingin",
  "gunung api",
  // cuaca & gelombang
  "puting beliung",
  "angin puting beliung",
  "angin kencang",
  "angin ribut",
  "hujan angin",
  "badai",
  "siklon",
  "topan",
  "cuaca ekstrem",
  "pohon tumbang",
  "hujan es",
  "pusaran angin",
  "gelombang tinggi",
  "gelombang pasang",
  "ombak tinggi",
  "abrasi",
  // kekeringan & karhutla
  "kekeringan",
  "kemarau",
  "mengering",
  "krisis air bersih",
  "kesulitan air bersih",
  "dropping air",
  "droping air",
  "waduk menyusut",
  "karhutla",
  "kebakaran hutan",
  "kebakaran lahan",
  "kabut asap",
  "titik panas",
  "hotspot",
  "hutan terbakar",
  "lahan terbakar",
  // N25-3: pola kejadian yang sering ditulis tanpa kata "banjir/longsor"
  "tanah gerak",
  "retak",
  "retakan",
  "retakan tanah",
  "air merendam",
] as const;

/** Pola numerik pelengkap kosakata prasaring (pada teks ternormalisasi): "gelombang 4 meter", "M 5,3". */
export const HAZARD_VOCABULARY_PATTERNS: readonly RegExp[] = [
  /\bgelombang (?:setinggi )?\d{1,2}(?: \d)?(?: sampai \d{1,2})? meter\b/,
] as const;

// ---------------------------------------------------------------------------
// 2.5 Hazard-Specific Cues (Skor +2 per kecocokan)
// ---------------------------------------------------------------------------

export const HAZARD_CUES_SEISMIC: readonly string[] = [
  "magnitudo",
  "skala mmi",
  "dirasakan di",
  "gempa susulan",
  "episenter",
  "peringatan tsunami",
  "gelombang naik",
  "air laut surut",
  "tanah bergerak",
  "tanah ambles",
  "keluar lumpur",
  "likuifaksi",
] as const;

export const HAZARD_CUES_VOLCANO: readonly string[] = [
  "awan panas guguran",
  "apg",
  "kolom abu",
  "hujan abu",
  "lava pijar",
  "lontaran pijar",
  "guguran lava",
  "banjir lahar dingin",
  "lahar hujan",
  "material vulkanik",
  "jembatan tertimbun pasir",
  "status awas",
  "status siaga level",
] as const;

export const HAZARD_CUES_FLOOD: readonly string[] = [
  "debit air naik",
  "tma",
  "pintu air siaga",
  "banjir kiriman",
  "air bah",
  "lumpur dan kayu",
  "pasang maksimum",
  "gelombang pasang",
  "abrasi menggerus",
] as const;

export const HAZARD_CUES_WEATHER: readonly string[] = [
  "angin puting beliung",
  "angin kencang",
  "hujan es",
  "hujan deras disertai angin",
  "bibit siklon",
  "gelombang tinggi",
  "perahu karam",
] as const;

export const HAZARD_CUES_DRY_FIRE: readonly string[] = [
  "titik panas",
  "hotspot",
  "kabut asap",
  "jarak pandang menurun",
  "kualitas udara berbahaya",
  "water bombing",
  "pemadaman api",
  "sumur mengering",
  "embung kering",
  "gagal panen",
  "puso",
  "tangki air bersih",
] as const;

/**
 * N25-3 (D-1): kata kejadian yang dipakai media lokal tanpa kata "banjir/longsor" ("Genangan ... Akibat Luapan Kali",
 * "Tanah Gerak", "Retakan Tanah Meluas"). Tiap butir dijaga satu butir golden penguji (`docs/AUDIT-FILTER-BERITA.md`).
 */
export const HAZARD_CUES_LOCAL_PHRASING: readonly string[] = [
  "genangan",
  "luapan",
  // "meluap" sendiri sudah kata kerja kejadian (EVENT_VERBS); memasukkannya lagi menghitung ganda dan mengubah zona abu-abu.
  "sungai meluap",
  "kali meluap",
  "air merendam",
  "tanah gerak",
  "pergerakan tanah",
  "amblas",
  "retakan tanah",
] as const;

export const HAZARD_SPECIFIC_CUES: readonly string[] = [
  ...HAZARD_CUES_LOCAL_PHRASING,
  ...HAZARD_CUES_SEISMIC,
  ...HAZARD_CUES_VOLCANO,
  ...HAZARD_CUES_FLOOD,
  ...HAZARD_CUES_WEATHER,
  ...HAZARD_CUES_DRY_FIRE,
] as const;

// ---------------------------------------------------------------------------
// 2.6 Resolution Cues (Penanda Bencana Sudah Selesai) & Escalation Guard
// ---------------------------------------------------------------------------

export const RESOLUTION_CUES: readonly string[] = [
  "banjir surut",
  "air mulai surut",
  "sudah surut",
  "api berhasil dipadamkan",
  "sudah padam",
  "kebakaran padam",
  "operasi sar ditutup",
  "pencarian dihentikan",
  "pengungsi kembali ke rumah",
  "kembali ke rumah masing-masing",
  "akses jalan kembali normal",
  "jalur kembali dibuka",
  "status tanggap darurat dicabut",
  "masa tanggap darurat berakhir",
  "kondisi kembali kondusif",
] as const;

/** Sinyal eskalasi ulang yang membatalkan penutupan (mis. sempat surut lalu meluap kembali). */
export const ESCALATION_REVERSAL_CUES: readonly string[] = [
  "kembali meluap",
  "kembali merendam",
  "kembali melanda",
  "kembali diterjang",
  "kembali meningkat",
  "banjir susulan",
  "longsor susulan",
  "erupsi susulan",
  "gempa susulan",
  "semakin meluas",
  "meluas ke",
  "gelombang kedua",
  "kembali membesar",
] as const;

// ---------------------------------------------------------------------------
// Helper Normalisasi & Pencocokan Batas Kata / Domain
// ---------------------------------------------------------------------------

const KNOWN_PUBLISHER_TAIL_REGEX =
  /\s+(?:-|\||—|–)\s*(?:(?:antara(?:\s+news)?|tribun|kompas|detik|radar|harian|krjogja|kedaulatan\s+rakyat|cnn|cnbc|tempo|republika|liputan6|okezone|sindonews|kumparan|suara|viva|jpnn|metrotv|tvone|bpk|rri|jogjapolitan|beritajogja|starjogja|tugu\s*jogja|mojok|idn\s*times|bisnis|kontan|mediaindonesia|merdeka|jawapos|pikiran\s+rakyat|google\s+news)[^\n]{0,45}|[a-z0-9.-]+\.(?:com|co\.id|id|net|org|go\.id))$/i;

const KNOWN_PUBLISHER_DATELINE_CITY_REGEX =
  /^([A-Z][A-Za-z\s]{2,32}),\s*(?:KOMPAS\.com|ANTARA(?:\s+News)?(?:\s+[A-Za-z]{2,20})?|CNN\s+Indonesia|DETIK[A-Za-z]*|TRIBUN[A-Za-z\s]*|RADAR\s+[A-Za-z]+|HARIAN\s+JOGJA|KRJOGJA(?:\.com)?|TEMPO\.co|REPUBLIKA(?:\.co\.id)?|LIPUTAN6(?:\.com)?|RRI(?:\.co\.id)?)\s*(?:-|—|–|:|\|)/i;

/**
 * Mengekstrak nama kota/kabupaten dari dateline redaksi pembuka lead berita
 * (contoh: `"BENER MERIAH, KOMPAS.com — ..."` -> `"BENER MERIAH"`).
 * Tidak mengekstrak nama kota dari nama media tanpa koma (mis. `"ANTARA News Yogyakarta — ..."`).
 */
export function extractDatelineLocation(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const match = KNOWN_PUBLISHER_DATELINE_CITY_REGEX.exec(cleaned);
  if (!match?.[1]) return null;
  const candidate = match[1].trim();
  // Jangan salah menangkap kata yang sebenarnya adalah nama media
  if (
    /^(antara|kompas|detik|tribun|cnn|tempo|republika|liputan6|radar|harian|krjogja|bpk)$/i.test(
      candidate
    )
  ) {
    return null;
  }
  return candidate;
}

const KNOWN_PUBLISHER_DATELINE_REGEX =
  /^(?:(?:[a-z\s]{2,28},\s*)?(?:antara(?:\s+news)?(?:\s+[a-z]{2,20})?|kompas\.com|cnn\s+indonesia|detik[a-z]*|tribun[a-z\s]*|radar\s+[a-z]+|harian\s+jogja|krjogja(?:\.com)?|tempo\.co|republika(?:\.co\.id)?|liputan6(?:\.com)?|rri(?:\.co\.id)?|bpk(?:\s+perwakilan\s+[a-z]+)?)\s*(?:-|—|–|:|\|)\s*)/i;

function escapeRegexLiteral(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Membersihkan nama media penerbit, dateline redaksi, tag `<source>`, dan domain
 * dari judul/ringkasan berita sebelum proses geocoding & deteksi negara asing.
 * Contoh: `"3.915 orang tewas akibat banjir bandang Nepal - ANTARA News Yogyakarta"`
 * -> `"3.915 orang tewas akibat banjir bandang Nepal"`.
 */
export function stripPublisherFromNewsText(
  raw: string,
  publisher?: string | null
): string {
  if (!raw) return "";
  let cleaned = raw
    .replace(/<source\b[^>]*>[\s\S]*?<\/source>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  // 1. Potong akhiran eksplisit nama penerbit (mis. " - ANTARA News Yogyakarta" / " | Tribun Jogja")
  if (publisher && publisher.trim().length >= 2) {
    const pubEsc = escapeRegexLiteral(publisher.trim());
    const tailRe = new RegExp(`\\s*(?:-|\\||—|–)\\s*${pubEsc}\\s*$`, "i");
    cleaned = cleaned.replace(tailRe, "").trim();

    const headRe = new RegExp(`^${pubEsc}\\s*(?:-|—|–|:|\\|)\\s*`, "i");
    cleaned = cleaned.replace(headRe, "").trim();

    // Cuplikan Google News berbentuk "<Judul> <Penerbit>": nama media menempel di ujung TANPA pemisah. Nama penerbit
    // bukan isi berita — "Opini Sulbar"/"Jurnal Aceh" tidak boleh memicu penalti rubrik opini/jurnal (N20-6).
    // Hanya di ujung teks, didahului spasi, dan ≥ 3 huruf agar kata pendek tidak salah kena.
    if (publisher.trim().length >= 3) {
      const bareTailRe = new RegExp(`\\s+${pubEsc}\\s*$`, "i");
      const withoutBareTail = cleaned.replace(bareTailRe, "").trim();
      if (withoutBareTail.length > 0) cleaned = withoutBareTail;
    }
  }

  // 2. Potong akhiran media umum Indonesia (berulang hingga bersih bila berlapis)
  for (let pass = 0; pass < 2; pass += 1) {
    const next = cleaned.replace(KNOWN_PUBLISHER_TAIL_REGEX, "").trim();
    if (next === cleaned) break;
    cleaned = next;
  }

  // 3. Potong dateline pembuka redaksi (mis. "ANTARA News Yogyakarta — ...", "YOGYAKARTA, KOMPAS.com - ...")
  for (let pass = 0; pass < 2; pass += 1) {
    const next = cleaned.replace(KNOWN_PUBLISHER_DATELINE_REGEX, "").trim();
    if (next === cleaned) break;
    cleaned = next;
  }

  return cleaned.replace(/\s+/g, " ").trim();
}

/**
 * Menormalisasi teks berita dan frasa kamus:
 * - lowercase
 * - memisahkan prefiks mata uang `rp` yang menempel ke angka (mis. `Rp100` -> `rp 100`)
 * - menghapus tanda baca berlebih menjadi spasi tunggal
 */
export function normalizeLexiconText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/(?<![a-z0-9])rp\.?\s*(?=\d)/g, "rp ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Mencocokkan daftar frasa kamus terhadap teks yang sudah dinormalisasi
 * menggunakan pencocokan batas kata penuh (`" phrase "`).
 */
export function matchLexiconPhrases(
  normalizedText: string,
  phrases: readonly string[]
): string[] {
  if (!normalizedText) return [];
  const padded = ` ${normalizedText} `;
  const matched: string[] = [];

  for (const phrase of phrases) {
    const normPhrase = normalizeLexiconText(phrase);
    if (!normPhrase) continue;
    if (padded.includes(` ${normPhrase} `)) {
      matched.push(phrase);
    }
  }

  return matched;
}

/**
 * N25-3 (D-1): ANGKA DAMPAK EKSPLISIT ("116 KK", "422 jiwa", "49 rumah", "32 RT", "108 cm") adalah bukti kejadian: laporan
 * penanganan resmi sering tidak memuat kata kerja kejadian apa pun, hanya angka. Dipakai pada teks TERNORMALISASI
 * (`1.200` menjadi `1 200`) dan HANYA bersama nama bahaya aktual (dijaga pemanggil). Murni; bukan ekstraktor dampak
 * (itu `impact/impactExtractor.ts`, N25-4).
 */
const IMPACT_FIGURE_REGEX =
  /(?:^| )(\d{1,3}(?: \d{3})*|\d+)(?: sampai \d+| \d{1,3}(?= (?:rt|rw|kk|kepala keluarga|jiwa|rumah|unit rumah|desa|dusun|kelurahan|kecamatan|cm|centimeter)(?: |$)))? (rt|rw|kk|kepala keluarga|jiwa|rumah|unit rumah|desa|dusun|kelurahan|kecamatan|cm|centimeter)(?= |$)/g;

export function matchImpactFigures(normalizedText: string): string[] {
  if (!normalizedText) return [];
  const labels = new Set<string>();
  for (const match of normalizedText.matchAll(IMPACT_FIGURE_REGEX)) {
    labels.add(`angka dampak: ${match[1]} ${match[2]}`);
  }
  return [...labels];
}

/**
 * Mengecek apakah URL atau teks penerbit termasuk `BLOCKED_DOMAINS`.
 * Mengembalikan entri blacklist yang cocok, atau `null` jika aman.
 */
export function isBlockedDomain(
  urlOrHost?: string | null,
  publisher?: string | null
): string | null {
  const candidates: Array<{ host: string; path: string }> = [];

  const pushUrlCandidate = (raw?: string | null): void => {
    if (!raw || !raw.trim()) return;
    const trimmed = raw.trim();
    try {
      const parsed = new URL(
        /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
      );
      candidates.push({
        host: parsed.hostname.toLowerCase(),
        path: parsed.pathname.toLowerCase(),
      });
    } catch {
      const lower = trimmed.toLowerCase();
      candidates.push({ host: lower, path: "" });
    }
  };

  pushUrlCandidate(urlOrHost);

  // Periksa publisher jika menyebut domain terblokir secara eksplisit
  if (publisher && publisher.includes(".")) {
    pushUrlCandidate(publisher);
  }

  for (const { host, path } of candidates) {
    for (const blocked of BLOCKED_DOMAINS) {
      const rule = blocked.toLowerCase();

      if (rule.includes("/")) {
        const slashIdx = rule.indexOf("/");
        const ruleHost = rule.slice(0, slashIdx);
        const rulePath = rule.slice(slashIdx); // diawali '/'
        const hostMatches = host === ruleHost || host.endsWith(`.${ruleHost}`);
        const pathMatches =
          path === rulePath || path.startsWith(`${rulePath}/`);
        if (hostMatches && pathMatches) {
          return blocked;
        }
        continue;
      }

      if (rule.endsWith(".")) {
        // Subdomain prefix seperti "ppid."
        if (host.startsWith(rule) || host.includes(`.${rule}`)) {
          return blocked;
        }
        continue;
      }

      if (host === rule || host.endsWith(`.${rule}`)) {
        return blocked;
      }
    }
  }

  return null;
}
