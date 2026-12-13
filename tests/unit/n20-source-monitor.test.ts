/**
 * N20-5 · Pemantau kesehatan & mutu sumber — LOGIKA MURNI (tanpa DB, tanpa jaringan, tanpa jam sistem).
 *
 * Yang dijaga:
 *  A. ambang & konstanta (spesifikasi L2: > 24 jam tanpa data berarti; presisi < 0,8 dengan ≥ 10 umpan balik);
 *  B. ringkasan hitungan 7 hari (diambil / lolos / ditolak / dibuang awal);
 *  C. penilaian umpan balik per insiden dan presisi;
 *  D. peringatan: tanpa data baru (ambang per sumber), tidak terjangkau (hanya bila jaringan lokal hidup),
 *     presisi rendah, dijeda otomatis;
 *  E. keputusan auto-pause: konservatif, tidak pernah dipicu oleh jaringan lokal yang mati, hanya untuk feed;
 *  F. selisih peringatan (dasar audit log: tercatat sekali saat muncul dan sekali saat padam);
 *  G. ambang "sepi yang wajar" per sumber di registri (bukti probe 2026-12-13).
 */
import { describe, expect, it } from "vitest";
import {
  NEWS_ITEM_OUTCOMES,
  SOURCE_MONITOR_CONFIG,
  computePrecision,
  decideAutoPause,
  diffAlerts,
  evaluateSourceAlerts,
  formatDurationId,
  isNetworkUp,
  judgeIncidentFeedback,
  summarizeOutcomeCounts,
  type AlertInput,
  type AutoPauseInput,
} from "@/lib/live/sourceMonitor";
import {
  getAvailableSources,
  getEnabledFeedSources,
  getQuietThresholdHours,
  getRegistrySource,
} from "@/lib/live/sourceRegistry";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-12-13T03:00:00.000Z");

function alertInput(overrides: Partial<AlertInput> = {}): AlertInput {
  return {
    sourceId: "harian_jogja",
    sourceName: "Harian Jogja",
    kind: "feed",
    nowMs: NOW,
    status: "ok",
    lastSuccessMs: NOW - 60_000,
    firstTrackedMs: NOW - 10 * DAY,
    newestItemMs: NOW - 2 * HOUR,
    quietThresholdHours: 24,
    precision: null,
    paused: false,
    pausedReason: null,
    pausedAtMs: null,
    networkUp: true,
    ...overrides,
  };
}

function pauseInput(overrides: Partial<AutoPauseInput> = {}): AutoPauseInput {
  return {
    kind: "feed",
    paused: false,
    consecutiveFailures: 12,
    firstFailureMs: NOW - 7 * HOUR,
    lastSuccessMs: NOW - 8 * HOUR,
    nowMs: NOW,
    networkUp: true,
    ...overrides,
  };
}

describe("N20-5 · A. konstanta pemantau (spesifikasi L2)", () => {
  it("ambang L2 dipertahankan: jendela 7 hari, 24 jam tanpa data, presisi < 0,8 dengan ≥ 10 umpan balik", () => {
    expect(SOURCE_MONITOR_CONFIG.windowDays).toBe(7);
    expect(SOURCE_MONITOR_CONFIG.defaultQuietHours).toBe(24);
    expect(SOURCE_MONITOR_CONFIG.fetchDeadHours).toBe(24);
    expect(SOURCE_MONITOR_CONFIG.precisionThreshold).toBe(0.8);
    expect(SOURCE_MONITOR_CONFIG.precisionMinJudged).toBe(10);
  });

  it("auto-pause konservatif: ≥ 10 kegagalan beruntun dan ≥ 6 jam; retensi ledger melampaui jendela presisi", () => {
    expect(SOURCE_MONITOR_CONFIG.autoPauseMinFailures).toBeGreaterThanOrEqual(10);
    expect(SOURCE_MONITOR_CONFIG.autoPauseMinDeadHours).toBeGreaterThanOrEqual(6);
    expect(SOURCE_MONITOR_CONFIG.ledgerRetentionDays).toBeGreaterThan(SOURCE_MONITOR_CONFIG.precisionWindowDays);
  });

  it("lima hasil butir dikenal; formatDurationId ringkas dalam bahasa Indonesia", () => {
    expect([...NEWS_ITEM_OUTCOMES].sort()).toEqual(["ditolak", "duplikat", "lolos", "prasaring", "usang"]);
    expect(formatDurationId(3 * HOUR)).toBe("3 jam");
    expect(formatDurationId(30 * 60_000)).toBe("30 menit");
    expect(formatDurationId(47 * HOUR)).toBe("47 jam");
    expect(formatDurationId(5 * DAY)).toBe("5 hari");
  });
});

