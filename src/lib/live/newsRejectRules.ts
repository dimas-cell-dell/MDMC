/**
 * Aturan tolak berlapis & deteksi bukti kejadian untuk saringan berita bencana alam (N20-2).
 *
 * Mengapa modul terpisah: `newsFilterLexicon.ts` menyimpan DAFTAR frasa (kamus datar). Banyak kegagalan
 * yang ditemukan audit golden set N20-1 bukan soal kata tunggal, melainkan pola kalimat judul
 * (mis. "Bus Terguling ... Rawan Longsor" = kecelakaan lalu lintas, "Tsunami PHK Melanda Industri" = metafora).
 * Semua fungsi di sini MURNI (tanpa jaringan, tanpa jam, tanpa acak) dan bekerja pada teks yang sudah
 * dinormalisasi `normalizeLexiconText` (huruf kecil, hanya `a-z0-9` dan spasi tunggal).
 *
 * Prinsip desain:
 *  1. Aturan berbasis JUDUL (judul adalah klaim utama berita); isi/lead hanya dipakai untuk penanda kuat.
 *  2. Setiap aturan punya pengecualian eksplisit bila judul memuat nama bahaya sebagai KEJADIAN AKTUAL
 *     (bukan sekadar deskriptor risiko seperti "jalur rawan longsor").
 *  3. Setiap hit membawa `layer` + `label` berbahasa Indonesia agar muncul apa adanya pada alasan tolak.
 */

import { matchLexiconPhrases } from "@/lib/live/newsFilterLexicon";

export type NewsRejectLayer =
  | "bukan_bencana_alam"
  | "metafora"
  | "hoaks"
  | "genre"
  | "prakiraan"
  | "respons"
  | "pemulihan"
  | "retrospektif";

export interface NewsRejectHit {
  layer: NewsRejectLayer;
  /** Label ringkas untuk alasan tolak (Bahasa Indonesia). */
  label: string;
}

/* -------------------------------------------------------------------------------------------------
 * Nama bahaya sebagai KEJADIAN AKTUAL (bukan deskriptor risiko)
 * ----------------------------------------------------------------------------------------------- */

const HAZARD_NOUN_REGEX =
  /\b(?:banjir|longsor|gempa|gempabumi|tsunami|erupsi|meletus|letusan|puting beliung|angin kencang|angin ribut|badai|siklon|topan|kekeringan|karhutla|likuifaksi|lahar|abrasi|gelombang tinggi|gelombang pasang|awan panas|hujan abu|pohon tumbang|tanah bergerak|kebakaran hutan|kebakaran lahan|kabut asap|titik panas|air bah|genangan|luapan|meluap|tanah gerak|pergerakan tanah|amblas|banjir rob)\b/;

/** Deskriptor risiko yang BUKAN kejadian: "jalur rawan longsor", "potensi banjir", "waspada gempa", dst. */
const RISK_DESCRIPTOR_STRIP_REGEX =
  /\b(?:rawan|rentan|potensi|berpotensi|risiko|zona|kawasan rawan|daerah rawan|titik rawan|waspada|siaga|antisipasi|cegah|mitigasi|simulasi|latihan|jalur rawan)\s+(?:bencana\s+)?(?:banjir bandang|banjir|tanah longsor|longsor|gempa bumi|gempabumi|gempa|tsunami|erupsi|puting beliung|angin kencang|kekeringan|karhutla|kebakaran hutan|likuifaksi|abrasi|gelombang tinggi|cuaca ekstrem)\b/g;

/**
 * Benar bila judul menyebut nama bahaya sebagai kejadian (setelah deskriptor risiko dibuang).
 * "Truk Terguling di Jalur Rawan Longsor" -> false; "Truk Terguling Tertimpa Longsor" -> true.
 */
export function hasActualHazardNoun(normalizedTitle: string): boolean {
  if (!normalizedTitle) return false;
  return HAZARD_NOUN_REGEX.test(normalizedTitle.replace(RISK_DESCRIPTOR_STRIP_REGEX, " "));
}

/**
 * Frasa KERENTANAN ("rawan pohon tumbang", "rentan banjir bandang", "rawan bencana") menyebut bahaya sebagai sifat
 * suatu tempat, bukan kejadian. Kata kerja/dampak di dalamnya ("tumbang", "pohon tumbang") tidak boleh dihitung sebagai
 * bukti kejadian: "Pemkot petakan ruas jalan rawan pohon tumbang akibat angin kencang" adalah pemetaan (N20-6).
 * Dipakai HANYA untuk menghitung bukti; deteksi imbauan/mitigasi tetap membaca teks asli ("rawan banjir" ada pada
 * `HARD_REJECT_MITIGATION_ADVISORY`). Kata kerja kejadian yang berdiri sendiri ("rawan banjir kembali TERENDAM") tetap utuh.
 */
const SUSCEPTIBILITY_PHRASE_REGEX =
  /\b(?:rawan|rentan)\s+(?:bencana\s+)?(?:pohon tumbang|banjir bandang|banjir rob|banjir|tanah longsor|longsor|gempa bumi|gempabumi|gempa|angin puting beliung|puting beliung|angin kencang|angin ribut|kekeringan|tsunami|abrasi|karhutla|kebakaran hutan|kebakaran lahan|kebakaran|erupsi|likuifaksi|genangan|bencana)\b/g;

