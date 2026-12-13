/**
 * N25-4 - tipe inti Penilaian Dampak Live (prompt N25 §3.2). Modul daun: tanpa impor aplikasi, murni tipe + peta konstan.
 *
 * Aturan tata kelola (AGENTS.md §4.1): seluruh nilai di sini adalah INTERNAL MDMC (usulan). Basis `RESMI` hanya boleh
 * diisi dari umpan terstruktur otoritas atau impor manusia berwenang (N25-10); ekstraktor teks media tidak pernah
 * menghasilkan `RESMI`.
 */

export type ImpactBasis = "RESMI" | "DILAPORKAN" | "TURUNAN" | "MODEL" | "TIDAK_ADA";

export type ImpactPhase = "MENINGKAT" | "PUNCAK" | "SURUT" | "PULIH" | "TAK_DIKETAHUI";

export type ImpactUnit = "rt" | "rw" | "kk" | "jiwa" | "rumah" | "desa" | "dusun" | "kecamatan" | "cm" | "unit" | "ha";

/**
 * Bidang dampak. Daftar spesifikasi (prompt §3.2) ditambah empat bidang yang diperlukan agar tidak ada angka yang
 * dipaksakan ke kelas yang salah (dicatat di docs/DEVIATIONS.md): `rwTerdampak`, `rumahTerdampak` (retak/tertimbun/
 * terdampak tanpa kelas), `rumahRusak` (rusak tanpa kelas), `dusunTerdampak`.
 */
export type ImpactField =
  | "rtTerdampak"
  | "rwTerdampak"
  | "kkTerdampak"
  | "jiwaTerdampak"
  | "rumahTerdampak"
  | "rumahTerendam"
  | "rumahRusak"
  | "rumahRusakRingan"
  | "rumahRusakSedang"
  | "rumahRusakBerat"
  | "rumahHanyut"
  | "mengungsiKk"
  | "mengungsiJiwa"
  | "meninggal"
  | "lukaLuka"
  | "hilang"
  | "desaTerdampak"
  | "dusunTerdampak"
  | "kecamatanTerdampak"
  | "tinggiAirCm"
  | "fasumRusak"
  | "lahanHa";

/** Satu satuan tetap per bidang: kesalahan satuan (rumah <-> cm) mustahil secara konstruksi. */
export const IMPACT_FIELD_UNIT: Readonly<Record<ImpactField, ImpactUnit>> = {
  rtTerdampak: "rt",
  rwTerdampak: "rw",
  kkTerdampak: "kk",
  jiwaTerdampak: "jiwa",
  rumahTerdampak: "rumah",
  rumahTerendam: "rumah",
  rumahRusak: "rumah",
  rumahRusakRingan: "rumah",
  rumahRusakSedang: "rumah",
  rumahRusakBerat: "rumah",
  rumahHanyut: "rumah",
  mengungsiKk: "kk",
  mengungsiJiwa: "jiwa",
  meninggal: "jiwa",
  lukaLuka: "jiwa",
  hilang: "jiwa",
  desaTerdampak: "desa",
  dusunTerdampak: "dusun",
  kecamatanTerdampak: "kecamatan",
  tinggiAirCm: "cm",
  fasumRusak: "unit",
  lahanHa: "ha",
};

export const IMPACT_FIELDS: readonly ImpactField[] = Object.keys(IMPACT_FIELD_UNIT) as ImpactField[];

/** Cara angka dinyatakan sumber. `batas_*` = hanya batas (min = max = angka tertulis), bukan nilai pasti. */
export type ImpactQualifier = "pasti" | "perkiraan" | "rentang" | "batas_bawah" | "batas_atas" | "kata_kasar";

export interface ImpactEvidence {
  sourceId: string;
  sourceName: string;
  url?: string;
  /** Potongan teks sumber (<= 200 karakter). */
  span: string;
  kind: "kutipan-langsung" | "turunan";
}

/** Hasil ekstraksi satu angka dari teks. Selalu `DILAPORKAN` (tidak pernah `RESMI`). */
export interface ExtractedImpact {
  field: ImpactField;
  min: number;
  max: number;
  unit: ImpactUnit;
  basis: "DILAPORKAN";
  phase: ImpactPhase;
  qualifier: ImpactQualifier;
  /** 0..1: seberapa eksplisit angka itu (1 = angka pasti; "puluhan" = 0,4). Masukan rumus keyakinan §3.6. */
  explicitness: number;
  /** Lokasi yang dicakup angka bila disebut dekat angka ("Cipete Utara"), selain itu null. */
  scope: string | null;
  /** Potongan klausa sumber (<= 200 karakter). */
  span: string;
  /** Waktu-berlaku = waktu terbit sumber (BUKAN waktu ambil). */
  asOf: string;
  sourceName: string;
  /** "2 dari 8 kecamatan": nilai = 2, `ofTotal` = 8. */
  ofTotal?: number;
}

export interface ExtractImpactContext {
  /** ISO waktu terbit sumber. */
  publishedAt: string;
  hazard: string;
  sourceName: string;
}

