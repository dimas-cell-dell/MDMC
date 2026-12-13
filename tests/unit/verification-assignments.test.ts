import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import {
  auditLogsOps,
  fieldReports,
  liveCache,
  verificationAssignments,
  worldEvents,
} from "@/db/schema";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import {
  aggregateLiveIncidents,
  clearLiveAggregatorCache,
} from "@/lib/live/aggregator";
import { parseBmkgNowcastXml } from "@/lib/live/bmkgNowcastSource";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { computeQrdPlan } from "@/lib/engines/qrd";
import { POST as qrdPost } from "@/app/api/v1/qrd/route";
import {
  GET as verificationAssignmentsGet,
  POST as verificationAssignmentsPost,
} from "@/app/api/v1/verification-assignments/route";
import {
  DELETE as verificationAssignmentDelete,
  PATCH as verificationAssignmentPatch,
} from "@/app/api/v1/verification-assignments/[id]/route";
import { POST as fieldReportsPost } from "@/app/api/v1/field-reports/route";
import type { RoleId } from "@/lib/auth/roles";
import { liveSessionHeaders } from "./helpers/liveSession";

describe("N17-2 — Penugasan Konfirmasi Lapangan Relawan (verification_assignments) & Fix Routing QRD Luar DIY", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;
  const createdIds: string[] = [];

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    await seedDatabase(db);
    await opsDb.delete(verificationAssignments);
    await opsDb.delete(liveCache);
    await db.delete(fieldReports);
    await opsDb.delete(auditLogsOps);
  });

  afterAll(async () => {
    try {
      const { db: opsDb } = await getReadyOpsDb();
      for (const id of createdIds) {
        await opsDb
          .delete(verificationAssignments)
          .where(eq(verificationAssignments.id, id));
      }
      await opsDb.delete(verificationAssignments);
    } catch {
      // Abaikan jika DB in-memory sudah ditutup
    }
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("1. POST /api/v1/verification-assignments membuat tiket ASSIGNED dengan whatsappMessage & radioScript valid, dan menolak peran tidak berwenang (HTTP 403)", async () => {
    const payload = {
      incidentId: "live_bmkg_nowcast_kaltim_001",
      incidentTitle: "Hujan Lebat disertai Petir di Kalimantan Timur",
      regionName: "Kalimantan Timur",
      hazardType: "cuaca_ekstrem",
      assigneeName: "Koordinator TRC Fiktif Kaltim",
      assigneeContact: "0812-0000-0101 (SIMULASI)",
      deadlineMinutes: 45,
      notes: "Cek genangan di Samarinda dan akses jalan lintas Kutai.",
    };

    // A. Tanpa sesi login -> ditolak HTTP 401 (N21-2: dahulu 403 ROLE_REQUIRED). Peran DEMO (header) tidak memberi
    // akses tulis ke data Live, jadi header x-mdis-role pun tetap 401.
    const noRoleRes = await verificationAssignmentsPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/verification-assignments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      })
    );
    expect(noRoleRes.status).toBe(401);
    const demoHeaderRes = await verificationAssignmentsPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/verification-assignments", {
        method: "POST",
        headers: { "content-type": "application/json", "x-mdis-role": "operator_diy" },
        body: JSON.stringify(payload),
      })
    );
    expect(demoHeaderRes.status).toBe(401);

    // B. Peran non-koordinator (relawan_sleman & lazismu_diy) -> ditolak HTTP 403
    for (const forbiddenRole of ["relawan_sleman", "lazismu_diy", "prm_glagaharjo"]) {
      const deniedRes = await verificationAssignmentsPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/verification-assignments", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(await liveSessionHeaders(forbiddenRole as RoleId)),
          },
          body: JSON.stringify(payload),
        })
      );
      expect(deniedRes.status, `Peran ${forbiddenRole} wajib ditolak 403`).toBe(403);
    }

    // C. Peran berwenang (operator_diy) -> HTTP 201, status ASSIGNED, unit otomatis PWM Kalimantan Timur, whatsappMessage + radioScript lengkap
    const okRes = await verificationAssignmentsPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/verification-assignments", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(await liveSessionHeaders("operator_diy")),
        },
        body: JSON.stringify(payload),
      })
    );
    expect(okRes.status).toBe(201);
    const body = (await okRes.json()) as {
      ok: boolean;
      assignment: {
        id: string;
        incidentId: string;
        status: string;
        assignedUnit: string;
        deadlineMinutes: number;
        checklist: string[];
        whatsappMessage: string;
        radioScript: string;
        fieldReportUrl: string;
      };
      whatsappMessage: string;
      radioScript: string;
    };

    expect(body.ok).toBe(true);
    expect(body.assignment.id).toBeTruthy();
    createdIds.push(body.assignment.id);
    expect(body.assignment.status).toBe("ASSIGNED");
    expect(body.assignment.assignedUnit).toBe("TRC MDMC PWM Kalimantan Timur");
    expect(body.assignment.deadlineMinutes).toBe(45);
    expect(body.assignment.checklist).toEqual(
      expect.arrayContaining([
        "genangan_banjir",
        "longsor_pohon_tumbang",
        "kerusakan_rumah_akses",
        "korban_pengungsi",
        "foto_dan_gps",
      ])
    );
    expect(body.whatsappMessage).toContain("Kalimantan Timur");
    expect(body.whatsappMessage).toContain("Hujan Lebat disertai Petir");
    expect(body.whatsappMessage).toContain("45 menit");
    expect(body.whatsappMessage).toContain(
      `/field?assignmentId=${body.assignment.id}`
    );
    expect(body.radioScript).toContain("CQ CQ");
    expect(body.radioScript).toContain("SIMULASI");

    // D. GET /api/v1/verification-assignments?incidentId=... mengembalikan tiket terbaru
    const getRes = await verificationAssignmentsGet(
      new NextRequest(
        `http://127.0.0.1:3000/api/v1/verification-assignments?incidentId=${encodeURIComponent(payload.incidentId)}`
      )
    );
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as {
      ok: boolean;
      assignments: Array<{ id: string; status: string }>;
    };
    expect(getBody.ok).toBe(true);
    expect(getBody.assignments).toHaveLength(1);
    expect(getBody.assignments[0].id).toBe(body.assignment.id);
    expect(getBody.assignments[0].status).toBe("ASSIGNED");
  });

  it("2. PATCH /api/v1/verification-assignments/[id] memperbarui ke CONFIRMED_DISASTER & CONFIRMED_SAFE, sinkron dengan /api/v1/field-reports, dan tidak mengubah fingerprint simulasi", async () => {
    const { db } = await getReadyDb();
    await resetWorld(db, 2026);
    await advanceTo(db, "10:00");
    const fpBefore = await computeFingerprint(db);

    // Buat 2 tiket (1 untuk CONFIRMED_DISASTER, 1 untuk CONFIRMED_SAFE)
    const createOne = async (incidentId: string, regionName: string) => {
      const res = await verificationAssignmentsPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/verification-assignments", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(await liveSessionHeaders("koordinator_sleman")),
          },
          body: JSON.stringify({
            incidentId,
            incidentTitle: `Peringatan Dini Cuaca di ${regionName}`,
            regionName,
            hazardType: "cuaca_ekstrem",
            assigneeName: "Relawan Fiktif Kaji Cepat",
            deadlineMinutes: 30,
          }),
        })
      );
      expect(res.status).toBe(201);
      const json = (await res.json()) as { assignment: { id: string; assignedUnit: string } };
      createdIds.push(json.assignment.id);
      return json.assignment;
    };

    const ticketDisaster = await createOne("live_nowcast_aceh_01", "Bener Meriah, Aceh");
    const ticketSafe = await createOne("live_nowcast_sleman_01", "Sleman, DIY");
    expect(ticketDisaster.assignedUnit).toBe("TRC MDMC PWM Aceh");
    expect(ticketSafe.assignedUnit).toBe("TRC MDMC PDM Sleman");

    // A. PATCH tanpa peran / peran tidak berwenang (lazismu_diy) ditolak HTTP 403
    const forbiddenPatch = await verificationAssignmentPatch(
      new NextRequest(
        `http://127.0.0.1:3000/api/v1/verification-assignments/${ticketDisaster.id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            ...(await liveSessionHeaders("lazismu_diy")),
          },
          body: JSON.stringify({ status: "CONFIRMED_DISASTER" }),
        }
      ),
      { params: Promise.resolve({ id: ticketDisaster.id }) }
    );
    expect(forbiddenPatch.status).toBe(403);

    // B. PATCH ke CONFIRMED_DISASTER dengan eskalasi hazard + dampak terkonfirmasi
    const confirmDisasterRes = await verificationAssignmentPatch(
      new NextRequest(
        `http://127.0.0.1:3000/api/v1/verification-assignments/${ticketDisaster.id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            ...(await liveSessionHeaders("operator_diy")),
          },
          body: JSON.stringify({
            status: "CONFIRMED_DISASTER",
            confirmedHazardType: "banjir_bandang",
            confirmedAffected: 1450,
            confirmedDisplaced: 320,
            confirmedSource: "RELAWAN",
            resultSummary:
              "Banjir bandang terkonfirmasi di Lampahan; material kayu dan lumpur menutup jalur nasional.",
          }),
        }
      ),
      { params: Promise.resolve({ id: ticketDisaster.id }) }
    );
    expect(confirmDisasterRes.status).toBe(200);
    const disasterBody = (await confirmDisasterRes.json()) as {
      ok: boolean;
      assignment: {
        status: string;
        confirmedHazardType: string;
        confirmedAffected: number;
        confirmedDisplaced: number;
        confirmedSource: string;
        resultSummary: string;
      };
    };
    expect(disasterBody.ok).toBe(true);
    expect(disasterBody.assignment.status).toBe("CONFIRMED_DISASTER");
    expect(disasterBody.assignment.confirmedHazardType).toBe("banjir_bandang");
    expect(disasterBody.assignment.confirmedAffected).toBe(1450);
    expect(disasterBody.assignment.confirmedDisplaced).toBe(320);
    expect(disasterBody.assignment.confirmedSource).toBe("RELAWAN");

    // C. PATCH ke CONFIRMED_SAFE (hujan deras tanpa korban/kerusakan)
    const confirmSafeRes = await verificationAssignmentPatch(
      new NextRequest(
        `http://127.0.0.1:3000/api/v1/verification-assignments/${ticketSafe.id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            ...(await liveSessionHeaders("relawan_sleman")),
          },
          body: JSON.stringify({
            status: "CONFIRMED_SAFE",
            confirmedSource: "RELAWAN",
            resultSummary: "Hujan deras sudah reda, sungai normal, tidak ada korban atau kerusakan.",
          }),
        }
      ),
      { params: Promise.resolve({ id: ticketSafe.id }) }
    );
    expect(confirmSafeRes.status).toBe(200);
    const safeBody = (await confirmSafeRes.json()) as {
      ok: boolean;
      assignment: { status: string; resultSummary: string };
    };
    expect(safeBody.ok).toBe(true);
    expect(safeBody.assignment.status).toBe("CONFIRMED_SAFE");
    expect(safeBody.assignment.resultSummary).toContain("tidak ada korban");

    // D. Sinkronisasi otomatis: POST /api/v1/field-reports dengan assignmentId memperbarui tiket terkait
    const ticketFromField = await createOne("live_nowcast_bantul_02", "Bantul, DIY");
    const fieldRes = await fieldReportsPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/field-reports", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(await liveSessionHeaders("relawan_sleman")),
        },
        body: JSON.stringify({
          mode: "live",
          assignmentId: ticketFromField.id,
          kalurahan: "Imogiri",
          kapanewon: "Imogiri",
          kabupaten: "Bantul",
          hazardType: "banjir",
          reporterName: "Relawan Fiktif Bantul",
          reporterUnit: "MDMC PDM Bantul",
          summary: "Luapan Kali Opak setinggi 60 cm merendam 14 rumah warga.",
          severity: "tinggi",
          affectedEstimate: 180,
          displacedEstimate: 45,
        }),
      })
    );
    expect(fieldRes.status).toBe(201);

    const checkLinked = await verificationAssignmentsGet(
      new NextRequest(
        `http://127.0.0.1:3000/api/v1/verification-assignments?incidentId=live_nowcast_bantul_02`
      )
    );
    const linkedBody = (await checkLinked.json()) as {
      assignments: Array<{
        status: string;
        confirmedHazardType: string | null;
        confirmedAffected: number | null;
        confirmedSource: string | null;
      }>;
    };
    expect(linkedBody.assignments[0].status).toBe("CONFIRMED_DISASTER");
    expect(linkedBody.assignments[0].confirmedHazardType).toBe("banjir");
    expect(linkedBody.assignments[0].confirmedAffected).toBe(180);
    expect(linkedBody.assignments[0].confirmedSource).toBe("RELAWAN");

    // E. Pastikan DELETE membersihkan tiket & sidik jejak simulasi tetap 100% identik
    const delRes = await verificationAssignmentDelete(
      new NextRequest(
        `http://127.0.0.1:3000/api/v1/verification-assignments/${ticketFromField.id}`,
        {
          method: "DELETE",
          headers: await liveSessionHeaders("operator_diy"),
        }
      ),
      { params: Promise.resolve({ id: ticketFromField.id }) }
    );
    expect(delRes.status).toBe(200);

    const fpAfter = await computeFingerprint(db);
    expect(fpAfter.fingerprint).toBe(fpBefore.fingerprint);
    const eventsAfter = await db.select().from(worldEvents);
    expect(eventsAfter.length).toBeGreaterThan(0);
  });

  it("3. Routing QRD Luar DIY: kejadian di Kalimantan Timur & Aceh merekomendasikan MDMC Wilayah (PWM setempat), BUKAN armada darat DIY ber-ETA ribuan menit", async () => {
    const { db } = await getReadyDb();

    // A. Kalimantan Timur (Samarinda, lat -0.5022, lng 117.1537)
    const kaltimPlan = await computeQrdPlan(db, {
      scenarioKey: "custom",
      hazardType: "cuaca_ekstrem",
      targetLabel: "Hujan Lebat disertai Petir di Kalimantan Timur",
      targetLat: -0.5022,
      targetLng: 117.1537,
      provinceName: "Kalimantan Timur",
      regionScope: "NASIONAL",
    });

    expect(kaltimPlan.routingScope).toBe("national_pwm");
    expect(kaltimPlan.nationalRouting).not.toBeNull();
    expect(kaltimPlan.nationalRouting?.isOutsideDiy).toBe(true);
    expect(kaltimPlan.nationalRouting?.provinceName).toBe("Kalimantan Timur");
    expect(kaltimPlan.nationalRouting?.coordinationLabel).toBe(
      "Koordinasi Nasional: MDMC Wilayah (PWM Kalimantan Timur)"
    );
    expect(
      kaltimPlan.selectedUnits.some((u) =>
        /PWM Kalimantan Timur/i.test(u.name)
      )
    ).toBe(true);
    // DILARANG menampilkan armada darat DIY atau ETA ribuan menit (mis. 2091 mnt)!
    for (const unit of kaltimPlan.selectedUnits) {
      expect(unit.estimatedMinutes).toBeLessThan(240);
      expect(unit.name).not.toMatch(/Sleman|Bantul|Gamping|Kulon Progo|Gunungkidul/i);
    }

    // B. Via HTTP POST /api/v1/qrd tanpa provinceName eksplisit (cukup koordinat Kaltim + judul)
    const httpRes = await qrdPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/qrd", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          scenarioKey: "custom",
          hazardType: "banjir_bandang",
          targetLabel:
            "Lampahan Aceh Kembali Diterjang Banjir Bandang, Kayu dan Lumpur Tutup Jalur Nasional",
          targetLat: 4.7495,
          targetLng: 96.8615,
          responseClass: "A",
        }),
      })
    );
    expect(httpRes.status).toBe(200);
    const httpBody = (await httpRes.json()) as {
      ok: boolean;
      plan: {
        routingScope: string;
        nationalRouting: {
          provinceName: string;
          coordinationLabel: string;
          diyNationalSupportEligible: boolean;
        } | null;
        selectedUnits: Array<{ name: string; estimatedMinutes: number }>;
      };
    };
    expect(httpBody.ok).toBe(true);
    expect(httpBody.plan.routingScope).toBe("national_pwm");
    expect(httpBody.plan.nationalRouting?.provinceName).toBe("Aceh");
    expect(httpBody.plan.nationalRouting?.coordinationLabel).toBe(
      "Koordinasi Nasional: MDMC Wilayah (PWM Aceh)"
    );
    expect(httpBody.plan.nationalRouting?.diyNationalSupportEligible).toBe(true);
    expect(
      httpBody.plan.selectedUnits.every((u) => u.estimatedMinutes < 240)
    ).toBe(true);

    // C. Kejadian di dalam DIY tetap menggunakan routing lokal armada DIY (Zero Regression)
    const slemanPlan = await computeQrdPlan(db, {
      scenarioKey: "lahar_sleman",
    });
    expect(slemanPlan.routingScope).toBe("diy_local");
    expect(slemanPlan.nationalRouting).toBeNull();
    expect(slemanPlan.selectedUnits.length).toBeGreaterThanOrEqual(4);
  });

  it("4. Sinkronisasi agregator Live dengan tiket verification_assignments menjaga Status Resmi BMKG tetap murni dan bersih dari record uji", async () => {
    clearBmkgMemoryCache();
    clearLiveAggregatorCache();

    const nowcastXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>Hujan Lebat disertai Petir di Kalimantan Timur</title>
    <link>https://www.bmkg.go.id/alerts/nowcast/id/KALTIM_20261208_01.xml</link>
    <web>https://nowcasting.bmkg.go.id/id/KALTIM_20261208_01</web>
    <sent>2026-12-08T00:43:00+08:00</sent>
    <description>Berpotensi terjadi hujan lebat di Samarinda dan Kutai Kartanegara.</description>
  </item>
</channel></rss>`;

    const parsed = parseBmkgNowcastXml(nowcastXml);
    expect(parsed).toHaveLength(1);
    const targetId = parsed[0].id;

    const mockFetch = vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("alerts/nowcast")) {
        return new Response(nowcastXml, {
          status: 200,
          headers: { "content-type": "application/rss+xml; charset=utf-8" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const nowMs = Date.parse("2026-12-08T01:00:00+08:00");

    // 1) Sebelum penugasan -> UNCONFIRMED_EARLY_WARNING
    const before = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => nowMs,
      forceRefresh: true,
    });
    const kaltimBefore = before.incidents.find((i) => i.id === targetId);
    expect(kaltimBefore).toBeDefined();
    expect(kaltimBefore?.confirmationState).toBe("UNCONFIRMED_EARLY_WARNING");

    // 2) Tugaskan relawan -> ASSIGNED
    const postRes = await verificationAssignmentsPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/verification-assignments", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(await liveSessionHeaders("operator_diy")),
        },
        body: JSON.stringify({
          incidentId: targetId,
          incidentTitle: parsed[0].title,
          regionName: "Kalimantan Timur",
          hazardType: "cuaca_ekstrem",
          assigneeName: "Relawan Fiktif Samarinda",
          deadlineMinutes: 45,
        }),
      })
    );
    expect(postRes.status).toBe(201);
    const created = (await postRes.json()) as { assignment: { id: string } };
    createdIds.push(created.assignment.id);

    const assignedAgg = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => nowMs + 20_000,
      forceRefresh: true,
    });
    const kaltimAssigned = assignedAgg.incidents.find((i) => i.id === targetId);
    expect(kaltimAssigned?.confirmationState).toBe("ASSIGNED");

    // 3) Konfirmasi bencana oleh relawan -> CONFIRMED_BY_VOLUNTEER, hazard naik ke banjir, officialStatus tetap BMKG murni
    const patchRes = await verificationAssignmentPatch(
      new NextRequest(
        `http://127.0.0.1:3000/api/v1/verification-assignments/${created.assignment.id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            ...(await liveSessionHeaders("operator_diy")),
          },
          body: JSON.stringify({
            status: "CONFIRMED_DISASTER",
            confirmedHazardType: "banjir",
            confirmedAffected: 920,
            confirmedDisplaced: 165,
            confirmedSource: "RELAWAN",
            resultSummary: "Genangan 80 cm merendam 2 kelurahan di Samarinda.",
          }),
        }
      ),
      { params: Promise.resolve({ id: created.assignment.id }) }
    );
    expect(patchRes.status).toBe(200);

    const confirmedAgg = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => nowMs + 40_000,
      forceRefresh: true,
    });
    const kaltimConfirmed = confirmedAgg.incidents.find((i) => i.id === targetId);
    expect(kaltimConfirmed?.confirmationState).toBe("CONFIRMED_BY_VOLUNTEER");
    expect(kaltimConfirmed?.hazard).toBe("banjir");
    expect(kaltimConfirmed?.affected).toBe(920);
    expect(kaltimConfirmed?.displaced).toBe(165);
    expect(kaltimConfirmed?.officialStatus).toContain("BMKG Nowcast");

    // 4) Pembersihan tiket uji meninggalkan 0 baris tersisa
    const delRes = await verificationAssignmentDelete(
      new NextRequest(
        `http://127.0.0.1:3000/api/v1/verification-assignments/${created.assignment.id}`,
        {
          method: "DELETE",
          headers: await liveSessionHeaders("operator_diy"),
        }
      ),
      { params: Promise.resolve({ id: created.assignment.id }) }
    );
    expect(delRes.status).toBe(200);
    const remaining = await opsDb.select().from(verificationAssignments);
    expect(remaining).toHaveLength(0);
  });
});
