/**
 * N23-3 - inti Laporan Warga: pembersihan metadata foto (EXIF/GPS), pengklasteran deterministik, himpunan turunan
 * Simulasi. Murni (tanpa DB).
 */
import { describe, expect, it } from "vitest";
import { clusterReports, haversineKm } from "@/lib/citizen/cluster";
import { buildSimulationCitizenReports } from "@/lib/citizen/derived";
import { sanitizePhotoDataUrl, stripJpegMetadata } from "@/lib/citizen/photo";
import { MIN_CLUSTER_DEVICES, type CitizenReportRecord } from "@/lib/citizen/types";
import { hhmmToIso } from "@/lib/time";

function jpegWithExif(): Uint8Array {
  const exif = Buffer.from("Exif\0\0GPSLatitude-7.6SECRET");
  const app1 = [0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255, ...exif];
  const com = Buffer.from("kamera-milik-pribadi");
  const comSeg = [0xff, 0xfe, (com.length + 2) >> 8, (com.length + 2) & 255, ...com];
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const dqt = [0xff, 0xdb, 0x00, 0x04, 0x00, 0x10];
  const sos = [0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x12, 0x34, 0xff, 0xd9];
  return Uint8Array.from([0xff, 0xd8, ...app0, ...app1, ...comSeg, ...dqt, ...sos]);
}

const toDataUrl = (bytes: Uint8Array) => `data:image/jpeg;base64,${Buffer.from(bytes).toString("base64")}`;

describe("N23-3 pembersihan foto", () => {
  it("membuang EXIF/GPS/komentar tetapi mempertahankan JFIF dan data citra", () => {
    const original = jpegWithExif();
    expect(Buffer.from(original).includes("GPSLatitude")).toBe(true);
    const clean = stripJpegMetadata(original) as Uint8Array;
    expect(clean).not.toBeNull();
    const text = Buffer.from(clean).toString("latin1");
    expect(text).not.toContain("Exif");
    expect(text).not.toContain("GPSLatitude");
    expect(text).not.toContain("kamera-milik-pribadi");
    expect(text).toContain("JFIF");
    expect([clean[0], clean[1]]).toEqual([0xff, 0xd8]);
    expect([clean[clean.length - 2], clean[clean.length - 1]]).toEqual([0xff, 0xd9]);
    expect(clean.length).toBeLessThan(original.length);
  });

  it("menolak berkas bukan JPEG, rusak, bukan data URL JPEG, atau terlalu besar", () => {
    expect(stripJpegMetadata(Uint8Array.from([1, 2, 3, 4, 5]))).toBeNull();
    expect(stripJpegMetadata(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0x7f, 0xff, 0x00]))).toBeNull();
    expect(sanitizePhotoDataUrl("data:image/png;base64,AAAA")).toBeNull();
    expect(sanitizePhotoDataUrl("bukan data url")).toBeNull();
    expect(sanitizePhotoDataUrl(toDataUrl(Uint8Array.from([1, 2, 3, 4, 5, 6])))).toBeNull();
    expect(sanitizePhotoDataUrl(toDataUrl(new Uint8Array(200_000).fill(0xff)))).toBeNull();
    const ok = sanitizePhotoDataUrl(toDataUrl(jpegWithExif()));
    expect(ok?.bytes).toBeGreaterThan(10);
    expect(Buffer.from(ok?.b64 ?? "", "base64").toString("latin1")).not.toContain("GPSLatitude");
  });
});

function report(id: string, minute: number, device: string, over: Partial<CitizenReportRecord> = {}): CitizenReportRecord {
  const at = new Date(Date.UTC(2026, 11, 7, 0, minute)).toISOString();
  return {
    id,
    clientRef: `ref-${id}`,
    hazard: "lahar_dingin",
    lat: -7.6,
    lng: 110.45,
    placeLabel: "Kali Gendol",
    kabupaten: "Sleman",
    detailText: "uji",
    inputMode: "ketik",
    photoB64: null,
    illustration: false,
    contactInfo: null,
    deviceHash: device,
    consentAt: at,
    createdAt: at,
    assignmentId: null,
    ...over,
  };
}

