import type { HydroBasin } from "./types";

/**
 * DAS prioritas DIY (spesifikasi L4 N22-1). Koordinat adalah TITIK ACUAN perkiraan (hulu DAS untuk hujan, sel model
 * terdekat untuk debit), bukan lokasi pos pengamatan. Gendol dan Boyong adalah sungai kecil lereng Merapi: model debit
 * global tidak mewakilinya, sehingga hanya hujan yang dipantau.
 */
export const HYDRO_BASINS: readonly HydroBasin[] = [
  { id: "gendol", river: "Kali Gendol", kabupaten: "Sleman", rain: { lat: -7.62, lng: 110.44 }, discharge: null },
  { id: "boyong", river: "Kali Boyong", kabupaten: "Sleman", rain: { lat: -7.63, lng: 110.41 }, discharge: null },
  { id: "code", river: "Kali Code", kabupaten: "Sleman/Kota Yogyakarta", rain: { lat: -7.75, lng: 110.39 }, discharge: { lat: -7.8, lng: 110.37 } },
  { id: "opak", river: "Kali Opak", kabupaten: "Bantul", rain: { lat: -7.9, lng: 110.4 }, discharge: { lat: -7.95, lng: 110.36 } },
  { id: "oyo", river: "Kali Oyo", kabupaten: "Gunungkidul/Bantul", rain: { lat: -7.93, lng: 110.47 }, discharge: { lat: -7.95, lng: 110.42 } },
];

export function getBasin(id: string): HydroBasin | undefined {
  return HYDRO_BASINS.find((basin) => basin.id === id);
}