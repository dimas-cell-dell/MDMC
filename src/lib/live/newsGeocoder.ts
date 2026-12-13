/**
 * Geocoder berita tingkat kabupaten/kota–kelurahan (N25-3, Track G; perbaikan D-3).
 *
 * Akar D-3 (diukur N25-1): gazetteer dasar (`indonesiaGeocoder.ts`) hanya punya entri kabupaten spesifik untuk DIY dan
 * segelintir lokasi; selebihnya entri tingkat PROVINSI yang menamai provinsinya sendiri sebagai "kabupaten"
 * (`kabupatenNames: ["Jawa Timur"]` untuk Trenggalek; label "DKI Jakarta & Jabodetabek" berpresisi `kabupaten`).
 * Konsekuensi: pin berpindah ke titik tengah provinsi dan kejadian berbeda satu provinsi tampak sama.
 *
 * `geocodeNewsArticle` membungkus `geocodeCleanNewsText` (perilaku dasar TIDAK diubah) lalu, hanya bila hasil dasar kasar
 * atau tidak ada, memakai gazetteer kabupaten/kota publik (`regencyGazetteer.ts`) untuk:
 *   - menamai kabupaten/kota yang benar + kodenya + titik pusat dari berkas sumber (tidak ada koordinat dikarang);
 *   - mengumpulkan kecamatan/kelurahan/desa yang disebut (berlabel "Kec./Kel./Desa/Dusun X" atau nama resmi yang ada pada
 *     data wilayah kabupaten itu) ke `kalurahanNames`; nama yang tidak terverifikasi hanya menjadi `localMention`;
 *   - mengenali "RT 05/RW 03";
 *   - menurunkan presisi menjadi `provinsi` bila hanya provinsi yang diketahui (jujur, bukan `kabupaten`).
 * Wilayah DIY dan hasil dasar yang sudah spesifik tidak disentuh. Sisi-server (membaca berkas gazetteer).
 */
import {
  INDONESIA_38_PROVINCES,
  geocodeCleanNewsText,
  type GeocodeResult,
} from "@/lib/live/indonesiaGeocoder";
import {
  FOREIGN_COUNTRY_TERMS,
  extractDatelineLocation,
  matchLexiconPhrases,
  normalizeLexiconText,
  stripPublisherFromNewsText,
} from "@/lib/live/newsFilterLexicon";
import {
  findRegencyMentions,
  findUniqueSubunitMention,
  getSubdistricts,
  type RegencyMention,
} from "@/lib/live/regencyGazetteer";

const PROVINCE_LOWER: ReadonlySet<string> = new Set(INDONESIA_38_PROVINCES.map((name) => name.toLowerCase()));
const MAX_SUBUNITS = 6;

/** Hasil dasar kasar: presisi provinsi/nasional, atau "kabupaten" yang seluruh namanya adalah nama provinsi. */
function isCoarse(base: GeocodeResult): boolean {
  if (base.region === "DIY") return false;
  if (base.geoPrecision === "provinsi" || base.geoPrecision === "nasional") return true;
  return base.kabupatenNames.length > 0 && base.kabupatenNames.every((name) => PROVINCE_LOWER.has(name.toLowerCase()));
}

const LABEL_WORDS = "kecamatan|kec\\.?|kelurahan|kel\\.?|desa|dusun|dsn\\.?|kampung|nagari|gampong";
const LABELED_UNIT_REGEX = new RegExp(
  `\\b(?:${LABEL_WORDS})\\s+([A-Z][A-Za-z0-9'\\-]*(?:\\s+[A-Z][A-Za-z0-9'\\-]*){0,2})`,
  "g"
);
const RT_RW_REGEX = /\bRT\.?\s*(\d{1,3})\s*[/,\-]?\s*RW\.?\s*(\d{1,3})\b/i;