describe("N20-5 · B. hitungan 7 hari per sumber", () => {
  it("diambil = semua; lolos = lolos; ditolak = hanya ditolak gerbang; dibuang awal = prasaring + usang + duplikat", () => {
    const counts = summarizeOutcomeCounts([
      { outcome: "lolos", count: 6 },
      { outcome: "ditolak", count: 9 },
      { outcome: "prasaring", count: 380 },
      { outcome: "usang", count: 12 },
      { outcome: "duplikat", count: 5 },
    ]);
    expect(counts.fetched).toBe(412);
    expect(counts.passed).toBe(6);
    expect(counts.rejected).toBe(9);
    expect(counts.filteredEarly).toBe(397);
    expect(counts.byOutcome).toEqual({ lolos: 6, ditolak: 9, prasaring: 380, usang: 12, duplikat: 5 });
    // Invarian: seluruh butir terhitung tepat satu kali.
    expect(counts.passed + counts.rejected + counts.filteredEarly).toBe(counts.fetched);
  });

  it("baris kosong atau hasil tak dikenal tidak merusak hitungan (diabaikan, tidak menjadi NaN)", () => {
    expect(summarizeOutcomeCounts([])).toMatchObject({ fetched: 0, passed: 0, rejected: 0, filteredEarly: 0 });
    const odd = summarizeOutcomeCounts([
      { outcome: "lolos", count: 2 },
      { outcome: "aneh", count: 99 },
      { outcome: "ditolak", count: Number.NaN },
    ]);
    expect(odd.fetched).toBe(2);
    expect(odd.passed).toBe(2);
    expect(odd.rejected).toBe(0);
  });
});

describe("N20-5 · C. penilaian umpan balik dan presisi", () => {
  it("satu alasan menolak dari peran mana pun ⇒ insiden dinilai 'salah' (selaras penolakan otomatis N20-3)", () => {
    expect(judgeIncidentFeedback(["SUDAH_BENAR", "SEREMONIAL"])).toBe("salah");
    expect(judgeIncidentFeedback(["BUKAN_BENCANA_ALAM"])).toBe("salah");
    expect(judgeIncidentFeedback(["SUDAH_BENAR", "SUDAH_BENAR"])).toBe("benar");
    expect(judgeIncidentFeedback([])).toBeNull();
    expect(judgeIncidentFeedback(["alasan-tak-dikenal"])).toBeNull();
  });

  it("presisi = benar / (benar + salah); null tanpa penilaian; ambang batas ketat (< 0,8) dan minimum 10", () => {
    expect(computePrecision({ correct: 0, wrong: 0 }).value).toBeNull();
    expect(computePrecision({ correct: 0, wrong: 0 }).belowThreshold).toBe(false);

    const exactlyAtThreshold = computePrecision({ correct: 8, wrong: 2 });
    expect(exactlyAtThreshold.value).toBeCloseTo(0.8, 10);
    expect(exactlyAtThreshold.judged).toBe(10);
    expect(exactlyAtThreshold.belowThreshold).toBe(false); // tepat 0,8 belum "< 0,8"

    const below = computePrecision({ correct: 7, wrong: 3 });
    expect(below.value).toBeCloseTo(0.7, 10);
    expect(below.belowThreshold).toBe(true);

    // Sampel kecil (< 10) tidak pernah memicu, betapapun buruknya.
    const tiny = computePrecision({ correct: 0, wrong: 9 });
    expect(tiny.value).toBe(0);
    expect(tiny.judged).toBe(9);
    expect(tiny.belowThreshold).toBe(false);
  });
});

