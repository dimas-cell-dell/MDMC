import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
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
import { summarizeRegistry } from "@/lib/live/sourceRegistry";

export const dynamic = "force-dynamic";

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
      const { db } = await getReadyDb();
      const agg = await aggregateLiveIncidents(db, { forceRefresh });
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

  return NextResponse.json(
    {
      ok: true,
      fetchedAt,
      connectionStatus,
      summary,
      sources,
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
