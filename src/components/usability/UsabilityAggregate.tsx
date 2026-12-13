"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

interface TaskAgg {
  taskId: string;
  title: string;
  attempts: number;
  successRate: number | null;
  medianSeconds: number | null;
}
interface Agg {
  ok: boolean;
  participants: number;
  averageSus: number | null;
  medianSus: number | null;
  tasks: TaskAgg[];
  hardestTask: TaskAgg | null;
}

function band(sus: number): string {
  return sus >= 68 ? "di atas rata-rata acuan SUS (68)" : "di bawah rata-rata acuan SUS (68)";
}

/** Ringkasan agregat uji pengguna (anonim) untuk halaman Kesiapan Pilot. Kosong => pesan, bukan 0. */
export function UsabilityAggregate() {
  const [data, setData] = useState<Agg | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/v1/usability", { cache: "no-store" })
      .then((res) => res.json() as Promise<Agg>)
      .then((body) => {
        if (alive && body.ok) setData(body);
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <section data-testid="pilot-usability-section" aria-labelledby="pilot-usability-h" className="mx-auto max-w-6xl space-y-3 px-4 pb-8">
      <h2 id="pilot-usability-h" className="text-lg font-bold text-slate-900">
        Hasil Uji Pengguna (anonim)
      </h2>
      <p className="text-sm text-slate-700">
        Ringkasan sesi uji pengguna di <Link href="/uji-pengguna" className="font-semibold text-emerald-800 underline">/uji-pengguna</Link>. Hasil dari data simulasi
        <strong> bukan</strong> bukti kesiapan operasional.
      </p>
      {error && <p className="text-sm font-semibold text-red-800">Ringkasan uji pengguna belum dapat dimuat.</p>}
      {data && data.participants === 0 && <p data-testid="pilot-usability-empty" className="text-sm text-slate-700">Belum ada data uji pengguna.</p>}
      {data && data.participants > 0 && (
        <div data-testid="pilot-usability-data" className="space-y-2 text-sm text-slate-900">
          <p>
            Partisipan: <strong>{data.participants}</strong>. Rata-rata SUS: <strong>{data.averageSus}</strong> / 100
            {data.averageSus !== null ? ` (${band(data.averageSus)})` : ""}; median {data.medianSus}.
          </p>
          {data.hardestTask && (
            <p data-testid="pilot-usability-hardest">
              Tugas tersulit: <strong>{data.hardestTask.title}</strong> (keberhasilan {data.hardestTask.successRate}%, waktu median {data.hardestTask.medianSeconds} detik).
            </p>
          )}
          <table className="w-full text-left">
            <caption className="sr-only">Hasil per tugas</caption>
            <thead>
              <tr>
                <th scope="col" className="py-1">Tugas</th>
                <th scope="col" className="py-1">Percobaan</th>
                <th scope="col" className="py-1">Berhasil</th>
                <th scope="col" className="py-1">Waktu median (detik)</th>
              </tr>
            </thead>
            <tbody>
              {data.tasks.map((task) => (
                <tr key={task.taskId}>
                  <td className="py-1">{task.title}</td>
                  <td className="py-1">{task.attempts}</td>
                  <td className="py-1">{task.successRate === null ? "-" : `${task.successRate}%`}</td>
                  <td className="py-1">{task.medianSeconds === null ? "-" : task.medianSeconds}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}