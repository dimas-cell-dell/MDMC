/**
 * N20-3 · Umpan balik manusia pada berita Live — bagian MURNI (tanpa DB, jaringan, jam sistem, maupun acak).
 *
 * Mencakup: enum alasan, kewenangan peran, ekstraksi kandidat kamus (lahir USULAN, tanpa pembelajaran
 * otomatis), validasi frasa, ringkasan/pengelompokan antrean tinjauan, kandidat golden set, dan kait gerbang
 * `extraRejectPhrases` (hanya frasa berstatus DISAHKAN yang boleh menolak berita).
 */
import { describe, expect, it } from "vitest";
import { ALL_ROLES, ROLE_MAP, type RoleId } from "@/lib/auth/roles";
import {
  DICTIONARY_CANDIDATE_DEFAULTS,
  FEEDBACK_EXPORT_NOTE,
  NEWS_FEEDBACK_REASONS,
  NEWS_FEEDBACK_REASON_LABELS,
  NEWS_FEEDBACK_REJECTING_REASONS,
  buildFeedbackExport,
  buildGoldenCandidates,
  candidateIdFor,
  canRatifyNewsDictionary,
  canSubmitNewsFeedback,
  extractDictionaryCandidates,
  groupNewsFeedback,
  isNewsFeedbackEligible,
  isNewsFeedbackReason,
  isRejectingReason,
  summarizeNewsFeedback,
  validateDictionaryPhrase,
  type NewsFeedbackEntry,
  type NewsFeedbackReason,
} from "@/lib/live/newsFeedback";
import { canManageLiveLifecycleStatus } from "@/lib/live/lifecycleOverride";
import { evaluateNewsGate } from "@/lib/live/newsGate";

const NOW = Date.parse("2026-12-13T05:00:00.000Z");

let counter = 0;
function entry(
  partial: Partial<NewsFeedbackEntry> & Pick<NewsFeedbackEntry, "incidentId" | "incidentTitle" | "reason">
): NewsFeedbackEntry {
  counter += 1;
  return {
    id: `nfb_test_${String(counter).padStart(4, "0")}`,
    hazardType: "banjir",
    sourceName: "Media Uji",
    occurredAt: "2026-12-12T01:00:00.000Z",
    reportedByRole: "operator_diy",
    createdAt: new Date(NOW - (1000 - counter) * 60_000).toISOString(),
    ...partial,
  };
}

/* =================================================================================================
 * A. Alasan umpan balik
 * =============================================================================================== */

describe("N20-3 · A. enum alasan umpan balik", () => {
  it("memuat tepat enam alasan sesuai L2 (urutan tetap)", () => {
    expect([...NEWS_FEEDBACK_REASONS]).toEqual([
      "BUKAN_BENCANA_ALAM",
      "METAFORA",
      "SEREMONIAL",
      "USANG",
      "LUAR_CAKUPAN",
      "SUDAH_BENAR",
    ]);
  });

  it("lima alasan pertama menolak insiden; SUDAH_BENAR hanya mengonfirmasi", () => {
    expect([...NEWS_FEEDBACK_REJECTING_REASONS]).toEqual([
      "BUKAN_BENCANA_ALAM",
      "METAFORA",
      "SEREMONIAL",
      "USANG",
      "LUAR_CAKUPAN",
    ]);
    for (const reason of NEWS_FEEDBACK_REJECTING_REASONS) expect(isRejectingReason(reason)).toBe(true);
    expect(isRejectingReason("SUDAH_BENAR")).toBe(false);
  });

  it("isNewsFeedbackReason menolak nilai di luar enum dan non-string", () => {
    expect(isNewsFeedbackReason("METAFORA")).toBe(true);
    expect(isNewsFeedbackReason("metafora")).toBe(false);
    expect(isNewsFeedbackReason("LAINNYA")).toBe(false);
    expect(isNewsFeedbackReason(undefined)).toBe(false);
    expect(isNewsFeedbackReason(7)).toBe(false);
  });

  it("setiap alasan punya label Bahasa Indonesia tidak kosong", () => {
    for (const reason of NEWS_FEEDBACK_REASONS) {
      expect(NEWS_FEEDBACK_REASON_LABELS[reason].trim().length).toBeGreaterThan(8);
    }
  });

  it("hanya berita media pada Mode Live yang layak diberi umpan balik (otoritas, relawan, OSINT, simulasi tidak)", () => {
    expect(isNewsFeedbackEligible({ mode: "live", sourceType: "BERITA" })).toBe(true);
    for (const sourceType of ["BMKG", "USGS", "BNPB", "PVMBG", "VAAC", "KEMANUSIAAN", "RELAWAN", "OSINT", "SIMULASI"]) {
      expect(isNewsFeedbackEligible({ mode: "live", sourceType })).toBe(false);
    }
    expect(isNewsFeedbackEligible({ mode: "simulation", sourceType: "BERITA" })).toBe(false);
    expect(isNewsFeedbackEligible({})).toBe(false);
  });
});