describe("N20-5 · D. peringatan otomatis", () => {
  it("sumber sehat: nol peringatan", () => {
    expect(evaluateSourceAlerts(alertInput())).toEqual([]);
  });

  it("feed merespons tetapi item terbarunya lebih tua dari ambang ⇒ TANPA_DATA_BARU; di bawah ambang ⇒ tidak", () => {
    const stale = evaluateSourceAlerts(alertInput({ newestItemMs: NOW - 30 * HOUR }));
    expect(stale.map((a) => a.code)).toEqual(["TANPA_DATA_BARU"]);
    expect(stale[0].sourceId).toBe("harian_jogja");
    expect(stale[0].severity).toBe("peringatan");
    expect(stale[0].message).toMatch(/30 jam/);
    expect(stale[0].message).toMatch(/24 jam/);
    expect(stale[0].sinceMs).toBe(NOW - 30 * HOUR + 24 * HOUR);

    expect(evaluateSourceAlerts(alertInput({ newestItemMs: NOW - 23 * HOUR }))).toEqual([]);
  });

  it("ambang dibaca per sumber: umpan BPBD yang sepi wajar tidak memicu pada 10 hari tetapi memicu pada 40 hari", () => {
    const bpbd = { sourceId: "bpbd_bantul", sourceName: "BPBD Bantul", quietThresholdHours: 29 * 24 };
    expect(evaluateSourceAlerts(alertInput({ ...bpbd, newestItemMs: NOW - 10 * DAY }))).toEqual([]);
    const late = evaluateSourceAlerts(alertInput({ ...bpbd, newestItemMs: NOW - 40 * DAY }));
    expect(late.map((a) => a.code)).toEqual(["TANPA_DATA_BARU"]);
    expect(late[0].message).toMatch(/40 hari/);
  });

  it("tanpa tanggal terbit yang terbaca ⇒ tidak ada bukti, tidak ada peringatan 'tanpa data baru'", () => {
    expect(evaluateSourceAlerts(alertInput({ newestItemMs: null }))).toEqual([]);
  });

  it("adaptor khusus (BMKG, USGS, dst.) tidak pernah mendapat TANPA_DATA_BARU — kejadian memang bisa nihil", () => {
    expect(
      evaluateSourceAlerts(alertInput({ kind: "adaptor", sourceId: "usgs", newestItemMs: NOW - 20 * DAY }))
    ).toEqual([]);
  });

  it("gagal diambil ≥ 24 jam sementara sumber lain berfungsi ⇒ TIDAK_TERJANGKAU", () => {
    const dead = evaluateSourceAlerts(
      alertInput({ status: "offline", lastSuccessMs: NOW - 26 * HOUR, newestItemMs: NOW - 27 * HOUR })
    );
    expect(dead.map((a) => a.code)).toEqual(["TIDAK_TERJANGKAU"]);
    expect(dead[0].message).toMatch(/26 jam/);
    expect(dead[0].detail.networkUp).toBe(true);
  });

  it("jaringan lokal mati (tak satu pun sumber lain berhasil) ⇒ TIDAK ada peringatan per sumber; luring bukan salah sumber", () => {
    const outage = evaluateSourceAlerts(
      alertInput({ status: "offline", lastSuccessMs: NOW - 30 * HOUR, networkUp: false })
    );
    expect(outage).toEqual([]);
  });

  it("belum pernah berhasil: ukuran waktu dari awal pemantauan; kurang dari 24 jam ⇒ belum ada peringatan", () => {
    const fresh = evaluateSourceAlerts(
      alertInput({ status: "offline", lastSuccessMs: null, firstTrackedMs: NOW - 5 * HOUR, newestItemMs: null })
    );
    expect(fresh).toEqual([]);
    const old = evaluateSourceAlerts(
      alertInput({ status: "backoff", lastSuccessMs: null, firstTrackedMs: NOW - 25 * HOUR, newestItemMs: null })
    );
    expect(old.map((a) => a.code)).toEqual(["TIDAK_TERJANGKAU"]);
  });

  it("presisi < 0,8 dengan ≥ 10 penilaian ⇒ PRESISI_RENDAH; tepat 0,8 atau sampel kecil ⇒ tidak", () => {
    const low = evaluateSourceAlerts(alertInput({ precision: computePrecision({ correct: 6, wrong: 6 }) }));
    expect(low.map((a) => a.code)).toEqual(["PRESISI_RENDAH"]);
    expect(low[0].message).toMatch(/50%/);
    expect(low[0].message).toMatch(/12/);
    expect(evaluateSourceAlerts(alertInput({ precision: computePrecision({ correct: 8, wrong: 2 }) }))).toEqual([]);
    expect(evaluateSourceAlerts(alertInput({ precision: computePrecision({ correct: 1, wrong: 8 }) }))).toEqual([]);
  });

  it("sumber dijeda ⇒ DIJEDA_OTOMATIS (dengan alasan); tidak ditambah TIDAK_TERJANGKAU karena kegagalannya sudah menjadi alasan jeda", () => {
    const paused = evaluateSourceAlerts(
      alertInput({
        status: "offline",
        paused: true,
        pausedReason: "Gagal 12 kali berturut-turut selama 7 jam.",
        pausedAtMs: NOW - HOUR,
        lastSuccessMs: NOW - 40 * HOUR,
      })
    );
    expect(paused.map((a) => a.code)).toEqual(["DIJEDA_OTOMATIS"]);
    expect(paused[0].message).toMatch(/Gagal 12 kali berturut-turut/);
    expect(paused[0].message).toMatch(/Administrator/);
  });

  it("beberapa kondisi sekaligus menghasilkan beberapa peringatan berurutan stabil", () => {
    const many = evaluateSourceAlerts(
      alertInput({ newestItemMs: NOW - 50 * HOUR, precision: computePrecision({ correct: 3, wrong: 9 }) })
    );
    expect(many.map((a) => a.code)).toEqual(["TANPA_DATA_BARU", "PRESISI_RENDAH"]);
  });
});

