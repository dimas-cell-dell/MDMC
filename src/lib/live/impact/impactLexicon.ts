/**
 * N25-4 - kosakata ekstraktor angka dampak (murni data/regex; tanpa jaringan, tanpa jam, tanpa acak).
 * Semua pola dicocokkan pada teks huruf kecil.
 */

/** Singkatan yang titiknya BUKAN akhir kalimat (dilindungi sebelum pemisahan kalimat). */
export const SENTENCE_ABBREVIATIONS: readonly string[] = [
  "kec", "kel", "kab", "ds", "dsn", "jl", "no", "dr", "prof", "ir", "hj", "tn", "ny", "st", "sdr", "dll", "dsb", "dst",
  "yg", "dg", "sbg", "spt", "mis", "thn", "tgl", "rp", "ca", "maks", "min", "kg", "km", "cm",
];

/** Penanda prakiraan/andaian: angka pada klausa berpenanda ini BUKAN dampak yang sudah terjadi. */
export const FORECAST_MARKER_REGEX =
  /\b(?:berpotensi|potensi|diprediksi|prediksi|prakiraan|memprakirakan|diperkirakan\s+(?:akan|bisa|dapat)|akan|bakal|bisa|dapat|terancam|mengancam|ancaman|rawan|kemungkinan|jika|apabila|bila|andai|antisipasi|skenario|simulasi|jangan\s+sampai)\b/;

/** Kata kerja/kondisi dampak yang SUDAH terjadi (menetralkan penanda prakiraan yang datang sesudahnya). */
export const ACTUAL_CUE_REGEX =
  /\b(?:terendam|tergenang|terdampak|mengungsi|dievakuasi|diungsikan|meninggal|tewas|rusak|merusak|hanyut|menghanyutkan|tertimbun|tertimpa|menimbun|menimpa|melanda|merendam|menerjang|menggenangi|mengakibatkan|menyebabkan|menewaskan|terisolasi|terisolir|roboh|ambruk|retak|dilaporkan|tercatat|didata|mencatat|terjadi|kebanjiran|direndam|putus|terputus|jebol|hilang)\b/;

/** Kata benda/konteks banjir untuk tinggi air (BUKAN gelombang/tsunami/kolom abu). */
export const WATER_CONTEXT_REGEX = /\b(?:air|banjir|genang\w*|terendam|rendam\w*|merendam|luap\w*|meluap|rob|bandang|lahar|lumpur|kebanjiran)\b/;

/** Petunjuk bahwa angka + cm/meter adalah tinggi/kedalaman air. */
export const HEIGHT_CUE_REGEX =
  /\b(?:tinggi|ketinggian|setinggi|tingginya|kedalaman|sedalam|dalamnya|capai|mencapai|berkisar|genangan|naik|setara|sebatas|maksimal|maksimum|maks)\b/;

/** Kata yang menandakan cm/meter BUKAN tinggi air (retakan, panjang, ketebalan, jarak, curah hujan, abu). */
export const NON_HEIGHT_BLOCK_REGEX =
  /\b(?:retak\w*|panjang|sepanjang|lebar|selebar|diameter|tebal|setebal|ketebalan|jarak|berjarak|sejauh|radius|curah|hujan|abu|magnitudo|kedalaman\s+gempa|mdpl|gelombang|kolom)\b/;

/** Tinggi muka air di pos pantau/sungai (TMA) dan perubahannya BUKAN kedalaman genangan permukiman. */
export const GAUGE_CONTEXT_REGEX = /\b(?:debit|tma|duga\s+air|pos\s+(?:pantau|duga)|bendung\w*|pintu\s+air|katulampa|manggarai|status\s+siaga)\b/;
export const LEVEL_DELTA_CUE_REGEX = /\b(?:naik|turun|bertambah|berkurang|menyusut)\s*$/;

export const EVACUATION_CUE_REGEX =
  /\b(?:mengungsi|pengungsi|pengungsian|diungsikan|mengungsikan|dievakuasi|mengevakuasi|evakuasi|kehilangan\s+tempat\s+tinggal|ditampung)\b/;

export const AFFECTED_CUE_REGEX =
  /\b(?:terdampak|dampak|terisolasi|terisolir|terkena|menderita|korban\s+banjir|korban\s+terdampak|kebanjiran|terendam|tergenang)\b/;

