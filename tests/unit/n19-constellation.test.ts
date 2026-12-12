import { describe, expect, it } from "vitest";
import {
  constellationAnnouncement,
  litModuleCount,
  litModuleIds,
} from "@/lib/tour/constellation";
import { TOUR_INDEX, TOUR_MODUL_IDS } from "@/lib/tour/index";

describe("N19-3 · konstelasi 14 modul & chip k/14 (G9, G16)", () => {
  it("modul menyala kumulatif mengikuti bab; Ringkasan menyalakan semuanya", () => {
    expect(litModuleIds(1, false)).toEqual(["peta"]);
    expect(litModuleCount(2, false)).toBe(2);
    expect(litModuleIds(3, false)).toEqual(expect.arrayContaining(["peta", "siaga", "aturan", "jalur"]));
    expect(litModuleCount(3, false)).toBe(4);
    expect(litModuleCount(20, false)).toBe(TOUR_MODUL_IDS.length);
    expect(litModuleCount(1, true)).toBe(14);
    expect(litModuleIds(5, true)).toHaveLength(14);
  });

  it("jumlah tidak pernah turun saat bab bertambah dan tidak ada modul di luar 14 daftar", () => {
    let sebelumnya = 0;
    for (const entry of TOUR_INDEX) {
      const ids = litModuleIds(entry.bab, false);
      expect(ids.length).toBeGreaterThanOrEqual(sebelumnya);
      for (const id of ids) expect(TOUR_MODUL_IDS).toContain(id);
      expect(new Set(ids).size).toBe(ids.length);
      sebelumnya = ids.length;
    }
    expect(sebelumnya).toBe(14);
  });

  it("padanan teks pembaca layar: 'k dari 14 modul sudah tampil'", () => {
    expect(constellationAnnouncement(4)).toBe("4 dari 14 modul sudah tampil");
    expect(constellationAnnouncement(14)).toBe("14 dari 14 modul sudah tampil");
    expect(constellationAnnouncement(0)).toBe("0 dari 14 modul sudah tampil");
  });
});
