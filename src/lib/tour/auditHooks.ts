/**
 * Inti murni audit kait tur (G21, N19-1).
 *
 * Memeriksa bahwa setiap selector pada skrip DSL bab tur (`focus`, `click`, `type`, `ask`,
 * `scroll`, `await`, dan cadangan `fb`) benar-benar dideklarasikan pada kode halaman modul
 * (`data-testid` / `data-tour`). Hanya selector atribut tunggal yang dapat diaudit;
 * selector majemuk dilaporkan sebagai "tak dapat diaudit".
 *
 * Berkas ini tidak membaca disk: skrip `scripts/audit-tour-hooks.ts` yang memasok
 * isi berkas sumber, sehingga mudah diuji.
 */
import type { TourChapterConfig } from "./chapters";

export type TourSelectorKind = "spotlight" | "click" | "scroll";

export interface TourSelectorRef {
  bab: number;
  stepIndex: number;
  kind: TourSelectorKind;
  selector: string;
}

export type HookAttr = "data-testid" | "data-tour";

export interface ParsedHookSelector {
  attr: HookAttr;
  value: string;
}

export interface DeclaredHooks {
  testid: Set<string>;
  tour: Set<string>;
  /** Awalan statis dari templat dinamis, mis. `data-testid={`tab-${id}`}` → `tab-`. */
  testidPrefixes: string[];
  tourPrefixes: string[];
}

export interface MissingHook extends TourSelectorRef {
  attr: HookAttr;
  value: string;
}

export interface HookAuditResult {
  total: number;
  auditable: number;
  found: number;
  missing: MissingHook[];
  unauditable: TourSelectorRef[];
}

const HOOK_SELECTOR_RE = /^\[(data-testid|data-tour)\s*=\s*(?:"([^"]+)"|'([^']+)')\]$/;

/** `[data-testid="x"]` → `{ attr, value }`; selector lain → `null`. */
export function parseHookSelector(selector: string): ParsedHookSelector | null {
  const m = HOOK_SELECTOR_RE.exec(selector.trim());
  if (!m) return null;
  const value = m[2] ?? m[3];
  if (!value) return null;
  return { attr: m[1] as HookAttr, value };
}

/**
 * Menelusuri seluruh op skrip DSL bab (N19-4) dan mengumpulkan selector yang dipakainya,
 * termasuk selector cadangan `fb`. `stepIndex` = indeks halaman (hitungan `navigate`).
 * Pengelompokan `kind`: `focus` → spotlight; `click`/`type`/`ask` (+ tombol kirim) → click;
 * `scroll`/`await` → scroll (penempatan/penantian elemen).
 */
export function collectChapterSelectors(chapters: readonly TourChapterConfig[]): TourSelectorRef[] {
  const refs: TourSelectorRef[] = [];
  for (const chapter of chapters) {
    let stepIndex = -1;
    const push = (kind: TourSelectorKind, selector: string | undefined): void => {
      if (selector === undefined) return;
      refs.push({ bab: chapter.bab, stepIndex: Math.max(0, stepIndex), kind, selector });
    };
    for (const op of chapter.script) {
      switch (op.op) {
        case "navigate":
          stepIndex += 1;
          break;
        case "focus":
          push("spotlight", op.sel);
          push("spotlight", op.fb);
          break;
        case "click":
        case "type":
          push("click", op.sel);
          push("click", op.fb);
          break;
        case "ask":
          push("click", op.sel);
          push("click", op.fb);
          push("click", op.submit);
          break;
        case "scroll":
        case "await":
          push("scroll", op.sel);
          push("scroll", op.fb);
          break;
        default:
          break;
      }
    }
  }
  return refs;
}

/** Kait dari atribut `testId`/`testid` (prop komponen) dihitung sama dengan `data-testid`. */
const TESTID_ATTR = String.raw`(?:data-testid|testId|testid|dataTestId)`;
const TOUR_ATTR = String.raw`data-tour`;

