import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  createDb,
  ensureSchema,
  resetGlobalDbForTests,
  type DbConnection,
} from "@/db";
import { seedDatabase } from "@/db/seed";
import { INSTRUCTION_FORBIDDEN_MESSAGE } from "@/lib/auth/roles";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import {
  acknowledgeInstruction,
  checkInstructionEscalations,
  issueInstruction,
  sendCoordination,
  submitReportUp,
} from "@/lib/engines/lanes";
import { GET as lanesGet } from "@/app/api/v1/lanes/route";
import { POST as koordinasiPost } from "@/app/api/v1/lanes/koordinasi/route";
import { POST as instruksiPost } from "@/app/api/v1/lanes/instruksi/route";
import { POST as ackPost } from "@/app/api/v1/lanes/instructions/[id]/ack/route";
import { POST as escalationCheckPost } from "@/app/api/v1/lanes/escalations/check/route";
import { POST as reportUpPost } from "@/app/api/v1/lanes/report-up/route";

describe("S-07 Dua Jalur Komunikasi (/jalur: Koordinasi MDMC vs. Instruksi Pimpinan) & Lapor Naik", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("MDMC menerbitkan instruksi WAJIB ditolak HTTP 422 dengan pesan persis SK PP 264/2012 & Qaidah UPP Ps. 7", async () => {
    const resMdmcRole = await issueInstruction(conn.db, {
      fromUnitId: "mdmc_pwm_diy",
      toUnitId: "pdm_sleman",
      subject: "Perintah siaga darurat",
      body: "Semua unit segera membuka posko.",
      actorRole: "ketua_mdmc_diy",
    });

    expect(resMdmcRole.ok).toBe(false);
    if (!resMdmcRole.ok) {
      expect(resMdmcRole.httpStatus).toBe(422);
      expect(resMdmcRole.error).toBe(INSTRUCTION_FORBIDDEN_MESSAGE);
      expect(resMdmcRole.error).toBe(
        "Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)"
      );
    }

    // Meskipun peran pimpinan, jika mencoba menerbitkan instruksi atas nama unit MDMC tetap ditolak 422
    const resMdmcUnit = await issueInstruction(conn.db, {
      fromUnitId: "mdmc_pdm_sleman",
      toUnitId: "pcm_cangkringan",
      subject: "Perintah ke cabang",
      body: "Uji unit lembaga tidak boleh menerbitkan instruksi.",
      actorRole: "pimpinan_pdm_sleman",
    });
    expect(resMdmcUnit.ok).toBe(false);
    if (!resMdmcUnit.ok) {
      expect(resMdmcUnit.httpStatus).toBe(422);
      expect(resMdmcUnit.error).toBe(INSTRUCTION_FORBIDDEN_MESSAGE);
    }
  });

  it("PRM hanya boleh menerima instruksi dari PCM induknya, dan MDMC dilarang menghubungi PCM/PRM secara langsung", async () => {
    // 1. PWM langsung kirim instruksi ke PRM (melompati PDM & PCM) -> tolak 422
    const skipToPrm = await issueInstruction(conn.db, {
      fromUnitId: "pwm_diy",
      toUnitId: "prm_glagaharjo",
      subject: "Instruksi langsung ke ranting",
      body: "Harus ditolak karena bukan anak langsung.",
      actorRole: "pimpinan_pwm",
    });
    expect(skipToPrm.ok).toBe(false);
    if (!skipToPrm.ok) {
      expect(skipToPrm.httpStatus).toBe(422);
    }

    // 2. PDM langsung kirim instruksi ke PRM (melompati PCM) -> tolak 422
    const pdmToPrm = await issueInstruction(conn.db, {
      fromUnitId: "pdm_sleman",
      toUnitId: "prm_glagaharjo",
      subject: "Instruksi PDM langsung ke PRM",
      body: "Harus ditolak karena PRM hanya menerima dari PCM induknya.",
      actorRole: "pimpinan_pdm_sleman",
    });
    expect(pdmToPrm.ok).toBe(false);
    if (!pdmToPrm.ok) {
      expect(pdmToPrm.httpStatus).toBe(422);
    }

    // 3. PCM lain (PCM Pakem) mengirim ke PRM Glagaharjo (induknya PCM Cangkringan) -> tolak 422
    const wrongPcmToPrm = await issueInstruction(conn.db, {
      fromUnitId: "pcm_pakem",
      toUnitId: "prm_glagaharjo",
      subject: "Instruksi dari PCM bukan induk",
      body: "Harus ditolak.",
      actorRole: "pcm_cangkringan",
    });
    expect(wrongPcmToPrm.ok).toBe(false);
    if (!wrongPcmToPrm.ok) {
      expect(wrongPcmToPrm.httpStatus).toBe(422);
    }

    // 4. MDMC mengirim koordinasi langsung ke PCM atau PRM -> tolak 422
    const mdmcToPcm = await sendCoordination(conn.db, {
      fromUnitId: "mdmc_pdm_sleman",
      toUnitId: "pcm_cangkringan",
      kind: "peringatan",
      subject: "Kontak langsung ke PCM",
      body: "Harus ditolak sesuai AD/ART & SK PP 264/2012.",
      dasarPersetujuan: "Persetujuan Ketua PDM Sleman",
      actorRole: "operator_sleman",
    });
    expect(mdmcToPcm.ok).toBe(false);
    if (!mdmcToPcm.ok) {
      expect(mdmcToPcm.httpStatus).toBe(422);
    }

    const mdmcToPrm = await sendCoordination(conn.db, {
      fromUnitId: "mdmc_pwm_diy",
      toUnitId: "prm_glagaharjo",
      kind: "informasi",
      subject: "Kontak langsung ke PRM",
      body: "Harus ditolak.",
      dasarPersetujuan: "Persetujuan Ketua PWM DIY",
      actorRole: "operator_diy",
    });
    expect(mdmcToPrm.ok).toBe(false);
    if (!mdmcToPrm.ok) {
      expect(mdmcToPrm.httpStatus).toBe(422);
    }

    // 5. Jalur sah: PCM Cangkringan -> PRM Glagaharjo (induk langsung)
    const validPcmToPrm = await issueInstruction(conn.db, {
      fromUnitId: "pcm_cangkringan",
      toUnitId: "prm_glagaharjo",
      subject: "Instruksi Siaga Ranting Glagaharjo",
      body: "Siapkan masjid dan sekolah Muhammadiyah sebagai titik evakuasi sementara.",
      actorRole: "pcm_cangkringan",
    });
    expect(validPcmToPrm.ok).toBe(true);
    if (validPcmToPrm.ok) {
      expect(validPcmToPrm.instructions).toHaveLength(1);
      expect(validPcmToPrm.instructions[0]?.fromUnitId).toBe("pcm_cangkringan");
      expect(validPcmToPrm.instructions[0]?.toUnitId).toBe("prm_glagaharjo");
    }
  });

  it("Koordinasi MDMC wajib mencatat dasarPersetujuan (Qaidah UPP Ps. 7(2)) dan mendukung 4 jenis koordinasi", async () => {
    // Tanpa dasarPersetujuan -> tolak 422
    const missingBasis = await sendCoordination(conn.db, {
      fromUnitId: "mdmc_pp",
      toUnitId: "mdmc_pwm_diy",
      kind: "peringatan",
      subject: "Peringatan hujan Merapi",
      body: "Hujan lereng Merapi menuju 44 mm/jam.",
      dasarPersetujuan: "   ",
      actorRole: "operator_pusat",
    });
    expect(missingBasis.ok).toBe(false);
    if (!missingBasis.ok) {
      expect(missingBasis.httpStatus).toBe(422);
    }

    // Dengan dasarPersetujuan -> berhasil
    const validCoord = await sendCoordination(conn.db, {
      fromUnitId: "mdmc_pp",
      toUnitId: "mdmc_pwm_diy",
      kind: "peringatan",
      subject: "Koordinasi Peringatan Hujan Lereng Merapi 44 mm/jam",
      body: "Mohon MDMC PWM DIY mengusulkan instruksi siaga kepada Ketua PWM DIY.",
      dasarPersetujuan: "Sepengetahuan Pimpinan Pusat / Qaidah UPP Ps. 7(2)",
      actorRole: "operator_pusat",
    });
    expect(validCoord.ok).toBe(true);
    if (validCoord.ok) {
      expect(validCoord.coordination.dasarPersetujuan).toContain("Qaidah UPP");
      expect(validCoord.coordination.kind).toBe("peringatan");
      expect(validCoord.coordination.fromUnitId).toBe("mdmc_pp");
      expect(validCoord.coordination.toUnitId).toBe("mdmc_pwm_diy");
    }
  });

  it("Instruksi berjenjang PWM -> PDM -> PCM -> PRM memicu eskalasi otomatis bila tanda terima >= 30 menit belum dijawab", async () => {
    await resetWorld(conn.db, 2026);

    const dispatched = await issueInstruction(conn.db, {
      fromUnitId: "pwm_diy",
      toUnitId: "pdm_sleman",
      subject: "Instruksi Siaga Lereng Merapi (Berjenjang)",
      body: "Teruskan berjenjang PDM -> PCM -> PRM dengan tenggat tanda terima 30 menit.",
      actorRole: "pimpinan_pwm",
      cascadeDown: true,
      ackDeadlineMinutes: 30,
      sentAtOverrideIso: "2026-12-07T06:20:00+07:00",
    });

    expect(dispatched.ok).toBe(true);
    if (!dispatched.ok) return;

    // Pastikan seluruh kiriman ke PRM memiliki fromUnitId = PCM induknya (tidak pernah dari PWM/PDM)
    const prmRows = dispatched.instructions.filter((i) =>
      i.toUnitId.startsWith("prm_")
    );
    expect(prmRows.length).toBeGreaterThanOrEqual(3);
    for (const row of prmRows) {
      expect(row.fromUnitId.startsWith("pcm_")).toBe(true);
    }

    // PRM Glagaharjo menjawab tanda terima pada 06:35
    const glagaharjoInst = dispatched.instructions.find(
      (i) => i.toUnitId === "prm_glagaharjo"
    );
    const umbulharjoInst = dispatched.instructions.find(
      (i) => i.toUnitId === "prm_umbulharjo"
    );
    expect(glagaharjoInst).toBeDefined();
    expect(umbulharjoInst).toBeDefined();

    const acked = await acknowledgeInstruction(conn.db, {
      instructionId: glagaharjoInst!.id,
      actorRole: "prm_glagaharjo",
      ackedAtOverrideIso: "2026-12-07T06:35:00+07:00",
    });
    expect(acked.ok).toBe(true);

    // Cek pada 06:49 (29 menit < 30 menit) -> belum ada yang dieskalasi
    const check29 = await checkInstructionEscalations(
      conn.db,
      "2026-12-07T06:49:00+07:00"
    );
    expect(check29.escalated.length).toBe(0);

    // Cek pada 06:50 (tepat 30 menit >= 30 menit) -> PRM Umbulharjo dieskalasi ke PCM Cangkringan, PRM Glagaharjo tetap 'diterima'
    const check30 = await checkInstructionEscalations(
      conn.db,
      "2026-12-07T06:50:00+07:00"
    );
    const escalatedUmbul = check30.escalated.find(
      (e) => e.toUnitId === "prm_umbulharjo"
    );
    expect(escalatedUmbul).toBeDefined();
    expect(escalatedUmbul?.status).toBe("terlambat_dieskalasi");
    expect(escalatedUmbul?.escalatedToParentId).toBe("pcm_cangkringan");

    const escalatedGlagah = check30.escalated.find(
      (e) => e.toUnitId === "prm_glagaharjo"
    );
    expect(escalatedGlagah).toBeUndefined();
  });

  it("Lapor Naik (ReportUp) mengalir otomatis PDM -> PWM -> PP, dan fallback PWM aktif jika PDM tanpa unit MDMC (R-PDB-KAJICEPAT-ALT)", async () => {
    // 1. Kasus normal: PDM Sleman memiliki unit MDMC aktif
    const normalReport = await submitReportUp(conn.db, {
      reportType: "asesmen_kaji_cepat",
      originUnitId: "pdm_sleman",
      subject: "Kaji Cepat 3-12 Jam Lahar Dingin Sleman",
      summary: "5 kalurahan koridor Merapi terdampak; jembatan dusun Glagaharjo tertimbun.",
      actorRole: "operator_sleman",
    });

    expect(normalReport.ok).toBe(true);
    if (normalReport.ok) {
      expect(normalReport.reportUp.executorUnitId).toBe("mdmc_pdm_sleman");
      expect(normalReport.reportUp.fallbackTriggered).toBe(false);
      expect(normalReport.reportUp.reachedPusat).toBe(true);
      const unitIds = normalReport.reportUp.route.map((s) => s.unitId);
      expect(unitIds).toContain("mdmc_pdm_sleman");
      expect(unitIds).toContain("pdm_sleman");
      expect(unitIds).toContain("pwm_diy");
      expect(unitIds).toContain("mdmc_pp");
      expect(unitIds).toContain("pp_muhammadiyah");
    }

    // 2. Kasus fallback: pdm_uji_non_mdmc belum memiliki unit MDMC aktif -> MDMC PWM DIY mengambil alih (R-PDB-KAJICEPAT-ALT)
    const fallbackReport = await submitReportUp(conn.db, {
      reportType: "asesmen_kaji_cepat",
      originUnitId: "pdm_uji_non_mdmc",
      subject: "Kaji Cepat Longsor Perbukitan Menoreh (Fallback PWM)",
      summary: "PDM belum memiliki unit MDMC aktif sehingga MDMC PWM DIY mengambil alih kaji cepat.",
      actorRole: "operator_diy",
    });

    expect(fallbackReport.ok).toBe(true);
    if (fallbackReport.ok) {
      expect(fallbackReport.reportUp.executorUnitId).toBe("mdmc_pwm_diy");
      expect(fallbackReport.reportUp.fallbackTriggered).toBe(true);
      expect(fallbackReport.reportUp.fallbackRuleCode).toBe("R-PDB-KAJICEPAT-ALT");
      expect(fallbackReport.reportUp.reachedPusat).toBe(true);
      const unitIds = fallbackReport.reportUp.route.map((s) => s.unitId);
      expect(unitIds[0]).toBe("mdmc_pwm_diy");
      expect(unitIds).toContain("pdm_uji_non_mdmc");
      expect(unitIds).toContain("pwm_diy");
      expect(unitIds).toContain("mdmc_pp");
      expect(unitIds).toContain("pp_muhammadiyah");
    }
  });

  it("endpoint HTTP /api/v1/lanes/* menegakkan HTTP 422 MDMC instruksi, tanda terima, eskalasi >= 30 menit, lapor naik, & tidak merusak fingerprint", async () => {
    const prevDbUrl = process.env.MDIS_DB_URL;
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();

    try {
      const { getReadyDb } = await import("@/db");
      const { db } = await getReadyDb();
      await seedDatabase(db);
      await resetWorld(db, 2026);
      await advanceTo(db, "06:51");

      const fpBefore = await computeFingerprint(db);

      // 1. GET /api/v1/lanes pada 06:51 menampilkan proyeksi koordinasi 06:05, instruksi 06:20, dan eskalasi 06:51
      const getRes = await lanesGet(
        new NextRequest("http://127.0.0.1:3000/api/v1/lanes")
      );
      expect(getRes.status).toBe(200);
      const getBody = (await getRes.json()) as {
        ok: boolean;
        coordinations: Array<{ fromUnitId: string; toUnitId: string; dasarPersetujuan: string }>;
        instructions: Array<{ toUnitId: string; status: string; escalatedToParentId: string | null }>;
      };
      expect(getBody.ok).toBe(true);
      expect(getBody.coordinations.length).toBeGreaterThanOrEqual(1);
      expect(
        getBody.instructions.some(
          (i) =>
            i.toUnitId === "prm_umbulharjo" &&
            i.status === "terlambat_dieskalasi" &&
            i.escalatedToParentId === "pcm_cangkringan"
        )
      ).toBe(true);

      // Fingerprint tidak berubah hanya karena membaca GET /api/v1/lanes
      const fpAfterGet = await computeFingerprint(db);
      expect(fpAfterGet.fingerprint).toBe(fpBefore.fingerprint);

      // 2. POST /api/v1/lanes/instruksi oleh peran MDMC -> HTTP 422 dengan pesan persis
      const mdmcInstRes = await instruksiPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/lanes/instruksi", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "ketua_mdmc_diy",
          },
          body: JSON.stringify({
            fromUnitId: "mdmc_pwm_diy",
            toUnitId: "pdm_sleman",
            subject: "Uji MDMC Terbitkan Instruksi",
            body: "Harus ditolak HTTP 422.",
          }),
        })
      );
      expect(mdmcInstRes.status).toBe(422);
      const mdmcInstBody = (await mdmcInstRes.json()) as { error: string };
      expect(mdmcInstBody.error).toBe(
        "Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)"
      );

      // 3. POST /api/v1/lanes/koordinasi dengan dasarPersetujuan -> HTTP 201
      const coordRes = await koordinasiPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/lanes/koordinasi", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "operator_diy",
          },
          body: JSON.stringify({
            fromUnitId: "mdmc_pwm_diy",
            toUnitId: "mdmc_pdm_sleman",
            kind: "permintaan_data",
            subject: "Permintaan Data Kesiapan Relawan Sleman",
            body: "Mohon pembaruan jumlah relawan SAR dan logistik siap gerak.",
            dasarPersetujuan: "Sepengetahuan Ketua PWM DIY (Qaidah UPP Ps. 7(2))",
          }),
        })
      );
      expect(coordRes.status).toBe(201);

      // 4. POST /api/v1/lanes/instruksi sah oleh PCM Cangkringan -> PRM Glagaharjo lalu ACK & cek eskalasi
      const instRes = await instruksiPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/lanes/instruksi", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "pcm_cangkringan",
          },
          body: JSON.stringify({
            fromUnitId: "pcm_cangkringan",
            toUnitId: "prm_glagaharjo",
            subject: "Instruksi Aktivasi Masjid Evakuasi",
            body: "Buka masjid Muhammadiyah sebagai titik kumpul darurat.",
            ackDeadlineMinutes: 30,
          }),
        })
      );
      expect(instRes.status).toBe(201);
      const instBody = (await instRes.json()) as {
        instructions: Array<{ id: string }>;
      };
      const createdInstId = instBody.instructions[0]!.id;

      const ackRes = await ackPost(
        new NextRequest(
          `http://127.0.0.1:3000/api/v1/lanes/instructions/${createdInstId}/ack`,
          {
            method: "POST",
            headers: { "x-mdis-role": "prm_glagaharjo" },
          }
        ),
        { params: Promise.resolve({ id: createdInstId }) }
      );
      expect(ackRes.status).toBe(200);

      const escRes = await escalationCheckPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/lanes/escalations/check", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "operator_diy",
          },
          body: JSON.stringify({ nowIso: "2026-12-07T07:30:00+07:00" }),
        })
      );
      expect(escRes.status).toBe(200);

      // 5. POST /api/v1/lanes/report-up untuk PDM tanpa MDMC -> fallback PWM R-PDB-KAJICEPAT-ALT
      const reportRes = await reportUpPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/lanes/report-up", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "operator_diy",
          },
          body: JSON.stringify({
            reportType: "asesmen_kaji_cepat",
            originUnitId: "pdm_uji_non_mdmc",
            subject: "Lapor Naik Fallback Menoreh",
            summary: "Uji pengambilalihan kaji cepat oleh MDMC PWM DIY.",
          }),
        })
      );
      expect(reportRes.status).toBe(201);
      const reportBody = (await reportRes.json()) as {
        reportUp: {
          fallbackTriggered: boolean;
          fallbackRuleCode: string;
          executorUnitId: string;
          reachedPusat: boolean;
        };
      };
      expect(reportBody.reportUp.fallbackTriggered).toBe(true);
      expect(reportBody.reportUp.fallbackRuleCode).toBe("R-PDB-KAJICEPAT-ALT");
      expect(reportBody.reportUp.executorUnitId).toBe("mdmc_pwm_diy");
      expect(reportBody.reportUp.reachedPusat).toBe(true);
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
