/**
 * N19-4 · Suara & subtitel (G14): volume, bacaan kalimat terisi fakta, dan pesan suara tak tersedia.
 *
 * - `speakSentences` membacakan PERSIS kalimat yang diberikan pemutar (kalimat body yang sudah terisi
 *   fakta), sehingga suara, subtitel, dan kotak narasi memakai satu sumber teks.
 * - `volume` 0–1 dijepit dan dipasang ke setiap ucapan berikutnya.
 * - `renderNarasi().sentences` tidak memecah angka berformat id-ID (titik ribuan bukan akhir kalimat).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NARASI_TEKS_AKTIF,
  clampVolume,
  createTourNarratorController,
  type SpeechSynthesisLike,
  type SpeechUtteranceLike,
  type SpeechVoiceLike,
} from "@/lib/tour/narrator";
import { fillText, renderNarasi, splitNarrationSentences } from "@/lib/tour/narration";

class FakeUtterance implements SpeechUtteranceLike {
  text: string;
  lang = "";
  rate = 1;
  pitch = 1;
  volume = 1;
  voice: SpeechVoiceLike | null = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

function createFakeSynth(voices: SpeechVoiceLike[] = []) {
  const spoken: FakeUtterance[] = [];
  const synth: SpeechSynthesisLike = {
    speak: vi.fn((u: SpeechUtteranceLike) => {
      spoken.push(u as FakeUtterance);
    }),
    cancel: vi.fn(),
    getVoices: vi.fn(() => voices),
  };
  return { synth, spoken };
}

describe("N19-4 · volume suara narator", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("clampVolume menjepit ke 0–1 dan menganggap nilai tak valid sebagai 1", () => {
    expect(clampVolume(0.4)).toBe(0.4);
    expect(clampVolume(-3)).toBe(0);
    expect(clampVolume(7)).toBe(1);
    expect(clampVolume(Number.NaN)).toBe(1);
    expect(clampVolume(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it("volume awal dan setVolume dipasang ke ucapan berikutnya", () => {
    const fake = createFakeSynth([{ name: "Microsoft Ardi Online", lang: "id-ID" }]);
    const controller = createTourNarratorController({
      speechSynthesis: fake.synth,
      createUtterance: (text) => new FakeUtterance(text),
      initialEnabled: true,
      initialVolume: 0.5,
    });
    expect(controller.getState().volume).toBe(0.5);

    controller.speakSentences(["Kalimat satu cukup panjang.", "Kalimat dua juga cukup."], "custom");
    expect(fake.spoken[0]?.volume).toBe(0.5);

    controller.setVolume(0.2);
    expect(controller.getState().volume).toBe(0.2);
    fake.spoken[0]?.onstart?.();
    fake.spoken[0]?.onend?.();
    expect(fake.spoken[1]?.text).toBe("Kalimat dua juga cukup.");
    expect(fake.spoken[1]?.volume).toBe(0.2);

    controller.setVolume(9);
    expect(controller.getState().volume).toBe(1);
    controller.destroy();
  });
});

describe("N19-4 · speakSentences membacakan kalimat terisi, bukan naskah statis", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("membacakan kalimat persis seperti diberikan, berurutan, lalu memicu onComplete dengan kunci bab", () => {
    const fake = createFakeSynth([{ name: "Google Bahasa Indonesia", lang: "id-ID" }]);
    const onComplete = vi.fn();
    const controller = createTourNarratorController({
      speechSynthesis: fake.synth,
      createUtterance: (text) => new FakeUtterance(text),
      initialEnabled: true,
      onComplete,
    });
    const kalimat = [
      "Terdampak 1.250 jiwa di Sleman.",
      "Lazismu mencatat Rp 12.500.000 donasi simulasi.",
    ];
    controller.speakSentences(kalimat, 8);

    expect(controller.getState().sentences).toEqual(kalimat);
    expect(controller.getState().activeKey).toBe(8);
    expect(fake.spoken[0]?.text).toBe(kalimat[0]);
    fake.spoken[0]?.onstart?.();
    fake.spoken[0]?.onend?.();
    expect(fake.spoken[1]?.text).toBe(kalimat[1]);
    expect(controller.getState().currentSentenceIndex).toBe(1);
    fake.spoken[1]?.onstart?.();
    fake.spoken[1]?.onend?.();
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith(8);
    controller.destroy();
  });

  it("tanpa speechSynthesis: subtitel tetap berjalan lewat pewaktu dan ditandai usingFallbackTimer", () => {
    const onComplete = vi.fn();
    const controller = createTourNarratorController({
      speechSynthesis: null,
      createUtterance: null,
      initialEnabled: true,
      fallbackSentenceMs: 1000,
      onComplete,
    });
    controller.speakSentences(["Kalimat pertama yang cukup panjang.", "Kalimat kedua yang cukup panjang."], 3);

    expect(controller.getState().speechSupported).toBe(false);
    expect(controller.getState().usingFallbackTimer).toBe(true);
    expect(controller.getState().currentSentence).toBe("Kalimat pertama yang cukup panjang.");
    vi.advanceTimersByTime(1000);
    expect(controller.getState().currentSentence).toBe("Kalimat kedua yang cukup panjang.");
    vi.advanceTimersByTime(1000);
    expect(onComplete).toHaveBeenCalledWith(3);
    // Pesan yang ditampilkan pemutar saat keadaan ini terjadi.
    expect(NARASI_TEKS_AKTIF).toBe("Narasi teks aktif.");
    controller.destroy();
  });
});

describe("N19-4 · renderNarasi().sentences", () => {
  it("sama dengan kalimat body terisi dan tidak memecah angka berformat id-ID", () => {
    const narasi = {
      title: "Uji",
      body: "Donasi uang {{cash}} tercatat. Terdampak {{jiwa}} jiwa. Kalimat statis tetap tampil.",
      happened: ["Butir {{jiwa}}."],
      caps: ["Caption {{cash}}"],
    };
    const out = renderNarasi(narasi, { cash: 12500000, jiwa: 1250 });
    expect(out.sentences).toEqual([
      "Donasi uang 12.500.000 tercatat.",
      "Terdampak 1.250 jiwa.",
      "Kalimat statis tetap tampil.",
    ]);
    expect(out.sentences.join(" ")).toBe(out.body);
    // Memecah ulang body terisi memang salah: titik ribuan dianggap akhir kalimat.
    expect(splitNarrationSentences(out.body).length).toBeGreaterThan(out.sentences.length);
  });

  it("menahan kalimat yang faktanya belum ada dan kosong saat seluruh body tertahan", () => {
    const narasi = {
      title: "Uji",
      body: "Terdampak {{jiwa}} jiwa. Pengungsi {{ungsi}} jiwa.",
      happened: ["Butir."],
      caps: ["Caption."],
    };
    expect(renderNarasi(narasi, { jiwa: 5 }).sentences).toEqual(["Terdampak 5 jiwa."]);
    const kosong = renderNarasi(narasi, {});
    expect(kosong.waiting).toBe(true);
    expect(kosong.sentences).toEqual([]);
  });

  it("fillText tetap menahan placeholder tanpa nilai (tak pernah 0/NaN/undefined)", () => {
    expect(fillText("Nilai {{x}}.", {})).toBeNull();
    expect(fillText("Nilai {{x}}.", { x: Number.NaN })).toBeNull();
    expect(fillText("Nilai {{x}}.", { x: 0 })).toBe("Nilai 0.");
  });
});
