/**
 * N25-11 - audit dampak (golden set ekstraksi + fusi): presisi/recall per bidang, 0 kesalahan satuan, distribusi basis,
 * contoh TURUNAN berlabel, dan keluaran Markdown yang deterministik (tanpa jam sistem/jaringan).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatImpactAuditMarkdown, runImpactAudit, type ImpactGoldenFile } from "@/lib/live/impact/impactAudit";

const GOLDEN = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "data", "fixtures", "impact-golden.json"), "utf8").replace(/^﻿/, "")
) as ImpactGoldenFile;

describe("N25-11 - audit dampak", () => {
  const result = runImpactAudit(GOLDEN);

  it("0 kesalahan satuan, presisi >= 0,95 dan recall >= 0,80 keseluruhan", () => {
    expect(result.unitErrors).toEqual([]);
    expect(result.overall.precision).toBeGreaterThanOrEqual(0.95);
    expect(result.overall.recall).toBeGreaterThanOrEqual(0.8);
    expect(result.cases).toBe(GOLDEN.cases.length);
  });

  it("memuat baris per bidang dengan tp/fp/fn yang konsisten dengan total", () => {
    expect(result.perField.length).toBeGreaterThan(5);
    const tp = result.perField.reduce((sum, row) => sum + row.tp, 0);
    const fp = result.perField.reduce((sum, row) => sum + row.fp, 0);
    const fn = result.perField.reduce((sum, row) => sum + row.fn, 0);
    expect({ tp, fp, fn }).toEqual({ tp: result.overall.tp, fp: result.overall.fp, fn: result.overall.fn });
    for (const row of result.perField) {
      expect(row.precision).toBeGreaterThanOrEqual(0);
      expect(row.precision).toBeLessThanOrEqual(1);
    }
  });

  it("distribusi basis: tidak ada RESMI dari teks media; MODEL hanya laju pengungsian berlabel; tidak ada angka turunan tanpa label", () => {
    expect(result.basis.DILAPORKAN).toBeGreaterThan(0);
    expect(result.basis.RESMI).toBe(0);
    expect(Object.keys(result.modelFields).every((field) => field === "mengungsiJiwa")).toBe(true);
    expect(result.unlabelledDerived).toBe(0);
    expect(result.basis.TIDAK_ADA).toBeGreaterThanOrEqual(0);
  });

  it("contoh TURUNAN selalu berlabel: rentang, asumsi tertulis, dan status kalibrasi jujur", () => {
    expect(result.turunanSamples.length).toBeGreaterThan(0);
    for (const sample of result.turunanSamples) {
      expect(sample.min).toBeLessThanOrEqual(sample.max);
      expect(sample.assumption.length).toBeGreaterThan(10);
      expect(sample.derivedFrom.length).toBeGreaterThan(0);
    }
    expect(result.calibrationNote).toMatch(/BELUM TERKALIBRASI/);
  });

  it("enam kejadian prompt: tiap kelompok utama menghasilkan penilaian berbasis laporan dengan headline berlabel", () => {
    const groups = result.events.map((event) => event.group);
    for (const group of ["utama-jaksel", "utama-tangerang", "utama-trenggalek"]) expect(groups).toContain(group);
    // Tabel BNPB: tiga kabupaten = tiga kejadian terpisah (tidak difusikan menjadi satu).
    expect(groups.filter((group) => group.startsWith("utama-bnpb"))).toHaveLength(3);
    expect(result.events).toHaveLength(6);
    for (const event of result.events) {
      expect(event.headlineLabel.length).toBeGreaterThan(0);
      expect(event.headlineLabel).not.toMatch(/NaN|undefined/);
    }
  });

  it("Markdown deterministik dan memuat angka kunci", () => {
    const a = formatImpactAuditMarkdown(result);
    const b = formatImpactAuditMarkdown(runImpactAudit(GOLDEN));
    expect(a).toBe(b);
    expect(a).toContain("Kesalahan satuan: 0");
    expect(a).toContain("Presisi");
    expect(a).toContain("Distribusi basis");
    expect(a).toContain("TURUNAN");
  });
});
