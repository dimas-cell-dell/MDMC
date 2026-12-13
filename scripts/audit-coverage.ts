/**
 * `npm.cmd run audit:coverage` — audit cakupan berita nasional (N25-1, Track G). HANYA MANUAL, di luar `verify` (tes tidak
 * boleh memanggil jaringan, master I-5).
 *
 * Mengambil SETIAP umpan Google News terdaftar SEKALI (menghormati `singleFlight`/interval/timeout adaptor), lalu menghitung
 * per umpan: jumlah butir, jumlah lolos prasaring, usia, saringan semantik, dan geocode; jumlah ditolak per alasan; dan apakah
 * enam kejadian 12-13 Desember 2026 muncul (pencocokan kata kunci wilayah pada judul+cuplikan). Keluaran: ringkasan ANGKA ke
 * `docs/AUDIT-COVERAGE-N25.md` — tidak menyalin judul/cuplikan artikel (I-19). Bila jaringan tak terjangkau: pesan jujur,
 * exit 0. Hasil adalah potret SATU waktu ambil, bukan jaminan.
 *
 * Opsi: `--no-write` (cetak saja), `--label=<teks>` (judul bagian, mis. "sebelum" / "sesudah").
 */
import fs from "node:fs";
import path from "node:path";
import { BNPB_GEOPORTAL_URL } from "../src/lib/live/bnpbGeoportalSource";
import { buildFeedRequestHeaders, fetchRegistryFeeds } from "../src/lib/live/feedAdapter";
import { geocodeCleanNewsText } from "../src/lib/live/indonesiaGeocoder";
import { evaluateNewsRelevance } from "../src/lib/live/newsFilterEngine";
import { assessNewsItemFreshness, hasHazardVocabulary } from "../src/lib/live/newsGate";
import { LIVE_SOURCE_REGISTRY, hasFeedSpec, type LiveSourceDef } from "../src/lib/live/sourceRegistry";
import { stripPublisherFromNewsText } from "../src/lib/live/newsFilterLexicon";

interface EventProbe {
  id: string;
  label: string;
  pattern: RegExp;
}

const EVENT_PROBES: readonly EventProbe[] = [
  { id: "E1", label: "Banjir Jakarta Selatan (Kali Krukut/Cideng, Cipete Utara)", pattern: /cipete|krukut|cideng|jakarta selatan|jaksel/i },
  { id: "E2", label: "Banjir Kab. Tangerang (Cipayeun, Grand Daru Jambe)", pattern: /cipayeun|daru jambe|tangerang/i },
  { id: "E3", label: "Tanah bergerak Kab. Trenggalek (Kojur, Gemaharjo, Watulimo)", pattern: /trenggalek|kojur|gemaharjo|watulimo/i },
  { id: "E4", label: "Banjir-longsor Kab. Padang Pariaman", pattern: /padang pariaman/i },
  { id: "E5", label: "Banjir Kab. Bima (Madapangga)", pattern: /madapangga|kabupaten bima|\bbima\b/i },
  { id: "E6", label: "Banjir Kab. Dompu", pattern: /\bdompu\b/i },
];

interface QueryStat {
  id: string;
  name: string;
  status: "ok" | "gagal";
  fetched: number;
  vocabPass: number;
  fresh: number;
  accepted: number;
  geocoded: number;
  rejectedByCode: Record<string, number>;
}

interface EventStat {
  id: string;
  label: string;
  matched: number;
  passedGate: number;
}

function isGoogleNews(def: LiveSourceDef): boolean {
  return def.url.startsWith("https://news.google.com/rss/search");
}

interface BnpbProbe {
  reachable: boolean;
  httpStatus: number | null;
  latencyMs: number | null;
  features: number;
  newestEventIso: string | null;
  fieldNames: string[];
  note: string;
}

