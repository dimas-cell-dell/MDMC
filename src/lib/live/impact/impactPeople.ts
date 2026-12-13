/**
 * N25-9 - jumlah orang yang BOLEH dipakai menghitung kebutuhan/Kelas Respons dari Penilaian Dampak Live (I-12).
 * Hanya angka berbasis RESMI/DILAPORKAN (atau jiwa pengungsi TURUNAN dari KK pengungsi yang dilaporkan, berstatus
 * sementara). Tanpa itu: "belum dapat dihitung" (bukan 1, bukan 0) dan hal itu TIDAK menurunkan Kelas Respons.
 */
import type { ImpactAssessment, ImpactBasis } from "./impactTypes";

export const NEEDS_NOT_COMPUTABLE_NOTICE =
  "Belum dapat dihitung: belum ada angka jiwa terdampak atau pengungsi berbasis laporan (DILAPORKAN) atau resmi. Kebutuhan dasar tidak ditebak dari luas atau radius, dan ketiadaan angka ini tidak menurunkan Kelas Respons.";

export interface LivePeopleForNeeds {
  computable: boolean;
  affectedPeople: number;
  displacedPeople: number;
  /** true bila jiwa pengungsi TURUNAN dari KK (hitungan sementara). */
  provisional: boolean;
}

const REPORTED: ReadonlySet<ImpactBasis> = new Set<ImpactBasis>(["RESMI", "DILAPORKAN"]);

function mid(min: number, max: number): number {
  return Math.round((min + max) / 2);
}

/**
 * @param legacy kolom lama kejadian; HANYA dipakai bila tidak ada penilaian sama sekali (mis. gempa dengan estimasi
 * model fisik/ShakeMap yang tidak berasal dari laporan). Hasilnya selalu "sementara".
 */
export function livePeopleForNeeds(
  assessment: ImpactAssessment | undefined,
  legacy?: { affected: number; displaced: number }
): LivePeopleForNeeds {
  const none: LivePeopleForNeeds = { computable: false, affectedPeople: 0, displacedPeople: 0, provisional: false };
  if (!assessment) {
    if (legacy && Number.isFinite(legacy.affected) && legacy.affected > 0) {
      return { computable: true, affectedPeople: Math.round(legacy.affected), displacedPeople: Math.max(0, Math.round(legacy.displaced)), provisional: true };
    }
    return none;
  }
  const jiwa = assessment.fields.jiwaTerdampak;
  const jiwaP = assessment.fields.mengungsiJiwa;
  const kkP = assessment.fields.mengungsiKk;
  const affectedKnown = !!jiwa && REPORTED.has(jiwa.basis) && jiwa.max > 0;
  const displacedReported = !!jiwaP && REPORTED.has(jiwaP.basis);
  const displacedDerived = !!jiwaP && jiwaP.basis === "TURUNAN" && !!kkP && REPORTED.has(kkP.basis);
  const displacedKnown = (displacedReported || displacedDerived) && !!jiwaP && jiwaP.max > 0;
  if (!affectedKnown && !displacedKnown) return none;
  const displaced = displacedKnown && jiwaP ? mid(jiwaP.min, jiwaP.max) : 0;
  const affected = affectedKnown && jiwa ? mid(jiwa.min, jiwa.max) : displaced;
  return { computable: true, affectedPeople: Math.max(1, affected), displacedPeople: displaced, provisional: displacedKnown && displacedDerived };
}