/* =================================================================================================
 * B. Kewenangan peran
 * =============================================================================================== */

describe("N20-3 · B. kewenangan peran", () => {
  const MAY_SUBMIT: RoleId[] = [
    "admin_pusat",
    "operator_pusat",
    "pimpinan_pwm",
    "ketua_mdmc_diy",
    "operator_diy",
    "pimpinan_pdm_sleman",
    "pimpinan_pdm_bantul",
    "operator_sleman",
    "operator_bantul",
    "koordinator_sleman",
    "logistik_bantul",
  ];
  const MAY_NOT_SUBMIT: RoleId[] = [
    "pcm_cangkringan",
    "prm_glagaharjo",
    "relawan_sleman",
    "lazismu_diy",
    "medis_pku",
  ];

  it("tabel peran di tes mencakup SELURUH peran (peran baru memaksa keputusan sadar)", () => {
    expect([...MAY_SUBMIT, ...MAY_NOT_SUBMIT].sort()).toEqual(ALL_ROLES.map((r) => r.id).sort());
  });

  it.each(MAY_SUBMIT)("peran %s boleh mengirim umpan balik (selaras kewenangan siklus hidup Live)", (id) => {
    expect(canSubmitNewsFeedback(ROLE_MAP[id])).toBe(true);
  });

  it.each(MAY_NOT_SUBMIT)("peran %s TIDAK boleh mengirim umpan balik", (id) => {
    expect(canSubmitNewsFeedback(ROLE_MAP[id])).toBe(false);
  });

  it("kewenangan mengirim umpan balik IDENTIK dengan canManageLiveLifecycleStatus untuk semua peran (tanpa penyimpangan)", () => {
    for (const role of ALL_ROLES) {
      expect(canSubmitNewsFeedback(role)).toBe(canManageLiveLifecycleStatus(role));
    }
  });

  it("pengesahan kandidat kamus HANYA admin_pusat dan pimpinan_pwm (izin rule:ratify)", () => {
    const allowed = ALL_ROLES.filter((r) => canRatifyNewsDictionary(r)).map((r) => r.id);
    expect(allowed.sort()).toEqual(["admin_pusat", "pimpinan_pwm"]);
  });
});

/* =================================================================================================
 * C. Ekstraksi kandidat kamus (n-gram)
 * =============================================================================================== */

