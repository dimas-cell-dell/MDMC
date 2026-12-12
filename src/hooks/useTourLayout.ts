"use client";

import { useEffect, useState } from "react";
import {
  TOUR_PHONE_MAX_WIDTH,
  TOUR_TABLET_MAX_WIDTH,
  tourLayoutForWidth,
  type TourLayout,
} from "@/lib/tour/layout";

/** Selisih 0,02 px agar rentang media sama persis dengan breakpoint Tailwind `sm`/`lg` (≥ 640/1024). */
const PHONE_QUERY = `(max-width: ${TOUR_PHONE_MAX_WIDTH + 0.98}px)`;
const TABLET_QUERY = `(max-width: ${TOUR_TABLET_MAX_WIDTH + 0.98}px)`;

function readLayout(): TourLayout {
  if (typeof window === "undefined") return "desktop";
  if (typeof window.matchMedia === "function") {
    if (window.matchMedia(PHONE_QUERY).matches) return "phone";
    if (window.matchMedia(TABLET_QUERY).matches) return "tablet";
    return "desktop";
  }
  return tourLayoutForWidth(window.innerWidth);
}

/**
 * Tata letak pemutar menurut lebar jendela (N19-3, G4): `phone` ≤ 639, `tablet` 640–1023,
 * `desktop` ≥ 1024. Memakai `matchMedia` (dua pendengar `change`, tidak ada `resize` per-piksel).
 * Pendengar ini milik tata letak, bukan pemutaran — tetap terpasang saat tur dijeda.
 */
export function useTourLayout(): TourLayout {
  const [layout, setLayout] = useState<TourLayout>(readLayout);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const phone = window.matchMedia(PHONE_QUERY);
    const tablet = window.matchMedia(TABLET_QUERY);
    const update = () => setLayout(readLayout());
    update();
    phone.addEventListener("change", update);
    tablet.addEventListener("change", update);
    return () => {
      phone.removeEventListener("change", update);
      tablet.removeEventListener("change", update);
    };
  }, []);

  return layout;
}
