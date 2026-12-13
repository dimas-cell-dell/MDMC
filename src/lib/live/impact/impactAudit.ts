/**
 * N25-11 - audit dampak (murni, deterministik, tanpa jaringan/jam sistem): menjalankan golden set ekstraksi angka dampak lalu
 * fusi, dan melaporkan presisi/recall per bidang, kesalahan satuan (harus 0), distribusi `basis`, contoh `TURUNAN` berlabel,
 * dan penilaian enam kejadian utama (§1). Dipakai `scripts/audit-impact.ts` (ekspor `docs/AUDIT-DAMPAK.md`) dan tes unit.
 *
 * Penilaian memakai konstanta ASUMSI bawaan (tanpa data paparan lokal dan tanpa kalibrasi riwayat BNPB) agar hasilnya sama di
 * setiap mesin; karena itu nilai TURUNAN pada laporan ini BELUM TERKALIBRASI.
 */
import { buildImpactAssessment } from "@/lib/live/impact/impactAssessment";
import { extractImpact } from "@/lib/live/impact/impactExtractor";
import {
  IMPACT_FIELD_UNIT,
  type ExtractedImpact,
  type ImpactBasis,
  type ImpactField,
} from "@/lib/live/impact/impactTypes";

export interface ImpactGoldenExpected {
  field: ImpactField;
  min: number;
  max: number;
  phase?: string;
  scope?: string;
  qualifier?: string;
}

export interface ImpactGoldenCase {
  id: string;
  group: string;
  hazard: string;
  text: string;
  expected: ImpactGoldenExpected[];
}

export interface ImpactGoldenFile {
  publishedAt: string;
  cases: ImpactGoldenCase[];
}

export interface FieldAuditRow {
  field: ImpactField;
  tp: number;
  fp: number;
  fn: number;
  precision: number;
  recall: number;
}

export interface TurunanSample {
  caseId: string;
  field: ImpactField;
  min: number;
  max: number;
  assumption: string;
  derivedFrom: string[];
  uncertaintyDrivers: string[];
}

export interface EventAudit {
  group: string;
  cases: number;
  headlineLabel: string;
  headlineBasis: ImpactBasis;
  fields: string[];
}

export interface ImpactAuditResult {
  cases: number;
  perField: FieldAuditRow[];
  overall: { tp: number; fp: number; fn: number; precision: number; recall: number };
  unitErrors: string[];
  problems: string[];
  basis: Record<ImpactBasis, number>;
  /** Bidang berbasis MODEL, per bidang (mis. laju pengungsian berlabel asumsi). */
  modelFields: Record<string, number>;
  /** TURUNAN/MODEL tanpa teks asumsi (harus 0: tidak ada angka turunan tanpa label). */
  unlabelledDerived: number;
  turunanSamples: TurunanSample[];
  events: EventAudit[];
  calibrationNote: string;
}

const CALIBRATION_NOTE =
  "Audit ini memakai konstanta ASUMSI bawaan tanpa data paparan wilayah dan tanpa kalibrasi riwayat BNPB: seluruh nilai TURUNAN di sini BELUM TERKALIBRASI (rentang lebar, keyakinan rendah).";

function matches(expected: ImpactGoldenExpected, got: ExtractedImpact): boolean {
  return (
    expected.field === got.field &&
    expected.min === got.min &&
    expected.max === got.max &&
    (expected.phase === undefined || expected.phase === got.phase) &&
    (expected.scope === undefined || (got.scope ?? "").toLowerCase() === expected.scope.toLowerCase()) &&
    (expected.qualifier === undefined || expected.qualifier === got.qualifier)
  );
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 1 : numerator / denominator;
}

const EMPTY_BASIS: Record<ImpactBasis, number> = { RESMI: 0, DILAPORKAN: 0, TURUNAN: 0, MODEL: 0, TIDAK_ADA: 0 };

