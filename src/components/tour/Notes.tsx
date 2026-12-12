"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import {
  TOUR_BROADCAST_CHANNEL,
  formatFactValue,
  type PresenterChannelMessage,
} from "@/lib/tour/chapters";
import { requireTourIndexEntry } from "@/lib/tour/index";
import type { PresenterNotesDocument } from "@/lib/tour/presenterNotes";

/** Keadaan awal sebelum Player menyiarkan status: bab 1 dari indeks tunggal tur (N19-1). */
const BAB_PERTAMA = requireTourIndexEntry(1);

export interface NotesProps {
  initialNotes: PresenterNotesDocument;
}

interface SyncedTourState {
  connected: boolean;
  view: "chapter" | "summary";
  bab: number;
  title: string;
  targetTime: string;
  hhmm: string;
  roleId: string;
  playing: boolean;
  speed: 0.75 | 1 | 1.5;
  takeover: boolean;
  fallbacks: number;
  fingerprint: string;
  facts: Record<string, string | number | boolean | string[]>;
}

export function Notes({ initialNotes }: NotesProps) {
  const channelRef = useRef<BroadcastChannel | null>(null);
  const [activeTab, setActiveTab] = useState<"script" | "qa" | "opening">("script");
  const [state, setState] = useState<SyncedTourState>({
    connected: false,
    view: "chapter",
    bab: 1,
    title: initialNotes.chapters[0]?.title ?? BAB_PERTAMA.judul,
    targetTime: BAB_PERTAMA.waktu,
    hhmm: BAB_PERTAMA.waktu,
    roleId: "operator_diy",
    playing: false,
    speed: 1,
    takeover: false,
    fallbacks: 0,
    fingerprint: "-",
    facts: {},
  });

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(TOUR_BROADCAST_CHANNEL);
    channelRef.current = ch;

    ch.onmessage = (event: MessageEvent<PresenterChannelMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "tour:state") {
        setState({
          connected: true,
          view: msg.view,
          bab: msg.bab,
          title: msg.title,
          targetTime: msg.targetTime,
          hhmm: msg.hhmm,
          roleId: msg.roleId,
          playing: msg.playing,
          speed: msg.speed,
          takeover: msg.takeover,
          fallbacks: msg.fallbacks,
          fingerprint: msg.fingerprint,
          facts: msg.facts,
        });
      }
    };

    // Minta sinkronisasi segera dari jendela Player yang sudah terbuka
    ch.postMessage({ type: "notes:hello" } satisfies PresenterChannelMessage);

    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, []);

  const sendCommand = (
    cmd: Omit<Extract<PresenterChannelMessage, { type: "notes:command" }>, "type">
  ) => {
    channelRef.current?.postMessage({
      type: "notes:command",
      ...cmd,
    } satisfies PresenterChannelMessage);
  };

  const currentChapterNote = useMemo(
    () => initialNotes.chapters.find((c) => c.bab === state.bab) ?? initialNotes.chapters[0],
    [initialNotes.chapters, state.bab]
  );

  const highlightFactEntries = useMemo(() => {
    return Object.entries(state.facts)
      .filter(([k]) => !k.includes("."))
      .slice(0, 8);
  }, [state.facts]);

  return (
    <div
      data-testid="presenter-notes-root"
      className="mx-auto flex min-h-screen max-w-4xl flex-col gap-4 p-4 text-slate-100"
    >
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-900/90 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
              <Radio className="h-3 w-3" aria-hidden="true" />
              {state.connected ? "Tersinkronisasi (BroadcastChannel)" : "Menunggu Player Tur..."}
            </span>
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-amber-300">
              {state.hhmm} WIB · {state.speed}×
            </span>
          </div>
          <h1 className="mt-1.5 text-lg font-extrabold text-white">
            {initialNotes.title}
          </h1>
          <p className="text-xs text-slate-400">
            Audiens: {initialNotes.audience} · Sumber: <code>docs/NASKAH-PRESENTER.md</code>
          </p>
        </div>

        {/* Remote Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="presenter-cmd-prev"
            onClick={() => sendCommand({ action: "prev" })}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-700"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Sebelumnya
          </button>
          <button
            type="button"
            data-testid="presenter-cmd-play"
            onClick={() => sendCommand({ action: "togglePlay" })}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
          >
            {state.playing ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Jeda
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Putar
              </>
            )}
          </button>
          <button
            type="button"
            data-testid="presenter-cmd-next"
            onClick={() => sendCommand({ action: "next" })}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-700"
          >
            Berikutnya
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="presenter-cmd-replay"
            onClick={() => sendCommand({ action: "replay" })}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-700"
            title="Ulangi bab aktif (R)"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("script")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
            activeTab === "script"
              ? "bg-emerald-600 text-white"
              : "bg-slate-900 text-slate-300 hover:bg-slate-800"
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          Naskah Bab Aktif
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("qa")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
            activeTab === "qa"
              ? "bg-emerald-600 text-white"
              : "bg-slate-900 text-slate-300 hover:bg-slate-800"
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Q&amp;A Pimpinan MDMC PP ({initialNotes.qaItems.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("opening")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
            activeTab === "opening"
              ? "bg-emerald-600 text-white"
              : "bg-slate-900 text-slate-300 hover:bg-slate-800"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Pembukaan, What-If, &amp; Penutup
        </button>
      </div>

      {/* Main Content */}
      {activeTab === "script" && (
        <div className="space-y-4">
          {state.view === "summary" ? (
            <section
              data-testid="presenter-summary-card"
              className="rounded-xl border border-emerald-700 bg-slate-900 p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <span
                  data-testid="presenter-active-bab"
                  className="rounded bg-emerald-800 px-2.5 py-1 text-xs font-bold text-emerald-100"
                >
                  RINGKASAN 22:00
                </span>
                <span className="font-mono text-xs text-slate-400">
                  Fingerprint: {state.fingerprint.slice(0, 16)}
                </span>
              </div>
              <h2 className="text-xl font-bold text-white">
                {initialNotes.summary.heading}
              </h2>
              <div className="rounded-lg bg-slate-950 p-4 text-base leading-relaxed text-emerald-100">
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  Katakan:
                </div>
                {initialNotes.summary.katakan}
              </div>
              <div className="text-sm text-amber-200">
                <strong>Tunjukkan:</strong> {initialNotes.summary.tunjukkan}
              </div>
            </section>
          ) : (
            currentChapterNote && (
              <section
                data-testid="presenter-chapter-card"
                className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      data-testid="presenter-active-bab"
                      className="rounded bg-amber-500 px-2.5 py-1 text-xs font-extrabold text-slate-950"
                    >
                      Bab {currentChapterNote.bab} / 20 · {currentChapterNote.timeLabel} WIB
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-1 text-xs text-slate-300">
                      Peran: {currentChapterNote.peran}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-1 text-xs text-slate-300">
                      Layar: {currentChapterNote.layar}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">
                    fallbacks: {state.fallbacks}
                  </span>
                </div>

                <h2
                  data-testid="presenter-active-title"
                  className="text-xl font-extrabold text-white"
                >
                  {currentChapterNote.title}
                </h2>

                <div className="rounded-lg border border-emerald-800/70 bg-slate-950 p-4 text-base leading-relaxed text-emerald-50">
                  <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                    Katakan (Naskah Lisan):
                  </div>
                  <p data-testid="presenter-katakan-text">{currentChapterNote.katakan}</p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
                    <div className="mb-1 font-bold uppercase text-amber-400">
                      Tunjukkan di Layar:
                    </div>
                    <p className="text-slate-200">{currentChapterNote.tunjukkan}</p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
                    <div className="mb-1 font-bold uppercase text-sky-400">
                      Pesan Kunci untuk Pimpinan:
                    </div>
                    <p className="text-slate-200">{currentChapterNote.pesanKunci}</p>
                  </div>
                </div>

                {highlightFactEntries.length > 0 && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                    <div className="mb-2 text-[11px] font-bold uppercase text-slate-400">
                      Angka Fakta Tersinkronisasi (`facts.ts`):
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {highlightFactEntries.map(([k, v]) => (
                        <span
                          key={k}
                          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px]"
                        >
                          <span className="text-slate-400">{k}: </span>
                          <strong className="text-emerald-300">
                            {formatFactValue(k, v)}
                          </strong>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )
          )}

          {/* Daftar Lompat Cepat 20 Bab */}
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">
              Lompat Bab dari Layar Presenter
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {initialNotes.chapters.map((ch) => (
                <button
                  key={ch.bab}
                  type="button"
                  onClick={() => sendCommand({ action: "goto", bab: ch.bab })}
                  className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition ${
                    state.view === "chapter" && state.bab === ch.bab
                      ? "border-amber-400 bg-amber-500/20 font-bold text-amber-200"
                      : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  <span className="font-mono text-emerald-400">#{ch.bab}</span>{" "}
                  {ch.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "qa" && (
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-3">
          <h2 className="text-base font-bold text-white">
            Pertanyaan Kritis Pimpinan MDMC PP &amp; Jawaban Tegas
          </h2>
          <div className="space-y-3">
            {initialNotes.qaItems.map((item, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-slate-800 bg-slate-950 p-3.5 text-xs space-y-1.5"
              >
                <div className="font-bold text-amber-300">{item.question}</div>
                <p className="leading-relaxed text-slate-200">{item.answer}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeTab === "opening" && (
        <section className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-2">
            <h2 className="text-sm font-bold uppercase text-emerald-400">
              Naskah Pembukaan (2 Menit)
            </h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-200">
              {initialNotes.openingScript}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-2">
            <h2 className="text-sm font-bold uppercase text-amber-400">
              Demonstrasi Opsional: What-If Kelas A (Nasional)
            </h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-200">
              {initialNotes.whatIfNotes}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-2">
            <h2 className="text-sm font-bold uppercase text-sky-400">
              Naskah Penutup &amp; 3 Permintaan Persetujuan (5 Menit)
            </h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-200">
              {initialNotes.closingScript}
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
