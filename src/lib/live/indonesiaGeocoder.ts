import type { Feature, Polygon } from "geojson";
import type {
  GeoPrecision,
  HazardType,
  IncidentVulnerableBreakdown,
} from "@/lib/types/incident";
import { getHazardRates } from "@/lib/engines/impact";
import {
  FOREIGN_COUNTRY_TERMS,
  extractDatelineLocation,
  matchLexiconPhrases,
  normalizeLexiconText,
  stripPublisherFromNewsText,
} from "@/lib/live/newsFilterLexicon";
import {
  EXTRA_MARITIME_PLACES,
  EXTRA_PLACE_KEYWORDS_BY_PROVINCE,
} from "@/lib/live/gazetteerExtra";

export const INDONESIA_38_PROVINCES: readonly string[] = [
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

export interface GeocodePlace {
  keywords: readonly string[];
  label: string;
  provinceName: string;
  precision: Exclude<GeoPrecision, "nasional">;
  coordinates: [number, number]; // [lng, lat]
  kabupatenCodes: string[];
  kabupatenNames: string[];
  kalurahanNames: string[];
  region: "DIY" | "NASIONAL";
  defaultRadiusKm: number;
  defaultCorridorKm: number;
}

const BASE_PLACES: readonly GeocodePlace[] = [
  // =========================================================================
  // 1. DIY — 7 Sungai Utama & Kalurahan Prioritas (geoPrecision: 'kalurahan')
  // =========================================================================
  {
    keywords: [
      "kali code",
      "sungai code",
      "bantaran code",
      "gondolayu",
      "cokrodiningratan",
      "gowongan",
      "suryatmajan",
      "prawirodirjan",
      "brontokusuman",
      "keparakan",
      "terban",
    ],
    label: "Koridor Kali Code (Kota Yogyakarta & Sleman)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kalurahan",
    coordinates: [110.371, -7.798],
    kabupatenCodes: ["3471", "3404"],
    kabupatenNames: ["Kota Yogyakarta", "Sleman"],
    kalurahanNames: [
      "Cokrodiningratan",
      "Gowongan",
      "Suryatmajan",
      "Prawirodirjan",
      "Brontokusuman",
      "Sinduadi",
    ],
    region: "DIY",
    defaultRadiusKm: 1.4,
    defaultCorridorKm: 8.5,
  },
  {
    keywords: [
      "kali gendol",
      "sungai gendol",
      "glagaharjo",
      "kepuharjo",
      "argomulyo",
      "wukirsari",
      "cangkringan",
    ],
    label: "Koridor Kali Gendol (Cangkringan, Sleman)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kalurahan",
    coordinates: [110.451, -7.618],
    kabupatenCodes: ["3404"],
    kabupatenNames: ["Sleman"],
    kalurahanNames: ["Glagaharjo", "Kepuharjo", "Argomulyo", "Wukirsari"],
    region: "DIY",
    defaultRadiusKm: 1.8,
    defaultCorridorKm: 10.6,
  },
  {
    keywords: [
      "kali boyong",
      "sungai boyong",
      "hargobinangun",
      "pakembinangun",
      "purwobinangun",
      "pakem",
      "umbulharjo cangkringan",
      "sariharjo",
    ],
    label: "Koridor Kali Boyong (Pakem–Ngaglik, Sleman)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kalurahan",
    coordinates: [110.412, -7.624],
    kabupatenCodes: ["3404"],
    kabupatenNames: ["Sleman"],
    kalurahanNames: ["Hargobinangun", "Umbulharjo", "Pakembinangun", "Sariharjo"],
    region: "DIY",
    defaultRadiusKm: 1.7,
    defaultCorridorKm: 9.2,
  },
  {
    keywords: ["gunung merapi", "merapi", "krb iii", "girikerto", "wonokerto", "turi"],
    label: "Lereng Gunung Merapi (Sleman)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kalurahan",
    coordinates: [110.442, -7.565],
    kabupatenCodes: ["3404"],
    kabupatenNames: ["Sleman"],
    kalurahanNames: [
      "Glagaharjo",
      "Kepuharjo",
      "Umbulharjo",
      "Hargobinangun",
      "Girikerto",
    ],
    region: "DIY",
    defaultRadiusKm: 3.0,
    defaultCorridorKm: 12.0,
  },
  {
    keywords: [
      "kali opak",
      "sungai opak",
      "sesar opak",
      "imogiri",
      "pundong",
      "srihardono",
      "seloharjo",
      "kebonagung",
      "trimulyo",
      "kretek",
      "parangtritis",
      "tirtohargo",
    ],
    label: "DAS Kali Opak (Imogiri–Pundong–Kretek, Bantul)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kalurahan",
    coordinates: [110.365, -7.945],
    kabupatenCodes: ["3402"],
    kabupatenNames: ["Bantul"],
    kalurahanNames: [
      "Kebonagung",
      "Imogiri",
      "Srihardono",
      "Seloharjo",
      "Parangtritis",
    ],
    region: "DIY",
    defaultRadiusKm: 2.2,
    defaultCorridorKm: 11.4,
  },
  {
    keywords: ["kali oyo", "sungai oyo", "sriharjo", "selopamioro"],
    label: "DAS Kali Oyo (Imogiri, Bantul)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kalurahan",
    coordinates: [110.398, -7.954],
    kabupatenCodes: ["3402"],
    kabupatenNames: ["Bantul"],
    kalurahanNames: ["Sriharjo", "Selopamioro", "Imogiri"],
    region: "DIY",
    defaultRadiusKm: 1.8,
    defaultCorridorKm: 8.0,
  },
  {
    keywords: ["kali winongo", "sungai winongo", "kasihan", "tegalrejo", "wirobrajan"],
    label: "Koridor Kali Winongo (Kota Yogyakarta & Bantul)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kalurahan",
    coordinates: [110.352, -7.808],
    kabupatenCodes: ["3471", "3402"],
    kabupatenNames: ["Kota Yogyakarta", "Bantul"],
    kalurahanNames: ["Kasihan", "Brontokusuman"],
    region: "DIY",
    defaultRadiusKm: 1.4,
    defaultCorridorKm: 7.5,
  },
  {
    keywords: [
      "kali progo",
      "sungai progo",
      "menoreh",
      "samigaluh",
      "kalibawang",
      "kokap",
      "girimulyo",
    ],
    label: "Koridor Kali Progo & Perbukitan Menoreh (Kulon Progo)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kalurahan",
    coordinates: [110.172, -7.694],
    kabupatenCodes: ["3401"],
    kabupatenNames: ["Kulon Progo"],
    kalurahanNames: ["Samigaluh", "Kalibawang", "Kokap"],
    region: "DIY",
    defaultRadiusKm: 2.0,
    defaultCorridorKm: 9.5,
  },
  {
    keywords: ["glagah", "palihan", "karangwuni", "bugel", "yia", "bandara yia"],
    label: "Pesisir Selatan Kulon Progo (Glagah–Temon)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kalurahan",
    coordinates: [110.074, -7.908],
    kabupatenCodes: ["3401"],
    kabupatenNames: ["Kulon Progo"],
    kalurahanNames: ["Glagah", "Palihan", "Karangwuni", "Bugel"],
    region: "DIY",
    defaultRadiusKm: 2.2,
    defaultCorridorKm: 10.0,
  },
  {
    keywords: [
      "tepus",
      "rongkop",
      "panggang",
      "purwosari",
      "girisubo",
      "kemadang",
      "pantai baron",
      "baron",
      "krakal",
      "karst gunungkidul",
      "karst",
    ],
    label: "Kawasan Karst & Pesisir Selatan (Gunungkidul)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kalurahan",
    coordinates: [110.618, -8.105],
    kabupatenCodes: ["3403"],
    kabupatenNames: ["Gunungkidul"],
    kalurahanNames: ["Tepus", "Rongkop", "Panggang", "Kemadang", "Baron"],
    region: "DIY",
    defaultRadiusKm: 4.5,
    defaultCorridorKm: 12.0,
  },

  // =========================================================================
  // 2. DIY — 78 Kapanewon/Kemantren & 5 Kabupaten/Kota (geoPrecision: 'kabupaten')
  // =========================================================================
  {
    keywords: [
      "wonosari",
      "patuk",
      "playen",
      "semanu",
      "ponjong",
      "karangmojo",
      "semin",
      "nglipar",
      "ngawen",
      "gedangsari",
      "paliyan",
      "saptosari",
      "tanjungsari",
      "gunungkidul",
      "gunung kidul",
    ],
    label: "Kabupaten Gunungkidul (DIY)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kabupaten",
    coordinates: [110.602, -7.968],
    kabupatenCodes: ["3403"],
    kabupatenNames: ["Gunungkidul"],
    kalurahanNames: ["Wonosari", "Patuk", "Tepus"],
    region: "DIY",
    defaultRadiusKm: 3.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "sinduadi",
      "mlati",
      "depok sleman",
      "caturtunggal",
      "condongcatur",
      "maguwoharjo",
      "ngaglik",
      "ngemplak",
      "kalasan",
      "gamping",
      "godean",
      "prambanan",
      "berbah",
      "tempel",
      "seyegan",
      "minggir",
      "moyudan",
      "sleman",
    ],
    label: "Kabupaten Sleman (DIY)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kabupaten",
    coordinates: [110.38, -7.73],
    kabupatenCodes: ["3404"],
    kabupatenNames: ["Sleman"],
    kalurahanNames: ["Sinduadi", "Sariharjo", "Caturtunggal"],
    region: "DIY",
    defaultRadiusKm: 2.4,
    defaultCorridorKm: 6.0,
  },
  {
    keywords: [
      "sewon",
      "banguntapan",
      "pleret",
      "jetis bantul",
      "piyungan",
      "dlingo",
      "sedayu",
      "sanden",
      "srandakan",
      "pandak",
      "pajangan",
      "bambanglipuro",
      "bantul",
    ],
    label: "Kabupaten Bantul (DIY)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kabupaten",
    coordinates: [110.35, -7.915],
    kabupatenCodes: ["3402"],
    kabupatenNames: ["Bantul"],
    kalurahanNames: ["Imogiri", "Srihardono", "Sewon", "Banguntapan"],
    region: "DIY",
    defaultRadiusKm: 2.4,
    defaultCorridorKm: 6.0,
  },
  {
    keywords: [
      "wates",
      "temon",
      "panjatan",
      "galur",
      "lendah",
      "sentolo",
      "pengasih",
      "nanggulan",
      "kulon progo",
      "kulonprogo",
    ],
    label: "Kabupaten Kulon Progo (DIY)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kabupaten",
    coordinates: [110.158, -7.858],
    kabupatenCodes: ["3401"],
    kabupatenNames: ["Kulon Progo"],
    kalurahanNames: ["Wates", "Kokap", "Samigaluh"],
    region: "DIY",
    defaultRadiusKm: 2.5,
    defaultCorridorKm: 3.0,
  },
  {
    keywords: [
      "kota yogyakarta",
      "kota jogja",
      "malioboro",
      "kotagede",
      "danurejan",
      "gondokusuman",
      "gondomanan",
      "pakualaman",
      "gedongtengen",
      "ngampilan",
      "mergangsan",
      "mantrijeron",
      "kraton",
      "jetis yogyakarta",
      "umbulharjo",
      "yogyakarta",
      "jogjakarta",
      "jogja",
    ],
    label: "Kota Yogyakarta (DIY)",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "kabupaten",
    coordinates: [110.3695, -7.8014],
    kabupatenCodes: ["3471"],
    kabupatenNames: ["Kota Yogyakarta"],
    kalurahanNames: ["Cokrodiningratan", "Gowongan", "Prawirodirjan", "Sorosutan"],
    region: "DIY",
    defaultRadiusKm: 2.0,
    defaultCorridorKm: 5.0,
  },
  {
    keywords: [
      "daerah istimewa yogyakarta",
      "d.i. yogyakarta",
      "di yogyakarta",
      "d i yogyakarta",
      "diy",
      "pesisir selatan diy",
    ],
    label: "Daerah Istimewa Yogyakarta",
    provinceName: "Daerah Istimewa Yogyakarta",
    precision: "provinsi",
    coordinates: [110.3695, -7.8014],
    kabupatenCodes: ["3471"],
    kabupatenNames: ["Kota Yogyakarta"],
    kalurahanNames: ["Wilayah DIY"],
    region: "DIY",
    defaultRadiusKm: 3.0,
    defaultCorridorKm: 5.0,
  },

  // =========================================================================
  // 3. NASIONAL — Seluruh 38 Provinsi Indonesia & Kota Rawan Bencana Utama
  //    (Setiap provinsi & kota utama memiliki koordinat geografis akurat!)
  // =========================================================================

  // --- SUMATRA (10 Provinsi) ---
  // Koridor & Kabupaten rawan banjir bandang / longsor spesifik Aceh (di atas entri provinsi Aceh!)
  {
    keywords: [
      "lampahan",
      "timang gajah",
      "bener meriah",
      "simpang tiga redelong",
      "redelong",
      "wih pesam",
      "pintu rime gayo",
      "bireuen takengon",
    ],
    label: "Kabupaten Bener Meriah, Aceh",
    provinceName: "Aceh",
    precision: "kabupaten",
    coordinates: [96.8615, 4.7495],
    kabupatenCodes: ["1117"],
    kabupatenNames: ["Bener Meriah"],
    kalurahanNames: ["Lampahan", "Timang Gajah"],
    region: "NASIONAL",
    defaultRadiusKm: 5.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["takengon", "aceh tengah", "danau laut tawar", "bebesen"],
    label: "Kabupaten Aceh Tengah, Aceh",
    provinceName: "Aceh",
    precision: "kabupaten",
    coordinates: [96.8442, 4.6285],
    kabupatenCodes: ["1104"],
    kabupatenNames: ["Aceh Tengah"],
    kalurahanNames: ["Takengon"],
    region: "NASIONAL",
    defaultRadiusKm: 5.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["kutacane", "aceh tenggara", "lawe alas", "gayo lues", "blangkejeren"],
    label: "Kabupaten Aceh Tenggara & Gayo Lues, Aceh",
    provinceName: "Aceh",
    precision: "kabupaten",
    coordinates: [97.8112, 3.4892],
    kabupatenCodes: ["1102"],
    kabupatenNames: ["Aceh Tenggara"],
    kalurahanNames: ["Kutacane"],
    region: "NASIONAL",
    defaultRadiusKm: 5.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["aceh tamiang", "kuala simpang", "langsa", "aceh timur", "peureulak", "idi rayeuk"],
    label: "Aceh Tamiang–Aceh Timur, Aceh",
    provinceName: "Aceh",
    precision: "kabupaten",
    coordinates: [98.0598, 4.2814],
    kabupatenCodes: ["1116"],
    kabupatenNames: ["Aceh Tamiang"],
    kalurahanNames: ["Kuala Simpang"],
    region: "NASIONAL",
    defaultRadiusKm: 5.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "banda aceh",
      "lhokseumawe",
      "meulaboh",
      "sabang",
      "pidie",
      "pidie jaya",
      "bireuen",
      "aceh besar",
      "aceh selatan",
      "aceh barat",
      "aceh utara",
      "aceh singkil",
      "subulussalam",
      "nagan raya",
      "gayo",
      "simeulue",
      "aceh",
    ],
    label: "Aceh (Banda Aceh & Sekitarnya)",
    provinceName: "Aceh",
    precision: "provinsi",
    coordinates: [95.3238, 5.5483],
    kabupatenCodes: ["1171"],
    kabupatenNames: ["Aceh"],
    kalurahanNames: ["Banda Aceh"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "medan",
      "binjai",
      "deli serdang",
      "karo",
      "sinabung",
      "toba",
      "simalungun",
      "nias",
      "sibolga",
      "tapanuli",
      "pematangsiantar",
      "mandailing",
      "sumatra utara",
      "sumatera utara",
      "sumut",
    ],
    label: "Sumatra Utara (Medan & Sekitarnya)",
    provinceName: "Sumatra Utara",
    precision: "provinsi",
    coordinates: [98.6722, 3.5952],
    kabupatenCodes: ["1271"],
    kabupatenNames: ["Sumatra Utara"],
    kalurahanNames: ["Medan"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "padang",
      "bukittinggi",
      "agam",
      "tanah datar",
      "marapi",
      "mentawai",
      "pasaman",
      "pesisir selatan",
      "solok",
      "pariaman",
      "payakumbuh",
      "sumatra barat",
      "sumatera barat",
      "sumbar",
    ],
    label: "Sumatra Barat (Padang & Sekitarnya)",
    provinceName: "Sumatra Barat",
    precision: "kabupaten",
    coordinates: [100.3543, -0.9471],
    kabupatenCodes: ["1371"],
    kabupatenNames: ["Sumatra Barat"],
    kalurahanNames: ["Kota Padang"],
    region: "NASIONAL",
    defaultRadiusKm: 6.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "kepulauan riau",
      "kepri",
      "batam",
      "tanjungpinang",
      "tanjung pinang",
      "bintan",
      "natuna",
      "karimun",
      "anambas",
    ],
    label: "Kepulauan Riau (Batam–Tanjungpinang)",
    provinceName: "Kepulauan Riau",
    precision: "provinsi",
    coordinates: [104.0305, 1.0456],
    kabupatenCodes: ["2171"],
    kabupatenNames: ["Kepulauan Riau"],
    kalurahanNames: ["Batam"],
    region: "NASIONAL",
    defaultRadiusKm: 6.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "pekanbaru",
      "dumai",
      "kampar",
      "siak",
      "bengkalis",
      "pelalawan",
      "rokan",
      "indragiri",
      "kuantan",
      "riau",
    ],
    label: "Riau (Pekanbaru & Sekitarnya)",
    provinceName: "Riau",
    precision: "kabupaten",
    coordinates: [101.4478, 0.5071],
    kabupatenCodes: ["1471"],
    kabupatenNames: ["Riau"],
    kalurahanNames: ["Kota Pekanbaru"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["jambi", "kerinci", "bungo", "merangin", "sarolangun", "batanghari", "muaro jambi"],
    label: "Jambi",
    provinceName: "Jambi",
    precision: "provinsi",
    coordinates: [103.6131, -1.6101],
    kabupatenCodes: ["1571"],
    kabupatenNames: ["Jambi"],
    kalurahanNames: ["Kota Jambi"],
    region: "NASIONAL",
    defaultRadiusKm: 6.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["bengkulu", "enggano", "mukomuko", "rejang lebong", "seluma", "kaur"],
    label: "Bengkulu",
    provinceName: "Bengkulu",
    precision: "provinsi",
    coordinates: [102.2655, -3.7928],
    kabupatenCodes: ["1771"],
    kabupatenNames: ["Bengkulu"],
    kalurahanNames: ["Kota Bengkulu"],
    region: "NASIONAL",
    defaultRadiusKm: 6.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "palembang",
      "ogan",
      "musi",
      "lahat",
      "muara enim",
      "prabumulih",
      "lubuklinggau",
      "pagar alam",
      "sumatra selatan",
      "sumatera selatan",
      "sumsel",
    ],
    label: "Sumatra Selatan (Palembang)",
    provinceName: "Sumatra Selatan",
    precision: "provinsi",
    coordinates: [104.7458, -2.9761],
    kabupatenCodes: ["1671"],
    kabupatenNames: ["Sumatra Selatan"],
    kalurahanNames: ["Kota Palembang"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "kepulauan bangka belitung",
      "bangka belitung",
      "babel",
      "pangkalpinang",
      "pangkal pinang",
      "bangka",
      "belitung",
    ],
    label: "Kepulauan Bangka Belitung",
    provinceName: "Kepulauan Bangka Belitung",
    precision: "provinsi",
    coordinates: [106.1169, -2.1316],
    kabupatenCodes: ["1971"],
    kabupatenNames: ["Kepulauan Bangka Belitung"],
    kalurahanNames: ["Pangkalpinang"],
    region: "NASIONAL",
    defaultRadiusKm: 5.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "bandar lampung",
      "lampung",
      "tanggamus",
      "pesawaran",
      "kalianda",
      "krakatau",
      "anak krakatau",
      "pringsewu",
      "metro lampung",
    ],
    label: "Lampung (Bandar Lampung)",
    provinceName: "Lampung",
    precision: "provinsi",
    coordinates: [105.2666, -5.4292],
    kabupatenCodes: ["1871"],
    kabupatenNames: ["Lampung"],
    kalurahanNames: ["Bandar Lampung"],
    region: "NASIONAL",
    defaultRadiusKm: 6.0,
    defaultCorridorKm: 0,
  },

  // --- JAWA (5 Provinsi non-DIY) ---
  {
    keywords: [
      "banten",
      "serang",
      "cilegon",
      "lebak",
      "pandeglang",
      "tangerang",
      "selat sunda",
    ],
    label: "Banten (Serang–Lebak–Pandeglang)",
    provinceName: "Banten",
    precision: "provinsi",
    coordinates: [106.1503, -6.12],
    kabupatenCodes: ["3673"],
    kabupatenNames: ["Banten"],
    kalurahanNames: ["Serang"],
    region: "NASIONAL",
    defaultRadiusKm: 6.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "dki jakarta",
      "jakarta",
      "jabodetabek",
      "ciliwung",
      "kampung melayu",
      "bekasi",
      "kota depok",
      "depok",
    ],
    label: "DKI Jakarta & Jabodetabek",
    provinceName: "DKI Jakarta",
    precision: "kabupaten",
    coordinates: [106.8456, -6.2088],
    kabupatenCodes: ["3171"],
    kabupatenNames: ["DKI Jakarta"],
    kalurahanNames: ["Jakarta"],
    region: "NASIONAL",
    defaultRadiusKm: 6.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "bandung",
      "bogor",
      "garut",
      "tasikmalaya",
      "cianjur",
      "sukabumi",
      "cirebon",
      "karawang",
      "subang",
      "majalengka",
      "indramayu",
      "sumedang",
      "pangandaran",
      "ciamis",
      "kuningan",
      "purwakarta",
      "lembang",
      "jawa barat",
      "jabar",
    ],
    label: "Jawa Barat (Bandung & Sekitarnya)",
    provinceName: "Jawa Barat",
    precision: "provinsi",
    coordinates: [107.6191, -6.9175],
    kabupatenCodes: ["3273"],
    kabupatenNames: ["Jawa Barat"],
    kalurahanNames: ["Bandung"],
    region: "NASIONAL",
    defaultRadiusKm: 5.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "klaten",
      "magelang",
      "muntilan",
      "boyolali",
      "solo",
      "surakarta",
      "purworejo",
      "kebumen",
      "wonogiri",
      "karanganyar",
      "sragen",
    ],
    label: "Jawa Tengah Selatan / Sekitar DIY",
    provinceName: "Jawa Tengah",
    precision: "kabupaten",
    coordinates: [110.58, -7.69],
    kabupatenCodes: ["3310"],
    kabupatenNames: ["Jawa Tengah"],
    kalurahanNames: ["Solo–Klaten–Magelang"],
    region: "NASIONAL",
    defaultRadiusKm: 4.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "semarang",
      "demak",
      "kudus",
      "pati",
      "pekalongan",
      "cilacap",
      "brebes",
      "tegal",
      "banyumas",
      "purwokerto",
      "wonosobo",
      "banjarnegara",
      "jepara",
      "kendal",
      "batang",
      "jawa tengah",
      "jateng",
    ],
    label: "Jawa Tengah (Semarang & Sekitarnya)",
    provinceName: "Jawa Tengah",
    precision: "kabupaten",
    coordinates: [110.4203, -6.9667],
    kabupatenCodes: ["3374"],
    kabupatenNames: ["Jawa Tengah"],
    kalurahanNames: ["Semarang"],
    region: "NASIONAL",
    defaultRadiusKm: 5.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "surabaya",
      "malang",
      "lumajang",
      "semeru",
      "sidoarjo",
      "jember",
      "kediri",
      "blitar",
      "pasuruan",
      "probolinggo",
      "banyuwangi",
      "madura",
      "bojonegoro",
      "tuban",
      "gresik",
      "lamongan",
      "madiun",
      "ponorogo",
      "trenggalek",
      "tulungagung",
      "mojokerto",
      "pacitan",
      "jawa timur",
      "jatim",
    ],
    label: "Jawa Timur (Surabaya & Sekitarnya)",
    provinceName: "Jawa Timur",
    precision: "kabupaten",
    coordinates: [112.7521, -7.2575],
    kabupatenCodes: ["3578"],
    kabupatenNames: ["Jawa Timur"],
    kalurahanNames: ["Surabaya"],
    region: "NASIONAL",
    defaultRadiusKm: 5.5,
    defaultCorridorKm: 0,
  },

  // --- BALI & NUSA TENGGARA (3 Provinsi) ---
  {
    keywords: [
      "denpasar",
      "badung",
      "karangasem",
      "buleleng",
      "gianyar",
      "tabanan",
      "klungkung",
      "bangli",
      "jembrana",
      "gunung agung",
      "bali",
    ],
    label: "Bali (Denpasar & Sekitarnya)",
    provinceName: "Bali",
    precision: "kabupaten",
    coordinates: [115.2126, -8.6705],
    kabupatenCodes: ["5171"],
    kabupatenNames: ["Bali"],
    kalurahanNames: ["Denpasar"],
    region: "NASIONAL",
    defaultRadiusKm: 5.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "nusa tenggara barat",
      "ntb",
      "mataram",
      "lombok",
      "bima",
      "sumbawa",
      "dompu",
      "rinjani",
    ],
    label: "Nusa Tenggara Barat (Mataram–Lombok)",
    provinceName: "Nusa Tenggara Barat",
    precision: "kabupaten",
    coordinates: [116.1165, -8.5833],
    kabupatenCodes: ["5271"],
    kabupatenNames: ["Nusa Tenggara Barat"],
    kalurahanNames: ["Mataram"],
    region: "NASIONAL",
    defaultRadiusKm: 6.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "nusa tenggara timur",
      "ntt",
      "kupang",
      "flores",
      "lewotobi",
      "sumba",
      "alor",
      "ende",
      "maumere",
      "sikka",
      "manggarai",
      "timor",
      "rote",
      "sabu",
      "labuan bajo",
    ],
    label: "Nusa Tenggara Timur (Kupang–Flores–Sumba)",
    provinceName: "Nusa Tenggara Timur",
    precision: "kabupaten",
    coordinates: [123.607, -10.1772],
    kabupatenCodes: ["5371"],
    kabupatenNames: ["Nusa Tenggara Timur"],
    kalurahanNames: ["Kupang"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },

  // --- KALIMANTAN (5 Provinsi) ---
  {
    keywords: [
      "kalimantan barat",
      "kalbar",
      "pontianak",
      "kubu raya",
      "singkawang",
      "ketapang",
      "sintang",
      "sambas",
      "kapuas hulu",
    ],
    label: "Kalimantan Barat (Pontianak)",
    provinceName: "Kalimantan Barat",
    precision: "kabupaten",
    coordinates: [109.3425, -0.0263],
    kabupatenCodes: ["6171"],
    kabupatenNames: ["Kalimantan Barat"],
    kalurahanNames: ["Kota Pontianak"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "kalimantan tengah",
      "kalteng",
      "palangkaraya",
      "palangka raya",
      "sampit",
      "kotawaringin",
      "kapuas",
      "katingan",
      "pulang pisau",
      "barito",
    ],
    label: "Kalimantan Tengah (Palangkaraya)",
    provinceName: "Kalimantan Tengah",
    precision: "kabupaten",
    coordinates: [113.9213, -2.2136],
    kabupatenCodes: ["6271"],
    kabupatenNames: ["Kalimantan Tengah"],
    kalurahanNames: ["Kota Palangkaraya"],
    region: "NASIONAL",
    defaultRadiusKm: 7.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "kalimantan selatan",
      "kalsel",
      "banjarmasin",
      "banjarbaru",
      "martapura",
      "tanah bumbu",
      "hulu sungai",
      "kotabaru",
    ],
    label: "Kalimantan Selatan (Banjarmasin)",
    provinceName: "Kalimantan Selatan",
    precision: "kabupaten",
    coordinates: [114.5908, -3.3194],
    kabupatenCodes: ["6371"],
    kabupatenNames: ["Kalimantan Selatan"],
    kalurahanNames: ["Kota Banjarmasin"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "kalimantan timur",
      "kaltim",
      "samarinda",
      "balikpapan",
      "kutai",
      "berau",
      "bontang",
      "penajam",
      "mahakam",
    ],
    label: "Kalimantan Timur (Samarinda–Balikpapan)",
    provinceName: "Kalimantan Timur",
    precision: "kabupaten",
    coordinates: [117.1537, -0.5022],
    kabupatenCodes: ["6472"],
    kabupatenNames: ["Kalimantan Timur"],
    kalurahanNames: ["Samarinda"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "kalimantan utara",
      "kaltara",
      "tarakan",
      "tanjung selor",
      "bulungan",
      "nunukan",
      "malinau",
    ],
    label: "Kalimantan Utara (Tarakan–Bulungan)",
    provinceName: "Kalimantan Utara",
    precision: "provinsi",
    coordinates: [117.6333, 3.3],
    kabupatenCodes: ["6571"],
    kabupatenNames: ["Kalimantan Utara"],
    kalurahanNames: ["Tarakan"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },

  // --- SULAWESI (6 Provinsi) ---
  {
    keywords: [
      "sulawesi utara",
      "sulut",
      "manado",
      "bitung",
      "minahasa",
      "tomohon",
      "sangihe",
      "talaud",
      "tahuna",
      "melonguane",
      "bolaang",
      "gunung ruang",
    ],
    label: "Sulawesi Utara (Manado)",
    provinceName: "Sulawesi Utara",
    precision: "kabupaten",
    coordinates: [124.8421, 1.4748],
    kabupatenCodes: ["7171"],
    kabupatenNames: ["Sulawesi Utara"],
    kalurahanNames: ["Kota Manado"],
    region: "NASIONAL",
    defaultRadiusKm: 6.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["gorontalo", "bone bolango", "pohuwato", "boalemo"],
    label: "Gorontalo",
    provinceName: "Gorontalo",
    precision: "provinsi",
    coordinates: [123.0595, 0.5435],
    kabupatenCodes: ["7571"],
    kabupatenNames: ["Gorontalo"],
    kalurahanNames: ["Kota Gorontalo"],
    region: "NASIONAL",
    defaultRadiusKm: 6.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "sulawesi tengah",
      "sulteng",
      "central sulawesi",
      "palu",
      "donggala",
      "sigi",
      "poso",
      "morowali",
      "banggai",
      "tolitoli",
      "parigi",
    ],
    label: "Sulawesi Tengah (Palu–Donggala–Sigi)",
    provinceName: "Sulawesi Tengah",
    precision: "kabupaten",
    coordinates: [119.8707, -0.8917],
    kabupatenCodes: ["7271"],
    kabupatenNames: ["Sulawesi Tengah"],
    kalurahanNames: ["Kota Palu"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["sulawesi barat", "sulbar", "mamuju", "majene", "polewali", "mamasa"],
    label: "Sulawesi Barat (Mamuju)",
    provinceName: "Sulawesi Barat",
    precision: "provinsi",
    coordinates: [118.8885, -2.6775],
    kabupatenCodes: ["7602"],
    kabupatenNames: ["Sulawesi Barat"],
    kalurahanNames: ["Mamuju"],
    region: "NASIONAL",
    defaultRadiusKm: 6.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "sulawesi selatan",
      "sulsel",
      "makassar",
      "gowa",
      "maros",
      "luwu",
      "masamba",
      "toraja",
      "parepare",
      "bone",
      "bulukumba",
      "sinjai",
    ],
    label: "Sulawesi Selatan (Makassar)",
    provinceName: "Sulawesi Selatan",
    precision: "kabupaten",
    coordinates: [119.4327, -5.1477],
    kabupatenCodes: ["7371"],
    kabupatenNames: ["Sulawesi Selatan"],
    kalurahanNames: ["Kota Makassar"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "sulawesi tenggara",
      "sultra",
      "kendari",
      "konawe",
      "kolaka",
      "buton",
      "baubau",
      "wakatobi",
      "muna",
    ],
    label: "Sulawesi Tenggara (Kendari)",
    provinceName: "Sulawesi Tenggara",
    precision: "provinsi",
    coordinates: [122.5151, -3.9985],
    kabupatenCodes: ["7471"],
    kabupatenNames: ["Sulawesi Tenggara"],
    kalurahanNames: ["Kota Kendari"],
    region: "NASIONAL",
    defaultRadiusKm: 6.0,
    defaultCorridorKm: 0,
  },

  // --- MALUKU & PAPUA (8 Provinsi) ---
  {
    keywords: [
      "maluku utara",
      "malut",
      "ternate",
      "tidore",
      "halmahera",
      "sofifi",
      "tobelo",
      "morotai",
      "gunung ibu",
      "dukono",
    ],
    label: "Maluku Utara (Ternate–Halmahera)",
    provinceName: "Maluku Utara",
    precision: "provinsi",
    coordinates: [127.3845, 0.7893],
    kabupatenCodes: ["8271"],
    kabupatenNames: ["Maluku Utara"],
    kalurahanNames: ["Ternate"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "maluku",
      "ambon",
      "seram",
      "tanimbar",
      "saumlaki",
      "buru",
      "banda",
      "tual",
    ],
    label: "Maluku (Ambon)",
    provinceName: "Maluku",
    precision: "provinsi",
    coordinates: [128.1814, -3.6954],
    kabupatenCodes: ["8171"],
    kabupatenNames: ["Maluku", "Maluku & Papua"],
    kalurahanNames: ["Ambon"],
    region: "NASIONAL",
    defaultRadiusKm: 6.5,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["papua barat daya", "sorong", "raja ampat", "teminabuan"],
    label: "Papua Barat Daya (Sorong)",
    provinceName: "Papua Barat Daya",
    precision: "provinsi",
    coordinates: [131.261, -0.8762],
    kabupatenCodes: ["9671"],
    kabupatenNames: ["Papua Barat Daya"],
    kalurahanNames: ["Kota Sorong"],
    region: "NASIONAL",
    defaultRadiusKm: 7.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["papua barat", "manokwari", "fakfak", "kaimana", "ransiki", "bintuni"],
    label: "Papua Barat (Manokwari)",
    provinceName: "Papua Barat",
    precision: "provinsi",
    coordinates: [134.062, -0.8615],
    kabupatenCodes: ["9202"],
    kabupatenNames: ["Papua Barat"],
    kalurahanNames: ["Manokwari"],
    region: "NASIONAL",
    defaultRadiusKm: 7.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["papua selatan", "merauke", "asmat", "mappi", "boven digoel"],
    label: "Papua Selatan (Merauke)",
    provinceName: "Papua Selatan",
    precision: "provinsi",
    coordinates: [140.4018, -8.4991],
    kabupatenCodes: ["9301"],
    kabupatenNames: ["Papua Selatan"],
    kalurahanNames: ["Merauke"],
    region: "NASIONAL",
    defaultRadiusKm: 7.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["papua tengah", "nabire", "timika", "mimika", "paniai", "intan jaya"],
    label: "Papua Tengah (Nabire–Timika)",
    provinceName: "Papua Tengah",
    precision: "provinsi",
    coordinates: [135.5015, -3.3667],
    kabupatenCodes: ["9401"],
    kabupatenNames: ["Papua Tengah"],
    kalurahanNames: ["Nabire"],
    region: "NASIONAL",
    defaultRadiusKm: 7.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: [
      "papua pegunungan",
      "jayawijaya",
      "wamena",
      "yahukimo",
      "tolikara",
      "nduga",
      "lanny jaya",
    ],
    label: "Papua Pegunungan (Wamena)",
    provinceName: "Papua Pegunungan",
    precision: "provinsi",
    coordinates: [138.9444, -4.0981],
    kabupatenCodes: ["9501"],
    kabupatenNames: ["Papua Pegunungan"],
    kalurahanNames: ["Wamena"],
    region: "NASIONAL",
    defaultRadiusKm: 7.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["jayapura", "sentani", "sarmi", "keerom", "biak", "yapen", "papua"],
    label: "Papua (Jayapura)",
    provinceName: "Papua",
    precision: "kabupaten",
    coordinates: [140.7181, -2.5916],
    kabupatenCodes: ["9171"],
    kabupatenNames: ["Papua"],
    kalurahanNames: ["Kota Jayapura"],
    region: "NASIONAL",
    defaultRadiusKm: 7.0,
    defaultCorridorKm: 0,
  },

  // --- Fallback nama pulau besar bila provinsi spesifik tidak disebut ---
  {
    keywords: ["sumatra", "sumatera"],
    label: "Sumatra",
    provinceName: "Sumatra",
    precision: "provinsi",
    coordinates: [100.3543, -0.9471],
    kabupatenCodes: ["1371"],
    kabupatenNames: ["Sumatra"],
    kalurahanNames: ["Wilayah Sumatra"],
    region: "NASIONAL",
    defaultRadiusKm: 7.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["kalimantan"],
    label: "Kalimantan",
    provinceName: "Kalimantan",
    precision: "provinsi",
    coordinates: [114.5908, -2.5],
    kabupatenCodes: ["6271"],
    kabupatenNames: ["Kalimantan"],
    kalurahanNames: ["Wilayah Kalimantan"],
    region: "NASIONAL",
    defaultRadiusKm: 7.0,
    defaultCorridorKm: 0,
  },
  {
    keywords: ["sulawesi"],
    label: "Sulawesi",
    provinceName: "Sulawesi",
    precision: "provinsi",
    coordinates: [119.8707, -1.8],
    kabupatenCodes: ["7271"],
    kabupatenNames: ["Sulawesi"],
    kalurahanNames: ["Wilayah Sulawesi"],
    region: "NASIONAL",
    defaultRadiusKm: 7.0,
    defaultCorridorKm: 0,
  },
];

