"use client";

import React, { useEffect, useState } from "react";
import { useOptionalAppMode } from "@/contexts/AppModeContext";

interface DigestPayload {
  ok: boolean;
  title: string;
  badge: string;
  lines: string[];
  emptyNote: string | null;
}

/**
 * Isolasi Live vs Simulasi (I-7): sumber Live hanya dipanggil pada Mode Live yang sudah terhidrasi. `/sitrep` juga dibuka
 * oleh Tur 20 Bab (Mode Simulasi) dan di sana blok ini tidak boleh memanggil `/api/v1/live/`.
 */
export function shouldFetchLiveDigest(appMode: { mode: string; modeHydrated: boolean } | null): boolean {
  return appMode !== null && appMode.mode === "live" && appMode.modeHydrated;
}

/**
 * N25-9 - "Rekomendasi tindak lanjut" SITREP Live. Blok terpisah dan berlabel LIVE (tidak bercampur dengan angka SITREP
 * Simulasi di atasnya); isi dari Kartu Tindakan kejadian Live aktif. Gagal memuat => pesan jujur, tidak pernah angka nol.
 */
export function LiveFollowUpSection(): React.ReactElement {
  const [data, setData] = useState<DigestPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const appMode = useOptionalAppMode();
  const allowFetch = shouldFetchLiveDigest(appMode);

  useEffect(() => {
    if (!allowFetch) return undefined;
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/v1/live/actions/digest", { cache: "no-store" });
        const json = (await res.json()) as DigestPayload;
        if (alive) {
          if (json.ok) setData(json);
          else setFailed(true);
        }
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [allowFetch]);

  return (
    <section
      aria-labelledby="sitrep-live-followup-h"
      data-testid="sitrep-live-followup"
      className="rounded-xl border-2 border-dashed border-slate-400 bg-white p-4 text-sm text-slate-900"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="sitrep-live-followup-h" className="text-base font-bold">
          SITREP Live: {data?.title ?? "Rekomendasi tindak lanjut"}
        </h2>
        <span className="rounded border border-slate-500 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase">LIVE</span>
        <span className="rounded border-2 border-slate-700 bg-white px-1.5 py-0.5 text-[10px] font-bold" data-testid="sitrep-live-followup-badge">
          {data?.badge ?? "Internal MDMC (usulan)"}
        </span>
      </div>
      <p className="mt-1 text-xs text-slate-700">Terpisah dari SITREP Simulasi di atas. Berasal dari Kartu Tindakan kejadian Live aktif; bukan status resmi.</p>
      <div aria-live="polite" className="mt-2">
        {!allowFetch ? (
          <p className="text-xs" data-testid="sitrep-live-followup-inactive">
            Rekomendasi tindak lanjut Live hanya dimuat pada Mode Pantau Live; Mode Simulasi tidak memanggil sumber Live.
          </p>
        ) : failed ? (
          <p className="text-xs">Rekomendasi tindak lanjut Live belum dapat dimuat saat ini.</p>
        ) : !data ? (
          <p className="text-xs">Memuat rekomendasi tindak lanjut Live…</p>
        ) : data.lines.length > 0 ? (
          <ol className="list-decimal space-y-1 pl-5 text-xs" data-testid="sitrep-live-followup-lines">
            {data.lines.map((line, idx) => (
              <li key={idx}>{line}</li>
            ))}
          </ol>
        ) : (
          <p className="text-xs" data-testid="sitrep-live-followup-empty">
            {data.emptyNote}
          </p>
        )}
      </div>
    </section>
  );
}