export function neutralizeSusceptibilityPhrases(normalizedText: string): string {
  if (!normalizedText) return normalizedText;
  return normalizedText.replace(SUSCEPTIBILITY_PHRASE_REGEX, " ").replace(/\s+/g, " ").trim();
}

/**
 * Objek pekerjaan perbaikan yang menyebut kerusakan ("PLN perbaiki jaringan RUSAK", "bersihkan jalan TERTIMBUN"): kata
 * kerusakan di sana menerangkan benda yang diperbaiki, bukan kejadian yang dilaporkan. Dibuang sebelum menilai
 * "bukti kejadian kuat di klausa utama" agar lapisan respons/pemulihan tetap berlaku (N20-6). Jarak ≤ 2 kata di antara
 * kata kerja perbaikan dan kata kerusakan agar kerusakan nyata di anak kalimat lain ("tangani banjir, puluhan rumah
 * rusak") tidak ikut terbuang.
 */
const REPAIR_OBJECT_REGEX =
  /\b(?:perbaiki|memperbaiki|diperbaiki|perbaikan|pulihkan|memulihkan|dipulihkan|pemulihan|bersihkan|membersihkan|dibersihkan|pembersihan|tangani|menangani|ditangani|penanganan|bangun kembali|membangun kembali|rehabilitasi|merehabilitasi|rekonstruksi)\s+(?:[a-z0-9]+\s+){0,2}?(?:rusak|ambruk|roboh|ambrol|amblas|jebol|hancur|hangus|runtuh|terendam|tergenang|tertimbun|tertimpa|terputus|putus|terbakar)\b/g;

export function stripRepairObjects(normalizedClause: string): string {
  if (!normalizedClause) return normalizedClause;
  return normalizedClause.replace(REPAIR_OBJECT_REGEX, " ").replace(/\s+/g, " ").trim();
}

/**
 * Frasa PENERIMA bantuan yang menyebut bahaya ("Salurkan Bantuan untuk Enam KK KORBAN PUTING BELIUNG DAN POHON TUMBANG"):
 * nama bahaya (termasuk "pohon tumbang") di sana menerangkan siapa penerimanya, bukan kejadian yang dilaporkan. Dibuang
 * sebelum menilai "bukti kejadian kuat di klausa utama" agar lapisan respons tetap berlaku (N20-6). Hanya frasa
 * "untuk/kepada/bagi (≤ 4 kata) korban|penyintas|pengungsi|terdampak <bahaya> [dan/serta <bahaya>]" yang dibuang; kata kerja
 * kejadian yang berdiri sendiri sesudahnya ("... untuk korban banjir RENDAM rumah di Demak, warga MENGUNGSI") tetap utuh —
 * penyaluran bantuan yang juga melaporkan kejadian tetap laporan kejadian.
 */
const BENEFICIARY_HAZARD_NAMES =
  "pohon tumbang|banjir bandang|banjir rob|banjir|tanah longsor|longsor|gempa bumi|gempabumi|gempa|angin puting beliung|puting beliung|angin kencang|angin ribut|kekeringan|tsunami|abrasi|karhutla|kebakaran hutan|kebakaran lahan|kebakaran|erupsi|likuifaksi|genangan";
const BENEFICIARY_HAZARD_REGEX = new RegExp(
  `\\b(?:untuk|kepada|bagi)\\s+(?:[a-z0-9]+\\s+){0,4}?(?:korban|penyintas|pengungsi|terdampak)\\s+(?:${BENEFICIARY_HAZARD_NAMES})(?:\\s+(?:dan|serta)\\s+(?:${BENEFICIARY_HAZARD_NAMES}))*\\b`,
  "g"
);

export function stripBeneficiaryHazards(normalizedClause: string): string {
  if (!normalizedClause) return normalizedClause;
  return normalizedClause.replace(BENEFICIARY_HAZARD_REGEX, " ").replace(/\s+/g, " ").trim();
}

/* -------------------------------------------------------------------------------------------------
 * 1. Kejadian BUKAN bencana alam (kecelakaan, kebakaran bangunan, ledakan, keracunan, kriminal, wabah)
 * ----------------------------------------------------------------------------------------------- */

const VEHICLE_WORDS =
  "truk|bus|mobil|motor|sepeda motor|kendaraan|pikap|pickup|pick up|angkot|minibus|tronton|dump truck|truk tangki|kereta api|kereta|kapal|kapal feri|kapal penumpang|perahu|speedboat|pesawat|pesawat latih|helikopter|becak|pengendara|sopir|pengemudi";
const VEHICLE_ACCIDENT_REGEX = new RegExp(
  `\\b(?:${VEHICLE_WORDS})\\b.*\\b(?:terguling|terbalik|tabrakan|menabrak|ditabrak|bertabrakan|oleng|masuk jurang|terperosok|rem blong|kehilangan kendali|tergelincir|anjlok|jatuh)\\b|\\b(?:kecelakaan|tabrak lari|laka lantas|tabrakan beruntun)\\b`
);

const FIRE_WORD_REGEX =
  /\b(?:terbakar|kebakaran|dilalap api|dilahap api|si jago merah|ludes dilalap|hangus dilalap|korsleting)\b/;
const STRUCTURE_WORD_REGEX =
  /\b(?:rumah|rumah makan|gedung|pasar|pabrik|gudang|toko|kios|ruko|restoran|warung|sekolah|kantor|mal|hotel|rumah sakit|apartemen|asrama|pesantren|masjid|gereja|kendaraan|mobil|bus|truk|kapal|spbu|lapak|bengkel|kos|kost|kontrakan|perumahan|bangunan|stasiun|bandara|terminal|kilang|depo|tangki|tabung gas|karyawan|petasan)\b/;