/**
 * Menggabungkan kamus tambahan (`gazetteerExtra.ts`, N20-2) ke gazetteer dasar:
 *  - kata kunci tambahan ditambahkan ke entri TERAKHIR provinsi yang sama (entri tingkat provinsi);
 *  - kata kunci yang sudah ada di entri mana pun dilewati, sehingga urutan/hasil pencocokan lama TIDAK berubah;
 *  - entri maritim (mis. "selatan Jawa") ditambahkan di akhir sehingga provinsi/kabupaten selalu diprioritaskan.
 * Deterministik: murni fungsi dari dua konstanta data; dijalankan sekali saat modul dimuat.
 */
function mergeExtraPlaceKeywords(base: readonly GeocodePlace[]): readonly GeocodePlace[] {
  const known = new Set<string>();
  const lastIndexByProvince = new Map<string, number>();
  base.forEach((place, index) => {
    lastIndexByProvince.set(place.provinceName, index);
    for (const keyword of place.keywords) known.add(keyword);
  });

  const additions = new Map<number, string[]>();
  for (const [provinceName, keywords] of Object.entries(EXTRA_PLACE_KEYWORDS_BY_PROVINCE)) {
    const index = lastIndexByProvince.get(provinceName);
    if (index === undefined) continue; // provinsi tak dikenal dilewati (dijaga oleh unit test)
    for (const keyword of keywords) {
      if (known.has(keyword)) continue;
      known.add(keyword);
      const list = additions.get(index) ?? [];
      list.push(keyword);
      additions.set(index, list);
    }
  }

  const merged: GeocodePlace[] = base.map((place, index) => {
    const extra = additions.get(index);
    return extra ? { ...place, keywords: [...place.keywords, ...extra] } : place;
  });

  for (const maritime of EXTRA_MARITIME_PLACES) {
    const keywords = maritime.keywords.filter((keyword) => !known.has(keyword));
    if (keywords.length === 0) continue;
    for (const keyword of keywords) known.add(keyword);
    merged.push({
      keywords,
      label: maritime.label,
      provinceName: maritime.provinceName,
      precision: "provinsi",
      coordinates: [maritime.coordinates[0], maritime.coordinates[1]],
      kabupatenCodes: ["3000"],
      kabupatenNames: [maritime.provinceName],
      kalurahanNames: [maritime.kalurahanName],
      region: "NASIONAL",
      defaultRadiusKm: 7.0,
      defaultCorridorKm: 0,
    });
  }
  return merged;
}

