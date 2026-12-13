/**
 * N21-4 — templat pesan notifikasi + konfigurasi dari env. Murni, hermetik, tanpa jaringan.
 *
 * Aturan domain yang dijaga: pesan unit MDMC adalah KOORDINASI (bukan Instruksi); label `Internal MDMC (usulan)` bila
 * menyebut Kelas Respons/siaga; tanpa data pribadi; tanpa `undefined`/`NaN` (Aturan §4.5); tanpa rahasia di repo.
 */
import { describe, expect, it } from "vitest";
import { resolveNotifyConfig } from "@/lib/notify/config";
import { renderTemplate } from "@/lib/notify/templates";
import { COORDINATION_KINDS, NOTIFY_CHANNELS, TEMPLATE_IDS } from "@/lib/notify/types";

describe("N21-4 · templat pesan", () => {
  it("setiap templat menghasilkan pesan pendek berbahasa Indonesia berjenis Koordinasi", () => {
    const samples = [
      renderTemplate("ground_check_ditugaskan", { regionName: "Kabupaten Bantul", hazardLabel: "banjir", deadlineMinutes: 45 }),
      renderTemplate("eskalasi_merah_30", { regionName: "Kabupaten Sleman", hazardLabel: "gempa bumi", minutes: 30 }),
      renderTemplate("kelas_respons_berubah", { regionName: "Kabupaten Kulon Progo", responseClass: "B" }),
    ];
    for (const result of samples) {
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(COORDINATION_KINDS).toContain(result.kind);
      expect(result.title.length).toBeGreaterThan(5);
      expect(result.body.length).toBeLessThanOrEqual(280);
      expect(result.body).toMatch(/Koordinasi/);
      expect(result.body).not.toMatch(/undefined|NaN|\bnull\b|\.\.\./);
      // bukan instruksi: tidak memakai kata perintah wewenang
      expect(`${result.title} ${result.body}`).not.toMatch(/\b(wajib|diperintahkan|instruksi dari|segera laksanakan)\b/i);
    }
  });

  it("menyebut siaga/kelas selalu dengan label 'Internal MDMC (usulan)' dan tidak mengaku status resmi", () => {
    const result = renderTemplate("kelas_respons_berubah", { regionName: "Kabupaten Gunungkidul", responseClass: "A" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body).toContain("Internal MDMC (usulan)");
    expect(result.body).toContain("Kelas Respons A");
    expect(result.body).not.toMatch(/status resmi (adalah|menjadi)/i);
    expect(result.kind).toBe("peringatan");
  });

  it("eskalasi merah menyebut label internal dan angka dari parameter (bukan literal templat)", () => {
    const a = renderTemplate("eskalasi_merah_30", { regionName: "Kabupaten Bantul", hazardLabel: "banjir", minutes: 47 });
    const b = renderTemplate("eskalasi_merah_30", { regionName: "Kabupaten Bantul", hazardLabel: "banjir", minutes: 91 });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.body).toContain("47");
    expect(b.body).toContain("91");
    expect(a.body).toContain("Internal MDMC (usulan)");
    expect(a.kind).toBe("peringatan");
  });

  it("parameter hilang/tidak sah ⇒ pesan DITAHAN (tidak pernah 0/NaN/undefined)", () => {
    expect(renderTemplate("ground_check_ditugaskan", { regionName: "", hazardLabel: "banjir", deadlineMinutes: 45 }).ok).toBe(false);
    expect(
      renderTemplate("ground_check_ditugaskan", { regionName: "Bantul", hazardLabel: "banjir", deadlineMinutes: Number.NaN }).ok
    ).toBe(false);
    expect(renderTemplate("eskalasi_merah_30", { regionName: "Bantul", hazardLabel: "banjir", minutes: 0 }).ok).toBe(false);
    expect(renderTemplate("kelas_respons_berubah", { regionName: "Bantul", responseClass: "Z" }).ok).toBe(false);
    expect(renderTemplate("tidak_ada" as never, {} as never).ok).toBe(false);
  });

  it("templat tidak memuat nama orang, nomor telepon, atau tautan", () => {
    for (const id of TEMPLATE_IDS) {
      const result = renderTemplate(id, {
        regionName: "Kabupaten Bantul",
        hazardLabel: "banjir",
        deadlineMinutes: 45,
        minutes: 35,
        responseClass: "C",
        kind: "kapasitas",
        hoursStale: 80,
      } as never);
      if (!result.ok) continue;
      expect(`${result.title} ${result.body}`).not.toMatch(/https?:\/\/|\+?\d{9,}|@\w+/);
    }
  });
});