const WILDLAND_CONTEXT_REGEX =
  /\b(?:hutan|lahan|gambut|semak|semak belukar|belukar|ilalang|alang alang|savana|sabana|bukit|gunung|pinus|kebun|ladang|vegetasi|karhutla|titik panas|hotspot|rumput|padang|kawasan konservasi|taman nasional|lereng|sawah|jerami)\b/;

const EXPLOSION_REGEX =
  /\b(?:ledakan|meledak|ledak|bom|petasan|mercon|tabung gas|elpiji|lpg)\b/;
const VOLCANO_CONTEXT_REGEX =
  /\b(?:gunung|erupsi|vulkanik|kawah|lava|magma|letusan gunung|gunung api)\b/;

const POISONING_REGEX =
  /\b(?:keracunan|gas beracun|menghirup gas|terjebak gas|racun massal)\b/;

const CRIME_REGEX =
  /\b(?:pembunuhan|perampokan|pencurian|begal|penganiayaan|penipuan|korupsi|narkoba|tersangka|polisi tangkap|ditangkap polisi|diamankan polisi|rampok|perampok|pemerkosaan|pencabulan|perjudian|judi online|tawuran|pengeroyokan|penculikan|penusukan|pembacokan|penembakan|teroris|bom bunuh diri|balap liar|bentrok|bentrokan|kerusuhan|unjuk rasa|demonstrasi)\b/;

const PUBLIC_HEALTH_REGEX =
  /\b(?:demam berdarah|dbd|wabah|pandemi|covid|antraks|flu burung|campak|diare massal|rabies|malaria|stunting|gizi buruk)\b/;

const RECREATION_DROWNING_REGEX =
  /\b(?:tenggelam|hanyut|terseret arus)\s+(?:saat|ketika|usai|setelah)\s+(?:berenang|mandi|memancing|bermain|swafoto|selfie|mencuci|menyeberang|rekreasi|berwisata)\b/;

/**
 * Kecelakaan kerja/rumah tangga akibat arus listrik ("Pekerja Meninggal Tersengat Listrik Saat Memangkas Pohon").
 * Berlaku hanya bila judul TIDAK menyebut bahaya alam sebagai kejadian ("Pohon Tumbang Timpa Kabel, Warga Tersengat
 * Listrik" tetap laporan bencana); sengatan petir ("tersambar petir") bukan bagian dari aturan ini.
 */
const ELECTROCUTION_REGEX =
  /\b(?:tersengat (?:arus |aliran )?listrik|tersetrum|kesetrum|sengatan listrik|tewas disetrum)\b/;

function detectNonNatural(normTitle: string, actualHazard: boolean): NewsRejectHit[] {
  const hits: NewsRejectHit[] = [];
  const push = (label: string): void => {
    hits.push({ layer: "bukan_bencana_alam", label });
  };

  if (!actualHazard && VEHICLE_ACCIDENT_REGEX.test(normTitle)) {
    push("kecelakaan transportasi (bukan bencana alam)");
  }
  if (
    !actualHazard &&
    FIRE_WORD_REGEX.test(normTitle) &&
    STRUCTURE_WORD_REGEX.test(normTitle) &&
    !WILDLAND_CONTEXT_REGEX.test(normTitle)
  ) {
    push("kebakaran bangunan/kendaraan (bukan karhutla)");
  }
  if (!actualHazard && EXPLOSION_REGEX.test(normTitle) && !VOLCANO_CONTEXT_REGEX.test(normTitle)) {
    push("ledakan non-vulkanik (bukan bencana alam)");
  }
  if (!actualHazard && POISONING_REGEX.test(normTitle) && !VOLCANO_CONTEXT_REGEX.test(normTitle)) {
    push("keracunan/gas beracun (bukan bencana alam)");
  }
  if (!actualHazard && CRIME_REGEX.test(normTitle)) {
    push("kriminal/ketertiban umum (bukan bencana alam)");
  }
  if (!actualHazard && PUBLIC_HEALTH_REGEX.test(normTitle)) {
    push("kesehatan masyarakat/wabah (bukan bencana alam)");
  }
  if (!actualHazard && RECREATION_DROWNING_REGEX.test(normTitle)) {
    push("kecelakaan perairan rekreasi (bukan bencana alam)");
  }
  if (!actualHazard && ELECTROCUTION_REGEX.test(normTitle)) {
    push("tersengat listrik, kecelakaan kerja/rumah tangga (bukan bencana alam)");
  }
  return hits;
}

/* -------------------------------------------------------------------------------------------------
 * 2. Metafora (nama bahaya dipakai kiasan)
 * ----------------------------------------------------------------------------------------------- */

const FIGURATIVE_HAZARD_HEAD =
  "tsunami|banjir|badai|gempa|longsor|erupsi|kekeringan|bencana|puting beliung|krisis";
const FIGURATIVE_ABSTRACT_NOUNS =
  "phk|politik|promo|diskon|pesanan|orderan|order|kritik|hujatan|konten|informasi|data|pujian|dukungan|suara|kepercayaan|amarah|kemarahan|ide|gagasan|inspirasi|gol|cedera|surat|bonus|hadiah|komentar|pengikut|penonton|pembeli|investor|modal|utang|pajak|tarif|harga|tagihan|iklan|undangan|proposal|lamaran|lowongan|pendaftar|pelamar|keluhan|protes|petisi|tuntutan|rumor|isu|berita|pemecatan|mutasi|rotasi|transfer|pinangan|tawaran|permintaan|peminat|pemesan";

