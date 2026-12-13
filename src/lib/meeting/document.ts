/**
 * N23-2 - dokumen "Notulen Rapat Harian" memakai generator DOCX/PDF yang sama dengan dokumen lain.
 * Simulasi: watermark `DRAF · SIMULASI` + sidik jejak dunia; Live: `DRAF · LIVE` tanpa sidik jejak dunia.
 */
import type { MdisDb } from "@/db";
import {
  DOC_WATERMARK,
  DOC_WATERMARK_LIVE,
  generateDraftDocx,
  generateDraftPdf,
  type DocFormat,
  type DraftDocumentModel,
} from "@/lib/docs/generator";
import { computeFingerprint } from "@/lib/world/fingerprint";
import type { MeetingDto, MeetingItemDto } from "./types";

export const MEETING_RULE_BASIS = "Belum ada aturan yang disahkan — keputusan ini bersifat demo";

function statusLabel(item: MeetingItemDto): string {
  if (item.flag === "instruksi_mdmc") return "Ditolak (instruksi atas nama MDMC)";
  const parts: string[] = [item.status === "DISAHKAN" ? "Disahkan (demo)" : "USULAN"];
  if (item.done) parts.push("selesai");
  return parts.join(", ");
}

function tableOrEmpty(rows: string[][], columns: number, emptyLabel: string): string[][] {
  if (rows.length > 0) return rows;
  return [[emptyLabel, ...Array.from({ length: columns - 1 }, () => "-")]];
}

export async function buildMeetingModel(meeting: MeetingDto, sim: MdisDb, nowIso: string): Promise<DraftDocumentModel> {
  const isLive = meeting.mode === "live";
  const watermark = isLive ? DOC_WATERMARK_LIVE : DOC_WATERMARK;
  const fp = isLive ? null : await computeFingerprint(sim);
  const decisions = meeting.items.filter((i) => i.type === "keputusan");
  const actions = meeting.items.filter((i) => i.type === "tindak_lanjut");
  const dispositions = meeting.items.filter((i) => i.type === "disposisi");
  const ratified = meeting.items.filter((i) => i.status === "DISAHKAN").length;
  return {
    docKind: "notulen",
    documentTitle: `Notulen ${meeting.title}`,
    documentNumber: `Nomor: ${meeting.id} (${watermark})`,
    subtitle: "Keputusan, tindak lanjut, dan disposisi hasil ekstraksi otomatis; seluruh butir berstatus usulan sampai disahkan",
    watermark,
    internalLabel: "Internal MDMC (usulan)",
    worldTime: nowIso,
    hhmm: nowIso.slice(11, 16),
    seed: fp ? fp.seed : 0,
    fingerprintShort: fp ? fp.fingerprint.slice(0, 16) : "tidak berlaku (Mode Live)",
    ruleBasisSummary: MEETING_RULE_BASIS,
    sections: [
      {
        heading: "1. Ringkasan rapat",
        paragraphs: [
          `Tanggal acuan rapat: ${meeting.meetingDate}.`,
          `Butir hasil ekstraksi: ${meeting.items.length} (keputusan ${decisions.length}, tindak lanjut ${actions.length}, disposisi ${dispositions.length}); disahkan ${ratified}.`,
          `Kalimat yang tidak dijadikan butir (ambigu, memuat dugaan nama, atau bukan butir): ${meeting.skippedCount}.`,
          "Teks mentah rapat tidak disimpan; hanya butir hasil ekstraksi yang tercatat di sistem.",
        ],
      },
      {
        heading: "2. Keputusan",
        table: {
          headers: ["Keputusan", "Tenggat", "Status"],
          rows: tableOrEmpty(decisions.map((i) => [i.text, i.dueDate ?? "-", statusLabel(i)]), 3, "Belum ada keputusan"),
        },
      },
      {
        heading: "3. Tindak lanjut",
        table: {
          headers: ["Tindak lanjut", "Penanggung jawab (jabatan)", "Tenggat", "Status"],
          rows: tableOrEmpty(actions.map((i) => [i.text, i.ownerTitle ?? "-", i.dueDate ?? "-", statusLabel(i)]), 4, "Belum ada tindak lanjut"),
        },
      },
      {
        heading: "4. Disposisi dan Koordinasi",
        table: {
          headers: ["Disposisi", "Unit tujuan", "Status", "Dikirim sebagai"],
          rows: tableOrEmpty(
            dispositions.map((i) => [i.text, i.ownerUnit ?? "-", statusLabel(i), i.dispatchedKind ? `Koordinasi: ${i.dispatchedKind}` : "Belum dikirim"]),
            4,
            "Belum ada disposisi"
          ),
        },
      },
    ],
    signatoryTitle: "Sekretaris Rapat Harian MDMC",
    signatoryUnit: "MDMC",
    signatoryNote: `${watermark} - Lembaga hanya mengirim Koordinasi, bukan instruksi. Tanpa nama orang nyata; penanggung jawab ditulis sebagai jabatan.`,
  };
}

export async function renderMeeting(
  meeting: MeetingDto,
  sim: MdisDb,
  nowIso: string,
  format: DocFormat
): Promise<{ buffer: Uint8Array; mimeType: string; filename: string; watermark: string }> {
  const model = await buildMeetingModel(meeting, sim, nowIso);
  const safeId = meeting.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);
  if (format === "pdf") {
    return { buffer: await generateDraftPdf(model), mimeType: "application/pdf", filename: `notulen-${meeting.mode}-${safeId}.pdf`, watermark: model.watermark };
  }
  return {
    buffer: await generateDraftDocx(model),
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    filename: `notulen-${meeting.mode}-${safeId}.docx`,
    watermark: model.watermark,
  };
}
