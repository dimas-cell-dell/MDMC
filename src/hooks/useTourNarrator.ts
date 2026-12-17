"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createTourNarratorController,
  type NarratorRate,
  type SpeechSynthesisLike,
  type SpeechUtteranceLike,
  type TourNarratorController,
  type TourNarratorState,
} from "@/lib/tour/narrator";
import type { TourNarrationKey } from "@/lib/tour/narrationScripts";

export interface UseTourNarratorOptions {
  initialEnabled?: boolean;
  initialRate?: NarratorRate;
  initialVolume?: number;
  initialSubtitleVisible?: boolean;
  initialWaitForNarration?: boolean;
  onNarrationComplete?: (key: TourNarrationKey | "custom") => void;
}

export interface UseTourNarratorReturn extends TourNarratorState {
  subtitleVisible: boolean;
  waitForNarration: boolean;
  speakChapter: (key: TourNarrationKey) => void;
  speakSentences: (sentences: readonly string[], key: TourNarrationKey | "custom") => void;
  speakText: (text: string, customKey?: TourNarrationKey | "custom") => void;
  replay: () => void;
  stop: () => void;
  setEnabled: (enabled: boolean) => void;
  toggleEnabled: () => void;
  setRate: (rate: NarratorRate) => void;
  setVolume: (volume: number) => void;
  setVoice: (name: string | null) => void;
  setSubtitleVisible: (visible: boolean) => void;
  toggleSubtitle: () => void;
  setWaitForNarration: (wait: boolean) => void;
  toggleWaitForNarration: () => void;
}

const VOICE_STORAGE_KEY = "mdis.tour.voice";

function readStoredVoice(): string | null {
  try {
    if (typeof window === "undefined") return null;
    const value = window.localStorage.getItem(VOICE_STORAGE_KEY);
    return value && value.trim().length > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeStoredVoice(name: string | null): void {
  try {
    if (typeof window === "undefined") return;
    if (name) window.localStorage.setItem(VOICE_STORAGE_KEY, name);
    else window.localStorage.removeItem(VOICE_STORAGE_KEY);
  } catch {
    /* penyimpanan lokal tidak tersedia: pilihan hanya berlaku pada sesi ini */
  }
}

function getBrowserSpeechBridge(): {
  speechSynthesis: SpeechSynthesisLike | null;
  createUtterance: ((text: string) => SpeechUtteranceLike) | null;
} {
  if (typeof window === "undefined") {
    return { speechSynthesis: null, createUtterance: null };
  }
  const synth =
    "speechSynthesis" in window && window.speechSynthesis
      ? (window.speechSynthesis as unknown as SpeechSynthesisLike)
      : null;
  const UtteranceCtor =
    typeof window.SpeechSynthesisUtterance === "function"
      ? window.SpeechSynthesisUtterance
      : null;
  if (!synth || !UtteranceCtor) {
    return { speechSynthesis: null, createUtterance: null };
  }
  return {
    speechSynthesis: synth,
    createUtterance: (text: string) =>
      new UtteranceCtor(text) as unknown as SpeechUtteranceLike,
  };
}

export function useTourNarrator(
  options: UseTourNarratorOptions = {}
): UseTourNarratorReturn {
  const {
    initialEnabled = true,
    initialRate = 1,
    initialVolume = 1,
    initialSubtitleVisible = true,
    initialWaitForNarration = true,
    onNarrationComplete,
  } = options;

  const onCompleteRef = useRef(onNarrationComplete);
  onCompleteRef.current = onNarrationComplete;

  const controllerRef = useRef<TourNarratorController | null>(null);

  const [subtitleVisible, setSubtitleVisible] = useState<boolean>(
    initialSubtitleVisible
  );
  const [waitForNarration, setWaitForNarration] = useState<boolean>(
    initialWaitForNarration
  );
  const [narratorState, setNarratorState] = useState<TourNarratorState>({
    enabled: initialEnabled,
    isSpeaking: false,
    rate: initialRate,
    volume: initialVolume,
    activeKey: null,
    sentences: [],
    currentSentenceIndex: 0,
    currentSentence: "",
    voiceName: null,
    voices: [],
    preferredVoice: null,
    speechSupported: false,
    usingFallbackTimer: true,
    completedCount: 0,
  });

  useEffect(() => {
    const bridge = getBrowserSpeechBridge();
    const ctrl = createTourNarratorController({
      speechSynthesis: bridge.speechSynthesis,
      createUtterance: bridge.createUtterance,
      initialEnabled,
      initialRate,
      initialVolume,
      initialVoice: readStoredVoice(),
      onStateChange: (next) => {
        setNarratorState(next);
      },
      onComplete: (key) => {
        onCompleteRef.current?.(key);
      },
    });
    controllerRef.current = ctrl;
    setNarratorState(ctrl.getState());

    const handleVoicesChanged = () => {
      ctrl.refreshVoices();
    };

    if (
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      typeof window.speechSynthesis?.addEventListener === "function"
    ) {
      window.speechSynthesis.addEventListener(
        "voiceschanged",
        handleVoicesChanged
      );
    }

    return () => {
      if (
        typeof window !== "undefined" &&
        "speechSynthesis" in window &&
        typeof window.speechSynthesis?.removeEventListener === "function"
      ) {
        window.speechSynthesis.removeEventListener(
          "voiceschanged",
          handleVoicesChanged
        );
      }
      ctrl.destroy();
      controllerRef.current = null;
    };
    // Inisialisasi controller hanya sekali per mount komponen; nilai awal diterapkan saat mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const speakChapter = useCallback((key: TourNarrationKey) => {
    controllerRef.current?.speakChapter(key);
  }, []);

  const speakSentences = useCallback(
    (sentences: readonly string[], key: TourNarrationKey | "custom") => {
      controllerRef.current?.speakSentences(sentences, key);
    },
    []
  );

  const speakText = useCallback(
    (text: string, customKey: TourNarrationKey | "custom" = "custom") => {
      controllerRef.current?.speakText(text, customKey);
    },
    []
  );

  const replay = useCallback(() => {
    controllerRef.current?.replay();
  }, []);

  const stop = useCallback(() => {
    controllerRef.current?.stop();
  }, []);

  const setEnabled = useCallback((enabled: boolean) => {
    controllerRef.current?.setEnabled(enabled);
  }, []);

  const toggleEnabled = useCallback(() => {
    controllerRef.current?.toggleEnabled();
  }, []);

  const setRate = useCallback((rate: NarratorRate) => {
    controllerRef.current?.setRate(rate);
  }, []);

  const setVolume = useCallback((volume: number) => {
    controllerRef.current?.setVolume(volume);
  }, []);

  const setVoice = useCallback((name: string | null) => {
    controllerRef.current?.setVoice(name);
    writeStoredVoice(name);
  }, []);

  const toggleSubtitle = useCallback(() => {
    setSubtitleVisible((v) => !v);
  }, []);

  const toggleWaitForNarration = useCallback(() => {
    setWaitForNarration((w) => !w);
  }, []);

  return {
    ...narratorState,
    subtitleVisible,
    waitForNarration,
    speakChapter,
    speakSentences,
    speakText,
    replay,
    stop,
    setEnabled,
    toggleEnabled,
    setRate,
    setVolume,
    setVoice,
    setSubtitleVisible,
    toggleSubtitle,
    setWaitForNarration,
    toggleWaitForNarration,
  };
}
