import {
  getTourNarration,
  splitNarrationSentences,
  type TourNarrationKey,
} from "@/lib/tour/narrationScripts";

export type NarratorRate = 0.9 | 1 | 1.15;

export const NARRATOR_RATE_OPTIONS: readonly NarratorRate[] = [0.9, 1, 1.15];

/** Pesan saat suara tak tersedia (tanpa speechSynthesis/voice id-ID): subtitel tetap berjalan (G14). */
export const NARASI_TEKS_AKTIF = "Narasi teks aktif." as const;

export interface SpeechVoiceLike {
  name: string;
  lang: string;
  localService?: boolean;
}

export interface SpeechUtteranceLike {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
  /** Volume 0–1 (opsional agar boneka uji lama tetap sah). */
  volume?: number;
  voice: SpeechVoiceLike | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export interface SpeechSynthesisLike {
  speak: (utterance: SpeechUtteranceLike) => void;
  cancel: () => void;
  pause?: () => void;
  resume?: () => void;
  getVoices?: () => readonly SpeechVoiceLike[];
  speaking?: boolean;
}

export interface TourNarratorState {
  enabled: boolean;
  isSpeaking: boolean;
  rate: NarratorRate;
  /** Volume suara 0–1 (N19-4, G14). */
  volume: number;
  activeKey: TourNarrationKey | "custom" | null;
  sentences: readonly string[];
  currentSentenceIndex: number;
  currentSentence: string;
  voiceName: string | null;
  speechSupported: boolean;
  usingFallbackTimer: boolean;
  completedCount: number;
}

export interface TourNarratorControllerOptions {
  speechSynthesis?: SpeechSynthesisLike | null;
  createUtterance?: ((text: string) => SpeechUtteranceLike) | null;
  initialEnabled?: boolean;
  initialRate?: NarratorRate;
  /** Volume awal 0–1 (bawaan 1). */
  initialVolume?: number;
  /** Durasi fallback per kalimat (ms) untuk lingkungan tanpa speechSynthesis/voice (mis. headless Playwright). */
  fallbackSentenceMs?: number;
  onStateChange?: (state: TourNarratorState) => void;
  onComplete?: (key: TourNarrationKey | "custom") => void;
}

export interface TourNarratorController {
  getState: () => TourNarratorState;
  speakChapter: (key: TourNarrationKey) => void;
  /** Membacakan kalimat yang sudah terisi fakta (satu sumber teks dengan subtitel). */
  speakSentences: (sentences: readonly string[], key: TourNarrationKey | "custom") => void;
  speakText: (text: string, customKey?: TourNarrationKey | "custom") => void;
  replay: () => void;
  stop: () => void;
  setEnabled: (enabled: boolean) => void;
  toggleEnabled: () => void;
  setRate: (rate: NarratorRate) => void;
  setVolume: (volume: number) => void;
  refreshVoices: () => void;
  destroy: () => void;
}

/**
 * Memilih suara Bahasa Indonesia (id-ID) terbaik yang tersedia di browser/OS:
 * 1. Google Bahasa Indonesia
 * 2. Microsoft Gadis / Ardi (Online / Natural / lokal Windows Edge)
 * 3. Suara id-ID / id lainnya
 */
export function selectIndonesianVoice(
  voices: readonly SpeechVoiceLike[]
): SpeechVoiceLike | null {
  const idVoices = voices.filter((v) => {
    const lang = (v.lang ?? "").toLowerCase().replace("_", "-");
    return lang === "id" || lang.startsWith("id-");
  });
  if (idVoices.length === 0) return null;

  const googleId = idVoices.find((v) => {
    const name = v.name.toLowerCase();
    return name.includes("google") && (name.includes("indonesia") || name.includes("bahasa"));
  });
  if (googleId) return googleId;

  const msGadisOrArdi = idVoices.find((v) => {
    const name = v.name.toLowerCase();
    return name.includes("gadis") || name.includes("ardi");
  });
  if (msGadisOrArdi) return msGadisOrArdi;

  const msAny = idVoices.find((v) => v.name.toLowerCase().includes("microsoft"));
  if (msAny) return msAny;

  return idVoices[0] ?? null;
}

/** Volume dijepit ke 0–1; nilai tak valid menjadi 1. */
export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 1;
  return Math.min(1, Math.max(0, volume));
}

function estimateFallbackMs(
  sentence: string,
  rate: NarratorRate,
  overrideMs?: number
): number {
  if (typeof overrideMs === "number" && overrideMs > 0) {
    return Math.max(100, Math.round(overrideMs / rate));
  }
  const base = Math.max(1800, Math.min(6500, sentence.length * 52));
  return Math.round(base / rate);
}

/**
 * Controller deterministik & SSR-safe untuk Narasi Suara Web Speech API (`id-ID`)
 * plus fallback timer subtitle otomatis ketika dijalankan di browser tanpa voice/headless.
 */
