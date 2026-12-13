/**
 * N23-3 - himpunan laporan warga turunan deterministik untuk Mode Simulasi (I-6): tetap, tanpa acak/jam, bergantung hanya
 * pada jam dunia (laporan muncul saat jam dunia melewati jam kirimnya). Tidak disimpan dan tidak masuk `world_events`.
 * Seluruhnya fiktif: tanpa nama/kontak orang, foto berupa ilustrasi SVG berlabel SIMULASI.
 */
import { createHash } from "node:crypto";
import { hhmmToIso } from "@/lib/time";
import type { HazardType } from "@/lib/types/incident";
import type { CitizenReportRecord } from "./types";

interface Fixture {
  key: string;
  hhmm: string;
  hazard: HazardType;
  lat: number;
  lng: number;
  placeLabel: string;
  kabupaten: string;
  detailText: string;
  device: number;
  photo: boolean;
}

const FIXTURES: readonly Fixture[] = [
  { key: "a1", hhmm: "07:20", hazard: "lahar_dingin", lat: -7.5995, lng: 110.451, placeLabel: "Kali Gendol bagian atas", kabupaten: "Sleman", detailText: "Air sungai keruh naik cepat dan terdengar gemuruh dari hulu.", device: 1, photo: true },
  { key: "a2", hhmm: "07:35", hazard: "lahar_dingin", lat: -7.601, lng: 110.4525, placeLabel: "Kali Gendol bagian atas", kabupaten: "Sleman", detailText: "Aliran material pasir dan batu mulai melewati tanggul.", device: 2, photo: false },
  { key: "a3", hhmm: "07:50", hazard: "lahar_dingin", lat: -7.6002, lng: 110.4498, placeLabel: "Kali Gendol bagian atas", kabupaten: "Sleman", detailText: "Jembatan kecil di dekat dusun mulai tergenang material.", device: 3, photo: true },
  { key: "b1", hhmm: "08:10", hazard: "banjir", lat: -7.887, lng: 110.329, placeLabel: "Bantaran Kali Opak", kabupaten: "Bantul", detailText: "Genangan setinggi lutut di jalan kampung dekat bantaran.", device: 4, photo: false },
  { key: "c1", hhmm: "08:40", hazard: "longsor", lat: -7.795, lng: 110.145, placeLabel: "Lereng perbukitan Menoreh", kabupaten: "Kulon Progo", detailText: "Tebing di tepi jalan desa longsor sebagian, jalan tertutup tanah.", device: 5, photo: false },
];

function deviceHash(n: number): string {
  return createHash("sha256").update(`sim-device-${n}`, "utf8").digest("hex").slice(0, 16);
}

/** Laporan turunan yang sudah "masuk" pada jam dunia `nowIso` (format ISO jam dunia). */
export function buildSimulationCitizenReports(nowIso: string): CitizenReportRecord[] {
  const out: CitizenReportRecord[] = [];
  for (const fx of FIXTURES) {
    const at = hhmmToIso(fx.hhmm);
    if (at > nowIso) continue;
    out.push({
      id: `cr_sim_${fx.key}`,
      clientRef: `sim-turunan-${fx.key}`,
      hazard: fx.hazard,
      lat: fx.lat,
      lng: fx.lng,
      placeLabel: fx.placeLabel,
      kabupaten: fx.kabupaten,
      detailText: fx.detailText,
      inputMode: fx.device % 2 === 0 ? "suara" : "ketik",
      photoB64: null,
      illustration: fx.photo,
      contactInfo: null,
      deviceHash: deviceHash(fx.device),
      consentAt: at,
      createdAt: at,
      assignmentId: null,
    });
  }
  return out;
}

export function isDerivedReportId(id: string): boolean {
  return id.startsWith("cr_sim_");
}
