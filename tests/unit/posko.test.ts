import { inflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import * as turf from "@turf/turf";
import {
  createDb,
  ensureSchema,
  resetGlobalDbForTests,
  type DbConnection,
} from "@/db";
import { aumAssets } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import {
  POSYAN_MAX_KALURAHAN,
  computePsychosocialTeamSize,
  evaluatePointHazardSafety,
  getActiveHazardPolygons,
  getPoskoSnapshot,
  openPoskor,
  openPosyan,
  selectSafePoskorAsset,
  updateVolunteerStatus,
} from "@/lib/engines/posko";
import {
  DOC_WATERMARK,
  exportDraftDocument,
} from "@/lib/docs/generator";
import { GET as poskoGet } from "@/app/api/v1/posko/route";
import { POST as poskorPost } from "@/app/api/v1/posko/poskor/route";
import { POST as posyanPost } from "@/app/api/v1/posko/posyan/route";
import { POST as relawanStatusPost } from "@/app/api/v1/posko/relawan/[id]/status/route";
import { GET as docsExportGet } from "@/app/api/v1/docs/export/route";

/**
 * Pembaca ringan berkas XML di dalam kontainer ZIP DOCX (tanpa pustaka tambahan)
 * untuk memverifikasi teks watermark 'DRAF · SIMULASI' benar-benar tertulis di dalam DOCX.
 */
function extractDocxXmlText(zipBytes: Uint8Array): string {
  const buf = Buffer.from(zipBytes);
  const chunks: string[] = [];
  let offset = 0;

  while (offset + 30 <= buf.length) {
    // Local file header signature: 0x04034b50 ("PK\x03\x04")
    if (buf.readUInt32LE(offset) !== 0x04034b50) {
      break;
    }
    const compressionMethod = buf.readUInt16LE(offset + 8);
    const compressedSize = buf.readUInt32LE(offset + 18);
    const fileNameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const fileName = buf.toString("utf8", nameStart, nameStart + fileNameLen);
    const dataStart = nameStart + fileNameLen + extraLen;

    // Jika data descriptor flag (bit 3) aktif dan compressedSize == 0, cari signature berikutnya
    let dataEnd = dataStart + compressedSize;
    if (compressedSize === 0 && (buf.readUInt16LE(offset + 6) & 0x08) !== 0) {
      const nextSig = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), dataStart);
      const centralSig = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), dataStart);
      dataEnd = nextSig !== -1 ? nextSig : centralSig !== -1 ? centralSig : buf.length;
    }

    if (fileName.endsWith(".xml")) {
      const rawSlice = buf.subarray(dataStart, dataEnd);
      try {
        if (compressionMethod === 0) {
          chunks.push(rawSlice.toString("utf8"));
        } else if (compressionMethod === 8) {
          chunks.push(inflateRawSync(rawSlice).toString("utf8"));
        }
      } catch {
        // Lewati entri XML yang memakai data descriptor kompleks
      }
    }

    if (dataEnd <= offset) break;
    offset = dataEnd;
  }

  return chunks.join("\n");
}

