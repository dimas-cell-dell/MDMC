/**
 * N23-1 - komposer Briefing Pagi (MURNI & deterministik): `BriefingInput` -> daftar butir bersumber.
 * Aturan: tiap butir bertaut ke modul sumber; bagian tanpa data DITAHAN dengan alasan (bukan 0/NaN/kosong); Tingkat Siaga
 * internal (`Internal MDMC (usulan)`) dan Status Resmi tampil di kolom terpisah dan tidak pernah saling menyalin;
 * kapasitas `unknown` tidak dihitung tersedia. Semua angka berasal dari masukan (satu sumber), tidak diketik di sini.
 */
import { BRIEFING_SECTIONS, type Briefing, type BriefingInput, type BriefingItem, type BriefingSectionId, type HeldSection, type SiagaEntry, type SourceRef } from "./types";

export const INTERNAL_BADGE = "Internal MDMC (usulan)" as const;
export const OFFICIAL_COLUMN = "Status Resmi" as const;

export function fmtNum(value: number, maxFractionDigits = 0): string {
  return value.toLocaleString("id-ID", { maximumFractionDigits: maxFractionDigits });
}

function titleOf(section: BriefingSectionId): string {
  return BRIEFING_SECTIONS.find((entry) => entry.id === section)?.title ?? section;
}

