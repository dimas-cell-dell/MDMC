/**
 * Tata letak pemutar Tur 20 Bab yang responsif (N19-3, G4) — murni, tanpa React/DOM.
 *
 * Tiga tata letak dipilih dari lebar jendela:
 *  - `desktop` ≥ 1024: panggung ±62% di kanan, narasi ±38% di kiri;
 *  - `tablet` 640–1023: kepingan narasi di atas panggung + `<details>` "Yang terjadi";
 *  - `phone` ≤ 639: panggung penuh di atas bottom sheet 3 posisi (`peek`/`half`/`full`).
 *
 * Bottom sheet hanya bergerak lewat `transform: translateY` (aturan G22: hanya
 * `transform`/`opacity` yang dianimasikan); modul ini menghitung pergeseran piksel dan
 * posisi tujuan setelah seretan, sedangkan komponen hanya menempelkan hasilnya.
 */

export type TourLayout = "phone" | "tablet" | "desktop";
export type SheetSnap = "peek" | "half" | "full";

/** Lebar terbesar yang masih dianggap ponsel (Tailwind `sm` mulai 640 px). */
export const TOUR_PHONE_MAX_WIDTH = 639;
/** Lebar terbesar yang masih dianggap tablet (Tailwind `lg` mulai 1024 px). */
export const TOUR_TABLET_MAX_WIDTH = 1023;

/** Tinggi sheet pada posisi `peek`: n/20 · jam · judul satu baris · ⏯ · ⏭ (±120 px). */
export const SHEET_PEEK_PX = 120;
/** Selisih minimum antara `half` dan `peek` agar isi `half` tetap terbaca di layar pendek. */
export const SHEET_HALF_MIN_ABOVE_PEEK_PX = 96;
/** Kecepatan (px/ms) minimum agar sentakan memindahkan satu posisi tanpa menunggu jarak. */
export const SHEET_FLICK_VELOCITY = 0.6;
/** Pergeseran (px) di atas ini dianggap seretan; di bawahnya tetap klik biasa. */
export const SHEET_DRAG_THRESHOLD_PX = 6;

const SNAP_ORDER: readonly SheetSnap[] = ["peek", "half", "full"];

/** Lebar tidak valid (NaN, ≤ 0, tak hingga) jatuh ke `desktop` agar SSR/uji tidak pecah. */
export function tourLayoutForWidth(width: number): TourLayout {
  if (!Number.isFinite(width) || width <= 0) return "desktop";
  if (width < TOUR_PHONE_MAX_WIDTH + 1) return "phone";
  if (width < TOUR_TABLET_MAX_WIDTH + 1) return "tablet";
  return "desktop";
}

export interface SheetGeometry {
  /** Tinggi sheet saat terbuka penuh (= tinggi area di bawah bilah atas). */
  readonly fullHeight: number;
  /** Tinggi sheet pada `half` (±50 dvh, dijepit agar tidak lebih kecil dari peek + 96 px). */
  readonly halfHeight: number;
  /** Tinggi sheet pada `peek`. */
  readonly peekHeight: number;
}

function sane(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * @param viewportHeight tinggi jendela (untuk `half` ≈ 50 dvh)
 * @param areaHeight tinggi area tempat sheet menempel (batas atas `full`)
 */
export function sheetGeometry(viewportHeight: number, areaHeight: number): SheetGeometry {
  const fullHeight = Math.round(sane(areaHeight));
  const peekHeight = Math.min(SHEET_PEEK_PX, fullHeight);
  const halfWanted = Math.max(
    SHEET_PEEK_PX + SHEET_HALF_MIN_ABOVE_PEEK_PX,
    Math.round(sane(viewportHeight) * 0.5)
  );
  const halfHeight = Math.min(fullHeight, halfWanted);
  return { fullHeight, halfHeight, peekHeight };
}

/** Pergeseran `translateY` (px) sheet dari posisi `full` untuk setiap posisi. */
export function sheetOffsetFor(snap: SheetSnap, geometry: SheetGeometry): number {
  switch (snap) {
    case "full":
      return 0;
    case "half":
      return Math.max(0, geometry.fullHeight - geometry.halfHeight);
    case "peek":
      return Math.max(0, geometry.fullHeight - geometry.peekHeight);
  }
}

export interface SnapAfterDragInput {
  /** Posisi saat seretan dimulai. */
  readonly snap: SheetSnap;
  /** Pergeseran vertikal penunjuk sejak awal seretan (negatif = ke atas). */
  readonly dragY: number;
  /** Kecepatan vertikal saat dilepas, px/ms (negatif = ke atas). */
  readonly velocityY: number;
  readonly geometry: SheetGeometry;
}

/**
 * Posisi tujuan setelah seretan dilepas: sentakan cepat memindahkan tepat satu posisi
 * menurut arah (dijepit di ujung), selain itu memilih posisi terdekat dari posisi akhir.
 */
export function snapAfterDrag({ snap, dragY, velocityY, geometry }: SnapAfterDragInput): SheetSnap {
  const index = SNAP_ORDER.indexOf(snap);
  if (Number.isFinite(velocityY) && Math.abs(velocityY) >= SHEET_FLICK_VELOCITY) {
    const step = velocityY < 0 ? 1 : -1; // ke atas = naik satu posisi
    const target = Math.min(SNAP_ORDER.length - 1, Math.max(0, index + step));
    return SNAP_ORDER[target]!;
  }
  const maxOffset = sheetOffsetFor("peek", geometry);
  const raw = sheetOffsetFor(snap, geometry) + (Number.isFinite(dragY) ? dragY : 0);
  const offset = Math.min(maxOffset, Math.max(0, raw));
  let best: SheetSnap = snap;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of SNAP_ORDER) {
    const distance = Math.abs(sheetOffsetFor(candidate, geometry) - offset);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

/** Saat memutar sheet tetap `peek` agar panggung penuh; saat jeda naik ke `half`. */
export function defaultSnapForPlaying(playing: boolean): SheetSnap {
  return playing ? "peek" : "half";
}

/** Esc selalu menurunkan sheet ke `peek`. */
export function snapAfterEscape(_snap: SheetSnap): SheetSnap {
  return "peek";
}

/** Tombol pegangan (alternatif seret untuk papan ketik/pembaca layar): peek → half → full → peek. */
export function nextSnapOnHandleClick(snap: SheetSnap): SheetSnap {
  const index = SNAP_ORDER.indexOf(snap);
  return SNAP_ORDER[(index + 1) % SNAP_ORDER.length]!;
}

export interface PointerSample {
  /** Cap waktu (ms) — dari `PointerEvent.timeStamp`. */
  readonly t: number;
  /** Koordinat Y (px). */
  readonly y: number;
}

/**
 * Kecepatan vertikal (px/ms) dari sampel di dalam `windowMs` terakhir. Mengembalikan 0 bila
 * kurang dari dua sampel atau selang waktunya nol (tanpa pembagian nol/NaN).
 */
export function pointerVelocity(samples: readonly PointerSample[], windowMs = 100): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1]!;
  let first = last;
  for (let i = samples.length - 1; i >= 0; i -= 1) {
    const sample = samples[i]!;
    if (last.t - sample.t > windowMs) break;
    first = sample;
  }
  const dt = last.t - first.t;
  if (!(dt > 0)) return 0;
  return (last.y - first.y) / dt;
}

/** Pergeseran di atas ambang dihitung seretan; sisanya diperlakukan sebagai klik. */
export function isSheetDrag(deltaY: number): boolean {
  return Math.abs(deltaY) > SHEET_DRAG_THRESHOLD_PX;
}
