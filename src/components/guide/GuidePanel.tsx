"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { CheckCircle2, Circle, RefreshCw } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { useAppMode } from "@/contexts/AppModeContext";
import { apiMode, primaryButton, secondaryButton } from "@/components/postdisaster/ui";
import { MISSION_MODULES, missionStatus, moduleProgress } from "@/lib/guide/missions";
import { MODULE_STORIES, storyDurationMs, type ModuleStory } from "@/lib/guide/stories";
import { OPEN_PALETTE_EVENT } from "./CommandPalette";
import { useGuideProgress } from "./useGuideProgress";

// Pemutar memuat iframe + mesin tur: dimuat dinamis hanya saat cerita diputar (I-18).
const ModuleStoryPlayer = dynamic(() => import("./ModuleStoryPlayer").then((m) => m.ModuleStoryPlayer), {
  ssr: false,
  loading: () => <p className="text-sm text-slate-700">Menyiapkan pemutar cerita…</p>,
});

export function GuidePanel() {
  const { mode } = useMdis();
  const { setMode } = useAppMode();
  const m = apiMode(mode);
  const { snapshot, refresh, toggleManual } = useGuideProgress(m);
  const [playing, setPlaying] = useState<ModuleStory | null>(null);

  return (
    <section data-testid="bantuan-page" className="mx-auto max-w-5xl space-y-6 px-3">
      <header className="space-y-2">
        <h1 className="text-xl font-bold text-slate-900">
          Bantuan: Misi Terpandu &amp; Cerita Modul{" "}
          <span data-testid="guide-mode-badge" className="ml-1 rounded border border-slate-400 px-2 py-0.5 align-middle text-xs font-bold text-slate-800">
            {m === "live" ? "LIVE" : "SIMULASI"}
          </span>
        </h1>
        <p className="text-sm text-slate-700">
          Pelajari tiap modul lewat misi singkat yang selesai otomatis dari keadaan nyata, atau putar cerita 60-90 detik yang dimainkan oleh mesin Tur 20 Bab. Tidak ada yang memblokir pemakaian. Tekan <kbd className="rounded border border-slate-400 bg-white px-1 text-xs">Ctrl</kbd>+<kbd className="rounded border border-slate-400 bg-white px-1 text-xs">K</kbd> kapan saja untuk Palet Perintah.
        </p>
        <button type="button" className={secondaryButton} onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))} data-testid="guide-open-palette">
          Buka Palet Perintah
        </button>
      </header>

      <section id="misi" aria-labelledby="misi-title" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="guide-missions">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="misi-title" className="text-base font-bold text-slate-900">
            Misi Terpandu
          </h2>
          <button type="button" className={secondaryButton} onClick={() => void refresh()} data-testid="guide-refresh">
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Periksa ulang
          </button>
        </div>
        <p className="text-xs text-slate-700">
          Selesai otomatis bila halaman sudah Anda buka di perangkat ini atau keadaannya nyata terdeteksi. Misi bertanda &quot;hanya manual&quot; tidak dapat dideteksi pada mode ini.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {MISSION_MODULES.map((module) => {
            const progress = moduleProgress(module, snapshot);
            return (
              <article key={module.id} className="space-y-2 rounded-lg border border-slate-200 p-3" data-testid={`guide-module-${module.id}`}>
                <h3 className="text-sm font-bold text-slate-900">
                  {module.title}{" "}
                  <span className="text-xs font-semibold text-slate-700" data-testid={`guide-progress-${module.id}`} data-done={progress.done} data-total={progress.total}>
                    ({progress.done}/{progress.total} selesai)
                  </span>
                </h3>
                <ul className="space-y-2">
                  {module.missions.map((mission) => {
                    const status = missionStatus(mission, snapshot);
                    return (
                      <li key={mission.id} className="flex items-start gap-2 text-sm" data-testid={`mission-${mission.id}`} data-done={status.done ? "true" : "false"}>
                        {status.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />}
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-900">
                            <Link href={mission.route} className="underline">
                              {mission.title}
                            </Link>{" "}
                            <span className="text-xs font-normal text-slate-700" data-testid={`mission-${mission.id}-status`}>
                              {status.done ? (status.source === "otomatis" ? "selesai (otomatis)" : "selesai (manual)") : status.detectable ? "belum" : "hanya manual"}
                            </span>
                          </p>
                          <p className="text-xs text-slate-700">{mission.hint}</p>
                        </div>
                        <button type="button" className={`${secondaryButton} min-w-[44px] px-2 text-xs`} onClick={() => toggleManual(mission.id)} aria-pressed={snapshot.manual.includes(mission.id)} data-testid={`mission-toggle-${mission.id}`}>
                          {snapshot.manual.includes(mission.id) ? "Batalkan tanda" : "Tandai selesai"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </article>
            );
          })}
        </div>
      </section>

      <section id="cerita" aria-labelledby="cerita-title" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="guide-stories">
        <h2 id="cerita-title" className="text-base font-bold text-slate-900">
          Cerita Modul
        </h2>
        {mode === "live" ? (
          <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" data-testid="story-live-guard">
            <p>Cerita Modul hanya diputar pada Mode Simulasi (data fiktif) agar tidak tercampur dengan pantauan Live.</p>
            <button type="button" className={primaryButton} onClick={() => setMode("simulation")} data-testid="story-activate-sim">
              Aktifkan Mode Simulasi
            </button>
          </div>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2" data-testid="story-list">
            {MODULE_STORIES.map((story) => (
              <li key={story.id} className="space-y-2 rounded-lg border border-slate-200 p-3" data-testid={`story-card-${story.id}`}>
                <h3 className="text-sm font-bold text-slate-900">{story.title}</h3>
                <p className="text-xs text-slate-700">{story.summary}</p>
                <p className="text-xs text-slate-600">Durasi sekitar {Math.round(storyDurationMs(story) / 1000)} detik</p>
                <button type="button" className={primaryButton} onClick={() => setPlaying(story)} data-testid={`story-play-${story.id}`}>
                  Putar cerita
                </button>
              </li>
            ))}
          </ul>
        )}
        {playing && mode !== "live" ? <ModuleStoryPlayer key={playing.id} story={playing} onClose={() => setPlaying(null)} /> : null}
      </section>
    </section>
  );
}