const FIGURATIVE_HEAD_REGEX = new RegExp(
  `\\b(?:${FIGURATIVE_HAZARD_HEAD})\\s+(?:${FIGURATIVE_ABSTRACT_NOUNS})\\b`
);
const FIGURATIVE_PASSIVE_REGEX = new RegExp(
  `\\b(?:dibanjiri|kebanjiran|membanjiri|banjiri|diguyur|dilanda|diserbu|dihujani)\\s+(?:${FIGURATIVE_ABSTRACT_NOUNS}|pengunjung|wisatawan|turis|ucapan|komentar)\\b`
);
const FIGURATIVE_VERB_OBJECT_REGEX =
  /\b(?:melanda|menerjang|menghantam|mengguncang|menyerang|landa|terjang|hantam)\s+(?:dunia usaha|dunia maya|media sosial|jagat maya|linimasa|pasar saham|bursa|perekonomian|perbankan|partai|koalisi|klub|skuad|timnas|kementerian|parlemen|dpr|startup|harga)\b/;
// "seperti" sengaja TIDAK dimasukkan: "Seperti banjir tahun lalu, air kembali meluap" adalah laporan nyata.
const SIMILE_REGEX =
  /\b(?:bak|bagai|ibarat|laksana)\s+(?:gempa|tsunami|banjir|badai|longsor|erupsi|bencana)\b/;

function detectMetaphor(normTitle: string): NewsRejectHit[] {
  const hits: NewsRejectHit[] = [];
  const push = (label: string): void => {
    hits.push({ layer: "metafora", label });
  };
  const head = FIGURATIVE_HEAD_REGEX.exec(normTitle);
  if (head) push(`metafora nama bahaya ("${head[0]}")`);
  const passive = FIGURATIVE_PASSIVE_REGEX.exec(normTitle);
  if (passive) push(`metafora "dibanjiri/dilanda" non-fisik ("${passive[0]}")`);
  const verbObject = FIGURATIVE_VERB_OBJECT_REGEX.exec(normTitle);
  if (verbObject) push(`kata kerja bencana pada objek non-fisik ("${verbObject[0]}")`);
  const simile = SIMILE_REGEX.exec(normTitle);
  if (simile) push(`perumpamaan ("${simile[0]}")`);
  return hits;
}

/* -------------------------------------------------------------------------------------------------
 * 3. Hoaks / klarifikasi / cek fakta
 * ----------------------------------------------------------------------------------------------- */

const HOAX_STRONG_REGEX =
  /\b(?:hoaks|hoax|disinformasi|misinformasi|cek fakta|kabar bohong|berita bohong|pesan berantai|isu menyesatkan|hasil editan|video lama|foto lama|gambar lama|bukan kejadian terbaru|dipastikan palsu|hasil manipulasi|dimanipulasi|salah informasi|fakta atau hoaks)\b/;
const HOAX_WEAK_TITLE_REGEX =
  /\b(?:dibantah|membantah|bantah|klarifikasi|tidak benar|palsu|editan|faktanya|menyesatkan|menepis|tidak ada dasar ilmiah|tanpa dasar ilmiah|tidak terbukti|benarkah)\b|^salah\b/;

function detectHoax(
  normTitle: string,
  normBody: string,
  hasStrongEventInTitle: boolean
): NewsRejectHit[] {
  const strongTitle = HOAX_STRONG_REGEX.exec(normTitle);
  if (strongTitle) return [{ layer: "hoaks", label: `hoaks/cek fakta ("${strongTitle[0]}")` }];
  const weakTitle = HOAX_WEAK_TITLE_REGEX.exec(normTitle);
  if (weakTitle) return [{ layer: "hoaks", label: `bantahan/klarifikasi ("${weakTitle[0]}")` }];
  if (!hasStrongEventInTitle) {
    const strongBody = HOAX_STRONG_REGEX.exec(normBody);
    if (strongBody) {
      return [{ layer: "hoaks", label: `hoaks/cek fakta pada lead ("${strongBody[0]}")` }];
    }
  }
  return [];
}

/* -------------------------------------------------------------------------------------------------
 * 4. Genre bukan laporan kejadian (opini, iklan, ulasan, kisah, panduan)
 * ----------------------------------------------------------------------------------------------- */

// "Analisis BMKG: ..." / "Analisis PVMBG ..." adalah laporan otoritas atas kejadian, bukan kolom opini;
// "Kolom abu Merapi ..." / "kolom asap" adalah istilah vulkanologi, bukan rubrik kolom.
const GENRE_PREFIX_REGEX =
  /^(?:opini|tajuk rencana|tajuk|editorial|kolom(?! (?:abu|debu|asap|api|awan|erupsi|lava|pijar|air|letusan|vulkanik|gas)\b)|esai|resensi buku|resensi|wawancara khusus|surat pembaca|advertorial|analisis(?! (?:bmkg|pvmbg|bnpb|bpbd|usgs|badan|geologi|dini)\b)|review|ulasan|podcast)\b/;
