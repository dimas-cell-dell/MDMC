/**
 * Gelombang kueri berita nasional (N25-2, Track G).
 *
 * Latar: kueri lama berbasis FRASA TEPAT dan mensyaratkan salah satu kata wilayah (`Indonesia OR Aceh OR Sumatra OR ...`),
 * sehingga kejadian tanpa kata itu ("Jakarta", "Banten", "Sumatera", "tanah bergerak", "genangan", "luapan") tidak tertangkap
 * (diagnosis D-2, `docs/AUDIT-COVERAGE-N25.md`). Modul ini membangkitkan kueri secara MURNI dan deterministik:
 *   (a) per KELUARGA BAHAYA tanpa kata wilayah apa pun (8 keluarga);
 *   (b) per GELOMBANG WILAYAH (6 kelompok yang bersama-sama menutup 38 provinsi, dua ejaan Sumatera/Sumatra) digabung dengan
 *       keluarga bahaya utama — dua kueri per gelombang (banjir+longsor; dan gempa/angin/erupsi/karhutla/pesisir/kekeringan).
 * Semua kueri berjendela `when:2d`, ter-encode benar, dan <= `NEWS_QUERY_MAX_URL_LENGTH`. Tiap kueri didaftarkan di
 * `sourceRegistry.ts` sebagai umpan terpisah (id stabil) agar pemantau N20-5 menilai mutunya; mutu hasil dijaga saringan
 * berlapis, bukan kueri.
 *
 * MODUL DAUN (tanpa impor modul `live/` lain) — aman dibaca registri dan tes tanpa jaringan.
 */

export const NEWS_QUERY_MAX_URL_LENGTH = 1800;
export const NEWS_QUERY_WINDOW = "when:2d";
const GOOGLE_NEWS_SEARCH = "https://news.google.com/rss/search";

export interface NewsHazardFamily {
  id: string;
  label: string;
  /** Ekspresi `OR` tanpa tanda kurung terluar; frasa multi-kata berkutip. */
  expression: string;
}

export const NEWS_HAZARD_FAMILIES: readonly NewsHazardFamily[] = [
  { id: "banjir", label: "Banjir & genangan", expression: 'banjir OR genangan OR luapan OR "air meluap" OR "rumah terendam" OR "warga mengungsi"' },
  { id: "longsor", label: "Longsor & tanah bergerak", expression: 'longsor OR "tanah bergerak" OR "tanah gerak" OR "pergerakan tanah" OR amblas' },
  { id: "gempa", label: "Gempa bumi", expression: 'gempa OR "gempa bumi" OR "gempa magnitudo"' },
  { id: "angin", label: "Angin kencang & puting beliung", expression: '"angin kencang" OR "puting beliung" OR "pohon tumbang"' },
  { id: "erupsi", label: "Erupsi gunung api", expression: 'erupsi OR "awan panas" OR lahar' },
  { id: "karhutla", label: "Kebakaran hutan & lahan", expression: 'karhutla OR "kebakaran hutan"' },
  { id: "pesisir", label: "Gelombang tinggi, abrasi, rob", expression: '"gelombang tinggi" OR abrasi OR rob' },
  { id: "kekeringan", label: "Kekeringan & krisis air", expression: 'kekeringan OR "krisis air bersih"' },
];

interface WaveDef {
  id: string;
  label: string;
  provinces: readonly string[];
  /** Tambahan istilah (pulau, kota/kabupaten yang sering diberitakan); nama provinsi diturunkan otomatis. */
  extraTerms: readonly string[];
}

const WAVE_DEFS: readonly WaveDef[] = [
  {
    id: "sumatera",
    label: "Sumatera",
    provinces: ["Aceh", "Sumatra Utara", "Sumatra Barat", "Riau", "Kepulauan Riau", "Jambi", "Bengkulu", "Sumatra Selatan", "Kepulauan Bangka Belitung", "Lampung"],
    extraTerms: ["Sumatera", "Sumatra", "Medan", "Padang", "Padang Pariaman", "Palembang"],
  },
  {
    id: "jabodetabek_jabar",
    label: "DKI Jakarta, Banten, Jawa Barat",
    provinces: ["DKI Jakarta", "Banten", "Jawa Barat"],
    extraTerms: ["Jakarta", "Tangerang", "Bekasi", "Bogor", "Depok", "Bandung", "Cirebon", "Sukabumi", "Garut"],
  },
  {
    id: "jawa_tengah_diy_jatim",
    label: "Jawa Tengah, DI Yogyakarta, Jawa Timur",
    provinces: ["Jawa Tengah", "Daerah Istimewa Yogyakarta", "Jawa Timur"],
    extraTerms: ["Semarang", "Yogyakarta", "Surabaya", "Malang", "Trenggalek", "Pacitan", "Banyuwangi"],
  },
  {
    id: "bali_nusa_tenggara",
    label: "Bali, NTB, NTT",
    provinces: ["Bali", "Nusa Tenggara Barat", "Nusa Tenggara Timur"],
    extraTerms: ["NTB", "NTT", "Lombok", "Bima", "Dompu", "Sumbawa", "Kupang", "Flores"],
  },
  {
    id: "kalimantan",
    label: "Kalimantan",
    provinces: ["Kalimantan Barat", "Kalimantan Tengah", "Kalimantan Selatan", "Kalimantan Timur", "Kalimantan Utara"],
    extraTerms: ["Kalimantan", "Pontianak", "Banjarmasin", "Samarinda", "Balikpapan", "Palangka Raya", "Tarakan"],
  },
  {
    id: "sulawesi_maluku_papua",
    label: "Sulawesi, Maluku, Papua",
    provinces: [
      "Sulawesi Utara", "Gorontalo", "Sulawesi Tengah", "Sulawesi Barat", "Sulawesi Selatan", "Sulawesi Tenggara",
      "Maluku", "Maluku Utara",
      "Papua", "Papua Barat", "Papua Selatan", "Papua Tengah", "Papua Pegunungan", "Papua Barat Daya",
    ],
    extraTerms: ["Sulawesi", "Makassar", "Manado", "Palu", "Kendari", "Ambon", "Ternate", "Jayapura", "Sorong"],
  },
];