export const DEATH_CUE_REGEX = /\b(?:meninggal(?:\s+dunia)?|tewas|menewaskan|menelan\s+korban|korban\s+jiwa|korban\s+tewas|korban\s+meninggal|korban\s+meninggal\s+dunia|renggut\w*)\b/;
export const INJURY_CUE_REGEX = /\b(?:luka(?:-luka)?(?:\s+(?:ringan|berat))?|terluka|melukai|korban\s+luka|dirawat)\b/;
export const MISSING_CUE_REGEX = /\b(?:hilang|dinyatakan\s+hilang|belum\s+ditemukan|dalam\s+pencarian)\b/;

/** Pembatal angka bantuan/pembangunan: "membangun 50 rumah" bukan dampak. */
export const AID_OR_BUILD_CUE_REGEX = /\b(?:membangun|dibangun|pembangunan|bantuan|disalurkan|menyalurkan|huntara|hunian\s+sementara|hunian\s+tetap|renovasi|rehabilitasi|rekonstruksi|paket)\b/;

export const DAMAGE_CUE_FOR_FACILITY_REGEX =
  /\b(?:rusak|merusak|ambruk|putus|terputus|terendam|tergenang|merendam|menggenangi|jebol|roboh|longsor|hanyut|terdampak|tertimbun|lumpuh|amblas|terisolasi|terganggu)\b/;

export const AREA_IMPACT_CUE_REGEX =
  /\b(?:terendam|puso|rusak|terbakar|kebakaran|hangus|dilalap|terdampak|gagal\s+panen|tergenang|longsor|merendam|menggenangi|lahan|sawah|kebun|tambak|hutan)\b/;

/** Fase (per klausa; cue terdekat menang). */
export const PHASE_RECEDING_REGEX =
  /\b(?:surut|menyurut|berangsur|tersisa|sisa|masih\s+(?:tergenang|terendam|mengungsi)|tinggal|mulai\s+kering)\b/;
export const PHASE_RECEDING_NEGATION_REGEX = /\b(?:belum(?:\s+juga)?|tak\s+kunjung|tidak|belum\s+ada\s+tanda)\s+(?:mulai\s+)?(?:surut|menyurut|berangsur)\b/;
export const PHASE_RECOVERED_REGEX =
  /\b(?:kembali\s+normal|sudah\s+normal|telah\s+normal|pulih|sudah\s+bersih|dibersihkan|pengungsi\s+pulang|kembali\s+ke\s+rumah)\b/;
export const PHASE_PEAK_REGEX =
  /\b(?:sempat|puncak\w*|terparah|terburuk|maks(?:imal|imum)?|mencapai|capai|sebelumnya|semula|awalnya)\b/;
export const PHASE_RISING_REGEX =
  /\b(?:terus\s+(?:naik|meluas|bertambah|meningkat)|meluas|bertambah|meningkat|makin|semakin|kian)\b/;

/** Kata bilangan Indonesia. */
export const NUMBER_WORD_VALUES: Readonly<Record<string, number>> = {
  nol: 0, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9,
};

/** Kata bilangan kasar -> rentang (dasar `DILAPORKAN`, keyakinan rendah). */
export const ROUGH_NUMBER_RANGES: Readonly<Record<string, readonly [number, number]>> = {
  belasan: [11, 19],
  puluhan: [10, 99],
  ratusan: [100, 999],
  ribuan: [1000, 9999],
};

/** Kata yang menghentikan nama lokasi (judul berhuruf kapital tiap kata). */
export const SCOPE_STOP_WORDS: ReadonlySet<string> = new Set([
  "capai", "mencapai", "terendam", "tergenang", "merendam", "rendam", "akibat", "karena", "hingga", "sampai", "setinggi",
  "tinggi", "puluhan", "ratusan", "ribuan", "warga", "rumah", "kk", "rt", "rw", "jiwa", "mengungsi", "dievakuasi",
  "terdampak", "banjir", "longsor", "genangan", "luapan", "air", "saat", "usai", "setelah", "dan", "yang", "dengan",
  "surut", "tersisa", "sedangkan", "sementara", "hanya", "maksimal", "naik", "kini", "masih", "sudah", "telah", "dari",
  "untuk", "pada", "dalam", "ke", "oleh", "menjadi", "mulai", "melanda", "menerjang", "rusak", "retak", "hanyut",
]);

export const SCOPE_ADMIN_WORDS: ReadonlySet<string> = new Set([
  "kecamatan", "kelurahan", "desa", "kabupaten", "kota", "kab", "kec", "kel", "dusun", "kampung", "kalurahan", "wilayah",
]);