const COMMERCIAL_REGEX =
  /\b(?:diskon|promo|cicilan|gratis ongkir|harga mulai|premi mulai|daftar sekarang|beli sekarang|paket wisata|paket jeep|tawarkan paket|kupon|cashback|pendaftar pertama|bonus modul|webinar berbayar|pre order)\b/;
const HUMAN_INTEREST_REGEX =
  /\b(?:kisah|inspiratif|menginspirasi|kisah inspiratif)\b/;
const EXPLAINER_REGEX =
  /\b(?:tips|panduan|cara menghadapi|cara menyelamatkan|cara mengatasi|cara bertahan|apa yang harus dilakukan|yang perlu diketahui|mengenal|memahami|apa itu)\b/;

function detectGenre(normTitle: string): NewsRejectHit[] {
  const hits: NewsRejectHit[] = [];
  const prefix = GENRE_PREFIX_REGEX.exec(normTitle);
  if (prefix) hits.push({ layer: "genre", label: `genre bukan laporan kejadian ("${prefix[0]}")` });
  const commercial = COMMERCIAL_REGEX.exec(normTitle);
  if (commercial) hits.push({ layer: "genre", label: `iklan/komersial ("${commercial[0]}")` });
  const humanInterest = HUMAN_INTEREST_REGEX.exec(normTitle);
  if (humanInterest) {
    hits.push({ layer: "genre", label: `kisah human-interest ("${humanInterest[0]}")` });
  }
  const explainer = EXPLAINER_REGEX.exec(normTitle);
  if (explainer) hits.push({ layer: "genre", label: `panduan/penjelasan ("${explainer[0]}")` });
  return hits;
}

/**
 * Kisah penyelamatan satwa ("Induk dan Anak Orangutan Dievakuasi", "Harimau Diselamatkan") — fitur human-interest
 * tentang satwa, bukan laporan kejadian bencana. Tidak berlaku bila klausa utama judul memuat kejadian kuat
 * ("Banjir Rendam Kebun Binatang, Puluhan Satwa Dievakuasi" tetap laporan banjir).
 */
const WILDLIFE_WORDS =
  "orang ?utan|orangutan|satwa|harimau|gajah|beruang|buaya|monyet|kera|owa|lutung|badak|banteng|rusa|elang|burung|komodo|bekantan";
const WILDLIFE_RESCUE_REGEX = new RegExp(
  `\\b(?:${WILDLIFE_WORDS})\\b.*\\b(?:dievakuasi|diselamatkan|dilepasliarkan|dilepas liarkan|dititipkan|diserahkan|dirawat|direlokasi|dipindahkan)\\b`
);

function detectWildlifeStory(normTitle: string, hasStrongEventInMainClause: boolean): NewsRejectHit[] {
  if (hasStrongEventInMainClause) return [];
  const hit = WILDLIFE_RESCUE_REGEX.exec(normTitle);
  if (!hit) return [];
  return [{ layer: "genre", label: "kisah penyelamatan satwa (human-interest), bukan laporan kejadian" }];
}

/* -------------------------------------------------------------------------------------------------
 * 4b. Prakiraan / peringatan dini / ancaman (belum terjadi)
 * ----------------------------------------------------------------------------------------------- */

/**
 * Penanda bahwa judul berbicara tentang POTENSI, bukan kejadian: "Ancaman Banjir Rob ... Wilayah Terdampak",
 * "Hujan Berpotensi Meluas ..., Warga Diminta Waspadai Banjir", "Peringatan Dini ...". Status siaga gunung api
 * ("Status Waspada/Siaga/Awas", "Level III") adalah tingkat resmi, bukan prakiraan — dibuang dulu dari judul.
 * "waspada"/"siaga" tunggal sengaja tidak dipakai (ambigu: "Siaga Darurat Kekeringan" adalah penetapan status).
 */
const FORECAST_MARKER_REGEX =
  /\b(?:berpotensi|potensi|ancaman|terancam|mengancam|mengintai|diprediksi|prediksi|prakiraan|diperkirakan|perkiraan|waspadai|mewaspadai|bakal|akan terjadi|diimbau|imbau|mengimbau)\b/;
const ALERT_LEVEL_STRIP_REGEX =
  /\b(?:status|level|tingkat)\s+(?:waspada|siaga|awas|normal|i|ii|iii|iv|1|2|3|4)\b/g;
/**
 * "Peringatan dini <bahaya> ..." adalah PERINGATAN RESMI aktif (cakupan L2 §2: "kejadian aktual atau peringatan
 * resmi aktif") — bukan prakiraan umum, sehingga lapisan ini tidak berlaku bila judul memuatnya bersama nama bahaya.
 * Prakiraan/imbauan umum tanpa peringatan resmi ("Potensi Hujan Lebat ..., Warga Diimbau Waspada") tetap ditolak.
 */
const OFFICIAL_WARNING_REGEX = /\bperingatan dini\b/;

/** Penanda prakiraan pertama pada teks ternormalisasi (status/level gunung api dibuang dulu), atau `undefined`. */
function findForecastMarker(normText: string): string | undefined {
  return FORECAST_MARKER_REGEX.exec(normText.replace(ALERT_LEVEL_STRIP_REGEX, " "))?.[0];
}

/**
 * N25-3: "terancam/mengancam/ancaman" SETELAH kerusakan atau korban nyata di judul yang sama ("8 Rumah Warga Retak dan
 * Terancam Longsor", "Rumah Terendam, Ratusan KK Mengungsi dan Terancam Banjir Susulan") menggambarkan RISIKO LANJUTAN dari
 * kejadian yang sudah terjadi, bukan seluruh peristiwa. Hanya berlaku bila SATU-SATUNYA penanda prakiraan adalah kata
 * ancaman itu (bukan "berpotensi/diprediksi/diimbau"), dan kerusakan nyata muncul SEBELUM kata ancaman.
 */
