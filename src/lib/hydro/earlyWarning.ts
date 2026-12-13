import { BMKG_SIAGA_COLORS, evaluateSiaga, type SiagaLevel } from "@/lib/engines/siaga";
import type { BasinHydroResult, OfficialAlertsResult } from "./service";
import { HYDRO_SOURCES, type HydroSourceStatus } from "./sources";

export interface InternalSuggestion {
  /** ATURAN §4.1: usulan internal selalu berlabel ini. */
  label: "Internal MDMC (usulan)";
  level: SiagaLevel;
  levelLabel: string;
  rgb: string;
  textColor: string;
  rationale: string;
}

export interface EarlyWarningBasinView {
  id: string;
  river: string;
  kabupaten: string;
  rainStatus: BasinHydroResult["rainStatus"];
  rain: BasinHydroResult["rain"];
  dischargeStatus: BasinHydroResult["dischargeStatus"];
  discharge: BasinHydroResult["discharge"];
  /** `null` bila curah hujan 1 jam tidak tersedia (tidak ada usulan tanpa data). */
  internal: InternalSuggestion | null;
}

export interface EarlyWarningView {
  dataStatus: "LIVE";
  generatedAt: string;
  basins: EarlyWarningBasinView[];
  /** Kolom terpisah "Status Resmi": diisi hanya dari peringatan dini BMKG; tidak pernah dari usulan internal. */
  official: {
    columnTitle: "Status Resmi";
    source: "BMKG (CAP nowcast)";
    status: OfficialAlertsResult["status"];
    alerts: OfficialAlertsResult["alerts"];
    note: string;
  };
  sources: readonly HydroSourceStatus[];
  disclaimer: string;
}

function suggestInternal(result: BasinHydroResult): InternalSuggestion | null {
  const h1 = result.rain?.h1;
  if (h1 === null || h1 === undefined) return null;
  const assessment = evaluateSiaga({ kabupaten: result.basin.kabupaten, rainfallMmPerHour: h1, probability6h: 0 });
  const spec = BMKG_SIAGA_COLORS[assessment.level];
  return {
    label: "Internal MDMC (usulan)",
    level: assessment.level,
    levelLabel: spec.label,
    rgb: spec.rgb,
    textColor: spec.textColor,
    rationale: `Hujan 1 jam ${h1} mm (analisis model, bukan pos hujan) dinilai dengan ambang internal MDMC; ini usulan, bukan status resmi.`,
  };
}

export function buildEarlyWarningView(results: readonly BasinHydroResult[], official: OfficialAlertsResult, now: Date): EarlyWarningView {
  return {
    dataStatus: "LIVE",
    generatedAt: now.toISOString(),
    basins: results.map((result) => ({
      id: result.basin.id,
      river: result.basin.river,
      kabupaten: result.basin.kabupaten,
      rainStatus: result.rainStatus,
      rain: result.rain,
      dischargeStatus: result.dischargeStatus,
      discharge: result.discharge,
      internal: suggestInternal(result),
    })),
    official: {
      columnTitle: "Status Resmi",
      source: "BMKG (CAP nowcast)",
      status: official.status,
      alerts: official.alerts,
      note:
        official.alerts.length === 0
          ? official.status === "offline"
            ? "Peringatan dini resmi tidak dapat dimuat saat ini."
            : "Tidak ada peringatan dini cuaca BMKG aktif untuk DIY pada pembaruan terakhir."
          : "Status resmi hanya dari BMKG; tidak dihitung dari data model di atas.",
    },
    sources: HYDRO_SOURCES,
    disclaimer:
      "Data hujan/debit di sini adalah keluaran model global (bukan pembacaan pos hujan atau pos duga air) dan tanpa ambang resmi; gunakan sebagai petunjuk dini, bukan dasar penetapan status.",
  };
}