export function runImpactAudit(golden: ImpactGoldenFile): ImpactAuditResult {
  const tallies = new Map<ImpactField, { tp: number; fp: number; fn: number }>();
  const bump = (field: ImpactField, key: "tp" | "fp" | "fn"): void => {
    const tally = tallies.get(field) ?? { tp: 0, fp: 0, fn: 0 };
    tally[key] += 1;
    tallies.set(field, tally);
  };
  const problems: string[] = [];
  const unitErrors: string[] = [];

  for (const item of golden.cases) {
    const got = extractImpact(item.text, { publishedAt: golden.publishedAt, hazard: item.hazard, sourceName: "Fixture" });
    const remaining = [...got];
    for (const expected of item.expected) {
      const index = remaining.findIndex((candidate) => matches(expected, candidate));
      if (index >= 0) {
        bump(expected.field, "tp");
        remaining.splice(index, 1);
      } else {
        bump(expected.field, "fn");
        problems.push(`${item.id} FN ${expected.field} ${expected.min}-${expected.max}`);
      }
    }
    for (const extra of remaining) {
      bump(extra.field, "fp");
      problems.push(`${item.id} FP ${extra.field} ${extra.min}-${extra.max}`);
      const clash = item.expected.find(
        (expected) => expected.min === extra.min && expected.max === extra.max && IMPACT_FIELD_UNIT[expected.field] !== IMPACT_FIELD_UNIT[extra.field]
      );
      if (clash) unitErrors.push(`${item.id} ${extra.field} <-> ${clash.field}`);
    }
    for (const entry of got) {
      if (entry.unit !== IMPACT_FIELD_UNIT[entry.field]) unitErrors.push(`${item.id} ${entry.field} satuan ${entry.unit}`);
    }
  }

  const perField: FieldAuditRow[] = [...tallies.entries()]
    .map(([field, tally]) => ({
      field,
      ...tally,
      precision: ratio(tally.tp, tally.tp + tally.fp),
      recall: ratio(tally.tp, tally.tp + tally.fn),
    }))
    .sort((a, b) => (a.field < b.field ? -1 : a.field > b.field ? 1 : 0));
  const total = perField.reduce((sum, row) => ({ tp: sum.tp + row.tp, fp: sum.fp + row.fp, fn: sum.fn + row.fn }), { tp: 0, fp: 0, fn: 0 });

  // Fusi per kasus (satu kasus = satu insiden berisi satu teks media): distribusi basis + contoh TURUNAN.
  const basis: Record<ImpactBasis, number> = { ...EMPTY_BASIS };
  const turunanSamples: TurunanSample[] = [];
  const modelFields: Record<string, number> = {};
  let unlabelledDerived = 0;
  const nowMs = Date.parse(golden.publishedAt) + 3_600_000;
  for (const item of golden.cases) {
    const assessment = buildImpactAssessment(
      [{ sourceId: item.id, sourceName: "Media (golden sintetis)", tier: "MEDIA", publishedAt: golden.publishedAt, text: item.text }],
      { incidentId: `golden-${item.id}`, hazard: item.hazard, nowMs, freshWindowHours: 72 }
    );
    const entries = Object.entries(assessment.fields) as Array<[ImpactField, NonNullable<(typeof assessment.fields)[ImpactField]>]>;
    if (entries.length === 0) basis.TIDAK_ADA += 1;
    for (const [field, value] of entries.sort(([a], [b]) => (a < b ? -1 : 1))) {
      basis[value.basis] += 1;
      if (value.basis === "MODEL") modelFields[field] = (modelFields[field] ?? 0) + 1;
      if ((value.basis === "TURUNAN" || value.basis === "MODEL") && !(value.assumption ?? "").trim()) unlabelledDerived += 1;
      if (value.basis === "TURUNAN" && turunanSamples.length < 8) {
        turunanSamples.push({
          caseId: item.id,
          field,
          min: value.min,
          max: value.max,
          assumption: value.assumption ?? "",
          derivedFrom: value.derivedFrom ?? [],
          uncertaintyDrivers: value.uncertaintyDrivers ?? [],
        });
      }
    }
  }

  // Enam kejadian utama: seluruh kalimat satu kelompok digabung sebagai sumber media terpisah, lalu difusikan.
  const events: EventAudit[] = [];
  // `utama-bnpb` memuat TIGA kabupaten berbeda (Padang Pariaman, Bima, Dompu): tiap kalimat adalah kejadian sendiri dan tidak boleh
  // difusikan menjadi satu insiden.
  const units: Array<{ group: string; members: ImpactGoldenCase[] }> = [];
  for (const group of [...new Set(golden.cases.filter((item) => item.group.startsWith("utama-")).map((item) => item.group))].sort()) {
    const members = golden.cases.filter((item) => item.group === group);
    if (group === "utama-bnpb") for (const item of members) units.push({ group: `${group} (${item.id})`, members: [item] });
    else units.push({ group, members });
  }
  for (const { group, members } of units) {
    const hazard = members[0]?.hazard ?? "banjir";
    const assessment = buildImpactAssessment(
      members.map((item) => ({ sourceId: item.id, sourceName: "Media (golden sintetis)", tier: "MEDIA" as const, publishedAt: golden.publishedAt, text: item.text })),
      { incidentId: `golden-${group}`, hazard, nowMs, freshWindowHours: 72 }
    );
    const fields = (Object.entries(assessment.fields) as Array<[ImpactField, NonNullable<(typeof assessment.fields)[ImpactField]>]>)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([field, value]) => `${field} ${value.min === value.max ? value.min : `${value.min}-${value.max}`} ${IMPACT_FIELD_UNIT[field]} (${value.basis})`);
    events.push({ group, cases: members.length, headlineLabel: assessment.headline.label, headlineBasis: assessment.headline.basis, fields });
  }

  return {
    cases: golden.cases.length,
    perField,
    overall: { ...total, precision: ratio(total.tp, total.tp + total.fp), recall: ratio(total.tp, total.tp + total.fn) },
    unitErrors,
    problems,
    basis,
    modelFields,
    unlabelledDerived,
    turunanSamples,
    events,
    calibrationNote: CALIBRATION_NOTE,
  };
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1).replace(".", ",")}%`;
}

/** Laporan Markdown untuk `docs/AUDIT-DAMPAK.md` (tanpa cap waktu agar identik antar-putaran). */
export function formatImpactAuditMarkdown(result: ImpactAuditResult): string {
  const lines: string[] = [];
  lines.push("# AUDIT-DAMPAK — Ekstraksi & penilaian angka dampak (Track G / N25)");
  lines.push("");
  lines.push("> Dihasilkan `npm.cmd run audit:impact` dari `data/fixtures/impact-golden.json` (golden set SINTETIS: kalimat ditulis ulang, tanpa nama orang). Deterministik: tanpa jaringan dan tanpa jam sistem. Golden set ini ikut dipakai menyusun ekstraktor (ukuran DALAM-SAMPEL): 100% di sini adalah bukti bahwa pola yang ditulis berfungsi, BUKAN perkiraan presisi/recall pada berita nyata (luar-sampel lebih rendah dan belum diukur karena tidak ada korpus berlabel nyata di repositori).");
  lines.push("");
  lines.push(`Kalimat berlabel: ${result.cases}. Kesalahan satuan: ${result.unitErrors.length}.`);
  lines.push("");
  lines.push("## Presisi dan recall");
  lines.push("");
  lines.push(`Keseluruhan: Presisi ${pct(result.overall.precision)} (TP ${result.overall.tp}, FP ${result.overall.fp}), recall ${pct(result.overall.recall)} (FN ${result.overall.fn}). Ambang tes: presisi >= 95%, recall >= 80% per bidang dan keseluruhan.`);
  lines.push("");
  lines.push("| Bidang | TP | FP | FN | Presisi | Recall |");
  lines.push("|---|---:|---:|---:|---:|---:|");
  for (const row of result.perField) lines.push(`| ${row.field} | ${row.tp} | ${row.fp} | ${row.fn} | ${pct(row.precision)} | ${pct(row.recall)} |`);
  lines.push("");
  if (result.problems.length > 0) {
    lines.push("Daftar selisih (jujur, apa adanya):");
    lines.push("");
    for (const problem of result.problems) lines.push(`- ${problem}`);
    lines.push("");
  } else {
    lines.push("Tidak ada selisih (FP/FN) pada golden set.");
    lines.push("");
  }
  lines.push("## Kesalahan satuan");
  lines.push("");
  if (result.unitErrors.length === 0) {
    lines.push("Kesalahan satuan: 0 — rumah/KK/jiwa tidak pernah menjadi cm (dan sebaliknya); satuan setiap bidang selalu sesuai `IMPACT_FIELD_UNIT`.");
  } else {
    lines.push(`Kesalahan satuan: ${result.unitErrors.length}`);
    for (const error of result.unitErrors) lines.push(`- ${error}`);
  }
  lines.push("");
  lines.push("## Distribusi basis");
  lines.push("");
  lines.push("Distribusi basis bidang hasil fusi (satu kalimat golden = satu insiden berisi satu sumber media):");
  lines.push("");
  lines.push("| Basis | Jumlah bidang |");
  lines.push("|---|---:|");
  for (const key of ["RESMI", "DILAPORKAN", "TURUNAN", "MODEL", "TIDAK_ADA"] as const) {
    lines.push(`| ${key} | ${result.basis[key]} |`);
  }
  lines.push("");
  const modelList = Object.entries(result.modelFields).map(([field, count]) => `${field} (${count})`).join(", ");
  lines.push(`\`RESMI\` = ${result.basis.RESMI} dari teks media: angka resmi hanya dari impor manusia berwenang (N25-10) atau umpan terstruktur otoritas. \`MODEL\` = ${result.basis.MODEL}${modelList ? ` (${modelList}: laju pengungsian model berlabel asumsi, bukan angka dilaporkan)` : ""}. TURUNAN/MODEL tanpa label asumsi: ${result.unlabelledDerived}. \`TIDAK_ADA\` menghitung kalimat tanpa angka dampak (ditampilkan "Belum ada angka dampak", bukan 0).`);
  lines.push("");
  lines.push("## Contoh nilai TURUNAN (selalu berlabel, berupa rentang)");
  lines.push("");
  lines.push(result.calibrationNote);
  lines.push("");
  if (result.turunanSamples.length === 0) lines.push("Tidak ada nilai TURUNAN pada golden set.");
  for (const sample of result.turunanSamples) {
    lines.push(`- **${sample.caseId} · ${sample.field}**: ${sample.min}–${sample.max} (TURUNAN). Aturan/asumsi: ${sample.assumption}. Diturunkan dari: ${sample.derivedFrom.join(", ")}.${sample.uncertaintyDrivers.length > 0 ? ` Data yang paling menurunkan ketidakpastian: ${sample.uncertaintyDrivers.join("; ")}.` : ""}`);
  }
  lines.push("");
  lines.push("## Enam kejadian prompt (kelompok utama golden)");
  lines.push("");
  lines.push("Tiga kejadian pertama difusikan dari beberapa kalimat/sumber; tiga kabupaten pada tabel BNPB dinilai sendiri-sendiri (insiden berbeda tidak boleh digabung).");
  lines.push("");
  lines.push("| Kelompok | Kalimat | Headline | Basis | Bidang hasil fusi |");
  lines.push("|---|---:|---|---|---|");
  for (const event of result.events) {
    lines.push(`| ${event.group} | ${event.cases} | ${event.headlineLabel} | ${event.headlineBasis} | ${event.fields.join("; ") || "-"} |`);
  }
  lines.push("");
  lines.push("Kelompok `utama-*` memuat kejadian Jakarta Selatan, Kab. Tangerang, Kab. Trenggalek, dan tabel BNPB (Padang Pariaman, Bima, Dompu). Penilaian di atas adalah INTERNAL MDMC (usulan), bukan Status Resmi.");
  lines.push("");
  lines.push("Catatan: audit memberi semua kalimat waktu terbit yang sama, sehingga \"sekarang\" dan \"puncak\" tidak dapat dibedakan di sini (nilai Jakarta Selatan 32 RT adalah salah satu angka dalam kelompok itu). Urutan waktu, puncak, dan koreksi diuji pada tes N25-5 dan N25-7.");
  lines.push("");
  return lines.join("\n");
}
