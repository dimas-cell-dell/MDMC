/**
 * N21-3 — rantai hash log audit operasional (bagian MURNI: tanpa basis data, tanpa jam, tanpa acak).
 *
 *   hash = sha256( prevHash + canonicalJson(entri) )
 *
 * `entri` = { at, actorRole, action, entityType, entityId, mode, detail } — SEMUA bidang isi baris kecuali `id`,
 * `prev_hash`, dan `hash` itu sendiri. `prevHash` baris pertama = {@link AUDIT_GENESIS_HASH}. Karena setiap hash
 * mencakup hash sebelumnya, mengubah, menghapus, menyisipkan, atau menukar satu baris memutus rantai di tempat itu
 * (atau di baris sesudahnya) dan dilaporkan oleh {@link AuditChainVerifier}.
 *
 * Batas yang DIAKUI (lihat `docs/LIMITATIONS.md`): rantai ini bukti-tamper (tamper-EVIDENT), bukan pencegah.
 *  - Penyerang yang dapat menulis basis data DAN menghitung ulang seluruh rantai dapat memalsukannya;
 *  - pemotongan ujung rantai hanya terlihat bila `headHash` pernah dicatat di luar basis data (jangkar).
 */
import { createHash } from "node:crypto";

/** `prevHash` baris pertama: 64 nol heksa. */
export const AUDIT_GENESIS_HASH = "0".repeat(64);

/** Bidang baris audit yang dicakup hash (tanpa `id`, `prev_hash`, `hash`). */
export interface AuditHashInput {
  /** Waktu NYATA kejadian (ISO 8601). */
  at: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  mode: string;
  /** Objek detail (hasil `JSON.parse(detail_json)`). */
  detail: unknown;
}

