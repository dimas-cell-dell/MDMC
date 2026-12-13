"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Headphones, RefreshCw, Search, Square } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { useTourNarrator } from "@/hooks/useTourNarrator";
import { BRIEFING_SECTIONS, type Briefing, type BriefingItem, type SourceRef } from "@/lib/briefing/types";
import { inputClass, primaryButton, secondaryButton } from "@/components/postdisaster/ui";

interface AskExample {
  id: string;
  label: string;
  example: string;
}
interface AskResultJson {
  ok: boolean;
  templateId: string | null;
  answer: string;
  sources: SourceRef[];
  suggestions: string[];
  note?: string;
}

function SourceLinks({ sources }: { sources: readonly SourceRef[] }) {
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600" data-testid="briefing-sources">
      <span className="font-semibold">Sumber:</span>
      {sources.map((source) => (
        <Link key={`${source.href}-${source.label}`} href={source.href} className="inline-flex min-h-[44px] items-center text-emerald-800 underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
          {source.label}
        </Link>
      ))}
    </p>
  );
}

function ItemCard({ item }: { item: BriefingItem }) {
  return (
    <li className="rounded-lg border border-slate-200 bg-white p-3" data-testid={`briefing-item-${item.id}`}>
      {item.internal && item.official ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-md border border-sky-300 bg-sky-50 p-3" data-testid="briefing-col-internal">
            <p className="inline-block rounded border border-sky-700 px-2 py-0.5 text-xs font-bold text-sky-900">{item.internal.badge}</p>
            <p className="mt-2 text-sm text-slate-900">{item.internal.text}</p>
          </div>
          <div className="rounded-md border border-slate-300 bg-slate-50 p-3" data-testid="briefing-col-official">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-700">{item.official.columnTitle}</p>
            <p className="mt-2 text-sm text-slate-900">{item.official.text}</p>
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-900">{item.text}</p>
      )}
      {item.basis ? (
        <p className="mt-1 text-xs text-slate-600">
          <span className="font-semibold">Dasar penilaian:</span> {item.basis}
        </p>
      ) : null}
      <SourceLinks sources={item.sources} />
    </li>
  );
}

