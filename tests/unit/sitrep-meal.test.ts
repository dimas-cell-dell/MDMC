import { inflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  createDb,
  ensureSchema,
  resetGlobalDbForTests,
  type DbConnection,
} from "@/db";
import { seedDatabase } from "@/db/seed";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { getWorldOperationalFacts } from "@/lib/world/facts";
import {
  ASSESSMENT_SECTIONS_ORDER,
  getAssessmentsSnapshot,
  getFieldReportsSnapshot,
  submitAssessment,
  submitFieldReport,
  verifyFieldReport,
} from "@/lib/engines/assessment";
import {
  SITREP_SECTION_KEYS,
  SITREP_WA_MAX_CHARS,
  approveSitrep,
  closeDailyMeetingAndDraftSitrep,
  generateSitrepDraft,
  getSitrepSnapshot,
} from "@/lib/engines/sitrep";
import {
  FIKIH_QUOTE_REF,
  getMealAndHoaxSnapshot,
  publishHoaxClarification,
  submitMealFeedback,
  updateMealFeedbackStatus,
} from "@/lib/engines/meal";
import { DOC_WATERMARK, exportDraftDocument } from "@/lib/docs/generator";
import { GET as fieldGet, POST as fieldPost } from "@/app/api/v1/field/route";
import { POST as fieldVerifyPost } from "@/app/api/v1/field/[id]/verify/route";
import { GET as asesmenGet, POST as asesmenPost } from "@/app/api/v1/asesmen/route";
import { GET as sitrepGet, POST as sitrepPost } from "@/app/api/v1/sitrep/route";
import { POST as sitrepApprovePost } from "@/app/api/v1/sitrep/[id]/approve/route";
import { GET as mealGet, POST as mealPost } from "@/app/api/v1/meal/route";
import { POST as hoaxClarifyPost } from "@/app/api/v1/meal/hoax/[id]/clarify/route";
import { GET as docsExportGet } from "@/app/api/v1/docs/export/route";

function extractDocxXmlText(zipBytes: Uint8Array): string {
  const buf = Buffer.from(zipBytes);
  const chunks: string[] = [];
  let offset = 0;

  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const compressionMethod = buf.readUInt16LE(offset + 8);
    const compressedSize = buf.readUInt32LE(offset + 18);
    const fileNameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const fileName = buf.toString("utf8", nameStart, nameStart + fileNameLen);
    const dataStart = nameStart + fileNameLen + extraLen;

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
        // Lewati entri XML dengan data descriptor
      }
    }

    if (dataEnd <= offset) break;
    offset = dataEnd;
  }

  return chunks.join("\n");
}