describe("N21-4 · konfigurasi dari env", () => {
  it("bawaan: DRY_RUN, tanpa kanal terkonfigurasi, jam tenang 22:00–05:00 WIB, batas 5/jam", () => {
    const config = resolveNotifyConfig({});
    expect(config.mode).toBe("DRY_RUN");
    expect(config.channelsConfigured).toEqual({ web_push: false, telegram: false, whatsapp: false });
    expect(config.quietHours).toEqual({ startMinutes: 22 * 60, endMinutes: 5 * 60 });
    expect(config.tzOffsetMinutes).toBe(420);
    expect(config.ratePerHour).toBe(5);
    expect(config.warnings).toEqual([]);
  });

  it("MDIS_NOTIFY_MODE=LIVE aktif hanya bila persis 'LIVE'; selain itu tetap DRY_RUN", () => {
    expect(resolveNotifyConfig({ MDIS_NOTIFY_MODE: "LIVE" }).mode).toBe("LIVE");
    expect(resolveNotifyConfig({ MDIS_NOTIFY_MODE: "live" }).mode).toBe("DRY_RUN");
    expect(resolveNotifyConfig({ MDIS_NOTIFY_MODE: "yes" }).mode).toBe("DRY_RUN");
  });

  it("kanal aktif hanya bila SEMUA kredensialnya ada di env", () => {
    const partial = resolveNotifyConfig({ MDIS_VAPID_PUBLIC_KEY: "pub" });
    expect(partial.channelsConfigured.web_push).toBe(false);
    const full = resolveNotifyConfig({
      MDIS_VAPID_PUBLIC_KEY: "pub",
      MDIS_VAPID_PRIVATE_KEY: "priv",
      MDIS_VAPID_SUBJECT: "mailto:ops@contoh.test",
      MDIS_TELEGRAM_BOT_TOKEN: "tok",
      MDIS_WHATSAPP_TOKEN: "tok",
      MDIS_WHATSAPP_PHONE_NUMBER_ID: "id",
    });
    expect(full.channelsConfigured).toEqual({ web_push: true, telegram: true, whatsapp: true });
    expect(resolveNotifyConfig({ MDIS_WHATSAPP_TOKEN: "tok" }).channelsConfigured.whatsapp).toBe(false);
  });

  it("jam tenang dapat diatur atau dimatikan; nilai rusak ⇒ bawaan + peringatan", () => {
    expect(resolveNotifyConfig({ MDIS_NOTIFY_QUIET_HOURS: "21:30-04:15" }).quietHours).toEqual({
      startMinutes: 21 * 60 + 30,
      endMinutes: 4 * 60 + 15,
    });
    expect(resolveNotifyConfig({ MDIS_NOTIFY_QUIET_HOURS: "off" }).quietHours).toBeNull();
    const bad = resolveNotifyConfig({ MDIS_NOTIFY_QUIET_HOURS: "malam" });
    expect(bad.quietHours).toEqual({ startMinutes: 22 * 60, endMinutes: 5 * 60 });
    expect(bad.warnings.length).toBe(1);
  });

  it("batas laju dan zona waktu hanya menerima bilangan bulat dalam rentang; selain itu bawaan + peringatan", () => {
    expect(resolveNotifyConfig({ MDIS_NOTIFY_RATE_PER_HOUR: "12" }).ratePerHour).toBe(12);
    const bad = resolveNotifyConfig({ MDIS_NOTIFY_RATE_PER_HOUR: "0", MDIS_NOTIFY_TZ_OFFSET_MINUTES: "9999" });
    expect(bad.ratePerHour).toBe(5);
    expect(bad.tzOffsetMinutes).toBe(420);
    expect(bad.warnings.length).toBe(2);
  });

  it("konfigurasi tidak pernah membocorkan nilai rahasia lewat ringkasan publik", () => {
    const config = resolveNotifyConfig({
      MDIS_VAPID_PUBLIC_KEY: "kunci-publik-uji",
      MDIS_VAPID_PRIVATE_KEY: "kunci-privat-uji-rahasia",
      MDIS_VAPID_SUBJECT: "mailto:ops@contoh.test",
      MDIS_TELEGRAM_BOT_TOKEN: "token-telegram-uji-rahasia",
    });
    const json = JSON.stringify(config.publicSummary);
    expect(json).not.toContain("rahasia");
    expect(json).toContain("kunci-publik-uji"); // kunci publik VAPID memang publik
    expect(config.publicSummary.channels).toEqual(NOTIFY_CHANNELS.map((c) => expect.objectContaining({ channel: c })));
  });
});
