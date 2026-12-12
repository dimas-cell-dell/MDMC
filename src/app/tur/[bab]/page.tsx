import React from "react";
import { redirect } from "next/navigation";
import { TourEntry } from "@/components/tour/TourEntry";
import { TOUR_JUDUL_UTAMA, TOUR_TOTAL_BAB } from "@/lib/tour/index";

export const metadata = {
  title: `Tur 20 Bab — "${TOUR_JUDUL_UTAMA}" | MDIS`,
};

type SearchParamsInput = Record<string, string | string[] | undefined>;

/** Mempertahankan query asal saat mengalihkan bab tak valid ke `/tur`. */
function queryString(searchParams: SearchParamsInput): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value) && value[0] !== undefined) params.set(key, value[0]);
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

/**
 * `/tur/<n>` — Poster Bab Dingin (N19-2): nomor + jam, judul, narasi, kartu modul, dan tombol
 * `Putar bab n`. `ringkasan`/`summary` → layar Ringkasan. Bab di luar 1–20 → alihkan ke `/tur`.
 */
export default async function TurBabPage(props: {
  params: Promise<{ bab: string }>;
  searchParams: Promise<SearchParamsInput>;
}) {
  const { bab: raw } = await props.params;
  const lower = raw.trim().toLowerCase();

  if (lower === "ringkasan" || lower === "summary") {
    return <TourEntry kind="summary" />;
  }

  const parsed = Number.parseInt(lower, 10);
  if (
    Number.isNaN(parsed) ||
    parsed < 1 ||
    parsed > TOUR_TOTAL_BAB ||
    String(parsed) !== lower
  ) {
    redirect(`/tur${queryString(await props.searchParams)}`);
  }

  return <TourEntry kind="chapter" bab={parsed} />;
}
