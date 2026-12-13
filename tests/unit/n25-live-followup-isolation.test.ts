import { describe, expect, it } from "vitest";
import { shouldFetchLiveDigest } from "@/components/actions/LiveFollowUpSection";

/**
 * N25-11 - regresi I-7 (isolasi Live vs Simulasi): `/sitrep` dibuka oleh Tur 20 Bab (Mode Simulasi) dan tidak boleh
 * memanggil sumber Live. Blok "Rekomendasi tindak lanjut" Live hanya memuat saat Mode Live aktif dan sudah terhidrasi.
 */
describe("N25-11: isolasi blok tindak lanjut Live (I-7)", () => {
  it("tidak memanggil sumber Live pada Mode Simulasi", () => {
    expect(shouldFetchLiveDigest({ mode: "simulation", modeHydrated: true })).toBe(false);
  });

  it("tidak memanggil sebelum mode terhidrasi (mencegah panggilan keliru saat muat awal)", () => {
    expect(shouldFetchLiveDigest({ mode: "live", modeHydrated: false })).toBe(false);
  });

  it("tidak memanggil bila tidak ada konteks mode", () => {
    expect(shouldFetchLiveDigest(null)).toBe(false);
  });

  it("memanggil hanya pada Mode Live yang sudah terhidrasi", () => {
    expect(shouldFetchLiveDigest({ mode: "live", modeHydrated: true })).toBe(true);
  });
});
