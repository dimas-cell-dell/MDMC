/**
 * N23-3 - pengklasteran laporan warga (MURNI dan deterministik; tanpa jam, acak, atau jaringan).
 * Dua laporan satu klaster bila jenis bahayanya sama, jarak waktunya <= `CLUSTER_WINDOW_MINUTES`, dan lokasinya
 * berdekatan (<= `CLUSTER_RADIUS_KM` bila keduanya berkoordinat; selain itu label tempat ternormalisasi sama).
 * Keanggotaan transitif (union-find). Urutan masukan tidak memengaruhi hasil; id klaster = turunan id anggota tertua.
 */
import { createHash } from "node:crypto";
import { CLUSTER_RADIUS_KM, CLUSTER_WINDOW_MINUTES, MIN_CLUSTER_DEVICES, type CitizenCluster, type CitizenReportRecord } from "./types";

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function normalizePlace(label: string): string {
  return label.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
}

function related(a: CitizenReportRecord, b: CitizenReportRecord): boolean {
  if (a.hazard !== b.hazard) return false;
  const dtMin = Math.abs(Date.parse(a.createdAt) - Date.parse(b.createdAt)) / 60_000;
  if (!(dtMin <= CLUSTER_WINDOW_MINUTES)) return false;
  if (a.lat !== null && a.lng !== null && b.lat !== null && b.lng !== null) {
    return haversineKm(a.lat, a.lng, b.lat, b.lng) <= CLUSTER_RADIUS_KM;
  }
  const pa = normalizePlace(a.placeLabel);
  return pa !== "" && pa === normalizePlace(b.placeLabel);
}

function compareReports(a: CitizenReportRecord, b: CitizenReportRecord): number {
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

function modeOf(values: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0]?.[0] ?? "";
}

/** Klaster yang beranggota >= 2 laporan. Laporan tunggal tidak membentuk klaster. */
export function clusterReports(input: readonly CitizenReportRecord[]): CitizenCluster[] {
  const reports = [...input].sort(compareReports);
  const parent = reports.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (let i = 0; i < reports.length; i += 1) {
    for (let j = i + 1; j < reports.length; j += 1) {
      if (related(reports[i], reports[j])) {
        const ri = find(i);
        const rj = find(j);
        if (ri !== rj) parent[Math.max(ri, rj)] = Math.min(ri, rj);
      }
    }
  }
  const groups = new Map<number, CitizenReportRecord[]>();
  reports.forEach((report, i) => {
    const root = find(i);
    const list = groups.get(root) ?? [];
    list.push(report);
    groups.set(root, list);
  });
  const clusters: CitizenCluster[] = [];
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const coords = members.filter((m) => m.lat !== null && m.lng !== null);
    const devices = new Set(members.map((m) => m.deviceHash));
    clusters.push({
      id: `cl_${createHash("sha256").update(members[0].id, "utf8").digest("hex").slice(0, 10)}`,
      hazard: members[0].hazard,
      memberIds: members.map((m) => m.id),
      reportCount: members.length,
      deviceCount: devices.size,
      firstAt: members[0].createdAt,
      lastAt: members[members.length - 1].createdAt,
      centroid:
        coords.length > 0
          ? {
              lat: Math.round((coords.reduce((s, m) => s + (m.lat as number), 0) / coords.length) * 1e5) / 1e5,
              lng: Math.round((coords.reduce((s, m) => s + (m.lng as number), 0) / coords.length) * 1e5) / 1e5,
            }
          : null,
      placeLabel: modeOf(members.map((m) => m.placeLabel)),
      kabupaten: modeOf(members.map((m) => m.kabupaten)),
      triggersGroundCheck: devices.size >= MIN_CLUSTER_DEVICES,
      assignmentId: members.find((m) => m.assignmentId)?.assignmentId ?? null,
    });
  }
  return clusters.sort((a, b) => a.firstAt.localeCompare(b.firstAt) || a.id.localeCompare(b.id));
}