export function BriefingPanel() {
  const { mode } = useMdis();
  const apiMode = mode === "live" ? "live" : "simulation";
  const [listening, setListening] = useState(false);
  const narrator = useTourNarrator({ initialEnabled: true, onNarrationComplete: () => setListening(false) });
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [examples, setExamples] = useState<AskExample[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<AskResultJson | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/briefing?mode=${apiMode}`, { cache: "no-store" });
      const body = (await res.json()) as { ok: boolean; briefing: Briefing; askExamples: AskExample[] };
      if (!res.ok || !body.ok) throw new Error("Briefing belum dapat dimuat.");
      setBriefing(body.briefing);
      setExamples(body.askExamples);
    } catch {
      setError("Briefing belum dapat dimuat. Coba lagi beberapa saat.");
    } finally {
      setLoading(false);
    }
  }, [apiMode]);

  useEffect(() => {
    narrator.stop();
    setListening(false);
    setResult(null);
    void load();
    // `narrator.stop` stabil; dimuat ulang hanya saat mode berganti.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  function listen() {
    if (!briefing || briefing.sentences.length === 0) return;
    setListening(true);
    narrator.speakSentences(briefing.sentences, "custom");
  }
  function stopListening() {
    narrator.stop();
    setListening(false);
  }

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed || asking) return;
    setAsking(true);
    setResult(null);
    try {
      const res = await fetch("/api/v1/briefing/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: trimmed, mode: apiMode }),
      });
      const body = (await res.json()) as { ok: boolean; result?: AskResultJson; error?: string };
      if (res.ok && body.ok && body.result) setResult(body.result);
      else setResult({ ok: false, templateId: null, answer: body.error ?? "Pertanyaan belum dapat diproses.", sources: [], suggestions: [] });
    } catch {
      setResult({ ok: false, templateId: null, answer: "Pertanyaan belum dapat diproses. Coba lagi.", sources: [], suggestions: [] });
    } finally {
      setAsking(false);
    }
  }

  const sectionsWithItems = BRIEFING_SECTIONS.map((section) => ({ section, items: briefing?.items.filter((item) => item.section === section.id) ?? [] })).filter((entry) => entry.items.length > 0);
  const showSubtitle = listening && narrator.subtitleVisible && narrator.currentSentence.length > 0;

  return (
    <section data-testid="briefing-page" className="mx-auto max-w-4xl space-y-5 px-3">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold text-slate-900" data-testid="briefing-title">
            {briefing?.title ?? "Briefing Pagi Ketua MDMC"}
          </h1>
          {briefing ? (
            <span className="rounded border border-slate-700 px-2 py-0.5 text-xs font-bold text-slate-800" data-testid="briefing-data-label">
              {briefing.dataLabel}
            </span>
          ) : null}
        </div>
        <p className="text-sm text-slate-700">
          Ringkasan harian yang disusun otomatis dari data aplikasi. Setiap butir bertaut ke modul sumbernya. Tingkat Siaga dan Kelas Respons adalah usulan internal MDMC dan tidak pernah menggantikan Status Resmi pemerintah.
        </p>
        <div className="flex flex-wrap gap-2">
          {listening ? (
            <button type="button" className={secondaryButton} onClick={stopListening} data-testid="briefing-stop">
              <Square className="h-4 w-4" aria-hidden="true" /> Hentikan
            </button>
          ) : (
            <button type="button" className={primaryButton} onClick={listen} disabled={!briefing || briefing.sentences.length === 0} data-testid="briefing-listen">
              <Headphones className="h-4 w-4" aria-hidden="true" /> Dengarkan
            </button>
          )}
          <button type="button" className={secondaryButton} onClick={() => void load()} disabled={loading} data-testid="briefing-refresh">
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Perbarui
          </button>
        </div>
        <div role="status" aria-live="polite" data-testid="briefing-subtitle" className={showSubtitle ? "rounded-lg bg-slate-900 p-3 text-sm text-white" : "sr-only"}>
          {showSubtitle ? narrator.currentSentence : ""}
        </div>
        {listening && !narrator.speechSupported ? <p className="text-xs text-slate-600">Narasi teks aktif.</p> : null}
      </header>

      {error ? (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900" data-testid="briefing-error">
          {error}
        </p>
      ) : null}

      <div className="space-y-4" data-testid="briefing-sections">
        {sectionsWithItems.map(({ section, items }) => (
          <section key={section.id} aria-labelledby={`briefing-h-${section.id}`} data-testid={`briefing-section-${section.id}`}>
            <h2 id={`briefing-h-${section.id}`} className="mb-2 text-base font-bold text-slate-900">
              {section.title}
            </h2>
            <ul className="space-y-2">
              {items.map((item) => (
                <ItemCard key={item.id} item={item} />
              ))}
            </ul>
          </section>
        ))}
        {briefing && briefing.held.length > 0 ? (
          <section aria-labelledby="briefing-h-held" data-testid="briefing-held">
            <h2 id="briefing-h-held" className="mb-2 text-base font-bold text-slate-900">
              Bagian ditahan (data belum tersedia)
            </h2>
            <ul className="space-y-2">
              {briefing.held.map((held) => (
                <li key={held.section} className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-sm text-slate-800" data-testid={`briefing-held-${held.section}`}>
                  <span className="font-semibold">{held.title}:</span> {held.reason}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      <section aria-labelledby="briefing-ask-h" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="briefing-ask">
        <h2 id="briefing-ask-h" className="text-base font-bold text-slate-900">
          Tanya Data
        </h2>
        <p className="text-sm text-slate-700">Pertanyaan dijawab dari data yang sama dengan briefing, selalu disertai sumber. Pertanyaan di luar cakupan tidak dijawab dengan karangan.</p>
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            void ask(question);
          }}
        >
          <label className="flex-1 text-sm font-semibold text-slate-800">
            Pertanyaan
            <input className={inputClass} value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={300} placeholder="Contoh: Wilayah mana yang paling berisiko?" data-testid="briefing-ask-input" />
          </label>
          <button type="submit" className={`${primaryButton} sm:self-end`} disabled={asking || question.trim().length === 0} data-testid="briefing-ask-submit">
            <Search className="h-4 w-4" aria-hidden="true" /> Tanya
          </button>
        </form>
        <div className="flex flex-wrap gap-2" data-testid="briefing-ask-examples">
          {examples.slice(0, 6).map((example) => (
            <button
              key={example.id}
              type="button"
              className={secondaryButton}
              onClick={() => {
                setQuestion(example.example);
                void ask(example.example);
              }}
            >
              {example.label}
            </button>
          ))}
        </div>
        <div role="status" aria-live="polite" data-testid="briefing-ask-result">
          {result ? (
            <div className={`rounded-lg border p-3 text-sm ${result.ok ? "border-emerald-300 bg-emerald-50" : "border-amber-300 bg-amber-50"}`}>
              <p className="text-slate-900" data-testid="briefing-ask-answer">
                {result.answer}
              </p>
              {result.note ? <p className="mt-1 text-xs text-slate-700">{result.note}</p> : null}
              {result.sources.length > 0 ? <SourceLinks sources={result.sources} /> : null}
              {result.suggestions.length > 0 ? (
                <div className="mt-2 space-y-1">
                  <p className="text-xs font-semibold text-slate-700">Coba tanyakan:</p>
                  <div className="flex flex-wrap gap-2">
                    {result.suggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        className={secondaryButton}
                        onClick={() => {
                          setQuestion(suggestion);
                          void ask(suggestion);
                        }}
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>
    </section>
  );
}
