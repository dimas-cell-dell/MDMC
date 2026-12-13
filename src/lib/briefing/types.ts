/**
 * N23-1 - tipe Briefing Pagi Ketua MDMC & Tanya Data. Seluruh masukan dikumpulkan satu kali oleh pemuat (`load.ts`) dari
 * sumber tunggal (fakta dunia / basis data Live); komposer dan penjawab bersifat MURNI (tanpa jam, acak, atau jaringan).
 */
import type { SiagaLevel } from "@/lib/engines/siaga";
import type { ImpactCitation } from "@/lib/live/impact/impactView";

export type BriefingMode = "simulation" | "live";

export type BriefingSectionId =
  | "keputusan_hari_ini"
  | "kejadian"
  | "siaga_resmi"
  | "wilayah_risiko"
  | "kapasitas"
  | "tindak_lanjut"
  | "hoaks"
  | "cuaca_hidrologi";

export const BRIEFING_SECTIONS: readonly { id: BriefingSectionId; title: string }[] = [
  { id: "keputusan_hari_ini", title: "Tiga hal yang perlu diputuskan hari ini" },
  { id: "kejadian", title: "Kejadian aktif & perubahan" },
  { id: "siaga_resmi", title: "Tingkat Siaga internal & Status Resmi" },
  { id: "wilayah_risiko", title: "Wilayah paling berisiko" },
  { id: "kapasitas", title: "Kapasitas yang perlu dikonfirmasi" },
  { id: "tindak_lanjut", title: "Tindak lanjut jatuh tempo" },
  { id: "hoaks", title: "Hoaks aktif" },
  { id: "cuaca_hidrologi", title: "Cuaca, hidrologi, & sumber" },
];

export interface SourceRef {
  label: string;
  /** Rute internal aplikasi (diawali `/`). */
  href: string;
}

export interface BriefingIncident {
  id: string;
  title: string;
  hazardLabel: string | null;
  lifecycle: string | null;
  affected: number | null;
  displaced: number | null;
  href: string;
  /** N25-9 (Live): penilaian dampak tunggal; `undefined` pada Simulasi. Angka `affected`/`displaced` TIDAK dipakai untuk Live. */
  impact?: { headlineText: string; hasNumber: boolean; citations: ImpactCitation[] };
}

/** N25-9: butir "Tiga hal yang perlu diputuskan hari ini" (dari Kartu Tindakan; Internal MDMC (usulan)). */
export interface BriefingDecision {
  rank: number;
  priority: string;
  headline: string;
  why: string;
  dueBy: string;
  numbersUnconfirmed: boolean;
  incidentId: string;
}

export interface SiagaEntry {
  kabupaten: string;
  level: SiagaLevel;
  levelLabel: string;
  riskIndex: number | null;
  riskCategory: string | null;
  /** Dasar penilaian yang terdokumentasi (rumus/ambang) — ditampilkan bersama peringkat. */
  basis: string;
}

export interface OfficialEntry {
  scope: string;
  agency: string;
  text: string;
}

export interface FollowUpEntry {
  id: string;
  incidentTitle: string;
  text: string;
  /** Jabatan, bukan nama orang. */
  ownerTitle: string;
  dueDate: string;
  href: string;
}

export interface HoaxEntry {
  title: string;
  channel: string;
}

export interface HydroBasinEntry {
  river: string;
  kabupaten: string;
  rainMm1h: number | null;
  internalLevelLabel: string | null;
  observedAt: string | null;
  fresh: boolean;
}

export interface DeadSourceEntry {
  id: string;
  name: string;
  status: string;
}

export interface NeedsEntry {
  posyanNeeded: number;
  waterLitersPerDay: number;
  shelterSqm: number;
  latrinesNeeded: number;
  tenagaMedisTotal: number;
}

export interface UnitEntry {
  kabupaten: string;
  count: number;
  unknown: number;
}

export type OvernightInfo =
  | { kind: "sim"; lastBeat: string | null; totalEvents: number }
  | { kind: "live"; newCount: number; updatedCount: number; windowHours: number };

export interface BriefingInput {
  mode: BriefingMode;
  nowIso: string;
  worldHhmm: string | null;
  incidents: BriefingIncident[];
  /** Live: jumlah laporan PERLU_VERIFIKASI (belum dianggap terkonfirmasi). `null` = tidak berlaku. */
  unverifiedCount: number | null;
  overnight: OvernightInfo | null;
  siaga: SiagaEntry[];
  official: { entries: OfficialEntry[]; note: string };
  responseClass: { value: "PANTAU" | "C" | "B" | "A" | null; rasioDaerahPct: number | null; rasioWilayahPct: number | null };
  capacity: { unknownCount: number | null; totalCount: number | null };
  /** `null` = sumber tindak lanjut tidak tersedia pada mode ini; `[]` = tersedia dan tidak ada yang lewat tenggat. */
  followUps: FollowUpEntry[] | null;
  /** N23-2: tindak lanjut rapat harian yang sudah DISAHKAN dan belum selesai (butir USULAN tidak ikut). Opsional. */
  meetingActions?: FollowUpEntry[];
  hoaxes: HoaxEntry[] | null;
  /** Live saja. `null` = tidak berlaku/tidak tersedia. */
  hydro: { basins: HydroBasinEntry[] } | null;
  deadSources: DeadSourceEntry[] | null;
  impact: { affected: number; displaced: number; kabupatenList: string[] } | null;
  needs: NeedsEntry | null;
  donation: { cashIdr: number } | null;
  units: UnitEntry[];
  /** N25-9 (Live saja). `undefined` = tidak berlaku; `items: []` + `emptyNote` = tidak ada keputusan mendesak. */
  decisions?: { items: BriefingDecision[]; emptyNote: string | null; followUpLines?: string[] };
}

export interface InternalColumn {
  badge: "Internal MDMC (usulan)";
  text: string;
}

export interface OfficialColumn {
  columnTitle: "Status Resmi";
  text: string;
}

export interface BriefingItem {
  id: string;
  section: BriefingSectionId;
  text: string;
  sources: SourceRef[];
  /** Hanya pada butir Tingkat Siaga: dua kolom terpisah (AGENTS.md §4.1). */
  internal?: InternalColumn;
  official?: OfficialColumn;
  /** Dasar penilaian terdokumentasi (mis. rumus indeks risiko). */
  basis?: string;
}

export interface HeldSection {
  section: BriefingSectionId;
  title: string;
  reason: string;
}

export interface Briefing {
  mode: BriefingMode;
  dataLabel: "SIMULASI" | "LIVE";
  generatedAt: string;
  title: string;
  items: BriefingItem[];
  held: HeldSection[];
  /** Satu sumber teks untuk narator (Dengarkan) dan subtitel. */
  sentences: string[];
}