/** Kata berhuruf kapital yang BUKAN bagian nama tempat (kata bahaya/dampak/administratif/singkatan). */
const NON_PLACE_WORDS: ReadonlySet<string> = new Set(
  (
    "banjir longsor gempa tsunami erupsi genangan luapan rendam merendam terendam tergenang warga rumah perumahan kampung " +
    "kecamatan kabupaten kota kelurahan desa dusun provinsi kali sungai bnpb bpbd basarnas laporan hujan angin puting beliung " +
    "tanah gerak bergerak akibat saat setelah sejumlah puluhan ratusan tinggi air jalan raya utara selatan barat timur tengah"
  ).split(/\s+/)
);

function isNonPlaceWord(word: string): boolean {
  const lower = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!lower) return true;
  if (NON_PLACE_WORDS.has(lower)) return true;
  return /^[A-Z]{2,5}$/.test(word); // singkatan (BPBD, BNPB, NTB, RT)
}

function trimUnit(raw: string): string {
  const words = raw.trim().split(/\s+/);
  const kept: string[] = [];
  for (const word of words) {
    if (new RegExp(`^(?:${LABEL_WORDS})$`, "i").test(word)) break; // label berikutnya mengakhiri nama
    kept.push(word.replace(/[,.;:]+$/, ""));
    if (/[,.;:]$/.test(word)) break;
  }
  return kept.join(" ").trim();
}

