import { ALL_ROLES } from "@/lib/auth/roles";
import type { EskalasiKelasFacts, EskalasiSkalaFacts } from "@/lib/world/facts";

/**
 * Baris "Eskalasi Skala" untuk PDF Ringkasan Hari (N19-5 · AGENTS.md §4.5, Satu Dunia, Satu Angka).
 *
 * Murni: tidak memuat jam, rasio, atau jumlah kabupaten yang diketik. Semuanya berasal dari
 * `getWorldOperationalFacts().eskalasi` (payload peristiwa `kelas.approved` dan `kelas_b.approved`).
 * Klausa yang datanya tak ada ditahan, bukan diisi angka cadangan. Kelas Respons adalah usulan
 * internal MDMC; baris ini tidak pernah menjadi status resmi pemerintah.
 */

function unitPenyetuju(roleId: string | null): string | null {
  if (roleId === null) return null;
  return ALL_ROLES.find((r) => r.id === roleId)?.unit ?? null;
}

function lokasiKelas(kelas: "C" | "B", k: EskalasiKelasFacts): string[] {
  const bagian: string[] = [];
  if (kelas === "C") {
    const nama = k.kabupatenList.join(", ");
    const lokasi = [k.skala, nama].filter((x): x is string => x !== null && x.length > 0).join(" ");
    if (lokasi) bagian.push(lokasi);
    return bagian;
  }
  if (k.skala) bagian.push(k.skala);
  if (k.kabupatenCount !== null) {
    bagian.push(`${k.kabupatenCount} kabupaten`);
  } else if (k.kabupatenList.length > 0) {
    bagian.push(`kabupaten ${k.kabupatenList.join(", ")}`);
  }
  return bagian;
}

function klausaKelas(kelas: "C" | "B", k: EskalasiKelasFacts, asistensiPp: boolean): string {
  const bagian = lokasiKelas(kelas, k);
  if (k.rasioDaerahPct !== null) bagian.push(`rasio daerah ${k.rasioDaerahPct}%`);
  if (kelas === "B" && k.rasioWilayahPct !== null) bagian.push(`rasio wilayah ${k.rasioWilayahPct}%`);

  const poskor = kelas === "C" ? "Poskorda" : "Poskorwil";
  const unit = unitPenyetuju(k.approverRole);
  let akibat = poskor;
  if (unit !== null) akibat += ` disetujui ${unit}`;
  if (kelas === "B" && asistensiPp) akibat += " + koordinasi tawaran asistensi ke MDMC PP";

  const rincian = bagian.length > 0 ? `${bagian.join(", ")} -> ${akibat}` : akibat;
  return `Kelas ${kelas} (${rincian})`;
}

export function eskalasiSkalaLine(eskalasi: EskalasiSkalaFacts): string {
  const { kelasC, kelasB, asistensiPp } = eskalasi;
  const awal = kelasC !== null ? `${kelasC.jam} ${klausaKelas("C", kelasC, asistensiPp)}` : null;

  if (kelasB === null) {
    return awal === null
      ? "- Eskalasi Skala: belum ada eskalasi pada jam dunia ini (Kelas C dan Kelas B belum disahkan)."
      : `- Eskalasi Skala: ${awal}; belum naik ke Kelas B pada jam dunia ini.`;
  }

  const klausaB = klausaKelas("B", kelasB, asistensiPp);
  return awal === null
    ? `- Eskalasi Skala: ${kelasB.jam} ${klausaB}.`
    : `- Eskalasi Skala: ${awal} naik ${kelasB.jam} menjadi ${klausaB}.`;
}
