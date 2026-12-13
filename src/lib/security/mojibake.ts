/**
 * Pendeteksi & pemulih "mojibake": teks UTF-8 yang terbaca ulang sebagai Windows-1252 lalu tersimpan, sehingga
 * tanda pisah en (U+2013) tampil sebagai tiga karakter aneh, titik tengah (U+00B7) sebagai dua karakter aneh,
 * simbol kurang-dari-sama-dengan (U+2264) sebagai tiga karakter aneh, dan seterusnya.
 * Sumber lazim di Windows PowerShell 5.1: `Get-Content`/`Set-Content` tanpa `-Encoding utf8`.
 *
 * Heuristik sengaja ketat agar teks sah tidak berubah: hanya urutan yang diawali huruf Latin dengan kode
 * U+00C2, U+00C3, U+00E2, atau U+00F0 (awalan UTF-8 untuk Latin-1, tanda baca/simbol, dan emoji) dan yang hasil
 * dekodenya berupa karakter di rentang itu. Contoh yang TIDAK disentuh: tanda kali (U+00D7) diikuti en dash
 * (U+2013), yang sah dipakai pada rentang "0,75 x sampai 1,5 x".
 * Modul murni (tanpa I/O); dipakai `scripts/check-static.ts` dan `scripts/fix-mojibake.ts`.
 * Berkas ini sengaja ASCII murni (tanpa karakter non-ASCII) agar pemindai repositori tidak menandainya.
 */

/** Windows-1252, byte 0x80-0x9F -> titik kode Unicode (byte tak terdefinisi dipetakan identik, seperti Windows). */
const CP1252_HIGH: Readonly<Record<number, number>> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021,
  0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d,
  0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
  0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
};

const UNICODE_TO_BYTE: ReadonlyMap<number, number> = (() => {
  const map = new Map<number, number>();
  for (let byte = 0; byte < 256; byte += 1) {
    map.set(CP1252_HIGH[byte] ?? byte, byte);
  }
  return map;
})();

/** Karakter pengganti Unicode (U+FFFD): hasil dekode yang memuatnya berarti urutan itu bukan UTF-8 sah. */
const REPLACEMENT_CHARACTER = String.fromCharCode(0xfffd);

/** Awalan UTF-8 yang dicari -> jumlah byte lanjutan. */
const LEAD_BYTES: Readonly<Record<number, number>> = { 0xc2: 1, 0xc3: 1, 0xe2: 2, 0xf0: 3 };

function isPlausibleDecoded(codePoint: number): boolean {
  return (
    (codePoint >= 0x00a0 && codePoint <= 0x00ff) ||
    (codePoint >= 0x2010 && codePoint <= 0x2bff) ||
    codePoint >= 0x1f000
  );
}

interface Repair {
  index: number;
  length: number;
  fixed: string;
}

function scan(text: string): Repair[] {
  const repairs: Repair[] = [];
  let i = 0;
  while (i < text.length) {
    const lead = UNICODE_TO_BYTE.get(text.charCodeAt(i));
    const continuation = lead === undefined ? undefined : LEAD_BYTES[lead];
    if (lead !== undefined && continuation !== undefined) {
      const bytes = [lead];
      let ok = true;
      for (let k = 1; k <= continuation; k += 1) {
        const byte = UNICODE_TO_BYTE.get(text.charCodeAt(i + k));
        if (byte === undefined || byte < 0x80 || byte > 0xbf) {
          ok = false;
          break;
        }
        bytes.push(byte);
      }
      if (ok) {
        const decoded = Buffer.from(bytes).toString("utf8");
        const codePoint = decoded.codePointAt(0) ?? 0;
        if (!decoded.includes(REPLACEMENT_CHARACTER) && isPlausibleDecoded(codePoint)) {
          repairs.push({ index: i, length: continuation + 1, fixed: decoded });
          i += continuation + 1;
          continue;
        }
      }
    }
    i += 1;
  }
  return repairs;
}

export interface MojibakeFinding {
  /** Nomor baris (mulai 1). */
  line: number;
  /** Teks rusak sebagaimana tersimpan. */
  found: string;
  /** Teks yang benar. */
  fixed: string;
}

/** Menemukan urutan teks rusak. Daftar kosong = bersih. */
export function findMojibake(text: string): MojibakeFinding[] {
  return scan(text).map((repair) => ({
    line: text.slice(0, repair.index).split("\n").length,
    found: text.slice(repair.index, repair.index + repair.length),
    fixed: repair.fixed,
  }));
}

/** Memperbaiki teks rusak (mengulang hingga stabil bila rusak berlapis; idempoten pada teks bersih). */
export function repairMojibake(text: string): string {
  let current = text;
  for (let pass = 0; pass < 3; pass += 1) {
    const repairs = scan(current);
    if (repairs.length === 0) return current;
    let out = "";
    let cursor = 0;
    for (const repair of repairs) {
      out += current.slice(cursor, repair.index) + repair.fixed;
      cursor = repair.index + repair.length;
    }
    current = out + current.slice(cursor);
  }
  return current;
}
