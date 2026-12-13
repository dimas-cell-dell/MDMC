/**
 * N25-8 - pembangkit Kartu Tindakan untuk aspek di luar satu kejadian (prompt N25 §3.9.3): sumber daya kedaluwarsa,
 * klaster laporan warga, tindak lanjut rapat, tindak lanjut AAR; serta bagian teks untuk Briefing Pagi ("Tiga hal yang
 * perlu diputuskan hari ini") dan SITREP Live ("Rekomendasi tindak lanjut"). Murni dan deterministik; masukan
 * bertipe struktural sempit agar modul tidak bergantung pada penyimpanan.
 */
import { loadActionRules, threshold, type ActionRuleSet } from "./actionRules";
import { buildCard, NO_BASIS, sortCardsForSection, type BasisResolver, type CardContext } from "./cardFactory";
import { INTERNAL_BADGE, type ActionCard, type ActionPriority } from "./actionTypes";
import { buildDraftMessage, formatNumber } from "./messageTemplates";

interface CommonInput {
  nowMs: number;
  rules?: ActionRuleSet;
  resolveBasis?: BasisResolver;
}

function ctxOf(input: CommonInput): CardContext {
  return { nowMs: input.nowMs, rules: input.rules ?? loadActionRules(), resolveBasis: input.resolveBasis ?? (() => NO_BASIS) };
}

const DEFAULT_STALE_HOURS = 72;
const GLOBAL_RESOURCE_SCOPE = "global:sumber-daya";
const MAX_CARDS_PER_ASPECT = 10;