describe("S-08 Poskor/Posyan (/posko), 3 Syarat Relawan, & Generator Dokumen Draf DOCX/PDF", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "13:20");
  });

  afterAll(() => {
    conn.client.close();
  });

  it("Posyan yang melayani > 2 kalurahan WAJIB ditolak HTTP 422 (PDB2019 hlm. 31) & tim psikososial terjaga 8–20", async () => {
    expect(POSYAN_MAX_KALURAHAN).toBe(2);
    expect(computePsychosocialTeamSize(50)).toBe(8);
    expect(computePsychosocialTeamSize(500)).toBe(10);
    expect(computePsychosocialTeamSize(2000)).toBe(20);

    // 3 kalurahan -> WAJIB tolak HTTP 422
    const tooManyKal = await openPosyan(conn.db, {
      name: "Posyan Uji 3 Kalurahan",
      assetId: "aum_sd_cangkringan",
      servedKalurahan: ["Glagaharjo", "Kepuharjo", "Umbulharjo"],
      childrenCount: 240,
      actorRole: "operator_sleman",
    });
    expect(tooManyKal.ok).toBe(false);
    if (!tooManyKal.ok) {
      expect(tooManyKal.httpStatus).toBe(422);
      expect(tooManyKal.code).toBe("POSYAN_MAX_KALURAHAN_EXCEEDED");
      expect(tooManyKal.error).toContain("2 kalurahan");
    }

    // Tim psikososial manual di luar 8-20 -> tolak HTTP 422
    const invalidPsych = await openPosyan(conn.db, {
      name: "Posyan Uji Psikososial Terlalu Kecil",
      assetId: "aum_sd_cangkringan",
      servedKalurahan: ["Glagaharjo", "Kepuharjo"],
      psychosocialTeamSize: 5,
      actorRole: "operator_sleman",
    });
    expect(invalidPsych.ok).toBe(false);
    if (!invalidPsych.ok) {
      expect(invalidPsych.httpStatus).toBe(422);
      expect(invalidPsych.code).toBe("PSYCHOSOCIAL_TEAM_OUT_OF_RANGE");
    }

    // 2 kalurahan valid + lokasi AUM aman -> HTTP 201
    const validPosyan = await openPosyan(conn.db, {
      name: "Posyan SD Muhammadiyah Cangkringan (Uji)",
      assetId: "aum_sd_cangkringan",
      servedKalurahan: ["Glagaharjo", "Kepuharjo"],
      childrenCount: 450,
      actorRole: "operator_sleman",
    });
    expect(validPosyan.ok).toBe(true);
    if (validPosyan.ok) {
      expect(validPosyan.httpStatus).toBe(201);
      expect(validPosyan.post.servedKalurahan).toEqual(["Glagaharjo", "Kepuharjo"]);
      expect(validPosyan.post.psychosocialTeamSize).toBe(9);
      expect(validPosyan.post.safeFromHazard).toBe(true);
      expect(validPosyan.post.structure.length).toBeGreaterThanOrEqual(5);
    }
  });

  it("lokasi Poskor otomatis dipilih dari aset AUM di luar poligon zona bahaya dan menolak lokasi di dalam zona bahaya (HTTP 422)", async () => {
    const hazards = getActiveHazardPolygons("13:20", 2026);
    expect(hazards.length).toBe(2); // lahar + banjir Opak

    const assets = await conn.db.select().from(aumAssets);
    // Tambahkan kandidat sintetis tepat di alur Kali Gendol (dalam poligon lahar) untuk membuktikan filter spasial
    const hazardPoint = { lat: -7.602, lng: 110.454 };
    const dangerEval = evaluatePointHazardSafety(
      hazardPoint.lat,
      hazardPoint.lng,
      hazards
    );
    expect(dangerEval.safeFromHazard).toBe(false);
    expect(dangerEval.insideHazards.length).toBeGreaterThanOrEqual(1);

    const withUnsafeCandidate = [
      {
        id: "aum_uji_bahaya_gendol",
        code: "AUM-TEST-DANGER",
        name: "Gedung Uji Dalam Zona Lahar Kali Gendol",
        category: "gedung_dakwah",
        orgUnitId: "pdm_sleman",
        kabupaten: "Sleman",
        kapanewon: "Cangkringan",
        kalurahan: "Glagaharjo",
        lat: hazardPoint.lat,
        lng: hazardPoint.lng,
        capacityStatus: "known",
        capacityJson: JSON.stringify({ kapasitasPoskor: 1 }),
        dataStatus: "SIMULASI",
      },
      ...assets,
    ];

    const autoPick = selectSafePoskorAsset(withUnsafeCandidate, hazards, {
      postType: "poskorda",
      preferredKabupaten: "Sleman",
    });
    expect(autoPick.selected).not.toBeNull();
    expect(autoPick.selected?.id).not.toBe("aum_uji_bahaya_gendol");

    // Verifikasi langsung memakai Turf.js bahwa aset terpilih 100% di luar seluruh poligon bahaya
    const pt = turf.point([autoPick.selected!.lng, autoPick.selected!.lat]);
    for (const h of hazards) {
      expect(turf.booleanPointInPolygon(pt, h.polygon)).toBe(false);
    }

    // Mencoba membuka Poskor pada koordinat di dalam zona bahaya -> WAJIB ditolak HTTP 422
    const rejectedHazard = await openPoskor(conn.db, {
      postType: "poskorda",
      kelas: "C",
      name: "Poskorda Uji Zona Bahaya",
      customLocation: {
        label: "Titik Uji Tepi Kali Gendol",
        kabupaten: "Sleman",
        kapanewon: "Cangkringan",
        kalurahan: "Glagaharjo",
        lat: hazardPoint.lat,
        lng: hazardPoint.lng,
      },
      actorRole: "pimpinan_pdm_sleman",
    });
    expect(rejectedHazard.ok).toBe(false);
    if (!rejectedHazard.ok) {
      expect(rejectedHazard.httpStatus).toBe(422);
      expect(rejectedHazard.code).toBe("HAZARD_ZONE_VIOLATION");
      expect(rejectedHazard.recommendedSafeAssetId).toBeTruthy();
    }

    // Membuka Poskorwil otomatis memilih AUM aman di luar zona bahaya (Gedung Dakwah PWM DIY)
    const createdPoskorwil = await openPoskor(conn.db, {
      postType: "poskorwil",
      kelas: "B",
      name: "Poskorwil MDMC PWM DIY (Uji)",
      actorRole: "pimpinan_pwm",
    });
    expect(createdPoskorwil.ok).toBe(true);
    if (createdPoskorwil.ok) {
      expect(createdPoskorwil.httpStatus).toBe(201);
      expect(createdPoskorwil.post.safeFromHazard).toBe(true);
      expect(createdPoskorwil.post.structure.length).toBeGreaterThanOrEqual(6);
    }
  });

  it("relawan baru berstatus 'bertugas' HANYA setelah 3 syarat terpenuhi (Surat Tugas + cek kesehatan + orientasi)", async () => {
    // prs_005 dari seed memiliki healthChecked: false, oriented: false, suratTugasIssued: false
    const failNone = await updateVolunteerStatus(conn.db, {
      personnelId: "prs_005",
      targetStatus: "bertugas",
      actorRole: "ketua_mdmc_diy",
    });
    expect(failNone.ok).toBe(false);
    if (!failNone.ok) {
      expect(failNone.httpStatus).toBe(422);
      expect(failNone.code).toBe("VOLUNTEER_PREREQUISITES_INCOMPLETE");
      expect(failNone.missingRequirements).toHaveLength(3);
    }

    // Penuhi hanya 2 syarat (Surat Tugas + cek kesehatan, orientasi masih false) -> tetap ditolak HTTP 422
    const partial = await updateVolunteerStatus(conn.db, {
      personnelId: "prs_005",
      issueSuratTugas: true,
      healthChecked: true,
      oriented: false,
      targetStatus: "bertugas",
      actorRole: "ketua_mdmc_diy",
    });
    expect(partial.ok).toBe(false);
    if (!partial.ok) {
      expect(partial.httpStatus).toBe(422);
      expect(partial.missingRequirements).toEqual(["Orientasi penugasan"]);
    }

    // Penuhi seluruh 3 syarat -> berhasil berubah status ke 'bertugas'
    const success = await updateVolunteerStatus(conn.db, {
      personnelId: "prs_005",
      issueSuratTugas: true,
      healthChecked: true,
      oriented: true,
      targetStatus: "bertugas",
      poskoName: "Poskorda Sleman",
      actorRole: "ketua_mdmc_diy",
    });
    expect(success.ok).toBe(true);
    if (success.ok) {
      expect(success.httpStatus).toBe(200);
      expect(success.volunteer.status).toBe("bertugas");
      expect(success.volunteer.suratTugasIssued).toBe(true);
      expect(success.volunteer.suratTugasNumber).toMatch(/^\d{3}\/TGS\/III\.0\/H\/2026$/);
      expect(success.volunteer.healthChecked).toBe(true);
      expect(success.volunteer.oriented).toBe(true);
      expect(success.volunteer.allThreeMet).toBe(true);
    }
  });

  it("generator DOCX & PDF menghasilkan SK Poskor, Surat Tugas (000/TGS/III.0/H/2026), & Rencana Operasi 36-72 jam berwatermark 'DRAF · SIMULASI'", async () => {
    expect(DOC_WATERMARK).toBe("DRAF · SIMULASI");

    for (const docKind of ["sk_poskor", "surat_tugas", "rencana_operasi"] as const) {
      const docxOut = await exportDraftDocument(conn.db, {
        docKind,
        format: "docx",
      });

      expect(docxOut.watermark).toBe("DRAF · SIMULASI");
      expect(docxOut.mimeType).toContain("wordprocessingml.document");
      expect(docxOut.buffer.byteLength).toBeGreaterThan(1500);
      // Magic bytes ZIP: PK\x03\x04
      expect(docxOut.buffer[0]).toBe(0x50);
      expect(docxOut.buffer[1]).toBe(0x4b);

      const xmlText = extractDocxXmlText(docxOut.buffer);
      expect(xmlText).toContain("DRAF · SIMULASI");
      if (docKind === "surat_tugas") {
        expect(xmlText).toMatch(/\d{3}\/TGS\/III\.0\/H\/2026/);
      }
      if (docKind === "rencana_operasi") {
        expect(xmlText).toContain("36");
        expect(xmlText).toContain("72");
      }

      const pdfOut = await exportDraftDocument(conn.db, {
        docKind,
        format: "pdf",
      });
      expect(pdfOut.watermark).toBe("DRAF · SIMULASI");
      expect(pdfOut.mimeType).toBe("application/pdf");
      expect(pdfOut.buffer.byteLength).toBeGreaterThan(1000);
      const pdfHeader = Buffer.from(pdfOut.buffer.slice(0, 5)).toString("ascii");
      expect(pdfHeader).toBe("%PDF-");
    }
  });

  it("endpoint HTTP /api/v1/posko/* dan /api/v1/docs/export berfungsi penuh & tidak merusak fingerprint dunia", async () => {
    const prevDbUrl = process.env.MDIS_DB_URL;
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();

    try {
      const { getReadyDb } = await import("@/db");
      const { db } = await getReadyDb();
      await seedDatabase(db);
      await resetWorld(db, 2026);
      await advanceTo(db, "13:20");

      const fpBefore = await computeFingerprint(db);

      // GET /api/v1/posko
      const getRes = await poskoGet(
        new NextRequest("http://127.0.0.1:3000/api/v1/posko")
      );
      expect(getRes.status).toBe(200);
      const getBody = (await getRes.json()) as {
        ok: boolean;
        poskorList: Array<{ postType: string; safeFromHazard: boolean }>;
        posyanList: Array<{ servedKalurahan: string[] }>;
        volunteers: Array<{ personnelId: string; orgType: string }>;
      };
      expect(getBody.ok).toBe(true);
      expect(getBody.poskorList.length).toBeGreaterThanOrEqual(2); // Poskorda + Poskorwil pada 13:20
      expect(getBody.posyanList.length).toBeGreaterThanOrEqual(2);
      expect(getBody.volunteers.length).toBeGreaterThanOrEqual(16);

      // POST /api/v1/posko/posyan > 2 kalurahan -> HTTP 422
      const badPosyanRes = await posyanPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/posko/posyan", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "operator_sleman",
          },
          body: JSON.stringify({
            name: "Posyan Uji Batas",
            assetId: "aum_sd_cangkringan",
            servedKalurahan: ["Glagaharjo", "Kepuharjo", "Argomulyo"],
          }),
        })
      );
      expect(badPosyanRes.status).toBe(422);

      // POST /api/v1/posko/poskor di dalam zona bahaya -> HTTP 422
      const dangerPoskorRes = await poskorPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/posko/poskor", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "pimpinan_pdm_sleman",
          },
          body: JSON.stringify({
            postType: "poskorda",
            kelas: "C",
            name: "Poskorda Dalam Bahaya",
            customLocation: {
              label: "Zona Lahar Gendol",
              kabupaten: "Sleman",
              kapanewon: "Cangkringan",
              kalurahan: "Glagaharjo",
              lat: -7.602,
              lng: 110.454,
            },
          }),
        })
      );
      expect(dangerPoskorRes.status).toBe(422);

      // POST /api/v1/posko/relawan/prs_005/status ke bertugas tanpa 3 syarat -> HTTP 422
      const badRelawanRes = await relawanStatusPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/posko/relawan/prs_005/status", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "ketua_mdmc_diy",
          },
          body: JSON.stringify({ targetStatus: "bertugas" }),
        }),
        { params: Promise.resolve({ id: "prs_005" }) }
      );
      expect(badRelawanRes.status).toBe(422);

      // GET /api/v1/docs/export?type=sk_poskor&format=docx
      const docRes = await docsExportGet(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/docs/export?type=sk_poskor&format=docx"
        )
      );
      expect(docRes.status).toBe(200);
      expect(docRes.headers.get("content-type")).toContain(
        "wordprocessingml.document"
      );
      expect(docRes.headers.get("x-mdis-watermark")).toBe("DRAF · SIMULASI");
      const docBuf = new Uint8Array(await docRes.arrayBuffer());
      expect(extractDocxXmlText(docBuf)).toContain("DRAF · SIMULASI");

      // GET /api/v1/docs/export?type=surat_tugas&format=pdf
      const pdfRes = await docsExportGet(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/docs/export?type=surat_tugas&format=pdf"
        )
      );
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers.get("content-type")).toBe("application/pdf");

      // Snapshot read & export tidak merusak fingerprint dunia
      const snapshot = await getPoskoSnapshot(db);
      expect(snapshot.poskorList.length).toBeGreaterThanOrEqual(2);
      const fpAfter = await computeFingerprint(db);
      expect(fpAfter.fingerprint).toBe(fpBefore.fingerprint);
    } finally {
      await resetGlobalDbForTests();
      if (prevDbUrl === undefined) {
        delete process.env.MDIS_DB_URL;
      } else {
        process.env.MDIS_DB_URL = prevDbUrl;
      }
    }
  });
});
