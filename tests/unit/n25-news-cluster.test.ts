/**
 * N25-2 · Klaster kejadian (`clusterNewsEvents`) dan pemilihan adil (`selectFairIncidents`) — murni, tanpa jaringan.
 * Fixture: `data/fixtures/news-coverage-n25.json` (SINTETIS). Pagar: banyak artikel tentang kejadian yang SAMA menjadi satu
 * klaster; kejadian berbeda lokasi (Cipete vs Cipayeun, Bima vs Dompu) TIDAK digabung; hasil tidak bergantung urutan masukan.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { geocodeCleanNewsText } from "@/lib/live/indonesiaGeocoder";
import { clusterNewsEvents, type NewsClusterInput } from "@/lib/live/newsCluster";
import {
  DEFAULT_MAX_NATIONAL_ITEMS,
  readNewsMaxNationalFromEnv,
  selectFairIncidents,
  type FairSelectable,
} from "@/lib/live/newsSelection";
import type { HazardType } from "@/lib/types/incident";

interface Item {
  id: string;
  event: string;
  title: string;
  snippet: string;
  publisher: string;
  pubDate: string;
  expect: string;
  hazard: HazardType;
}

const FIXTURE = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "data", "fixtures", "news-coverage-n25.json"), "utf8")
) as { items: Item[] };
const POSITIVES = FIXTURE.items.filter((i) => i.expect === "TERIMA");

function toInput(item: Item, hoursOffset = 0): NewsClusterInput {
  const geo = geocodeCleanNewsText(item.title, item.snippet, item.publisher);
  return {
    id: item.id,
    title: item.title,
    hazard: item.hazard,
    provinceName: geo?.provinceName ?? null,
    occurredAtMs: Date.parse(item.pubDate) + hoursOffset * 3_600_000,
  };
}

function membersByEvent(clusters: ReturnType<typeof clusterNewsEvents>): Map<string, Set<string>> {
  const byId = new Map(FIXTURE.items.map((i) => [i.id, i.event] as const));
  const out = new Map<string, Set<string>>();
  for (const cluster of clusters) {
    const events = new Set(cluster.memberIds.map((id) => byId.get(id) ?? "?"));
    out.set(cluster.memberIds[0], events);
  }
  return out;
}

describe("N25-2 · clusterNewsEvents", () => {
  it("47 butir dari enam peristiwa menjadi 7 klaster murni: laporan LONGSOR K033 (bahaya berbeda dari banjir E4) tidak digabung demi presisi", () => {
    const clusters = clusterNewsEvents(POSITIVES.map((i) => toInput(i)));
    expect(clusters.length).toBe(7);
    for (const events of membersByEvent(clusters).values()) expect(events.size).toBe(1);
    const sizes = clusters.map((c) => c.memberIds.length).sort((a, b) => a - b);
    expect(sizes).toEqual([1, 5, 6, 7, 8, 8, 12]);
    expect(clusters.find((c) => c.memberIds.includes("K033"))?.memberIds).toEqual(["K033"]);
  });

  it("30 butir pertama (campuran enam peristiwa) menghasilkan <= 6 klaster dan tidak menggabungkan peristiwa berbeda", () => {
    const clusters = clusterNewsEvents(POSITIVES.slice(0, 30).map((i) => toInput(i)));
    expect(clusters.length).toBeLessThanOrEqual(6);
    for (const events of membersByEvent(clusters).values()) expect(events.size).toBe(1);
  });

  it("judul berbeda lokasi tidak digabung: Cipete (Jakarta Selatan) vs Cipayeun (Tangerang); Bima vs Dompu (satu provinsi)", () => {
    const pick = (id: string) => toInput(POSITIVES.find((i) => i.id === id) as Item);
    const jaksel = clusterNewsEvents([pick("K001"), pick("K013")]);
    expect(jaksel.length).toBe(2);
    const ntb = clusterNewsEvents([pick("K037"), pick("K043")]);
    expect(ntb.length).toBe(2);
    const sameBima = clusterNewsEvents([pick("K037"), pick("K039"), pick("K041")]);
    expect(sameBima.length).toBe(1);
  });

  it("jendela 24 jam: butir peristiwa sama tetapi terbit > 24 jam terpisah tidak digabung; bahaya berbeda tidak digabung", () => {
    const a = toInput(POSITIVES.find((i) => i.id === "K037") as Item);
    const b = toInput(POSITIVES.find((i) => i.id === "K039") as Item, 30);
    expect(clusterNewsEvents([a, b]).length).toBe(2);
    const c = { ...toInput(POSITIVES.find((i) => i.id === "K039") as Item), hazard: "gempa" as HazardType };
    expect(clusterNewsEvents([a, c]).length).toBe(2);
  });

  it("deterministik dan tidak bergantung urutan masukan; primer = butir terbit paling awal (tie: id terkecil)", () => {
    const inputs = POSITIVES.map((i, idx) => toInput(i, (idx % 5) * 0.5));
    const normal = (cs: ReturnType<typeof clusterNewsEvents>) =>
      cs.map((c) => `${c.primaryId}:${[...c.memberIds].sort().join(",")}`).sort();
    const forward = normal(clusterNewsEvents(inputs));
    const backward = normal(clusterNewsEvents([...inputs].reverse()));
    expect(backward).toEqual(forward);
    expect(normal(clusterNewsEvents(inputs))).toEqual(forward);
    for (const cluster of clusterNewsEvents(inputs)) {
      const members = inputs.filter((i) => cluster.memberIds.includes(i.id));
      const earliest = [...members].sort((x, y) => x.occurredAtMs - y.occurredAtMs || x.id.localeCompare(y.id))[0];
      expect(cluster.primaryId).toBe(earliest.id);
    }
  });

  it("masukan kosong atau satu butir aman", () => {
    expect(clusterNewsEvents([])).toEqual([]);
    const one = clusterNewsEvents([toInput(POSITIVES[0])]);
    expect(one).toHaveLength(1);
    expect(one[0].memberIds).toEqual([POSITIVES[0].id]);
  });
});

describe("N25-2 · selectFairIncidents (round-robin provinsi x bahaya)", () => {
  function make(id: string, province: string, hazard: HazardType, hoursAgo: number, sources = 1): FairSelectable {
    return { id, provinceName: province, hazard, occurredAtMs: Date.parse("2026-12-13T12:00:00.000Z") - hoursAgo * 3_600_000, corroborationCount: sources };
  }

  it("batas bawaan >= 60 dan dapat diatur lewat MDIS_NEWS_MAX_NATIONAL (nilai tak valid -> bawaan)", () => {
    expect(DEFAULT_MAX_NATIONAL_ITEMS).toBeGreaterThanOrEqual(60);
    expect(readNewsMaxNationalFromEnv({})).toBe(DEFAULT_MAX_NATIONAL_ITEMS);
    expect(readNewsMaxNationalFromEnv({ MDIS_NEWS_MAX_NATIONAL: "120" })).toBe(120);
    expect(readNewsMaxNationalFromEnv({ MDIS_NEWS_MAX_NATIONAL: "abc" })).toBe(DEFAULT_MAX_NATIONAL_ITEMS);
    expect(readNewsMaxNationalFromEnv({ MDIS_NEWS_MAX_NATIONAL: "-5" })).toBe(DEFAULT_MAX_NATIONAL_ITEMS);
    expect(readNewsMaxNationalFromEnv({ MDIS_NEWS_MAX_NATIONAL: "0" })).toBe(DEFAULT_MAX_NATIONAL_ITEMS);
    expect(readNewsMaxNationalFromEnv({ MDIS_NEWS_MAX_NATIONAL: "999999" })).toBeLessThanOrEqual(500);
  });

  it("satu provinsi ramai (30 butir) tidak menyingkirkan provinsi lain saat batas ketat", () => {
    const crowded = Array.from({ length: 30 }, (_, i) => make(`jkt${i}`, "DKI Jakarta", "banjir", i));
    const others = [
      make("ntb1", "Nusa Tenggara Barat", "banjir", 20),
      make("jtm1", "Jawa Timur", "longsor", 22),
      make("sbr1", "Sumatra Barat", "banjir", 25),
      make("ntb2", "Nusa Tenggara Barat", "banjir", 26),
    ];
    const chosen = selectFairIncidents([...crowded, ...others], 6);
    expect(chosen).toHaveLength(6);
    const provinces = new Set(chosen.map((c) => c.provinceName));
    expect(provinces.has("Nusa Tenggara Barat")).toBe(true);
    expect(provinces.has("Jawa Timur")).toBe(true);
    expect(provinces.has("Sumatra Barat")).toBe(true);
    // kelompok yang sama diurutkan dari yang terbaru
    const jkt = chosen.filter((c) => c.provinceName === "DKI Jakarta").map((c) => c.id);
    expect(jkt).toEqual([...jkt].sort((a, b) => Number(a.slice(3)) - Number(b.slice(3))));
  });

  it("bahaya berbeda di provinsi yang sama dihitung kelompok terpisah", () => {
    const items = [
      make("a1", "Jawa Timur", "banjir", 1),
      make("a2", "Jawa Timur", "banjir", 2),
      make("a3", "Jawa Timur", "banjir", 3),
      make("b1", "Jawa Timur", "longsor", 10),
    ];
    const chosen = selectFairIncidents(items, 2).map((c) => c.id);
    expect(chosen).toContain("b1");
  });

  it("batas longgar mengembalikan semua; batas 0 atau negatif mengembalikan kosong; deterministik dan stabil terhadap urutan masukan", () => {
    const items = Array.from({ length: 20 }, (_, i) => make(`x${i}`, `P${i % 7}`, i % 2 ? "banjir" : "longsor", i));
    expect(selectFairIncidents(items, 100)).toHaveLength(20);
    expect(selectFairIncidents(items, 0)).toEqual([]);
    expect(selectFairIncidents(items, -3)).toEqual([]);
    const a = selectFairIncidents(items, 9).map((c) => c.id);
    const b = selectFairIncidents([...items].reverse(), 9).map((c) => c.id);
    expect(b).toEqual(a);
  });

  it("peringkat dalam kelompok: lebih baru dahulu, lalu lebih banyak sumber, lalu id", () => {
    const items = [make("old", "Aceh", "banjir", 9, 5), make("new", "Aceh", "banjir", 1, 1), make("new2", "Aceh", "banjir", 1, 3)];
    expect(selectFairIncidents(items, 3).map((c) => c.id)).toEqual(["new2", "new", "old"]);
  });
});
