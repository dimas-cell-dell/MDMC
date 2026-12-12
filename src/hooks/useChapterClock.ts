"use client";

import { useCallback, useEffect, useRef } from "react";
import { ChapterClock } from "@/lib/tour/chapterClock";

export interface UseChapterClockOptions {
  /** Jam virtual berjalan hanya saat `true` (memutar, panggung siap, bukan ambil alih/layar gelap). */
  running: boolean;
  /** Laju jam virtual (`?rate=` atau kecepatan 0,75×–1,5×). */
  rate: number;
  /** Berubah saat bab/ulang berganti → jam dikosongkan. */
  resetKey: string;
}

const now = (): number => (typeof performance !== "undefined" ? performance.now() : 0);

/**
 * Jam virtual bab untuk progres 20 segmen (N19-3, G6/G10). Mengembalikan fungsi stabil
 * `elapsedMs()` yang dibaca loop rAF; hook sendiri tidak memasang pewaktu atau pendengar.
 */
export function useChapterClock({ running, rate, resetKey }: UseChapterClockOptions): () => number {
  const clockRef = useRef<ChapterClock | null>(null);
  if (clockRef.current === null) clockRef.current = new ChapterClock(rate);
  const clock = clockRef.current;

  useEffect(() => {
    clock.reset(now());
  }, [clock, resetKey]);

  useEffect(() => {
    clock.setRate(rate, now());
  }, [clock, rate]);

  useEffect(() => {
    if (running) clock.start(now());
    else clock.stop(now());
  }, [clock, running, resetKey]);

  return useCallback(() => clock.elapsedMs(now()), [clock]);
}
