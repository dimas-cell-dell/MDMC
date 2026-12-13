/**
 * N21-5 — ambang kedaluwarsa registri sumber daya. Entri yang tidak diperbarui lebih lama dari ambang dibaca sebagai
 * `unknown` (tidak pernah dihitung tersedia; Aturan §4.8). Dapat diatur lewat `MDIS_RESOURCE_STALE_HOURS`.
 */
export const DEFAULT_STALE_HOURS = 72;
export const MAX_STALE_HOURS = 720;

export type ResourceEnv = Record<string, string | undefined>;

export function resolveStaleHours(env: ResourceEnv = process.env): { staleHours: number; warnings: string[] } {
  const raw = env.MDIS_RESOURCE_STALE_HOURS?.trim();
  if (!raw) return { staleHours: DEFAULT_STALE_HOURS, warnings: [] };
  if (/^\d+$/.test(raw)) {
    const hours = Number(raw);
    if (hours >= 1 && hours <= MAX_STALE_HOURS) return { staleHours: hours, warnings: [] };
  }
  return {
    staleHours: DEFAULT_STALE_HOURS,
    warnings: [`MDIS_RESOURCE_STALE_HOURS harus bilangan bulat 1–${MAX_STALE_HOURS}; memakai ${DEFAULT_STALE_HOURS}.`],
  };
}