describe("N20-3 · C. ekstraksi kandidat kamus", () => {
  it("default: dukungan ≥ 2 insiden berbeda, 2–3 kata, contoh ≤ 3", () => {
    expect(DICTIONARY_CANDIDATE_DEFAULTS).toEqual({ minSupport: 2, minWords: 2, maxWords: 3, maxExamples: 3 });
  });

  const metaforaPair = (): NewsFeedbackEntry[] => [
    entry({ incidentId: "inc_a", incidentTitle: "Tsunami PHK Hantam Industri Tekstil", reason: "METAFORA" }),
    entry({ incidentId: "inc_b", incidentTitle: "Tsunami PHK Landa Pabrik Sepatu", reason: "METAFORA" }),
  ];

  it("frasa yang muncul pada ≥ 2 insiden berbeda menjadi kandidat berstatus calon (bukan aturan)", () => {
    const result = extractDictionaryCandidates(metaforaPair());
    const tsunamiPhk = result.find((c) => c.phrase === "tsunami phk");
    expect(tsunamiPhk).toBeDefined();
    expect(tsunamiPhk).toMatchObject({
      id: "nkc_metafora_tsunami_phk",
      kind: "metafora",
      supportCount: 2,
      incidentIds: ["inc_a", "inc_b"],
    });
    expect(tsunamiPhk!.exampleTitles.length).toBeLessThanOrEqual(3);
    expect(tsunamiPhk!.exampleTitles).toContain("Tsunami PHK Hantam Industri Tekstil");
  });

  it("satu insiden saja tidak cukup, juga bila dilaporkan dua peran berbeda", () => {
    const solo = [
      entry({ incidentId: "inc_a", incidentTitle: "Tsunami PHK Hantam Industri Tekstil", reason: "METAFORA" }),
      entry({
        incidentId: "inc_a",
        incidentTitle: "Tsunami PHK Hantam Industri Tekstil",
        reason: "METAFORA",
        reportedByRole: "ketua_mdmc_diy",
      }),
    ];
    expect(extractDictionaryCandidates(solo)).toEqual([]);
  });

  it("SUDAH_BENAR dan USANG tidak pernah menghasilkan kandidat kamus", () => {
    const reasons: NewsFeedbackReason[] = ["SUDAH_BENAR", "USANG"];
    for (const reason of reasons) {
      const rows = [
        entry({ incidentId: "inc_a", incidentTitle: "Tsunami PHK Hantam Industri Tekstil", reason }),
        entry({ incidentId: "inc_b", incidentTitle: "Tsunami PHK Landa Pabrik Sepatu", reason }),
        entry({ incidentId: "inc_c", incidentTitle: "Tsunami PHK Terjang Pabrik Garmen", reason }),
      ];
      expect(extractDictionaryCandidates(rows)).toEqual([]);
    }
  });

  it("alasan berbeda tidak digabung: dukungan dihitung per jenis kandidat", () => {
    const mixed = [
      entry({ incidentId: "inc_a", incidentTitle: "Tsunami PHK Hantam Industri Tekstil", reason: "METAFORA" }),
      entry({ incidentId: "inc_b", incidentTitle: "Tsunami PHK Landa Pabrik Sepatu", reason: "SEREMONIAL" }),
    ];
    expect(extractDictionaryCandidates(mixed)).toEqual([]);
  });

  it("frasa yang seluruhnya kosakata umum bencana tidak pernah menjadi kandidat (mencegah penolakan massal)", () => {
    const rows = [
      entry({ incidentId: "inc_a", incidentTitle: "Banjir Bandang Rendam Rumah Warga", reason: "BUKAN_BENCANA_ALAM" }),
      entry({ incidentId: "inc_b", incidentTitle: "Banjir Bandang Rendam Rumah Penduduk", reason: "BUKAN_BENCANA_ALAM" }),
    ];
    const phrases = extractDictionaryCandidates(rows).map((c) => c.phrase);
    expect(phrases).not.toContain("banjir bandang");
    expect(phrases).not.toContain("bandang rendam");
    expect(phrases).not.toContain("rendam rumah");
    expect(phrases).toEqual([]);
  });

  it("frasa yang tersusun dari kosakata bahaya/dampak ('tebing setinggi') tidak menjadi kandidat meski berulang pada dua insiden", () => {
    const rows = [
      entry({
        incidentId: "inc_a",
        incidentTitle: "Lomba Panjat Dinding Tebing Setinggi 12 Meter Dibuka di Alun-Alun",
        reason: "SEREMONIAL",
      }),
      entry({
        incidentId: "inc_b",
        incidentTitle: "Tebing Setinggi 15 Meter Jadi Wahana Wisata Baru di Pantai",
        reason: "SEREMONIAL",
      }),
    ];
    // Satu-satunya n-gram bersama adalah "tebing setinggi"; bila disahkan ia akan menolak longsor tebing sungguhan.
    expect(extractDictionaryCandidates(rows)).toEqual([]);
  });

  it("frasa yang memuat nama tempat tidak menjadi kandidat (tidak boleh menolak seluruh kejadian di satu wilayah)", () => {
    const rows = [
      entry({
        incidentId: "inc_a",
        incidentTitle: "Kebakaran Gedung Bertingkat di Kota Surabaya Padam Sore Ini",
        reason: "BUKAN_BENCANA_ALAM",
      }),
      entry({
        incidentId: "inc_b",
        incidentTitle: "Kebakaran Gedung Bertingkat di Kota Surabaya Menewaskan Satu Orang",
        reason: "BUKAN_BENCANA_ALAM",
      }),
    ];
    const phrases = extractDictionaryCandidates(rows).map((c) => c.phrase);
    expect(phrases).toContain("kebakaran gedung bertingkat");
    expect(phrases.some((p) => p.includes("surabaya"))).toBe(false);
    // Frasa tidak boleh dibuka/ditutup kata pengisi ("di", "kota", ...).
    for (const phrase of phrases) {
      const words = phrase.split(" ");
      expect(["di", "kota"]).not.toContain(words[0]);
      expect(["di", "kota"]).not.toContain(words[words.length - 1]);
    }
  });

  it("n-gram tidak melintasi angka, minimal dua kata, maksimal tiga kata", () => {
    const rows = [
      entry({
        incidentId: "inc_a",
        incidentTitle: "Pabrik Sepatu Terbakar Habis 3 Gudang Ludes Dilalap Api",
        reason: "BUKAN_BENCANA_ALAM",
      }),
      entry({
        incidentId: "inc_b",
        incidentTitle: "Pabrik Sepatu Terbakar Habis 5 Gudang Ludes Dilalap Api",
        reason: "BUKAN_BENCANA_ALAM",
      }),
    ];
    const phrases = extractDictionaryCandidates(rows).map((c) => c.phrase);
    for (const phrase of phrases) {
      const words = phrase.split(" ");
      expect(words.length).toBeGreaterThanOrEqual(2);
      expect(words.length).toBeLessThanOrEqual(3);
      expect(words.some((w) => /^\d+$/.test(w))).toBe(false);
    }
    // Frasa tertutup: "pabrik sepatu terbakar" menyerap "pabrik sepatu"; "gudang ludes dilalap" menyerap "gudang ludes".
    expect(phrases).toContain("pabrik sepatu terbakar");
    expect(phrases).toContain("gudang ludes dilalap");
    // Tidak ada frasa yang menyambung sisi kiri dan kanan angka (mis. "habis gudang", "terbakar habis gudang").
    expect(phrases.some((p) => p.split(" ").includes("habis") && p.split(" ").includes("gudang"))).toBe(false);
  });

  it("frasa tertutup: frasa yang termuat dalam frasa lebih panjang berdukungan IDENTIK dibuang demi yang lebih spesifik", () => {
    const rows = [
      entry({ incidentId: "inc_a", incidentTitle: "Pabrik Sepatu Terbakar di Kawasan Industri", reason: "BUKAN_BENCANA_ALAM" }),
      entry({ incidentId: "inc_b", incidentTitle: "Pabrik Sepatu Terbakar Hebat Semalam", reason: "BUKAN_BENCANA_ALAM" }),
    ];
    const phrases = extractDictionaryCandidates(rows).map((c) => c.phrase);
    expect(phrases).toContain("pabrik sepatu terbakar");
    expect(phrases).not.toContain("pabrik sepatu");
    expect(phrases).not.toContain("sepatu terbakar");
  });

  it("frasa pendek muncul sendiri begitu bukti yang lebih luas menambah dukungannya", () => {
    const rows = [
      entry({ incidentId: "inc_a", incidentTitle: "Pabrik Sepatu Terbakar di Kawasan Industri", reason: "BUKAN_BENCANA_ALAM" }),
      entry({ incidentId: "inc_b", incidentTitle: "Pabrik Sepatu Terbakar Hebat Semalam", reason: "BUKAN_BENCANA_ALAM" }),
      entry({ incidentId: "inc_c", incidentTitle: "Pabrik Sepatu Ditutup Setelah Inspeksi", reason: "BUKAN_BENCANA_ALAM" }),
    ];
    const byPhrase = new Map(extractDictionaryCandidates(rows).map((c) => [c.phrase, c]));
    expect(byPhrase.get("pabrik sepatu")?.supportCount).toBe(3);
    expect(byPhrase.get("pabrik sepatu terbakar")?.supportCount).toBe(2);
  });

  it("keluaran deterministik: urutan masukan tidak memengaruhi hasil; terurut dukungan menurun lalu frasa", () => {
    const rows = [
      ...metaforaPair(),
      entry({ incidentId: "inc_c", incidentTitle: "Tsunami PHK Terjang Pabrik Garmen Bandung", reason: "METAFORA" }),
      entry({ incidentId: "inc_d", incidentTitle: "Badai PHK Terjang Pabrik Garmen", reason: "METAFORA" }),
    ];
    const forward = extractDictionaryCandidates(rows);
    const backward = extractDictionaryCandidates([...rows].reverse());
    expect(backward).toEqual(forward);
    expect(forward[0].phrase).toBe("tsunami phk");
    expect(forward[0].supportCount).toBe(3);
    for (let i = 1; i < forward.length; i += 1) {
      expect(forward[i - 1].supportCount).toBeGreaterThanOrEqual(forward[i].supportCount);
    }
  });

  it("opsi minSupport dihormati", () => {
    expect(extractDictionaryCandidates(metaforaPair(), { minSupport: 3 })).toEqual([]);
  });

  it("candidateIdFor stabil dan hanya memuat a-z0-9_", () => {
    expect(candidateIdFor("metafora", "tsunami phk")).toBe("nkc_metafora_tsunami_phk");
    expect(candidateIdFor("non_alam", "kebakaran gedung")).toMatch(/^nkc_non_alam_[a-z0-9_]+$/);
  });
});