/** Tingkat sumber: menentukan prioritas fusi (RESMI > TERVERIFIKASI > MEDIA). */
export type ImpactSourceTier = "RESMI" | "TERVERIFIKASI" | "MEDIA";

/** Satu angka dari satu sumber, masukan fusi. Selalu dapat diserialisasi JSON (disimpan di `ImpactAssessment.candidates`). */
export interface ImpactCandidate {
  field: ImpactField;
  min: number;
  max: number;
  unit: ImpactUnit;
  sourceTier: ImpactSourceTier;
  /** Identitas sumber (id insiden/URL). Angka identik dari sumber yang sama dihitung sekali. */
  sourceId: string;
  sourceName: string;
  url?: string;
  asOf: string;
  phase: ImpactPhase;
  scope: string | null;
  qualifier: ImpactQualifier;
  explicitness: number;
  /** 0..1, kehandalan sumber (media dikenal 0,9; resmi/relawan terverifikasi 1). */
  reliability: number;
  span: string;
}

export interface ImpactValue {
  min: number;
  max: number;
  unit: ImpactUnit;
  basis: ImpactBasis;
  confidence: number;
  asOf: string;
  phase: ImpactPhase;
  scope: string | null;
  evidence: ImpactEvidence[];
  derivedFrom?: string[];
  qualifier?: ImpactQualifier;
  /** Teks aturan turunan/asumsi berlabel (hanya `TURUNAN`/`MODEL`). */
  assumption?: string;
  /** N25-6: data apa yang paling menurunkan ketidakpastian nilai turunan ini. */
  uncertaintyDrivers?: string[];
  /** N25-7: persetujuan/koreksi koordinator MDMC. Tetap Internal MDMC (usulan); tidak pernah `RESMI`. */
  verification?: ImpactVerification;
}

export type ImpactCorrectionAction = "setujui" | "koreksi" | "tolak";

/** Nilai sumber sebelum koreksi; disimpan sebagai pembanding (tidak pernah dihapus). */
export interface ImpactCorrectionOriginal {
  min: number;
  max: number;
  basis: ImpactBasis;
  phase: ImpactPhase;
  sourceName: string;
}

export interface ImpactVerification {
  status: "DISETUJUI" | "DIKOREKSI";
  /** Id peran (bukan nama orang). Teks alasan tidak disertakan pada penilaian publik. */
  byRole: string;
  at: string;
  original: ImpactCorrectionOriginal | null;
}

/** Satu koreksi manusia pada satu bidang (tersimpan di `live_impact_correction`). */
export interface ImpactCorrection {
  id: string;
  incidentId: string;
  field: ImpactField;
  action: ImpactCorrectionAction;
  min: number | null;
  max: number | null;
  reason: string;
  actorRole: string;
  at: string;
  original: ImpactCorrectionOriginal | null;
}

/** Tampilan publik koreksi (tanpa teks alasan dan id pengguna). */
export interface ImpactCorrectionView {
  field: ImpactField;
  action: ImpactCorrectionAction;
  min: number | null;
  max: number | null;
  actorRole: string;
  at: string;
  original: ImpactCorrectionOriginal | null;
}

export interface ImpactSnapshot {
  asOf: string;
  phase: ImpactPhase;
  fields: Partial<Record<ImpactField, ImpactValue>>;
}

export interface ImpactConflict {
  field: ImpactField;
  values: Array<{ min: number; max: number; basis: ImpactBasis; sourceName: string }>;
  note: string;
}

export interface ImpactAssessment {
  incidentId: string;
  fields: Partial<Record<ImpactField, ImpactValue>>;
  history: ImpactSnapshot[];
  headline: {
    affectedLow: number;
    affectedHigh: number;
    affectedBest: number | null;
    basis: ImpactBasis;
    label: string;
  };
  completeness: number;
  conflicts: ImpactConflict[];
  /** Puncak historis per bidang (hanya bila berbeda dari kondisi sekarang). */
  peaks?: Partial<Record<ImpactField, ImpactValue>>;
  /** Seluruh angka sumber yang difusikan (agar penggabungan ulang antar-sumber eksak). */
  candidates?: ImpactCandidate[];
  /** Catatan indikatif (mis. kelas kerusakan dari tinggi air; bukan penilaian resmi). */
  notes?: string[];
  /** Waktu acuan perhitungan keyakinan (ISO dari `nowMs` yang disuntikkan; bukan jam sistem). */
  computedAt?: string;
  /** true bila ada turunan yang memakai konstanta asumsi (bukan data paparan/kalibrasi nyata). */
  uncalibrated: boolean;
  /** N25-6: data yang paling menurunkan ketidakpastian ("minta data RT ke BPBD"); kosong/tidak ada bila tak relevan. */
  uncertaintyDrivers?: string[];
  /** N25-7: koreksi manusia yang berlaku pada penilaian ini (tanpa teks alasan). */
  corrections?: ImpactCorrectionView[];
}
