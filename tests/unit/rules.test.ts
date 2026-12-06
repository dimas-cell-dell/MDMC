import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import {
  createDb,
  ensureSchema,
  resetGlobalDbForTests,
  type DbConnection,
} from "@/db";
import { auditLogs, governanceRules } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { resetWorld } from "@/lib/world/clock";
import {
  DEMO_RATIFICATION_BANNER,
  NO_APPROVED_RULE_NOTICE,
  detectRuleConflict,
  extractRulesFromDocument,
  proposeRule,
  ratify,
  rulesFor,
  seedGovernanceRules,
  verifyCitation,
} from "@/lib/engines/rules";
import { GET as rulesGet, POST as rulesPost } from "@/app/api/v1/rules/route";
import { GET as rulesForGet } from "@/app/api/v1/rules/for/route";
import { POST as ruleRatifyPost } from "@/app/api/v1/rules/[id]/ratify/route";
import { POST as rulesExtractPost } from "@/app/api/v1/rules/extract/route";

describe("S-06 Pustaka Aturan (/aturan, verifyCitation, SK264 KONFLIK, & DasarAturan)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("seed menghasilkan minimal 16 aturan berstatus USULAN dan seluruhnya lolos verifyCitation === 'ok'", async () => {
    const seeded = await seedGovernanceRules(conn.db);
    expect(seeded.seededCount).toBeGreaterThanOrEqual(16);

    const rows = await conn.db.select().from(governanceRules);
    expect(rows.length).toBeGreaterThanOrEqual(16);

    // Wajib memuat aturan fallback kaji cepat R-PDB-KAJICEPAT-ALT
    const fallbackRule = rows.find((r) => r.code === "R-PDB-KAJICEPAT-ALT");
    expect(fallbackRule).toBeDefined();

    for (const rule of rows) {
      expect(rule.status).toBe("USULAN");
      expect(rule.ratifiedByRole).toBeNull();
      expect(rule.sourceRank).toBeGreaterThanOrEqual(1);
      expect(rule.sourceRank).toBeLessThanOrEqual(8);

      const check = verifyCitation({
        docId: rule.docId,
        refId: rule.refId ?? undefined,
        citation: rule.citation,
        quoteText: rule.quoteText,
      });
      expect(check).toBe("ok");
    }
  });

  it("verifyCitation menolak kutipan palsu, dokumen tak dikenal, pasal tak cocok, dan teks karangan", () => {
    // 1. Dokumen tidak ada di korpus
    expect(
      verifyCitation({
        docId: "SK999-PALSU",
        citation: "SK PP No. 999/2026 Ps. 1",
        quoteText: "MDMC berwenang memerintah seluruh cabang tanpa persetujuan pimpinan.",
      })
    ).not.toBe("ok");

    // 2. Dokumen valid, tetapi kutipan karangan (tidak ada di teks korpus)
    expect(
      verifyCitation({
        docId: "QUPP2013",
        refId: "QUPP2013-PS7-2",
        citation: "Qaidah UPP No. 01/QDH/I.0/B/2013 Ps. 7(2)",
        quoteText: "Lembaga berhak menerbitkan instruksi langsung kepada ranting tanpa PWM.",
      })
    ).not.toBe("ok");

    // 3. Dokumen valid & kutipan benar, tetapi pasal/citation salah
    expect(
      verifyCitation({
        docId: "PDB2019",
        refId: "PDB2019-P31",
        citation: "PDB2019 hlm. 999 (Pasal Fiktif)",
        quoteText:
          "cakupan maksimal dua kalurahan/desa per satu Posyan agar kendali mutu dan jangkauan layanan tetap terjaga",
      })
    ).not.toBe("ok");

    // 4. Kutipan terlalu pendek / kosong
    expect(
      verifyCitation({
        docId: "SK264",
        citation: "SK PP No. 264/KEP/I.0/B/2012 Ketentuan Instruksi",
        quoteText: "   ",
      })
    ).not.toBe("ok");
  });

  it("detectRuleConflict mendeteksi KONFLIK aturan lebih rendah terhadap aturan lebih tinggi berdasarkan tata urutan SK PP 264/2012", async () => {
    const existing = await conn.db.select().from(governanceRules);

    // Pedoman/Edaran (peringkat 8) mencoba membolehkan lembaga menerbitkan instruksi -> bertentangan dengan Qaidah UPP (peringkat 3) & AD/ART (peringkat 1)
    const conflictCheck = detectRuleConflict(
      {
        code: "R-TEST-KONFLIK-INST",
        title: "Edaran Uji Membolehkan MDMC Menerbitkan Instruksi",
        summary: "MDMC diperbolehkan menerbitkan instruksi langsung kepada PCM dan PRM tanpa pimpinan.",
        sourceRank: 8,
        sourceCategory: "Maklumat/Instruksi/Edaran",
        normKey: "institution_issue_instruction",
        normPolarity: "allowed",
      },
      existing
    );

    expect(conflictCheck.hasConflict).toBe(true);
    expect(conflictCheck.conflictWithRuleId).toBeTruthy();
    expect(conflictCheck.conflictReason).toContain("SK PP 264/2012");

    // Uji deteksi berbasis teks tanpa normKey eksplisit
    const semanticConflict = detectRuleConflict(
      {
        code: "R-TEST-KONFLIK-SEMANTIK",
        title: "Ketentuan Uji Percepatan Jalur",
        summary: "Lembaga dapat menerbitkan instruksi langsung kepada PRM pada situasi darurat.",
        sourceRank: 6,
        sourceCategory: "Ketentuan",
      },
      existing
    );
    expect(semanticConflict.hasConflict).toBe(true);
  });

  it("rulesFor mengembalikan pesan wajib sebelum disahkan, lalu menampilkan kutipan terverifikasi setelah disahkan oleh pimpinan berwenang", async () => {
    // Awalnya belum ada aturan DISAHKAN untuk keputusan 'kelas_respons'
    const before = await rulesFor(conn.db, {
      decision: "kelas_respons",
      level: "daerah",
    });
    expect(before.hasApprovedRules).toBe(false);
    expect(before.rules).toHaveLength(0);
    expect(before.fallbackNotice).toBe(NO_APPROVED_RULE_NOTICE);
    expect(before.fallbackNotice).toBe(
      "Belum ada aturan yang disahkan — keputusan ini bersifat demo"
    );

    // Operator biasa ditolak (403)
    const forbidden = await ratify(conn.db, {
      ruleId: "R-PDB-POSKORDA",
      actorRole: "operator_sleman",
    });
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) {
      expect(forbidden.httpStatus).toBe(403);
    }

    // Ketua PWM DIY (pimpinan_pwm) boleh mengesahkan R-PDB-POSKORDA dan R-QUPP-PERSETUJUAN
    const r1 = await ratify(conn.db, {
      ruleId: "R-PDB-POSKORDA",
      actorRole: "pimpinan_pwm",
    });
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.rule.status).toBe("DISAHKAN");
      expect(r1.banner).toBe(DEMO_RATIFICATION_BANNER);
      expect(r1.banner).toBe("Pengesahan demo, bukan pengesahan resmi MDMC");
    }

    const r2 = await ratify(conn.db, {
      ruleId: "R-QUPP-PERSETUJUAN",
      actorRole: "admin_pusat",
    });
    expect(r2.ok).toBe(true);

    // Audit log mencatat pengesahan
    const logs = await conn.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "rule.ratified"));
    expect(logs.length).toBeGreaterThanOrEqual(2);

    // Sekarang rulesFor mengembalikan kedua aturan berurutan peringkat SK264 (Qaidah rank 3 sebelum Pedoman rank 5)
    const after = await rulesFor(conn.db, {
      decision: "kelas_respons",
      level: "daerah",
    });
    expect(after.hasApprovedRules).toBe(true);
    expect(after.rules.length).toBeGreaterThanOrEqual(2);
    expect(after.rules[0]?.code).toBe("R-QUPP-PERSETUJUAN");
    expect(after.rules[1]?.code).toBe("R-PDB-POSKORDA");
    expect(after.rules[0]?.quoteText.length).toBeGreaterThan(20);
  });

  it("ratify menolak aturan dengan kutipan palsu (HTTP 422) dan aturan berstatus KONFLIK SK264 (HTTP 422)", async () => {
    // 1. Buat usulan aturan berkutipan palsu
    const fakeCreated = await proposeRule(conn.db, {
      code: "R-TEST-FAKE-QUOTE",
      title: "Usulan Kutipan Palsu",
      summary: "Menetapkan alokasi bantuan tanpa bukti pasal yang sah.",
      docId: "PDB2019",
      citation: "PDB2019 hlm. 404",
      quoteText: "Kutipan ini sepenuhnya karangan dan tidak ada di korpus referensi.",
      sourceRank: 5,
      sourceCategory: "Pedoman",
      decisionTypes: ["posko"],
      levels: ["daerah"],
      origin: "manual",
    });
    expect(fakeCreated.rule.status).toBe("USULAN");
    expect(fakeCreated.rule.citationStatus).not.toBe("ok");

    const ratifyFake = await ratify(conn.db, {
      ruleId: fakeCreated.rule.id,
      actorRole: "admin_pusat",
    });
    expect(ratifyFake.ok).toBe(false);
    if (!ratifyFake.ok) {
      expect(ratifyFake.httpStatus).toBe(422);
      expect(ratifyFake.code).toBe("CITATION_INVALID");
    }

    // 2. Buat usulan aturan yang bertentangan dengan AD/ART & Qaidah UPP (KONFLIK SK264)
    const conflictCreated = await proposeRule(conn.db, {
      code: "R-TEST-CONFLICT-MDMC",
      title: "Edaran Uji Instruksi Lembaga",
      summary: "MDMC diperbolehkan menerbitkan instruksi langsung kepada PCM dan PRM.",
      docId: "SK264",
      refId: "SK264-INSTRUKSI",
      citation: "SK PP No. 264/KEP/I.0/B/2012 Ketentuan Instruksi",
      quoteText:
        "Instruksi hanya diterbitkan oleh Pimpinan Persyarikatan kepada pimpinan di bawahnya secara langsung",
      sourceRank: 8,
      sourceCategory: "Maklumat/Instruksi/Edaran",
      decisionTypes: ["instruksi"],
      levels: ["daerah", "cabang", "ranting"],
      normKey: "institution_issue_instruction",
      normPolarity: "allowed",
      origin: "manual",
    });
    expect(conflictCreated.rule.status).toBe("KONFLIK");
    expect(conflictCreated.rule.conflictWithRuleId).toBeTruthy();

    const ratifyConflict = await ratify(conn.db, {
      ruleId: conflictCreated.rule.id,
      actorRole: "pimpinan_pwm",
    });
    expect(ratifyConflict.ok).toBe(false);
    if (!ratifyConflict.ok) {
      expect(ratifyConflict.httpStatus).toBe(422);
      expect(ratifyConflict.code).toBe("RULE_CONFLICT");
    }
  });

  it("ekstraksi dokumen baru berjalan 100% luring (Mode Luring) dan tidak pernah mengesahkan aturan secara otomatis", async () => {
    const resNormal = await extractRulesFromDocument(conn.db, {
      presetId: "pedoman_lrb_2026_draf",
      actorRole: "operator_diy",
      preferOffline: true,
    });
    expect(resNormal.extractionMode).toBe("offline_preset");
    expect(resNormal.modeLabel).toBe("Mode Luring (Siap Pakai)");
    expect(resNormal.proposals.length).toBeGreaterThanOrEqual(1);
    for (const p of resNormal.proposals) {
      expect(p.status).toBe("USULAN");
      expect(p.status).not.toBe("DISAHKAN");
      expect(p.citationStatus).toBe("ok");
    }

    const resConflict = await extractRulesFromDocument(conn.db, {
      presetId: "edaran_konflik_instruksi_mdmc",
      actorRole: "operator_diy",
      preferOffline: true,
    });
    expect(resConflict.proposals.length).toBeGreaterThanOrEqual(1);
    expect(resConflict.proposals.some((p) => p.status === "KONFLIK")).toBe(true);
  });

  it("endpoint HTTP /api/v1/rules, /for, /[id]/ratify, dan /extract menegakkan RBAC, verifyCitation, dan SK264", async () => {
    const prevDbUrl = process.env.MDIS_DB_URL;
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();

    try {
      const { getReadyDb } = await import("@/db");
      const { db } = await getReadyDb();
      await seedDatabase(db);
      await resetWorld(db, 2026);

      // GET /api/v1/rules mengembalikan >= 16 aturan USULAN
      const listRes = await rulesGet(
        new NextRequest("http://127.0.0.1:3000/api/v1/rules")
      );
      expect(listRes.status).toBe(200);
      const listBody = (await listRes.json()) as {
        ok: boolean;
        rules: Array<{ id: string; status: string; citationStatus: string }>;
      };
      expect(listBody.ok).toBe(true);
      expect(listBody.rules.length).toBeGreaterThanOrEqual(16);
      expect(listBody.rules.every((r) => r.status === "USULAN")).toBe(true);
      expect(listBody.rules.every((r) => r.citationStatus === "ok")).toBe(true);

      // GET /api/v1/rules/for sebelum pengesahan -> pesan wajib
      const forBeforeRes = await rulesForGet(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/rules/for?decision=koordinasi&level=wilayah"
        )
      );
      expect(forBeforeRes.status).toBe(200);
      const forBefore = (await forBeforeRes.json()) as {
        hasApprovedRules: boolean;
        fallbackNotice: string;
      };
      expect(forBefore.hasApprovedRules).toBe(false);
      expect(forBefore.fallbackNotice).toBe(
        "Belum ada aturan yang disahkan — keputusan ini bersifat demo"
      );

      // POST ratify oleh peran tidak berwenang -> HTTP 403
      const forbidRes = await ruleRatifyPost(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/rules/R-QUPP-KOORDINATIF/ratify",
          {
            method: "POST",
            headers: { "x-mdis-role": "operator_pusat" },
          }
        ),
        { params: Promise.resolve({ id: "R-QUPP-KOORDINATIF" }) }
      );
      expect(forbidRes.status).toBe(403);

      // POST ratify oleh admin_pusat -> HTTP 200
      const okRes = await ruleRatifyPost(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/rules/R-QUPP-KOORDINATIF/ratify",
          {
            method: "POST",
            headers: { "x-mdis-role": "admin_pusat" },
          }
        ),
        { params: Promise.resolve({ id: "R-QUPP-KOORDINATIF" }) }
      );
      expect(okRes.status).toBe(200);
      const okBody = (await okRes.json()) as {
        ok: boolean;
        banner: string;
        rule: { status: string };
      };
      expect(okBody.ok).toBe(true);
      expect(okBody.rule.status).toBe("DISAHKAN");
      expect(okBody.banner).toBe("Pengesahan demo, bukan pengesahan resmi MDMC");

      // GET /api/v1/rules/for sesudah pengesahan -> mengembalikan aturan DISAHKAN
      const forAfterRes = await rulesForGet(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/rules/for?decision=koordinasi&level=wilayah"
        )
      );
      expect(forAfterRes.status).toBe(200);
      const forAfter = (await forAfterRes.json()) as {
        hasApprovedRules: boolean;
        rules: Array<{ code: string; status: string }>;
      };
      expect(forAfter.hasApprovedRules).toBe(true);
      expect(forAfter.rules.some((r) => r.code === "R-QUPP-KOORDINATIF")).toBe(true);

      // POST /api/v1/rules kutipan palsu -> lahir USULAN lalu ditolak saat ratify (HTTP 422)
      const createFakeRes = await rulesPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/rules", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "operator_diy",
          },
          body: JSON.stringify({
            code: "R-HTTP-FAKE",
            title: "Uji Kutipan Palsu HTTP",
            summary: "Usulan tanpa dasar kutipan asli.",
            docId: "PDB2019",
            citation: "PDB2019 hlm. 999",
            quoteText: "Teks karangan yang tidak ada di naskah korpus.",
            sourceRank: 5,
            sourceCategory: "Pedoman",
            decisionTypes: ["posko"],
            levels: ["daerah"],
          }),
        })
      );
      expect(createFakeRes.status).toBe(201);
      const fakeBody = (await createFakeRes.json()) as { rule: { id: string } };

      const ratifyFakeRes = await ruleRatifyPost(
        new NextRequest(
          `http://127.0.0.1:3000/api/v1/rules/${fakeBody.rule.id}/ratify`,
          {
            method: "POST",
            headers: { "x-mdis-role": "pimpinan_pwm" },
          }
        ),
        { params: Promise.resolve({ id: fakeBody.rule.id }) }
      );
      expect(ratifyFakeRes.status).toBe(422);

      // POST /api/v1/rules/extract luring dengan preset konflik -> KONFLIK & ditolak saat ratify (HTTP 422)
      const extractRes = await rulesExtractPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/rules/extract", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "operator_diy",
          },
          body: JSON.stringify({
            presetId: "edaran_konflik_instruksi_mdmc",
            preferOffline: true,
          }),
        })
      );
      expect(extractRes.status).toBe(200);
      const extractBody = (await extractRes.json()) as {
        ok: boolean;
        modeLabel: string;
        proposals: Array<{ id: string; status: string }>;
      };
      expect(extractBody.ok).toBe(true);
      expect(extractBody.modeLabel).toBe("Mode Luring (Siap Pakai)");
      const conflictProposal = extractBody.proposals.find(
        (p) => p.status === "KONFLIK"
      );
      expect(conflictProposal).toBeDefined();

      const ratifyConflictRes = await ruleRatifyPost(
        new NextRequest(
          `http://127.0.0.1:3000/api/v1/rules/${conflictProposal!.id}/ratify`,
          {
            method: "POST",
            headers: { "x-mdis-role": "admin_pusat" },
          }
        ),
        { params: Promise.resolve({ id: conflictProposal!.id }) }
      );
      expect(ratifyConflictRes.status).toBe(422);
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
