"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FileDown, GraduationCap } from "lucide-react";
import { DasarAturan } from "@/components/DasarAturan";
import { useMdis } from "@/components/shell/MdisProvider";

const inputClass =
  "min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";
const primaryButton =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white transition hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButton =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

interface Scenario {
  scenarioId: string;
  hazard: string;
  scenarioName: string;
  location: string;
  severity: string;
}
interface ExerciseRow {
  id: string;
  scenarioId: string;
  variation: number;
  status: "berjalan" | "selesai";
  currentIndex: number;
}
interface ListResponse {
  ok: boolean;
  scenarios: Scenario[];
  variations: number[];
  exercises: ExerciseRow[];
}
interface PublicOption {
  id: string;
  label: string;
  correct?: boolean;
  violation?: string | null;
}
interface Inject {
  index: number;
  atMinute: number;
  title: string;
  body: string;
  prompt: string;
  ruleDecision: string;
  options: PublicOption[];
}
interface Scorecard {
  decisions: number;
  total: number;
  accuracy: number;
  communication: number;
  compliance: number;
  speed: number;
  ruleUse: number;
  violations: number;
  score: number;
}
interface ViewResponse {
  ok: boolean;
  exercise: ExerciseRow;
  scenarioName: string;
  clockMinute: number;
  injects: Inject[];
  decisions: Array<{ injectIndex: number; optionId: string; violation: string | null }>;
  totalInjects: number;
  scorecard: Scorecard | null;
}

const SCORE_ROWS: Array<[keyof Scorecard, string, string]> = [
  ["accuracy", "Ketepatan keputusan", "30%"],
  ["communication", "Ketepatan jalur komunikasi", "25%"],
  ["compliance", "Kepatuhan larangan instruksi/aturan", "20%"],
  ["speed", "Kecepatan (diputuskan sebelum inject berikutnya)", "15%"],
  ["ruleUse", "Penggunaan dasar aturan", "10%"],
];

