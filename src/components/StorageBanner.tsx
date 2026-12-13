"use client";

import React, { useEffect, useState } from "react";
import { Database } from "lucide-react";

/** Bentuk respons `GET /api/v1/system/storage` (hanya bagian yang dipakai spanduk). */
interface StorageApiPayload {
  ok?: boolean;
  storage?: { banner?: string | null };
}

export interface StorageBannerProps {
  /** `data-testid` spanduk; berbeda per penempatan agar tes dapat membedakan. */
  testId?: string;
  /** Varian ringkas untuk panel sempit (mis. kotak layer peta): hanya kalimat spanduk, tanpa petunjuk pengelola. */
  compact?: boolean;
  className?: string;
}

/**
 * Spanduk jujur "Penyimpanan sementara — riwayat insiden dapat hilang" (N21-1).
 *
 * Tampil HANYA bila server melaporkan bahwa penyimpanan operasional (riwayat Mode Live, umpan balik, audit) tidak
 * dijamin selamat dari daur ulang instans (mis. Vercel tanpa `MDIS_OPS_DB_URL`). Saat penyimpanan persisten,
 * luring, atau API gagal, komponen tidak menampilkan apa pun — kegagalan membaca status tidak boleh mengganggu
 * halaman dan tidak boleh menimbulkan peringatan palsu.
 */
export function StorageBanner({ testId = "storage-banner", compact = false, className = "" }: StorageBannerProps) {
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      try {
        const res = await fetch("/api/v1/system/storage", { cache: "no-store" });
        if (!res.ok) return;
        const payload = (await res.json()) as StorageApiPayload;
        const text = payload.ok === true ? payload.storage?.banner : null;
        if (!cancelled && typeof text === "string" && text.trim().length > 0) setBanner(text);
      } catch {
        // Luring / galat jaringan: tanpa spanduk.
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (banner === null) return null;

  const sizeClass = compact ? "gap-1.5 px-2 py-1 text-[10px]" : "gap-2 px-3 py-2 text-xs";

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid={testId}
      className={`flex items-start rounded-lg border border-amber-400 bg-amber-50 text-amber-950 ${sizeClass} ${className}`.trim()}
    >
      <Database
        className={`mt-0.5 shrink-0 text-amber-800 ${compact ? "h-3 w-3" : "h-4 w-4"}`}
        aria-hidden="true"
      />
      <p className="leading-snug">
        <strong className="font-extrabold">{banner}</strong>
        {!compact && (
          <span className="mt-0.5 block text-[11px] text-amber-900">
            Pengelola: setel penyimpanan persisten (<code>MDIS_OPS_DB_URL</code>) agar riwayat Mode Live selamat dari
            daur ulang server.
          </span>
        )}
      </p>
    </div>
  );
}
