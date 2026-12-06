import { NextResponse } from "next/server";
import { getReadyDb } from "@/db";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  try {
    const { client } = await getReadyDb();
    await client.execute("SELECT 1 AS ok");

    return NextResponse.json({
      ok: true,
      service: "mdis",
      version: "0.1.0",
      mode: "hybrid",
      database: {
        ok: true,
        driver: "@libsql/client",
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Database error";
    return NextResponse.json(
      {
        ok: false,
        service: "mdis",
        version: "0.1.0",
        mode: "hybrid",
        database: {
          ok: false,
          driver: "@libsql/client",
          error: message,
        },
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