const THREAT_ONLY_REGEX = /\b(?:terancam|mengancam|ancaman)\b/g;
const REAL_DAMAGE_BEFORE_THREAT_REGEX =
  /\b(?:retak|retakan|rusak|roboh|ambruk|hancur|hanyut|terendam|tergenang|tertimbun|amblas|mengungsi|diungsikan|dievakuasi|tewas|meninggal|korban)\b.*\b(?:terancam|mengancam|ancaman)\b/;

function isThreatAfterRealDamage(normTitle: string): boolean {
  const stripped = normTitle.replace(ALERT_LEVEL_STRIP_REGEX, " ").replace(THREAT_ONLY_REGEX, " ");
  if (FORECAST_MARKER_REGEX.test(stripped)) return false;
  return REAL_DAMAGE_BEFORE_THREAT_REGEX.test(normTitle);
}

function detectForecast(normTitle: string, hasConcreteEventInTitle: boolean): NewsRejectHit[] {
  if (hasConcreteEventInTitle) return [];
  if (OFFICIAL_WARNING_REGEX.test(normTitle) && hasActualHazardNoun(normTitle)) return [];
  if (isThreatAfterRealDamage(normTitle)) return [];
  const marker = findForecastMarker(normTitle);
  if (!marker) return [];
  return [{ layer: "prakiraan", label: `prakiraan/peringatan dini, belum terjadi ("${marker}")` }];
}

/* -------------------------------------------------------------------------------------------------
 * 5. Respons/bantuan/kunjungan pejabat (hanya bila klausa utama judul TANPA bukti kejadian kuat)
 * ----------------------------------------------------------------------------------------------- */

const RESPONSE_PHRASES: readonly string[] = [
  // Perluasan N20-2 (tinjauan manual putaran kedua): penjaminan/pemastian bantuan oleh pemerintah.
  "utamakan pertolongan",
  "mengutamakan pertolongan",
  "prioritaskan bantu",
  "memprioritaskan bantu",
  "pastikan kebutuhan",
  "memastikan kebutuhan",
  "pastikan bantuan",
  "memastikan bantuan",
  "jamin kebutuhan",
  "menjamin kebutuhan",
  "jamin perhatian",
  "menjamin perhatian",
  "penuhi kebutuhan",
  "memenuhi kebutuhan",
  // Perluasan N20-2: kunjungan ke korban/pengungsi.
  "tinjau warga",
  "meninjau warga",
  "tinjau korban",
  "meninjau korban",
  "tinjau pengungsi",
  "meninjau pengungsi",
  "sambangi korban",
  "menyambangi korban",
  "sambangi warga",
  "kunjungi korban",
  "mengunjungi korban",
  "penyaluran bantuan",
  "salurkan bantuan",
  "menyalurkan bantuan",
  "serahkan bantuan",
  "menyerahkan bantuan",
  "serah terima bantuan",
  "lepas bantuan",
  "kunjungan kerja",
  "kunker",
  "tinjau lokasi",
  "meninjau lokasi",
  "tinjau posko",
  "meninjau posko",
  "kunjungi posko",
  "mengunjungi posko",
  // Perluasan N20-6 (tangkapan RSS nyata): kunjungan pejabat ke "wilayah terdampak"/"dampak"/"kondisi" — hanya berlaku
  // bila klausa utama judul tanpa kejadian kuat ("Banjir Terjang X, Bupati Tinjau Lokasi" tetap laporan kejadian).
  "tinjau wilayah",
  "meninjau wilayah",
  "tinjau daerah",
  "meninjau daerah",
  "tinjau kawasan",
  "meninjau kawasan",
  "tinjau desa",
  "meninjau desa",
  "tinjau dampak",
  "meninjau dampak",
  "tinjau kondisi",
  "meninjau kondisi",
  "tinjau kerusakan",
  "meninjau kerusakan",
  "tinjau langsung",
  "meninjau langsung",
  "sambangi wilayah",
  "menyambangi wilayah",
  "sambangi lokasi",
  "menyambangi lokasi",
  "kunjungi wilayah",
  "mengunjungi wilayah",
  "kunjungi lokasi",
  "mengunjungi lokasi",
  "kunjungi daerah",
  "mengunjungi daerah",
  "bantuan sembako",
  "terima bantuan",
  "menerima bantuan",
  "penerima bantuan",
  "terima air bersih",
  "penggalangan dana",
  "galang dana",
  "gelar doa bersama",
  "doa bersama",
  "janji bangun",
  "janji bantu",
  "dies natalis",
  "peletakan batu pertama",
  "groundbreaking",
];

/**
 * `hasStrongEventInMainClause`: bukti kejadian kuat pada KLAUSA UTAMA judul (sebelum "yang/akibat/usai/pasca/...").
 * "Bupati tinjau korban banjir yang rusak parah" menyebut kerusakan hanya sebagai latar (anak kalimat);
 * klausa utamanya adalah kunjungan, jadi bukan laporan kejadian.
 */