/* =================================================================================================
 * D. Validasi frasa (juga dipakai saat pengesahan)
 * =============================================================================================== */

describe("N20-3 · D. validasi frasa kamus", () => {
  it("menerima frasa 2–3 kata yang memuat kata pembeda", () => {
    expect(validateDictionaryPhrase("Tsunami PHK")).toEqual({ ok: true, phrase: "tsunami phk" });
    expect(validateDictionaryPhrase("  banjir   promo ")).toEqual({ ok: true, phrase: "banjir promo" });
    expect(validateDictionaryPhrase("kebakaran gedung bertingkat")).toEqual({
      ok: true,
      phrase: "kebakaran gedung bertingkat",
    });
  });

  it.each([
    ["", "kosong"],
    ["banjir", "satu kata"],
    ["banjir bandang", "hanya kosakata bencana umum"],
    ["gempa bumi", "hanya kosakata bencana umum"],
    // Temuan N20-3: frasa judul longsor nyata ("tebing setinggi 10 meter") tersusun dari kosakata bahaya/dampak.
    ["tebing setinggi", "hanya kosakata bahaya/dampak"],
    ["kota surabaya", "nama tempat"],
    ["dan banjir promo", "diawali kata sambung"],
    ["banjir promo di", "diakhiri kata sambung"],
    ["tsunami phk besar sekali kali", "lebih dari tiga kata"],
    ["gempa 5 magnitudo", "memuat angka"],
  ])("menolak %j (%s)", (phrase) => {
    const result = validateDictionaryPhrase(phrase);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason.length).toBeGreaterThan(5);
  });
});

