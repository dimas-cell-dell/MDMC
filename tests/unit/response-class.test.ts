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
import {
  aggregateAvailableCapacity,
  type CapacityUnitRecord,
} from "@/lib/engines/needsProfile";
import {
  checkProposalEscalation,
  evaluateResponseClass,
  evaluateScenarioResponseClassAt,
  runWhatIfResponseClass,
} from "@/lib/engines/responseClass";
import { POST as whatIfPost } from "@/app/api/v1/events/[id]/kelas-respons/what-if/route";
import { POST as approveClassPost } from "@/app/api/v1/events/[id]/kelas-respons/approve/route";
import { GET as kelasResponsGet } from "@/app/api/v1/kelas-respons/route";
import { getChapterFacts } from "@/lib/world/facts";

describe("S-05 Kelas Respons C/B/A & What-If Kelas A (responseClass.ts)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("09:30 Sleman menghasilkan Kelas C (Skala Daerah / Poskorda) dengan rasio_cukup_daerah >= 0.8 dan penyetuju PDM", async () => {
    const eval0930 = await evaluateScenarioResponseClassAt(conn.db, "09:30", 2026);

    expect(eval0930.proposedClass).toBe("C");
    expect(eval0930.computedClass).toBe("C");
    expect(eval0930.skala).toBe("Daerah");
    expect(eval0930.poskorType).toBe("Poskorda");
    expect(eval0930.approverUnit).toContain("PDM");
    expect(eval0930.kabupatenList).toEqual(["Sleman"]);
    expect(eval0930.provinsiCount).toBe(1);
    expect(eval0930.rasioCukupDaerah).toBeGreaterThanOrEqual(0.8);
    expect(eval0930.rasioCukupWilayah).toBeGreaterThanOrEqual(0.5);
    expect(eval0930.coreNeeds).toHaveLength(5);
    expect(eval0930.internalLabel).toBe("Internal MDMC (usulan)");
    expect(eval0930.officialStatus).toBeNull();
    expect(eval0930.badgeStyle).toBe("kelas-respons-badge");
    expect(eval0930.daerahCapacity.unknownUnitCount).toBeGreaterThanOrEqual(3);
  });

  it("13:20 Sleman + Bantul (2 kabupaten) naik otomatis ke usulan Kelas B (Skala Wilayah / Poskorwil) dengan penyetuju PWM", async () => {
    const eval1320 = await evaluateScenarioResponseClassAt(conn.db, "13:20", 2026);

    expect(eval1320.proposedClass).toBe("B");
    expect(eval1320.computedClass).toBe("B");
    expect(eval1320.skala).toBe("Wilayah");
    expect(eval1320.poskorType).toBe("Poskorwil");
    expect(eval1320.approverUnit).toContain("PWM");
    expect(eval1320.kabupatenList).toEqual(["Sleman", "Bantul"]);
    expect(eval1320.kabupatenCount).toBe(2);
    expect(eval1320.provinsiCount).toBe(1);
    expect(eval1320.rasioCukupWilayah).toBeGreaterThanOrEqual(0.5);
    expect(eval1320.internalLabel).toBe("Internal MDMC (usulan)");
    expect(eval1320.officialStatus).toBeNull();
  });

  it("lintas provinsi (>= 2 provinsi) ATAU rasio_cukup_wilayah < 0.5 menghasilkan Kelas A (Nasional / Poskornas) dengan penyetuju PP", async () => {
    // 1. Lintas provinsi (tambah_provinsi = true)
    const crossProv = await runWhatIfResponseClass(conn.db, {
      baseHhmm: "13:20",
      seed: 2026,
      faktor_dampak: 1,
      tambah_provinsi: true,
    });
    expect(crossProv.whatIf.proposedClass).toBe("A");
    expect(crossProv.whatIf.skala).toBe("Nasional");
    expect(crossProv.whatIf.poskorType).toBe("Poskornas");
    expect(crossProv.whatIf.approverUnit).toContain("PP");
    expect(crossProv.whatIf.provinsiCount).toBeGreaterThanOrEqual(2);

    // 2. Kapasitas wilayah < 50% (faktor_dampak = 5 tanpa tambah_provinsi)
    const overloadedWilayah = await runWhatIfResponseClass(conn.db, {
      baseHhmm: "13:20",
      seed: 2026,
      faktor_dampak: 5,
      tambah_provinsi: false,
    });
    expect(overloadedWilayah.whatIf.rasioCukupWilayah).toBeLessThan(0.5);
    expect(overloadedWilayah.whatIf.proposedClass).toBe("A");
    expect(overloadedWilayah.whatIf.poskorType).toBe("Poskornas");

    // 3. Tanpa pengungsi & tanpa korban -> PANTAU
    const pantau = evaluateResponseClass({
      kabupatenList: ["Sleman"],
      provinsiCount: 1,
      displacedPeople: 0,
      injuredPeople: 0,
      coreRequired: {
        relawanTotal: 0,
        medisTotal: 0,
        ambulans: 0,
        dapurUmum: 0,
        tenagaPosyan: 0,
      },
      daerahCapacity: aggregateAvailableCapacity([]),
      wilayahCapacity: aggregateAvailableCapacity([]),
    });
    expect(pantau.proposedClass).toBe("PANTAU");
    expect(pantau.approverUnit).toContain("Ketua MDMC PDM");
  });

  it("Kelas Respons TIDAK PERNAH turun otomatis; turun kelas wajib persetujuan level sebelumnya", () => {
    const cap = aggregateAvailableCapacity([
      {
        id: "u1",
        name: "Unit Cukup",
        kind: "org_unit",
        kabupaten: "Sleman",
        capacityStatus: "known",
        capacity: { relawan: 500, dokter: 40, perawat: 80, ambulans: 10, dapurUmum: 10, posyanTim: 150 },
      },
    ]);

    // Situasi sudah mereda ke level C, tetapi kelas aktif saat ini adalah B -> dilarang turun otomatis
    const held = evaluateResponseClass({
      kabupatenList: ["Sleman"],
      provinsiCount: 1,
      displacedPeople: 300,
      injuredPeople: 2,
      coreRequired: {
        relawanTotal: 60,
        medisTotal: 10,
        ambulans: 2,
        dapurUmum: 1,
        tenagaPosyan: 30,
      },
      daerahCapacity: cap,
      wilayahCapacity: cap,
      currentApprovedClass: "B",
      downgradeApprovedByPreviousLevel: false,
    });

    expect(held.computedClass).toBe("C");
    expect(held.proposedClass).toBe("B");
    expect(held.downgradeBlocked).toBe(true);
    expect(held.downgradeBlockedReason).toContain("tidak pernah turun otomatis");

    // Setelah level sebelumnya (PWM) menyetujui penurunan kelas -> baru boleh turun ke C
    const approvedDowngrade = evaluateResponseClass({
      kabupatenList: ["Sleman"],
      provinsiCount: 1,
      displacedPeople: 300,
      injuredPeople: 2,
      coreRequired: {
        relawanTotal: 60,
        medisTotal: 10,
        ambulans: 2,
        dapurUmum: 1,
        tenagaPosyan: 30,
      },
      daerahCapacity: cap,
      wilayahCapacity: cap,
      currentApprovedClass: "B",
      downgradeApprovedByPreviousLevel: true,
    });

    expect(approvedDowngrade.computedClass).toBe("C");
    expect(approvedDowngrade.proposedClass).toBe("C");
    expect(approvedDowngrade.downgradeBlocked).toBe(false);
  });

  it("unit kapasitas unknown tidak pernah dihitung tersedia dan tidak pernah menurunkan Kelas Respons", () => {
    const knownOnly: CapacityUnitRecord[] = [
      {
        id: "u_known",
        name: "MDMC Daerah Kecil",
        kind: "org_unit",
        kabupaten: "Sleman",
        capacityStatus: "known",
        capacity: { relawan: 40, dokter: 2, perawat: 4, ambulans: 1, dapurUmum: 1, posyanTim: 15 },
      },
    ];
    const withUnknownTrap: CapacityUnitRecord[] = [
      ...knownOnly,
      {
        id: "u_unknown_huge",
        name: "Unit Unknown Raksasa",
        kind: "org_unit",
        kabupaten: "Sleman",
        capacityStatus: "unknown",
        capacity: { relawan: 5000, dokter: 500, perawat: 500, ambulans: 100, dapurUmum: 100, posyanTim: 1000 },
      },
    ];
    const wilayahCap = aggregateAvailableCapacity([
      {
        id: "u_wil",
        name: "MDMC Wilayah",
        kind: "org_unit",
        kabupaten: "Kota Yogyakarta",
        capacityStatus: "known",
        capacity: { relawan: 600, dokter: 40, perawat: 80, ambulans: 15, dapurUmum: 15, posyanTim: 200 },
      },
    ]);

    const req = {
      relawanTotal: 120,
      medisTotal: 20,
      ambulans: 3,
      dapurUmum: 3,
      tenagaPosyan: 60,
    };

    const resWithout = evaluateResponseClass({
      kabupatenList: ["Sleman"],
      provinsiCount: 1,
      displacedPeople: 600,
      injuredPeople: 8,
      coreRequired: req,
      daerahCapacity: aggregateAvailableCapacity(knownOnly, ["Sleman"]),
      wilayahCapacity: wilayahCap,
    });

    const resWithUnknown = evaluateResponseClass({
      kabupatenList: ["Sleman"],
      provinsiCount: 1,
      displacedPeople: 600,
      injuredPeople: 8,
      coreRequired: req,
      daerahCapacity: aggregateAvailableCapacity(withUnknownTrap, ["Sleman"]),
      wilayahCapacity: wilayahCap,
    });

    // Keduanya harus tetap Kelas B (rasio daerah < 0.8), unknown tidak menurunkan ke C!
    expect(resWithout.proposedClass).toBe("B");
    expect(resWithUnknown.proposedClass).toBe("B");
    expect(resWithUnknown.rasioCukupDaerah).toBe(resWithout.rasioCukupDaerah);
    expect(resWithUnknown.daerahCapacity.unknownUnitCount).toBe(1);
  });

  it("usulan kelas yang tidak dijawab > 60 menit dunia memicu pengingat & eskalasi ke wakil tercatat", () => {
    // Tepat 60 menit -> belum melewati > 60 menit
    const at60 = checkProposalEscalation({
      proposedClass: "C",
      proposedAtIso: "2026-12-07T09:00:00+07:00",
      approvedAtIso: null,
      nowIso: "2026-12-07T10:00:00+07:00",
    });
    expect(at60.elapsedMinutes).toBe(60);
    expect(at60.isOverdue).toBe(false);
    expect(at60.escalatedToDeputy).toBe(false);

    // 61 menit (> 60 menit) -> kirim pengingat & eskalasi ke wakil tercatat
    const at61 = checkProposalEscalation({
      proposedClass: "B",
      proposedAtIso: "2026-12-07T13:00:00+07:00",
      approvedAtIso: null,
      nowIso: "2026-12-07T14:01:00+07:00",
    });
    expect(at61.elapsedMinutes).toBe(61);
    expect(at61.isOverdue).toBe(true);
    expect(at61.reminderSent).toBe(true);
    expect(at61.escalatedToDeputy).toBe(true);
    expect(at61.deputyTitle).toContain("Wakil");

    // Sudah dijawab pada 13:20 -> tidak overdue meskipun sekarang 15:00
    const answered = checkProposalEscalation({
      proposedClass: "B",
      proposedAtIso: "2026-12-07T13:00:00+07:00",
      approvedAtIso: "2026-12-07T13:20:00+07:00",
      nowIso: "2026-12-07T15:00:00+07:00",
    });
    expect(answered.isOverdue).toBe(false);
    expect(answered.escalatedToDeputy).toBe(false);
  });

  it("endpoint POST /api/v1/events/[id]/kelas-respons/what-if dihitung di memori dan TIDAK mengubah fingerprint dunia", async () => {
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

      // Panggil GET /api/v1/kelas-respons
      const getRes = await kelasResponsGet(
        new NextRequest("http://127.0.0.1:3000/api/v1/kelas-respons")
      );
      expect(getRes.status).toBe(200);
      const getBody = (await getRes.json()) as {
        ok: boolean;
        evaluation: { proposedClass: string; officialStatus: null };
      };
      expect(getBody.ok).toBe(true);
      expect(getBody.evaluation.proposedClass).toBe("B");
      expect(getBody.evaluation.officialStatus).toBeNull();

      // Panggil What-If Kelas A (tambah_provinsi + faktor_dampak 4)
      const whatIfRes = await whatIfPost(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/events/evt-diy-2026-12-07/kelas-respons/what-if",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              faktor_dampak: 4,
              tambah_provinsi: true,
            }),
          }
        ),
        { params: Promise.resolve({ id: "evt-diy-2026-12-07" }) }
      );
      expect(whatIfRes.status).toBe(200);
      const whatIfBody = (await whatIfRes.json()) as {
        ok: boolean;
        sandboxOnly: boolean;
        mutatedWorld: boolean;
        whatIf: {
          proposedClass: string;
          poskorType: string;
          officialStatus: null;
          internalLabel: string;
        };
      };
      expect(whatIfBody.ok).toBe(true);
      expect(whatIfBody.sandboxOnly).toBe(true);
      expect(whatIfBody.mutatedWorld).toBe(false);
      expect(whatIfBody.whatIf.proposedClass).toBe("A");
      expect(whatIfBody.whatIf.poskorType).toBe("Poskornas");
      expect(whatIfBody.whatIf.officialStatus).toBeNull();
      expect(whatIfBody.whatIf.internalLabel).toBe("Internal MDMC (usulan)");

      // Sidik jejak dunia WAJIB tetap identik secara byte!
      const fpAfter = await computeFingerprint(db);
      expect(fpAfter.fingerprint).toBe(fpBefore.fingerprint);
      expect(fpAfter.eventCount).toBe(fpBefore.eventCount);

      // Single Source of Truth: angka di facts.ts Bab 10 & Bab 15 konsisten dengan mesin
      const bab10 = await getChapterFacts(db, 10);
      const eval0930 = await evaluateScenarioResponseClassAt(db, "09:30", 2026);
      expect(bab10.facts["kelas.approved.rasioCukupDaerah"]).toBe(
        eval0930.rasioCukupDaerah
      );

      // Endpoint persetujuan Kelas Respons menegakkan RBAC & larangan turun kelas otomatis
      const forbiddenRes = await approveClassPost(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/events/evt-diy-2026-12-07/kelas-respons/approve",
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-mdis-role": "operator_sleman",
            },
            body: JSON.stringify({ targetClass: "B" }),
          }
        ),
        { params: Promise.resolve({ id: "evt-diy-2026-12-07" }) }
      );
      expect(forbiddenRes.status).toBe(403);

      const approveBRes = await approveClassPost(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/events/evt-diy-2026-12-07/kelas-respons/approve",
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-mdis-role": "pimpinan_pwm",
            },
            body: JSON.stringify({ targetClass: "B" }),
          }
        ),
        { params: Promise.resolve({ id: "evt-diy-2026-12-07" }) }
      );
      expect(approveBRes.status).toBe(200);

      // Mencoba menurunkan B -> C tanpa downgradeApprovedByPreviousLevel ditolak HTTP 422
      const blockedDownRes = await approveClassPost(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/events/evt-diy-2026-12-07/kelas-respons/approve",
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-mdis-role": "pimpinan_pwm",
            },
            body: JSON.stringify({ targetClass: "C" }),
          }
        ),
        { params: Promise.resolve({ id: "evt-diy-2026-12-07" }) }
      );
      expect(blockedDownRes.status).toBe(422);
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
