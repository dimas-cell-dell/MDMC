import { NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { aumAssets, orgUnits } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import {
  loadDiyAdminGeoJson,
  loadDiyRegionPack,
  loadDiyRiversGeoJson,
} from "@/lib/region/diy";
import {
  loadDiyEnrichedBoundaries,
  loadDiyKapanewonGeoJson,
} from "@/lib/region/boundaries";

export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyDb();
  let assets = await db.select().from(aumAssets);
  let orgs = await db.select().from(orgUnits);

  if (assets.length === 0 || orgs.length === 0) {
    await seedDatabase(db);
    assets = await db.select().from(aumAssets);
    orgs = await db.select().from(orgUnits);
  }

  const pack = loadDiyRegionPack();
  const admin = loadDiyAdminGeoJson();
  const rivers = loadDiyRiversGeoJson();
  const enriched = loadDiyEnrichedBoundaries();
  const kapanewon = loadDiyKapanewonGeoJson();

  return NextResponse.json({
    ok: true,
    pack,
    admin,
    rivers,
    province: enriched.province,
    kabupatenBoundaries: enriched.kabupaten,
    kapanewonBoundaries: kapanewon,
    kalurahanBoundaries: enriched.kalurahan,
    rivers7: enriched.rivers7,
    aumAssets: assets,
    orgSummary: {
      totalUnits: orgs.length,
      unknownCapacityUnits: orgs.filter((o) => o.capacityStatus === "unknown").length,
      unknownCapacityAum: assets.filter((a) => a.capacityStatus === "unknown").length,
    },
  });
}