/* =================================================================================================
 * E. Ringkasan dan pengelompokan antrean tinjauan
 * =============================================================================================== */

describe("N20-3 · E. ringkasan & kelompok antrean tinjauan", () => {
  const rows = [
    entry({ incidentId: "inc_1", incidentTitle: "Judul Satu", reason: "METAFORA" }),
    entry({ incidentId: "inc_2", incidentTitle: "Judul Dua", reason: "METAFORA" }),
    entry({ incidentId: "inc_3", incidentTitle: "Judul Tiga", reason: "SUDAH_BENAR" }),
    entry({ incidentId: "inc_1", incidentTitle: "Judul Satu", reason: "SEREMONIAL", reportedByRole: "pimpinan_pwm" }),
  ];

  it("summarizeNewsFeedback menghitung total, per alasan, penolak, konfirmasi, dan insiden berbeda", () => {
    const summary = summarizeNewsFeedback(rows);
    expect(summary.total).toBe(4);
    expect(summary.rejecting).toBe(3);
    expect(summary.confirmed).toBe(1);
    expect(summary.distinctIncidents).toBe(3);
    expect(summary.byReason).toEqual({
      BUKAN_BENCANA_ALAM: 0,
      METAFORA: 2,
      SEREMONIAL: 1,
      USANG: 0,
      LUAR_CAKUPAN: 0,
      SUDAH_BENAR: 1,
    });
  });

  it("summarizeNewsFeedback pada daftar kosong mengembalikan nol, bukan NaN", () => {
    const summary = summarizeNewsFeedback([]);
    expect(summary).toMatchObject({ total: 0, rejecting: 0, confirmed: 0, distinctIncidents: 0 });
    expect(Object.values(summary.byReason).every((n) => n === 0)).toBe(true);
  });

  it("groupNewsFeedback: enam kelompok urutan tetap (termasuk kosong), butir terbaru dahulu, dibatasi perGroup", () => {
    const groups = groupNewsFeedback(rows, { perGroup: 1 });
    expect(groups.map((g) => g.reason)).toEqual([...NEWS_FEEDBACK_REASONS]);
    const metafora = groups.find((g) => g.reason === "METAFORA")!;
    expect(metafora.count).toBe(2);
    expect(metafora.items).toHaveLength(1);
    expect(metafora.items[0].incidentId).toBe("inc_2");
    expect(groups.find((g) => g.reason === "USANG")!.items).toEqual([]);
    expect(metafora.label).toBe(NEWS_FEEDBACK_REASON_LABELS.METAFORA);
  });
});

