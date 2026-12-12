import fs from "node:fs";
import path from "node:path";
import { formatWaktuTitik, getTourIndexEntry } from "./index";

export interface PresenterChapterNote {
  bab: number;
  timeLabel: string;
  title: string;
  peran: string;
  layar: string;
  katakan: string;
  tunjukkan: string;
  pesanKunci: string;
}

export interface PresenterQaItem {
  question: string;
  answer: string;
}

export interface PresenterNotesDocument {
  title: string;
  audience: string;
  duration: string;
  openingScript: string;
  chapters: PresenterChapterNote[];
  summary: {
    heading: string;
    layar: string;
    katakan: string;
    tunjukkan: string;
  };
  whatIfNotes: string;
  qaItems: PresenterQaItem[];
  closingScript: string;
  backupTips: string[];
}

function cleanMarkdown(text: string): string {
  return text
    .replace(/^>\s?/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^"+|"+$/g, "")
    .trim();
}

function extractField(block: string, fieldLabel: string): string {
  const regex = new RegExp(`-\\s*\\*\\*${fieldLabel}:\\*\\*\\s*(.+)`, "i");
  const match = regex.exec(block);
  return match?.[1] ? cleanMarkdown(match[1]) : "";
}

export function parsePresenterNotesMarkdown(raw: string): PresenterNotesDocument {
  const normalized = raw.replace(/\r\n/g, "\n");

  const titleMatch = /^#\s+(.+)$/m.exec(normalized);
  const title = titleMatch?.[1]?.trim() ?? 'Naskah Presenter: "Satu Hari di MDMC DIY" (MDIS)';

  const audienceMatch = /^\*\*Audiens:\*\*\s*(.+)$/m.exec(normalized);
  const audience = cleanMarkdown(
    audienceMatch?.[1] ?? "Pimpinan MDMC PP (Lembaga Resiliensi Bencana PP Muhammadiyah)."
  );

  const durationMatch = /^\*\*Durasi Total:\*\*\s*(.+)$/m.exec(normalized);
  const duration = cleanMarkdown(durationMatch?.[1] ?? "30 menit");

  // Pembukaan
  const openingSectionMatch =
    /## Pembukaan:[\s\S]*?(?=\n---\n|\n## Naskah Per Bab)/m.exec(normalized);
  const openingBlock = openingSectionMatch?.[0] ?? "";
  const openingQuotes = openingBlock
    .split("\n")
    .filter((line) => line.trim().startsWith(">"))
    .map((line) => cleanMarkdown(line))
    .filter((line) => line.length > 0)
    .join("\n\n");

  // 20 Bab
  const chapters: PresenterChapterNote[] = [];
  const chapterRegex =
    /^###\s+Bab\s+(\d+)\s*·\s*([0-9.:]+)\s*—\s*(.+)\n([\s\S]*?)(?=\n###\s+|\n---\n|\n##\s+|(?![\s\S]))/gm;

  let chMatch: RegExpExecArray | null;
  while ((chMatch = chapterRegex.exec(normalized)) !== null) {
    const bab = Number.parseInt(chMatch[1] ?? "0", 10);
    const timeLabel = (chMatch[2] ?? "").trim();
    const chTitle = (chMatch[3] ?? "").trim();
    const body = chMatch[4] ?? "";

    const metaMatch = /-\s*\*\*Peran:\*\*\s*([^·\n]+)·\s*\*\*Layar:\*\*\s*(.+)/i.exec(body);
    const peran = cleanMarkdown(metaMatch?.[1] ?? "");
    const layar = cleanMarkdown(metaMatch?.[2] ?? "");

    // Judul dan jam bab berasal dari indeks tunggal (N19-1); heading markdown hanya cadangan.
    const indexEntry = getTourIndexEntry(bab);

    chapters.push({
      bab,
      timeLabel: indexEntry ? formatWaktuTitik(indexEntry.waktu) : timeLabel,
      title: indexEntry ? indexEntry.judul : chTitle,
      peran,
      layar,
      katakan: extractField(body, "Katakan"),
      tunjukkan: extractField(body, "Tunjukkan"),
      pesanKunci: extractField(body, "Pesan Kunci"),
    });
  }
  chapters.sort((a, b) => a.bab - b.bab);

  // Ringkasan 22:00
  const summaryMatch =
    /^###\s+Ringkasan\s*·\s*22\.00\s*—\s*(.+)\n([\s\S]*?)(?=\n---\n|\n##\s+|(?![\s\S]))/m.exec(
      normalized
    );
  const summaryBody = summaryMatch?.[2] ?? "";
  const summary = {
    heading: `Ringkasan · 22.00 — ${cleanMarkdown(summaryMatch?.[1] ?? "Hari ini di MDMC DIY")}`,
    layar: extractField(summaryBody, "Layar") || "Summary.tsx",
    katakan:
      extractField(summaryBody, "Katakan") ||
      "Ini adalah rekap lengkap satu hari penuh dari satu dunia simulasi dengan sidik jejak terverifikasi.",
    tunjukkan:
      extractField(summaryBody, "Tunjukkan") ||
      "Angka ringkasan dan tombol unduh PDF 2 halaman.",
  };

  // What-If Kelas A
  const whatIfMatch =
    /## Demonstrasi Opsional:[\s\S]*?(?=\n---\n|\n## Tabel Pertanyaan)/m.exec(normalized);
  const whatIfNotes = cleanMarkdown(
    (whatIfMatch?.[0] ?? "").replace(/^## .*$/m, "")
  );

  // Tabel Q&A
  const qaItems: PresenterQaItem[] = [];
  const qaSectionMatch =
    /## Tabel Pertanyaan Kritis[\s\S]*?(?=\n---\n|\n## Penutup|(?![\s\S]))/m.exec(normalized);
  const qaBlock = qaSectionMatch?.[0] ?? "";
  for (const line of qaBlock.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|") || trimmed.startsWith("|---") || trimmed.includes("Pertanyaan Pimpinan")) {
      continue;
    }
    const cols = trimmed
      .split("|")
      .map((c) => c.trim())
      .filter((c) => c.length > 0);
    if (cols.length >= 2) {
      qaItems.push({
        question: cleanMarkdown(cols[0] ?? ""),
        answer: cleanMarkdown(cols[1] ?? ""),
      });
    }
  }

  // Penutup & Rencana Cadangan
  const closingMatch = /## Penutup & Permintaan Keputusan[\s\S]*$/m.exec(normalized);
  const closingBlock = closingMatch?.[0] ?? "";
  const closingQuotes = closingBlock
    .split("\n")
    .filter((line) => line.trim().startsWith(">"))
    .map((line) => cleanMarkdown(line))
    .filter((line) => line.length > 0)
    .join("\n\n");

  const backupTips = closingBlock
    .split("\n")
    .filter((line) => line.trim().startsWith("- Jika"))
    .map((line) => cleanMarkdown(line.replace(/^-\s*/, "")));

  return {
    title,
    audience,
    duration,
    openingScript: openingQuotes,
    chapters,
    summary,
    whatIfNotes,
    qaItems,
    closingScript: closingQuotes,
    backupTips,
  };
}

let cachedNotes: PresenterNotesDocument | null = null;

export function loadPresenterNotes(): PresenterNotesDocument {
  if (cachedNotes) {
    return cachedNotes;
  }
  const notesPath = path.join(process.cwd(), "docs", "NASKAH-PRESENTER.md");
  const raw = fs.readFileSync(notesPath, "utf8");
  cachedNotes = parsePresenterNotesMarkdown(raw);
  return cachedNotes;
}
