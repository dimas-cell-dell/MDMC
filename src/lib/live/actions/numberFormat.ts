/**
 * N25-9 - format angka Indonesia tanpa bergantung ICU (modul daun kecil: dipakai beranda tanpa menarik mesin kartu).
 * Menolak nilai tak terhingga/NaN agar tidak pernah tampil "NaN" di layar.
 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Error("Angka tidak sah untuk ditampilkan.");
  const rounded = Math.round(value * 10) / 10;
  const [int, frac] = Math.abs(rounded).toString().split(".");
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${rounded < 0 ? "-" : ""}${grouped}${frac ? `,${frac}` : ""}`;
}

export function formatRange(min: number, max: number): string {
  const a = formatNumber(min);
  const b = formatNumber(max);
  return min === max ? a : `${a}–${b}`;
}