/* =================================================================================================
 * F. Kandidat golden set dari umpan balik
 * =============================================================================================== */

describe("N20-3 · F. kandidat golden set (--export-feedback)", () => {
  it("SUDAH_BENAR → LOLOS; alasan menolak → TOLAK dengan kategori golden yang selaras", () => {
    const rows = [
      entry({ incidentId: "inc_ok", incidentTitle: "Banjir Rendam Pasar di Demak", reason: "SUDAH_BENAR", hazardType: "banjir" }),
      entry({ incidentId: "inc_m", incidentTitle: "Tsunami PHK Hantam Pabrik", reason: "METAFORA" }),
      entry({ incidentId: "inc_s", incidentTitle: "Apel Siaga Bencana di Alun-Alun", reason: "SEREMONIAL" }),
      entry({ incidentId: "inc_u", incidentTitle: "Gempa Lama Diingat Kembali", reason: "USANG" }),
      entry({ incidentId: "inc_l", incidentTitle: "Banjir Bandang Nepal Tewaskan Ratusan", reason: "LUAR_CAKUPAN" }),
      entry({ incidentId: "inc_b", incidentTitle: "Kebakaran Pabrik Sepatu", reason: "BUKAN_BENCANA_ALAM" }),
    ];
    const candidates = buildGoldenCandidates(rows);
    const byIncident = new Map(candidates.map((c) => [c.incidentId, c]));

    expect(byIncident.get("inc_ok")).toMatchObject({ expected: "LOLOS", hazard: "banjir", region: "NASIONAL" });
    expect(byIncident.get("inc_m")).toMatchObject({ expected: "TOLAK", rejectCategory: "metafora" });
    expect(byIncident.get("inc_s")).toMatchObject({ expected: "TOLAK", rejectCategory: "seremonial" });
    expect(byIncident.get("inc_u")).toMatchObject({ expected: "TOLAK", rejectCategory: "retrospektif_usang" });
    expect(byIncident.get("inc_l")).toMatchObject({ expected: "TOLAK", rejectCategory: "luar_cakupan" });
    expect(byIncident.get("inc_b")).toMatchObject({ expected: "TOLAK", rejectCategory: "bukan_bencana_alam" });
    for (const c of candidates) {
      expect(c.source).toBe("news_feedback");
      expect(c.reviewNote).toMatch(/tulis ulang/i);
      expect(c.id).toMatch(/^FB-/);
    }
  });

  it("satu butir per insiden: umpan balik TERBARU menang; jenis bahaya tak dikenal tidak diisi", () => {
    const rows = [
      entry({
        incidentId: "inc_x",
        incidentTitle: "Judul X",
        reason: "SUDAH_BENAR",
        hazardType: "banjir",
        createdAt: "2026-12-12T01:00:00.000Z",
      }),
      entry({
        incidentId: "inc_x",
        incidentTitle: "Judul X",
        reason: "BUKAN_BENCANA_ALAM",
        createdAt: "2026-12-12T02:00:00.000Z",
      }),
      entry({
        incidentId: "inc_y",
        incidentTitle: "Judul Y",
        reason: "SUDAH_BENAR",
        hazardType: "bukan_jenis_bahaya",
      }),
    ];
    const candidates = buildGoldenCandidates(rows);
    expect(candidates.filter((c) => c.incidentId === "inc_x")).toHaveLength(1);
    expect(candidates.find((c) => c.incidentId === "inc_x")!.expected).toBe("TOLAK");
    const y = candidates.find((c) => c.incidentId === "inc_y")!;
    expect(y.expected).toBe("LOLOS");
    expect(y.hazard).toBeUndefined();
  });

  it("deterministik: urutan masukan tidak memengaruhi keluaran", () => {
    const rows = [
      entry({ incidentId: "inc_1", incidentTitle: "Satu", reason: "SUDAH_BENAR" }),
      entry({ incidentId: "inc_2", incidentTitle: "Dua", reason: "METAFORA" }),
      entry({ incidentId: "inc_3", incidentTitle: "Tiga", reason: "SEREMONIAL" }),
    ];
    expect(buildGoldenCandidates([...rows].reverse())).toEqual(buildGoldenCandidates(rows));
  });
});

