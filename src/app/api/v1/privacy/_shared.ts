/**
 * N21-3 — bagian bersama rute ekspor/hapus data subjek: skema subjek dan pemetaan kode galat ke HTTP.
 * (Berkas berawalan `_` tidak menjadi rute Next.js.)
 */
import { z } from "zod";
import type { SubjectErrorCode, SubjectSelector } from "@/lib/privacy/subjectData";

export const SubjectSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("pengguna"), userId: z.string().min(1).max(120) }),
  z.object({
    kind: z.literal("relawan"),
    name: z.string().max(140).optional(),
    contact: z.string().max(120).optional(),
  }),
]);

export function toSelector(parsed: z.infer<typeof SubjectSchema>): SubjectSelector {
  return parsed.kind === "pengguna"
    ? { kind: "pengguna", userId: parsed.userId }
    : { kind: "relawan", name: parsed.name, contact: parsed.contact };
}

export const SUBJECT_ERROR_STATUS: Record<SubjectErrorCode, number> = {
  INVALID_SUBJECT: 422,
  NOT_FOUND: 404,
  LAST_ADMIN: 409,
};