export function createTourNarratorController(
  options: TourNarratorControllerOptions = {}
): TourNarratorController {
  const synth = options.speechSynthesis ?? null;
  const createUtterance = options.createUtterance ?? null;
  const speechSupported = Boolean(synth && createUtterance);

  let destroyed = false;
  let generation = 0;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let startWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
  let selectedVoice: SpeechVoiceLike | null = null;

  const readAvailableVoices = (): SpeechVoiceLike | null => {
    if (!synth || typeof synth.getVoices !== "function") return null;
    try {
      const voices = synth.getVoices() ?? [];
      return selectIndonesianVoice(voices);
    } catch {
      return null;
    }
  };

  selectedVoice = readAvailableVoices();

  let state: TourNarratorState = {
    enabled: options.initialEnabled ?? true,
    isSpeaking: false,
    rate: options.initialRate ?? 1,
    volume: clampVolume(options.initialVolume ?? 1),
    activeKey: null,
    sentences: [],
    currentSentenceIndex: 0,
    currentSentence: "",
    voiceName: selectedVoice?.name ?? null,
    speechSupported,
    usingFallbackTimer: !speechSupported,
    completedCount: 0,
  };

  const emitState = (partial: Partial<TourNarratorState>): void => {
    state = { ...state, ...partial };
    if (!destroyed) {
      options.onStateChange?.(state);
    }
  };

  const clearTimers = (): void => {
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (startWatchdogTimer !== null) {
      clearTimeout(startWatchdogTimer);
      startWatchdogTimer = null;
    }
  };

  const safeCancelSynth = (): void => {
    if (!synth) return;
    try {
      synth.cancel();
    } catch {
      // Abaikan bila browser belum menginisialisasi audio context
    }
  };

  const stopInternal = (keepSubtitle = true): void => {
    generation += 1;
    clearTimers();
    safeCancelSynth();
    emitState({
      isSpeaking: false,
      ...(keepSubtitle
        ? {}
        : {
            currentSentenceIndex: 0,
            currentSentence: state.sentences[0] ?? "",
          }),
    });
  };

  const finishSequence = (
    expectedGen: number,
    key: TourNarrationKey | "custom"
  ): void => {
    if (destroyed || expectedGen !== generation) return;
    clearTimers();
    emitState({
      isSpeaking: false,
      completedCount: state.completedCount + 1,
    });
    options.onComplete?.(key);
  };

  const runFallbackSentence = (
    expectedGen: number,
    sentences: readonly string[],
    idx: number,
    key: TourNarrationKey | "custom"
  ): void => {
    if (destroyed || expectedGen !== generation) return;
    const sentence = sentences[idx];
    if (!sentence) {
      finishSequence(expectedGen, key);
      return;
    }

    emitState({
      isSpeaking: true,
      usingFallbackTimer: true,
      currentSentenceIndex: idx,
      currentSentence: sentence,
    });

    const delayMs = estimateFallbackMs(
      sentence,
      state.rate,
      options.fallbackSentenceMs
    );
    fallbackTimer = setTimeout(() => {
      fallbackTimer = null;
      runFallbackSentence(expectedGen, sentences, idx + 1, key);
    }, delayMs);
  };

  const speakSentenceAt = (
    expectedGen: number,
    sentences: readonly string[],
    idx: number,
    key: TourNarrationKey | "custom"
  ): void => {
    if (destroyed || expectedGen !== generation) return;
    const sentence = sentences[idx];
    if (!sentence) {
      finishSequence(expectedGen, key);
      return;
    }

    // Jika speechSynthesis tidak tersedia -> jalankan timer simulasi subtitle
    if (!synth || !createUtterance) {
      runFallbackSentence(expectedGen, sentences, idx, key);
      return;
    }

    selectedVoice = readAvailableVoices() ?? selectedVoice;
    let utterance: SpeechUtteranceLike;
    try {
      utterance = createUtterance(sentence);
    } catch {
      runFallbackSentence(expectedGen, sentences, idx, key);
      return;
    }

    utterance.lang = selectedVoice?.lang || "id-ID";
    utterance.rate = state.rate;
    utterance.pitch = 1;
    utterance.volume = state.volume;
    utterance.voice = selectedVoice;

    let startedOrFinished = false;
    const clearWatchdog = () => {
      if (startWatchdogTimer !== null) {
        clearTimeout(startWatchdogTimer);
        startWatchdogTimer = null;
      }
    };

    utterance.onstart = () => {
      if (destroyed || expectedGen !== generation) return;
      startedOrFinished = true;
      clearWatchdog();
      emitState({
        isSpeaking: true,
        usingFallbackTimer: false,
        currentSentenceIndex: idx,
        currentSentence: sentence,
        voiceName: selectedVoice?.name ?? state.voiceName,
      });
    };

    utterance.onend = () => {
      if (destroyed || expectedGen !== generation) return;
      startedOrFinished = true;
      clearWatchdog();
      speakSentenceAt(expectedGen, sentences, idx + 1, key);
    };

    utterance.onerror = () => {
      if (destroyed || expectedGen !== generation) return;
      startedOrFinished = true;
      clearWatchdog();
      // Jatuh halus ke timer subtitle agar subtitle tetap tersinkronisasi tanpa error
      runFallbackSentence(expectedGen, sentences, idx, key);
    };

    emitState({
      isSpeaking: true,
      usingFallbackTimer: false,
      currentSentenceIndex: idx,
      currentSentence: sentence,
      voiceName: selectedVoice?.name ?? null,
    });

    try {
      synth.speak(utterance);
    } catch {
      runFallbackSentence(expectedGen, sentences, idx, key);
      return;
    }

    // Watchdog khusus headless/browser tanpa voice: jika dalam 1,4 detik onstart tidak pernah terpicu
    // dan tidak ada voice id-ID terpasang, alihkan ke timer subtitle agar caption tetap berjalan sinkron.
    const availableCount =
      typeof synth.getVoices === "function"
        ? (synth.getVoices()?.length ?? 0)
        : 0;
    if (availableCount === 0 && !selectedVoice) {
      startWatchdogTimer = setTimeout(() => {
        startWatchdogTimer = null;
        if (destroyed || expectedGen !== generation || startedOrFinished) return;
        safeCancelSynth();
        runFallbackSentence(expectedGen, sentences, idx, key);
      }, 1400);
    }
  };

  const startSpeaking = (
    sentences: readonly string[],
    key: TourNarrationKey | "custom"
  ): void => {
    if (destroyed) return;
    generation += 1;
    const myGen = generation;
    clearTimers();
    safeCancelSynth();

    const cleanSentences = sentences
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    emitState({
      activeKey: key,
      sentences: cleanSentences,
      currentSentenceIndex: 0,
      currentSentence: cleanSentences[0] ?? "",
      isSpeaking: false,
    });

    if (cleanSentences.length === 0 || !state.enabled) {
      return;
    }

    speakSentenceAt(myGen, cleanSentences, 0, key);
  };

  return {
    getState: () => state,

    speakChapter: (key: TourNarrationKey) => {
      const entry = getTourNarration(key);
      startSpeaking(entry.sentences, key);
    },

    speakSentences: (sentences: readonly string[], key: TourNarrationKey | "custom") => {
      startSpeaking(sentences, key);
    },

    speakText: (text: string, customKey: TourNarrationKey | "custom" = "custom") => {
      const sentences = splitNarrationSentences(text);
      startSpeaking(sentences, customKey);
    },

    replay: () => {
      if (state.activeKey === null) return;
      if (state.sentences.length > 0) {
        if (!state.enabled) {
          emitState({ enabled: true });
        }
        startSpeaking(state.sentences, state.activeKey);
      } else if (state.activeKey !== "custom") {
        if (!state.enabled) {
          emitState({ enabled: true });
        }
        const entry = getTourNarration(state.activeKey);
        startSpeaking(entry.sentences, state.activeKey);
      }
    },

    stop: () => {
      stopInternal(true);
    },

    setEnabled: (enabled: boolean) => {
      if (destroyed) return;
      if (!enabled) {
        emitState({ enabled: false });
        stopInternal(true);
        return;
      }
      emitState({ enabled: true });
      if (state.activeKey !== null && state.sentences.length > 0) {
        startSpeaking(state.sentences, state.activeKey);
      }
    },

    toggleEnabled: () => {
      const next = !state.enabled;
      if (!next) {
        emitState({ enabled: false });
        stopInternal(true);
      } else {
        emitState({ enabled: true });
        if (state.activeKey !== null && state.sentences.length > 0) {
          startSpeaking(state.sentences, state.activeKey);
        }
      }
    },

    setRate: (rate: NarratorRate) => {
      if (destroyed) return;
      const wasSpeaking = state.isSpeaking;
      const activeKey = state.activeKey;
      const sentences = state.sentences;
      emitState({ rate });
      if (wasSpeaking && state.enabled && activeKey !== null && sentences.length > 0) {
        startSpeaking(sentences, activeKey);
      }
    },

    setVolume: (volume: number) => {
      if (destroyed) return;
      emitState({ volume: clampVolume(volume) });
    },

    refreshVoices: () => {
      if (destroyed) return;
      selectedVoice = readAvailableVoices();
      emitState({ voiceName: selectedVoice?.name ?? null });
    },

    destroy: () => {
      if (destroyed) return;
      generation += 1;
      clearTimers();
      safeCancelSynth();
      destroyed = true;
    },
  };
}