describe("N23-3 pengklasteran deterministik", () => {
  const trio = [report("cr_a", 0, "d1"), report("cr_b", 20, "d2", { lat: -7.601, lng: 110.452 }), report("cr_c", 50, "d3", { lat: -7.5995, lng: 110.449 })];

  it("jenis bahaya + radius + jendela waktu; ambang perangkat memicu ground check", () => {
    const clusters = clusterReports(trio);
    expect(clusters).toHaveLength(1);
    expect(clusters[0]).toMatchObject({ reportCount: 3, deviceCount: 3, triggersGroundCheck: true, hazard: "lahar_dingin", kabupaten: "Sleman" });
    expect(MIN_CLUSTER_DEVICES).toBe(3);
    expect(clusters[0].centroid?.lat).toBeCloseTo(-7.6002, 3);
  });

  it("satu perangkat berulang tidak memicu (jumlah perangkat berbeda, bukan jumlah laporan)", () => {
    const same = [report("cr_a", 0, "d1"), report("cr_b", 10, "d1"), report("cr_c", 20, "d1")];
    const [cluster] = clusterReports(same);
    expect(cluster).toMatchObject({ reportCount: 3, deviceCount: 1, triggersGroundCheck: false });
  });

  it("jenis berbeda, terlalu jauh, atau lewat jendela waktu => tidak satu klaster", () => {
    expect(clusterReports([report("cr_a", 0, "d1"), report("cr_b", 5, "d2", { hazard: "banjir" })])).toHaveLength(0);
    expect(clusterReports([report("cr_a", 0, "d1"), report("cr_b", 5, "d2", { lat: -7.7, lng: 110.45 })])).toHaveLength(0);
    expect(clusterReports([report("cr_a", 0, "d1"), report("cr_b", 400, "d2")])).toHaveLength(0);
    expect(haversineKm(-7.6, 110.45, -7.7, 110.45)).toBeGreaterThan(10);
  });

  it("tanpa koordinat: label tempat ternormalisasi yang sama", () => {
    const a = report("cr_a", 0, "d1", { lat: null, lng: null, placeLabel: "Dusun  Kalitengah" });
    const b = report("cr_b", 5, "d2", { lat: null, lng: null, placeLabel: "dusun kalitengah!" });
    const c = report("cr_c", 6, "d3", { lat: null, lng: null, placeLabel: "dusun lain" });
    expect(clusterReports([a, b, c])).toHaveLength(1);
  });

  it("urutan masukan tidak memengaruhi hasil dan id klaster stabil saat anggota bertambah", () => {
    const forward = clusterReports(trio);
    const reversed = clusterReports([...trio].reverse());
    expect(reversed).toEqual(forward);
    const two = clusterReports(trio.slice(0, 2));
    expect(two[0].id).toBe(forward[0].id);
  });

  it("keanggotaan transitif (rantai A-B-C walau A-C berjauhan)", () => {
    const a = report("cr_a", 0, "d1", { lat: -7.6, lng: 110.45 });
    const b = report("cr_b", 30, "d2", { lat: -7.6, lng: 110.462 });
    const c = report("cr_c", 60, "d3", { lat: -7.6, lng: 110.474 });
    expect(haversineKm(-7.6, 110.45, -7.6, 110.474)).toBeGreaterThan(1.5);
    expect(clusterReports([a, b, c])[0].reportCount).toBe(3);
  });
});

describe("N23-3 himpunan turunan Simulasi", () => {
  it("bergantung hanya pada jam dunia; sama => identik; belum jamnya => belum muncul", () => {
    expect(buildSimulationCitizenReports(hhmmToIso("07:00"))).toHaveLength(0);
    const at0800 = buildSimulationCitizenReports(hhmmToIso("08:00"));
    expect(at0800.map((r) => r.id)).toEqual(["cr_sim_a1", "cr_sim_a2", "cr_sim_a3"]);
    expect(buildSimulationCitizenReports(hhmmToIso("08:00"))).toEqual(at0800);
    const full = buildSimulationCitizenReports(hhmmToIso("22:00"));
    expect(full).toHaveLength(5);
    expect(full.every((r) => r.contactInfo === null && r.photoB64 === null)).toBe(true);
    const clusters = clusterReports(full);
    expect(clusters).toHaveLength(1);
    expect(clusters[0]).toMatchObject({ deviceCount: 3, triggersGroundCheck: true });
  });
});