const DIY_AND_INDONESIA_PLACES: readonly GeocodePlace[] = mergeExtraPlaceKeywords(BASE_PLACES);

/** Jumlah kata kunci gazetteer efektif (dasar + tambahan) — dipakai audit/tes untuk memastikan cakupan tidak menyusut. */
export function countGazetteerKeywords(): number {
  return DIY_AND_INDONESIA_PLACES.reduce((sum, place) => sum + place.keywords.length, 0);
}

export interface GeocodeResult {
  matched: boolean;
  label: string;
  provinceName: string;
  geoPrecision: GeoPrecision;
  coordinates: [number, number];
  kabupatenCodes: string[];
  kabupatenNames: string[];
  kalurahanNames: string[];
  region: "DIY" | "NASIONAL";
  radiusKm: number;
  corridorKm: number;
  localMention?: string;
  /** N25-3: "RT 05/RW 03" bila disebut (hanya diisi `geocodeNewsArticle`). */
  rtRw?: string;
}

export function classifyHazardFromText(text: string): HazardType {
  const lowered = text.toLowerCase();
  // "Tidak berpotensi/Tak berisiko tsunami" (lazim pada laporan gempa BMKG) bukan kejadian tsunami: gempa biasa.
  const hasNegatedTsunami =
    /\b(?:(?:tidak|tak|bukan|tanpa|nihil)\s+(?:berpotensi|berisiko|beresiko|memicu|picu|menimbulkan|menyebabkan|mengancam|ada\s+(?:potensi|risiko|ancaman))|(?:tanpa|nihil|aman\s+dari)\s+(?:potensi|risiko|resiko|ancaman|bahaya))\s+tsunami\b/i.test(
      lowered
    );
  if (
    !hasNegatedTsunami &&
    (lowered.includes("tsunami") || lowered.includes("peringatan dini tsunami"))
  ) {
    return "tsunami";
  }
  if (
    lowered.includes("likuifaksi") ||
    lowered.includes("liquefaction") ||
    lowered.includes("peluluhan tanah")
  ) {
    return "likuifaksi";
  }
  if (
    lowered.includes("karhutla") ||
    lowered.includes("kebakaran hutan") ||
    lowered.includes("kebakaran lahan") ||
    lowered.includes("kabut asap") ||
    lowered.includes("titik panas") ||
    lowered.includes("hotspot") ||
    lowered.includes("wildfire") ||
    lowered.includes("forest fire")
  ) {
    return "karhutla";
  }
  if (
    lowered.includes("lahar dingin") ||
    lowered.includes("banjir lahar") ||
    lowered.includes("aliran lahar") ||
    lowered.includes("lahar hujan")
  ) {
    return "lahar_dingin";
  }
  if (
    lowered.includes("banjir bandang") ||
    lowered.includes("flash flood") ||
    lowered.includes("galodo")
  ) {
    return "banjir_bandang";
  }
  if (
    lowered.includes("erupsi") ||
    lowered.includes("awan panas") ||
    lowered.includes("letusan") ||
    lowered.includes("vulkanik") ||
    lowered.includes("volcano") ||
    lowered.includes("eruption") ||
    lowered.includes("guguran lava") ||
    lowered.includes("krb iii") ||
    lowered.includes("meletus") ||
    lowered.includes("hujan abu") ||
    lowered.includes("lava pijar") ||
    lowered.includes("gunung api")
  ) {
    return "erupsi";
  }
  if (
    lowered.includes("gempa") ||
    lowered.includes("gempabumi") ||
    lowered.includes("tektonik") ||
    lowered.includes("magnitudo") ||
    lowered.includes("earthquake")
  ) {
    return "gempa";
  }
  if (
    lowered.includes("longsor") ||
    lowered.includes("landslide") ||
    lowered.includes("tanah gerak") ||
    lowered.includes("gerakan tanah") ||
    lowered.includes("tebing runtuh")
  ) {
    return "longsor";
  }
  if (
    lowered.includes("gelombang tinggi") ||
    lowered.includes("gelombang ekstrem") ||
    lowered.includes("gelombang pasang") ||
    /\bgelombang\s+(?:setinggi\s+)?\d{1,2}(?:[.,]\d)?(?:\s*(?:-|sampai)\s*\d{1,2})?\s*meter\b/.test(lowered) ||
    lowered.includes("abrasi") ||
    lowered.includes("ombak tinggi") ||
    lowered.includes("pasang maksimum") ||
    lowered.includes("coastal erosion")
  ) {
    return "gelombang_ekstrem";
  }
  if (
    lowered.includes("kekeringan") ||
    lowered.includes("drought") ||
    lowered.includes("krisis air") ||
    lowered.includes("kemarau") ||
    lowered.includes("droping air") ||
    lowered.includes("dropping air") ||
    lowered.includes("mengering") ||
    lowered.includes("waduk menyusut") ||
    lowered.includes("keringkan waduk")
  ) {
    return "kekeringan";
  }
  if (
    lowered.includes("angin kencang") ||
    lowered.includes("puting beliung") ||
    lowered.includes("badai") ||
    lowered.includes("siklon") ||
    lowered.includes("cyclone") ||
    lowered.includes("storm") ||
    lowered.includes("cuaca ekstrem") ||
    lowered.includes("pohon tumbang") ||
    lowered.includes("hujan angin") ||
    lowered.includes("angin ribut") ||
    lowered.includes("pusaran angin") ||
    lowered.includes("topan")
  ) {
    return "cuaca_ekstrem";
  }
  if (
    lowered.includes("banjir") ||
    lowered.includes("flood") ||
    lowered.includes("genangan") ||
    lowered.includes("meluap") ||
    lowered.includes("luapan") ||
    lowered.includes("tanggul jebol") ||
    lowered.includes("terendam") ||
    lowered.includes("tergenang") ||
    lowered.includes("air bah") ||
    // "rob" sebagai kata utuh (bukan potongan "probolinggo"/"robohkan")
    /\brob\b/.test(lowered)
  ) {
    return "banjir";
  }
  return "cuaca_ekstrem";
}

