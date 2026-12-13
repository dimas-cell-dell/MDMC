/**
 * N25-8 - lint bahasa Kartu Tindakan: MDMC mengirim Koordinasi, bukan Instruksi (AGENTS.md §4.4). Modul daun.
 */
import type { ActionCard } from "./actionTypes";

export const HEADLINE_MAX = 140;
export const DRAFT_MAX = 1500;

/** Kata/pola yang tidak boleh muncul pada teks kartu/draf (bentuk perintah/instruksi). */
export const BANNED_INSTRUCTION_PATTERNS: readonly RegExp[] = [
  /\binstruksikan\b/i,
  /\bmenginstruksikan\b/i,
  /\bperintahkan\b/i,
  /\bmemerintahkan\b/i,
  /\bwajib dilaksanakan\b/i,
  /\bdiwajibkan\b/i,
  /\bharus dilaksanakan oleh\b/i,
  /\bsegera laksanakan\b/i,
  // "instruksi" hanya boleh dalam bentuk penafian ("bukan Instruksi", "tidak menerbitkan instruksi")
  /(?<!bukan )(?<!tidak menerbitkan )(?<!tanpa )\binstruksi\b/i,
];

/** Kata kerja dasar yang sah sebagai pembuka headline. */
const BASE_VERBS: readonly string[] = [
  "verifikasi", "konfirmasi", "siapkan", "hitung", "kirim", "minta", "susun", "eskalasikan", "sampaikan",
  "koordinasikan", "peringatkan", "tinjau", "perbarui", "usulkan", "pantau", "mulai", "lakukan", "tawarkan",
  "catat", "tentukan", "periksa", "ajukan", "pastikan", "tindaklanjuti", "dapatkan", "cari", "lengkapi", "bandingkan",
  "tetapkan", "laporkan", "beri", "informasikan", "kumpulkan",
];

export function startsWithBaseVerb(headline: string): boolean {
  const first = headline.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, "") ?? "";
  return BASE_VERBS.includes(first);
}

const PHONE_PATTERN = /(?:\+62|\b62|\b0)[\s-]?8\d[\d\s-]{6,}|\b\d{10,}\b/;
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

export type LintKind = "headline" | "draft" | "text";

/** Mengembalikan daftar pelanggaran (kosong = lolos). */
export function lintActionText(text: string, kind: LintKind): string[] {
  const out: string[] = [];
  for (const pattern of BANNED_INSTRUCTION_PATTERNS) {
    if (pattern.test(text)) out.push(`mengandung bahasa instruksi (${pattern.source})`);
  }
  if (PHONE_PATTERN.test(text) || EMAIL_PATTERN.test(text)) out.push("memuat kontak (nomor telepon/surel) - dilarang");
  if (kind === "headline") {
    if (text.length > HEADLINE_MAX) out.push(`headline melebihi ${HEADLINE_MAX} karakter`);
    if (!startsWithBaseVerb(text)) out.push("headline harus diawali kata kerja dasar");
  }
  if (kind === "draft" && text.length > DRAFT_MAX) out.push(`draf melebihi ${DRAFT_MAX} karakter`);
  return out;
}

/** PCM/PRM tidak pernah dihubungi langsung MDMC (hanya melalui jalur Pimpinan PDM). */
export function isForbiddenCounterpart(label: string): boolean {
  return /\b(PCM|PRM)\b|Pimpinan (Cabang|Ranting)/i.test(label);
}

/** Perintah yang meminta penerbitan instruksi atas nama MDMC (ditolak HTTP 422). */
export function isInstructionCommand(command: string): boolean {
  return /instruksi|instruct|perintah|memerintah/i.test(command);
}

export function lintActionCard(card: ActionCard): string[] {
  const out: string[] = [];
  for (const v of lintActionText(card.headline, "headline")) out.push(`headline: ${v}`);
  for (const v of lintActionText(card.why.text, "text")) out.push(`why: ${v}`);
  for (const item of card.how.checklist) for (const v of lintActionText(item, "text")) out.push(`checklist: ${v}`);
  if (card.how.draftMessage) for (const v of lintActionText(card.how.draftMessage, "draft")) out.push(`draf: ${v}`);
  if (card.who.counterpart && isForbiddenCounterpart(card.who.counterpart)) out.push("rekanan PCM/PRM dilarang");
  if (isForbiddenCounterpart(card.who.ownerUnit)) out.push("pemilik PCM/PRM dilarang");
  return out;
}