describe("N20-3 · F2. paket ekspor --export-feedback", () => {
  const GENERATED_AT = "2026-12-13T05:00:00.000Z";

  it("memuat hitungan, catatan peringatan, dan kandidat terurut menurut id", () => {
    const rows = [
      entry({ incidentId: "inc_b", incidentTitle: "Judul B", reason: "SUDAH_BENAR", hazardType: "gempa_bumi" }),
      entry({ incidentId: "inc_a", incidentTitle: "Judul A", reason: "METAFORA" }),
      entry({ incidentId: "inc_c", incidentTitle: "Judul C", reason: "BUKAN_BENCANA_ALAM" }),
    ];
    const pkg = buildFeedbackExport(rows, GENERATED_AT);

    expect(pkg.generatedAt).toBe(GENERATED_AT);
    expect(pkg.jumlahUmpanBalik).toBe(3);
    expect(pkg.jumlahKandidat).toBe(3);
    expect(pkg.kandidatLolos).toBe(1);
    expect(pkg.kandidatTolak).toBe(2);
    expect(pkg.kandidatLolos + pkg.kandidatTolak).toBe(pkg.jumlahKandidat);
    expect(pkg.kandidat.map((c) => c.id)).toEqual(["FB-inc_a", "FB-inc_b", "FB-inc_c"]);
    expect(pkg.catatan).toBe(FEEDBACK_EXPORT_NOTE);
    expect(pkg.catatan).toMatch(/BUKAN butir golden set/);
    expect(pkg.catatan).toMatch(/jangan commit/i);
  });

  it("jumlahUmpanBalik menghitung baris mentah, sedangkan kandidat satu per insiden", () => {
    const rows = [
      entry({ incidentId: "inc_dup", incidentTitle: "Judul", reason: "SUDAH_BENAR", reportedByRole: "operator_diy" }),
      entry({ incidentId: "inc_dup", incidentTitle: "Judul", reason: "SEREMONIAL", reportedByRole: "koordinator_wilayah" }),
    ];
    const pkg = buildFeedbackExport(rows, GENERATED_AT);
    expect(pkg.jumlahUmpanBalik).toBe(2);
    expect(pkg.jumlahKandidat).toBe(1);
  });

  it("tanpa umpan balik → paket kosong yang tetap valid", () => {
    const pkg = buildFeedbackExport([], GENERATED_AT);
    expect(pkg).toMatchObject({
      generatedAt: GENERATED_AT,
      jumlahUmpanBalik: 0,
      jumlahKandidat: 0,
      kandidatLolos: 0,
      kandidatTolak: 0,
      kandidat: [],
    });
  });

  it("stabil: masukan yang sama (urutan berbeda) → JSON identik byte", () => {
    const rows = [
      entry({ incidentId: "inc_1", incidentTitle: "Satu", reason: "SUDAH_BENAR" }),
      entry({ incidentId: "inc_2", incidentTitle: "Dua", reason: "USANG" }),
      entry({ incidentId: "inc_3", incidentTitle: "Tiga", reason: "LUAR_CAKUPAN" }),
    ];
    expect(JSON.stringify(buildFeedbackExport([...rows].reverse(), GENERATED_AT))).toBe(
      JSON.stringify(buildFeedbackExport(rows, GENERATED_AT))
    );
  });
});

