import { NextRequest, NextResponse } from "next/server";
import { getReadyLiveDbs, getReadyOpsDb } from "@/db";
import { resolveLiveActionRole } from "@/lib/auth/guard";
import { aggregateLiveIncidents } from "@/lib/live/aggregator";
import {
  listUnavailableSources,
  mergeLiveSourceHealthEntries,
  summarizeSourceHealth,
} from "@/lib/live/sourceCatalog";
import {
  LIVE_BACKOFF_SCHEDULE_MS,
  LIVE_FORCE_COOLDOWN_MS,
  LIVE_REFRESH_TTL_MS,
  getConditionalSourcesSnapshot,
  type LiveSourceStatusEntry,
} from "@/lib/live/singleFlight";
import type { SourceMonitorReport } from "@/lib/live/sourceMonitor";
import { buildMonitorReport } from "@/lib/live/sourceMonitorStore";
import { summarizeRegistry } from "@/lib/live/sourceRegistry";

export const dynamic = "force-dynamic";

/**
 * N20-5: laporan kesehatan & mutu per sumber (hitungan 7 hari, presisi dari umpan balik manusia, peringatan, jeda
 * otomatis). Memakai keadaan TERSIMPAN di DB bila tidak ada snapshot proses (luring/server baru dimulai), sehingga
 * status terakhir tetap tampil. Fail-open: `null` bila DB tidak terbaca — rute tetap menjawab seperti sebelumnya.
 */
async function loadMonitor(
  request: NextRequest,
  sourcesStatus: Record<string, LiveSourceStatusEntry>
): Promise<(SourceMonitorReport & { canResume: boolean }) | null> {
  try {
    const { db } = await getReadyOpsDb();
    const report = await buildMonitorReport(db, { nowMs: Date.now(), sourcesStatus });
    // Hanya sesi login `admin_pusat` yang dapat mengaktifkan kembali sumber yang dijeda (selainnya melihat laporan saja).
    return { ...report, canResume: (await resolveLiveActionRole(request))?.id === "admin_pusat" };
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const forceRefresh =
    request.nextUrl.searchParams.get("refresh") === "1" ||
    request.nextUrl.searchParams.get("force") === "1";
  const skipProbe = request.nextUrl.searchParams.get("probe") === "0";

  let sourcesStatus: Record<string, LiveSourceStatusEntry> =
    getConditionalSourcesSnapshot();
  let fetchedAt = new Date().toISOString();
  let connectionStatus: "online" | "partial" | "offline" = "offline";

  if (!skipProbe && (forceRefresh || Object.keys(sourcesStatus).length === 0)) {
    try {
      const dbs = await getReadyLiveDbs();
      const agg = await aggregateLiveIncidents(dbs, { forceRefresh });
      sourcesStatus = {
        ...agg.sourcesStatus,
        ...getConditionalSourcesSnapshot(),
      };
      fetchedAt = agg.fetchedAt;
      connectionStatus = agg.connectionStatus;
    } catch {
      sourcesStatus = getConditionalSourcesSnapshot();
    }
  } else {
    const entries = Object.values(sourcesStatus);
    const activeCount = entries.filter(
      (e) => e.status === "ok" || e.status === "cached_304"
    ).length;
    connectionStatus =
      activeCount === 0
        ? "offline"
        : activeCount >= Math.ceil(entries.length / 2)
          ? "online"
          : "partial";
  }

  const sources = mergeLiveSourceHealthEntries(sourcesStatus);
  const summary = summarizeSourceHealth(sources);
  const monitor = await loadMonitor(request, sourcesStatus);

  return NextResponse.json(
    {
      ok: true,
      fetchedAt,
      connectionStatus,
      summary,
      sources,
      monitor,
      // N20-4: kandidat sumber yang diperiksa tetapi tidak tersedia (alasan nyata + tanggal verifikasi). Terpisah dari
      // `sources`/`summary` dan tidak pernah diambil Mode Live.
      unavailable: listUnavailableSources(),
      registry: summarizeRegistry(),
      sourcesStatus,
      policies: {
        singleFlight: true,
        conditionalEtag304: true,
        refreshTtlSec: Math.floor(LIVE_REFRESH_TTL_MS / 1000),
        forceCooldownSec: Math.floor(LIVE_FORCE_COOLDOWN_MS / 1000),
        backoffScheduleSec: LIVE_BACKOFF_SCHEDULE_MS.map((ms) =>
          Math.floor(ms / 1000)
        ),
        timeoutMs: 6000,
      },
      governanceStatement:
        "Status resmi BMKG, PVMBG, BNPB/BPBD, USGS, GDACS, dan Darwin VAAC selalu ditampilkan terpisah pada kolom Status Resmi dan tidak pernah disalin otomatis ke Tingkat Siaga atau Kelas Respons Internal MDMC (usulan).",
    },
    {
      status: 200,
      headers: { "cache-control": "no-store" },
    }
  );
}
