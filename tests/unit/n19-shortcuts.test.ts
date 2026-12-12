import { describe, expect, it } from "vitest";
import {
  describeShortcutTarget,
  resolveTourShortcut,
  type ShortcutInput,
  type ShortcutTarget,
} from "@/lib/tour/shortcuts";

const BODY: ShortcutTarget = {
  tag: "body",
  editable: false,
  role: null,
  inStage: false,
  inRadioGroup: false,
  inDialog: false,
};

function key(
  keyName: string,
  over: Partial<Omit<ShortcutInput, "key">> = {}
): ShortcutInput {
  return {
    key: keyName,
    code: keyName === " " ? "Space" : "",
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    target: BODY,
    drawerOpen: false,
    ...over,
  };
}

const onTag = (tag: string, role: string | null = null): ShortcutTarget => ({
  ...BODY,
  tag,
  role,
});

describe("N19-3 · pintasan keyboard pemutar (G5)", () => {
  it("memetakan pintasan dasar saat fokus di badan halaman", () => {
    expect(resolveTourShortcut(key(" "))).toBe("togglePlay");
    expect(resolveTourShortcut(key("ArrowLeft"))).toBe("prev");
    expect(resolveTourShortcut(key("ArrowRight"))).toBe("next");
    expect(resolveTourShortcut(key("l"))).toBe("toggleDrawer");
    expect(resolveTourShortcut(key("L"))).toBe("toggleDrawer");
    expect(resolveTourShortcut(key("p"))).toBe("presenter");
    expect(resolveTourShortcut(key("f"))).toBe("fullscreen");
    expect(resolveTourShortcut(key("b"))).toBe("blackout");
    expect(resolveTourShortcut(key("r"))).toBe("replay");
    expect(resolveTourShortcut(key("v"))).toBe("voice");
    expect(resolveTourShortcut(key("c"))).toBe("captions");
    expect(resolveTourShortcut(key("m"))).toBe("mobileSplit");
    expect(resolveTourShortcut(key("Escape"))).toBe("escape");
  });

  it("tombol lain (Enter, Tab, huruf tak dikenal) tidak dibajak", () => {
    for (const nama of ["Enter", "Tab", "x", "1", "ArrowUp", "ArrowDown", "Home", "End"]) {
      expect(resolveTourShortcut(key(nama)), nama).toBeNull();
    }
  });

  it("Ctrl/Alt/Meta tidak pernah memicu pintasan (mis. Ctrl+R memuat ulang, bukan mengulang bab)", () => {
    for (const mod of ["ctrlKey", "altKey", "metaKey"] as const) {
      for (const nama of ["r", "l", "p", "f", "b", "ArrowLeft", "ArrowRight", " ", "Escape"]) {
        expect(resolveTourShortcut(key(nama, { [mod]: true })), `${mod}+${nama}`).toBeNull();
      }
    }
  });

  it("diabaikan di input/textarea/select dan elemen yang dapat disunting", () => {
    for (const tag of ["input", "textarea", "select"]) {
      for (const nama of [" ", "ArrowLeft", "l", "Escape"]) {
        expect(resolveTourShortcut(key(nama, { target: onTag(tag) })), `${tag}:${nama}`).toBeNull();
      }
    }
    expect(
      resolveTourShortcut(key("l", { target: { ...BODY, tag: "div", editable: true } }))
    ).toBeNull();
  });

  it("diabaikan di dalam panggung (bingkai modul)", () => {
    expect(
      resolveTourShortcut(key(" ", { target: { ...BODY, tag: "div", inStage: true } }))
    ).toBeNull();
    expect(
      resolveTourShortcut(key("ArrowRight", { target: { ...BODY, tag: "button", inStage: true } }))
    ).toBeNull();
  });

  it("Spasi pada kontrol interaktif memicu kontrol itu sendiri, bukan putar/jeda", () => {
    for (const tag of ["button", "a", "summary", "select"]) {
      expect(resolveTourShortcut(key(" ", { target: onTag(tag) })), tag).toBeNull();
    }
    for (const role of ["button", "radio", "checkbox", "switch", "tab", "menuitem", "link"]) {
      expect(resolveTourShortcut(key(" ", { target: onTag("div", role) })), role).toBeNull();
    }
    // Tetapi panah tetap berpindah bab ketika fokus di tombol biasa.
    expect(resolveTourShortcut(key("ArrowRight", { target: onTag("button") }))).toBe("next");
  });

  it("panah di dalam radiogroup/slider/tablist dibiarkan untuk widget itu", () => {
    expect(
      resolveTourShortcut(
        key("ArrowRight", { target: { ...onTag("button", "radio"), inRadioGroup: true } })
      )
    ).toBeNull();
    expect(resolveTourShortcut(key("ArrowLeft", { target: onTag("div", "slider") }))).toBeNull();
    expect(resolveTourShortcut(key("ArrowLeft", { target: onTag("div", "tab") }))).toBeNull();
  });

  it("saat laci/dialog terbuka hanya Esc dan L yang berlaku", () => {
    expect(resolveTourShortcut(key("Escape", { drawerOpen: true }))).toBe("escape");
    expect(resolveTourShortcut(key("l", { drawerOpen: true }))).toBe("toggleDrawer");
    for (const nama of [" ", "ArrowLeft", "ArrowRight", "p", "f", "b", "r", "v", "c", "m"]) {
      expect(resolveTourShortcut(key(nama, { drawerOpen: true })), nama).toBeNull();
    }
  });

  it("describeShortcutTarget meringkas elemen DOM (tanpa DOM sungguhan)", () => {
    expect(describeShortcutTarget(null)).toBeNull();
    const palsu = (
      tagName: string,
      attrs: Record<string, string>,
      closest: Record<string, boolean>,
      editable = false
    ) =>
      ({
        tagName,
        isContentEditable: editable,
        getAttribute: (name: string) => attrs[name] ?? null,
        closest: (selector: string) => (closest[selector] ? ({} as Element) : null),
      }) as unknown as Element;

    expect(describeShortcutTarget(palsu("BUTTON", { role: "radio" }, { '[role="radiogroup"]': true }))).toEqual({
      tag: "button",
      editable: false,
      role: "radio",
      inStage: false,
      inRadioGroup: true,
      inDialog: false,
    });
    expect(
      describeShortcutTarget(palsu("DIV", {}, { "[data-tour-stage]": true, '[role="dialog"]': true }, true))
    ).toEqual({
      tag: "div",
      editable: true,
      role: null,
      inStage: true,
      inRadioGroup: false,
      inDialog: true,
    });
  });
});
