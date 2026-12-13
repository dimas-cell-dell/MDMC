/**
 * Parser RSS murni (N20-4) — tanpa jaringan, tanpa dependensi, aman dipakai di server maupun uji.
 *
 * Dipisah dari `newsScraper.ts` agar adaptor feed berbasis registri (`feedAdapter.ts`) dan penyaring berita memakai
 * parser yang SAMA tanpa impor melingkar. Prinsip privasi/hak cipta (L2 N20-4): hanya JUDUL + CUPLIKAN + TAUTAN +
 * METADATA yang diambil. `<content:encoded>` (isi artikel penuh) TIDAK PERNAH dibaca; cuplikan dapat dibatasi
 * panjangnya (`snippetMaxChars`) dan dipotong pada batas kata.
 *
 * Isi feed adalah DATA tidak tepercaya: tidak dieksekusi, tag HTML dibuang, entitas didekode, tidak ada instruksi di
 * dalamnya yang diikuti.
 */

export interface RawRssItem {
  title: string;
  link: string;
  pubDate: string;
  description: string;
  publisher: string;
}

export interface ParseRssOptions {
  /**
   * `true` (default, perilaku lama untuk agregator seperti Google News): akhiran " - Penerbit" pada judul dibaca
   * sebagai nama penerbit. `false` untuk feed penerbit langsung — judul dipertahankan utuh dan atribusi selalu
   * penerbit bawaan (judul seperti "Banjir Meluas - Warga Mengungsi" bukan berarti penerbit "Warga Mengungsi").
   */
  titleSuffixPublisher?: boolean;
  /** Batas panjang cuplikan (karakter). Kosong/≤ 0 = tanpa batas (perilaku lama). */
  snippetMaxChars?: number;
}

/** Entitas bernama yang umum pada feed berita Indonesia (WordPress/CMS lain). `&amp;` ditangani terpisah. */
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  bull: "•",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  deg: "°",
};

function codePointToText(codePoint: number): string {
  if (!Number.isInteger(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) return "";
  if (codePoint >= 0xd800 && codePoint <= 0xdfff) return "";
  if (codePoint === 0xa0) return " ";
  if (codePoint < 0x20 && codePoint !== 0x09 && codePoint !== 0x0a && codePoint !== 0x0d) return "";
  return String.fromCodePoint(codePoint);
}

function decodeEntity(whole: string, body: string): string {
  if (body.startsWith("#x") || body.startsWith("#X")) {
    return codePointToText(Number.parseInt(body.slice(2), 16));
  }
  if (body.startsWith("#")) {
    return codePointToText(Number.parseInt(body.slice(1), 10));
  }
  const named = NAMED_ENTITIES[body];
  return named === undefined ? whole : named;
}

/**
 * Dekode CDATA + entitas, buang tag HTML, rapikan spasi. Urutan `&amp;` → entitas lain dipertahankan dari
 * implementasi lama (entitas ganda seperti `&amp;nbsp;` tetap menjadi spasi); entitas numerik (`&#8211;`, `&#x2013;`)
 * dan bernama umum (`&hellip;`, `&rsquo;`) kini ikut didekode.
 */
export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&(#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, decodeEntity)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = regex.exec(block);
  return match?.[1] ? decodeHtmlEntities(match[1]) : "";
}

/**
 * Memotong cuplikan pada batas kata dan menambahkan elipsis. Hasil selalu ≤ `maxChars + 1` karakter (elipsis).
 * Teks yang lebih pendek (atau `maxChars` tidak sah) dikembalikan apa adanya.
 */
export function capSnippet(text: string, maxChars: number): string {
  if (!Number.isFinite(maxChars) || maxChars <= 0 || text.length <= maxChars) return text;
  const head = text.slice(0, maxChars);
  let cut = head;
  if (!/\s/.test(text.charAt(maxChars))) {
    const lastSpace = head.lastIndexOf(" ");
    // Jangan membuang lebih dari 40% teks hanya demi batas kata (kata tunggal yang sangat panjang).
    if (lastSpace >= maxChars * 0.6) cut = head.slice(0, lastSpace);
  }
  const trimmed = cut.replace(/[\s,;:.\-–—([{]+$/u, "");
  return `${trimmed}…`;
}

/** Heuristik murah: apakah teks tampak seperti dokumen RSS/Atom/RDF (bukan halaman HTML tantangan/galat)? */
export function looksLikeFeed(text: string): boolean {
  const head = text.replace(/^﻿/, "").slice(0, 4000).toLowerCase();
  if (!head.trim()) return false;
  if (/^\s*<!doctype\s+html/.test(head) || /^\s*<html[\s>]/.test(head)) return false;
  return /<(rss|feed|rdf:rdf)[\s>]/.test(head);
}

/**
 * Dekode byte feed menjadi teks. Mengikuti BOM dan atribut `encoding` pada deklarasi XML (mis. ISO-8859-1);
 * label tak dikenal jatuh ke UTF-8 tanpa melempar. BOM dibuang.
 */
export function decodeFeedBytes(input: ArrayBuffer | ArrayBufferView): string {
  const bytes = ArrayBuffer.isView(input)
    ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    : new Uint8Array(input);

  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);

  const sniff = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const label = /<\?xml[^>]*\bencoding\s*=\s*["']([A-Za-z0-9._:-]+)["']/i.exec(sniff)?.[1]?.toLowerCase();
  if (label && label !== "utf-8" && label !== "utf8") {
    try {
      return new TextDecoder(label).decode(bytes);
    } catch {
      // Label tidak didukung ⇒ jatuh ke UTF-8 di bawah.
    }
  }
  return new TextDecoder("utf-8").decode(bytes);
}

export function parseRssXml(
  xml: string,
  defaultPublisher = "Media Berita Indonesia",
  options: ParseRssOptions = {}
): RawRssItem[] {
  const items: RawRssItem[] = [];
  const readSuffixPublisher = options.titleSuffixPublisher !== false;
  const snippetMax = options.snippetMaxChars;
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null = itemRegex.exec(xml);

  while (match !== null) {
    const block = match[1] ?? "";
    const rawTitle = extractTag(block, "title");
    const link = extractTag(block, "link");
    const pubDate = extractTag(block, "pubDate");
    const rawDescription = extractTag(block, "description");
    let publisher = extractTag(block, "source");

    let cleanTitle = rawTitle;
    if (readSuffixPublisher && !publisher && rawTitle.includes(" - ")) {
      const idx = rawTitle.lastIndexOf(" - ");
      const tail = rawTitle.slice(idx + 3).trim();
      if (tail.length >= 2 && tail.length <= 45) {
        publisher = tail;
        cleanTitle = rawTitle.slice(0, idx).trim();
      }
    } else if (publisher && rawTitle.endsWith(` - ${publisher}`)) {
      cleanTitle = rawTitle.slice(0, rawTitle.length - publisher.length - 3).trim();
    }

    if (cleanTitle) {
      items.push({
        title: cleanTitle,
        link,
        pubDate,
        description:
          typeof snippetMax === "number" && snippetMax > 0 ? capSnippet(rawDescription, snippetMax) : rawDescription,
        publisher: publisher || defaultPublisher,
      });
    }
    match = itemRegex.exec(xml);
  }

  return items;
}
