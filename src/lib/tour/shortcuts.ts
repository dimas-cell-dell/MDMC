/**
 * Pintasan keyboard pemutar Tur 20 Bab (N19-3, G5) — murni, tanpa React.
 *
 * Peta pintasan:
 *   Spasi putar/jeda · ←/→ bab sebelum/berikut · L laci bab · P presenter · F layar penuh ·
 *   B layar hitam · R ulang bab · V suara · C teks · M tampilan ponsel · Esc tutup.
 *
 * Aturan keselamatan (G5): tidak aktif di input/textarea/select/elemen yang dapat disunting,
 * tidak aktif di dalam panggung (bingkai modul), tidak pernah bereaksi pada Ctrl/Alt/Meta
 * (mis. Ctrl+R tetap memuat ulang halaman), Spasi pada tombol/tautan/radio memicu kontrol itu
 * sendiri, panah di dalam radiogroup/slider/tab dibiarkan untuk widget tersebut, dan saat laci
 * atau dialog terbuka hanya Esc (dan L untuk laci) yang berlaku.
 */

export type TourShortcutAction =
  | "togglePlay"
  | "prev"
  | "next"
  | "toggleDrawer"
  | "presenter"
  | "fullscreen"
  | "blackout"
  | "replay"
  | "voice"
  | "captions"
  | "mobileSplit"
  | "escape";

/** Ringkasan elemen target peristiwa keyboard (dapat diuji tanpa DOM). */
export interface ShortcutTarget {
  readonly tag: string;
  readonly editable: boolean;
  readonly role: string | null;
  readonly inStage: boolean;
  readonly inRadioGroup: boolean;
  readonly inDialog: boolean;
}

export interface ShortcutInput {
  readonly key: string;
  readonly code?: string;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly target: ShortcutTarget | null;
  /** Laci bab (dialog modal) sedang terbuka. */
  readonly drawerOpen: boolean;
}

const EDITABLE_TAGS: ReadonlySet<string> = new Set(["input", "textarea", "select"]);
/** Elemen yang memakai Spasi untuk dirinya sendiri. */
const SPACE_OWNER_TAGS: ReadonlySet<string> = new Set(["button", "a", "summary", "select"]);
const SPACE_OWNER_ROLES: ReadonlySet<string> = new Set([
  "button",
  "radio",
  "checkbox",
  "switch",
  "tab",
  "menuitem",
  "menuitemradio",
  "menuitemcheckbox",
  "link",
  "option",
]);
/** Widget yang memakai panah untuk dirinya sendiri. */
const ARROW_OWNER_ROLES: ReadonlySet<string> = new Set([
  "radio",
  "slider",
  "tab",
  "tablist",
  "listbox",
  "option",
  "menu",
  "menuitem",
  "spinbutton",
  "scrollbar",
]);

const LETTER_ACTIONS: Readonly<Record<string, TourShortcutAction>> = {
  l: "toggleDrawer",
  p: "presenter",
  f: "fullscreen",
  b: "blackout",
  r: "replay",
  v: "voice",
  c: "captions",
  m: "mobileSplit",
};

/** Mengembalikan aksi pemutar untuk satu peristiwa keyboard, atau `null` bila tidak boleh dibajak. */
export function resolveTourShortcut(input: ShortcutInput): TourShortcutAction | null {
  if (input.ctrlKey || input.altKey || input.metaKey) return null;

  const target = input.target;
  if (target) {
    if (target.editable || EDITABLE_TAGS.has(target.tag)) return null;
    if (target.inStage) return null;
  }

  const isSpace = input.key === " " || input.code === "Space";
  const lower = input.key.length === 1 ? input.key.toLowerCase() : input.key;

  // Laci bab atau dialog lain terbuka: hanya Esc (dan L untuk menutup laci) yang berlaku.
  if (input.drawerOpen || target?.inDialog) {
    if (input.key === "Escape") return "escape";
    if (input.drawerOpen && lower === "l") return "toggleDrawer";
    return null;
  }

  if (input.key === "Escape") return "escape";

  if (isSpace) {
    if (target) {
      if (SPACE_OWNER_TAGS.has(target.tag)) return null;
      if (target.role !== null && SPACE_OWNER_ROLES.has(target.role)) return null;
    }
    return "togglePlay";
  }

  if (input.key === "ArrowLeft" || input.key === "ArrowRight") {
    if (target) {
      if (target.inRadioGroup) return null;
      if (target.role !== null && ARROW_OWNER_ROLES.has(target.role)) return null;
    }
    return input.key === "ArrowLeft" ? "prev" : "next";
  }

  return LETTER_ACTIONS[lower] ?? null;
}

/** Meringkas elemen DOM menjadi `ShortcutTarget` (null bila tidak ada elemen). */
export function describeShortcutTarget(element: Element | null): ShortcutTarget | null {
  if (!element) return null;
  return {
    tag: element.tagName.toLowerCase(),
    editable: (element as HTMLElement).isContentEditable === true,
    role: element.getAttribute("role"),
    inStage: element.closest("[data-tour-stage]") !== null,
    inRadioGroup: element.closest('[role="radiogroup"]') !== null,
    inDialog: element.closest('[role="dialog"]') !== null,
  };
}
