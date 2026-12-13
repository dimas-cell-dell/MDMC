/**
 * N23-2 - ekstraksi deterministik notulen rapat (aturan + kamus; tanpa jaringan, tanpa LLM, tanpa jam/acak).
 * Masukan = teks + tanggal acuan `YYYY-MM-DD` (jam dunia pada Simulasi, jam server pada Live); keluaran bergantung
 * sepenuhnya pada kedua masukan itu sehingga teks yang sama selalu menghasilkan butir yang sama (idempoten).
 *
 * Batas jujur (didokumentasikan di LIMITATIONS): penjaga nama orang bersifat heuristik (sapaan, gelar, dan kata
 * berhuruf kapital di luar kamus organisasi pada frasa jabatan) - peninjau manusia tetap wajib memeriksa sebelum pengesahan.
 */
import { findPersonNameHints } from "@/lib/briefing/safety";
import type { ExtractedItem, ExtractionResult, SkippedSentence } from "./types";

export type CoordinationKind = "informasi" | "peringatan" | "permintaan_data" | "tawaran_asistensi";

const MONTHS: Record<string, number> = {
  januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6, juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12,
};
const WEEKDAYS: Record<string, number> = { senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, "jum'at": 5, sabtu: 6 };

function isoOf(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const ms = Date.UTC(year, month - 1, day);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function weekdayOf(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Tenggat relatif terhadap `baseDate`; `null` bila tidak disebut atau tidak sah. */
export function parseDeadline(sentence: string, baseDate: string): string | null {
  const s = sentence.toLowerCase();
  const [baseYear] = baseDate.split("-").map(Number);

  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(s);
  if (iso) return isoOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const dmy = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(s);
  if (dmy) return isoOf(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));

  const named = /\b(?:tanggal|tgl\.?)\s+(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)(?:\s+(\d{4}))?\b/.exec(s);
  if (named) {
    const explicitYear = named[3] ? Number(named[3]) : null;
    const month = MONTHS[named[2]];
    const day = Number(named[1]);
    const first = isoOf(explicitYear ?? baseYear, month, day);
    if (first === null) return null;
    if (explicitYear === null && first < baseDate) return isoOf(baseYear + 1, month, day);
    return first;
  }

  const within = /\b(?:dalam(?: waktu)?|selama)\s+(\d{1,3})\s+hari\b|\b(\d{1,3})\s+hari\s+lagi\b/.exec(s);
  if (within) return addDays(baseDate, Number(within[1] ?? within[2]));

  if (/\b(?:hari|pagi|siang|sore|malam)\s+ini\b/.test(s)) return baseDate;
  if (/\bbesok\b/.test(s)) return addDays(baseDate, 1);
  if (/\blusa\b/.test(s)) return addDays(baseDate, 2);
  if (/\b(?:minggu|pekan)\s+depan\b/.test(s)) return addDays(baseDate, 7);

  const weekday = /\b(?:hari\s+)?(senin|selasa|rabu|kamis|jumat|jum'at|sabtu)\b|\bhari\s+(minggu)\b/.exec(s);
  if (weekday) {
    const target = weekday[2] ? 0 : WEEKDAYS[weekday[1]];
    const delta = ((target - weekdayOf(baseDate) + 7) % 7) || 7;
    return addDays(baseDate, delta);
  }
  return null;
}

const AMBIGUOUS = /\b(mungkin|sebaiknya|barangkali|kira-kira|rencananya|bisa jadi|belum pasti|kalau sempat|dipertimbangkan|sepertinya|sepertinya|entah)\b/i;
const INSTRUCTION = /\b(memerintahkan|menginstruksikan|menginstruksi|diperintahkan|diinstruksikan|instruksi kepada|perintah kepada)\b/i;
const DECISION = /\b(diputuskan|disepakati|ditetapkan|memutuskan|menyetujui|disetujui|menetapkan|sepakat)\b/i;
const DISPOSITION = /\b(diteruskan|dikoordinasikan|didisposisikan|disposisi|dikomunikasikan|diinformasikan kepada|disampaikan kepada)\b/i;

const UNIT_REF = /\b(?:PWM|PDM|PCM|PRM|PP|MDMC|Lazismu)\b(?:\s+(?:[A-Z][a-z]+|[A-Z]{2,5})){0,3}/g;
const UNIT_AFTER_PREP = /\b(?:kepada|ke|dengan|oleh)\s+((?:PWM|PDM|PCM|PRM|PP|MDMC|Lazismu)\b(?:\s+(?:[A-Z][a-z]+|[A-Z]{2,5})){0,3})/;

const OWNER_PHRASE =
  /(?:^|[\s,;(])((?:Wakil\s+)?(?:Ketua|Sekretaris|Bendahara|Koordinator|Kepala|Komandan|Tim|Operator|Relawan|Divisi|Seksi|Unit|Posko|Lazismu|MDMC)(?:\s+[A-Za-z][\w'-]*){0,6}?)\s+(?:(?:akan|diminta|ditugaskan|bertugas|harus|wajib|segera|mohon|agar|untuk)\s+)*((?!(?:menjadi|melalui|menurut|mengenai|memang|meskipun|menjelang|memiliki)\b)(?:me|mem|men|meng|meny)[a-z]{3,})\b/;

/** Kata berhuruf kapital yang wajar pada frasa jabatan/unit (bukan nama orang). */
const ALLOWED_CAPS = new Set(
  [
    "Wakil", "Ketua", "Sekretaris", "Bendahara", "Koordinator", "Kepala", "Komandan", "Tim", "Operator", "Relawan", "Divisi", "Seksi", "Unit", "Posko",
    "Lazismu", "MDMC", "PWM", "PDM", "PCM", "PRM", "PP", "DIY", "TRC", "SAR", "PKU", "Kaji", "Cepat", "Logistik", "Kesehatan", "Medis", "Data", "Operasi",
    "Pengendali", "Lapangan", "Wilayah", "Daerah", "Pusat", "Cabang", "Ranting", "Kota", "Yogyakarta", "Sleman", "Bantul", "Kulon", "Progo", "Gunungkidul",
    "Umum", "Dapur", "Komunikasi", "Evakuasi", "Pendataan", "Dukungan", "Psikososial", "Penilaian", "Asesmen", "Pemetaan", "Perlengkapan", "Transportasi",
    "Keamanan", "Penghubung", "Humas", "Publikasi", "Informasi", "Satgas", "Hunian", "Sementara", "Air", "Sanitasi", "Kebersihan", "Pascabencana", "Pemulihan",
    "Muhammadiyah", "Aisyiyah", "Cangkringan", "Glagaharjo", "Pakem", "Turi", "Ngemplak", "Ngaglik", "Depok", "Kalasan", "Berbah", "Prambanan", "Godean",
    "Gamping", "Mlati", "Kasihan", "Sewon", "Imogiri", "Pundong", "Kretek", "Piyungan", "Pleret", "Banguntapan", "Pandak", "Srandakan", "Sanden", "Pengurus",
    "Pimpinan", "Pelaksana", "Harian", "Sumber", "Daya", "Gudang", "Pos", "Kesiapsiagaan", "Mitigasi", "Respons", "Siaga",
  ].map((w) => w)
);

const ORG_TOKEN = /\b(?:MDMC|PWM|PDM|PCM|PRM|PP|Lazismu)\b/;

function nameLikeInOwner(owner: string): boolean {
  const tokens = owner.split(/\s+/);
  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i].replace(/[^A-Za-z']/g, "");
    if (!token || !/^[A-Z]/.test(token)) continue;
    if (token === token.toUpperCase()) continue;
    if (!ALLOWED_CAPS.has(token)) return true;
  }
  return false;
}

function ownerUnitOf(owner: string): string | null {
  const m = ORG_TOKEN.exec(owner);
  return m ? owner.slice(m.index).trim() : null;
}

/** Pemecah kalimat: baris baru dan titik/seru/tanya yang diikuti huruf kapital (singkatan "Ps. 7" tidak terpecah). */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const cleaned = line.replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, "").trim();
    if (!cleaned) continue;
    for (const part of cleaned.split(/(?<=[.!?;])\s+(?=[A-Z"'(])/)) {
      const sentence = part.trim();
      if (sentence) out.push(sentence);
    }
  }
  return out;
}

function excerpt(sentence: string): string {
  return sentence.length > 140 ? `${sentence.slice(0, 137)}…` : sentence;
}

function firstUnit(sentence: string, preferAfterPrep: boolean): string | null {
  if (preferAfterPrep) {
    const after = UNIT_AFTER_PREP.exec(sentence);
    if (after) return after[1].trim();
  }
  UNIT_REF.lastIndex = 0;
  const any = UNIT_REF.exec(sentence);
  UNIT_REF.lastIndex = 0;
  return any ? any[0].trim() : null;
}

function clean(sentence: string): string {
  return sentence.replace(/\s+/g, " ").replace(/[.;]+$/, "").trim().slice(0, 500);
}

/** Jenis Koordinasi yang disarankan untuk disposisi; tidak pernah `instruksi` (AGENTS.md §4.4). */
export function suggestKoordinasiKind(text: string): CoordinationKind {
  const s = text.toLowerCase();
  if (/\b(tawaran|menawarkan|asistensi|bantuan|membantu)\b/.test(s)) return "tawaran_asistensi";
  if (/\b(permintaan data|meminta data|mohon data|minta data)\b/.test(s)) return "permintaan_data";
  if (/\b(peringatan|waspada|awas|bahaya)\b/.test(s)) return "peringatan";
  return "informasi";
}

export function extractMeeting(text: string, baseDate: string): ExtractionResult {
  const items: ExtractedItem[] = [];
  const skipped: SkippedSentence[] = [];
  const skip = (reason: SkippedSentence["reason"], sentence: string) => skipped.push({ reason, excerpt: excerpt(sentence) });

  for (const sentence of splitSentences(text)) {
    if (findPersonNameHints(sentence).length > 0 || /\b(?:Pak|Bu|Mas|Mbak|Kak)\s+[A-Z][a-z]+/.test(sentence)) {
      skip("nama_orang", sentence);
      continue;
    }
    if (AMBIGUOUS.test(sentence)) {
      skip("ambigu", sentence);
      continue;
    }
    const dueDate = parseDeadline(sentence, baseDate);
    const seq = items.length + 1;

    if (INSTRUCTION.test(sentence)) {
      const marker = INSTRUCTION.exec(sentence) as RegExpExecArray;
      const target = firstUnit(sentence.slice(marker.index + marker[0].length), false);
      items.push({ seq, type: "disposisi", text: clean(sentence), ownerTitle: null, ownerUnit: target, dueDate, flag: "instruksi_mdmc" });
      continue;
    }
    if (DECISION.test(sentence)) {
      items.push({ seq, type: "keputusan", text: clean(sentence), ownerTitle: null, ownerUnit: null, dueDate, flag: null });
      continue;
    }
    if (DISPOSITION.test(sentence)) {
      items.push({ seq, type: "disposisi", text: clean(sentence), ownerTitle: null, ownerUnit: firstUnit(sentence, true), dueDate, flag: null });
      continue;
    }
    const owner = OWNER_PHRASE.exec(sentence);
    if (owner) {
      if (nameLikeInOwner(owner[1])) {
        skip("nama_orang", sentence);
        continue;
      }
      const ownerTitle = owner[1].replace(/\s+/g, " ").trim();
      items.push({ seq, type: "tindak_lanjut", text: clean(sentence), ownerTitle, ownerUnit: ownerUnitOf(ownerTitle), dueDate, flag: null });
      continue;
    }
    skip("bukan_butir", sentence);
  }
  return { items, skipped };
}