describe("S-09 Asesmen I–X (/asesmen & /field), SITREP A–L & WA (<= 1.500), Hoaks, & MEAL (/meal + FIKIH)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "19:00");
  });

  afterAll(() => {
    conn.client.close();
  });

  it("SITREP menghasilkan format lengkap 12 bagian A–L, versi WA <= 1.500 karakter, dan angka 100% sama dengan facts.ts", async () => {
    const facts = await getWorldOperationalFacts(conn.db);
    expect(facts.combinedImpact).not.toBeNull();

    const sitrep = await generateSitrepDraft(conn.db);

    // Pastikan seluruh 12 bagian A..L lengkap dan berisi narasi non-kosong
    expect(SITREP_SECTION_KEYS).toHaveLength(12);
    expect(sitrep.sections.map((s) => s.code)).toEqual([...SITREP_SECTION_KEYS]);
    for (const sec of sitrep.sections) {
      expect(sec.title.length).toBeGreaterThan(4);
      expect(sec.body.trim().length).toBeGreaterThan(20);
      expect(sec.body).not.toContain("NaN");
      expect(sec.body).not.toContain("undefined");
    }

    // Pastikan WA <= 1.500 karakter & berisi angka kunci identik
    expect(SITREP_WA_MAX_CHARS).toBe(1500);
    expect(sitrep.waCharCount).toBe(sitrep.waText.length);
    expect(sitrep.waText.length).toBeLessThanOrEqual(1500);
    expect(sitrep.waText).toContain("SIMULASI");
    expect(sitrep.waText).toContain("Internal MDMC (usulan)");
    expect(sitrep.waText).not.toContain("NaN");
    expect(sitrep.waText).not.toContain("undefined");

    // Verifikasi Satu Dunia Satu Angka: angka SITREP === angka facts.ts
    const combined = facts.combinedImpact!;
    expect(sitrep.metrics.totalKalurahan).toBe(combined.kalurahanCount);
    expect(sitrep.metrics.totalAffected).toBe(combined.affectedPeople);
    expect(sitrep.metrics.totalDisplaced).toBe(combined.displacedPeople);
    expect(sitrep.metrics.totalInjured).toBe(combined.injuredPeople);
    expect(sitrep.metrics.activeResponseClass).toBe(facts.activeResponseClass);
    expect(sitrep.metrics.fingerprint).toBe(facts.fingerprint);

    const sectionC = sitrep.sections.find((s) => s.code === "C")!;
    expect(sectionC.body).toContain(combined.affectedPeople.toLocaleString("id-ID"));
    expect(sectionC.body).toContain(combined.displacedPeople.toLocaleString("id-ID"));
    expect(sitrep.waText).toContain(combined.affectedPeople.toLocaleString("id-ID"));
    expect(sitrep.waText).toContain(combined.displacedPeople.toLocaleString("id-ID"));

    // Pastikan bagian G (relawan per pos) dan H (penerima manfaat per SPM) terisi
    const sectionG = sitrep.sections.find((s) => s.code === "G")!;
    const sectionH = sitrep.sections.find((s) => s.code === "H")!;
    expect(sectionG.body.toLowerCase()).toContain("relawan");
    expect(sectionH.body.toLowerCase()).toContain("spm");
    expect(sectionH.body).toContain("Sphere 2018");

    // Ekspor SITREP DOCX & PDF berwatermark DRAF · SIMULASI
    const sitrepDocx = await exportDraftDocument(conn.db, {
      docKind: "sitrep",
      format: "docx",
    });
    expect(sitrepDocx.watermark).toBe(DOC_WATERMARK);
    const docxText = extractDocxXmlText(sitrepDocx.buffer);
    expect(docxText).toContain(DOC_WATERMARK);
    expect(docxText).toContain(combined.affectedPeople.toLocaleString("id-ID"));

    const sitrepPdf = await exportDraftDocument(conn.db, {
      docKind: "sitrep",
      format: "pdf",
    });
    expect(sitrepPdf.watermark).toBe(DOC_WATERMARK);
    expect(Buffer.from(sitrepPdf.buffer.subarray(0, 5)).toString("ascii")).toBe("%PDF-");
  });

  it("Persetujuan SITREP menegakkan RBAC sitrep:approve dan memicu Lapor Naik hingga PWM & MDMC PP", async () => {
    const draftRes = await closeDailyMeetingAndDraftSitrep(conn.db, {
      actorRole: "ketua_mdmc_diy",
    });
    expect(draftRes.ok).toBe(true);
    if (!draftRes.ok) return;

    // Relawan tidak boleh mengesahkan SITREP (HTTP 403)
    const denied = await approveSitrep(conn.db, {
      sitrepId: draftRes.sitrep.id,
      actorRole: "relawan_sleman",
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.httpStatus).toBe(403);
    }

    // Ketua PWM DIY mengesahkan SITREP -> status disahkan + Lapor Naik sampai Pusat
    const approved = await approveSitrep(conn.db, {
      sitrepId: draftRes.sitrep.id,
      actorRole: "pimpinan_pwm",
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    expect(approved.sitrep.status).toBe("disahkan");
    expect(approved.sitrep.reportUpId).toBeTruthy();
    expect(approved.reportUp?.reachedPusat).toBe(true);
  });

  it("Formulir Laporan Lapangan (/field) mendukung sinkronisasi idempoten luring & verifikasi berjenjang", async () => {
    const beforeSnap = await getFieldReportsSnapshot(conn.db);
    expect(beforeSnap.items.some((r) => r.kalurahan === "Glagaharjo")).toBe(true);

    const created = await submitFieldReport(conn.db, {
      clientTempId: "offline-field-001",
      kalurahan: "Kepuharjo",
      kapanewon: "Cangkringan",
      kabupaten: "Sleman",
      hazardType: "lahar_dingin",
      reporterName: "Budi Santoso (Fiktif)",
      reporterUnit: "PRM Kepuharjo",
      summary: "Tanggul alur Kali Gendol tergerus 40 meter (uji luring)",
      severity: "tinggi",
      actorRole: "relawan_sleman",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.report.status).toBe("menunggu_verifikasi");

    // Sinkronisasi ulang clientTempId sama -> idempoten (tidak menggandakan baris)
    const dupSync = await submitFieldReport(conn.db, {
      clientTempId: "offline-field-001",
      kalurahan: "Kepuharjo",
      kapanewon: "Cangkringan",
      kabupaten: "Sleman",
      hazardType: "lahar_dingin",
      reporterName: "Budi Santoso (Fiktif)",
      reporterUnit: "PRM Kepuharjo",
      summary: "Tanggul alur Kali Gendol tergerus 40 meter (uji luring)",
      severity: "tinggi",
      actorRole: "relawan_sleman",
    });
    expect(dupSync.ok).toBe(true);
    if (dupSync.ok) {
      expect(dupSync.report.id).toBe(created.report.id);
    }

    // Relawan biasa ditolak saat mencoba verifikasi sendiri (HTTP 403)
    const selfVerify = await verifyFieldReport(conn.db, {
      reportId: created.report.id,
      actorRole: "relawan_sleman",
    });
    expect(selfVerify.ok).toBe(false);
    if (!selfVerify.ok) {
      expect(selfVerify.httpStatus).toBe(403);
    }

    // Koordinator Lapangan Sleman memverifikasi laporan -> terverifikasi
    const verified = await verifyFieldReport(conn.db, {
      reportId: created.report.id,
      actorRole: "koordinator_sleman",
    });
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.report.status).toBe("terverifikasi");
      expect(verified.report.verifiedByRole).toBe("koordinator_sleman");
    }
  });

  it("Formulir Asesmen I–X (/asesmen) menyimpan 10 bagian lengkap (termasuk VIII AUM) & otomatis Lapor Naik PDM -> PWM -> PP", async () => {
    expect(ASSESSMENT_SECTIONS_ORDER).toEqual([
      "I",
      "II",
      "III",
      "IV",
      "V",
      "VI",
      "VII",
      "VIII",
      "IX",
      "X",
    ]);

    const snap = await getAssessmentsSnapshot(conn.db);
    expect(snap.items.length).toBeGreaterThanOrEqual(1);
    expect(snap.items[0]?.sections.VIII.aumImpacts.length).toBeGreaterThan(0);

    const submitted = await submitAssessment(conn.db, {
      clientTempId: "offline-asesmen-001",
      kabupaten: "Bantul",
      originUnitId: "mdmc_pdm_bantul",
      hazardType: "banjir",
      windowHours: "3-12 jam",
      actorRole: "operator_bantul",
      sections: {
        I: {
          kejadianTitle: "Banjir Luapan Kali Opak & Oyo Bantul (SIMULASI)",
          waktuKejadian: "2026-12-07T13:00:00+07:00",
          jenisBencana: "banjir",
          kabupaten: "Bantul",
          statusResmiPemerintah: "",
        },
        II: {
          affectedAreas: [
            { kalurahan: "Srihardono", kapanewon: "Pundong", aksesJalan: "tergenang_60cm" },
            { kalurahan: "Imogiri", kapanewon: "Imogiri", aksesJalan: "terbatas_perahu" },
          ],
        },
        III: {
          lakiLaki: 480,
          perempuan: 515,
          anakBalita: 295,
          lansia: 132,
          ibuHamilMenyusui: 41,
          disabilitas: 24,
          mengungsi: 995,
          lukaRingan: 12,
          lukaBerat: 3,
          meninggal: 0,
          hilang: 0,
        },
        IV: {
          jembatanRusak: 1,
          jalanPutusKm: 2.4,
          listrikPadam: true,
          airBersihTerganggu: true,
          sinyalSeluler: "terganggu",
        },
        V: {
          evacuationSites: [
            {
              namaTitik: "SD Muhammadiyah Pundong (SIMULASI)",
              jiwa: 420,
              kapasitas: 500,
              airDanJamban: "perlu_tambah_tandon",
            },
          ],
        },
        VI: {
          pangan: "2.985 porsi/hari & paket makanan balita",
          kesehatan: "Tim medis RS PKU Bantul + obat penyakit kulit/ISPA",
          hunian: "Tenda keluarga & matras untuk 995 pengungsi",
          airSanitasi: "14.925 L/hari air bersih & 50 jamban darurat",
        },
        VII: {
          pasarTerganggu: true,
          puskesmasBeroperasi: true,
          sekolahUmumLibur: 6,
          catatanEkonomi: "Lahan pertanian bantaran Opak terendam",
        },
        VIII: {
          aumImpacts: [
            {
              namaAum: "SD Muhammadiyah Pundong",
              kategori: "sekolah",
              kondisi: "aman_layak_posyan",
              wargaMuhammadiyahTerdampak: 185,
            },
            {
              namaAum: "RS PKU Muhammadiyah Bantul",
              kategori: "kesehatan",
              kondisi: "aman_siaga_rujukan",
              wargaMuhammadiyahTerdampak: 0,
            },
          ],
        },
        IX: {
          relawanLokalAktif: 62,
          logistikAwalTersedia: "200 paket sembako & 2 perahu karet",
          pdmHasMdmc: true,
        },
        X: {
          rekomendasiTindakLanjut:
            "Aktifkan Posyan Pundong & Imogiri, eskalasi koordinasi ke Poskorwil DIY",
          usulanSkala: "Kelas B (Wilayah DIY)",
        },
      },
    });

    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    expect(submitted.assessment.reportUpId).toBeTruthy();
    expect(submitted.reportUp?.reachedPusat).toBe(true);
    expect(submitted.assessment.sections.VIII.aumImpacts).toHaveLength(2);
  });

  it("Panel Hoaks & MEAL (/meal) memasukkan umpan balik warga ke antrean, menautkan kutipan FIKIH, & menerbitkan klarifikasi hoaks", async () => {
    const snap = await getMealAndHoaxSnapshot(conn.db);
    expect(snap.fikihCitation.refId).toBe(FIKIH_QUOTE_REF);
    expect(snap.fikihCitation.quoteText.toLowerCase()).toContain("martabat penyintas");
    expect(snap.hoaxItems.length).toBeGreaterThanOrEqual(1);
    expect(snap.feedbackQueue.length).toBeGreaterThanOrEqual(1);

    // Terbitkan klarifikasi untuk hoaks 10:40 ("Merapi erupsi besar")
    const merapiHoax = snap.hoaxItems[0]!;
    const clarified = await publishHoaxClarification(conn.db, {
      hoaxId: merapiHoax.id,
      clarificationText:
        "KLARIFIKASI RESMI POSKOR (SIMULASI): Tidak terjadi erupsi besar Merapi. Aktivitas saat ini berupa banjir lahar dingin di Kali Gendol & Boyong.",
      actorRole: "operator_sleman",
    });
    expect(clarified.ok).toBe(true);
    if (clarified.ok) {
      expect(clarified.hoax.factStatus).toBe("KLARIFIKASI_TERBIT");
      expect(clarified.hoax.publishedClarification).toContain("KLARIFIKASI RESMI POSKOR");
    }

    // Kirim umpan balik warga baru -> masuk antrean dengan rujukan FIKIH-RENTAN
    const fb = await submitMealFeedback(conn.db, {
      posyanName: "Posyan SD Muhammadiyah Pundong",
      kabupaten: "Bantul",
      category: "keluhan",
      reporterLabel: "Warga Pengungsi Fiktif #14",
      topic: "Jalur akses toilet ramah lansia dan ibu hamil",
      detail: "Mohon penerangan tambahan dan pegangan jalan menuju jamban darurat bagi lansia.",
      vulnerableGroups: ["lansia", "ibu_hamil_menyusui"],
      needsAdjustment: "Tambah 2 unit jamban aksesibel lansia & lampu darurat",
      actorRole: "koordinator_sleman",
    });
    expect(fb.ok).toBe(true);
    if (!fb.ok) return;
    expect(fb.feedback.status).toBe("masuk");
    expect(fb.feedback.fikihRef).toBe(FIKIH_QUOTE_REF);

    // Tindak lanjuti umpan balik oleh peran meal:manage
    const updated = await updateMealFeedbackStatus(conn.db, {
      feedbackId: fb.feedback.id,
      status: "diproses",
      responseNote: "Tim WASH & Logistik Posyan Pundong sedang memasang lampu & pegangan aksesibel.",
      actorRole: "koordinator_sleman",
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.feedback.status).toBe("diproses");
    }

    const afterSnap = await getMealAndHoaxSnapshot(conn.db);
    expect(afterSnap.feedbackQueue.some((item) => item.id === fb.feedback.id)).toBe(true);
  });

  it("API Route Handlers S-09 (/field, /asesmen, /sitrep, /meal, /docs/export?type=sitrep) berfungsi penuh & menjaga fingerprint dunia", async () => {
    const prevDbUrl = process.env.MDIS_DB_URL;
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();

    try {
      const { getReadyDb } = await import("@/db");
      const ready = await getReadyDb();
      await seedDatabase(ready.db);
      await resetWorld(ready.db, 2026);
      await advanceTo(ready.db, "19:00");

      const fpBefore = (await computeFingerprint(ready.db)).fingerprint;

      // GET /api/v1/field
      const fieldRes = await fieldGet();
      expect(fieldRes.status).toBe(200);
      const fieldBody = (await fieldRes.json()) as { ok: boolean; items: unknown[] };
      expect(fieldBody.ok).toBe(true);
      expect(fieldBody.items.length).toBeGreaterThanOrEqual(1);

      // POST /api/v1/field + POST /verify
      const fieldCreateRes = await fieldPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/field", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "relawan_sleman",
          },
          body: JSON.stringify({
            kalurahan: "Umbulharjo",
            kapanewon: "Cangkringan",
            kabupaten: "Sleman",
            hazardType: "lahar_dingin",
            reporterName: "Agus Wibowo (Fiktif)",
            reporterUnit: "PRM Umbulharjo",
            summary: "Air sungai keruh pekat membawa batu pasir di jembatan barat",
            severity: "tinggi",
          }),
        })
      );
      expect(fieldCreateRes.status).toBe(201);
      const createdField = (await fieldCreateRes.json()) as {
        ok: boolean;
        report: { id: string };
      };

      const verifyRes = await fieldVerifyPost(
        new NextRequest(
          `http://127.0.0.1:3000/api/v1/field/${createdField.report.id}/verify`,
          {
            method: "POST",
            headers: { "x-mdis-role": "koordinator_sleman" },
          }
        ),
        { params: Promise.resolve({ id: createdField.report.id }) }
      );
      expect(verifyRes.status).toBe(200);

      // GET /api/v1/asesmen
      const asesmenRes = await asesmenGet();
      expect(asesmenRes.status).toBe(200);
      const asesmenBody = (await asesmenRes.json()) as { ok: boolean; items: unknown[] };
      expect(asesmenBody.ok).toBe(true);
      expect(asesmenBody.items.length).toBeGreaterThanOrEqual(1);

      // GET /api/v1/sitrep & POST draft + approve
      const sitrepRes = await sitrepGet();
      expect(sitrepRes.status).toBe(200);
      const sitrepBody = (await sitrepRes.json()) as {
        ok: boolean;
        preview: { sections: Array<{ code: string }>; waText: string };
      };
      expect(sitrepBody.ok).toBe(true);
      expect(sitrepBody.preview.sections).toHaveLength(12);
      expect(sitrepBody.preview.waText.length).toBeLessThanOrEqual(1500);

      const sitrepCreateRes = await sitrepPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/sitrep", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "ketua_mdmc_diy",
          },
          body: JSON.stringify({ sitrepNumber: 1 }),
        })
      );
      expect(sitrepCreateRes.status).toBe(201);
      const sitrepCreated = (await sitrepCreateRes.json()) as {
        ok: boolean;
        sitrep: { id: string };
      };

      const sitrepApproveRes = await sitrepApprovePost(
        new NextRequest(
          `http://127.0.0.1:3000/api/v1/sitrep/${sitrepCreated.sitrep.id}/approve`,
          {
            method: "POST",
            headers: { "x-mdis-role": "pimpinan_pwm" },
          }
        ),
        { params: Promise.resolve({ id: sitrepCreated.sitrep.id }) }
      );
      expect(sitrepApproveRes.status).toBe(200);

      // GET /api/v1/docs/export?type=sitrep&format=docx
      const exportRes = await docsExportGet(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/docs/export?type=sitrep&format=docx"
        )
      );
      expect(exportRes.status).toBe(200);
      expect(exportRes.headers.get("x-mdis-watermark")).toBe(DOC_WATERMARK);

      // GET/POST /api/v1/meal & clarify hoax
      const mealRes = await mealGet();
      expect(mealRes.status).toBe(200);
      const mealBody = (await mealRes.json()) as {
        ok: boolean;
        hoaxItems: Array<{ id: string }>;
        fikihCitation: { refId: string };
      };
      expect(mealBody.ok).toBe(true);
      expect(mealBody.fikihCitation.refId).toBe(FIKIH_QUOTE_REF);

      const fbPostRes = await mealPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/meal", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "koordinator_sleman",
          },
          body: JSON.stringify({
            posyanName: "Posyan SD Muhammadiyah Cangkringan",
            kabupaten: "Sleman",
            category: "saran",
            reporterLabel: "Warga Fiktif #21",
            topic: "Jadwal distribusi air bersih pagi",
            detail: "Usul pengisian tandon pukul 06:00 dan 16:00 WIB.",
            vulnerableGroups: ["anak", "lansia"],
          }),
        })
      );
      expect(fbPostRes.status).toBe(201);

      const clarifyRes = await hoaxClarifyPost(
        new NextRequest(
          `http://127.0.0.1:3000/api/v1/meal/hoax/${mealBody.hoaxItems[0]!.id}/clarify`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-mdis-role": "operator_sleman",
            },
            body: JSON.stringify({
              clarificationText:
                "KLARIFIKASI SIMULASI: Status Merapi tidak berubah erupsi besar; hanya lahar dingin koridor Gendol-Boyong.",
            }),
          }
        ),
        { params: Promise.resolve({ id: mealBody.hoaxItems[0]!.id }) }
      );
      expect(clarifyRes.status).toBe(200);

      // Fingerprint dunia WAJIB tetap identik
      const fpAfter = (await computeFingerprint(ready.db)).fingerprint;
      expect(fpAfter).toBe(fpBefore);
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