function addLiteralsFromExpression(expr: string, target: Set<string>): void {
  for (const m of expr.matchAll(/"([^"\n]+)"|'([^'\n]+)'/g)) {
    const v = m[1] ?? m[2];
    if (v) target.add(v);
  }
}

function collectFor(
  source: string,
  attrPattern: string,
  exact: Set<string>,
  prefixes: string[]
): void {
  // 1) Literal string langsung: attr="x" atau attr='x'.
  for (const m of source.matchAll(new RegExp(`${attrPattern}\\s*=\\s*(?:"([^"\\n]+)"|'([^'\\n]+)')`, "g"))) {
    const v = m[1] ?? m[2];
    if (v) exact.add(v);
  }
  // 2) Templat: attr={`awalan-${x}`} → awalan statis (atau nilai tetap bila tanpa ${}).
  for (const m of source.matchAll(new RegExp(`${attrPattern}\\s*=\\s*\\{\\s*\`([^\`]*)\`\\s*\\}`, "g"))) {
    const body = m[1] ?? "";
    const cut = body.indexOf("${");
    if (cut < 0) {
      if (body) exact.add(body);
    } else {
      const prefix = body.slice(0, cut);
      if (prefix && !prefixes.includes(prefix)) prefixes.push(prefix);
    }
  }
  // 3) Ekspresi tanpa templat: attr={cond ? "a" : "b"} → semua literal string di dalamnya.
  for (const m of source.matchAll(new RegExp(`${attrPattern}\\s*=\\s*\\{([^{}\`]*)\\}`, "g"))) {
    addLiteralsFromExpression(m[1] ?? "", exact);
  }
}

/** Mengumpulkan kait yang dideklarasikan pada satu berkas sumber. */
export function collectDeclaredHooks(source: string): DeclaredHooks {
  const hooks: DeclaredHooks = {
    testid: new Set<string>(),
    tour: new Set<string>(),
    testidPrefixes: [],
    tourPrefixes: [],
  };
  collectFor(source, TESTID_ATTR, hooks.testid, hooks.testidPrefixes);
  collectFor(source, TOUR_ATTR, hooks.tour, hooks.tourPrefixes);
  return hooks;
}

/** Mengaudit selector DSL terhadap kumpulan isi berkas sumber halaman modul. */
export function auditTourHooks(
  refs: readonly TourSelectorRef[],
  sources: readonly string[]
): HookAuditResult {
  const merged: DeclaredHooks = {
    testid: new Set<string>(),
    tour: new Set<string>(),
    testidPrefixes: [],
    tourPrefixes: [],
  };
  for (const source of sources) {
    const h = collectDeclaredHooks(source);
    h.testid.forEach((v) => merged.testid.add(v));
    h.tour.forEach((v) => merged.tour.add(v));
    for (const p of h.testidPrefixes) if (!merged.testidPrefixes.includes(p)) merged.testidPrefixes.push(p);
    for (const p of h.tourPrefixes) if (!merged.tourPrefixes.includes(p)) merged.tourPrefixes.push(p);
  }

  const missing: MissingHook[] = [];
  const unauditable: TourSelectorRef[] = [];
  let auditable = 0;
  let found = 0;

  for (const ref of refs) {
    const parsed = parseHookSelector(ref.selector);
    if (!parsed) {
      unauditable.push(ref);
      continue;
    }
    auditable += 1;
    const exact = parsed.attr === "data-testid" ? merged.testid : merged.tour;
    const prefixes = parsed.attr === "data-testid" ? merged.testidPrefixes : merged.tourPrefixes;
    const present = exact.has(parsed.value) || prefixes.some((p) => parsed.value.startsWith(p));
    if (present) found += 1;
    else missing.push({ ...ref, attr: parsed.attr, value: parsed.value });
  }

  return { total: refs.length, auditable, found, missing, unauditable };
}