const DIY_KABUPATEN_CODES = new Set(["3401", "3402", "3403", "3404", "3471"]);
const DIY_KABUPATEN_NAMES = new Set([
  "sleman",
  "bantul",
  "kota yogyakarta",
  "kulon progo",
  "gunungkidul",
]);

export function isCoordinatesInDiyBox(
  coordinates: [number, number],
  includeOffshoreBuffer = false
): boolean {
  const [lng, lat] = coordinates;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
  if (includeOffshoreBuffer) {
    return lng >= 109.75 && lng <= 111.05 && lat >= -9.15 && lat <= -7.42;
  }
  return lng >= 109.95 && lng <= 110.9 && lat >= -8.25 && lat <= -7.5;
}

export function isCoordinatesInIndonesiaBox(coordinates: [number, number]): boolean {
  const [lng, lat] = coordinates;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
  return lng >= 94.5 && lng <= 141.5 && lat >= -11.5 && lat <= 6.5;
}

export function classifyIncidentRegionScope(
  inc: Pick<
    import("@/lib/types/incident").IncidentRecord,
    "regionScope" | "coordinates" | "kabupatenCodes" | "kabupatenNames" | "title" | "summary"
  >
): "DIY" | "NASIONAL" {
  if (inc.regionScope === "DIY" || inc.regionScope === "NASIONAL") {
    return inc.regionScope;
  }
  if (inc.kabupatenCodes.some((c) => DIY_KABUPATEN_CODES.has(c))) {
    return "DIY";
  }
  if (
    inc.kabupatenNames.some((n) => DIY_KABUPATEN_NAMES.has(n.trim().toLowerCase()))
  ) {
    return "DIY";
  }
  if (isCoordinatesInDiyBox(inc.coordinates, false)) {
    return "DIY";
  }
  const geo = geocodeIndonesiaText(`${inc.title} ${inc.summary}`, "NASIONAL");
  return geo.matched && geo.region === "DIY" ? "DIY" : "NASIONAL";
}