function joinList(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} dan ${parts[parts.length - 1]}`;
}

/** Peringkat risiko deterministik: indeks risiko menurun, seri diurut nama wilayah. */
export function rankSiagaByRisk(siaga: readonly SiagaEntry[]): SiagaEntry[] {
  return siaga
    .filter((entry) => entry.riskIndex !== null)
    .slice()
    .sort((a, b) => (b.riskIndex ?? 0) - (a.riskIndex ?? 0) || a.kabupaten.localeCompare(b.kabupaten, "id"));
}

/** Tingkat tertinggi + wilayah yang mencapainya (urut nama). */
export function highestSiaga(siaga: readonly SiagaEntry[]): { levelLabel: string; kabupaten: string[] } | null {
  if (siaga.length === 0) return null;
  const order = ["normal", "waspada", "siaga", "awas"];
  const top = siaga.reduce((best, entry) => (order.indexOf(entry.level) > order.indexOf(best.level) ? entry : best), siaga[0]);
  const kabupaten = siaga
    .filter((entry) => entry.level === top.level)
    .map((entry) => entry.kabupaten)
    .sort((a, b) => a.localeCompare(b, "id"));
  return { levelLabel: top.levelLabel, kabupaten };
}

const SRC = {
  radar: { label: "Peta Radar", href: "/" },
  kejadian: { label: "Direktori Bencana", href: "/kejadian" },
  dampak: { label: "Dampak & Kebutuhan", href: "/dampak" },
  siaga: { label: "Tingkat Siaga", href: "/siaga" },
  kelas: { label: "Kelas Respons", href: "/kelas-respons" },
  qrd: { label: "Kapasitas & QRD", href: "/qrd" },
  sumberDaya: { label: "Registri Sumber Daya", href: "/sumber-daya" },
  arsip: { label: "Arsip & Pemulihan", href: "/arsip" },
  meal: { label: "Umpan Balik & Hoaks", href: "/meal" },
  sumberData: { label: "Sumber Data", href: "/sumber-data" },
} satisfies Record<string, SourceRef>;

type Built = { items: BriefingItem[]; held: HeldSection[] };

function hold(section: BriefingSectionId, reason: string): HeldSection {
  return { section, title: titleOf(section), reason };
}

function buildKeputusan(input: BriefingInput): Built {
  const d = input.decisions;
  if (!d) return { items: [], held: [] };
  if (d.items.length === 0) {
    return { items: [{ id: "keputusan-kosong", section: "keputusan_hari_ini", text: `${INTERNAL_BADGE}: ${d.emptyNote ?? "Belum ada hal yang perlu diputuskan."}`, sources: [SRC.kejadian] }], held: [] };
  }
  return {
    items: d.items.map((item) => ({
      id: `keputusan-${item.rank}`,
      section: "keputusan_hari_ini" as const,
      text: `${INTERNAL_BADGE} ${fmtNum(item.rank)}. [${item.priority}] ${item.headline}. Alasan: ${item.why}${item.numbersUnconfirmed ? " (angka belum terverifikasi)" : ""}`,
      sources: [{ label: "Kartu Tindakan (Detail Kejadian)", href: "/kejadian" }],
    })),
    held: [],
  };
}

function buildKejadian(input: BriefingInput): Built {
  const items: BriefingItem[] = [];
  const { incidents } = input;
  if (incidents.length > 0) {
    const shown = incidents.slice(0, 3).map((incident) => incident.title);
    const rest = incidents.length - shown.length;
    items.push({
      id: "kejadian-aktif",
      section: "kejadian",
      text: `Kejadian aktif: ${fmtNum(incidents.length)} — ${joinList(shown)}${rest > 0 ? `, dan ${fmtNum(rest)} lainnya` : ""}.`,
      sources: [SRC.radar, SRC.kejadian],
    });
  } else {
    items.push({ id: "kejadian-aktif", section: "kejadian", text: "Belum ada kejadian aktif yang tercatat pada pembaruan ini.", sources: [SRC.radar, SRC.kejadian] });
  }
  const withImpact = incidents.filter((incident) => incident.impact);
  if (withImpact.length > 0) {
    for (const incident of withImpact.slice(0, 3)) {
      const impact = incident.impact!;
      const detail = impact.hasNumber && impact.citations.length > 0 ? impact.citations.map((c) => c.line).join("; ") : "belum ada angka dampak yang bersumber (bukan nol)";
      items.push({
        id: `kejadian-dampak-live-${incident.id}`,
        section: "kejadian",
        text: `Dampak ${incident.title}: ${impact.hasNumber ? impact.headlineText : "Belum ada angka dampak"} — ${detail}.`,
        sources: [SRC.kejadian],
      });
    }
  }
  if (input.impact) {
    items.push({
      id: "kejadian-dampak",
      section: "kejadian",
      text: `Dampak terhitung di ${joinList(input.impact.kabupatenList)}: ${fmtNum(input.impact.affected)} orang terdampak dan ${fmtNum(input.impact.displaced)} mengungsi (SIMULASI).`,
      sources: [SRC.dampak],
    });
  }
  if (input.unverifiedCount !== null && input.unverifiedCount > 0) {
    items.push({
      id: "kejadian-verifikasi",
      section: "kejadian",
      text: `${fmtNum(input.unverifiedCount)} laporan masih menunggu verifikasi dan belum dianggap terkonfirmasi.`,
      sources: [SRC.kejadian],
    });
  }
  const night = input.overnight;
  if (night?.kind === "live") {
    const text =
      night.newCount === 0 && night.updatedCount === 0
        ? `Tidak ada kejadian baru atau pembaruan dalam ${fmtNum(night.windowHours)} jam terakhir.`
        : `Dalam ${fmtNum(night.windowHours)} jam terakhir: ${night.newCount === 0 ? "tidak ada kejadian baru" : `${fmtNum(night.newCount)} kejadian baru`} dan ${night.updatedCount === 0 ? "tidak ada pembaruan" : `${fmtNum(night.updatedCount)} kejadian diperbarui`}.`;
    items.push({ id: "kejadian-perubahan", section: "kejadian", text, sources: [SRC.kejadian] });
  } else if (night?.kind === "sim") {
    const beat = night.lastBeat && night.lastBeat !== "init" ? `; peristiwa terbaru: ${night.lastBeat}` : "";
    items.push({
      id: "kejadian-perubahan",
      section: "kejadian",
      text: `Jam dunia simulasi ${input.worldHhmm ?? ""} WIB: ${fmtNum(night.totalEvents)} peristiwa dunia tercatat${beat}.`.replace("simulasi  WIB", "simulasi WIB"),
      sources: [SRC.radar],
    });
  }
  return { items, held: [] };
}

function buildSiagaResmi(input: BriefingInput): Built {
  const top = highestSiaga(input.siaga);
  const cls = input.responseClass;
  const internalParts: string[] = [];
  if (top) internalParts.push(`Tingkat Siaga tertinggi: ${top.levelLabel} di ${joinList(top.kabupaten)}.`);
  else internalParts.push("Belum ada usulan Tingkat Siaga internal: data hujan atau hidrologi belum tersedia.");
  if (cls.value === null) {
    internalParts.push("Kelas Respons belum diusulkan pada mode ini.");
  } else if (cls.value === "PANTAU") {
    internalParts.push("Kelas Respons: masih Pantau (belum ada Kelas C/B/A yang disahkan).");
  } else {
    const ratio = cls.rasioDaerahPct === null ? "" : ` (rasio kecukupan daerah ${fmtNum(cls.rasioDaerahPct)} persen)`;
    internalParts.push(`Kelas Respons ${cls.value}${ratio}.`);
  }
  const internalText = internalParts.join(" ");
  const officialText =
    input.official.entries.length > 0
      ? input.official.entries.map((entry) => `${entry.agency}: ${entry.text} (${entry.scope})`).join("; ") + "."
      : input.official.note;
  return {
    items: [
      {
        id: "siaga-resmi",
        section: "siaga_resmi",
        text: `${INTERNAL_BADGE}: ${internalText} ${OFFICIAL_COLUMN} pemerintah (kolom terpisah): ${officialText}`,
        sources: [SRC.siaga, SRC.kelas],
        internal: { badge: INTERNAL_BADGE, text: internalText },
        official: { columnTitle: OFFICIAL_COLUMN, text: officialText },
      },
    ],
    held: [],
  };
}

function buildRisiko(input: BriefingInput): Built {
  const ranked = rankSiagaByRisk(input.siaga).slice(0, 3);
  if (ranked.length > 0) {
    const list = ranked.map((entry) => `${entry.kabupaten} (indeks ${fmtNum(entry.riskIndex ?? 0, 1)}, ${(entry.riskCategory ?? "").toLowerCase()})`);
    return {
      items: [
        {
          id: "risiko-wilayah",
          section: "wilayah_risiko",
          text: `Wilayah paling berisiko menurut indeks risiko internal (usulan): ${joinList(list)}.`,
          sources: [SRC.siaga],
          basis: ranked[0].basis,
        },
      ],
      held: [],
    };
  }
  const hydro = input.hydro?.basins.filter((basin) => basin.fresh && basin.rainMm1h !== null) ?? [];
  if (hydro.length > 0) {
    const sorted = hydro.slice().sort((a, b) => (b.rainMm1h ?? 0) - (a.rainMm1h ?? 0) || a.river.localeCompare(b.river, "id"));
    const list = sorted.slice(0, 3).map((basin) => `${basin.river} (${basin.kabupaten}, ${fmtNum(basin.rainMm1h ?? 0, 1)} mm per jam)`);
    return {
      items: [
        {
          id: "risiko-wilayah",
          section: "wilayah_risiko",
          text: `DAS dengan hujan 1 jam tertinggi (analisis model, bukan pos hujan): ${joinList(list)}.`,
          sources: [SRC.radar],
          basis: "Peringkat menurut curah hujan 1 jam hasil analisis model; bukan status resmi.",
        },
      ],
      held: [],
    };
  }
  return { items: [], held: [hold("wilayah_risiko", "Belum ada data hujan atau indeks risiko yang dapat diperingkat pada mode ini.")] };
}

function buildKapasitas(input: BriefingInput): Built {
  const { unknownCount, totalCount } = input.capacity;
  if (unknownCount === null || totalCount === null || totalCount === 0) {
    return { items: [], held: [hold("kapasitas", "Belum ada entri kapasitas yang terdata pada mode ini.")] };
  }
  const text =
    unknownCount > 0
      ? `${fmtNum(unknownCount)} dari ${fmtNum(totalCount)} unit/aset berstatus kapasitas unknown dan perlu dikonfirmasi; tidak dihitung tersedia dan tidak menurunkan Kelas Respons.`
      : `Seluruh ${fmtNum(totalCount)} unit/aset terdata memiliki kapasitas yang terkonfirmasi.`;
  return { items: [{ id: "kapasitas-unknown", section: "kapasitas", text, sources: [SRC.qrd, SRC.sumberDaya] }], held: [] };
}

function buildTindakLanjut(input: BriefingInput): Built {
  const base = buildOverdueFollowUps(input);
  const actions = input.meetingActions ?? [];
  if (actions.length === 0) return base;
  const shown = actions.slice(0, 3).map((entry) => `${entry.text} — ${entry.ownerTitle}, tenggat ${entry.dueDate}`);
  const rest = actions.length - shown.length;
  return {
    items: [
      ...base.items,
      {
        id: "tindak-lanjut-rapat",
        section: "tindak_lanjut",
        text: `${fmtNum(actions.length)} tindak lanjut rapat harian (disahkan) belum selesai: ${shown.join("; ")}${rest > 0 ? `; dan ${fmtNum(rest)} lainnya` : ""}.`,
        sources: [{ label: "Rapat Harian", href: "/rapat" }],
      },
    ],
    held: base.held,
  };
}

function buildOverdueFollowUps(input: BriefingInput): Built {
  const list = input.followUps;
  if (list === null) {
    return { items: [], held: [hold("tindak_lanjut", "Sumber tindak lanjut (AAR dan notulen) belum tersedia pada mode ini.")] };
  }
  if (list.length === 0) {
    return { items: [{ id: "tindak-lanjut", section: "tindak_lanjut", text: "Tidak ada tindak lanjut yang melewati tenggat.", sources: [SRC.arsip] }], held: [] };
  }
  const shown = list.slice(0, 3).map((entry) => `${entry.text} — ${entry.ownerTitle}, tenggat ${entry.dueDate}`);
  const rest = list.length - shown.length;
  const sources: SourceRef[] = [];
  for (const entry of list.slice(0, 3)) {
    if (!sources.some((source) => source.href === entry.href)) sources.push({ label: `Tindak lanjut: ${entry.incidentTitle}`, href: entry.href });
  }
  sources.push(SRC.arsip);
  return {
    items: [
      {
        id: "tindak-lanjut",
        section: "tindak_lanjut",
        text: `${fmtNum(list.length)} tindak lanjut melewati tenggat: ${shown.join("; ")}${rest > 0 ? `; dan ${fmtNum(rest)} lainnya` : ""}.`,
        sources,
      },
    ],
    held: [],
  };
}

function buildHoaks(input: BriefingInput): Built {
  const list = input.hoaxes;
  if (list === null) {
    return { items: [], held: [hold("hoaks", "Belum ada sumber hoaks pada mode ini; hoaks dikelola di Umpan Balik & Hoaks setelah dilaporkan.")] };
  }
  if (list.length === 0) {
    return { items: [{ id: "hoaks-aktif", section: "hoaks", text: "Tidak ada hoaks aktif yang tercatat.", sources: [SRC.meal] }], held: [] };
  }
  const shown = list.map((entry) => `"${entry.title}" lewat ${entry.channel}`);
  return {
    items: [
      {
        id: "hoaks-aktif",
        section: "hoaks",
        text: `${fmtNum(list.length)} hoaks aktif: ${joinList(shown)}. Klarifikasi mengikuti kanal dan status resmi.`,
        sources: [SRC.meal],
      },
    ],
    held: [],
  };
}

function buildCuaca(input: BriefingInput): Built {
  if (input.hydro === null && input.deadSources === null) {
    return {
      items: [],
      held: [hold("cuaca_hidrologi", input.mode === "simulation" ? "Bagian ini memakai data cuaca dan hidrologi nyata sehingga hanya tersedia di Mode Live." : "Belum ada pembacaan hidrologi tersimpan maupun status sumber pada Mode Live.")],
    };
  }
  const items: BriefingItem[] = [];
  const held: HeldSection[] = [];
  if (input.hydro) {
    const fresh = input.hydro.basins.filter((basin) => basin.fresh && basin.rainMm1h !== null);
    if (fresh.length > 0) {
      const list = fresh.map((basin) => `${basin.river}: ${fmtNum(basin.rainMm1h ?? 0, 1)} mm${basin.internalLevelLabel ? ` (usulan internal ${basin.internalLevelLabel})` : ""}`);
      items.push({
        id: "cuaca-hujan",
        section: "cuaca_hidrologi",
        text: `Hujan 1 jam (analisis model, bukan pos hujan): ${list.join("; ")}.`,
        sources: [SRC.radar],
      });
    } else {
      items.push({
        id: "cuaca-hujan",
        section: "cuaca_hidrologi",
        text: "Pembacaan hujan dan debit tersimpan belum ada atau sudah tidak segar; buka Pemantauan Dini di Peta Radar untuk memperbarui.",
        sources: [SRC.radar],
      });
    }
  }
  if (input.deadSources) {
    items.push({
      id: "cuaca-sumber",
      section: "cuaca_hidrologi",
      text:
        input.deadSources.length === 0
          ? "Seluruh sumber data terpantau merespons."
          : `${fmtNum(input.deadSources.length)} sumber data tidak merespons: ${joinList(input.deadSources.map((source) => `${source.name} (${source.status})`))}.`,
      sources: [SRC.sumberData],
    });
  }
  return { items, held };
}

export function composeBriefing(input: BriefingInput): Briefing {
  const parts = [buildKeputusan(input), buildKejadian(input), buildSiagaResmi(input), buildRisiko(input), buildKapasitas(input), buildTindakLanjut(input), buildHoaks(input), buildCuaca(input)];
  const items = parts.flatMap((part) => part.items);
  return {
    mode: input.mode,
    dataLabel: input.mode === "live" ? "LIVE" : "SIMULASI",
    generatedAt: input.nowIso,
    title: input.mode === "live" ? "Briefing Pagi Ketua MDMC — Mode Live" : "Briefing Pagi Ketua MDMC — Mode Simulasi",
    items,
    held: parts.flatMap((part) => part.held),
    sentences: items.map((item) => item.text),
  };
}