/** Baris `audit_logs_ops` sebagaimana tersimpan. */
export interface AuditStoredRow {
  id: number;
  occurredAt: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  detailJson: string;
  mode: string;
  prevHash: string | null;
  hash: string | null;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(",")}}`;
}

/**
 * JSON kanonik: kunci objek diurutkan secara rekursif, tanpa spasi; `undefined` dibuang, `NaN`/`Infinity` → `null`,
 * `Date` → ISO 8601, `bigint` → teks. Urutan elemen larik dipertahankan. Hasilnya sama untuk data yang sama
 * berapa pun urutan kunci masukan.
 */
export function canonicalJson(value: unknown): string {
  const flat = JSON.stringify(value, (_key, item: unknown) => (typeof item === "bigint" ? item.toString() : item));
  return stableStringify(flat === undefined ? null : (JSON.parse(flat) as unknown));
}

/** `sha256(prevHash + canonicalJson(entri))` dalam heksa huruf kecil. */
export function computeAuditHash(prevHash: string, entry: AuditHashInput): string {
  return createHash("sha256")
    .update(prevHash + canonicalJson(entry), "utf8")
    .digest("hex");
}

export type AuditBreakReason =
  /** `prev_hash` tidak sama dengan hash baris sebelumnya (baris dihapus/disisipkan/ditukar/dipangkas). */
  | "RANTAI_TERPUTUS"
  /** Hash tersimpan tidak sama dengan hash yang dihitung ulang dari isi baris (isi diubah). */
  | "HASH_TIDAK_COCOK"
  /** `hash`/`prev_hash` kosong padahal rantai sudah dimulai. */
  | "HASH_HILANG"
  /** `detail_json` bukan JSON yang sah. */
  | "DETAIL_RUSAK"
  /** `headHash` yang dicatat sebelumnya tidak ada lagi di rantai (ujung rantai dipotong/ditulis ulang). */
  | "JANGKAR_TIDAK_DITEMUKAN";

export interface AuditChainBreak {
  /** `id` baris pertama yang rusak (untuk jangkar: `id` baris terakhir yang ada, atau 0 bila kosong). */
  id: number;
  reason: AuditBreakReason;
  message: string;
}

export interface AuditChainReport {
  intact: boolean;
  totalRows: number;
  chainedRows: number;
  /** Baris lama (sebelum rantai ada) tanpa hash di awal tabel — tidak tercakup perlindungan rantai. */
  legacyUnchainedRows: number;
  /** Hash baris terakhir (jangkar untuk dicatat di luar basis data), `null` bila belum ada baris berantai. */
  headHash: string | null;
  lastId: number | null;
  firstBroken: AuditChainBreak | null;
  anchor: { expectedHeadHash: string; found: boolean } | null;
}

export interface AuditVerifyOptions {
  /** `headHash` yang dicatat sebelumnya; bila tidak ditemukan di rantai ⇒ tidak utuh. */
  expectedHeadHash?: string | null;
}

const MESSAGES: Record<AuditBreakReason, string> = {
  RANTAI_TERPUTUS: "Rantai terputus: baris sebelumnya hilang, disisipi, ditukar, atau diubah.",
  HASH_TIDAK_COCOK: "Isi baris berbeda dari hash tersimpan: baris ini diubah setelah ditulis.",
  HASH_HILANG: "Hash kosong di tengah rantai: baris ditulis di luar penulis audit resmi atau dikosongkan.",
  DETAIL_RUSAK: "Kolom detail bukan JSON yang sah.",
  JANGKAR_TIDAK_DITEMUKAN: "Jangkar headHash yang dicatat tidak ditemukan: ujung rantai dipotong atau ditulis ulang.",
};

const FIRST_ROW_MESSAGE = "Baris berhash pertama tidak berawal dari genesis: awal rantai dipangkas atau ditulis ulang.";

/** Verifikator inkremental: dorong baris berurutan menurut `id`, lalu panggil {@link AuditChainVerifier.finish}. */
export class AuditChainVerifier {
  private expectedPrev = AUDIT_GENESIS_HASH;
  private started = false;
  private broken: AuditChainBreak | null = null;
  private total = 0;
  private chained = 0;
  private legacy = 0;
  private lastId: number | null = null;
  private head: string | null = null;
  private anchorFound = false;
  private readonly expectedHead: string | null;

  constructor(options: AuditVerifyOptions = {}) {
    this.expectedHead = options.expectedHeadHash && options.expectedHeadHash.length > 0 ? options.expectedHeadHash : null;
  }

  private markBroken(id: number, reason: AuditBreakReason, message?: string): void {
    if (this.broken === null) this.broken = { id, reason, message: message ?? MESSAGES[reason] };
  }

  push(row: AuditStoredRow): void {
    this.total += 1;
    this.lastId = row.id;
    if (row.hash !== null) {
      this.head = row.hash;
      if (this.expectedHead !== null && row.hash === this.expectedHead) this.anchorFound = true;
    }
    if (this.broken !== null) return; // hanya kerusakan pertama yang dilaporkan; hitungan tetap berjalan

    if (row.hash === null && row.prevHash === null) {
      if (this.started) this.markBroken(row.id, "HASH_HILANG");
      else this.legacy += 1;
      return;
    }
    if (row.hash === null || row.prevHash === null) {
      this.markBroken(row.id, "HASH_HILANG");
      return;
    }

    if (row.prevHash !== this.expectedPrev) {
      this.markBroken(row.id, "RANTAI_TERPUTUS", this.started ? undefined : FIRST_ROW_MESSAGE);
      return;
    }

    let detail: unknown;
    try {
      detail = JSON.parse(row.detailJson) as unknown;
    } catch {
      this.markBroken(row.id, "DETAIL_RUSAK");
      return;
    }

    const recomputed = computeAuditHash(row.prevHash, {
      at: row.occurredAt,
      actorRole: row.actorRole,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      mode: row.mode,
      detail,
    });
    if (recomputed !== row.hash) {
      this.markBroken(row.id, "HASH_TIDAK_COCOK");
      return;
    }

    this.started = true;
    this.expectedPrev = row.hash;
    this.chained += 1;
  }

  finish(): AuditChainReport {
    if (this.expectedHead !== null && !this.anchorFound) {
      this.markBroken(this.lastId ?? 0, "JANGKAR_TIDAK_DITEMUKAN");
    }
    return {
      intact: this.broken === null,
      totalRows: this.total,
      chainedRows: this.chained,
      legacyUnchainedRows: this.legacy,
      headHash: this.head,
      lastId: this.lastId,
      firstBroken: this.broken,
      anchor: this.expectedHead === null ? null : { expectedHeadHash: this.expectedHead, found: this.anchorFound },
    };
  }
}

/** Memverifikasi baris yang sudah berada di memori (urut menurut urutan penulisan). */
export function verifyAuditRows(rows: Iterable<AuditStoredRow>, options: AuditVerifyOptions = {}): AuditChainReport {
  const verifier = new AuditChainVerifier(options);
  for (const row of rows) verifier.push(row);
  return verifier.finish();
}