/* =================================================================================================
 * G. Kait gerbang: hanya frasa DISAHKAN yang menolak
 * =============================================================================================== */

describe("N20-3 · G. gerbang berita dengan frasa kamus berstatus DISAHKAN", () => {
  const ITEM = {
    title: "Tebing Setinggi 10 Meter Longsor Menimpa 3 Rumah Warga di Samigaluh Kulon Progo, 12 Jiwa Mengungsi",
    description: "Tebing longsor menimpa rumah warga di Kapanewon Samigaluh, Kabupaten Kulon Progo.",
    publisher: "ANTARA News Yogyakarta",
    pubDate: new Date(NOW - 3 * 3_600_000).toUTCString(),
  };

  it("tanpa frasa tambahan (default) berita ini LOLOS: kamus USULAN tidak memengaruhi gerbang", () => {
    expect(evaluateNewsGate(ITEM, { nowMs: NOW }).verdict).toBe("LOLOS");
    expect(evaluateNewsGate(ITEM, { nowMs: NOW, extraRejectPhrases: [] }).verdict).toBe("LOLOS");
  });

  it("frasa DISAHKAN yang cocok pada judul ⇒ TOLAK DITOLAK_NON_KEJADIAN dengan alasan menyebut frasa", () => {
    const decision = evaluateNewsGate(ITEM, { nowMs: NOW, extraRejectPhrases: ["tebing setinggi"] });
    expect(decision.verdict).toBe("TOLAK");
    expect(decision.stage).toBe("relevansi");
    expect(decision.rejectCode).toBe("DITOLAK_NON_KEJADIAN");
    expect(decision.reason).toContain("tebing setinggi");
    expect(decision.reason).toMatch(/DISAHKAN/);
  });

  it("pencocokan frasa utuh pada judul saja (bukan potongan kata, bukan deskripsi)", () => {
    // "tebing seting" hanya potongan kata; "kapanewon samigaluh" hanya ada pada deskripsi.
    expect(evaluateNewsGate(ITEM, { nowMs: NOW, extraRejectPhrases: ["tebing seting"] }).verdict).toBe("LOLOS");
    expect(evaluateNewsGate(ITEM, { nowMs: NOW, extraRejectPhrases: ["kapanewon samigaluh"] }).verdict).toBe("LOLOS");
  });

  it("huruf besar/kecil dan tanda baca pada frasa tidak memengaruhi pencocokan", () => {
    const decision = evaluateNewsGate(ITEM, { nowMs: NOW, extraRejectPhrases: ["TEBING  Setinggi!"] });
    expect(decision.verdict).toBe("TOLAK");
  });
});