/** Nama tempat tak berlabel yang berdiri tepat sebelum sebutan kabupaten/kota ("di Cipayeun Tangerang"). */
function localMentionBefore(originalText: string, mention: RegencyMention): string | undefined {
  const aliasWords = mention.alias.split(" ").map((w) => w.replace(/[^a-z0-9]/g, ""));
  const tokens = originalText.split(/\s+/);
  const lowerTokens = tokens.map((t) => t.toLowerCase().replace(/[^a-z0-9]/g, ""));
  for (let i = 0; i + aliasWords.length <= tokens.length; i += 1) {
    if (aliasWords.every((w, k) => lowerTokens[i + k] === w)) {
      const chain: string[] = [];
      for (let j = i - 1; j >= 0 && chain.length < 3; j -= 1) {
        const token = tokens[j];
        if (/[,;:]$/.test(token) && chain.length > 0) break;
        if (!/^[A-Z][A-Za-z0-9'\-]*$/.test(token.replace(/[,;:.]+$/, ""))) break;
        const clean = token.replace(/[,;:.]+$/, "");
        if (isNonPlaceWord(clean)) {
          if (chain.length === 0) return undefined;
          break;
        }
        chain.unshift(clean);
      }
      return chain.length > 0 ? chain.join(" ") : undefined;
    }
  }
  return undefined;
}

interface UnitFinding {
  name: string;
  at: number;
}

/** Kecamatan/kelurahan/desa/dusun yang disebut: berlabel (selalu) dan nama resmi telanjang pada data wilayah kabupaten itu. */
function collectSubunits(originalText: string, regencyKode: string, regencyCore: string): string[] {
  const found: UnitFinding[] = [];
  const official = getSubdistricts(regencyKode);
  const officialByLower = new Map<string, string>();
  for (const name of [...official.kec, ...official.desa]) officialByLower.set(name.toLowerCase(), name);

  for (const match of originalText.matchAll(LABELED_UNIT_REGEX)) {
    const name = trimUnit(match[1] ?? "");
    if (!name || isNonPlaceWord(name.split(" ")[0])) continue;
    found.push({ name: officialByLower.get(name.toLowerCase()) ?? name, at: match.index ?? 0 });
  }

  // Nama resmi telanjang ("di Cipete Utara", "Warga Madapangga"): kata utuh, >= 5 huruf, bukan kata umum/nama kabupaten.
  const padded = ` ${normalizeLexiconText(originalText)} `;
  for (const [lower, canonical] of officialByLower) {
    const key = normalizeLexiconText(lower);
    if (key.length < 5 || key === regencyCore) continue;
    if (NON_PLACE_WORDS.has(key) || PROVINCE_LOWER.has(key)) continue;
    const at = padded.indexOf(` ${key} `);
    if (at >= 0) found.push({ name: canonical, at: at + 1_000_000 });
  }

  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const unit of found.sort((a, b) => a.at - b.at || a.name.localeCompare(b.name))) {
    const key = unit.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    ordered.push(unit.name);
    if (ordered.length >= MAX_SUBUNITS) break;
  }
  return ordered;
}

function chooseMention(mentions: readonly RegencyMention[], province: string | undefined): RegencyMention | undefined {
  if (province) {
    const same = mentions.find((m) => m.regency.provinsi === province);
    if (same) return same;
    return undefined;
  }
  return mentions[0];
}

export function geocodeNewsArticle(
  title: string,
  description?: string | null,
  publisher?: string | null
): GeocodeResult | null {
  const base = geocodeCleanNewsText(title, description, publisher);
  if (base && !isCoarse(base)) return base;

  const cleanTitle = stripPublisherFromNewsText(title, publisher);
  const cleanDesc = stripPublisherFromNewsText(description ?? "", publisher);
  const dateline = extractDatelineLocation(description);
  const leadText = [dateline ?? "", cleanDesc].filter((part) => part.trim().length > 0).join(" ");

  if (!base) {
    // Tidak ada tempat yang dikenal gazetteer dasar: berita luar negeri tetap ditolak seperti perilaku dasar.
    const foreign = matchLexiconPhrases(normalizeLexiconText(`${cleanTitle} ${cleanDesc}`), FOREIGN_COUNTRY_TERMS);
    if (foreign.length > 0) return null;
  }

  const province = base?.provinceName;
  const titleMention = chooseMention(findRegencyMentions(cleanTitle, province), province);
  const leadMention = titleMention ? undefined : chooseMention(findRegencyMentions(leadText, province), province);
  let mention = titleMention ?? leadMention;
  if (!mention) {
    // Berita yang hanya menyebut kelurahan/desa/kecamatan ("di Cipete Utara"): turunkan kabupaten HANYA bila nama itu
    // tunggal di seluruh Indonesia dan provinsinya cocok dengan petunjuk geocoder dasar.
    const bySubunit = findUniqueSubunitMention(cleanTitle, province) ?? findUniqueSubunitMention(leadText, province);
    if (bySubunit) mention = { regency: bySubunit.regency, alias: "", index: -1, explicit: false };
  }
  if (!mention) {
    if (!base) return null;
    // Jujur: hanya provinsi yang diketahui — presisi `provinsi`, bukan `kabupaten` berisi nama provinsi.
    return base.geoPrecision === "kabupaten" ? { ...base, geoPrecision: "provinsi" } : base;
  }

  const { regency } = mention;
  const searchText = `${cleanTitle} ${leadText}`;
  const kalurahanNames = collectSubunits(searchText, regency.kode, regency.inti.toLowerCase());
  const rtRw = RT_RW_REGEX.exec(searchText);
  const localMention = (mention.alias ? localMentionBefore(titleMention ? cleanTitle : leadText, mention) : undefined) ?? base?.localMention;
  const result: GeocodeResult = {
    matched: true,
    label: `${regency.nama}, ${regency.provinsi}`,
    provinceName: regency.provinsi,
    geoPrecision: "kabupaten",
    coordinates: [regency.lng, regency.lat],
    kabupatenCodes: [regency.kode.replace(".", "")],
    kabupatenNames: [regency.nama],
    kalurahanNames,
    region: "NASIONAL",
    radiusKm: regency.jenis === "Kota" ? 3 : 5,
    corridorKm: 0,
    ...(localMention ? { localMention } : {}),
    ...(rtRw ? { rtRw: `RT ${rtRw[1]}/RW ${rtRw[2]}` } : {}),
  };
  return result;
}
