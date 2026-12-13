"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Stage, type StageStepDoneInfo, type StageStepSettledInfo } from "@/components/tour/Stage";
import type { TourStageStep } from "@/lib/tour/chapters";
import type { ModuleStory } from "@/lib/guide/stories";
import { secondaryButton } from "@/components/postdisaster/ui";

const RATES = [1, 2, 4, 16] as const;

/**
 * N23-4 - pemutar Cerita Modul. Memakai `Stage` + `runOps` (mesin DSL tur) yang SAMA dengan Tur 20 Bab, tanpa bab baru.
 * Menghitung fallback jujur: cerita yang sehat selesai dengan `fallbacks === 0`. "Ambil Alih Layar" dan "Penuh" berasal
 * dari Stage yang sama.
 */
export function ModuleStoryPlayer({ story, onClose }: { story: ModuleStory; onClose: () => void }) {
  const [runId, setRunId] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [takeover, setTakeover] = useState(false);
  const [rate, setRate] = useState<number>(1);
  const [caption, setCaption] = useState<string | null>(null);
  const [fallbacks, setFallbacks] = useState(0);
  const [done, setDone] = useState(false);
  const fallbackLogRef = useRef<string[]>([]);
  const [fallbackLog, setFallbackLog] = useState<string[]>([]);

  const page = story.pages[pageIndex];
  const firstFocus = useMemo(() => page.ops.find((op) => op.op === "focus"), [page]);
  const step: TourStageStep = useMemo(
    () => ({
      route: page.route,
      roleId: page.roleId,
      spotlightSelector: firstFocus && firstFocus.op === "focus" ? firstFocus.sel : "body",
      spotlightLabel: firstFocus && firstFocus.op === "focus" ? firstFocus.label : "Layar modul",
      ops: page.ops,
    }),
    [page, firstFocus]
  );
  const stepKey = `story-${story.id}-${runId}-${pageIndex}`;

  const addFallbacks = useCallback((count: number, log: readonly string[]) => {
    if (count <= 0) return;
    setFallbacks((n) => n + count);
    fallbackLogRef.current = [...fallbackLogRef.current, ...log];
    setFallbackLog(fallbackLogRef.current);
  }, []);

  const advance = useCallback(() => {
    if (pageIndex + 1 < story.pages.length) setPageIndex(pageIndex + 1);
    else setDone(true);
  }, [pageIndex, story.pages.length]);

  const onSettled = useCallback((info: StageStepSettledInfo) => addFallbacks(info.fallbackCount, info.fallbackLog ?? []), [addFallbacks]);
  const onDone = useCallback(
    (info: StageStepDoneInfo) => {
      addFallbacks(info.extraFallbackCount, info.extraFallbackLog);
      advance();
    },
    [addFallbacks, advance]
  );
  const onReadyTimeout = useCallback(() => {
    addFallbacks(1, [`${page.route} (modul tidak siap)`]);
    advance();
  }, [addFallbacks, advance, page.route]);

  function restart() {
    fallbackLogRef.current = [];
    setFallbackLog([]);
    setFallbacks(0);
    setCaption(null);
    setPageIndex(0);
    setDone(false);
    setPaused(false);
    setTakeover(false);
    setRunId((n) => n + 1);
  }

  return (
    <section aria-label={`Cerita Modul: ${story.title}`} data-testid="story-player" data-story={story.id} className="space-y-3 rounded-xl border border-slate-300 bg-white p-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">{story.title}</h3>
          <p className="text-xs text-slate-700">
            Halaman <span data-testid="story-page">{Math.min(pageIndex + 1, story.pages.length)}</span> dari {story.pages.length} · memakai mesin DSL Tur 20 Bab (tanpa bab baru)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Kendali cerita">
          <button type="button" className={secondaryButton} onClick={() => setPaused((p) => !p)} aria-pressed={paused} data-testid="story-pause" disabled={done}>
            {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />} {paused ? "Lanjutkan" : "Jeda"}
          </button>
          {RATES.map((r) => (
            <button key={r} type="button" className={secondaryButton} onClick={() => setRate(r)} aria-pressed={rate === r} data-testid={`story-rate-${r}`}>
              {r}x
            </button>
          ))}
          <button type="button" className={secondaryButton} onClick={restart} data-testid="story-restart">
            <RotateCcw className="h-4 w-4" aria-hidden="true" /> Ulang
          </button>
          <button type="button" className={secondaryButton} onClick={onClose} data-testid="story-close">
            Tutup
          </button>
        </div>
      </header>

      {!done ? (
        <div className="h-[68vh] min-h-[380px]" data-testid="story-stage">
          <Stage
            step={step}
            stepKey={stepKey}
            takeover={takeover}
            onToggleTakeover={() => setTakeover((t) => !t)}
            onStepSettled={onSettled}
            onStepDone={onDone}
            onCaption={(_key, cap) => setCaption(story.captions[cap] ?? null)}
            onReadyTimeout={onReadyTimeout}
            paused={paused}
            rate={rate}
            caption={null}
          />
        </div>
      ) : null}

      <div role="status" aria-live="polite" className="min-h-[3rem] rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900" data-testid="story-caption">
        {done ? "Cerita selesai." : caption ?? "Memuat layar modul…"}
      </div>

      {done ? (
        <div className="space-y-2" data-testid="story-done" data-fallbacks={fallbacks}>
          <p className="text-sm font-semibold text-emerald-900">
            Cerita selesai. Fallback: <span data-testid="story-fallbacks">{fallbacks}</span>
          </p>
          {fallbackLog.length > 0 ? (
            <ul className="list-disc pl-5 text-xs text-red-800" data-testid="story-fallback-log">
              {fallbackLog.map((line, i) => (
                <li key={`${line}-${i}`}>{line}</li>
              ))}
            </ul>
          ) : null}
          <Link href={story.pages[0].route} className="inline-flex min-h-[44px] items-center font-semibold text-emerald-800 underline">
            Coba sendiri di modul aslinya
          </Link>
        </div>
      ) : null}
    </section>
  );
}