/** H-2: probe tunggal ArcGIS BNPB (satu permintaan, timeout 6 dtk); hanya angka dan NAMA kolom, bukan isi baris. */
async function probeBnpb(): Promise<BnpbProbe> {
  const started = Date.now();
  try {
    const res = await fetch(BNPB_GEOPORTAL_URL, { headers: buildFeedRequestHeaders(), signal: AbortSignal.timeout(6000) });
    const latencyMs = Date.now() - started;
    if (!res.ok) return { reachable: false, httpStatus: res.status, latencyMs, features: 0, newestEventIso: null, fieldNames: [], note: `HTTP ${res.status}` };
    const json = (await res.json()) as { features?: Array<{ attributes?: Record<string, unknown> }> };
    const features = Array.isArray(json.features) ? json.features : [];
    const fieldNames = features.length > 0 ? Object.keys(features[0].attributes ?? {}) : [];
    let newest: number | null = null;
    for (const f of features) {
      const attrs = f.attributes ?? {};
      for (const key of ["tanggal", "Tanggal", "tgl_kejadian", "TGL_KEJADIAN"]) {
        const v = attrs[key];
        const ms = typeof v === "number" ? (v > 1e12 ? v : v * 1000) : typeof v === "string" ? Date.parse(v) : NaN;
        if (Number.isFinite(ms)) newest = newest === null ? ms : Math.max(newest, ms);
      }
    }
    return {
      reachable: true,
      httpStatus: res.status,
      latencyMs,
      features: features.length,
      newestEventIso: newest === null ? null : new Date(newest).toISOString(),
      fieldNames,
      note: features.length === 0 ? "respons kosong" : "ok",
    };
  } catch (error) {
    return { reachable: false, httpStatus: null, latencyMs: Date.now() - started, features: 0, newestEventIso: null, fieldNames: [], note: error instanceof Error ? error.name : "galat" };
  }
}

