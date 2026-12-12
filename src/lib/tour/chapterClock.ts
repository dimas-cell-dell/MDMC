/**
 * Jam virtual satu bab (N19-3, G6/G10): menghitung waktu tayang bab yang berjalan HANYA
 * saat pemutar benar-benar memutar (panggung siap, tidak jeda, tidak diambil alih, tidak
 * layar hitam). Segmen progres membaca `elapsedMs` dari sini, bukan dari waktu dinding,
 * sehingga jeda membekukan isian dan laju (`?rate=` / kecepatan 0,75×–1,5×) melipatkannya.
 *
 * Jam menerima `now` dari pemanggil (mis. `performance.now()`), tidak memanggil
 * `Date.now()` sendiri — membuatnya deterministik dan mudah diuji.
 */

function sanitizeRate(rate: number): number {
  return Number.isFinite(rate) && rate > 0 ? rate : 1;
}

export class ChapterClock {
  private accumulatedMs = 0;
  private startedAt: number | null = null;
  private currentRate: number;

  constructor(rate = 1) {
    this.currentRate = sanitizeRate(rate);
  }

  get rate(): number {
    return this.currentRate;
  }

  get running(): boolean {
    return this.startedAt !== null;
  }

  /** Mulai/lanjutkan; memanggil `start` saat sudah berjalan tidak menggeser titik awal. */
  start(now: number): void {
    if (this.startedAt === null) this.startedAt = now;
  }

  /** Bekukan; memanggil `stop` saat sudah berhenti tidak mengubah apa pun. */
  stop(now: number): void {
    if (this.startedAt === null) return;
    this.accumulatedMs += Math.max(0, now - this.startedAt) * this.currentRate;
    this.startedAt = null;
  }

  /** Ganti laju; waktu yang sudah berjalan dilipat dengan laju lama dulu. */
  setRate(rate: number, now: number): void {
    if (this.startedAt !== null) {
      this.accumulatedMs += Math.max(0, now - this.startedAt) * this.currentRate;
      this.startedAt = now;
    }
    this.currentRate = sanitizeRate(rate);
  }

  /** Kosongkan untuk bab baru; jam berhenti sampai `start` dipanggil lagi. */
  reset(_now: number): void {
    this.accumulatedMs = 0;
    this.startedAt = null;
  }

  /** Waktu virtual yang sudah berlalu pada bab ini (ms); selisih mundur dijepit ke 0. */
  elapsedMs(now: number): number {
    if (this.startedAt === null) return this.accumulatedMs;
    return this.accumulatedMs + Math.max(0, now - this.startedAt) * this.currentRate;
  }
}
