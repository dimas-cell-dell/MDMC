/**
 * Label wilayah yang dirujuk kunci fakta Ringkasan (data skenario, bukan komponen).
 *
 * Kunci fakta `slemanAffected`/`bantulDisplaced` dst. menamai kabupaten skenario; label tampil
 * dibaca dari sini agar `Summary.tsx` tidak mengetik nama kabupaten (G20). Pada N19-4/N19-5
 * label ini diturunkan dari paket wilayah/dunia.
 */
export const TOUR_RINGKASAN_WILAYAH = {
  utama: "Sleman",
  kedua: "Bantul",
} as const;