async function main(): Promise<void> {
  const noWrite = process.argv.includes("--no-write");
  const label = process.argv.find((a) => a.startsWith("--label="))?.slice("--label=".length) ?? "pengukuran";
  const feeds = LIVE_SOURCE_REGISTRY.filter((s) => s.enabled && s.availability === "tersedia" && hasFeedSpec(s));
  const google = feeds.filter(isGoogleNews);
  const others = feeds.filter((s) => !isGoogleNews(s));
  const targets = [...google, ...others];

  const startedAt = new Date().toISOString();
  const results = await fetchRegistryFeeds(targets, {});
  const anyOk = results.some((r) => r.ok);
  if (!anyOk) {
    console.log("[audit:coverage] jaringan/umpan tidak terjangkau dari mesin ini; tidak ada pengukuran yang dapat dibuat.");
    console.log("[audit:coverage] Ini bukan kegagalan kode. Jalankan ulang saat terhubung internet.");
    return;
  }

  const bnpb = await probeBnpb();
  const clockMs = Date.now();
  const queryStats: QueryStat[] = [];
  const eventStats = new Map<string, EventStat>(EVENT_PROBES.map((e) => [e.id, { id: e.id, label: e.label, matched: 0, passedGate: 0 }]));
  const seenForEvents = new Set<string>();

  for (let i = 0; i < targets.length; i += 1) {
    const def = targets[i];
    const res = results[i];
    const items = Array.isArray(res.value) ? res.value : [];
    const stat: QueryStat = {
      id: def.id,
      name: def.name,
      status: res.ok ? "ok" : "gagal",
      fetched: items.length,
      vocabPass: 0,
      fresh: 0,
      accepted: 0,
      geocoded: 0,
      rejectedByCode: {},
    };
    for (const item of items) {
      const combined = `${item.title} ${item.description}`;
      const vocab = hasHazardVocabulary(combined);
      if (vocab) stat.vocabPass += 1;
      const fresh =
        assessNewsItemFreshness(
          { title: item.title, description: item.description, publisher: item.publisher, pubDate: item.pubDate },
          clockMs
        ).status !== "kedaluwarsa";
      if (vocab && fresh) stat.fresh += 1;
      let passed = false;
      if (vocab && fresh) {
        const relevance = evaluateNewsRelevance({
          title: item.title,
          description: item.description,
          sourceUrl: item.link || undefined,
          publisher: item.publisher,
          sourceType: "BERITA",
        });
        const geo = geocodeCleanNewsText(item.title, item.description, item.publisher);
        if (relevance.accepted) stat.accepted += 1;
        else stat.rejectedByCode[relevance.rejectCode ?? "LAINNYA"] = (stat.rejectedByCode[relevance.rejectCode ?? "LAINNYA"] ?? 0) + 1;
        if (relevance.accepted && geo) {
          stat.geocoded += 1;
          passed = true;
        }
      }
      // Jejak enam kejadian — dihitung sekali per butir unik lintas umpan (kunci = judul bersih).
      const clean = stripPublisherFromNewsText(item.title, item.publisher) || item.title;
      const key = clean.toLowerCase();
      if (!seenForEvents.has(key)) {
        seenForEvents.add(key);
        for (const probe of EVENT_PROBES) {
          if (probe.pattern.test(combined)) {
            const e = eventStats.get(probe.id) as EventStat;
            e.matched += 1;
            if (passed) e.passedGate += 1;
          }
        }
      }
    }
    queryStats.push(stat);
  }

  const lines: string[] = [];
  lines.push(`## Potret ${label} — ${startedAt}`);
  lines.push("");
  lines.push(
    `Umpan diambil sekali: ${targets.length} (Google News ${google.length}, lainnya ${others.length}); berhasil ${queryStats.filter((q) => q.status === "ok").length}.`
  );
  lines.push("");
  lines.push("| Umpan | Status | Butir | Lolos prasaring | Segar | Lolos saringan | Lolos geocode | Ditolak per alasan |");
  lines.push("|---|---|---:|---:|---:|---:|---:|---|");
  for (const q of queryStats) {
    const reasons = Object.entries(q.rejectedByCode)
      .map(([code, n]) => `${code}: ${n}`)
      .join("; ");
    lines.push(`| ${q.id} | ${q.status} | ${q.fetched} | ${q.vocabPass} | ${q.fresh} | ${q.accepted} | ${q.geocoded} | ${reasons || "-"} |`);
  }
  lines.push("");
  lines.push(
    `H-2 — ArcGIS BNPB (satu permintaan): ${bnpb.reachable ? "terjangkau" : "TIDAK terjangkau"} (${bnpb.note}); HTTP ${bnpb.httpStatus ?? "-"}; latensi ${bnpb.latencyMs ?? "-"} ms; baris ${bnpb.features}; tanggal kejadian terbaru ${bnpb.newestEventIso ?? "tidak terbaca"}; kolom: ${bnpb.fieldNames.join(", ") || "-"}.`
  );
  lines.push("");
  lines.push("| Kejadian | Butir unik bercocok kata kunci wilayah | Di antaranya lolos saringan + geocode |");
  lines.push("|---|---:|---:|");
  for (const e of eventStats.values()) lines.push(`| ${e.id} ${e.label} | ${e.matched} | ${e.passedGate} |`);
  lines.push("");
  lines.push(
    "Catatan: pencocokan kejadian memakai kata kunci wilayah pada judul+cuplikan (bukan jaminan bahwa butir itu benar kejadian yang dimaksud); angka adalah potret satu waktu ambil."
  );
  const section = lines.join("\n");
  console.log(section);

  if (!noWrite) {
    const file = path.join(process.cwd(), "docs", "AUDIT-COVERAGE-N25.md");
    const header =
      "# AUDIT-COVERAGE-N25 — Cakupan berita nasional (Track G)\n\n> Dihasilkan `npm.cmd run audit:coverage` (manual, memakai jaringan, di luar `verify`). Hanya ringkasan angka; tidak ada salinan artikel. Potret satu waktu ambil, bukan jaminan.\n\n";
    const existing = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : header;
    fs.writeFileSync(file, `${existing.trimEnd()}\n\n${section}\n`, "utf8");
    console.log(`[audit:coverage] ringkasan ditambahkan ke ${path.relative(process.cwd(), file)}`);
  }
}

main().catch((error: unknown) => {
  console.error("[audit:coverage] galat tak terduga:", error instanceof Error ? error.message : error);
  process.exit(0);
});
