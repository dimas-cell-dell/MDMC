/**
 * Suara narator yang lebih manusiawi:
 *  - pemilih suara mengutamakan suara saraf/"Natural" di atas suara Google dan suara lokal lama;
 *  - saat luring, suara daring tidak dipilih (suara lokal menang) agar audio tidak mati;
 *  - pengguna dapat memilih suara sendiri (preferensi dihormati bila tersedia);
 *  - teks ucap disiapkan (singkatan dieja, simbol dibaca) TANPA mengubah subtitel;
 *  - bila suara daring gagal di tengah jalan, narator mencoba suara lokal sebelum jatuh ke teks.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTourNarratorController,
  selectIndonesianVoice,
  type SpeechSynthesisLike,
  type SpeechUtteranceLike,
  type SpeechVoiceLike,
} from "@/lib/tour/narrator";
import { prepareSpeechText } from "@/lib/tour/speechText";

class FakeUtterance implements SpeechUtteranceLike {
  text: string;
  lang = "";
  rate = 1;
  pitch = 1;
  volume = 1;
  voice: SpeechVoiceLike | null = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

const GADIS: SpeechVoiceLike = {
  name: "Microsoft Gadis Online (Natural) - Indonesian (Indonesia)",
  lang: "id-ID",
  localService: false,
};
const ARDI: SpeechVoiceLike = {
  name: "Microsoft Ardi Online (Natural) - Indonesian (Indonesia)",
  lang: "id-ID",
  localService: false,
};
const GOOGLE: SpeechVoiceLike = { name: "Google Bahasa Indonesia", lang: "id-ID", localService: false };
const ANDIKA: SpeechVoiceLike = { name: "Microsoft Andika - Indonesian (Indonesia)", lang: "id-ID", localService: true };
const ENGLISH: SpeechVoiceLike = { name: "Microsoft Zira Desktop", lang: "en-US", localService: true };

describe("selectIndonesianVoice: suara alami lebih dulu", () => {
  it("memilih suara Natural/saraf di atas Google dan suara lokal", () => {
    expect(selectIndonesianVoice([ANDIKA, GOOGLE, ARDI, ENGLISH])?.name).toBe(ARDI.name);
    expect(selectIndonesianVoice([GOOGLE, ANDIKA, GADIS, ARDI])?.name).toBe(GADIS.name);
  });

  it("tanpa suara Natural: Google, lalu suara lokal Microsoft, lalu id lain; bukan id => null", () => {
    expect(selectIndonesianVoice([ANDIKA, GOOGLE])?.name).toBe(GOOGLE.name);
    expect(selectIndonesianVoice([ANDIKA])?.name).toBe(ANDIKA.name);
    expect(selectIndonesianVoice([ENGLISH])).toBeNull();
  });

  it("luring: suara daring dilewati dan suara lokal dipakai; hanya daring => null (teks tetap berjalan)", () => {
    expect(selectIndonesianVoice([GADIS, GOOGLE, ANDIKA], { online: false })?.name).toBe(ANDIKA.name);
    expect(selectIndonesianVoice([GADIS, GOOGLE], { online: false })).toBeNull();
    expect(selectIndonesianVoice([GADIS, GOOGLE], { online: true })?.name).toBe(GADIS.name);
  });

  it("pilihan pengguna dihormati bila ada; bila hilang atau daring saat luring, kembali ke otomatis", () => {
    expect(selectIndonesianVoice([GADIS, ARDI, GOOGLE], { preferredName: GOOGLE.name })?.name).toBe(GOOGLE.name);
    expect(selectIndonesianVoice([GADIS, ARDI], { preferredName: "Tidak Ada" })?.name).toBe(GADIS.name);
    expect(selectIndonesianVoice([GADIS, ANDIKA], { preferredName: GADIS.name, online: false })?.name).toBe(ANDIKA.name);
  });
});

describe("prepareSpeechText: teks ucap yang enak didengar", () => {
  it("mengeja singkatan lembaga huruf demi huruf, tetapi tidak menyentuh kata biasa", () => {
    expect(prepareSpeechText("MDMC bekerja dengan BPBD dan BMKG.")).toBe(
      "Em De Em Ce bekerja dengan Be Pe Be De dan Be Em Ka Ge."
    );
    expect(prepareSpeechText("Kejadian di DIY dilaporkan.")).toBe("Kejadian di De I Ye dilaporkan.");
    expect(prepareSpeechText("Pukul 22.00 WIB dan SITREP siap.")).toBe("Pukul 22.00 Wib dan Sitrep siap.");
    expect(prepareSpeechText("Banjir di Sleman")).toBe("Banjir di Sleman");
  });

  it("membaca simbol dan rentang dengan kata", () => {
    expect(prepareSpeechText("Waktu 3–12 jam, tinggi ≥ 50 cm.")).toBe(
      "Waktu 3 sampai 12 jam, tinggi lebih dari atau sama dengan 50 sentimeter."
    );
    expect(prepareSpeechText("Luas 4 km² — naik 12%.")).toBe("Luas 4 kilometer persegi, naik 12 persen.");
    expect(prepareSpeechText("Status A ≠ status B · tahap 2")).toBe("Status A tidak sama dengan status B, tahap 2");
  });

  it("membuang tanda markdown dan merapikan spasi; tidak pernah menghasilkan teks kosong dari teks berisi", () => {
    expect(prepareSpeechText("**Penting**:  `siaga`  _hari ini_.")).toBe("Penting: siaga hari ini.");
    expect(prepareSpeechText("   ")).toBe("");
  });

  it("angka berformat id-ID tidak berubah", () => {
    expect(prepareSpeechText("Ada 1.234 jiwa dan 3,5 jiwa per KK.")).toBe("Ada 1.234 jiwa dan 3,5 jiwa per Ka Ka.");
  });
});

describe("controller narator: suara pilihan, teks ucap, dan cadangan lokal", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(voices: SpeechVoiceLike[], online = true) {
    const spoken: FakeUtterance[] = [];
    const synth: SpeechSynthesisLike = {
      speak: vi.fn((u: SpeechUtteranceLike) => {
        spoken.push(u as FakeUtterance);
      }),
      cancel: vi.fn(),
      getVoices: vi.fn(() => voices),
    };
    let onlineNow = online;
    const controller = createTourNarratorController({
      speechSynthesis: synth,
      createUtterance: (t) => new FakeUtterance(t),
      isOnline: () => onlineNow,
    });
    return { controller, spoken, synth, setOnline: (v: boolean) => (onlineNow = v) };
  }

  it("mengucapkan teks yang sudah disiapkan, sementara subtitel tetap teks asli", () => {
    const { controller, spoken } = setup([GADIS]);
    controller.speakSentences(["MDMC siaga di DIY."], "custom");
    expect(spoken[0]?.text).toBe("Em De Em Ce siaga di De I Ye.");
    expect(controller.getState().currentSentence).toBe("MDMC siaga di DIY.");
  });

  it("menampilkan daftar suara Indonesia dan memakai pilihan pengguna lewat setVoice", () => {
    const { controller, spoken } = setup([ENGLISH, GADIS, ARDI, GOOGLE]);
    expect(controller.getState().voices).toEqual([GADIS.name, ARDI.name, GOOGLE.name]);
    expect(controller.getState().voiceName).toBe(GADIS.name);

    controller.setVoice(GOOGLE.name);
    expect(controller.getState().voiceName).toBe(GOOGLE.name);
    expect(controller.getState().preferredVoice).toBe(GOOGLE.name);

    controller.speakSentences(["Satu kalimat uji."], "custom");
    expect(spoken[0]?.voice?.name).toBe(GOOGLE.name);

    controller.setVoice(null);
    expect(controller.getState().preferredVoice).toBeNull();
    expect(controller.getState().voiceName).toBe(GADIS.name);
  });

  it("suara daring gagal di tengah jalan: mencoba suara lokal pada kalimat yang sama sebelum jatuh ke teks", () => {
    const { controller, spoken } = setup([GADIS, ANDIKA]);
    controller.speakSentences(["Kalimat pertama berjalan."], "custom");
    expect(spoken).toHaveLength(1);
    expect(spoken[0]?.voice?.name).toBe(GADIS.name);

    spoken[0]?.onerror?.({ error: "network" });
    expect(spoken).toHaveLength(2);
    expect(spoken[1]?.voice?.name).toBe(ANDIKA.name);
    expect(controller.getState().usingFallbackTimer).toBe(false);
  });

  it("tanpa suara lokal, kegagalan suara daring jatuh ke timer subtitel (tanpa galat)", () => {
    const { controller, spoken } = setup([GADIS]);
    controller.speakSentences(["Kalimat pertama berjalan."], "custom");
    spoken[0]?.onerror?.({ error: "network" });
    expect(spoken).toHaveLength(1);
    expect(controller.getState().usingFallbackTimer).toBe(true);
  });

  it("saat luring sejak awal, suara lokal dipakai", () => {
    const { controller, spoken } = setup([GADIS, ANDIKA], false);
    controller.speakSentences(["Kalimat luring."], "custom");
    expect(spoken[0]?.voice?.name).toBe(ANDIKA.name);
  });
});
