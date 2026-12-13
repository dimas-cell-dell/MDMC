/**
 * N25-8 - pabrik kartu bersama (mesin kejadian + pembangkit aspek lain). Menjaga bentuk kartu yang seragam: id stabil,
 * tenggat konkret dari aturan, dasar aturan (DasarAturan atau demo), lencana Internal MDMC (usulan), aksi tersedia.
 */
import { createHash } from "node:crypto";
import type { ActionRuleDef, ActionRuleSet } from "./actionRules";
import {
  INTERNAL_BADGE,
  PRIORITY_ORDER,
  type ActionAffordance,
  type ActionBasis,
  type ActionCard,
  type ActionFigure,
  type ActionHow,
  type ActionPriority,
  type ActionRuleStatus,
  type ActionWho,
} from "./actionTypes";
import { HEADLINE_MAX } from "./languageLint";

export interface BasisResolution {
  status: ActionRuleStatus;
  ruleCodes: string[];
}
export type BasisResolver = (decision: string) => BasisResolution;

export const NO_BASIS: BasisResolution = { status: "TANPA_ATURAN", ruleCodes: [] };

export interface CardContext {
  nowMs: number;
  rules: ActionRuleSet;
  resolveBasis: BasisResolver;
}

export interface CardParts {
  incidentId: string;
  headline: string;
  whyText: string;
  figures: ActionFigure[];
  who: ActionWho;
  how: ActionHow;
  missing?: string[];
  confidence: number | null;
  numbersUnconfirmed: boolean;
  /** Kunci versi data (angka pemicu) agar id kartu berubah bila datanya berubah. */
  versionKey: string;
  proposedResponseClass?: "A" | "B" | "C";
  priority?: ActionPriority;
  deadlineHours?: number;
  extraAffordances?: ActionAffordance[];
}

export function clip(text: string, max = HEADLINE_MAX): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

export function stableId(ruleId: string, incidentId: string, versionKey: string): string {
  const digest = createHash("sha256").update(`${ruleId}|${incidentId}|${versionKey}`).digest("hex").slice(0, 16);
  return `act_${ruleId.toLowerCase()}_${digest}`;
}

export function requireRule(rules: ActionRuleSet, ruleId: string): ActionRuleDef {
  const rule = rules.aturan[ruleId];
  if (!rule) throw new Error(`Aturan kartu '${ruleId}' tidak ada di data/action-rules.json.`);
  return rule;
}

export function buildCard(ctx: CardContext, ruleId: string, parts: CardParts): ActionCard {
  const rule = requireRule(ctx.rules, ruleId);
  const hours = parts.deadlineHours ?? rule.jamTenggat;
  const resolution = ctx.resolveBasis(rule.keputusan);
  const basis: ActionBasis = {
    ruleId,
    status: resolution.status === "DISAHKAN" ? "DISAHKAN" : "TANPA_ATURAN",
    decision: rule.keputusan,
    thresholdNote: `Ambang usulan ${ruleId}: ${JSON.stringify(rule.ambang)}; sumber: ${rule.sumber}`,
    demoThreshold: ctx.rules.status === "USULAN",
    ...(resolution.status === "DISAHKAN" ? { approvedRuleCodes: [...resolution.ruleCodes] } : {}),
  };
  const affordances: ActionAffordance[] = [];
  if (parts.how.draftMessage) affordances.push("salin_draf");
  if (parts.how.kind !== "tugas_internal" && parts.how.draftMessage) affordances.push("kotak_keluar");
  for (const extra of parts.extraAffordances ?? []) if (!affordances.includes(extra)) affordances.push(extra);

  return {
    id: stableId(ruleId, parts.incidentId, parts.versionKey),
    incidentId: parts.incidentId,
    aspect: rule.aspek,
    priority: parts.priority ?? rule.prioritas,
    dueBy: new Date(ctx.nowMs + hours * 3_600_000).toISOString(),
    headline: clip(parts.headline),
    why: { text: parts.whyText, figures: parts.figures },
    who: parts.who,
    how: parts.how,
    missing: parts.missing ?? [],
    basis,
    reviewAt: new Date(ctx.nowMs + rule.jamTinjau * 3_600_000).toISOString(),
    confidence: parts.confidence === null ? null : Math.round(parts.confidence * 100) / 100,
    state: "BARU",
    affordances,
    numbersUnconfirmed: parts.numbersUnconfirmed,
    badge: INTERNAL_BADGE,
    ...(parts.proposedResponseClass ? { proposedResponseClass: parts.proposedResponseClass } : {}),
  };
}

/** Urutan tetap aturan untuk pengurutan stabil (A1 sebelum A0, dst.). */
export const RULE_SEQUENCE: readonly string[] = [
  "A12", "A1", "A0", "A5", "A7", "W1", "A2", "A2S", "A3", "A4", "A6", "A9", "A10", "A11", "A8", "R1", "M1", "P1",
];

/** Urut prioritas (SEGERA dahulu), lalu urutan aturan, lalu tenggat, lalu id (stabil). */
export function sortActionCards(cards: ActionCard[]): ActionCard[] {
  const seq = (c: ActionCard): number => {
    const i = RULE_SEQUENCE.indexOf(c.basis.ruleId);
    return i < 0 ? RULE_SEQUENCE.length : i;
  };
  return [...cards].sort(
    (a, b) =>
      PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
      seq(a) - seq(b) ||
      a.dueBy.localeCompare(b.dueBy) ||
      a.id.localeCompare(b.id)
  );
}

export const sortCardsForSection = sortActionCards;