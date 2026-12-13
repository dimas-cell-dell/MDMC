/**
 * N25-8 - pemuat `data/action-rules.json` (ambang kartu tindakan). Semua ambang berstatus USULAN sampai ditinjau
 * praktisi MDMC; kolom `sumber` dan `alasan` wajib ada (divalidasi saat dimuat).
 */
import rulesJson from "../../../../data/action-rules.json";
import type { ActionAspect, ActionPriority } from "./actionTypes";
import { ACTION_ASPECTS } from "./actionTypes";

export interface ActionRuleDef {
  aspek: ActionAspect;
  prioritas: ActionPriority;
  jamTenggat: number;
  jamTenggatMendesak?: number;
  jamTinjau: number;
  keputusan: string;
  ambang: Record<string, unknown>;
  alasan: string;
  sumber: string;
  proporsiRentan?: { balita: number; lansia: number; ibuHamil: number; disabilitas: number };
  rentangAsumsi?: number;
}

export interface ActionRuleSet {
  versi: string;
  status: "USULAN";
  catatan: string;
  aturan: Record<string, ActionRuleDef>;
}

let cached: ActionRuleSet | null = null;

export function loadActionRules(): ActionRuleSet {
  if (cached) return cached;
  const raw = rulesJson as unknown as ActionRuleSet;
  if (raw.status !== "USULAN") throw new Error("data/action-rules.json: seluruh ambang wajib berstatus USULAN.");
  for (const [id, rule] of Object.entries(raw.aturan)) {
    if (!ACTION_ASPECTS.includes(rule.aspek)) throw new Error(`Aturan ${id}: aspek tidak dikenal.`);
    if (!rule.sumber || !rule.alasan) throw new Error(`Aturan ${id}: kolom sumber/alasan wajib.`);
  }
  cached = raw;
  return raw;
}

/** Ambil nilai numerik ambang dengan galat jelas bila hilang. */
export function threshold(rule: ActionRuleDef, key: string): number {
  const v = rule.ambang[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`Ambang '${key}' tidak ada pada aturan.`);
  return v;
}
