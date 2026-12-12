import { eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { fictionalPersonnel } from "@/db/schema";
import { getWorldState } from "./clock";
import { fieldReporterId } from "./scenario";

export interface StoryReporter {
  id: string;
  /** Nama FIKTIF dari `data/fiktif/nama.csv` (tabel `fictional_personnel`), bukan orang nyata. */
  name: string;
}

/**
 * Tokoh benang cerita tur (G17): relawan pelapor lapangan yang sama dengan pelapor pada
 * peristiwa `field.report.verified`. Dibaca dari seed dunia + tabel personel fiktif, jadi
 * tersedia sejak Bab 6 (sebelum peristiwa verifikasi 08:15) tanpa mengetik nama di teks tur.
 */
export async function getStoryReporter(db: MdisDb): Promise<StoryReporter | null> {
  const state = await getWorldState(db);
  const id = fieldReporterId(state.seed);
  const rows = await db
    .select({ id: fictionalPersonnel.id, name: fictionalPersonnel.name })
    .from(fictionalPersonnel)
    .where(eq(fictionalPersonnel.id, id))
    .limit(1);
  return rows[0] ?? null;
}
