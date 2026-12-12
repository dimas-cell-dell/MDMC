import { beforeEach, describe, expect, it } from "vitest";
import {
  playbackResourceCount,
  playbackResourceKinds,
  registerPlaybackResource,
  resetPlaybackRegistry,
} from "@/lib/tour/playbackRegistry";

describe("N19-3 · registri sumber daya putar (G10: 0 pendengar tur saat jeda)", () => {
  beforeEach(() => {
    resetPlaybackRegistry();
  });

  it("menghitung sumber daya yang terdaftar dan melepasnya", () => {
    expect(playbackResourceCount()).toBe(0);
    const lepasA = registerPlaybackResource("autoplay-timer");
    const lepasB = registerPlaybackResource("progress-loop");
    expect(playbackResourceCount()).toBe(2);
    expect(playbackResourceKinds()).toEqual(["autoplay-timer", "progress-loop"]);
    lepasA();
    expect(playbackResourceCount()).toBe(1);
    expect(playbackResourceKinds()).toEqual(["progress-loop"]);
    lepasB();
    expect(playbackResourceCount()).toBe(0);
    expect(playbackResourceKinds()).toEqual([]);
  });

  it("pelepasan ganda aman dan tidak menghapus sumber daya lain bertipe sama", () => {
    const pertama = registerPlaybackResource("visibility");
    const kedua = registerPlaybackResource("visibility");
    expect(playbackResourceCount()).toBe(2);
    pertama();
    pertama();
    expect(playbackResourceCount()).toBe(1);
    kedua();
    expect(playbackResourceCount()).toBe(0);
  });

  it("daftar jenis unik dan terurut walau ada beberapa sumber daya sejenis", () => {
    registerPlaybackResource("b");
    registerPlaybackResource("a");
    registerPlaybackResource("b");
    expect(playbackResourceCount()).toBe(3);
    expect(playbackResourceKinds()).toEqual(["a", "b"]);
  });
});