function formatUtc(ms: number): string {
  const d = new Date(ms);
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()} ${hh}.${mm} UTC`;
}

// ---------------------------------------------------------------------------------------------------------------
// R1 - data unit kedaluwarsa (registri N21-5)
// ---------------------------------------------------------------------------------------------------------------
export interface StaleRegistryEntry {
  unitLabel: string;
  kind: string;
  qty: number;
  status: "tersedia" | "bertugas" | "tidak_tersedia";
  updatedAt: string;
}

export function staleResourceCards(input: CommonInput & { registry: StaleRegistryEntry[]; staleHours?: number }): ActionCard[] {
  const ctx = ctxOf(input);
  const staleHours = input.staleHours ?? DEFAULT_STALE_HOURS;
  const byUnit = new Map<string, StaleRegistryEntry[]>();
  for (const e of input.registry) {
    const age = (input.nowMs - Date.parse(e.updatedAt)) / 3_600_000;
    if (Number.isFinite(age) && age <= staleHours) continue; // tepat di ambang masih segar
    const list = byUnit.get(e.unitLabel) ?? [];
    list.push(e);
    byUnit.set(e.unitLabel, list);
  }
  const rule = ctx.rules.aturan.R1!;
  return [...byUnit.keys()]
    .sort()
    .slice(0, MAX_CARDS_PER_ASPECT)
    .map((unit) => {
      const entries = byUnit.get(unit)!;
      const deadline = formatUtc(input.nowMs + rule.jamTenggat * 3_600_000);
      const kinds = [...new Set(entries.map((e) => e.kind))].sort();
      const qty = entries.reduce((s, e) => s + e.qty, 0);
      return buildCard(ctx, "R1", {
        incidentId: GLOBAL_RESOURCE_SCOPE,
        headline: `Perbarui data unit ${unit} sebelum ${deadline}`,
        whyText: `Data ${kinds.join(", ")} milik unit ini kedaluwarsa (lebih dari ${formatNumber(staleHours)} jam) sehingga berstatus unknown; ${formatNumber(qty)} unit sumber daya tidak dihitung tersedia dan tidak dipakai merencanakan.`,
        figures: entries.map((e) => ({ field: e.kind, valueText: `${formatNumber(e.qty)} unit (unknown)`, basis: "REGISTRI" as const, asOf: e.updatedAt, sourceName: "Registri sumber daya" })),
        who: { ownerUnit: unit, channel: "INTERNAL" },
        how: {
          kind: "tugas_internal",
          checklist: ["Minta pengelola unit memperbarui jumlah dan status sumber daya.", "Kapasitas unknown tidak dihitung sebagai tersedia sampai diperbarui."],
        },
        confidence: null,
        numbersUnconfirmed: false,
        versionKey: `${unit}|${entries.map((e) => `${e.kind}:${e.updatedAt}`).sort().join(",")}`,
      });
    });
}

// ---------------------------------------------------------------------------------------------------------------
// W1 - klaster laporan warga (N23-3)
// ---------------------------------------------------------------------------------------------------------------
export interface CitizenClusterInput {
  id: string;
  hazard: string;
  reportCount: number;
  deviceCount: number;
  lastAt: string;
  placeLabel: string;
  kabupaten: string;
  triggersGroundCheck: boolean;
}

export function citizenClusterCards(input: CommonInput & { clusters: CitizenClusterInput[] }): ActionCard[] {
  const ctx = ctxOf(input);
  const min = threshold(ctx.rules.aturan.W1!, "klasterMin");
  return input.clusters
    .filter((c) => c.reportCount >= min || c.triggersGroundCheck)
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, MAX_CARDS_PER_ASPECT)
    .map((c) => {
      const bpbd = c.kabupaten ? `BPBD ${c.kabupaten}` : "BPBD setempat";
      const hazard = c.hazard.replace(/_/g, " ");
      return buildCard(ctx, "W1", {
        incidentId: c.id,
        headline: `Verifikasi klaster laporan warga ${hazard} di ${c.placeLabel || c.kabupaten || "lokasi terlapor"} lewat ground check`,
        whyText: `${formatNumber(c.reportCount)} laporan warga dari ${formatNumber(c.deviceCount)} perangkat mengelompok di wilayah yang sama. Laporan warga belum terverifikasi; ground check menentukan apakah kejadian nyata.`,
        figures: [{ field: "laporan_warga", valueText: `${formatNumber(c.reportCount)} laporan`, basis: "DILAPORKAN", asOf: c.lastAt, sourceName: "Laporan warga (N23-3)" }],
        who: { ownerUnit: "Pusdalops MDMC", counterpart: bpbd, channel: "KOORDINASI" },
        how: {
          kind: "permintaan_data",
          checklist: ["Buat tugas ground check ke relawan terdekat.", "Jangan menyebarkan identitas pelapor.", `Mintalah konfirmasi ${bpbd} setelah hasil ground check tersedia.`],
          draftMessage: buildDraftMessage({
            kind: "permintaan_data",
            counterpart: bpbd,
            incidentLabel: `laporan warga ${hazard} di ${c.placeLabel || c.kabupaten}`,
            lines: ["Kami menerima beberapa laporan warga dari wilayah yang sama.", "Mohon informasi apakah kejadian tersebut telah terpantau."],
          }),
        },
        confidence: null,
        numbersUnconfirmed: true,
        versionKey: `${c.id}|${c.reportCount}|${c.deviceCount}`,
        extraAffordances: ["ground_check"],
      });
    });
}

// ---------------------------------------------------------------------------------------------------------------
// M1 - tindak lanjut rapat (N23-2) yang melewati tenggat
// ---------------------------------------------------------------------------------------------------------------
export interface MeetingFollowUpInput {
  id: string;
  meetingId: string;
  type: "keputusan" | "tindak_lanjut" | "disposisi";
  ownerTitle: string | null;
  /** `YYYY-MM-DD` atau null. */
  dueDate: string | null;
  done: boolean;
  status: "USULAN" | "DISAHKAN";
}

function utcDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function overdueMeetingCards(input: CommonInput & { items: MeetingFollowUpInput[] }): ActionCard[] {
  const ctx = ctxOf(input);
  const today = utcDate(input.nowMs);
  return input.items
    .filter((i) => i.type === "tindak_lanjut" && !i.done && i.dueDate !== null && i.dueDate < today)
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, MAX_CARDS_PER_ASPECT)
    .map((i) => {
      const owner = i.ownerTitle ?? "penanggung jawab";
      return buildCard(ctx, "M1", {
        incidentId: `rapat:${i.meetingId}`,
        headline: `Tindaklanjuti butir rapat yang melewati tenggat (${owner})`,
        whyText: `Tindak lanjut rapat dengan tenggat ${i.dueDate} belum ditandai selesai.${i.status === "USULAN" ? " Butir masih berstatus usulan." : ""}`,
        figures: [{ field: "tenggat", valueText: String(i.dueDate), basis: "DILAPORKAN", asOf: `${i.dueDate}T00:00:00.000Z`, sourceName: "Notulen rapat (N23-2)" }],
        who: { ownerUnit: "Pusdalops MDMC", channel: "INTERNAL" },
        how: {
          kind: "tugas_internal",
          checklist: [`Tanyakan perkembangan kepada ${owner}.`, "Tandai selesai atau tetapkan tenggat baru pada notulen."],
        },
        confidence: null,
        numbersUnconfirmed: false,
        versionKey: `${i.id}|${i.dueDate}`,
      });
    });
}

// ---------------------------------------------------------------------------------------------------------------
// P1 - tindak lanjut AAR (N22-2) yang melewati tenggat
// ---------------------------------------------------------------------------------------------------------------
export interface AarActionInput {
  id: string;
  incidentId: string;
  incidentTitle: string;
  ownerTitle: string;
  dueDate: string;
  done: boolean;
}

export function overdueAarCards(input: CommonInput & { actions: AarActionInput[] }): ActionCard[] {
  const ctx = ctxOf(input);
  const today = utcDate(input.nowMs);
  return input.actions
    .filter((a) => !a.done && a.dueDate < today)
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, MAX_CARDS_PER_ASPECT)
    .map((a) =>
      buildCard(ctx, "P1", {
        incidentId: a.incidentId,
        headline: `Tinjau tindak lanjut evaluasi pascabencana yang melewati tenggat (${a.ownerTitle})`,
        whyText: `Tindak lanjut evaluasi (AAR) kejadian "${a.incidentTitle}" bertenggat ${a.dueDate} belum selesai.`,
        figures: [{ field: "tenggat", valueText: a.dueDate, basis: "DILAPORKAN", asOf: `${a.dueDate}T00:00:00.000Z`, sourceName: "Evaluasi pascabencana (N22-2)" }],
        who: { ownerUnit: "Pusdalops MDMC", channel: "INTERNAL" },
        how: { kind: "tugas_internal", checklist: [`Minta pembaruan dari ${a.ownerTitle}.`, "Tandai selesai atau tetapkan tenggat baru."] },
        confidence: null,
        numbersUnconfirmed: false,
        versionKey: `${a.id}|${a.dueDate}`,
      })
    );
}

// ---------------------------------------------------------------------------------------------------------------
// Bagian teks Briefing Pagi dan SITREP Live
// ---------------------------------------------------------------------------------------------------------------
export const TOP_DECISIONS_TITLE = "Tiga hal yang perlu diputuskan hari ini";
export const FOLLOW_UP_TITLE = "Rekomendasi tindak lanjut";
const TOP_DECISIONS_COUNT = 3;

export interface TopDecisionItem {
  rank: number;
  cardId: string;
  incidentId: string;
  priority: ActionPriority;
  headline: string;
  why: string;
  dueBy: string;
  numbersUnconfirmed: boolean;
}

export interface TopDecisionsSection {
  title: typeof TOP_DECISIONS_TITLE;
  items: TopDecisionItem[];
  emptyNote: string | null;
  badge: typeof INTERNAL_BADGE;
}

const OPEN_STATES = new Set(["BARU", "DIKERJAKAN"]);

/** Kartu terbuka teratas (maksimum tiga). Tanpa kartu: catatan kosong yang jujur (bukan angka nol). */
export function buildTopDecisionsSection(cards: ActionCard[]): TopDecisionsSection {
  const open = sortCardsForSection(cards.filter((c) => OPEN_STATES.has(c.state))).slice(0, TOP_DECISIONS_COUNT);
  return {
    title: TOP_DECISIONS_TITLE,
    items: open.map((c, i) => ({
      rank: i + 1,
      cardId: c.id,
      incidentId: c.incidentId,
      priority: c.priority,
      headline: c.headline,
      why: c.why.text,
      dueBy: c.dueBy,
      numbersUnconfirmed: c.numbersUnconfirmed,
    })),
    emptyNote: open.length === 0 ? "Belum ada hal yang perlu diputuskan dari kartu tindakan Mode Live." : null,
    badge: INTERNAL_BADGE,
  };
}

export interface FollowUpSection {
  title: typeof FOLLOW_UP_TITLE;
  lines: string[];
  badge: typeof INTERNAL_BADGE;
}

export function buildFollowUpSection(cards: ActionCard[], max = 5): FollowUpSection {
  const open = sortCardsForSection(cards.filter((c) => OPEN_STATES.has(c.state))).slice(0, Math.max(1, max));
  return {
    title: FOLLOW_UP_TITLE,
    badge: INTERNAL_BADGE,
    lines: open.map((c) => `[${c.priority}] ${c.headline} (batas ${c.dueBy.slice(0, 16).replace("T", " ")} UTC)${c.numbersUnconfirmed ? " - angka belum terverifikasi" : ""}`),
  };
}
