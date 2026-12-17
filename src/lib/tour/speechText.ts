/**
 * Menyiapkan teks untuk DIUCAPKAN (bukan untuk ditampilkan).
 *
 * Mesin suara membaca "BPBD" sebagai satu kata aneh dan melewati simbol seperti ≥ atau ², sehingga suara
 * terdengar kaku. Fungsi murni ini mengeja singkatan lembaga dan membaca simbol dengan kata. Subtitel
 * dan kotak narasi tetap memakai teks asli (satu sumber teks, dua penyajian).
 */

const LETTER_NAMES: Readonly<Record<string, string>> = {
  A: "A",
  B: "Be",
  C: "Ce",
  D: "De",
  E: "E",
  F: "Ef",
  G: "Ge",
  H: "Ha",
  I: "I",
  J: "Je",
  K: "Ka",
  L: "El",
  M: "Em",
  N: "En",
  O: "O",
  P: "Pe",
  Q: "Ki",
  R: "Er",
  S: "Es",
  T: "Te",
  U: "U",
  V: "Fe",
  W: "We",
  X: "Eks",
  Y: "Ye",
  Z: "Zet",
};

/** Singkatan yang dieja huruf demi huruf. */
const SPELLED = new Set([
  "MDMC",
  "MDIS",
  "BPBD",
  "BNPB",
  "BMKG",
  "PVMBG",
  "BPPTKG",
  "PWM",
  "PDM",
  "PCM",
  "PRM",
  "PP",
  "SK",
  "QRD",
  "LRB",
  "DIY",
  "KK",
  "RT",
  "RW",
  "PMI",
  "TNI",
  "AI",
  "PDF",
  "WA",
  "TTS",
  "BBWS",
  "UGM",
  "RS",
  "AUM",
  "BPS",
  "KRB",
  "EWS",
  "TMA",
]);

/** Singkatan yang dibaca sebagai kata. */
const WORDS: Readonly<Record<string, string>> = {
  WIB: "Wib",
  SITREP: "Sitrep",
  SAR: "Sar",
  GAMADA: "Gamada",
  BASARNAS: "Basarnas",
};

const SYMBOLS: ReadonlyArray<readonly [RegExp, string]> = [
  [/(\d)\s*[–]\s*(?=\d)/g, "$1 sampai "],
  [/(\w)–(?=\w)/g, "$1 sampai "],
  [/\s*≥\s*/g, " lebih dari atau sama dengan "],
  [/\s*≤\s*/g, " kurang dari atau sama dengan "],
  [/\s*≠\s*/g, " tidak sama dengan "],
  [/\s*±\s*/g, " kurang lebih "],
  [/(\d)\s*×\s*(?=\d)/g, "$1 kali "],
  [/km²/g, "kilometer persegi"],
  [/(\d)\s*m²/g, "$1 meter persegi"],
  [/(\d)\s*km\b/g, "$1 kilometer"],
  [/(\d)\s*cm\b/g, "$1 sentimeter"],
  [/(\d)\s*mm\b/g, "$1 milimeter"],
  [/(\d)\s*kg\b/g, "$1 kilogram"],
  [/(\d)\s*dtk\b/g, "$1 detik"],
  [/(\d)\s*%/g, "$1 persen"],
  [/\s*&\s*/g, " dan "],
  [/\s*→\s*/g, " ke "],
  [/\s+[—–]\s+|\s*—\s*/g, ", "],
  [/\s*·\s*/g, ", "],
];

function spell(token: string): string {
  return token
    .split("")
    .map((ch) => LETTER_NAMES[ch] ?? ch)
    .join(" ");
}

export function prepareSpeechText(text: string): string {
  let out = text ?? "";

  // Tanda markdown yang tak boleh dibaca sebagai simbol.
  out = out.replace(/[*_`#]+/g, "");

  for (const [pattern, replacement] of SYMBOLS) {
    out = out.replace(pattern, replacement);
  }

  out = out.replace(/\b[A-Z]{2,8}\b/g, (token) => {
    if (token in WORDS) return WORDS[token] as string;
    if (SPELLED.has(token)) return spell(token);
    return token;
  });

  return out.replace(/\s+,/g, ",").replace(/\s{2,}/g, " ").trim();
}
