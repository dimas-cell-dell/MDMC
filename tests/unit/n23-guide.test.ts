/**
 * N23-4 - Pemandu Modul: fuzzy palet + izin peran, deteksi selesai misi dari keadaan nyata, Cerita Modul memakai DSL tur
 * yang sama (`runOps`) dan selesai dengan fallbacks === 0, sinyal keadaan (Live/Simulasi terisolasi).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { clientOfDb } from "@/lib/audit/opsAudit";
import { ALL_ROLES, ROLE_MAP, type RoleId } from "@/lib/auth/roles";
import { submitCitizenReport } from "@/lib/citizen/service";
import { ASK_TEMPLATES } from "@/lib/briefing/ask";
import { normalizeQuery, scoreCommand, searchCommands } from "@/lib/guide/fuzzy";
import { ALL_MISSIONS, MISSION_MODULES, missionStatus, moduleProgress, type GuideSnapshot, type GuideSignals } from "@/lib/guide/missions";
import { GUIDE_COMMANDS, GUIDE_COMMAND_IDS } from "@/lib/guide/registry";
import { loadGuideSignals } from "@/lib/guide/state";
import { MODULE_STORIES, STORY_MAX_MS, STORY_MIN_MS, storyDurationMs, storyTestIds } from "@/lib/guide/stories";
import { runOps, type OpHost } from "@/lib/tour/opRunner";
import { TOUR_SCRIPT_OP_NAMES } from "@/lib/tour/scripts";

const ROOT = path.resolve(__dirname, "..", "..");
const SRC = path.join(ROOT, "src");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx?|ts)$/.test(name)) out.push(full);
  }
  return out;
}

describe("N23-4 - Palet Perintah: fuzzy dan izin peran", () => {
  const perms = (role: RoleId) => ROLE_MAP[role].permissions;

  it("registri: id unik dan setiap jalur menunjuk halaman nyata", () => {
    expect(new Set(GUIDE_COMMAND_IDS).size).toBe(GUIDE_COMMANDS.length);
    for (const command of GUIDE_COMMANDS) {
      const base = command.path.split("#")[0].split("?")[0];
      expect(base.startsWith("/"), command.id).toBe(true);
      const page = base === "/" ? path.join(SRC, "app", "page.tsx") : path.join(SRC, "app", ...base.split("/").filter(Boolean), "page.tsx");
      expect(existsSync(page), `${command.id} -> ${page}`).toBe(true);
    }
  });

  it("mencari rute dan aksi cepat yang dicontohkan spesifikasi", () => {
    expect(searchCommands("buka peta radar", perms("operator_diy"))[0].command.id).toBe("aksi-radar");
    expect(searchCommands("buat laporan lapangan", perms("relawan_sleman"))[0].command.id).toBe("aksi-laporan-lapangan");
    expect(searchCommands("ekspor sitrep", perms("operator_diy"))[0].command.id).toBe("aksi-ekspor-sitrep");
    expect(searchCommands("SITREP", perms("operator_diy")).some((r) => r.command.id === "rute-sitrep")).toBe(true);
  });

  it("toleran huruf besar, tanda baca, urutan kata, dan awalan", () => {
    expect(normalizeQuery("  Peta—RADAR!  ")).toBe("peta radar");
    expect(searchCommands("radar peta", perms("operator_diy"))[0].command.id).toBe("aksi-radar");
    expect(searchCommands("sahk", perms("admin_pusat")).map((r) => r.command.id)).toContain("aksi-sahkan-aturan");
    expect(searchCommands("zzzxqj", perms("operator_diy"))).toEqual([]);
    expect(scoreCommand("", GUIDE_COMMANDS[0])).toBeGreaterThan(0);
  });

  it("hasil dibatasi izin peran: perintah berizin tidak muncul bagi peran tanpa izin tersebut", () => {
    const ids = (role: RoleId, q: string) => searchCommands(q, perms(role), 20).map((r) => r.command.id);
    expect(ids("operator_diy", "sahkan aturan")).not.toContain("aksi-sahkan-aturan");
    expect(ids("pimpinan_pwm", "sahkan aturan")).toContain("aksi-sahkan-aturan");
    expect(ids("admin_pusat", "sahkan aturan")).toContain("aksi-sahkan-aturan");
    expect(ids("relawan_sleman", "kirim koordinasi")).not.toContain("aksi-koordinasi");
    expect(ids("operator_diy", "kirim koordinasi")).toContain("aksi-koordinasi");
    expect(ids("operator_diy", "laporan lapangan")).not.toContain("aksi-laporan-lapangan");
    // Invarian umum: tidak ada hasil yang butuh izin yang tidak dimiliki peran.
    for (const role of ALL_ROLES) {
      for (const q of ["", "kirim", "kelola", "sahkan", "setujui", "buat", "isi", "terbitkan"]) {
        for (const r of searchCommands(q, role.permissions, 100)) {
          if (r.command.requires) expect(role.permissions, `${role.id}/${q}/${r.command.id}`).toContain(r.command.requires);
        }
      }
    }
  });

  it("deterministik: kueri sama menghasilkan urutan sama; tanpa kueri mengikuti urutan registri dan batas", () => {
    const a = searchCommands("laporan", perms("ketua_mdmc_diy"), 10).map((r) => r.command.id);
    const b = searchCommands("laporan", perms("ketua_mdmc_diy"), 10).map((r) => r.command.id);
    expect(a).toEqual(b);
    const empty = searchCommands("", perms("operator_diy"), 5).map((r) => r.command.id);
    expect(empty).toHaveLength(5);
    expect(empty[0]).toBe(GUIDE_COMMANDS.find((c) => !c.requires || perms("operator_diy").includes(c.requires))?.id);
  });
});

describe("N23-4 - Misi Terpandu: deteksi selesai dari keadaan nyata", () => {
  const signals = (over: Partial<GuideSignals> = {}): GuideSignals => ({ meetingExtracted: false, meetingRatified: false, citizenReportSent: false, coordinationSent: false, ...over });
  const snap = (over: Partial<GuideSnapshot> = {}): GuideSnapshot => ({ visited: [], manual: [], signals: signals(), ...over });
  const mission = (id: string) => ALL_MISSIONS.find((m) => m.id === id)!;

  it("3-5 misi per modul, id unik, rute nyata", () => {
    expect(MISSION_MODULES.length).toBeGreaterThanOrEqual(5);
    for (const module of MISSION_MODULES) {
      expect(module.missions.length, module.id).toBeGreaterThanOrEqual(3);
      expect(module.missions.length, module.id).toBeLessThanOrEqual(5);
    }
    expect(new Set(ALL_MISSIONS.map((m) => m.id)).size).toBe(ALL_MISSIONS.length);
    for (const m of ALL_MISSIONS) {
      const base = m.route.split("?")[0];
      const page = base === "/" ? path.join(SRC, "app", "page.tsx") : path.join(SRC, "app", ...base.split("/").filter(Boolean), "page.tsx");
      expect(existsSync(page), m.id).toBe(true);
    }
  });

  it("misi kunjungan selesai otomatis saat halaman sudah dibuka (query/hash diabaikan)", () => {
    expect(missionStatus(mission("rapat-1"), snap()).done).toBe(false);
    expect(missionStatus(mission("rapat-1"), snap({ visited: ["/rapat"] }))).toMatchObject({ done: true, source: "otomatis" });
    expect(missionStatus(mission("radar-1"), snap({ visited: ["/"] })).done).toBe(true);
    expect(missionStatus(mission("radar-1"), snap({ visited: ["/rapat"] })).done).toBe(false);
  });

  it("misi keadaan selesai hanya saat keadaan nyata terdeteksi", () => {
    expect(missionStatus(mission("rapat-2"), snap()).done).toBe(false);
    expect(missionStatus(mission("rapat-2"), snap({ signals: signals({ meetingExtracted: true }) }))).toMatchObject({ done: true, source: "otomatis" });
    expect(missionStatus(mission("rapat-3"), snap({ signals: signals({ meetingExtracted: true }) })).done).toBe(false);
    expect(missionStatus(mission("rapat-3"), snap({ signals: signals({ meetingRatified: true }) })).done).toBe(true);
    expect(missionStatus(mission("warga-2"), snap({ signals: signals({ citizenReportSent: true }) })).done).toBe(true);
    // Sinyal belum termuat: tidak dianggap selesai.
    expect(missionStatus(mission("rapat-2"), snap({ signals: null })).done).toBe(false);
  });

  it("sinyal tidak terdeteksi (null) => hanya manual; tanda manual tidak memblokir dan dapat dibatalkan", () => {
    const nullSignals = signals({ coordinationSent: null });
    expect(missionStatus(mission("aturan-3"), snap({ signals: nullSignals }))).toEqual({ done: false, source: null, detectable: false });
    expect(missionStatus(mission("aturan-3"), snap({ signals: nullSignals, manual: ["aturan-3"] }))).toEqual({ done: true, source: "manual", detectable: false });
    expect(missionStatus(mission("aturan-3"), snap({ signals: nullSignals, manual: [] })).done).toBe(false);
  });

  it("kemajuan modul dihitung dari status misi", () => {
    const rapat = MISSION_MODULES.find((m) => m.id === "rapat")!;
    expect(moduleProgress(rapat, snap())).toEqual({ done: 0, total: 3 });
    expect(moduleProgress(rapat, snap({ visited: ["/rapat"], signals: signals({ meetingExtracted: true }) }))).toEqual({ done: 2, total: 3 });
    expect(moduleProgress(rapat, snap({ visited: ["/rapat"], signals: signals({ meetingExtracted: true, meetingRatified: true }) }))).toEqual({ done: 3, total: 3 });
  });
});

describe("N23-4 - Cerita Modul memakai mesin DSL tur", () => {
  const sourceText = walk(SRC)
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");
  const templatePrefixes = [...sourceText.matchAll(/data-testid=\{`([^`$]*)\$\{/g)].map((m) => m[1]).filter((p) => p.length >= 4);

  it("durasi 60-90 detik per modul, caption tanpa angka, indeks caption valid dan semuanya terpakai", () => {
    expect(MODULE_STORIES.length).toBeGreaterThanOrEqual(6);
    expect(new Set(MODULE_STORIES.map((s) => s.id)).size).toBe(MODULE_STORIES.length);
    for (const story of MODULE_STORIES) {
      const ms = storyDurationMs(story);
      expect(ms, `${story.id} ${ms}`).toBeGreaterThanOrEqual(STORY_MIN_MS);
      expect(ms, `${story.id} ${ms}`).toBeLessThanOrEqual(STORY_MAX_MS);
      for (const text of story.captions) expect(text, story.id).not.toMatch(/\d/);
      const used = new Set<number>();
      for (const page of story.pages) for (const op of page.ops) if (op.op === "caption") used.add(op.cap);
      expect([...used].sort((a, b) => a - b), story.id).toEqual(story.captions.map((_, i) => i));
    }
  });

  it("hanya kata kerja DSL tur yang sah, tanpa op yang mengubah dunia/jam (setClock/world/click/type)", () => {
    for (const story of MODULE_STORIES) {
      for (const page of story.pages) {
        expect(page.route.startsWith("/")).toBe(true);
        for (const op of page.ops) {
          expect(TOUR_SCRIPT_OP_NAMES, `${story.id}:${op.op}`).toContain(op.op);
          expect(["setClock", "world", "click", "type"], `${story.id}:${op.op}`).not.toContain(op.op);
        }
      }
    }
  });

  it("setiap selector data-testid benar-benar ada di kode sumber (tanpa fallback saat diputar)", () => {
    for (const story of MODULE_STORIES) {
      for (const id of storyTestIds(story)) {
        const literal = sourceText.includes(`data-testid="${id}"`) || sourceText.includes(`"${id}"`);
        const templated = templatePrefixes.some((p) => id.startsWith(p));
        expect(literal || templated, `${story.id}: ${id}`).toBe(true);
      }
    }
  });

  it("pertanyaan Tanya Data pada cerita adalah contoh resmi parser maksud", () => {
    const examples = new Set(ASK_TEMPLATES.map((t) => t.example));
    for (const story of MODULE_STORIES) for (const page of story.pages) for (const op of page.ops) if (op.op === "ask") expect(examples.has(op.text), op.text).toBe(true);
  });

  it("dijalankan oleh runOps yang sama: host lengkap => fallbacks 0; selector hilang => fallback dihitung jujur", async () => {
    const run = async (present: (sel: string) => boolean) => {
      let fallbacks = 0;
      let waits = 0;
      const captions: number[] = [];
      for (const story of MODULE_STORIES) {
        for (const page of story.pages) {
          const host: OpHost = {
            focus: async (sel) => present(sel),
            click: async (sel) => present(sel),
            type: async (sel) => present(sel),
            scroll: async (sel) => present(sel),
            exists: async (sel) => present(sel),
            sleep: async (ms) => {
              waits += ms;
            },
            caption: (i) => captions.push(i),
            story: () => undefined,
            cancelled: () => false,
          };
          const result = await runOps(page.ops, host, { fast: false });
          fallbacks += result.fallbacks;
        }
      }
      return { fallbacks, waits, captions: captions.length };
    };
    const ok = await run(() => true);
    expect(ok.fallbacks).toBe(0);
    expect(ok.waits).toBe(MODULE_STORIES.reduce((n, s) => n + storyDurationMs(s), 0));
    expect(ok.captions).toBe(MODULE_STORIES.reduce((n, s) => n + s.captions.length, 0));
    const missing = await run((sel) => !sel.includes("citizen-consent"));
    expect(missing.fallbacks).toBe(1);
  });
});

describe("N23-4 - sinyal keadaan nyata (Live/Simulasi terisolasi)", () => {
  const SAVED = { db: process.env.MDIS_DB_URL, secret: process.env.MDIS_SESSION_SECRET, ops: process.env.MDIS_OPS_DB_URL };

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    delete process.env.MDIS_OPS_DB_URL;
    process.env.MDIS_SESSION_SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
    await resetGlobalDbForTests();
    const { db } = await getReadyDb();
    await seedDatabase(db);
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    for (const [key, value] of [["MDIS_DB_URL", SAVED.db], ["MDIS_SESSION_SECRET", SAVED.secret], ["MDIS_OPS_DB_URL", SAVED.ops]] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("awal kosong; laporan warga Simulasi terdeteksi tanpa mencemari Live; koordinasi hanya Simulasi", async () => {
    const [{ db: sim }, { db: ops }] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
    expect(await loadGuideSignals("simulation", { sim, ops })).toEqual({ meetingExtracted: false, meetingRatified: false, citizenReportSent: false, coordinationSent: false });
    expect(await loadGuideSignals("live", { sim, ops })).toEqual({ meetingExtracted: false, meetingRatified: false, citizenReportSent: false, coordinationSent: null });
    const sent = await submitCitizenReport("simulation", { sim, ops }, { hazard: "banjir", detailText: "Air naik di dusun uji.", placeLabel: "Dusun Uji", consent: true, deviceId: "perangkat-uji-0001", clientRef: "ref-uji-00000001", inputMode: "ketik" });
    expect(sent.ok).toBe(true);
    expect((await loadGuideSignals("simulation", { sim, ops })).citizenReportSent).toBe(true);
    expect((await loadGuideSignals("live", { sim, ops })).citizenReportSent).toBe(false);
  });

  it("rapat diekstrak dan butir disahkan terdeteksi per mode", async () => {
    const [{ db: sim }, { db: ops }] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
    const exec = (db: typeof sim, sql: string, args: Array<string | number> = []) => clientOfDb(db).execute({ sql, args });
    await exec(ops, "INSERT INTO live_meeting (id, title, source, text_hash, char_count, meeting_date, created_by_role, created_at) VALUES ('m1','Uji','tempel','h',10,'2026-12-07','operator_diy','2026-12-07T00:00:00Z')");
    expect((await loadGuideSignals("live", { sim, ops })).meetingExtracted).toBe(true);
    expect((await loadGuideSignals("live", { sim, ops })).meetingRatified).toBe(false);
    await exec(ops, "INSERT INTO live_meeting_item (id, meeting_id, seq, type, text, status) VALUES ('i1','m1',1,'keputusan','Uji','DISAHKAN')");
    expect((await loadGuideSignals("live", { sim, ops })).meetingRatified).toBe(true);
    expect((await loadGuideSignals("simulation", { sim, ops })).meetingExtracted).toBe(false);
  });
});
