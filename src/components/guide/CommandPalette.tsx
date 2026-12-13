"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageCircleQuestion, Search, X } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { apiMode } from "@/components/postdisaster/ui";
import { searchCommands } from "@/lib/guide/fuzzy";
import type { GuideCommand } from "@/lib/guide/registry";

export const OPEN_PALETTE_EVENT = "mdis:open-palette";

interface AskResultJson {
  ok: boolean;
  answer: string;
  note?: string;
  sources: Array<{ label: string; href: string }>;
  suggestions: string[];
}

type PaletteItem = { kind: "command"; command: GuideCommand } | { kind: "tanya"; question: string };

const MIN_QUESTION_LENGTH = 3;

/**
 * N23-4 - Palet Perintah global (Ctrl+K / tombol). Dialog aksesibel: Esc menutup dan fokus kembali ke pemicu, panah
 * memilih, Enter menjalankan, Tab berputar di dalam dialog. Hasil dibatasi izin peran (guard N21-2); perintah hanya
 * membuka halaman, tidak pernah mengeksekusi aksi tulis. "Tanya Data" memakai jawaban baca-saja yang sama dengan Briefing.
 */
export function CommandPaletteHost({ openToken = 0, onReady }: { openToken?: number; onReady?: () => void }) {
  const { activeRole, apiFetch, mode } = useMdis();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<AskResultJson | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  const openPalette = useCallback(() => {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery("");
    setIndex(0);
    setAnswer(null);
    setAskError(null);
    setOpen(true);
  }, []);

  const closePalette = useCallback(() => {
    setOpen(false);
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener && document.contains(opener)) window.setTimeout(() => opener.focus(), 0);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (open) closePalette();
        else openPalette();
      }
    };
    const onOpen = () => openPalette();
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, [open, openPalette, closePalette]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Ctrl+K/tombol yang ditekan sebelum potongan kode ini selesai dimuat dicatat AppShell lewat `openToken`.
  useEffect(() => {
    onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (openToken > 0) openPalette();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openToken]);

  const items: PaletteItem[] = useMemo(() => {
    const found: PaletteItem[] = searchCommands(query, activeRole.permissions, 8).map((r) => ({ kind: "command", command: r.command }));
    const q = query.trim();
    if (q.length >= MIN_QUESTION_LENGTH) found.push({ kind: "tanya", question: q });
    return found;
  }, [query, activeRole.permissions]);

  useEffect(() => {
    setIndex((i) => Math.min(i, Math.max(0, items.length - 1)));
  }, [items.length]);

  async function ask(question: string) {
    setAsking(true);
    setAnswer(null);
    setAskError(null);
    try {
      const res = await apiFetch("/api/v1/briefing/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, mode: apiMode(mode) }),
      });
      const body = (await res.json()) as { ok: boolean; result?: AskResultJson; error?: string };
      if (res.ok && body.ok && body.result) setAnswer(body.result);
      else setAskError(body.error ?? "Pertanyaan belum dapat dijawab.");
    } catch {
      setAskError("Tanya Data belum dapat dijangkau. Periksa koneksi lalu coba lagi.");
    } finally {
      setAsking(false);
    }
  }

  function run(item: PaletteItem | undefined) {
    if (!item) return;
    if (item.kind === "tanya") {
      void ask(item.question);
      return;
    }
    closePalette();
    router.push(item.command.path);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      closePalette();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setIndex((i) => (items.length === 0 ? 0 : (i + 1) % items.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setIndex((i) => (items.length === 0 ? 0 : (i - 1 + items.length) % items.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(items[index]);
    } else if (event.key === "Tab") {
      // Perangkap fokus: hanya dua kontrol yang dapat difokuskan (kolom + tutup).
      const active = document.activeElement;
      if (event.shiftKey && active === inputRef.current) {
        event.preventDefault();
        closeRef.current?.focus();
      } else if (!event.shiftKey && active === closeRef.current) {
        event.preventDefault();
        inputRef.current?.focus();
      } else if (!event.shiftKey && active === inputRef.current) {
        event.preventDefault();
        closeRef.current?.focus();
      } else if (event.shiftKey && active === closeRef.current) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
  }

  if (!open) return null;

  const activeId = items[index] ? optionId(items[index]) : undefined;

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center bg-slate-900/50 p-3 pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && closePalette()} data-testid="command-palette-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Palet Perintah"
        data-testid="command-palette"
        onKeyDown={onKeyDown}
        className="w-full max-w-xl rounded-xl border border-slate-300 bg-white shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-3">
          <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            aria-label="Cari halaman, aksi cepat, atau ajukan pertanyaan"
            data-testid="palette-input"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setIndex(0);
              setAnswer(null);
              setAskError(null);
            }}
            placeholder="Ketik: peta radar, laporan lapangan, ekspor SITREP, atau pertanyaan…"
            className="min-h-[48px] flex-1 bg-transparent text-sm text-slate-900 outline-none"
            autoComplete="off"
          />
          <button type="button" ref={closeRef} onClick={closePalette} aria-label="Tutup Palet Perintah" data-testid="palette-close" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <ul id="palette-results" role="listbox" aria-label="Hasil" data-testid="palette-results" className="max-h-[50vh] overflow-y-auto p-1">
          {items.length === 0 ? (
            <li role="presentation" className="px-3 py-3 text-sm text-slate-700" data-testid="palette-empty">
              Tidak ada perintah yang cocok untuk peran ini. Perintah yang butuh izin lain tidak ditampilkan.
            </li>
          ) : null}
          {items.map((item, i) => (
            <li
              key={optionId(item)}
              id={optionId(item)}
              role="option"
              aria-selected={i === index}
              data-testid={`palette-option-${item.kind === "tanya" ? "tanya" : item.command.id}`}
              onMouseEnter={() => setIndex(i)}
              onClick={() => run(item)}
              className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm ${i === index ? "bg-emerald-50 text-emerald-950 ring-1 ring-emerald-500" : "text-slate-800"}`}
            >
              {item.kind === "tanya" ? (
                <>
                  <MessageCircleQuestion className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">Tanya Data: “{item.question}”</span>
                  <span className="shrink-0 text-xs text-slate-600">pertanyaan</span>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate font-medium">{item.command.label}</span>
                  <span className="shrink-0 rounded border border-slate-300 px-1.5 text-[11px] text-slate-700">{item.command.kind === "aksi" ? "aksi" : "halaman"}</span>
                </>
              )}
            </li>
          ))}
        </ul>
        <div role="status" aria-live="polite" data-testid="palette-ask-status" className="border-t border-slate-200 px-3 py-2 text-sm">
          {asking ? <p className="text-slate-700">Mencari jawaban dari data…</p> : null}
          {askError ? <p className="font-semibold text-red-800">{askError}</p> : null}
          {answer ? (
            <div data-testid="palette-ask-answer" className="space-y-1">
              <p className="font-semibold text-slate-900">{answer.answer}</p>
              {answer.note ? <p className="text-xs text-slate-700">{answer.note}</p> : null}
              {answer.sources.length > 0 ? (
                <p className="text-xs text-slate-700">
                  Sumber:{" "}
                  {answer.sources.map((s, i) => (
                    <React.Fragment key={`${s.href}-${i}`}>
                      {i > 0 ? ", " : ""}
                      <Link href={s.href} onClick={closePalette} className="font-semibold text-emerald-800 underline">
                        {s.label}
                      </Link>
                    </React.Fragment>
                  ))}
                </p>
              ) : null}
              {answer.suggestions.length > 0 ? <p className="text-xs text-slate-700">Coba: {answer.suggestions.join(" · ")}</p> : null}
            </div>
          ) : null}
        </div>
        <p className="border-t border-slate-200 px-3 py-1.5 text-[11px] text-slate-600">
          Ctrl+K membuka, Esc menutup, panah memilih, Enter menjalankan. Peran aktif: {activeRole.jabatan}.
        </p>
      </div>
    </div>
  );
}

function optionId(item: PaletteItem): string {
  return `palette-opt-${item.kind === "tanya" ? "tanya" : item.command.id}`;
}
