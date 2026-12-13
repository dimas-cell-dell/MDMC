/**
 * N23-3 - bagian bersama rute Laporan Warga. (Berawalan `_` bukan rute.) Pengiriman bersifat PUBLIK (warga tidak perlu
 * login); detail laporan (uraian, koordinat, foto) hanya untuk unit MDMC/Pimpinan: Live wajib sesi login nyata,
 * Simulasi memakai peran demo.
 */
import { NextRequest } from "next/server";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { resolveLiveActionRole, resolveRequestRole } from "@/lib/auth/guard";
import { normalizeMode, type CitizenDbs } from "@/lib/citizen/service";
import type { CitizenMode } from "@/lib/citizen/types";

export const NO_STORE = { "cache-control": "no-store" } as const;

export async function loadDbs(): Promise<CitizenDbs> {
  const [{ db: sim }, { db: ops }] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
  return { sim, ops };
}

export function modeOf(request: NextRequest): CitizenMode {
  return normalizeMode(request.nextUrl.searchParams.get("mode"));
}

export async function isAuthorizedViewer(request: NextRequest, mode: CitizenMode): Promise<boolean> {
  const role = mode === "live" ? await resolveLiveActionRole(request) : resolveRequestRole(request);
  return Boolean(role && (role.orgType === "mdmc" || role.orgType === "pimpinan"));
}