function escapeRegex(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasKeywordWordBoundary(loweredText: string, keyword: string): boolean {
  if (!loweredText.includes(keyword)) return false;
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(keyword)}(?:$|[^a-z0-9])`);
  return re.test(loweredText);
}

export function geocodeIndonesiaText(
  text: string,
  fallbackRegion: "DIY" | "NASIONAL" = "DIY"
): GeocodeResult {
  // Cegah "Papua New Guinea" / "Papua Nugini" salah cocok ke Provinsi Papua,
  // serta cegah kecamatan homonim Lahat Sumsel ("Merapi Timur/Barat/Selatan")
  // salah cocok ke Lereng Gunung Merapi (Sleman, DIY).
  const lowered = text
    .toLowerCase()
    .replace(/\bpapua\s+(?:new\s+guinea|nugini)\b/g, " ")
    .replace(/\bmerapi\s+(?:timur|barat|selatan)\b/g, "lahat sumatra selatan")
    // N20-2: homonim kata sehari-hari yang bukan toponim ("nasib malang", "malang melintang",
    // "batang pohon"/"sebatang kayu") tidak boleh memetakan berita ke Malang/Batang.
    .replace(/\b(?:nasib|sungguh|sangat|betapa|alangkah|begitu|amat|apes|terlalu|sial)\s+malang\b/g, " ")
    .replace(/\bmalang\s+(?:sekali|benar|nian|banget|melintang)\b/g, " ")
    .replace(/\b(?:pohon|kayu|sebatang|dahan|ranting)\s+batang\b|\bbatang\s+(?:pohon|kayu|tubuh|leher|hidung)\b/g, " ")
    // N20-2: "Angin Puting Beliung Serang Desa di Badung" — "serang" di sini kata kerja (menyerang), bukan kota Serang
    // (Banten); hanya setelah fenomena cuaca yang lazim jadi subjek kata kerja, agar "Banjir Serang" tetap kota Serang.
    .replace(/\b(beliung|badai|ombak|gelombang|petir|hujan es)\s+serang\b/g, "$1")
    // N20-2: toponim majemuk yang memuat nama tempat lain di provinsi berbeda dialihkan ke nama khas provinsi yang
    // benar ("Tanjung Balai Karimun" bukan Tanjung Balai, Sumatra Utara; "Barito Kuala" bukan Barito, Kalimantan Tengah).
    .replace(/\btanjung\s?balai\s+karimun\b/g, "karimun")
    .replace(/\bbarito\s+kuala\b/g, "marabahan");
  for (const place of DIY_AND_INDONESIA_PLACES) {
    for (const kw of place.keywords) {
      if (hasKeywordWordBoundary(lowered, kw)) {
        return {
          matched: true,
          label: place.label,
          provinceName: place.provinceName,
          geoPrecision: place.precision,
          coordinates: [place.coordinates[0], place.coordinates[1]],
          kabupatenCodes: [...place.kabupatenCodes],
          kabupatenNames: [...place.kabupatenNames],
          kalurahanNames: [...place.kalurahanNames],
          region: place.region,
          radiusKm: place.defaultRadiusKm,
          corridorKm: place.defaultCorridorKm,
        };
      }
    }
  }

  if (fallbackRegion === "NASIONAL") {
    return {
      matched: false,
      label: "Indonesia (Nasional)",
      provinceName: "Indonesia (Nasional)",
      geoPrecision: "nasional",
      coordinates: [113.9, -2.5],
      kabupatenCodes: ["ID"],
      kabupatenNames: ["Indonesia (Nasional)"],
      kalurahanNames: ["Wilayah Nasional"],
      region: "NASIONAL",
      radiusKm: 8.0,
      corridorKm: 0,
    };
  }

  return {
    matched: false,
    label: "Daerah Istimewa Yogyakarta (Koordinat Pusat)",
    provinceName: "Daerah Istimewa Yogyakarta",
    geoPrecision: "provinsi",
    coordinates: [110.3695, -7.8014],
    kabupatenCodes: ["3471"],
    kabupatenNames: ["Kota Yogyakarta"],
    kalurahanNames: ["Pusat DIY"],
    region: "DIY",
    radiusKm: 2.0,
    corridorKm: 0,
  };
}

const PRECISION_RANK: Record<GeoPrecision, number> = {
  kalurahan: 4,
  kabupaten: 3,
  provinsi: 2,
  nasional: 1,
};

function extractLocalMentionBeforeProvince(
  cleanTitle: string,
  provinceName: string
): string | undefined {
  if (!cleanTitle || !provinceName) return undefined;
  const escapedProv = escapeRegex(provinceName);
  // Pola 1: "<Lokasi Lokal> <Provinsi> ..." (mis. "Kampung Uning Aceh Dilanda...")
  const beforeProvRe = new RegExp(
    `(?:^|\\bdi\\s+)([A-Z][A-Za-z0-9'.-]+(?:\\s+[A-Z][A-Za-z0-9'.-]+){0,2})\\s+${escapedProv}\\b`
  );
  const m1 = beforeProvRe.exec(cleanTitle);
  if (m1?.[1]) {
    const cand = m1[1].trim();
    if (
      !/^(Banjir|Longsor|Gempa|Tsunami|Erupsi|Karhutla|Hujan|Angin|Cuaca|Gelombang|Bencana|Wilayah|Provinsi|Daerah|Pemerintah|Warga|Korban)$/i.test(
        cand
      )
    ) {
      return cand;
    }
  }
  // Pola 2: "di <Lokasi Lokal>, <Provinsi>"
  const commaProvRe = new RegExp(
    `\\bdi\\s+([A-Z][A-Za-z0-9'.-]+(?:\\s+[A-Z][A-Za-z0-9'.-]+){0,2})\\s*,\\s*${escapedProv}\\b`
  );
  const m2 = commaProvRe.exec(cleanTitle);
  if (m2?.[1]) {
    return m2[1].trim();
  }
  return undefined;
}

/**
 * Geocoder ketat khusus artikel berita media (Fail-Closed):
 * 1. Menghapus nama penerbit & dateline redaksi ("- ANTARA News Yogyakarta", "| Tribun Jogja", dll.)
 *    sebelum mencocokkan lokasi agar nama media tidak pernah memetakan berita asing/nasional ke DIY.
 * 2. Mengekstrak kota/kabupaten dari dateline lead berita (mis. `"BENER MERIAH, KOMPAS.com —"`)
 *    agar lokasi kabupaten di lead memperkaya judul tingkat provinsi (N17-1).
 * 3. Menolak teks berita luar negeri (mengembalikan `null`).
 * 4. TIDAK PERNAH memberi fallback Yogyakarta/DIY maupun koordinat nasional sembarangan:
 *    jika tidak ditemukan lokasi Indonesia di teks bersih, mengembalikan `null`.
 */
export function geocodeCleanNewsText(
  title: string,
  description?: string | null,
  publisher?: string | null
): GeocodeResult | null {
  const cleanTitle = stripPublisherFromNewsText(title, publisher);
  const datelineCity = extractDatelineLocation(description);
  const cleanDesc = stripPublisherFromNewsText(description ?? "", publisher);
  const leadSearchText = [datelineCity ?? "", cleanDesc]
    .filter((p) => p.trim().length > 0)
    .join(" ");

  const normTitle = normalizeLexiconText(cleanTitle);
  const foreignInTitle = matchLexiconPhrases(normTitle, FOREIGN_COUNTRY_TERMS);
  const titleGeo = geocodeIndonesiaText(cleanTitle, "NASIONAL");

  if (foreignInTitle.length > 0 && !titleGeo.matched) {
    return null;
  }

  if (titleGeo.matched) {
    // Jika judul hanya cocok pada tingkat provinsi, coba pertajam ke kabupaten/kalurahan dari lead/dateline
    if (titleGeo.geoPrecision === "provinsi" && leadSearchText) {
      const leadGeo = geocodeIndonesiaText(leadSearchText, "NASIONAL");
      if (
        leadGeo.matched &&
        leadGeo.provinceName === titleGeo.provinceName &&
        PRECISION_RANK[leadGeo.geoPrecision] > PRECISION_RANK[titleGeo.geoPrecision]
      ) {
        const localMention = extractLocalMentionBeforeProvince(
          cleanTitle,
          titleGeo.provinceName
        );
        return localMention ? { ...leadGeo, localMention } : leadGeo;
      }
    }

    if (titleGeo.geoPrecision === "provinsi") {
      const localMention = extractLocalMentionBeforeProvince(
        cleanTitle,
        titleGeo.provinceName
      );
      if (localMention) {
        return { ...titleGeo, localMention };
      }
    }
    return titleGeo;
  }

  if (leadSearchText) {
    const normDesc = normalizeLexiconText(cleanDesc);
    const foreignInDesc = matchLexiconPhrases(normDesc, FOREIGN_COUNTRY_TERMS);
    const descGeo = geocodeIndonesiaText(leadSearchText, "NASIONAL");
    if (foreignInDesc.length > 0 && !descGeo.matched) {
      return null;
    }
    if (descGeo.matched) {
      return descGeo;
    }
  }

  return null;
}

export function makeIncidentCirclePolygon(
  coordinates: [number, number],
  radiusKm: number,
  steps = 24
): Feature<Polygon> {
  const safeRadius = Math.max(0.35, radiusKm);
  const latDeg = safeRadius / 111.0;
  const lngDeg =
    safeRadius / (111.0 * Math.max(0.2, Math.cos((coordinates[1] * Math.PI) / 180)));

  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * Math.PI * 2;
    ring.push([
      Number((coordinates[0] + Math.cos(theta) * lngDeg).toFixed(5)),
      Number((coordinates[1] + Math.sin(theta) * latDeg).toFixed(5)),
    ]);
  }
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "Polygon",
      coordinates: [ring],
    },
  };
}

export function estimatePreliminaryLiveImpact(
  hazard: HazardType,
  severity: "waspada" | "siaga" | "awas",
  radiusKm: number
): {
  areaKm2: number;
  affected: number;
  affectedLow: number;
  affectedHigh: number;
  displaced: number;
  vulnerable: IncidentVulnerableBreakdown;
} {
  const areaKm2 = Math.max(0.5, Number((Math.PI * radiusKm * radiusKm * 0.45).toFixed(2)));
  const sevMult = severity === "awas" ? 1.8 : severity === "siaga" ? 1.2 : 0.7;
  const baseDensityByHazard: Record<HazardType, number> = {
    banjir: 420,
    banjir_bandang: 360,
    lahar_dingin: 280,
    longsor: 160,
    gempa: 380,
    tsunami: 520,
    likuifaksi: 340,
    erupsi: 310,
    cuaca_ekstrem: 220,
    gelombang_ekstrem: 180,
    kekeringan: 250,
    karhutla: 210,
  };

  const affected = Math.max(
    120,
    Math.round(areaKm2 * baseDensityByHazard[hazard] * sevMult)
  );
  const affectedLow = Math.max(50, Math.round(affected * 0.85));
  const affectedHigh = Math.round(affected * 1.15);

  const rates = getHazardRates(hazard, severity === "awas" ? 7 : 6);
  const displaced = Math.round(affected * rates.displacedRate);
  const vulnBase = displaced > 0 ? displaced : affected;

  return {
    areaKm2,
    affected,
    affectedLow,
    affectedHigh,
    displaced,
    vulnerable: {
      lansia: Math.round(vulnBase * 0.12),
      balita: Math.round(vulnBase * 0.08),
      ibuHamil: Math.round(vulnBase * 0.02),
      disabilitas: Math.round(vulnBase * 0.03),
    },
  };
}
