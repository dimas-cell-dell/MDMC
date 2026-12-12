/**
 * Pelari op DSL Tur 20 Bab (N19-4, G10) — murni, tanpa React/DOM.
 *
 * `runOps` menjalankan daftar op satu halaman terhadap `OpHost` (panggung memasok host
 * nyata yang bicara lewat `postMessage` ke iframe same-origin; uji memasok host palsu).
 * Aturan:
 * - Selector hilang → fallback dihitung (jujur) dan eksekusi terus berjalan, tak pernah melempar.
 * - `fb` dicoba bila `sel` hilang; pemakaian `fb` TETAP dihitung sebagai fallback.
 * - Mode cepat (uji `?dwellMs=`): `wait` dilewati dan hanya fokus pertama dijalankan.
 * - `onSettled` terpicu tepat sekali: setelah fokus pertama, atau saat `wait` pertama
 *   dimulai, atau di akhir bila tak ada keduanya.
 *
 * `PausableSleeper` adalah penidur `wait`: dilipat laju virtual (`rate`), membeku saat jeda,
 * dan saat jeda tidak ada pewaktu yang aktif ("jeda ⇒ 0 pendengar tur").
 */
import type { TourOp } from "./types";

export const DEFAULT_AWAIT_TIMEOUT_MS = 8000;

export interface OpHost {
  focus(sel: string, label: string): Promise<boolean>;
  click(sel: string): Promise<boolean>;
  type(sel: string, text: string): Promise<boolean>;
  scroll(sel: string): Promise<boolean>;
  exists(sel: string, timeoutMs: number): Promise<boolean>;
  /** Tidur dalam milidetik VIRTUAL (host yang melipat laju dan membeku saat jeda). */
  sleep(ms: number): Promise<void>;
  caption(index: number): void;
  story(node: number): void;
  cancelled(): boolean;
}

export interface RunOpsOptions {
  /** Mode uji cepat: lewati `wait` dan fokus setelah yang pertama. */
  fast: boolean;
  /** Terpicu sekali; membawa jumlah fallback sejauh ini dan salinan lognya. */
  onSettled?: (fallbacksSoFar: number, fallbackLogSoFar: string[]) => void;
}

export interface RunOpsResult {
  fallbacks: number;
  fallbackLog: string[];
  cancelled: boolean;
}

export async function runOps(
  ops: readonly TourOp[],
  host: OpHost,
  options: RunOpsOptions
): Promise<RunOpsResult> {
  let fallbacks = 0;
  const fallbackLog: string[] = [];
  let settled = false;
  let focusRan = false;

  const settle = (): void => {
    if (settled) return;
    settled = true;
    options.onSettled?.(fallbacks, [...fallbackLog]);
  };

  const attempt = async (
    sel: string,
    fb: string | undefined,
    run: (selector: string) => Promise<boolean>
  ): Promise<boolean> => {
    if (await run(sel)) return true;
    if (fb !== undefined && !host.cancelled()) {
      const ok = await run(fb);
      fallbacks += 1;
      fallbackLog.push(ok ? `${sel} → ${fb}` : `${sel} (hilang; cadangan ${fb} juga hilang)`);
      return ok;
    }
    fallbacks += 1;
    fallbackLog.push(`${sel} (hilang)`);
    return false;
  };

  for (const op of ops) {
    if (host.cancelled()) return { fallbacks, fallbackLog, cancelled: true };
    switch (op.op) {
      case "setClock":
      case "world":
      case "navigate":
        // Dipegang pemutar (label jam, prepareThrough, pemuatan halaman), bukan panggung.
        break;
      case "wait":
        settle();
        if (!options.fast) await host.sleep(op.ms);
        break;
      case "focus":
        if (options.fast && focusRan) break;
        await attempt(op.sel, op.fb, (s) => host.focus(s, op.label));
        focusRan = true;
        settle();
        break;
      case "click":
        await attempt(op.sel, op.fb, (s) => host.click(s));
        break;
      case "type":
        await attempt(op.sel, op.fb, (s) => host.type(s, op.text));
        break;
      case "ask": {
        const typed = await attempt(op.sel, op.fb, (s) => host.type(s, op.text));
        if (typed) await attempt(op.submit, undefined, (s) => host.click(s));
        break;
      }
      case "scroll":
        await attempt(op.sel, op.fb, (s) => host.scroll(s));
        break;
      case "await": {
        const timeoutMs = op.timeoutMs ?? DEFAULT_AWAIT_TIMEOUT_MS;
        await attempt(op.sel, op.fb, (s) => host.exists(s, timeoutMs));
        break;
      }
      case "caption":
        host.caption(op.cap);
        break;
      case "story":
        host.story(op.node);
        break;
    }
  }

  if (host.cancelled()) return { fallbacks, fallbackLog, cancelled: true };
  settle();
  return { fallbacks, fallbackLog, cancelled: false };
}

