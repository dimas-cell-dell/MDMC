/**
 * N19-4 · Pelari op DSL (murni) + penidur yang sadar jeda.
 *
 * Memakai host palsu: tak ada jaringan, tak ada iframe. Menjaga urutan eksekusi, hitungan
 * fallback jujur (`fb` terpakai tetap dihitung), mode cepat (uji), pembatalan, dan bahwa
 * saat jeda tidak ada pewaktu aktif.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PausableSleeper, runOps, type OpHost } from "@/lib/tour/opRunner";
import type { TourOp } from "@/lib/tour/types";

interface FakeHostOptions {
  present?: readonly string[];
  cancelAfterCalls?: number;
}

function makeHost(opts: FakeHostOptions = {}) {
  const present = new Set(opts.present ?? []);
  const calls: string[] = [];
  const captions: number[] = [];
  const stories: number[] = [];
  let count = 0;
  const host: OpHost = {
    focus: async (sel, label) => {
      calls.push(`focus:${sel}|${label}`);
      count += 1;
      return present.has(sel);
    },
    click: async (sel) => {
      calls.push(`click:${sel}`);
      count += 1;
      return present.has(sel);
    },
    type: async (sel, text) => {
      calls.push(`type:${sel}|${text}`);
      count += 1;
      return present.has(sel);
    },
    scroll: async (sel) => {
      calls.push(`scroll:${sel}`);
      count += 1;
      return present.has(sel);
    },
    exists: async (sel, timeoutMs) => {
      calls.push(`await:${sel}|${timeoutMs}`);
      count += 1;
      return present.has(sel);
    },
    sleep: async (ms) => {
      calls.push(`sleep:${ms}`);
    },
    caption: (i) => {
      captions.push(i);
      calls.push(`caption:${i}`);
    },
    story: (n) => {
      stories.push(n);
      calls.push(`story:${n}`);
    },
    cancelled: () => opts.cancelAfterCalls !== undefined && count >= opts.cancelAfterCalls,
  };
  return { host, calls, captions, stories };
}

const A = '[data-testid="a"]';
const B = '[data-testid="b"]';
const C = '[data-testid="c"]';

describe("N19-4 · runOps", () => {
  it("menjalankan op berurutan, memanggil caption/story, 0 fallback bila semua selector ada", async () => {
    const { host, calls, captions, stories } = makeHost({ present: [A, B] });
    const ops: TourOp[] = [
      { op: "caption", cap: 0 },
      { op: "click", sel: A },
      { op: "focus", sel: B, label: "Label fokus B" },
      { op: "story", node: 2 },
      { op: "wait", ms: 1500 },
      { op: "caption", cap: 1 },
    ];
    const r = await runOps(ops, host, { fast: false });
    expect(r.fallbacks).toBe(0);
    expect(r.cancelled).toBe(false);
    expect(captions).toEqual([0, 1]);
    expect(stories).toEqual([2]);
    expect(calls).toEqual([
      "caption:0",
      `click:${A}`,
      `focus:${B}|Label fokus B`,
      "story:2",
      "sleep:1500",
      "caption:1",
    ]);
  });

  it("selector hilang tanpa fb → 1 fallback dan eksekusi terus berjalan", async () => {
    const { host, calls } = makeHost({ present: [B] });
    const r = await runOps(
      [
        { op: "focus", sel: A, label: "Fokus yang hilang" },
        { op: "focus", sel: B, label: "Fokus yang ada" },
      ],
      host,
      { fast: false }
    );
    expect(r.fallbacks).toBe(1);
    expect(r.fallbackLog).toHaveLength(1);
    expect(r.fallbackLog[0]).toContain(A);
    expect(calls).toHaveLength(2);
  });

  it("fb dipakai bila utama hilang dan tetap dihitung sebagai fallback (jujur)", async () => {
    const { host, calls } = makeHost({ present: [C] });
    const r = await runOps([{ op: "click", sel: A, fb: C }], host, { fast: false });
    expect(r.fallbacks).toBe(1);
    expect(calls).toEqual([`click:${A}`, `click:${C}`]);
    expect(r.fallbackLog[0]).toContain(A);
    expect(r.fallbackLog[0]).toContain(C);
  });

  it("fb tidak dipanggil bila selector utama ada", async () => {
    const { host, calls } = makeHost({ present: [A, C] });
    const r = await runOps([{ op: "click", sel: A, fb: C }], host, { fast: false });
    expect(r.fallbacks).toBe(0);
    expect(calls).toEqual([`click:${A}`]);
  });

  it("mode cepat: lewati wait dan fokus setelah yang pertama; click/caption/story tetap jalan", async () => {
    const { host, calls } = makeHost({ present: [A, B, C] });
    const r = await runOps(
      [
        { op: "click", sel: A },
        { op: "focus", sel: B, label: "Fokus pertama" },
        { op: "wait", ms: 9000 },
        { op: "caption", cap: 1 },
        { op: "focus", sel: C, label: "Fokus kedua" },
        { op: "story", node: 3 },
        { op: "wait", ms: 9000 },
      ],
      host,
      { fast: true }
    );
    expect(r.fallbacks).toBe(0);
    expect(calls).toEqual([`click:${A}`, `focus:${B}|Fokus pertama`, "caption:1", "story:3"]);
  });

  it("onSettled terpicu sekali: setelah fokus pertama (sebelum wait pertama)", async () => {
    const { host, calls } = makeHost({ present: [A, B] });
    const settledAt: string[] = [];
    await runOps(
      [
        { op: "focus", sel: A, label: "Fokus A" },
        { op: "wait", ms: 1000 },
        { op: "focus", sel: B, label: "Fokus B" },
      ],
      host,
      { fast: false, onSettled: (fb) => settledAt.push(`${calls.length}:${fb}`) }
    );
    expect(settledAt).toEqual(["1:0"]);
  });

  it("onSettled membawa salinan log fallback sejauh ini; fallback sesudahnya tak mengubah salinan", async () => {
    const { host } = makeHost({ present: [B] });
    const logs: string[][] = [];
    const result = await runOps(
      [
        { op: "click", sel: A },
        { op: "focus", sel: B, label: "Fokus B" },
        { op: "click", sel: C },
      ],
      host,
      { fast: false, onSettled: (_fb, log) => logs.push(log) }
    );
    expect(logs).toEqual([[`${A} (hilang)`]]);
    expect(result.fallbacks).toBe(2);
    expect(result.fallbackLog).toEqual([`${A} (hilang)`, `${C} (hilang)`]);
  });

  it("onSettled tetap terpicu sekali walau tidak ada fokus (mis. hanya wait)", async () => {
    const { host } = makeHost();
    const fired: number[] = [];
    await runOps([{ op: "wait", ms: 1000 }], host, { fast: false, onSettled: (fb) => fired.push(fb) });
    expect(fired).toEqual([0]);
  });

  it("pembatalan menghentikan eksekusi dan melaporkan cancelled", async () => {
    const { host, calls } = makeHost({ present: [A, B, C], cancelAfterCalls: 1 });
    const r = await runOps(
      [
        { op: "click", sel: A },
        { op: "focus", sel: B, label: "Tidak boleh jalan" },
        { op: "click", sel: C },
      ],
      host,
      { fast: false }
    );
    expect(r.cancelled).toBe(true);
    expect(calls).toEqual([`click:${A}`]);
  });

  it("type mengetik teks; ask = ketik lalu klik tombol kirim; await memakai batas waktu bawaan", async () => {
    const { host, calls } = makeHost({ present: [A, B, C] });
    const r = await runOps(
      [
        { op: "type", sel: A, text: "contoh isi" },
        { op: "ask", sel: A, text: "Berapa terdampak?", submit: B },
        { op: "await", sel: C },
        { op: "await", sel: C, timeoutMs: 3000 },
      ],
      host,
      { fast: false }
    );
    expect(r.fallbacks).toBe(0);
    expect(calls).toEqual([
      `type:${A}|contoh isi`,
      `type:${A}|Berapa terdampak?`,
      `click:${B}`,
      `await:${C}|8000`,
      `await:${C}|3000`,
    ]);
  });

  it("op navigasi/jam/dunia pada daftar halaman diabaikan dengan aman (ditangani pemutar)", async () => {
    const { host, calls } = makeHost();
    const r = await runOps(
      [
        { op: "setClock", time: "05:30" },
        { op: "world", to: "05:30" },
        { op: "navigate", route: "/", role: "operator_diy" },
      ],
      host,
      { fast: false }
    );
    expect(r.fallbacks).toBe(0);
    expect(calls).toEqual([]);
  });
});

describe("N19-4 · PausableSleeper (jeda ⇒ 0 pewaktu aktif)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function make(rate = 1) {
    const activeLog: boolean[] = [];
    let currentRate = rate;
    const sleeper = new PausableSleeper({
      getRate: () => currentRate,
      now: () => Date.now(),
      onActive: (a) => activeLog.push(a),
    });
    return {
      sleeper,
      activeLog,
      setRate: (r: number) => {
        currentRate = r;
      },
    };
  }

  it("tidur virtual dilipat laju: 8000 ms pada 8× selesai setelah 1000 ms nyata", async () => {
    const { sleeper } = make(8);
    let done = false;
    void sleeper.sleep(8000).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(done).toBe(true);
  });

  it("jeda membekukan sisa waktu dan melepas pewaktu; lanjut menyelesaikan sisanya", async () => {
    const { sleeper, activeLog } = make(1);
    let done = false;
    void sleeper.sleep(4000).then(() => {
      done = true;
    });
    expect(sleeper.active).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    sleeper.setPaused(true);
    expect(sleeper.active).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(done).toBe(false);
    sleeper.setPaused(false);
    expect(sleeper.active).toBe(true);
    await vi.advanceTimersByTimeAsync(2999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(done).toBe(true);
    expect(sleeper.active).toBe(false);
    expect(activeLog).toEqual([true, false, true, false]);
  });

  it("dimulai dalam keadaan jeda: tidak ada pewaktu sampai dilanjutkan", async () => {
    const { sleeper } = make(1);
    sleeper.setPaused(true);
    let done = false;
    void sleeper.sleep(500).then(() => {
      done = true;
    });
    expect(sleeper.active).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(done).toBe(false);
    sleeper.setPaused(false);
    await vi.advanceTimersByTimeAsync(501);
    expect(done).toBe(true);
  });

  it("rearm menerapkan laju baru pada tidur yang sedang berjalan tanpa mengganggu keaktifan", async () => {
    const { sleeper, activeLog, setRate } = make(1);
    let done = false;
    void sleeper.sleep(8000).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(2000); // 6000 ms virtual tersisa
    setRate(8);
    sleeper.rearm();
    expect(sleeper.active).toBe(true);
    await vi.advanceTimersByTimeAsync(700);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(100); // 6000 / 8 = 750 ms nyata
    expect(done).toBe(true);
    // Tak ada kedipan aktif/nonaktif akibat rearm.
    expect(activeLog).toEqual([true, false]);
  });

  it("rearm saat jeda tak berefek; lanjut sesudahnya memakai laju terbaru", async () => {
    const { sleeper, setRate } = make(1);
    let done = false;
    void sleeper.sleep(4000).then(() => {
      done = true;
    });
    sleeper.setPaused(true);
    setRate(4);
    sleeper.rearm();
    expect(sleeper.active).toBe(false);
    sleeper.setPaused(false);
    await vi.advanceTimersByTimeAsync(990);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(20); // 4000 / 4 = 1000 ms nyata
    expect(done).toBe(true);
  });

  it("dispose menyelesaikan semua tidur tertunda dan membersihkan pewaktu", async () => {
    const { sleeper } = make(1);
    let done = 0;
    void sleeper.sleep(5000).then(() => {
      done += 1;
    });
    void sleeper.sleep(9000).then(() => {
      done += 1;
    });
    sleeper.dispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(2);
    expect(sleeper.active).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
