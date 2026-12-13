/**
 * N25-9 - ringkasan satu layar tiga kalimat dari templat + fakta (BUKAN LLM): apa yang terjadi, seberapa yakin kita,
 * apa langkah pertama. Angka hanya dari `ImpactAssessment`; tidak ada angka diketik di templat.
 */
import { IMPACT_FIELD_LABEL, NO_IMPACT_TEXT, valueText } from "@/lib/live/impact/impactView";
import type { ImpactAssessment, ImpactField, ImpactValue } from "@/lib/live/impact/impactTypes";
import type { ActionCard } from "./actionTypes";
import { INTERNAL_BADGE } from "./actionTypes";

export interface ActionSummary {
  sentences: [string, string, string];
  text: string;
  badge: typeof INTERNAL_BADGE;
}

const PREFERRED: ImpactField[] = [
  "meninggal", "hilang", "lukaLuka", "mengungsiJiwa", "mengungsiKk", "jiwaTerdampak", "kkTerdampak",
  "rtTerdampak", "rumahTerdampak", "rumahTerendam", "rumahRusak", "tinggiAirCm",
];

function phrase(field: ImpactField, v: ImpactValue, peak: ImpactValue | undefined): string {
  const val = valueText(v);
  const peakNote = peak && (peak.min !== v.min || peak.max !== v.max) ? ` (puncak ${valueText(peak)})` : "";
  switch (field) {
    case "tinggiAirCm":
      return `tinggi air ${val}${peakNote}`;
    case "meninggal":
    case "hilang":
      return `${val} ${IMPACT_FIELD_LABEL[field].toLowerCase()}`;
    case "lukaLuka":
      return `${val} luka-luka`;
    case "mengungsiJiwa":
    case "mengungsiKk":
      return `${val} mengungsi${peakNote}`;
    default:
      return `${val} terdampak${peakNote}`;
  }
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

export function buildActionSummary(input: {
  hazard: string;
  region: string;
  assessment: ImpactAssessment | undefined;
  cards: ActionCard[];
}): ActionSummary {
  const hazard = input.hazard.replace(/_/g, " ");
  const a = input.assessment;
  const shown = a ? PREFERRED.filter((f) => a.fields[f] && a.fields[f]!.basis !== "TIDAK_ADA").slice(0, 3) : [];

  const s1 = shown.length
    ? `${capitalize(hazard)} di ${input.region}: ${shown.map((f) => phrase(f, a!.fields[f]!, a!.peaks?.[f])).join(", ")}.`
    : `${NO_IMPACT_TEXT} untuk ${hazard} di ${input.region}.`;

  let s2: string;
  if (!shown.length) {
    s2 = "Keyakinan belum dapat dinilai karena belum ada angka.";
  } else {
    const values = shown.map((f) => a!.fields[f]!);
    const minConf = Math.min(...values.map((v) => v.confidence));
    const level = minConf >= 0.8 ? "tinggi" : minConf >= 0.5 ? "sedang" : "rendah";
    const bases = new Set(values.map((v) => v.basis));
    const why = bases.has("RESMI")
      ? "sebagian angka berasal dari sumber resmi"
      : bases.has("TURUNAN") || bases.has("MODEL")
        ? "sebagian angka hanya turunan atau model (asumsi berlabel)"
        : "angka dilaporkan sumber dan belum terverifikasi";
    s2 = `Tingkat keyakinan ${level} (${Math.round(minConf * 100)}%): ${why}.`;
  }

  const first = input.cards[0];
  const s3 = first
    ? `Langkah pertama: ${first.headline.replace(/[.\s]+$/, "")}.`
    : "Belum ada langkah yang diusulkan; pantau pembaruan sumber.";

  const sentences: [string, string, string] = [s1, s2, s3];
  return { sentences, text: sentences.join(" "), badge: INTERNAL_BADGE };
}