/* ------------------------------------------------------------------------------------ */

export interface SleeperOptions {
  /** Laju virtual saat ini (0,75–16); nilai tak valid dianggap 1. */
  getRate: () => number;
  now?: () => number;
  /** Dipanggil saat ada/tiadanya pewaktu aktif berubah (untuk registri sumber daya putar). */
  onActive?: (active: boolean) => void;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

interface PendingSleep {
  remainingVirtualMs: number;
  timer: unknown;
  armed: boolean;
  startedAtMs: number;
  rateAtStart: number;
  resolve: () => void;
}

function sanitizeRate(rate: number): number {
  return Number.isFinite(rate) && rate > 0 ? rate : 1;
}

export class PausableSleeper {
  private readonly pending = new Set<PendingSleep>();
  private paused = false;
  private disposed = false;
  private activeFlag = false;
  private readonly now: () => number;
  private readonly setTimer: (callback: () => void, ms: number) => unknown;
  private readonly clearTimer: (id: unknown) => void;

  constructor(private readonly options: SleeperOptions) {
    this.now =
      options.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
    this.setTimer = options.setTimer ?? ((cb, ms) => setTimeout(cb, ms));
    this.clearTimer = options.clearTimer ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
  }

  /** `true` bila ada pewaktu yang benar-benar terpasang. */
  get active(): boolean {
    return this.activeFlag;
  }

  sleep(virtualMs: number): Promise<void> {
    if (this.disposed || !(virtualMs > 0)) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const entry: PendingSleep = {
        remainingVirtualMs: virtualMs,
        timer: null,
        armed: false,
        startedAtMs: 0,
        rateAtStart: 1,
        resolve,
      };
      this.pending.add(entry);
      if (!this.paused) this.arm(entry);
    });
  }

  setPaused(paused: boolean): void {
    if (this.disposed || this.paused === paused) return;
    this.paused = paused;
    for (const entry of this.pending) {
      if (paused) this.disarm(entry);
      else this.arm(entry);
    }
    this.syncActive();
  }

  /**
   * Menerapkan laju terbaru pada tidur yang sedang berjalan (sisa waktu virtual dipertahankan).
   * Tak berefek saat jeda: `setPaused(false)` sudah membaca laju terbaru.
   */
  rearm(): void {
    if (this.disposed || this.paused) return;
    for (const entry of this.pending) {
      this.disarm(entry);
      this.arm(entry);
    }
    this.syncActive();
  }

  /** Menyelesaikan seluruh tidur tertunda dan membersihkan pewaktu (unmount/ganti halaman). */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const entries = [...this.pending];
    this.pending.clear();
    for (const entry of entries) {
      if (entry.armed) this.clearTimer(entry.timer);
      entry.armed = false;
      entry.timer = null;
    }
    this.syncActive();
    for (const entry of entries) entry.resolve();
  }

  private arm(entry: PendingSleep): void {
    const rate = sanitizeRate(this.options.getRate());
    entry.rateAtStart = rate;
    entry.startedAtMs = this.now();
    entry.armed = true;
    const realMs = Math.max(0, entry.remainingVirtualMs / rate);
    entry.timer = this.setTimer(() => this.fire(entry), realMs);
    this.syncActive();
  }

  private disarm(entry: PendingSleep): void {
    if (!entry.armed) return;
    this.clearTimer(entry.timer);
    entry.armed = false;
    entry.timer = null;
    const elapsedRealMs = Math.max(0, this.now() - entry.startedAtMs);
    entry.remainingVirtualMs = Math.max(
      0,
      entry.remainingVirtualMs - elapsedRealMs * entry.rateAtStart
    );
  }

  private fire(entry: PendingSleep): void {
    entry.armed = false;
    entry.timer = null;
    this.pending.delete(entry);
    this.syncActive();
    entry.resolve();
  }

  private syncActive(): void {
    let anyArmed = false;
    for (const entry of this.pending) {
      if (entry.armed) {
        anyArmed = true;
        break;
      }
    }
    if (anyArmed !== this.activeFlag) {
      this.activeFlag = anyArmed;
      this.options.onActive?.(anyArmed);
    }
  }
}
