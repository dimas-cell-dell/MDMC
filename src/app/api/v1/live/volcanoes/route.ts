import { NextRequest, NextResponse } from "next/server";
import { desc, like } from "drizzle-orm";
import { getReadyOpsDb } from "@/db";
import { liveIncidents } from "@/db/schema";
import {
  PVMBG_CATALOG_RELEASE_DATE,
  PVMBG_VOLCANO_CATALOG,
} from "@/lib/constants/volcanoes";
import {
  fetchDarwinVaacAdvisories,
  type DarwinVaacAdvisoryRecord,
} from "@/lib/live/darwinVaacSource";
import { sortVolcanoCatalogMerapiFirst } from "@/lib/live/directoryHelpers";
import { liveIncidentRowToRecord } from "@/lib/live/livePersistence";
import { fetchPvmbgVolcanoStatus } from "@/lib/live/pvmbgVolcanoSource";

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest): Promise<NextResponse> {
  const [pvmbgSettled, vaacSettled] = await Promise.allSettled([
    fetchPvmbgVolcanoStatus(),
    fetchDarwinVaacAdvisories(),
  ]);

  const pvmbgStatus =
    pvmbgSettled.status === "fulfilled" ? pvmbgSettled.value.status : "offline";
  const pvmbgSourceStatus =
    pvmbgSettled.status === "fulfilled"
      ? pvmbgSettled.value.sourceStatus
      : { status: "offline" as const, lastSuccessAt: null, nextRetryAt: null };
  const rawCatalog =
    pvmbgSettled.status === "fulfilled" && pvmbgSettled.value.catalog.length > 0
      ? pvmbgSettled.value.catalog
      : [...PVMBG_VOLCANO_CATALOG];

  const volcanoes = sortVolcanoCatalogMerapiFirst(rawCatalog);
  const merapi =
    volcanoes.find((v) => v.id === "pvmbg_merapi") ??
    volcanoes[0] ??
    PVMBG_VOLCANO_CATALOG[0];

  const vaacStatus =
    vaacSettled.status === "fulfilled" ? vaacSettled.value.status : "offline";
  const vaacSourceStatus =
    vaacSettled.status === "fulfilled"
      ? vaacSettled.value.sourceStatus
      : { status: "offline" as const, lastSuccessAt: null, nextRetryAt: null };

  // Gabungkan buletin Darwin VAAC live dengan riwayat arsip live_incidents (termasuk yang berstatus SELESAI_ARSIP)
  const advisoryById = new Map<string, DarwinVaacAdvisoryRecord>();
  if (vaacSettled.status === "fulfilled") {
    for (const adv of vaacSettled.value.advisories) {
      advisoryById.set(adv.id, adv);
    }
  }

  try {
    const { db } = await getReadyOpsDb();
    const persistedVaacRows = await db
      .select()
      .from(liveIncidents)
      .where(like(liveIncidents.id, "live_vaac_%"))
      .orderBy(desc(liveIncidents.eventTime))
      .limit(30);

    for (const row of persistedVaacRows) {
      if (advisoryById.has(row.id)) continue;
      const rec = liveIncidentRowToRecord(row);
      if (!rec.vaacMeta) continue;
      advisoryById.set(row.id, {
        id: row.id,
        advisoryNumber: rec.vaacMeta.advisoryNumber ?? "VAAC-N/A",
        volcanoName: rec.vaacMeta.volcanoName,
        provinceName: rec.provinceName ?? "Indonesia",
        regionScope: rec.regionScope ?? "NASIONAL",
        coordinates: rec.coordinates,
        flightLevel: rec.vaacMeta.flightLevel ?? "SFC/FL150",
        issuedAt: rec.vaacMeta.issuedAt,
        noVaExpected: rec.vaacMeta.noVaExpected,
        terminated: rec.vaacMeta.terminated,
        lifecycleStatus: rec.vaacMeta.terminated
          ? "SELESAI_ARSIP"
          : "AKTIF_TERKONFIRMASI",
        rawIcaoText: rec.vaacMeta.rawIcaoText,
        polygons: rec.vaacMeta.polygons,
        sourceUrl:
          rec.sourceUrl ??
          "https://www.bom.gov.au/aviation/volcanic-ash/darwin-va-advisory/",
      });
    }
  } catch {
    // Non-blocking bila DB sementara tidak tersedia
  }

  const vaacAdvisories = Array.from(advisoryById.values()).sort(
    (a, b) => (Date.parse(b.issuedAt) || 0) - (Date.parse(a.issuedAt) || 0)
  );

  const levelCounts = {
    level4: volcanoes.filter((v) => v.levelNumber === 4).length,
    level3: volcanoes.filter((v) => v.levelNumber === 3).length,
    level2: volcanoes.filter((v) => v.levelNumber === 2).length,
    level1: volcanoes.filter((v) => v.levelNumber === 1).length,
  };

  return NextResponse.json(
    {
      ok: true,
      fetchedAt: new Date().toISOString(),
      pvmbgStatus,
      pvmbgSourceStatus,
      vaacStatus,
      vaacSourceStatus,
      catalogReleaseDate: PVMBG_CATALOG_RELEASE_DATE,
      merapi,
      volcanoes,
      levelCounts,
      vaacAdvisories,
      disclaimer:
        "Status aktivitas gunung api & buletin VAAC berasal dari otoritas resmi (PVMBG/MAGMA ESDM & Darwin VAAC/BoM). Katalog luring memakai tanggal rilis nyata tanpa timestamp sintetis.",
    },
    {
      status: 200,
      headers: { "cache-control": "no-store" },
    }
  );
}
