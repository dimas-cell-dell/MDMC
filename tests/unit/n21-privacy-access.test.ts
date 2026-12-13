/**
 * N21-3 — minimisasi data pribadi: kontak/nama petugas hanya tampil untuk peran berwenang; peran lain, pengunjung
 * anonim, dan peran DEMO (header `x-mdis-role`) hanya melihat versi tersamar. Hermetik: `:memory:`, tanpa jaringan.
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import type { FieldReportRow } from "@/db/schema";
import { ALL_ROLES, ROLE_MAP, type RoleId } from "@/lib/auth/roles";
import { mapLiveVolunteerReportToIncident } from "@/lib/live/aggregator";
import { upsertLiveIncidentsAndTimeline } from "@/lib/live/livePersistence";
import type { IncidentRecord } from "@/lib/types/incident";
import { GET as incidentDetailGet } from "@/app/api/v1/live/incidents/[id]/route";
import {
  PERSONAL_DATA_HIDDEN_LABEL,
  canViewPersonalData,
  redactVerificationAssignment,
} from "@/lib/privacy/access";
import { LOCATION_COARSEN_DECIMALS, coarsenCoordinate, coarsenPoint } from "@/lib/privacy/coarsen";
import { GET as assignmentsGet, POST as assignmentsPost } from "@/app/api/v1/verification-assignments/route";
import {
  GET as assignmentGetById,
  PATCH as assignmentPatch,
} from "@/app/api/v1/verification-assignments/[id]/route";
import { liveSessionHeaders } from "./helpers/liveSession";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const prevEnv = {
  db: process.env.MDIS_DB_URL,
  secret: process.env.MDIS_SESSION_SECRET,
  opsDb: process.env.MDIS_OPS_DB_URL,
};

const PII_NAME = "Budi Santoso Fiktif";
const PII_CONTACT = "0812-0000-9999 (SIMULASI)";
const PII_NOTE = "Hubungi Pak Budi lewat kakaknya"; // privacy-scan:allow (contoh nama generik untuk uji penolakan nama orang)

function req(path: string, method: string, headers: Record<string, string> = {}, body?: unknown): NextRequest {
  return new NextRequest(`http://127.0.0.1:3000${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  process.env.MDIS_SESSION_SECRET = SECRET;
  await resetGlobalDbForTests();
  await getReadyDb();
});

afterAll(async () => {
  await resetGlobalDbForTests();
  for (const [key, value] of [
    ["MDIS_DB_URL", prevEnv.db],
    ["MDIS_SESSION_SECRET", prevEnv.secret],
    ["MDIS_OPS_DB_URL", prevEnv.opsDb],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function createAssignment(): Promise<{ id: string; incidentId: string }> {
  const headers = await liveSessionHeaders("operator_diy");
  const incidentId = "live_uji_privasi_1";
  const res = await assignmentsPost(
    req("/api/v1/verification-assignments", "POST", headers, {
      incidentId,
      incidentTitle: "Banjir uji privasi",
      regionName: "Sleman, DIY",
      hazardType: "banjir",
      assigneeName: PII_NAME,
      assigneeContact: PII_CONTACT,
      notes: PII_NOTE,
    })
  );
  expect(res.status).toBe(201);
  const body = (await res.json()) as { assignment: { id: string } };
  return { id: body.assignment.id, incidentId };
}

describe("N21-3 · canViewPersonalData (matriks peran)", () => {
  const ALLOWED: RoleId[] = [
    "admin_pusat",
    "operator_pusat",
    "ketua_mdmc_diy",
    "operator_diy",
    "operator_sleman",
    "operator_bantul",
    "koordinator_sleman",
    "logistik_bantul",
    "pimpinan_pwm",
    "pimpinan_pdm_sleman",
    "pimpinan_pdm_bantul",
  ];

  it("hanya unit MDMC dan Pimpinan tingkat wilayah/daerah yang boleh melihat nama & kontak", () => {
    expect(ALL_ROLES).toHaveLength(16);
    for (const role of ALL_ROLES) {
      const expected = ALLOWED.includes(role.id);
      expect(canViewPersonalData(role), role.id).toBe(expected);
    }
  });

  it("PCM, PRM, relawan, Lazismu, AUM, tanpa peran (null/undefined) ⇒ tidak boleh", () => {
    for (const id of ["pcm_cangkringan", "prm_glagaharjo", "relawan_sleman", "lazismu_diy", "medis_pku"] as const) {
      expect(canViewPersonalData(ROLE_MAP[id]), id).toBe(false);
    }
    expect(canViewPersonalData(null)).toBe(false);
    expect(canViewPersonalData(undefined)).toBe(false);
  });
});

describe("N21-3 · pembulatan lokasi untuk tampilan non-berwenang", () => {
  it("membulatkan koordinat ke 2 desimal (~1,1 km) dan menolak nilai tak terhingga", () => {
    expect(LOCATION_COARSEN_DECIMALS).toBe(2);
    expect(coarsenCoordinate(-7.78945)).toBe(-7.79);
    expect(coarsenCoordinate(110.36789)).toBe(110.37);
    expect(coarsenCoordinate(Number.NaN)).toBeNull();
    expect(coarsenCoordinate(Number.POSITIVE_INFINITY)).toBeNull();
    expect(coarsenPoint({ lat: -7.78945, lng: 110.36789 })).toEqual({ lat: -7.79, lng: 110.37 });
    expect(coarsenPoint({ lat: Number.NaN, lng: 110.1 })).toBeNull();
  });

  it("pembulatan tidak pernah memberi presisi lebih tinggi dari masukan", () => {
    expect(coarsenCoordinate(-7.5)).toBe(-7.5);
    expect(coarsenCoordinate(-7.123456789, 3)).toBe(-7.123);
  });
});

describe("N21-3 · penyamaran tiket penugasan (fungsi murni)", () => {
  it("peran berwenang melihat data utuh; yang lain melihat versi tersamar tanpa nama/kontak/catatan di teks turunan", async () => {
    const { id } = await createAssignment();
    const { listVerificationAssignments } = await import("@/lib/live/verificationAssignments");
    const { db } = await getReadyOpsDb();
    const [dto] = await listVerificationAssignments(db, { id });

    const full = redactVerificationAssignment(dto, true);
    expect(full.assigneeName).toBe(PII_NAME);
    expect(full.assigneeContact).toBe(PII_CONTACT);
    expect(full.personalDataRedacted).toBe(false);
    expect(full.whatsappMessage).toContain(PII_NAME);

    const masked = redactVerificationAssignment(dto, false);
    expect(masked.personalDataRedacted).toBe(true);
    expect(masked.assigneeName).toBe(PERSONAL_DATA_HIDDEN_LABEL);
    expect(masked.assigneeContact).toBeNull();
    expect(masked.notes).toBeNull();
    for (const text of [masked.whatsappMessage, masked.radioScript, JSON.stringify(masked)]) {
      expect(text).not.toContain(PII_NAME);
      expect(text).not.toContain(PII_NAME.toUpperCase());
      expect(text).not.toContain("0812-0000-9999");
      expect(text).not.toContain(PII_NOTE);
    }
    // Data operasional non-pribadi tetap utuh.
    expect(masked.id).toBe(dto.id);
    expect(masked.assignedUnit).toBe(dto.assignedUnit);
    expect(masked.status).toBe(dto.status);
    expect(masked.checklist).toEqual(dto.checklist);
  });
});

describe("N21-3 · API tiket penugasan menyamarkan data pribadi bagi yang tidak berwenang", () => {
  it("GET daftar & GET per id: anonim, peran demo tanpa sesi, PCM/PRM, dan relawan ⇒ tersamar", async () => {
    const { id, incidentId } = await createAssignment();
    const viewers: Array<{ label: string; headers: () => Promise<Record<string, string>> }> = [
      { label: "anonim", headers: async () => ({}) },
      { label: "peran demo tanpa sesi", headers: async () => ({ "x-mdis-role": "admin_pusat" }) },
      { label: "pcm_cangkringan", headers: () => liveSessionHeaders("pcm_cangkringan") },
      { label: "prm_glagaharjo", headers: () => liveSessionHeaders("prm_glagaharjo") },
      { label: "relawan_sleman", headers: () => liveSessionHeaders("relawan_sleman") },
    ];
    for (const viewer of viewers) {
      const headers = await viewer.headers();
      const list = await assignmentsGet(req(`/api/v1/verification-assignments?incidentId=${incidentId}`, "GET", headers));
      expect(list.status, viewer.label).toBe(200);
      const listText = await list.text();
      expect(listText, viewer.label).not.toContain(PII_NAME);
      expect(listText, viewer.label).not.toContain("0812-0000-9999");
      expect(listText, viewer.label).not.toContain(PII_NOTE);
      const listBody = JSON.parse(listText) as {
        assignments: Array<{ assigneeName: string; personalDataRedacted: boolean }>;
        latest: { assigneeName: string; personalDataRedacted: boolean } | null;
      };
      expect(listBody.assignments[0].assigneeName, viewer.label).toBe(PERSONAL_DATA_HIDDEN_LABEL);
      expect(listBody.assignments[0].personalDataRedacted, viewer.label).toBe(true);
      expect(listBody.latest?.assigneeName, viewer.label).toBe(PERSONAL_DATA_HIDDEN_LABEL);

      const single = await assignmentGetById(req(`/api/v1/verification-assignments/${id}`, "GET", headers), {
        params: Promise.resolve({ id }),
      });
      expect(single.status, viewer.label).toBe(200);
      const singleText = await single.text();
      expect(singleText, viewer.label).not.toContain(PII_NAME);
      expect(singleText, viewer.label).not.toContain("0812-0000-9999");
    }
  });

  it("GET: MDMC (operator, koordinator) dan Pimpinan wilayah/daerah dengan sesi nyata ⇒ data utuh", async () => {
    const { id, incidentId } = await createAssignment();
    for (const role of ["operator_diy", "koordinator_sleman", "pimpinan_pwm", "pimpinan_pdm_sleman", "admin_pusat"] as const) {
      const headers = await liveSessionHeaders(role);
      const list = await assignmentsGet(req(`/api/v1/verification-assignments?incidentId=${incidentId}`, "GET", headers));
      const body = (await list.json()) as {
        assignments: Array<{ assigneeName: string; assigneeContact: string | null; notes: string | null; personalDataRedacted: boolean }>;
      };
      expect(body.assignments[0].assigneeName, role).toBe(PII_NAME);
      expect(body.assignments[0].assigneeContact, role).toBe(PII_CONTACT);
      expect(body.assignments[0].notes, role).toBe(PII_NOTE);
      expect(body.assignments[0].personalDataRedacted, role).toBe(false);

      const single = await assignmentGetById(req(`/api/v1/verification-assignments/${id}`, "GET", headers), {
        params: Promise.resolve({ id }),
      });
      const singleBody = (await single.json()) as {
        assignment: { assigneeName: string };
        whatsappMessage: string;
        radioScript: string;
      };
      expect(singleBody.assignment.assigneeName, role).toBe(PII_NAME);
      expect(singleBody.whatsappMessage, role).toContain(PII_NAME);
    }
  });

  it("GET /live/incidents/[id] (publik) menyamarkan tiket penugasan bagi anonim, utuh bagi operator", async () => {
    const { db: opsDb } = await getReadyOpsDb();
    await upsertLiveIncidentsAndTimeline(
      opsDb,
      [
        {
          id: "live_uji_privasi_detail",
          mode: "live",
          regionScope: "DIY",
          title: "Banjir uji privasi detail",
          hazard: "banjir",
          severity: "siaga",
          officialStatus: null,
          sourceType: "RELAWAN",
          authorityCode: "RELAWAN",
          sourceName: "PRM Uji",
          verificationStatus: "PERLU_VERIFIKASI",
          impactVerified: false,
          occurredAt: "2026-12-13T01:00:00.000Z",
          coordinates: [110.37, -7.78],
          polygonGeoJson: {
            type: "Feature",
            properties: {},
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [110.36, -7.79],
                  [110.38, -7.79],
                  [110.38, -7.77],
                  [110.36, -7.77],
                  [110.36, -7.79],
                ],
              ],
            },
          },
          kabupatenCodes: ["3404"],
          kabupatenNames: ["Sleman"],
          kalurahanNames: ["Caturtunggal"],
          kalurahanCount: 1,
          provinceName: "Daerah Istimewa Yogyakarta",
          geoPrecision: "kabupaten",
          areaKm2: 1,
          corridorKm: 0,
          affected: 0,
          affectedLow: 0,
          affectedHigh: 0,
          displaced: 0,
          vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
          summary: "Uji privasi detail kejadian.",
        } as IncidentRecord,
      ],
      { nowIso: "2026-12-13T01:00:00.000Z" }
    );
    const operator = await liveSessionHeaders("operator_diy");
    const created = await assignmentsPost(
      req("/api/v1/verification-assignments", "POST", operator, {
        incidentId: "live_uji_privasi_detail",
        incidentTitle: "Banjir uji privasi detail",
        regionName: "Sleman, DIY",
        hazardType: "banjir",
        assigneeName: PII_NAME,
        assigneeContact: PII_CONTACT,
      })
    );
    expect(created.status).toBe(201);

    const anonymous = await incidentDetailGet(req("/api/v1/live/incidents/live_uji_privasi_detail", "GET"), {
      params: Promise.resolve({ id: "live_uji_privasi_detail" }),
    });
    expect(anonymous.status).toBe(200);
    const anonymousText = await anonymous.text();
    expect(anonymousText).not.toContain(PII_NAME);
    expect(anonymousText).not.toContain("0812-0000-9999");
    expect(JSON.parse(anonymousText).assignment.personalDataRedacted).toBe(true);

    const authorised = await incidentDetailGet(req("/api/v1/live/incidents/live_uji_privasi_detail", "GET", operator), {
      params: Promise.resolve({ id: "live_uji_privasi_detail" }),
    });
    const authorisedBody = (await authorised.json()) as { assignment: { assigneeName: string } };
    expect(authorisedBody.assignment.assigneeName).toBe(PII_NAME);
  });

  it("PATCH oleh relawan berhak memperbarui tetapi respons tersamar; oleh operator tetap utuh", async () => {
    const { id } = await createAssignment();
    const relawan = await liveSessionHeaders("relawan_sleman");
    const byRelawan = await assignmentPatch(
      req(`/api/v1/verification-assignments/${id}`, "PATCH", relawan, { status: "IN_PROGRESS" }),
      { params: Promise.resolve({ id }) }
    );
    expect(byRelawan.status).toBe(200);
    const relawanText = await byRelawan.text();
    expect(relawanText).not.toContain(PII_NAME);
    expect(relawanText).not.toContain("0812-0000-9999");
    expect(JSON.parse(relawanText).assignment.personalDataRedacted).toBe(true);

    const operator = await liveSessionHeaders("operator_diy");
    const byOperator = await assignmentPatch(
      req(`/api/v1/verification-assignments/${id}`, "PATCH", operator, { status: "IN_PROGRESS" }),
      { params: Promise.resolve({ id }) }
    );
    const operatorBody = (await byOperator.json()) as { assignment: { assigneeName: string; personalDataRedacted: boolean } };
    expect(operatorBody.assignment.assigneeName).toBe(PII_NAME);
    expect(operatorBody.assignment.personalDataRedacted).toBe(false);
  });
});

describe("N21-3 · salinan nama petugas/pelapor di keluaran publik dihapus (minimisasi)", () => {
  it("linimasa kejadian tidak lagi memuat nama petugas (hanya unit) saat tiket dibuat dan dikonfirmasi", async () => {
    const { id, incidentId } = await createAssignment();
    const operator = await liveSessionHeaders("operator_diy");
    const confirm = await assignmentPatch(
      req(`/api/v1/verification-assignments/${id}`, "PATCH", operator, {
        status: "CONFIRMED_DISASTER",
        resultSummary: "Genangan setinggi lutut dikonfirmasi di lapangan",
        confirmedHazardType: "banjir",
      }),
      { params: Promise.resolve({ id }) }
    );
    expect(confirm.status).toBe(200);

    const { client } = await getReadyOpsDb();
    const rows = await client.execute({
      sql: "SELECT event_type, source_name, summary FROM live_incident_timeline WHERE incident_id = ? ORDER BY occurred_at",
      args: [incidentId],
    });
    const types = rows.rows.map((r) => String(r.event_type));
    expect(types).toContain("GROUND_CHECK_ASSIGNED");
    expect(types).toContain("GROUND_CHECK_CONFIRMED");
    const dump = JSON.stringify(rows.rows);
    expect(dump).not.toContain(PII_NAME);
    const assigned = rows.rows.find((r) => String(r.event_type) === "GROUND_CHECK_ASSIGNED");
    expect(String(assigned?.summary)).toContain("TRC MDMC PDM Sleman");
  });

  it("insiden dari laporan relawan Live memakai nama UNIT sebagai sumber, tanpa nama pelapor", () => {
    const row: FieldReportRow = {
      id: "fld_uji_privasi",
      clientTempId: null,
      kalurahan: "Wukirsari",
      kapanewon: "Imogiri",
      kabupaten: "Bantul",
      hazardType: "banjir",
      reporterName: "Siti Rahayu Fiktif",
      reporterUnit: "PRM Wukirsari",
      summary: "Genangan setinggi betis di jalan desa",
      severity: "sedang",
      status: "menunggu_verifikasi",
      verifiedByRole: null,
      verifiedAtWorldTime: null,
      submittedByRole: "relawan_sleman",
      submittedAtWorldTime: "2026-12-07T05:30:00+07:00",
      source: "live_user",
      dataStatus: "LIVE",
    };
    const incident = mapLiveVolunteerReportToIncident(row);
    expect(incident.sourceName).toBe("PRM Wukirsari");
    expect(JSON.stringify(incident)).not.toContain("Siti Rahayu Fiktif");
  });
});
