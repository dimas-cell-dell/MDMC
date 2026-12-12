/**
 * Data preset skenario HP Relawan (Bab 6, 7, 20 dan simulasi mandiri).
 *
 * Berkas DATA: nama wilayah, sungai, dan unit pelapor fiktif hidup di sini — bukan di
 * komponen `src/components/tour/*.tsx` (G20 region-agnostic, N19-2). Seluruh angka pada
 * preset adalah masukan formulir SIMULASI relawan, bukan keluaran dunia.
 */

import type { HazardType } from "@/lib/types/incident";
import type { MitigationIconKind } from "@/components/animations/MitigationVectorIcons";

export interface MobileScenarioPreset {
  id: "lahar_gendol" | "banjir_code" | "longsor_menoreh" | "gempa_bantul";
  shortLabel: string;
  title: string;
  kalurahan: string;
  kapanewon: string;
  kabupaten: string;
  hazardType: HazardType;
  iconKind: MitigationIconKind;
  reporterName: string;
  reporterUnit: string;
  summary: string;
  affectedEstimate: number;
  displacedEstimate: number;
  areaKm2: number;
  kalurahanCount: number;
  coordinates: [number, number];
  severity: "rendah" | "sedang" | "tinggi";
  photoCaption: string;
}

export const MOBILE_VOLUNTEER_PRESETS: readonly MobileScenarioPreset[] = [
  {
    id: "lahar_gendol",
    shortLabel: "Lahar Gendol",
    title: "Lahar Dingin Kali Gendol",
    kalurahan: "Glagaharjo",
    kapanewon: "Cangkringan",
    kabupaten: "Sleman",
    hazardType: "lahar_dingin",
    iconKind: "lahar_dingin",
    reporterName: "Relawan Fiktif PRM Glagaharjo",
    reporterUnit: "PRM Glagaharjo / Relawan MDMC Sleman",
    summary:
      "Jembatan dusun Glagaharjo tertimbun pasir lahar dingin, 140 KK mulai mengungsi ke SD Muhammadiyah Cangkringan (SIMULASI).",
    affectedEstimate: 2185,
    displacedEstimate: 656,
    areaKm2: 4.62,
    kalurahanCount: 5,
    coordinates: [110.445, -7.638],
    severity: "tinggi",
    photoCaption: "Ilustrasi kondisi alur Kali Gendol hulu · SIMULASI",
  },
  {
    id: "banjir_code",
    shortLabel: "Banjir Code",
    title: "Banjir Luapan Kali Code",
    kalurahan: "Cokrodiningratan",
    kapanewon: "Jetis",
    kabupaten: "Kota Yogyakarta",
    hazardType: "banjir",
    iconKind: "banjir",
    reporterName: "Relawan Fiktif PCM Jetis",
    reporterUnit: "PCM Jetis / Relawan MDMC Kota Yogyakarta",
    summary:
      "Air Kali Code meluap 90 cm ke permukiman bantaran Cokrodiningratan dan Gowongan; perahu karet & evakuasi lansia dibutuhkan (SIMULASI).",
    affectedEstimate: 4850,
    displacedEstimate: 890,
    areaKm2: 6.4,
    kalurahanCount: 7,
    coordinates: [110.3695, -7.7825],
    severity: "tinggi",
    photoCaption: "Ilustrasi luapan bantaran Kali Code · SIMULASI",
  },
  {
    id: "longsor_menoreh",
    shortLabel: "Longsor Menoreh",
    title: "Longsor Perbukitan Menoreh",
    kalurahan: "Sidoharjo",
    kapanewon: "Samigaluh",
    kabupaten: "Kulon Progo",
    hazardType: "longsor",
    iconKind: "cuaca_ekstrem",
    reporterName: "Relawan Fiktif MDMC Kulon Progo",
    reporterUnit: "PCM Samigaluh / Relawan MDMC Kulon Progo",
    summary:
      "Tebing 25 meter di jalur utama Samigaluh longsor menutup akses 3 pedukuhan; 4 rumah terancam dan jalur alternatif disiapkan (SIMULASI).",
    affectedEstimate: 920,
    displacedEstimate: 240,
    areaKm2: 1.8,
    kalurahanCount: 4,
    coordinates: [110.158, -7.694],
    severity: "sedang",
    photoCaption: "Ilustrasi lereng tebing Menoreh · SIMULASI",
  },
  {
    id: "gempa_bantul",
    shortLabel: "Gempa Bantul",
    title: "Gempa M5,9 Bantul (Sinyal Putus)",
    kalurahan: "Srihardono",
    kapanewon: "Pundong",
    kabupaten: "Bantul",
    hazardType: "gempa",
    iconKind: "gempa",
    reporterName: "Relawan Fiktif MDMC Bantul",
    reporterUnit: "PCM Pundong / Relawan MDMC Bantul",
    summary:
      "Guncangan gempa kuat M5,9 terasa di Pundong–Imogiri, sinyal seluler putus, warga berkumpul di halaman masjid & sekolah AUM (SIMULASI).",
    affectedEstimate: 7002,
    displacedEstimate: 995,
    areaKm2: 8.4,
    kalurahanCount: 8,
    coordinates: [110.356, -7.942],
    severity: "tinggi",
    photoCaption: "Ilustrasi episenter & antrean radio ORARI/RAPI · SIMULASI",
  },
] as const;