describe("N20-5 · isNetworkUp (penjaga anti-salah-jeda saat laptop luring)", () => {
  it("hidup bila ada sumber LAIN yang berhasil dalam 15 menit terakhir", () => {
    expect(isNetworkUp([NOW - 2 * 60_000, null], NOW)).toBe(true);
    expect(isNetworkUp([NOW - 14 * 60_000], NOW)).toBe(true);
  });
  it("mati bila tak satu pun berhasil baru-baru ini (atau tak ada catatan sama sekali)", () => {
    expect(isNetworkUp([], NOW)).toBe(false);
    expect(isNetworkUp([null, null], NOW)).toBe(false);
    expect(isNetworkUp([NOW - 16 * 60_000, NOW - 3 * HOUR], NOW)).toBe(false);
  });
});

describe("N20-5 · E. keputusan auto-pause", () => {
  it("memenuhi semua syarat ⇒ jeda, dengan alasan terbaca", () => {
    const decision = decideAutoPause(pauseInput());
    expect(decision.pause).toBe(true);
    expect(decision.reason).toMatch(/12 kali berturut-turut/);
    expect(decision.reason).toMatch(/7 jam/);
  });

  it("kegagalan beruntun < 10 ⇒ tidak (backoff biasa sudah cukup)", () => {
    expect(decideAutoPause(pauseInput({ consecutiveFailures: 9 })).pause).toBe(false);
  });

  it("belum 6 jam sejak kegagalan pertama ⇒ tidak", () => {
    expect(decideAutoPause(pauseInput({ firstFailureMs: NOW - 5 * HOUR })).pause).toBe(false);
  });

  it("masih berhasil dalam 6 jam terakhir ⇒ tidak", () => {
    expect(decideAutoPause(pauseInput({ lastSuccessMs: NOW - 2 * HOUR })).pause).toBe(false);
  });

  it("jaringan lokal mati ⇒ TIDAK PERNAH dijeda (laptop luring tidak boleh mematikan seluruh sumber)", () => {
    expect(decideAutoPause(pauseInput({ networkUp: false })).pause).toBe(false);
  });

  it("adaptor khusus otoritas (BMKG, BNPB, PVMBG, dst.) tidak pernah dijeda otomatis", () => {
    expect(decideAutoPause(pauseInput({ kind: "adaptor" })).pause).toBe(false);
  });

  it("sudah dijeda ⇒ tidak diputuskan ulang", () => {
    expect(decideAutoPause(pauseInput({ paused: true })).pause).toBe(false);
  });

  it("tanpa awal kegagalan tercatat ⇒ tidak", () => {
    expect(decideAutoPause(pauseInput({ firstFailureMs: null })).pause).toBe(false);
  });

  it("belum pernah berhasil dan memenuhi syarat lain ⇒ jeda", () => {
    expect(decideAutoPause(pauseInput({ lastSuccessMs: null })).pause).toBe(true);
  });
});

