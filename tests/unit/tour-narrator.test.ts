import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TOUR_NARRATION_SCRIPTS,
  getFullNarrationText,
  getTourNarration,
  splitNarrationSentences,
} from "@/lib/tour/narrationScripts";
import {
  createTourNarratorController,
  selectIndonesianVoice,
  type SpeechSynthesisLike,
  type SpeechUtteranceLike,
  type SpeechVoiceLike,
} from "@/lib/tour/narrator";

class FakeUtterance implements SpeechUtteranceLike {
  text: string;
  lang = "";
  rate = 1;
  pitch = 1;
  voice: SpeechVoiceLike | null = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

function createFakeSpeechSynthesis(voices: SpeechVoiceLike[] = []) {
  const spoken: FakeUtterance[] = [];
  const speak = vi.fn((u: SpeechUtteranceLike) => {
    spoken.push(u as FakeUtterance);
  });
  const cancel = vi.fn();
  const pause = vi.fn();
  const resume = vi.fn();
  const getVoices = vi.fn(() => voices);

  const synth: SpeechSynthesisLike = {
    speak,
    cancel,
    pause,
    resume,
    getVoices,
  };

  return { synth, spoken, speak, cancel, pause, resume, getVoices };
}

describe("N16-2 — Mesin Narasi Suara Otomatis (TTS id-ID) & Subtitle Sinkron", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("seluruh 20 bab (1..20) dan ringkasan penutup memiliki naskah narasi Bahasa Indonesia non-kosong & terpecah per kalimat", () => {
    for (let bab = 1; bab <= 20; bab += 1) {
      const entry = getTourNarration(bab);
      expect(entry.key).toBe(bab);
      expect(entry.title.trim().length).toBeGreaterThan(3);
      expect(entry.sentences.length).toBeGreaterThanOrEqual(2);
      for (const s of entry.sentences) {
        expect(s.trim().length).toBeGreaterThan(10);
        // Pastikan tidak ada placeholder mentah atau nilai tak valid
        expect(s).not.toMatch(/\{\{.*\}\}|undefined|NaN/);
      }

      const full = getFullNarrationText(bab);
      expect(full.length).toBeGreaterThan(80);
      expect(TOUR_NARRATION_SCRIPTS[bab]).toBeDefined();
    }

    const summary = getTourNarration("summary");
    expect(summary.key).toBe("summary");
    expect(summary.sentences.length).toBeGreaterThanOrEqual(2);
    expect(getFullNarrationText("summary").length).toBeGreaterThan(80);

    // Uji helper splitNarrationSentences
    const parts = splitNarrationSentences(
      "Kalimat pertama selesai. Kalimat kedua muncul! Bagaimana kalimat ketiga?"
    );
    expect(parts).toEqual([
      "Kalimat pertama selesai.",
      "Kalimat kedua muncul!",
      "Bagaimana kalimat ketiga?",
    ]);
  });

  it("selectIndonesianVoice memprioritaskan suara Natural -> Google Bahasa Indonesia -> id-ID lokal (diperbarui: suara alami lebih dulu)", () => {
    const voices: SpeechVoiceLike[] = [
      { name: "English US", lang: "en-US" },
      { name: "Local Indonesian", lang: "id-ID" },
      { name: "Microsoft Gadis Online (Natural) - Indonesian", lang: "id-ID" },
      { name: "Google Bahasa Indonesia", lang: "id-ID" },
    ];

    expect(selectIndonesianVoice(voices)?.name).toContain("Gadis");

    const withoutNatural = voices.filter((v) => !v.name.includes("Gadis"));
    expect(selectIndonesianVoice(withoutNatural)?.name).toBe("Google Bahasa Indonesia");

    const onlyLocal = voices.filter(
      (v) => !v.name.includes("Google") && !v.name.includes("Gadis")
    );
    expect(selectIndonesianVoice(onlyLocal)?.name).toBe("Local Indonesian");

    expect(
      selectIndonesianVoice([{ name: "English US", lang: "en-US" }])
    ).toBeNull();
  });

  it("memanggil speechSynthesis.speak saat aktif, memperbarui subtitle sinkron per kalimat, memicu onComplete, dan memanggil cancel saat ganti bab/mute/destroy", () => {
    const fake = createFakeSpeechSynthesis([
      { name: "Microsoft Ardi Online", lang: "id-ID" },
    ]);
    const states: Array<{
      isSpeaking: boolean;
      currentSentenceIndex: number;
      currentSentence: string;
    }> = [];
    const onComplete = vi.fn();

    const controller = createTourNarratorController({
      speechSynthesis: fake.synth,
      createUtterance: (text) => new FakeUtterance(text),
      initialEnabled: true,
      initialRate: 1.15,
      onStateChange: (s) => {
        states.push({
          isSpeaking: s.isSpeaking,
          currentSentenceIndex: s.currentSentenceIndex,
          currentSentence: s.currentSentence,
        });
      },
      onComplete,
    });

    const bab1 = getTourNarration(1);
    controller.speakChapter(1);

    // Sebelum membacakan bab baru, cancel dipanggil agar suara tidak bertumpuk
    expect(fake.cancel).toHaveBeenCalledTimes(1);
    expect(fake.speak).toHaveBeenCalledTimes(1);
    expect(fake.spoken[0]?.text).toBe(bab1.sentences[0]);
    expect(fake.spoken[0]?.lang).toBe("id-ID");
    expect(fake.spoken[0]?.rate).toBe(1.15);
    expect(fake.spoken[0]?.voice?.name).toBe("Microsoft Ardi Online");
    expect(controller.getState().currentSentence).toBe(bab1.sentences[0]);
    expect(controller.getState().isSpeaking).toBe(true);

    // Simulasikan kalimat demi kalimat selesai diucapkan
    for (let i = 0; i < bab1.sentences.length; i += 1) {
      const currentUtterance = fake.spoken[i];
      expect(currentUtterance).toBeDefined();
      currentUtterance?.onstart?.();
      currentUtterance?.onend?.();
    }

    expect(fake.speak).toHaveBeenCalledTimes(bab1.sentences.length);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(controller.getState().isSpeaking).toBe(false);

    // Pindah ke Bab 6 lalu mute -> wajib memanggil speechSynthesis.cancel()
    controller.speakChapter(6);
    const cancelCountBeforeMute = fake.cancel.mock.calls.length;
    controller.setEnabled(false);
    expect(fake.cancel.mock.calls.length).toBeGreaterThan(cancelCountBeforeMute);
    expect(controller.getState().isSpeaking).toBe(false);

    // Callback onend dari utterance lama tidak boleh memicu onComplete setelah cancel
    const staleUtterance = fake.spoken[fake.spoken.length - 1];
    staleUtterance?.onend?.();
    expect(onComplete).toHaveBeenCalledTimes(1);

    // Aktifkan lagi, mulai bab 20, lalu destroy (unmount) -> wajib memanggil cancel
    controller.setEnabled(true);
    controller.speakChapter(20);
    const cancelBeforeDestroy = fake.cancel.mock.calls.length;
    controller.destroy();
    expect(fake.cancel.mock.calls.length).toBeGreaterThan(cancelBeforeDestroy);
    expect(states.length).toBeGreaterThan(0);
  });

  it("berjalan aman tanpa error dan menjalankan timer simulasi subtitle saat window.speechSynthesis tidak tersedia (headless)", () => {
    const onComplete = vi.fn();
    const controller = createTourNarratorController({
      speechSynthesis: null,
      createUtterance: null,
      initialEnabled: true,
      initialRate: 1,
      fallbackSentenceMs: 1000,
      onComplete,
    });

    const bab6 = getTourNarration(6);
    expect(() => controller.speakChapter(6)).not.toThrow();

    expect(controller.getState().usingFallbackTimer).toBe(true);
    expect(controller.getState().isSpeaking).toBe(true);
    expect(controller.getState().currentSentenceIndex).toBe(0);
    expect(controller.getState().currentSentence).toBe(bab6.sentences[0]);

    // Maju 1 detik -> pindah ke kalimat ke-2
    vi.advanceTimersByTime(1000);
    expect(controller.getState().currentSentenceIndex).toBe(1);
    expect(controller.getState().currentSentence).toBe(bab6.sentences[1]);

    // Maju sampai seluruh kalimat selesai
    vi.advanceTimersByTime(1000 * bab6.sentences.length);
    expect(controller.getState().isSpeaking).toBe(false);
    expect(onComplete).toHaveBeenCalledTimes(1);

    // Destroy bersih tanpa error
    expect(() => controller.destroy()).not.toThrow();
  });

  it("mendukung perubahan kecepatan (0.9x/1.0x/1.15x), replay, speakText, dan watchdog headless bila voice kosong", () => {
    const fake = createFakeSpeechSynthesis([]);
    const onComplete = vi.fn();

    const controller = createTourNarratorController({
      speechSynthesis: fake.synth,
      createUtterance: (text) => new FakeUtterance(text),
      initialEnabled: true,
      initialRate: 0.9,
      fallbackSentenceMs: 800,
      onComplete,
    });

    controller.speakText("Tahap satu dimulai. Tahap dua dilanjutkan.", "custom");
    expect(fake.speak).toHaveBeenCalledTimes(1);
    expect(fake.spoken[0]?.rate).toBe(0.9);

    // Ganti kecepatan ke 1.15x saat sedang berbicara -> wajib cancel & bicara ulang dengan rate baru
    const cancelsBeforeRate = fake.cancel.mock.calls.length;
    controller.setRate(1.15);
    expect(fake.cancel.mock.calls.length).toBeGreaterThan(cancelsBeforeRate);
    expect(fake.spoken[fake.spoken.length - 1]?.rate).toBe(1.15);

    // Karena getVoices() kosong dan onstart tidak terpicu (headless), watchdog 1400ms beralih halus ke fallback timer
    vi.advanceTimersByTime(1450);
    expect(controller.getState().usingFallbackTimer).toBe(true);
    expect(controller.getState().currentSentenceIndex).toBe(0);

    // Biarkan 2 kalimat selesai via fallback timer
    vi.advanceTimersByTime(2500);
    expect(onComplete).toHaveBeenCalledTimes(1);

    // Uji replay mengulang narasi terakhir
    const cancelsBeforeReplay = fake.cancel.mock.calls.length;
    controller.replay();
    expect(fake.cancel.mock.calls.length).toBeGreaterThan(cancelsBeforeReplay);
    expect(controller.getState().isSpeaking).toBe(true);

    controller.destroy();
  });
});