function quoteTerm(term: string): string {
  return /\s/.test(term) ? `"${term}"` : term;
}

function waveTerms(def: WaveDef): string[] {
  const out: string[] = [];
  const push = (term: string) => {
    const q = quoteTerm(term);
    if (!out.includes(q)) out.push(q);
  };
  for (const province of def.provinces) {
    push(province);
    if (province.includes("Sumatra")) push(province.replace("Sumatra", "Sumatera"));
  }
  for (const term of def.extraTerms) push(term);
  return out;
}

export interface NewsRegionWave {
  id: string;
  label: string;
  /** Provinsi (ejaan INDONESIA_38_PROVINCES); gabungan seluruh gelombang = 38 provinsi. */
  provinces: readonly string[];
  /** Istilah wilayah pada kueri: nama provinsi (dua ejaan Sumatra/Sumatera), pulau, kota/kabupaten yang sering diberitakan. */
  terms: readonly string[];
}

export const NEWS_REGION_WAVES: readonly NewsRegionWave[] = WAVE_DEFS.map((def) => ({
  id: def.id,
  label: def.label,
  provinces: def.provinces,
  terms: waveTerms(def),
}));
export interface NewsQuerySpec {
  /** Id umpan registri; stabil: `google_news_q_bahaya_<keluarga>` atau `google_news_q_wilayah_<gelombang>_<a|b>`. */
  id: string;
  kind: "keluarga_bahaya" | "gelombang_wilayah";
  hazardFamily: string;
  wave?: string;
  label: string;
  query: string;
  url: string;
  /** Interval minimum antarpermintaan jaringan (detik): sopan terhadap agregator. */
  intervalSec: number;
}

function buildUrl(query: string): string {
  const encoded = encodeURIComponent(query).replace(/%20/g, "+");
  return `${GOOGLE_NEWS_SEARCH}?q=${encoded}&hl=id&gl=ID&ceid=ID:id`;
}

function spec(
  id: string,
  kind: NewsQuerySpec["kind"],
  hazardFamily: string,
  label: string,
  body: string,
  intervalSec: number,
  wave?: string
): NewsQuerySpec {
  const query = `${body} ${NEWS_QUERY_WINDOW}`;
  return { id, kind, hazardFamily, wave, label, query, url: buildUrl(query), intervalSec };
}

const FLOOD_LANDSLIDE = NEWS_HAZARD_FAMILIES.filter((f) => f.id === "banjir" || f.id === "longsor");
const OTHER_HAZARDS = NEWS_HAZARD_FAMILIES.filter((f) => f.id !== "banjir" && f.id !== "longsor");

function group(families: readonly NewsHazardFamily[]): string {
  return `(${families.map((f) => f.expression).join(" OR ")})`;
}

/** Daftar kueri deterministik: keluarga bahaya (tanpa wilayah) dahulu, lalu gelombang wilayah. */
export function buildNewsQueries(): NewsQuerySpec[] {
  const out: NewsQuerySpec[] = [];
  for (const family of NEWS_HAZARD_FAMILIES) {
    out.push(spec(`google_news_q_bahaya_${family.id}`, "keluarga_bahaya", family.id, `Google News — ${family.label} (seluruh Indonesia)`, `(${family.expression})`, 300));
  }
  for (const wave of NEWS_REGION_WAVES) {
    const regionGroup = `(${wave.terms.join(" OR ")})`;
    out.push(
      spec(`google_news_q_wilayah_${wave.id}_a`, "gelombang_wilayah", "banjir_longsor", `Google News — Banjir & longsor, ${wave.label}`, `${group(FLOOD_LANDSLIDE)} ${regionGroup}`, 600, wave.id),
      spec(`google_news_q_wilayah_${wave.id}_b`, "gelombang_wilayah", "bahaya_lain", `Google News — Gempa, angin, erupsi, karhutla, pesisir, kekeringan, ${wave.label}`, `${group(OTHER_HAZARDS)} ${regionGroup}`, 600, wave.id)
    );
  }
  return out;
}