function detectResponse(normTitle: string, hasStrongEventInMainClause: boolean): NewsRejectHit[] {
  if (hasStrongEventInMainClause) return [];
  const hits = matchLexiconPhrases(normTitle, RESPONSE_PHRASES);
  if (hits.length === 0) return [];
  return [{ layer: "respons", label: `respons/bantuan/kunjungan, bukan kejadian ("${hits[0]}")` }];
}

/* -------------------------------------------------------------------------------------------------
 * 5b. Pemulihan/rehabilitasi pascakejadian (keluarga mitigasi: bukan kejadian baru)
 * ----------------------------------------------------------------------------------------------- */

const RECOVERY_PHRASES: readonly string[] = [
  "pulihkan",
  "memulihkan",
  "pemulihan",
  "perbaiki",
  "memperbaiki",
  "perbaikan",
  "rehabilitasi",
  "rekonstruksi",
  "bangun kembali",
  "dibangun kembali",
  "pembangunan kembali",
  "gotong royong",
  "kerja bakti",
  "bersihkan puing",
  "membersihkan puing",
];

// "Kementerian PU percepat pembangunan jembatan ..." / "... mempercepat penanganan ..." (pekerjaan percepatan).
const RECOVERY_ACCELERATION_REGEX =
  /\b(?:percepat|mempercepat)\s+(?:pembangun\w*|penanganan|perbaikan|pemulihan|rehabilitasi|rekonstruksi)\b/;

/**
 * Pekerjaan pemulihan/perbaikan setelah kejadian ("PLN pulihkan jaringan listrik terdampak longsor",
 * "Kementerian PU percepat jembatan yang rusak diterjang banjir"). Hanya berlaku bila KLAUSA UTAMA judul tidak
 * memuat bukti kejadian kuat; dirutekan mesin ke keluarga `DITOLAK_MITIGASI_PENCEGAHAN` (pekerjaan, bukan kejadian).
 */
function detectRecovery(normTitle: string, hasStrongEventInMainClause: boolean): NewsRejectHit[] {
  if (hasStrongEventInMainClause) return [];
  const first =
    matchLexiconPhrases(normTitle, RECOVERY_PHRASES)[0] ?? RECOVERY_ACCELERATION_REGEX.exec(normTitle)?.[0];
  if (!first) return [];
  return [{ layer: "pemulihan", label: `pemulihan/perbaikan pascakejadian, bukan kejadian ("${first}")` }];
}

/* -------------------------------------------------------------------------------------------------
 * 6. Retrospektif / peringatan / pemulihan
 * ----------------------------------------------------------------------------------------------- */

const RETROSPECTIVE_REGEX =
  /\b(?:mengenang|kilas balik|napak tilas|flashback|retrospeksi|lintasan sejarah|arsip berita|sejarah bencana|\d{1,3} tahun lalu|\d{1,3} tahun silam|\d{1,3} tahun pasca|\d{1,3} tahun setelah|(?:satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh) tahun (?:lalu|silam|pasca|setelah)|setahun (?:lalu|silam|pasca|pascabanjir|setelah)|setahun pascabanjir|dua dekade|satu dekade|sedekade|peringatan \d{1,3} tahun|\d{1,3} tahun (?:gempa|tsunami|erupsi|banjir|longsor)|huntara|hunian sementara|hunian tetap|kini bangkit|kini warganya)\b/;

function detectRetrospective(normTitle: string): NewsRejectHit[] {
  const hit = RETROSPECTIVE_REGEX.exec(normTitle);
  if (!hit) return [];
  return [{ layer: "retrospektif", label: `retrospektif/pemulihan, bukan kejadian baru ("${hit[0]}")` }];
}

/* -------------------------------------------------------------------------------------------------
 * Orkestrasi
 * ----------------------------------------------------------------------------------------------- */

export interface NewsRejectContext {
  /** Judul bersih ternormalisasi (tanpa nama media). */
  normTitle: string;
  /** Judul + deskripsi bersih ternormalisasi. */
  normBody: string;
  /** Judul memuat kata kerja kejadian ATAU dampak fisik (termasuk dampak lemah seperti "terdampak"). */
  hasActualEventInTitle: boolean;
  /** Judul memuat kata kerja kejadian ATAU dampak kuat (korban, kerusakan fisik) — bukan sekadar "terdampak". */
  hasStrongEventInTitle: boolean;
  /**
   * Judul memuat bukti kejadian KONKRET: kata kerja kejadian (selain kata kerja yang juga lazim pada prakiraan:
   * "meluas", "mengancam", "mengintai"), dampak kuat, atau bukti kejadian berbentuk kata benda ("gempa M5,3 dirasakan").
   */
  hasConcreteEventInTitle: boolean;
  /** Bukti kejadian kuat pada klausa utama judul (sebelum "yang/akibat/imbas/usai/setelah/pasca/saat/..."). */
  hasStrongEventInMainClause: boolean;
}

/**
 * Menjalankan semua lapisan tolak berbasis judul. Mengembalikan daftar hit (kosong = lolos lapisan ini).
 * Urutan hit stabil (deterministik) agar alasan tolak identik antar-putaran.
 */
