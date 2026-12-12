import React from "react";
import { TourEntry } from "@/components/tour/TourEntry";
import { TOUR_JUDUL_UTAMA } from "@/lib/tour/index";
import { loadOpenerDots } from "@/lib/tour/openerDots";

export const metadata = {
  title: `Tur 20 Bab — "${TOUR_JUDUL_UTAMA}" | MDIS`,
};

/** `/tur` — Pembuka Sinematik (N19-2). Awan titik dihitung server dari paket wilayah. */
export default function TurPage() {
  const { dots } = loadOpenerDots();
  return <TourEntry kind="opener" dots={dots} />;
}
