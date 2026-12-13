/**
 * N21-5 — lapisan kapasitas Mode Live dari registri. Mode Simulasi TIDAK memakai lapisan ini (tetap data seed;
 * sidik jejak tidak berubah). Di Mode Live kapasitas unit organisasi HANYA berasal dari registri:
 *  - entri segar berstatus `tersedia` dijumlahkan per kunci kapasitas mesin;
 *  - entri basi (lewat ambang) = `unknown`: tidak pernah dihitung tersedia;
 *  - unit tanpa entri segar sama sekali ⇒ `capacityStatus: "unknown"` (tidak menurunkan Kelas Respons — Aturan §4.8);
 *  - aset AUM (data seed SIMULASI) di Live dianggap `unknown` karena kapasitasnya tidak terverifikasi.
 */
import type { MdisDb } from "@/db";
import { RESOURCE_CAPACITY_KEY } from "./kinds";
import { effectiveStatus, listResources } from "./registry";

export interface OverlayUnitEntry {
  capacityStatus: "known" | "unknown";
  capacityJson: string | null;
  /** Jenis yang basi (diabaikan dari hitungan). */
  staleKinds: string[];
}

export interface CapacityRowLike {
  id: string;
  capacityStatus: string;
  capacityJson: string | null;
}

export interface LiveCapacityOverlay {
  orgUnits: Map<string, OverlayUnitEntry>;
  /** Mengganti kapasitas pada baris unit organisasi; unit tanpa entri ⇒ `unknown`. */
  apply<T extends CapacityRowLike>(row: T): T;
  /** Aset AUM di Live: kapasitas tidak terverifikasi ⇒ `unknown`. */
  applyAsset<T extends CapacityRowLike>(row: T): T;
}

export async function buildLiveCapacityOverlay(ops: MdisDb, now: Date, staleHours: number): Promise<LiveCapacityOverlay> {
  const entries = await listResources(ops, {});
  const byUnit = new Map<string, { capacity: Record<string, number>; fresh: number; stale: string[] }>();
  for (const entry of entries) {
    const bucket = byUnit.get(entry.unitId) ?? { capacity: {}, fresh: 0, stale: [] };
    byUnit.set(entry.unitId, bucket);
    const effective = effectiveStatus(entry, now, staleHours);
    if (effective === "unknown") {
      bucket.stale.push(entry.kind);
      continue;
    }
    bucket.fresh += 1;
    const key = RESOURCE_CAPACITY_KEY[entry.kind];
    if (key && effective === "tersedia") {
      bucket.capacity[key] = (bucket.capacity[key] ?? 0) + entry.qty;
    }
  }

  const orgUnits = new Map<string, OverlayUnitEntry>();
  for (const [unitId, bucket] of byUnit) {
    orgUnits.set(
      unitId,
      bucket.fresh > 0
        ? { capacityStatus: "known", capacityJson: JSON.stringify(bucket.capacity), staleKinds: bucket.stale.sort() }
        : { capacityStatus: "unknown", capacityJson: null, staleKinds: bucket.stale.sort() }
    );
  }

  return {
    orgUnits,
    apply(row) {
      const entry = orgUnits.get(row.id);
      if (!entry) return { ...row, capacityStatus: "unknown", capacityJson: null };
      return { ...row, capacityStatus: entry.capacityStatus, capacityJson: entry.capacityJson };
    },
    applyAsset(row) {
      return { ...row, capacityStatus: "unknown", capacityJson: null };
    },
  };
}
