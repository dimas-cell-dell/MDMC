"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { SUS_ITEMS, USABILITY_GROUPS, USABILITY_TASKS, type UsabilityGroup } from "@/lib/usability/sus";

const inputClass =
  "mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";
const primaryButton =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white transition hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButton =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

const GROUP_LABEL: Record<UsabilityGroup, string> = {
  pengurus: "Pengurus",
  relawan: "Relawan",
  lainnya: "Lainnya",
  tidak_disebut: "Tidak ingin menyebutkan",
};
const SCALE = ["Sangat tidak setuju", "Tidak setuju", "Netral", "Setuju", "Sangat setuju"];

interface TaskState {
  startedAt: number | null;
  seconds: number | null;
  success: boolean | null;
}

const EMPTY_TASK: TaskState = { startedAt: null, seconds: null, success: null };

export function UsabilityStudy() {
  const [consent, setConsent] = useState(false);
  const [group, setGroup] = useState<UsabilityGroup>("tidak_disebut");
  const [tasks, setTasks] = useState<Record<string, TaskState>>({});
  const [answers, setAnswers] = useState<number[]>(() => Array.from({ length: SUS_ITEMS.length }, () => 0));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [score, setScore] = useState<number | null>(null);

  const taskOf = (id: string): TaskState => tasks[id] ?? EMPTY_TASK;
  const setTask = (id: string, patch: Partial<TaskState>) => setTasks((prev) => ({ ...prev, [id]: { ...(prev[id] ?? EMPTY_TASK), ...patch } }));

  function finishTask(id: string, success: boolean) {
    const current = taskOf(id);
    if (current.startedAt === null) return;
    setTask(id, { seconds: Math.min(3600, Math.max(0, Math.round((Date.now() - current.startedAt) / 1000))), success, startedAt: null });
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!consent) {
      setMessage({ tone: "error", text: "Centang persetujuan partisipasi terlebih dahulu." });
      return;
    }
    if (answers.some((a) => a === 0)) {
      setMessage({ tone: "error", text: "Jawab seluruh 10 butir kuesioner SUS." });
      return;
    }
    const done = USABILITY_TASKS.filter((t) => taskOf(t.id).seconds !== null && taskOf(t.id).success !== null).map((t) => ({
      taskId: t.id,
      seconds: taskOf(t.id).seconds as number,
      success: taskOf(t.id).success as boolean,
    }));
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/v1/usability", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ consent, group, answers, tasks: done }) });
      const body = (await res.json()) as { ok: boolean; susScore?: number; error?: string };
      if (res.ok && body.ok && typeof body.susScore === "number") {
        setScore(body.susScore);
        setMessage({ tone: "ok", text: "Terima kasih. Jawaban Anda tersimpan tanpa identitas." });
      } else setMessage({ tone: "error", text: body.error ?? "Pengiriman gagal." });
    } catch {
      setMessage({ tone: "error", text: "Pengiriman gagal. Periksa koneksi lalu coba lagi." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section data-testid="uji-pengguna-page" className="mx-auto max-w-3xl space-y-5 px-3">
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <ClipboardCheck className="h-5 w-5" aria-hidden="true" /> Uji Pengguna
        </h1>
        <p className="text-sm text-slate-700">
          Sesi uji untuk pengurus dan relawan: kerjakan beberapa tugas (waktu dan keberhasilan dicatat), lalu isi kuesioner SUS. Jawaban disimpan <strong>anonim</strong>
          (tanpa nama atau kontak). Hasil dari data simulasi <strong>bukan</strong> bukti kesiapan operasional. Lihat ringkasan di{" "}
          <Link href="/kesiapan-pilot" className="font-semibold text-emerald-800 underline">
            Kesiapan Pilot
          </Link>
          .
        </p>
      </header>

      <div role="status" aria-live="polite" data-testid="uji-message">
        {message && (
          <p role={message.tone === "error" ? "alert" : undefined} className={message.tone === "ok" ? "text-sm font-semibold text-emerald-800" : "text-sm font-semibold text-red-800"}>
            {message.text}
          </p>
        )}
      </div>

      {score !== null ? (
        <p data-testid="uji-score" className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-lg font-bold text-slate-900">
          Skor SUS Anda: {score} / 100
        </p>
      ) : (
        <form onSubmit={(event) => void submit(event)} className="space-y-5" data-testid="uji-form">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <label className="flex min-h-[44px] items-start gap-2 text-sm text-slate-900">
              <input type="checkbox" className="mt-1 h-5 w-5" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="uji-consent" />
              <span>Saya setuju berpartisipasi. Saya memahami jawaban disimpan anonim dan hanya dipakai untuk memperbaiki sistem.</span>
            </label>
            <label className="block text-sm font-semibold text-slate-800">
              Kelompok (opsional)
              <select className={inputClass} value={group} onChange={(e) => setGroup(e.target.value as UsabilityGroup)} data-testid="uji-group">
                {USABILITY_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {GROUP_LABEL[g]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <section aria-labelledby="uji-tugas-h" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <h2 id="uji-tugas-h" className="text-base font-bold text-slate-900">
              Tugas
            </h2>
            <ol className="space-y-3">
              {USABILITY_TASKS.map((task) => {
                const state = taskOf(task.id);
                return (
                  <li key={task.id} data-testid={`uji-task-${task.id}`} className="space-y-1 rounded-lg border border-slate-200 p-3 text-sm">
                    <p className="font-semibold text-slate-900">{task.title}</p>
                    <p className="text-slate-700">{task.instruction}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {state.startedAt === null && state.seconds === null && (
                        <button type="button" className={secondaryButton} onClick={() => setTask(task.id, { startedAt: Date.now() })} data-testid={`uji-start-${task.id}`}>
                          Mulai tugas
                        </button>
                      )}
                      {state.startedAt !== null && (
                        <>
                          <button type="button" className={primaryButton} onClick={() => finishTask(task.id, true)} data-testid={`uji-ok-${task.id}`}>
                            Berhasil
                          </button>
                          <button type="button" className={secondaryButton} onClick={() => finishTask(task.id, false)} data-testid={`uji-fail-${task.id}`}>
                            Tidak berhasil
                          </button>
                          <span className="text-slate-600">Pencatat waktu berjalan...</span>
                        </>
                      )}
                      {state.seconds !== null && (
                        <>
                          <span data-testid={`uji-result-${task.id}`} className="font-semibold text-slate-900">
                            {state.success ? "Berhasil" : "Tidak berhasil"} dalam {state.seconds} detik
                          </span>
                          <button type="button" className={secondaryButton} onClick={() => setTasks((prev) => ({ ...prev, [task.id]: EMPTY_TASK }))}>
                            Ulangi
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <section aria-labelledby="uji-sus-h" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <h2 id="uji-sus-h" className="text-base font-bold text-slate-900">
              Kuesioner SUS
            </h2>
            {SUS_ITEMS.map((item, index) => (
              <fieldset key={item} className="space-y-1">
                <legend className="text-sm font-semibold text-slate-900">
                  {index + 1}. {item}
                </legend>
                <div className="flex flex-wrap gap-x-4">
                  {SCALE.map((label, value) => (
                    <label key={label} className="flex min-h-[44px] items-center gap-2 text-sm text-slate-800">
                      <input
                        type="radio"
                        className="h-5 w-5"
                        name={`sus-${index}`}
                        checked={answers[index] === value + 1}
                        onChange={() => setAnswers((prev) => prev.map((a, i) => (i === index ? value + 1 : a)))}
                        data-testid={`sus-${index}-${value + 1}`}
                      />
                      <span>
                        {value + 1} <span className="text-slate-600">({label})</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </section>

          <button type="submit" className={primaryButton} disabled={busy} data-testid="uji-submit">
            Kirim jawaban
          </button>
        </form>
      )}
    </section>
  );
}