export function ExercisePanel() {
  const { mode, setMode, sessionReady, apiFetch } = useMdis();
  const [list, setList] = useState<ListResponse | null>(null);
  const [view, setView] = useState<ViewResponse | null>(null);
  const [scenarioId, setScenarioId] = useState("");
  const [variation, setVariation] = useState(1);
  const [choice, setChoice] = useState<Record<number, string>>({});
  const [ruleSeen, setRuleSeen] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const loadList = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/exercise", { cache: "no-store" });
      const body = (await res.json()) as ListResponse;
      if (res.ok && body.ok) {
        setList(body);
        setScenarioId((prev) => prev || body.scenarios[0]?.scenarioId || "");
      }
    } catch {
      setMessage({ tone: "error", text: "Daftar skenario belum dapat dimuat." });
    }
  }, []);

  const loadView = useCallback(async (id: string) => {
    const res = await fetch(`/api/v1/exercise/${encodeURIComponent(id)}`, { cache: "no-store" });
    const body = (await res.json()) as ViewResponse;
    if (res.ok && body.ok) setView(body);
  }, []);

  useEffect(() => {
    if (!sessionReady) return;
    void loadList();
  }, [loadList, sessionReady]);

  async function call(path: string, method: string, payload?: unknown): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
    const res = await apiFetch(path, { method, headers: { "content-type": "application/json" }, body: payload === undefined ? undefined : JSON.stringify(payload) });
    return { ok: res.ok, status: res.status, body: (await res.json()) as Record<string, unknown> };
  }

  async function start() {
    if (busy || !scenarioId) return;
    setBusy(true);
    setMessage(null);
    try {
      const out = await call("/api/v1/exercise", "POST", { scenarioId, variation });
      if (out.ok) {
        const exercise = out.body.exercise as ExerciseRow;
        setChoice({});
        setRuleSeen({});
        await loadView(exercise.id);
        setMessage({ tone: "ok", text: "Latihan dimulai." });
      } else setMessage({ tone: "error", text: String(out.body.error ?? "Permintaan gagal.") });
    } finally {
      setBusy(false);
    }
  }

  async function act(path: string, okText: string, payload?: unknown) {
    if (busy || !view) return;
    setBusy(true);
    setMessage(null);
    try {
      const out = await call(path, "POST", payload);
      setMessage(out.ok ? { tone: "ok", text: okText } : { tone: "error", text: String(out.body.error ?? "Permintaan gagal.") });
      await loadView(view.exercise.id);
    } finally {
      setBusy(false);
    }
  }

  async function resume(id: string) {
    setChoice({});
    setRuleSeen({});
    setMessage(null);
    await loadView(id);
  }

  if (mode === "live") {
    return (
      <section data-testid="latihan-page" className="mx-auto max-w-3xl space-y-3 px-3">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <GraduationCap className="h-5 w-5" aria-hidden="true" /> Mode Latihan (tabletop)
        </h1>
        <p data-testid="latihan-live-notice" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          Mode Latihan hanya berjalan pada <strong>Mode Simulasi</strong> dan tidak menyentuh data Live. Beralihlah ke Mode Simulasi untuk berlatih.
        </p>
        <button type="button" className={primaryButton} onClick={() => setMode("simulasi")} data-testid="latihan-switch-sim">
          Beralih ke Mode Simulasi
        </button>
      </section>
    );
  }

  const latest = view?.injects[view.injects.length - 1];
  const finished = view?.exercise.status === "selesai";
  const decisionOf = (index: number) => view?.decisions.find((d) => d.injectIndex === index);

  return (
    <section data-testid="latihan-page" className="mx-auto max-w-3xl space-y-5 px-3">
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <GraduationCap className="h-5 w-5" aria-hidden="true" /> Mode Latihan (tabletop)
          <span className="rounded border border-slate-400 px-2 py-0.5 text-xs font-bold text-slate-800">SIMULASI</span>
        </h1>
        <p className="text-sm text-slate-700">
          Latihan berpemandu di atas skenario simulasi: inject dirilis bertahap dan sistem mencatat jalur keputusan. Terisolasi dari data Live dan tidak mengubah
          dunia simulasi. Kelas Respons yang dipilih adalah usulan <strong>Internal MDMC (usulan)</strong>, bukan status resmi.
        </p>
      </header>

      <div role="status" aria-live="polite" data-testid="latihan-message">
        {message && (
          <p role={message.tone === "error" ? "alert" : undefined} className={message.tone === "ok" ? "text-sm font-semibold text-emerald-800" : "text-sm font-semibold text-red-800"}>
            {message.text}
          </p>
        )}
      </div>

      {!view && list && (
        <div data-testid="latihan-setup" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-bold text-slate-900">Pilih skenario</h2>
          <label className="block text-sm font-semibold text-slate-800">
            Skenario
            <select className={`${inputClass} mt-1 block w-full`} value={scenarioId} onChange={(e) => setScenarioId(e.target.value)} data-testid="latihan-scenario">
              {list.scenarios.map((s) => (
                <option key={s.scenarioId} value={s.scenarioId}>
                  {s.scenarioName} ({s.location})
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold text-slate-800">
            Variasi
            <select className={`${inputClass} mt-1 block w-full`} value={variation} onChange={(e) => setVariation(Number(e.target.value))} data-testid="latihan-variation">
              {list.variations.map((v) => (
                <option key={v} value={v}>
                  Variasi {v}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className={primaryButton} disabled={busy} onClick={() => void start()} data-testid="latihan-start">
            Mulai latihan
          </button>
          {list.exercises.length > 0 && (
            <div className="pt-2">
              <h3 className="text-sm font-bold text-slate-900">Latihan terakhir</h3>
              <ul className="mt-1 space-y-1 text-sm">
                {list.exercises.map((ex) => (
                  <li key={ex.id} className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-800">
                      {ex.id} | {ex.status}
                    </span>
                    <button type="button" className={secondaryButton} onClick={() => void resume(ex.id)}>
                      Buka
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {view && (
        <div data-testid="latihan-run" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-900 p-4 text-white">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-300">{view.scenarioName}</p>
              <p data-testid="latihan-clock" className="text-3xl font-extrabold tabular-nums">
                T+{view.clockMinute} menit
              </p>
            </div>
            <p className="text-sm text-slate-200">
              Inject {Math.min(view.exercise.currentIndex + 1, view.totalInjects)} dari {view.totalInjects}
              {finished ? " | selesai" : ""}
            </p>
          </div>

          {view.injects.map((inject) => {
            const decision = decisionOf(inject.index);
            const isLatest = latest?.index === inject.index;
            return (
              <article key={inject.index} data-testid={`inject-${inject.index}`} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
                <h2 className="text-base font-bold text-slate-900">
                  T+{inject.atMinute}: {inject.title}
                </h2>
                <p className="text-sm text-slate-800">{inject.body}</p>
                <fieldset className="space-y-1" disabled={Boolean(decision) || finished || !isLatest}>
                  <legend className="text-sm font-semibold text-slate-900">{inject.prompt}</legend>
                  {inject.options.map((option) => (
                    <label key={option.id} className="flex min-h-[44px] items-center gap-2 text-sm text-slate-900">
                      <input
                        type="radio"
                        className="h-5 w-5"
                        name={`inject-${inject.index}`}
                        checked={(decision ? decision.optionId : choice[inject.index]) === option.id}
                        onChange={() => setChoice((prev) => ({ ...prev, [inject.index]: option.id }))}
                        data-testid={`option-${inject.index}-${option.id}`}
                      />
                      <span>
                        {option.label}
                        {finished && option.correct ? " (tepat)" : ""}
                        {finished && option.violation ? " (melanggar aturan)" : ""}
                      </span>
                    </label>
                  ))}
                </fieldset>
                {decision?.violation && <p className="text-sm font-semibold text-red-800">Pilihan ini melanggar aturan dan dihitung sebagai kesalahan.</p>}
                {isLatest && !finished && (
                  <>
                    <details
                      onToggle={(event) => {
                        if ((event.currentTarget as HTMLDetailsElement).open) setRuleSeen((prev) => ({ ...prev, [inject.index]: true }));
                      }}
                    >
                      <summary className="min-h-[44px] cursor-pointer py-2 text-sm font-semibold text-emerald-800 underline" data-testid={`rule-toggle-${inject.index}`}>
                        Lihat dasar aturan
                      </summary>
                      <DasarAturan decision={inject.ruleDecision} compact />
                    </details>
                    <button
                      type="button"
                      className={primaryButton}
                      disabled={busy || Boolean(decision) || !choice[inject.index]}
                      onClick={() =>
                        void act(`/api/v1/exercise/${encodeURIComponent(view.exercise.id)}/decide`, "Keputusan dicatat.", {
                          injectIndex: inject.index,
                          optionId: choice[inject.index],
                          viewedRule: ruleSeen[inject.index] === true,
                        })
                      }
                      data-testid={`decide-${inject.index}`}
                    >
                      Putuskan
                    </button>
                  </>
                )}
              </article>
            );
          })}

          {!finished && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={secondaryButton}
                disabled={busy || view.exercise.currentIndex >= view.totalInjects - 1}
                onClick={() => void act(`/api/v1/exercise/${encodeURIComponent(view.exercise.id)}/advance`, "Inject berikutnya dirilis.")}
                data-testid="latihan-advance"
              >
                Rilis inject berikutnya
              </button>
              <button type="button" className={primaryButton} disabled={busy} onClick={() => void act(`/api/v1/exercise/${encodeURIComponent(view.exercise.id)}/finish`, "Latihan selesai.")} data-testid="latihan-finish">
                Selesaikan latihan
              </button>
            </div>
          )}

          {finished && view.scorecard && (
            <section data-testid="latihan-scorecard" className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4">
              <h2 className="text-base font-bold text-slate-900">Lembar penilaian</h2>
              <p className="text-3xl font-extrabold text-slate-900" data-testid="latihan-score">
                {view.scorecard.score} / 100
              </p>
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Nilai per dimensi</caption>
                <thead>
                  <tr>
                    <th scope="col" className="py-1">Dimensi</th>
                    <th scope="col" className="py-1">Nilai</th>
                    <th scope="col" className="py-1">Bobot</th>
                  </tr>
                </thead>
                <tbody>
                  {SCORE_ROWS.map(([key, label, weight]) => (
                    <tr key={key}>
                      <td className="py-1">{label}</td>
                      <td className="py-1 font-semibold">{view.scorecard?.[key]}</td>
                      <td className="py-1">{weight}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-sm text-slate-800">Pelanggaran aturan: {view.scorecard.violations}. Kunci jawaban latihan adalah usulan internal, bukan status resmi.</p>
              <div className="flex flex-wrap gap-2">
                <a className={secondaryButton} href={`/api/v1/exercise/${encodeURIComponent(view.exercise.id)}/report?format=pdf`} data-testid="latihan-report-pdf">
                  <FileDown className="h-4 w-4" aria-hidden="true" /> Laporan PDF
                </a>
                <a className={secondaryButton} href={`/api/v1/exercise/${encodeURIComponent(view.exercise.id)}/report?format=docx`} data-testid="latihan-report-docx">
                  <FileDown className="h-4 w-4" aria-hidden="true" /> Laporan DOCX
                </a>
              </div>
            </section>
          )}

          <button
            type="button"
            className={secondaryButton}
            onClick={() => {
              setView(null);
              setMessage(null);
              void loadList();
            }}
            data-testid="latihan-reset"
          >
            Ulang dengan skenario lain
          </button>
        </div>
      )}
    </section>
  );
}