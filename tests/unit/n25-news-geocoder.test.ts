/**
 * N25-3 · Geocoder berita tingkat kabupaten/kota–kelurahan (D-3).
 *
 * Akar D-3: gazetteer lama (`indonesiaGeocoder.ts`) hanya memiliki ±13 entri kabupaten spesifik di luar DIY; sisanya entri
 * tingkat provinsi yang menamai provinsinya sendiri sebagai "kabupaten" (`kabupatenNames: ["Jawa Timur"]`, label
 * `kabupaten` pada "DKI Jakarta & Jabodetabek"). Perbaikan: lapisan gazetteer kabupaten/kota dari data wilayah publik
 * berlisensi MIT (`data/gazetteer/*.json`, dibangun skrip `region:gazetteer`), dipasang pada `geocodeNewsArticle`
 * (`newsGeocoder.ts`). Tes membaca berkas, TIDAK memanggil jaringan; fixture SINTETIS.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { INDONESIA_38_PROVINCES, geocodeCleanNewsText } from "@/lib/live/indonesiaGeocoder";
import { geocodeNewsArticle } from "@/lib/live/newsGeocoder";
import { REGENCY_GAZETTEER, findRegencyMentions } from "@/lib/live/regencyGazetteer";
import {
  canonicalProvinceName,
  describeRegencyName,
  parseRegencySql,
  parseSubdistrictSql,
} from "@/lib/live/regionGazetteerParse";

interface Item {
  id: string;
  title: string;
  snippet: string;
  publisher: string;
  expect: string;
  regionExpected?: { provinsi: string; kabupaten: string };
  kelurahanExpected?: string[];
}

const FIXTURE = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "data", "fixtures", "news-coverage-n25.json"), "utf8")
) as { items: Item[] };
const POSITIVES = FIXTURE.items.filter((i) => i.expect === "TERIMA");
const strip = (name: string): string => name.toLowerCase().replace(/^(kab\.?|kabupaten|kota administrasi|kota)\s+/, "").trim();
const geo = (i: Item) => geocodeNewsArticle(i.title, i.snippet, i.publisher);

describe("N25-3 · parser berkas wilayah (SQL sintetis mini)", () => {
  const LEVEL12 = [
    "('11','Aceh','Banda Aceh', 5.57, 95.34, 11, 7, 56835.019, 5623479, '[[1,2]]', 1),",
    "('11.01','Kabupaten Aceh Selatan','Tapaktuan', 3.1, 97.4, 5, 7, 4173.8, 232000, '[[1,2]]', 1),",
    "('11.71','Kota Banda Aceh','Banda Aceh', 5.55, 95.32, 5, 7, 61.36, 252899, '[[1,2]]', 1),",
    "('31','Daerah Khusus Ibukota Jakarta','Jakarta', -6.2, 106.8, 8, 7, 664, 10600000, '[[1,2]]', 1),",
    "('31.74','Kota Administrasi Jakarta Selatan','Kebayoran Baru', -6.24, 106.8, 16, 7, 144.9, 2331411, '[[1,2]]', 1),",
    "('99.99','Kabupaten Rusak','Tak Valid', abc, def),",
  ].join("\n");

  it("mengurai provinsi dan kabupaten/kota, melewati baris tak valid, tanpa mengarang angka", () => {
    const { provinces, regencies, report } = parseRegencySql(LEVEL12);
    expect(provinces.map((p) => p.kode)).toEqual(["11", "31"]);
    expect(regencies.map((r) => r.kode)).toEqual(["11.01", "11.71", "31.74"]);
    expect(regencies[0]).toMatchObject({ nama: "Kabupaten Aceh Selatan", ibukota: "Tapaktuan", lat: 3.1, lng: 97.4, luasKm2: 4173.8, penduduk: 232000 });
    expect(report.skipped).toBe(1);
  });

  it("nama kecamatan (3 segmen) dan desa/kelurahan (4 segmen) dikelompokkan per kabupaten", () => {
    const sql = [
      "('35','Jawa Timur'),",
      "('35.03','Kabupaten Trenggalek'),",
      "('35.03.08','Watulimo'),",
      "('35.03.08.2008','Gemaharjo'),",
      "('35.03.08.2009','Watulimo'),",
      "('35.01.09.2006','Gemaharjo'),",
    ].join("\n");
    const sub = parseSubdistrictSql(sql);
    expect(sub.kecamatan.get("35.03")).toEqual(["Watulimo"]);
    expect(sub.desa.get("35.03")).toEqual(["Gemaharjo", "Watulimo"]);
    expect(sub.desa.get("35.01")).toEqual(["Gemaharjo"]);
  });

  it("ejaan provinsi sumber dipetakan ke ejaan aplikasi dan nama kabupaten/kota dinormalkan", () => {
    expect(canonicalProvinceName("Sumatera Barat", INDONESIA_38_PROVINCES)).toBe("Sumatra Barat");
    expect(canonicalProvinceName("Daerah Khusus Ibukota Jakarta", INDONESIA_38_PROVINCES)).toBe("DKI Jakarta");
    expect(canonicalProvinceName("DI Yogyakarta", INDONESIA_38_PROVINCES)).toBe("Daerah Istimewa Yogyakarta");
    expect(canonicalProvinceName("Negeri Antah Berantah", INDONESIA_38_PROVINCES)).toBeNull();
    expect(describeRegencyName("Kabupaten Trenggalek")).toEqual({ display: "Trenggalek", core: "Trenggalek", kind: "Kabupaten" });
    expect(describeRegencyName("Kota Bima")).toEqual({ display: "Kota Bima", core: "Bima", kind: "Kota" });
    expect(describeRegencyName("Kota Administrasi Jakarta Selatan")).toEqual({ display: "Jakarta Selatan", core: "Jakarta Selatan", kind: "Kota" });
    expect(describeRegencyName("Kabupaten Administrasi Kepulauan Seribu").display).toBe("Kepulauan Seribu");
  });
});

describe("N25-3 · berkas gazetteer hasil skrip `region:gazetteer`", () => {
  it("514 kabupaten/kota, 38 provinsi, kode unik, koordinat di dalam kotak Indonesia, atribusi lisensi MIT tercatat", () => {
    expect(REGENCY_GAZETTEER.regencies.length).toBe(514);
    expect(new Set(REGENCY_GAZETTEER.regencies.map((r) => r.kode)).size).toBe(514);
    expect(new Set(REGENCY_GAZETTEER.regencies.map((r) => r.provinsi))).toEqual(new Set(INDONESIA_38_PROVINCES));
    for (const r of REGENCY_GAZETTEER.regencies) {
      expect(r.lat, r.kode).toBeGreaterThan(-12);
      expect(r.lat, r.kode).toBeLessThan(7);
      expect(r.lng, r.kode).toBeGreaterThan(94);
      expect(r.lng, r.kode).toBeLessThan(142);
    }
    expect(REGENCY_GAZETTEER.sumber.lisensi).toBe("MIT");
    expect(REGENCY_GAZETTEER.sumber.repositori).toMatch(/^https:\/\/github\.com\//);
  });

  it("enam kejadian sintetis: kabupaten/kota yang benar ada di gazetteer dengan provinsi yang benar", () => {
    const find = (name: string) => REGENCY_GAZETTEER.regencies.filter((r) => r.nama === name || r.inti === name);
    expect(find("Jakarta Selatan").map((r) => r.provinsi)).toEqual(["DKI Jakarta"]);
    expect(find("Trenggalek").map((r) => r.provinsi)).toEqual(["Jawa Timur"]);
    expect(find("Padang Pariaman").map((r) => r.provinsi)).toEqual(["Sumatra Barat"]);
    expect(find("Dompu").map((r) => r.provinsi)).toEqual(["Nusa Tenggara Barat"]);
    expect(find("Bima").map((r) => r.jenis).sort()).toEqual(["Kabupaten", "Kota"]);
    expect(find("Tangerang").map((r) => r.nama).sort()).toEqual(["Kota Tangerang", "Tangerang"]);
  });
});

describe("N25-3 · findRegencyMentions (murni)", () => {
  it("'Kota Bima' memilih kota; 'Bima' / 'Kabupaten Bima' memilih kabupaten; 'Kota Tangerang' vs 'Kabupaten Tangerang'", () => {
    const pick = (text: string) => findRegencyMentions(text)[0]?.regency.nama;
    expect(pick("Banjir Rendam Kecamatan Madapangga Bima, 116 KK Terdampak")).toBe("Bima");
    expect(pick("Banjir Terjang Delapan Kelurahan di Kota Bima, Ribuan Jiwa Terdampak")).toBe("Kota Bima");
    expect(pick("Banjir di Kab. Bima, NTB")).toBe("Bima");
    expect(pick("Banjir Rendam Perumahan di Kabupaten Tangerang")).toBe("Tangerang");
    expect(pick("Banjir Rendam Perumahan di Kota Tangerang")).toBe("Kota Tangerang");
    expect(pick("Banjir Jakarta Selatan, 32 RT Terendam")).toBe("Jakarta Selatan");
  });

  it("homonim kata sehari-hari dan nama provinsi tidak memetakan: 'nasib malang', 'serang', 'Gorontalo' tanpa awalan", () => {
    expect(findRegencyMentions("Nasib malang menimpa warga saat banjir")).toEqual([]);
    expect(findRegencyMentions("Angin puting beliung serang desa")).toEqual([]);
    expect(findRegencyMentions("Banjir di Gorontalo")).toEqual([]);
    expect(findRegencyMentions("Banjir di Kota Gorontalo")[0]?.regency.nama).toBe("Kota Gorontalo");
    expect(findRegencyMentions("Banjir di Kota Serang")[0]?.regency.nama).toBe("Kota Serang");
  });

  it("deterministik dan urutan kemunculan dipertahankan", () => {
    const a = findRegencyMentions("Dompu dan Trenggalek");
    const b = findRegencyMentions("Dompu dan Trenggalek");
    expect(a).toEqual(b);
    expect(a.map((m) => m.regency.nama)).toEqual(["Dompu", "Trenggalek"]);
  });
});

describe("N25-3 · geocodeNewsArticle (D-3 dibalik)", () => {
  it("seluruh 47 butir kejadian: kabupaten/kota yang benar pada kabupatenNames dan provinsi yang benar", () => {
    const wrong = POSITIVES.filter((item) => {
      const g = geo(item);
      return !g || !g.kabupatenNames.some((n) => strip(n) === strip(item.regionExpected?.kabupaten ?? "")) || g.provinceName !== item.regionExpected?.provinsi;
    }).map((i) => i.id);
    expect(wrong).toEqual([]);
  });

  it("presisi jujur: hasil bernama kabupaten berpresisi 'kabupaten' dengan koordinat titik pusat kabupaten dari gazetteer; tidak ada label 'kabupaten' berisi nama provinsi", () => {
    const provinces = new Set(INDONESIA_38_PROVINCES.map((p) => p.toLowerCase()));
    for (const item of POSITIVES) {
      const g = geo(item);
      expect(g, item.id).not.toBeNull();
      if (!g) continue;
      const allProvinceNames = g.kabupatenNames.every((n) => provinces.has(n.toLowerCase()));
      expect(g.geoPrecision === "kabupaten" || g.geoPrecision === "kalurahan" ? !allProvinceNames : true, `${item.id} ${g.geoPrecision}`).toBe(true);
      const regency = REGENCY_GAZETTEER.regencies.find((r) => g.kabupatenCodes.includes(r.kode.replace(".", "")));
      expect(regency, item.id).toBeDefined();
      expect(g.coordinates).toEqual([regency?.lng, regency?.lat]);
      expect(g.kabupatenCodes).toEqual([regency?.kode.replace(".", "")]);
    }
  });

  it("kecamatan/kelurahan/desa yang disebut dan ada di data wilayah masuk kalurahanNames (Cipete Utara, Watulimo, Gemaharjo, Madapangga)", () => {
    const official = new Set(["Cipete Utara", "Watulimo", "Gemaharjo", "Madapangga"]);
    const missing: string[] = [];
    for (const item of POSITIVES) {
      for (const name of item.kelurahanExpected ?? []) {
        if (!official.has(name)) continue;
        if (!geo(item)?.kalurahanNames.includes(name)) missing.push(`${item.id}:${name}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("nama tempat yang TIDAK ada pada data resmi (mis. 'Cipayeun') tidak dikarang menjadi kelurahan: hanya localMention bila terlihat jelas", () => {
    const k015 = POSITIVES.find((i) => i.id === "K015") as Item;
    const g = geo(k015);
    expect(g?.localMention).toBe("Cipayeun");
    expect(g?.kalurahanNames).not.toContain("Cipayeun");
  });

  it("pola berlabel didukung: 'RT 05/RW 03', 'Kel. X', 'Kec. Y', 'Desa Z', 'Dusun W'", () => {
    const g = geocodeNewsArticle(
      "Banjir Jakarta Selatan Rendam RT 05/RW 03 Kel. Cipete Utara, Kec. Kebayoran Baru",
      "Warga Dusun Kojur Desa Gemaharjo tidak terdampak.",
      "Media Uji"
    );
    expect(g?.rtRw).toBe("RT 05/RW 03");
    expect(g?.kalurahanNames).toContain("Cipete Utara");
    expect(g?.kalurahanNames).toContain("Kebayoran Baru");
    const d = geocodeNewsArticle("Longsor Timbun Dusun Kojur, Desa Gemaharjo, Kecamatan Watulimo, Kabupaten Trenggalek", "", "Media Uji");
    expect(d?.kalurahanNames).toEqual(expect.arrayContaining(["Gemaharjo", "Watulimo"]));
    expect(d?.kabupatenNames).toEqual(["Trenggalek"]);
  });

  it("Kota Bima ≠ Kabupaten Bima ≠ Dompu (satu provinsi, kode berbeda)", () => {
    const kota = geocodeNewsArticle("Banjir Terjang Delapan Kelurahan di Kota Bima, Ribuan Jiwa Terdampak", "", "Media Uji");
    const kab = geocodeNewsArticle("Banjir Rendam Empat Desa di Kecamatan Madapangga Bima", "", "Media Uji");
    const dompu = geocodeNewsArticle("Banjir Rendam 115 Rumah di Dompu NTB", "", "Media Uji");
    expect(kota?.kabupatenNames).toEqual(["Kota Bima"]);
    expect(kab?.kabupatenNames).toEqual(["Bima"]);
    expect(dompu?.kabupatenNames).toEqual(["Dompu"]);
    expect(new Set([kota?.kabupatenCodes[0], kab?.kabupatenCodes[0], dompu?.kabupatenCodes[0]]).size).toBe(3);
  });

  it("hanya provinsi yang disebut -> presisi 'provinsi' (bukan 'kabupaten' berisi nama provinsi) dan koordinat tetap titik gazetteer dasar", () => {
    const base = geocodeCleanNewsText("Banjir Rendam Permukiman di Jakarta", "", "Media Uji");
    const refined = geocodeNewsArticle("Banjir Rendam Permukiman di Jakarta", "", "Media Uji");
    expect(base?.geoPrecision).toBe("kabupaten"); // bukti kekeliruan lama pada geocoder dasar
    expect(refined?.geoPrecision).toBe("provinsi");
    expect(refined?.coordinates).toEqual(base?.coordinates);
    expect(refined?.provinceName).toBe("DKI Jakarta");
  });

  it("kabupaten di luar gazetteer dasar kini dikenali (tanpa entri manual): tidak ada provinsi lain yang tersalah", () => {
    const g = geocodeNewsArticle("Banjir Bandang Terjang Kabupaten Kapuas Hulu, Warga Mengungsi", "", "Media Uji");
    expect(g?.provinceName).toBe("Kalimantan Barat");
    expect(g?.kabupatenNames).toEqual(["Kapuas Hulu"]);
    expect(g?.geoPrecision).toBe("kabupaten");
  });

  it("wilayah DIY dan berita luar negeri tidak berubah dibanding geocoder dasar", () => {
    const diy = geocodeNewsArticle("Banjir Rendam Rumah di Bantul, Warga Mengungsi", "", "Media Uji");
    expect(diy).toEqual(geocodeCleanNewsText("Banjir Rendam Rumah di Bantul, Warga Mengungsi", "", "Media Uji"));
    expect(geocodeNewsArticle("Banjir Rendam Kota di Bangkok Thailand", "", "Media Uji")).toBeNull();
    expect(geocodeNewsArticle("Pemerintah Umumkan Rencana Anggaran", "", "Media Uji")).toBeNull();
  });

  it("deterministik (dua panggilan identik)", () => {
    const item = POSITIVES[20];
    expect(geo(item)).toEqual(geo(item));
  });
});
