/**
 * N25-6 - pembaca CSV minimal (kutip ganda, CRLF, BOM, pemisah koma atau titik-koma hasil ekspor Excel Indonesia).
 * Murni (tanpa fs). Dipakai pemuat data paparan dan pembaca ekspor DIBI.
 */

export function parseCsvText(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const semicolons = (firstLine.match(/;/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  const delimiter = semicolons > commas ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i += 1;
      row.push(cell);
      cell = "";
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  return rows;
}

export function normalizeHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Angka dari sel: "" => null; "1.234" (pemisah ribuan) => 1234; "12,5" => 12.5; selain itu `undefined` (tidak valid). */
export function parseCsvNumber(raw: string | undefined): number | null | undefined {
  const value = (raw ?? "").trim();
  if (value === "" || value === "-") return null;
  const thousands = /^\d{1,3}(\.\d{3})+$/.test(value) ? value.replace(/\./g, "") : value;
  const normalized = thousands.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return undefined;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
}
