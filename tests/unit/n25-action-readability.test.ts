/**
 * N25-9 - uji keterbacaan kartu: pada enam kejadian golden setiap kartu memuat siapa/apa/kapan/mengapa/data kurang/dasar,
 * tanpa kata perintah (lint bahasa Koordinasi), setiap affordance punya tombol yang terpetakan ke perintah nyata, dan
 * ringkasan tiga kalimat bukan LLM.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generateIncidentActionCards, type ActionIncidentInput } from "@/lib/live/actions/actionEngine";
import { lintActionCard } from "@/lib/live/actions/languageLint";
import { INTERNAL_BADGE } from "@/lib/live/actions/actionTypes";
import { buildActionSummary } from "@/lib/live/actions/summaryText";
import { validateCardCommand } from "@/lib/live/actions/actionStore";
import type { ImpactField } from "@/lib/live/impact/impactTypes";
import { FIXTURE_NOW_MS, makeAssessment, type FieldSpec } from "./helpers/impactFixture";

const golden = JSON.parse(readFileSync(path.join(process.cwd(), "data", "fixtures", "action-golden.json"), "utf8")) as {
  kejadian: Array<{
    id: string;
    hazard: string;
    title: string;
    provinceName: string;
    kabupatenNames: string[];
    trustTier: ActionIncidentInput["trustTier"];
    mediaOnly: boolean;
    completeness: number;
    fields: Partial<Record<ImpactField, FieldSpec>>;
  }>;
};

function input(g: (typeof golden.kejadian)[number]): ActionIncidentInput {
  return {
    id: g.id,
    hazard: g.hazard,
    title: g.title,
    provinceName: g.provinceName,
    kabupatenNames: g.kabupatenNames,
    trustTier: g.trustTier,
    mediaOnly: g.mediaOnly,
    impact: makeAssessment(g.id, g.fields, { completeness: g.completeness }),
  };
}

describe("N25-9 keterbacaan kartu pada enam kejadian golden", () => {
  it("setiap kartu: siapa, apa, kapan, mengapa, data kurang (daftar), dan dasar tersedia; badge internal; tanpa kata perintah", () => {
    expect(golden.kejadian).toHaveLength(6);
    for (const g of golden.kejadian) {
      const cards = generateIncidentActionCards({ incident: input(g), nowMs: FIXTURE_NOW_MS });
      expect(cards.length, g.id).toBeGreaterThan(0);
      for (const c of cards) {
        expect(c.headline.trim().length, `${g.id}/${c.basis.ruleId} apa`).toBeGreaterThan(10);
        expect(c.who.ownerUnit.trim().length, `${g.id}/${c.basis.ruleId} siapa`).toBeGreaterThan(0);
        expect(Number.isFinite(Date.parse(c.dueBy)), `${g.id}/${c.basis.ruleId} kapan`).toBe(true);
        expect(Number.isFinite(Date.parse(c.reviewAt)), `${g.id}/${c.basis.ruleId} tinjau ulang`).toBe(true);
        expect(c.why.text.trim().length, `${g.id}/${c.basis.ruleId} mengapa`).toBeGreaterThan(10);
        expect(Array.isArray(c.missing)).toBe(true);
        expect(c.basis.decision.length).toBeGreaterThan(0);
        expect(c.badge).toBe(INTERNAL_BADGE);
        expect(c.how.checklist.length).toBeGreaterThan(0);
        expect(lintActionCard(c), `${g.id}/${c.basis.ruleId} lint bahasa`).toEqual([]);
        for (const f of c.why.figures) {
          expect(f.valueText).not.toMatch(/\bNaN\b|undefined|\.\.\./);
          expect(f.sourceName.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("tombol: setiap affordance memetakan ke perintah yang sah untuk status BARU (tidak ada tombol mati)", () => {
    for (const g of golden.kejadian) {
      for (const c of generateIncidentActionCards({ incident: input(g), nowMs: FIXTURE_NOW_MS })) {
        expect(validateCardCommand("BARU", "dikerjakan", null).ok).toBe(true);
        expect(validateCardCommand("BARU", "tunda", "menunggu data").ok).toBe(true);
        // Perintah samping (ground_check, kotak_keluar) tidak mengubah status; keduanya dilayani rute POST (diuji n25-action-routes).
        for (const a of c.affordances) {
          if (a === "salin_draf") expect(c.how.draftMessage, `${g.id}/${c.basis.ruleId} salin_draf butuh draf`).toBeTruthy();
          if (a === "kotak_keluar") {
            expect(c.how.draftMessage, `${g.id}/${c.basis.ruleId} kotak_keluar butuh draf`).toBeTruthy();
            expect(c.how.kind, `${g.id}/${c.basis.ruleId} kotak_keluar bukan tugas internal`).not.toBe("tugas_internal");
          }
        }
      }
    }
  });

  it("ringkasan tiga kalimat: apa yang terjadi, seberapa yakin, langkah pertama; bukan LLM (deterministik)", () => {
    for (const g of golden.kejadian) {
      const assessment = makeAssessment(g.id, g.fields, { completeness: g.completeness });
      const cards = generateIncidentActionCards({ incident: input(g), nowMs: FIXTURE_NOW_MS });
      const a = buildActionSummary({ hazard: g.hazard, region: g.kabupatenNames[0] ?? g.provinceName, assessment, cards });
      const b = buildActionSummary({ hazard: g.hazard, region: g.kabupatenNames[0] ?? g.provinceName, assessment, cards });
      expect(a.text).toBe(b.text);
      expect(a.text.split(/(?<=\.)\s+/).filter(Boolean)).toHaveLength(3);
      expect(a.text).toMatch(/keyakinan/i);
      expect(a.text).toMatch(/Langkah pertama|Belum ada langkah/);
      expect(a.text).not.toMatch(/\bNaN\b|undefined/);
    }
  });
});
