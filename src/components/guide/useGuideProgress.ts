"use client";

import { useCallback, useEffect, useState } from "react";
import { GUIDE_MANUAL_KEY, GUIDE_VISITS_KEY, type GuideSignals, type GuideSnapshot } from "@/lib/guide/missions";
import { readStoredList, writeStoredList } from "@/lib/guide/visits";

export function useGuideProgress(mode: "simulation" | "live") {
  const [visited, setVisited] = useState<string[]>([]);
  const [manual, setManual] = useState<string[]>([]);
  const [signals, setSignals] = useState<GuideSignals | null>(null);

  const refresh = useCallback(async () => {
    setVisited(readStoredList(GUIDE_VISITS_KEY));
    setManual(readStoredList(GUIDE_MANUAL_KEY));
    try {
      const res = await fetch(`/api/v1/guide/state?mode=${mode}`, { cache: "no-store" });
      const body = (await res.json()) as { ok: boolean; signals?: GuideSignals };
      if (res.ok && body.ok && body.signals) setSignals(body.signals);
    } catch {
      /* luring: deteksi keadaan tidak tersedia; kunjungan dan tanda manual tetap bekerja */
    }
  }, [mode]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const toggleManual = useCallback((id: string) => {
    setManual((prev) => {
      const next = prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id];
      writeStoredList(GUIDE_MANUAL_KEY, next);
      return next;
    });
  }, []);

  const snapshot: GuideSnapshot = { visited, manual, signals };
  return { snapshot, refresh, toggleManual };
}