export function detectNewsRejectLayers(ctx: NewsRejectContext): NewsRejectHit[] {
  const actualHazard = hasActualHazardNoun(ctx.normTitle);
  return [
    ...detectNonNatural(ctx.normTitle, actualHazard),
    ...detectMetaphor(ctx.normTitle),
    ...detectHoax(ctx.normTitle, ctx.normBody, ctx.hasStrongEventInTitle),
    ...detectGenre(ctx.normTitle),
    ...detectWildlifeStory(ctx.normTitle, ctx.hasStrongEventInMainClause),
    ...detectForecast(ctx.normTitle, ctx.hasConcreteEventInTitle),
    ...detectResponse(ctx.normTitle, ctx.hasStrongEventInMainClause),
    ...detectRecovery(ctx.normTitle, ctx.hasStrongEventInMainClause),
    ...detectRetrospective(ctx.normTitle),
  ];
}

/**
 * Klausa utama judul: bagian sebelum penanda anak kalimat latar ("yang", "akibat", "imbas", "usai", "setelah",
 * "pasca", "dampak", "saat", "ketika", "karena", "menyusul"). Bila penanda berada di awal judul (klausa utama
 * kosong, mis. "Saat Banjir Bandang Kembali Menerjang ..."), seluruh judul dipakai.
 */
const SUBORDINATE_MARKER_REGEX =
  /\b(?:yang|akibat|imbas|usai|setelah|pasca|pascabanjir|pascagempa|dampak|saat|ketika|karena|menyusul)\b/;

export function extractMainClause(normalizedTitle: string): string {
  const marker = SUBORDINATE_MARKER_REGEX.exec(normalizedTitle);
  if (!marker) return normalizedTitle;
  const head = normalizedTitle.slice(0, marker.index).trim();
  return head.split(" ").filter(Boolean).length >= 2 ? head : normalizedTitle;
}

/* -------------------------------------------------------------------------------------------------
 * Bukti kejadian aktual tanpa kata kerja (peristiwa fisik yang dilaporkan lewat kata benda)
 * ----------------------------------------------------------------------------------------------- */

const OCCURRENCE_HAZARD_NOUNS =
  "gempa bumi|gempabumi|gempa|banjir bandang|banjir rob|banjir lahar|banjir|tanah longsor|longsor|erupsi|letusan|karhutla|kebakaran hutan|kebakaran lahan|puting beliung|angin puting beliung|angin kencang|tsunami|likuifaksi|abrasi|kekeringan|gelombang tinggi|pohon tumbang";

const OCCURRENCE_TERJADI_REGEX = new RegExp(
  `\\b(?:${OCCURRENCE_HAZARD_NOUNS})(?: susulan)? terjadi\\b|\\bterjadi (?:${OCCURRENCE_HAZARD_NOUNS})\\b`
);

/**
 * Hitungan kejadian vulkanik pada buletin pengamatan ("Gunung Semeru Erupsi Beruntun 5 Kali", "13 Kali Guguran Lava
 * Teramati"): angka kejadian yang SUDAH tercatat adalah bukti kejadian meski tanpa kata kerja (N20-6). Dilewati bila
 * teks memuat penanda prakiraan ("diprediksi/berpotensi/diimbau ... erupsi 5 kali" tidak pernah menjadi bukti).
 */
const VOLCANO_COUNT_REGEX =
  /\b\d{1,3} kali (?:erupsi|letusan|guguran|awan panas|gempa (?:guguran|letusan|embusan|vulkanik))\b|\b(?:erupsi|letusan|meletus)(?: (?:beruntun|berturut turut|susulan|lagi|kembali))? \d{1,3} kali\b/;

const OCCURRENCE_RULES: ReadonlyArray<{ label: string; test: (norm: string) => boolean }> = [
  {
    label: "gempa bermagnitudo",
    test: (norm) =>
      /\bgempa/.test(norm) &&
      (/\bm ?\d{1,2} \d\b/.test(norm) || /\bmagnitudo \d{1,2}( \d)?\b/.test(norm)),
  },
  {
    label: "gempa dirasakan",
    test: (norm) => /\bgempa/.test(norm) && /\bdirasakan\b/.test(norm),
  },
  {
    label: "bahaya dilaporkan terjadi",
    test: (norm) => OCCURRENCE_TERJADI_REGEX.test(norm),
  },
  {
    label: "erupsi disertai fenomena vulkanik",
    test: (norm) =>
      /\b(?:erupsi|letusan|meletus)\b/.test(norm) &&
      /\b(?:awan panas|lava pijar|guguran lava|hujan abu|abu vulkanik|lontaran pijar|kolom abu|kolom debu|kolom asap|tinggi kolom|semburan abu)\b/.test(
        norm
      ),
  },
  {
    label: "erupsi/guguran dilaporkan berulang (hitungan kejadian)",
    test: (norm) => VOLCANO_COUNT_REGEX.test(norm) && findForecastMarker(norm) === undefined,
  },
  {
    label: "titik panas terdeteksi",
    test: (norm) =>
      /\btitik panas (?:meningkat|bertambah|terpantau|bermunculan|muncul|terdeteksi)\b/.test(norm),
  },
];

/**
 * Bukti kejadian fisik yang dilaporkan lewat kata benda ("Gempa M5,3 ... Dirasakan", "Karhutla Terjadi di ...",
 * "Erupsi Disertai Awan Panas"). Dipakai bersama kata kerja/dampak: SATU hit cukup menggantikan
 * kewajiban kata kerja kejadian pada gerbang fail-closed. Deterministik; urutan label stabil.
 */
export function detectHazardOccurrence(normalizedText: string): string[] {
  if (!normalizedText) return [];
  const labels: string[] = [];
  for (const rule of OCCURRENCE_RULES) {
    if (rule.test(normalizedText)) labels.push(rule.label);
  }
  return labels;
}
