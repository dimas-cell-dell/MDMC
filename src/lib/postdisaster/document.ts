/**
 * N22-2 - dokumen "Laporan Pascabencana" (AAR + rehabilitasi-rekonstruksi) memakai generator DOCX/PDF yang sama dengan
 * dokumen lain. Simulasi: watermark `DRAF · SIMULASI` + sidik jejak dunia; Live: `DRAF · LIVE` tanpa sidik jejak dunia.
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
import { RECOVERY_CATEGORY_LABEL, RECOVERY_STATUS_LABEL } from "./types";
import type { Workspace } from "./service";

export const POSTDISASTER_RULE_BASIS = "Belum ada aturan yang disahkan — keputusan ini bersifat demo";

function rupiah(value: number | null): string {
  return value === null ? "Belum diperkirakan" : `Rp ${value.toLocaleString("id-ID")}`;
}

function textOrDash(value: string): string {
  return value.trim() === "" ? "Belum diisi" : value;
}

export async function buildPostDisasterModel(ws: Workspace, sim: MdisDb, nowIso: string): Promise<DraftDocumentModel> {
  const isLive = ws.mode === "live";
  const watermark = isLive ? DOC_WATERMARK_LIVE : DOC_WATERMARK;
  const fp = isLive ? null : await computeFingerprint(sim);
  const costLabel = isLive ? "Perkiraan biaya (Rp)" : "Perkiraan biaya (SIMULASI)";
  return {
    docKind: "pascabencana",
    documentTitle: `Laporan Pascabencana: ${ws.aar.incidentTitle}`,
    documentNumber: `Nomor: ${ws.aar.incidentId} (${watermark})`,
    subtitle: `After Action Review dan rehabilitasi-rekonstruksi, ${ws.aar.hazard}`,
    watermark,
    internalLabel: "Internal MDMC (usulan)",
    worldTime: nowIso,
    hhmm: nowIso.slice(11, 16),
    seed: fp ? fp.seed : 0,
    fingerprintShort: fp ? fp.fingerprint.slice(0, 16) : "tidak berlaku (Mode Live)",
    ruleBasisSummary: POSTDISASTER_RULE_BASIS,
    sections: [
      {
        heading: "1. After Action Review",
        paragraphs: [
          `Yang direncanakan: ${textOrDash(ws.aar.planned)}`,
          `Yang terjadi: ${textOrDash(ws.aar.happened)}`,
          `Kesenjangan: ${textOrDash(ws.aar.gap)}`,
          `Penyebab: ${textOrDash(ws.aar.cause)}`,
        ],
      },
      {
        heading: "2. Tindakan perbaikan",
        table: {
          headers: ["Tindakan", "Penanggung jawab (jabatan)", "Tenggat", "Status"],
          rows: ws.aar.actions.length
            ? ws.aar.actions.map((a) => [a.text, a.ownerTitle, a.dueDate, a.done ? "Selesai" : ws.overdueActionIds.includes(a.id) ? "Lewat tenggat" : "Terbuka"])
            : [["Belum ada tindakan perbaikan", "-", "-", "-"]],
        },
      },
      {
        heading: "3. Rehabilitasi dan rekonstruksi",
        table: {
          headers: ["Kategori", "Kebutuhan", "Status", costLabel, "Rujukan Lazismu"],
          rows: ws.recovery.length
            ? ws.recovery.map((r) => [RECOVERY_CATEGORY_LABEL[r.category], r.description, RECOVERY_STATUS_LABEL[r.status], rupiah(r.estimatedCostIdr), r.lazismuReference ?? "-"])
            : [["Belum ada butir pemulihan", "-", "-", "-", "-"]],
        },
      },
    ],
    signatoryTitle: "Koordinator Pascabencana MDMC",
    signatoryUnit: "MDMC",
    signatoryNote: `${watermark} - Tanpa nama orang nyata. Angka biaya ${isLive ? "adalah perkiraan input manusia" : "bersifat SIMULASI"}.`,
  };
}

export async function renderPostDisaster(ws: Workspace, sim: MdisDb, nowIso: string, format: DocFormat): Promise<{ buffer: Uint8Array; mimeType: string; filename: string; watermark: string }> {
  const model = await buildPostDisasterModel(ws, sim, nowIso);
  const safeId = ws.aar.incidentId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);
  if (format === "pdf") {
    return { buffer: await generateDraftPdf(model), mimeType: "application/pdf", filename: `pascabencana-${ws.mode}-${safeId}.pdf`, watermark: model.watermark };
  }
  return {
    buffer: await generateDraftDocx(model),
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    filename: `pascabencana-${ws.mode}-${safeId}.docx`,
    watermark: model.watermark,
  };
}