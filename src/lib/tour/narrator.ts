import {
  getTourNarration,
  splitNarrationSentences,
  type TourNarrationKey,
} from "@/lib/tour/narrationScripts";
import { prepareSpeechText } from "@/lib/tour/speechText";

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
  /** Nama suara Indonesia yang tersedia, urut dari yang paling alami (untuk pemilih suara). */
  voices: readonly string[];
  /** Suara pilihan pengguna; `null` = otomatis (paling alami). */
  preferredVoice: string | null;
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
  /** Suara pilihan pengguna awal (mis. dari penyimpanan lokal); `null`/kosong = otomatis. */
  initialVoice?: string | null;
  /** Status koneksi; bawaan `navigator.onLine`. Luring => suara lokal. */
  isOnline?: () => boolean;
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
  /** Memilih suara (nama persis dari `state.voices`); `null` kembali ke otomatis. */
  setVoice: (name: string | null) => void;
  refreshVoices: () => void;
  destroy: () => void;
}

export interface VoiceSelectionOptions {
  /** Ada koneksi? Bila `false`, suara daring (`localService === false`) dilewati agar audio tidak mati. */
  online?: boolean;
  /** Suara pilihan pengguna; dipakai bila ada dan boleh dipakai pada kondisi koneksi saat ini. */
  preferredName?: string | null;
}

function isIndonesianVoice(voice: SpeechVoiceLike): boolean {
  const lang = (voice.lang ?? "").toLowerCase().replace("_", "-");
  return lang === "id" || lang.startsWith("id-");
}

/** Skor kealamian suara: makin tinggi makin terdengar seperti manusia. */
function voiceQualityScore(voice: SpeechVoiceLike): number {
  const name = voice.name.toLowerCase();
  const gadisBonus = name.includes("gadis") ? 1 : 0;
  if (name.includes("espeak") || name.includes("compact")) return 0;
  if (name.includes("natural") || name.includes("neural")) return 100 + gadisBonus;
  if (name.includes("google") && (name.includes("indonesia") || name.includes("bahasa"))) return 60;
  if (name.includes("gadis") || name.includes("ardi")) return 50 + gadisBonus;
  if (name.includes("microsoft")) return 40;
  return 10;
}

/** Suara Indonesia yang boleh dipakai, diurutkan dari yang paling alami (urutan asli menjadi pemutus seri). */
export function listIndonesianVoices(
  voices: readonly SpeechVoiceLike[],
  options: Pick<VoiceSelectionOptions, "online"> = {}
): SpeechVoiceLike[] {
  const online = options.online ?? true;
  return voices
    .filter(isIndonesianVoice)
    .filter((voice) => online || voice.localService !== false)
    .map((voice, index) => ({ voice, index, score: voiceQualityScore(voice) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.voice);
}

/**
 * Memilih suara Bahasa Indonesia (id-ID) yang paling alami di browser/OS:
 * 0. pilihan pengguna (bila tersedia dan boleh dipakai saat ini);
 * 1. suara saraf/"Natural" (mis. Microsoft Gadis/Ardi Online (Natural) di Edge);
 * 2. Google Bahasa Indonesia (Chrome);
 * 3. Microsoft Gadis/Ardi/lokal lain, lalu suara id lainnya.
 * Saat luring, hanya suara lokal; tanpa suara lokal hasilnya `null` (subtitel tetap berjalan).
 */
export function selectIndonesianVoice(
  voices: readonly SpeechVoiceLike[],
  options: VoiceSelectionOptions = {}
): SpeechVoiceLike | null {
  const usable = listIndonesianVoices(voices, { online: options.online });
  if (usable.length === 0) return null;
  if (options.preferredName) {
    const preferred = usable.find((voice) => voice.name === options.preferredName);
    if (preferred) return preferred;
  }
  return usable[0] ?? null;
}

function detectOnline(): boolean {
  if (typeof navigator !== "undefined" && typeof navigator.onLine === "boolean") {
    return navigator.onLine;
  }
  return true;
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
  let preferredVoice: string | null = options.initialVoice ?? null;
  /** Suara daring gagal di tengah jalan: pakai suara lokal sampai bab/ucapan berikutnya mencoba lagi. */
  let forceLocal = false;
  const isOnline = options.isOnline ?? detectOnline;

  const readVoiceList = (): readonly SpeechVoiceLike[] => {
    if (!synth || typeof synth.getVoices !== "function") return [];
    try {
      return synth.getVoices() ?? [];
    } catch {
      return [];
    }
  };

  const readAvailableVoices = (): SpeechVoiceLike | null =>
    selectIndonesianVoice(readVoiceList(), {
      online: isOnline() && !forceLocal,
      preferredName: preferredVoice,
    });

  const readVoiceNames = (): readonly string[] =>
    listIndonesianVoices(readVoiceList(), { online: true }).map((voice) => voice.name);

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
    voices: readVoiceNames(),
    preferredVoice,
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

    selectedVoice = readAvailableVoices();
    let utterance: SpeechUtteranceLike;
    try {
      // Teks ucap disiapkan (singkatan dieja, simbol dibaca); subtitel tetap teks asli.
      utterance = createUtterance(prepareSpeechText(sentence) || sentence);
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
      // Suara daring putus di tengah jalan: coba suara lokal pada kalimat yang sama (sekali).
      if (!forceLocal && selectedVoice?.localService === false) {
        forceLocal = true;
        const localVoice = readAvailableVoices();
        if (localVoice && localVoice.name !== selectedVoice.name) {
          speakSentenceAt(expectedGen, sentences, idx, key);
          return;
        }
      }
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
    // Ucapan baru boleh mencoba suara daring lagi (koneksi mungkin sudah pulih).
    forceLocal = false;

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

    setVoice: (name: string | null) => {
      if (destroyed) return;
      const wasSpeaking = state.isSpeaking;
      const activeKey = state.activeKey;
      const sentences = state.sentences;
      preferredVoice = name && name.trim().length > 0 ? name : null;
      forceLocal = false;
      selectedVoice = readAvailableVoices();
      emitState({ preferredVoice, voiceName: selectedVoice?.name ?? null });
      if (wasSpeaking && state.enabled && activeKey !== null && sentences.length > 0) {
        startSpeaking(sentences, activeKey);
      }
    },

    refreshVoices: () => {
      if (destroyed) return;
      selectedVoice = readAvailableVoices();
      emitState({ voiceName: selectedVoice?.name ?? null, voices: readVoiceNames() });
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