describe("N20-5 · F. selisih peringatan (dasar audit log)", () => {
  const stale = evaluateSourceAlerts(alertInput({ newestItemMs: NOW - 30 * HOUR }));

  it("peringatan baru ⇒ 'raised' sekali; tetap aktif pada siklus berikut ⇒ tidak ada perubahan", () => {
    const first = diffAlerts([], stale);
    expect(first.raised.map((a) => a.code)).toEqual(["TANPA_DATA_BARU"]);
    expect(first.cleared).toEqual([]);
    const second = diffAlerts(["TANPA_DATA_BARU"], stale);
    expect(second.raised).toEqual([]);
    expect(second.cleared).toEqual([]);
  });

  it("peringatan padam ⇒ 'cleared' sekali", () => {
    const after = diffAlerts(["TANPA_DATA_BARU", "PRESISI_RENDAH"], []);
    expect(after.raised).toEqual([]);
    expect(after.cleared.sort()).toEqual(["PRESISI_RENDAH", "TANPA_DATA_BARU"]);
  });
});

describe("N20-5 · G. ambang 'sepi yang wajar' per sumber di registri", () => {
  it("tanpa nilai eksplisit ⇒ bawaan 24 jam; sumber tidak dikenal ⇒ bawaan 24 jam", () => {
    expect(getQuietThresholdHours(getRegistrySource("harian_jogja")!)).toBe(24);
    expect(getQuietThresholdHours(undefined)).toBe(24);
  });

  it("setiap feed aktif memiliki ambang ≥ 24 jam; kanal sepi (BPBD, MDMC PP) lebih panjang daripada media harian", () => {
    for (const def of getEnabledFeedSources()) {
      expect(getQuietThresholdHours(def), def.id).toBeGreaterThanOrEqual(24);
    }
    const media = getQuietThresholdHours(getRegistrySource("liputan6_news")!);
    for (const id of ["bpbd_diy", "bpbd_kulonprogo", "bpbd_bantul", "bpbd_gunungkidul", "mdmc_pp", "lazismu"]) {
      expect(getQuietThresholdHours(getRegistrySource(id)!), id).toBeGreaterThan(media);
    }
  });

  it("nilai mengikuti bukti probe 2026-12-13 (≈ 3× jarak antaritem teramati): Bantul ≈ 29 hari, Gunungkidul ≈ 17 hari", () => {
    expect(getQuietThresholdHours(getRegistrySource("bpbd_bantul")!)).toBe(29 * 24);
    expect(getQuietThresholdHours(getRegistrySource("bpbd_gunungkidul")!)).toBe(17 * 24);
    expect(getQuietThresholdHours(getRegistrySource("bpbd_kulonprogo")!)).toBe(6 * 24);
    expect(getQuietThresholdHours(getRegistrySource("bpbd_diy")!)).toBe(3 * 24);
    expect(getQuietThresholdHours(getRegistrySource("mdmc_pp")!)).toBe(20 * 24);
  });

  it("hanya feed yang membawa ambang eksplisit; adaptor khusus tidak (peringatan sepi tidak berlaku bagi mereka)", () => {
    for (const def of getAvailableSources()) {
      if (def.adapter === "dedicated") {
        expect(def.quietThresholdHours, def.id).toBeUndefined();
      }
    }
  });
});
