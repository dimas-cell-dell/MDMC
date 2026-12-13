/**
 * N25-8 - mesin aturan deterministik Kartu Tindakan MDMC per kejadian Live (prompt N25 §3.9, aturan A0-A12).
 *
 * Fungsi murni: tidak membaca jam sistem (waktu disuntikkan `nowMs`), tidak memakai acak, tidak memanggil jaringan/LLM.
 * Seluruh angka berasal dari `ImpactAssessment`/registri yang disuntikkan; hasil selalu Koordinasi atau tugas internal
 * (tidak pernah Instruksi) dan berlabel "Internal MDMC (usulan)".
 */
import type { ImpactAssessment, ImpactBasis, ImpactField, ImpactValue } from "@/lib/live/impact/impactTypes";
import { loadActionRules, threshold, type ActionRuleSet } from "./actionRules";
import { buildCard, clip, NO_BASIS, sortActionCards, type BasisResolver, type CardContext } from "./cardFactory";
import { type ActionCard, type ActionFigure, type ActionPriority, type ActionWho } from "./actionTypes";
import { buildDraftMessage, formatNumber, formatRange, unverifiedNote } from "./messageTemplates";
import { computeBasicNeeds, computeVulnerableGroups, type PeopleRange } from "./needsCalculator";

export interface ActionIncidentInput {
  id: string;
  hazard: string;
  title: string;
  /** Ringkasan teks (dipakai mendeteksi akses terputus, A6). */
  summary?: string;
  provinceName?: string;
  kabupatenNames: string[];
  /** Wilayah hilir/terdampak lanjutan (A7). */
  downstreamNames?: string[];
  lifecycleStatus?: string;
  trustTier?: "TIER_1_OTORITAS" | "TIER_2_TERKONFIRMASI" | "TIER_3_PERLU_VERIFIKASI";
  /** true bila seluruh angka hanya dari media (tanpa sumber resmi/relawan terverifikasi). */
  mediaOnly?: boolean;
  impact?: ImpactAssessment;
}

export interface RegistryEntryInput {
  unitLabel: string;
  kind: string;
  qty: number;
  status: "tersedia" | "bertugas" | "tidak_tersedia";
  updatedAt: string;
}

export interface EarlyWarningInput {
  id: string;
  kind: "BMKG" | "HIDRO";
  areaNames: string[];
  level: string;
  leadTimeHours?: number | null;
  isModel: boolean;
  issuedAt: string;
  sourceName: string;
}

export interface ActionEngineInput {
  incident: ActionIncidentInput;
  nowMs: number;
  rules?: ActionRuleSet;
  registry?: RegistryEntryInput[];
  staleHours?: number;
  warnings?: EarlyWarningInput[];
  resolveBasis?: BasisResolver;
}

const DEFAULT_STALE_HOURS = 72;

const RANK: Record<ImpactBasis, number> = { RESMI: 4, DILAPORKAN: 3, TURUNAN: 2, MODEL: 1, TIDAK_ADA: 0 };
const isDerived = (b: ImpactBasis): boolean => b === "TURUNAN" || b === "MODEL";

const FIELD_LABEL: Partial<Record<ImpactField, string>> = {
  rtTerdampak: "RT terdampak",
  kkTerdampak: "KK terdampak",
  jiwaTerdampak: "jiwa terdampak",
  mengungsiKk: "KK mengungsi",
  mengungsiJiwa: "jiwa mengungsi",
  meninggal: "meninggal",
  lukaLuka: "luka-luka",
  hilang: "hilang",
  rumahTerdampak: "rumah terdampak",
  rumahRusak: "rumah rusak",
  tinggiAirCm: "tinggi air",
};

const UNIT_LABEL: Record<string, string> = {
  rt: "RT", rw: "RW", kk: "KK", jiwa: "jiwa", rumah: "rumah", desa: "desa", dusun: "dusun", kecamatan: "kecamatan", cm: "cm", unit: "unit", ha: "ha",
};

function val(impact: ImpactAssessment | undefined, field: ImpactField): ImpactValue | undefined {
  const v = impact?.fields[field];
  return v && v.basis !== "TIDAK_ADA" ? v : undefined;
}

function textOf(v: ImpactValue): string {
  return `${formatRange(v.min, v.max)} ${UNIT_LABEL[v.unit] ?? v.unit}`;
}

function figureOf(field: ImpactField, v: ImpactValue): ActionFigure {
  return {
    field,
    valueText: textOf(v),
    basis: v.basis,
    asOf: v.asOf,
    sourceName: v.evidence[0]?.sourceName ?? "penilaian dampak MDMC",
  };
}

function hazardLabel(hazard: string): string {
  return hazard.replace(/_/g, " ");
}

interface Geo {
  region: string;
  bpbd: string;
  mdmcDaerah: string;
  pdm: string;
}

function geoOf(inc: ActionIncidentInput): Geo {
  const kab = inc.kabupatenNames[0]?.trim() || "";
  const prov = inc.provinceName?.trim() || "";
  const region = clip(kab && prov && kab !== prov ? `${kab}, ${prov}` : kab || prov || "wilayah terdampak", 60);
  const bpbd = kab ? `BPBD ${kab}` : prov ? `BPBD Provinsi ${prov.replace(/^Provinsi /i, "")}` : "BPBD setempat";
  const mdmcDaerah = kab ? `MDMC Daerah ${kab}` : prov ? `MDMC Wilayah ${prov.replace(/^Provinsi /i, "")}` : "MDMC setempat";
  const pdm = kab ? `Pimpinan Daerah Muhammadiyah (PDM) ${kab}` : prov ? `Pimpinan Wilayah Muhammadiyah (PWM) ${prov.replace(/^Provinsi /i, "")}` : "Pimpinan Muhammadiyah setempat";
  return { region, bpbd, mdmcDaerah, pdm };
}

const OWNER = "Pusdalops MDMC";

const internalWho = (): ActionWho => ({ ownerUnit: OWNER, channel: "INTERNAL" });
const coordWho = (counterpart: string): ActionWho => ({ ownerUnit: OWNER, counterpart, channel: "KOORDINASI" });

const ACCESS_CUT = /\b(putus|terputus|terisolir|terisolasi|akses (?:jalan )?(?:tertutup|terputus)|jalan tertutup)\b/i;

export function detectAccessCut(text: string): boolean {
  return ACCESS_CUT.test(text);
}

function versionKey(impact: ImpactAssessment | undefined, fields: ImpactField[]): string {
  return fields
    .map((f) => {
      const v = val(impact, f);
      return v ? `${f}:${v.min}-${v.max}:${v.basis}:${v.phase}` : `${f}:-`;
    })
    .join("|");
}

function minConfidence(impact: ImpactAssessment | undefined, fields: ImpactField[]): number | null {
  const confs = fields.map((f) => val(impact, f)?.confidence).filter((c): c is number => typeof c === "number");
  return confs.length ? Math.min(...confs) : null;
}

function summarizeCapacity(registry: RegistryEntryInput[] | undefined, nowMs: number, staleHours: number): { fresh: number; unknown: number } {
  let fresh = 0;
  let unknown = 0;
  for (const e of registry ?? []) {
    const age = (nowMs - Date.parse(e.updatedAt)) / 3_600_000;
    const stale = !Number.isFinite(age) || age > staleHours;
    if (stale) unknown += e.qty;
    else if (e.status === "tersedia") fresh += e.qty;
  }
  return { fresh, unknown };
}

export { sortActionCards };

const SCALE_FIELDS: ImpactField[] = ["kkTerdampak", "jiwaTerdampak", "mengungsiKk", "mengungsiJiwa"];
const SMALL_FIELDS: ImpactField[] = [
  ...SCALE_FIELDS, "rumahTerdampak", "rumahTerendam", "rumahRusak", "rumahRusakRingan", "rumahRusakSedang", "rumahRusakBerat", "rumahHanyut",
];
const CASUALTY_FIELDS: ImpactField[] = ["meninggal", "hilang", "lukaLuka"];

export function generateIncidentActionCards(input: ActionEngineInput): ActionCard[] {
  const inc = input.incident;
  // A12: penolakan manusia "bukan bencana alam" menutup seluruh kartu kejadian.
  if (inc.lifecycleStatus === "DITOLAK_NON_KEJADIAN") return [];

  const rules = input.rules ?? loadActionRules();
  const ctx: CardContext = { nowMs: input.nowMs, rules, resolveBasis: input.resolveBasis ?? (() => NO_BASIS) };
  const impact = inc.impact;
  const geo = geoOf(inc);
  const hazard = hazardLabel(inc.hazard);
  const staleHours = input.staleHours ?? DEFAULT_STALE_HOURS;
  const out: ActionCard[] = [];
  const derivedDrivers = new Set<ImpactField>();

  const presentFields = impact ? (Object.keys(impact.fields) as ImpactField[]).filter((f) => val(impact, f)) : [];
  const hasValues = presentFields.length > 0;

  // ---- A1 verifikasi dahulu
  const a1 = rules.aturan.A1!;
  const conflicts = impact?.conflicts.length ?? 0;
  const lowCompleteness = hasValues && impact!.completeness < threshold(a1, "kelengkapanDiBawah");
  const needsVerification = inc.mediaOnly === true || inc.trustTier === "TIER_3_PERLU_VERIFIKASI" || lowCompleteness || conflicts > 0;
  const missingBasics: string[] = [];
  if (!val(impact, "kkTerdampak") && !val(impact, "jiwaTerdampak")) missingBasics.push("Jumlah KK/jiwa terdampak belum ada");
  if (!val(impact, "mengungsiKk") && !val(impact, "mengungsiJiwa")) missingBasics.push("Jumlah pengungsi (KK/jiwa) belum dilaporkan");
  if (val(impact, "rtTerdampak") && !val(impact, "kkTerdampak") && !val(impact, "jiwaTerdampak")) missingBasics.push("Jumlah KK/jiwa di RT terdampak belum ada");

  if (needsVerification) {
    const reasons: string[] = [];
    if (inc.mediaOnly) reasons.push("angka hanya bersumber media");
    if (inc.trustTier === "TIER_3_PERLU_VERIFIKASI") reasons.push("tingkat kepercayaan sumber rendah (perlu verifikasi)");
    if (lowCompleteness) reasons.push("kelengkapan data rendah");
    if (conflicts > 0) reasons.push("ada angka yang bertentangan antar-sumber");
    const reportedLines = presentFields
      .filter((f) => FIELD_LABEL[f])
      .slice(0, 6)
      .map((f) => `${FIELD_LABEL[f]}: ${textOf(val(impact, f)!)} (laporan media, belum terverifikasi)`);
    const requestLines = [
      `Mohon konfirmasi apakah kejadian ${hazard} di ${geo.region} benar terjadi dan perkembangan terbarunya.`,
      ...(missingBasics.length ? missingBasics.map((m) => `Mohon informasi: ${m.replace(/ belum (ada|dilaporkan)$/, "")}.`) : []),
      ...(reportedLines.length ? ["Informasi awal yang kami terima:", ...reportedLines] : []),
    ];
    out.push(
      buildCard(ctx, "A1", {
        incidentId: inc.id,
        headline: `Verifikasi ${hazard} di ${geo.region} ke ${geo.bpbd} sebelum angka dipakai`,
        whyText: `Perlu verifikasi karena ${reasons.join("; ")}. ${unverifiedNote()}`,
        figures: presentFields.filter((f) => FIELD_LABEL[f]).slice(0, 6).map((f) => figureOf(f, val(impact, f)!)),
        who: coordWho(geo.bpbd),
        how: {
          kind: "permintaan_data",
          checklist: [
            "Buat tugas ground check ke relawan terdekat (tombol pada kartu).",
            `Kirim draf permintaan data ke ${geo.bpbd} lewat kotak keluar (DRY_RUN) setelah ada persetujuan penerima.`,
            "Bandingkan dengan sumber resmi/tier 1 sebelum angka dipakai sebagai dasar keputusan.",
          ],
          draftMessage: buildDraftMessage({ kind: "permintaan_data", counterpart: geo.bpbd, incidentLabel: `${hazard} di ${geo.region}`, lines: requestLines }),
        },
        missing: missingBasics,
        confidence: impact ? minConfidence(impact, presentFields) : null,
        numbersUnconfirmed: true,
        versionKey: `${versionKey(impact, presentFields)}|${reasons.length}|${conflicts}`,
        extraAffordances: ["ground_check"],
      })
    );
  }
  const unconfirmed = (drivers: ImpactField[]): boolean => needsVerification || drivers.some((f) => isDerived(val(impact, f)?.basis ?? "TIDAK_ADA"));
  const trackDerived = (drivers: ImpactField[]): void => {
    for (const f of drivers) if (isDerived(val(impact, f)?.basis ?? "TIDAK_ADA")) derivedDrivers.add(f);
  };

  // ---- A5 korban
  const casualtyDrivers = CASUALTY_FIELDS.filter((f) => (val(impact, f)?.max ?? 0) > 0);
  if (casualtyDrivers.length) {
    trackDerived(casualtyDrivers);
    const figs = casualtyDrivers.map((f) => figureOf(f, val(impact, f)!));
    out.push(
      buildCard(ctx, "A5", {
        incidentId: inc.id,
        headline: `Eskalasikan laporan korban di ${geo.region} ke pimpinan MDMC dan sampaikan ke ${geo.bpbd}`,
        whyText: `Ada laporan ${casualtyDrivers.map((f) => `${FIELD_LABEL[f]} ${textOf(val(impact, f)!)}`).join(", ")}. Pencarian dan pertolongan korban bukan kewenangan MDMC; MDMC menyampaikan informasi ke otoritas.${unconfirmed(casualtyDrivers) ? ` ${unverifiedNote()}` : ""}`,
        figures: figs,
        who: coordWho(geo.bpbd),
        how: {
          kind: "informasi",
          checklist: [
            "Eskalasi internal ke Ketua/Koordinator Pusdalops MDMC.",
            `Sampaikan informasi ke ${geo.bpbd} dan otoritas SAR (Basarnas) bila diperlukan.`,
            "Catat sumber dan waktu laporan; jangan menyebarkan nama korban.",
          ],
          draftMessage: buildDraftMessage({
            kind: "informasi",
            counterpart: geo.bpbd,
            incidentLabel: `${hazard} di ${geo.region}`,
            lines: casualtyDrivers.map((f) => `Laporan ${FIELD_LABEL[f]}: ${textOf(val(impact, f)!)} (${val(impact, f)!.basis.toLowerCase()}).`),
          }),
        },
        confidence: minConfidence(impact, casualtyDrivers),
        numbersUnconfirmed: unconfirmed(casualtyDrivers),
        versionKey: versionKey(impact, casualtyDrivers),
      })
    );
  }

  // ---- A7 peringatan dini
  const areas = [...inc.kabupatenNames, ...(inc.downstreamNames ?? [])].map((a) => a.trim().toLowerCase());
  const matchedWarnings = (input.warnings ?? [])
    .filter((w) => w.areaNames.some((n) => areas.includes(n.trim().toLowerCase())))
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, 3);
  for (const w of matchedWarnings) {
    const area = w.areaNames[0]!;
    const pdm = `Pimpinan Daerah Muhammadiyah (PDM) ${area}`;
    const lead = typeof w.leadTimeHours === "number" && Number.isFinite(w.leadTimeHours) ? `${formatNumber(w.leadTimeHours)} jam` : null;
    const modelNote = w.isModel ? " (model, bukan pengamatan)" : "";
    out.push(
      buildCard(ctx, "A7", {
        incidentId: inc.id,
        headline: `Sampaikan peringatan dini ${w.kind === "BMKG" ? "BMKG" : "hidrologi"} untuk ${area} ke ${pdm}`,
        whyText: `${w.sourceName} menerbitkan peringatan tingkat ${w.level} untuk wilayah yang sama atau hilir kejadian${modelNote}.${lead ? ` Perkiraan waktu tenggang ${lead}.` : " Waktu tenggang belum diketahui."}`,
        figures: [
          {
            field: "peringatan_dini",
            valueText: `tingkat ${w.level}${lead ? `, tenggang ${lead}` : ""}`,
            basis: w.isModel ? "MODEL" : "RESMI",
            asOf: w.issuedAt,
            sourceName: w.sourceName,
          },
        ],
        who: coordWho(pdm),
        how: {
          kind: "peringatan",
          checklist: [
            "Periksa kembali isi peringatan pada sumber aslinya.",
            `Sampaikan peringatan melalui jalur Pimpinan (${pdm}); MDMC tidak menghubungi cabang/ranting langsung.`,
            w.isModel ? "Sebutkan bahwa ini keluaran model, bukan pengamatan lapangan." : "Rujuk status resmi pada kolom Status Resmi, bukan status internal MDMC.",
          ],
          draftMessage: buildDraftMessage({
            kind: "peringatan",
            counterpart: pdm,
            incidentLabel: `peringatan dini untuk ${area}`,
            lines: [`${w.sourceName}: tingkat ${w.level}${modelNote}.`, lead ? `Perkiraan waktu tenggang ${lead}.` : "Waktu tenggang belum diketahui."],
          }),
        },
        confidence: null,
        numbersUnconfirmed: false,
        versionKey: `${w.id}|${w.level}|${w.leadTimeHours ?? "-"}`,
      })
    );
  }

  // ---- A2 / A2S kaji cepat
  const a2 = rules.aturan.A2!;
  const kkMin = threshold(a2, "kkMin");
  const jiwaMin = threshold(a2, "jiwaMin");
  const kkUrgent = threshold(a2, "kkMendesak");
  const jiwaUrgent = threshold(a2, "jiwaMendesak");
  const mengungsiGt = threshold(a2, "mengungsiLebihDari");
  const a2Drivers: ImpactField[] = [];
  if ((val(impact, "kkTerdampak")?.min ?? 0) >= kkMin) a2Drivers.push("kkTerdampak");
  if ((val(impact, "jiwaTerdampak")?.min ?? 0) >= jiwaMin) a2Drivers.push("jiwaTerdampak");
  for (const f of ["mengungsiKk", "mengungsiJiwa"] as const) if ((val(impact, f)?.max ?? 0) > mengungsiGt) a2Drivers.push(f);
  const urgent = (val(impact, "kkTerdampak")?.min ?? 0) >= kkUrgent || (val(impact, "jiwaTerdampak")?.min ?? 0) >= jiwaUrgent;
  if (a2Drivers.length) {
    trackDerived(a2Drivers);
    const hours = urgent ? a2.jamTenggatMendesak ?? a2.jamTenggat : a2.jamTenggat;
    out.push(
      buildCard(ctx, "A2", {
        incidentId: inc.id,
        headline: `Siapkan kaji cepat (Asesmen I-X) di ${geo.region} dalam ${hours} jam`,
        whyText: `Skala dampak memenuhi ambang kaji cepat: ${a2Drivers.map((f) => `${FIELD_LABEL[f]} ${textOf(val(impact, f)!)}`).join(", ")}.${unconfirmed(a2Drivers) ? ` ${unverifiedNote()}` : ""}`,
        figures: a2Drivers.map((f) => figureOf(f, val(impact, f)!)),
        who: internalWho(),
        how: {
          kind: "tugas_internal",
          checklist: [
            `Siapkan tim kaji cepat dari ${geo.mdmcDaerah} (Asesmen I-X) dan formulir lapangan.`,
            "Tentukan titik kumpul dan jalur aman menuju lokasi.",
            `Koordinasikan jadwal kunjungan dengan ${geo.bpbd} sebelum berangkat.`,
          ],
        },
        confidence: minConfidence(impact, a2Drivers),
        numbersUnconfirmed: unconfirmed(a2Drivers),
        versionKey: versionKey(impact, a2Drivers),
        ...(urgent ? { priority: "SEGERA" as ActionPriority, deadlineHours: hours } : {}),
      })
    );
  } else {
    const small = SMALL_FIELDS.filter((f) => (val(impact, f)?.max ?? 0) > threshold(rules.aturan.A2S!, "lebihDari"));
    if (small.length) {
      trackDerived(small);
      out.push(
        buildCard(ctx, "A2S", {
          incidentId: inc.id,
          headline: `Minta ${geo.mdmcDaerah} memantau kejadian skala kecil di ${geo.region} dan risiko susulannya`,
          whyText: `Dampak dilaporkan masih skala kecil: ${small.slice(0, 4).map((f) => `${FIELD_LABEL[f] ?? f} ${textOf(val(impact, f)!)}`).join(", ")}. Pantau risiko susulan (hujan lanjutan, retakan, longsor susulan).${unconfirmed(small) ? ` ${unverifiedNote()}` : ""}`,
          figures: small.slice(0, 4).map((f) => figureOf(f, val(impact, f)!)),
          who: coordWho(geo.mdmcDaerah),
          how: {
            kind: "informasi",
            checklist: [
              `Sampaikan informasi kejadian dan risiko susulan ke ${geo.mdmcDaerah}.`,
              "Mintalah kaji cepat ringan bila relawan setempat tersedia.",
              "Tinjau ulang kartu bila angka berubah.",
            ],
            draftMessage: buildDraftMessage({
              kind: "informasi",
              counterpart: geo.mdmcDaerah,
              incidentLabel: `${hazard} di ${geo.region}`,
              lines: [...small.slice(0, 4).map((f) => `${FIELD_LABEL[f] ?? f}: ${textOf(val(impact, f)!)}.`), "Mohon dipantau kemungkinan risiko susulan di sekitar lokasi."],
            }),
          },
          confidence: minConfidence(impact, small),
          numbersUnconfirmed: unconfirmed(small),
          versionKey: versionKey(impact, small),
        })
      );
    }
  }

  // ---- A3 / A4 pengungsi
  const jiwaP = val(impact, "mengungsiJiwa");
  const kkP = val(impact, "mengungsiKk");
  const displacedOk =
    !!jiwaP &&
    jiwaP.max > threshold(rules.aturan.A3!, "mengungsiJiwaLebihDari") &&
    (RANK[jiwaP.basis] >= 3 || (jiwaP.basis === "TURUNAN" && !!kkP && RANK[kkP.basis] >= 3));
  let needs: ReturnType<typeof computeBasicNeeds> | null = null;
  let people: PeopleRange | null = null;
  if (displacedOk && jiwaP) {
    people = { min: jiwaP.min, max: jiwaP.max };
    needs = computeBasicNeeds(people);
    const provisional = jiwaP.basis === "TURUNAN";
    trackDerived(["mengungsiJiwa"]);
    const drivers: ImpactField[] = ["mengungsiJiwa"];
    const peopleText = formatRange(jiwaP.min, jiwaP.max);
    out.push(
      buildCard(ctx, "A3", {
        incidentId: inc.id,
        headline: `Hitung${provisional ? " sementara" : ""} kebutuhan dasar ${peopleText} pengungsi di ${geo.region} dan tawarkan asistensi ke ${geo.bpbd}`,
        whyText: `${provisional ? "Perhitungan sementara: jumlah jiwa pengungsi masih turunan dari laporan KK, bukan angka pasti. " : ""}Kebutuhan dasar dihitung dari ${peopleText} jiwa pengungsi dengan standar Sphere 2018 (air, hunian, jamban: BERSUMBER); tenda dan makanan memakai asumsi.${unconfirmed(drivers) ? ` ${unverifiedNote()}` : ""}`,
        figures: [
          figureOf("mengungsiJiwa", jiwaP),
          ...needs.map((n) => ({
            field: n.key,
            valueText: `${formatRange(n.min, n.max)} ${n.unit}`,
            basis: n.basis,
            asOf: jiwaP.asOf,
            sourceName: n.standard,
          })),
        ],
        who: coordWho(geo.bpbd),
        how: {
          kind: "tawaran_asistensi",
          checklist: [
            provisional ? "Konfirmasi jumlah jiwa pengungsi ke BPBD sebelum menyiapkan logistik." : "Cocokkan jumlah pengungsi dengan data posko terbaru.",
            "Tawarkan asistensi pada kebutuhan yang belum tertutup (air, hunian, sanitasi).",
            "Perbarui perhitungan saat angka pengungsi berubah.",
          ],
          draftMessage: buildDraftMessage({
            kind: "tawaran_asistensi",
            counterpart: geo.bpbd,
            incidentLabel: `${hazard} di ${geo.region}`,
            lines: [
              `Perkiraan${provisional ? " sementara" : ""} pengungsi: ${peopleText} jiwa.`,
              ...needs.slice(0, 3).map((n) => `${n.label}: ${formatRange(n.min, n.max)} ${n.unit} (${n.standard}).`),
              "Mohon informasi kebutuhan yang belum tertutup agar asistensi dapat disesuaikan.",
            ],
          }),
        },
        confidence: minConfidence(impact, drivers),
        numbersUnconfirmed: unconfirmed(drivers),
        versionKey: versionKey(impact, ["mengungsiJiwa", "mengungsiKk"]),
      })
    );

    const a4 = rules.aturan.A4!;
    const groups = computeVulnerableGroups(people, a4.proporsiRentan, a4.rentangAsumsi);
    out.push(
      buildCard(ctx, "A4", {
        incidentId: inc.id,
        headline: `Pastikan layanan kelompok rentan untuk ${peopleText} pengungsi di ${geo.region}`,
        whyText: `Perkiraan kelompok rentan memakai proporsi asumsi (bukan data), rentang +/-${Math.round((a4.rentangAsumsi ?? 0) * 100)}%.${unconfirmed(drivers) ? ` ${unverifiedNote()}` : ""}`,
        figures: groups.map((g) => ({
          field: g.key,
          valueText: `${formatRange(g.min, g.max)} jiwa`,
          basis: "ASUMSI" as const,
          asOf: jiwaP.asOf,
          sourceName: `proporsi asumsi ${formatNumber(g.fraction * 100)}% (src/lib/engines/impact.ts)`,
        })),
        who: internalWho(),
        how: {
          kind: "tugas_internal",
          checklist: [
            "Siapkan ruang ramah anak/ibu-bayi dan akses bagi lansia serta penyandang disabilitas di posko.",
            "Minta data terpilah (usia, kondisi khusus) dari posko; ganti perkiraan asumsi dengan data nyata.",
          ],
        },
        confidence: minConfidence(impact, drivers),
        numbersUnconfirmed: unconfirmed(drivers),
        versionKey: versionKey(impact, ["mengungsiJiwa"]),
      })
    );
  }

  // ---- A6 akses terputus
  if (detectAccessCut(`${inc.title} ${inc.summary ?? ""}`)) {
    out.push(
      buildCard(ctx, "A6", {
        incidentId: inc.id,
        headline: `Koordinasikan rute logistik alternatif ke ${geo.region} bersama ${geo.bpbd}`,
        whyText: "Laporan menyebut akses terputus/terisolir. Rute alternatif harus dikonfirmasi otoritas setempat.",
        figures: [],
        who: coordWho(geo.bpbd),
        how: {
          kind: "informasi",
          checklist: [
            `Tanyakan rute dan moda alternatif (darat, perahu, udara) ke ${geo.bpbd}.`,
            "Jangan menjanjikan kapasitas unit yang berstatus unknown; hanya sebut kapasitas segar.",
            "Perbarui informasi akses secara berkala.",
          ],
          draftMessage: buildDraftMessage({
            kind: "informasi",
            counterpart: geo.bpbd,
            incidentLabel: `akses menuju ${geo.region}`,
            lines: ["Kami menerima laporan akses terputus.", "Mohon informasi rute alternatif dan kondisi akses terkini agar dukungan logistik dapat direncanakan."],
          }),
        },
        confidence: null,
        numbersUnconfirmed: false,
        versionKey: `${inc.id}|akses`,
      })
    );
  }

  // ---- A9 kebutuhan vs registri
  if (needs && people && input.registry !== undefined) {
    const tentNeed = needs.find((n) => n.key === "tenda")!;
    const tentEntries = input.registry.filter((e) => e.kind === "tenda");
    const cap = summarizeCapacity(tentEntries, input.nowMs, staleHours);
    const needText = formatRange(tentNeed.min, tentNeed.max);
    out.push(
      buildCard(ctx, "A9", {
        incidentId: inc.id,
        headline: `Bandingkan kebutuhan tenda dengan registri sumber daya untuk ${geo.region}`,
        whyText: tentEntries.length
          ? `Kebutuhan: butuh ${needText} tenda (asumsi); terdaftar tersedia segar ${formatNumber(cap.fresh)}; unknown ${formatNumber(cap.unknown)} (tidak dihitung tersedia).`
          : `Kebutuhan: butuh ${needText} tenda (asumsi); belum ada data registri tenda sehingga ketersediaan belum dapat dihitung.`,
        figures: [
          { field: "kebutuhan_tenda", valueText: `${needText} unit`, basis: "ASUMSI", asOf: val(impact, "mengungsiJiwa")!.asOf, sourceName: tentNeed.standard },
          { field: "tenda_tersedia_segar", valueText: `${formatNumber(cap.fresh)} unit`, basis: "REGISTRI", asOf: new Date(input.nowMs).toISOString(), sourceName: "Registri sumber daya" },
          { field: "tenda_unknown", valueText: `${formatNumber(cap.unknown)} unit (tidak dihitung)`, basis: "REGISTRI", asOf: new Date(input.nowMs).toISOString(), sourceName: "Registri sumber daya" },
        ],
        who: internalWho(),
        how: {
          kind: "tugas_internal",
          checklist: [
            "Perbarui data unit yang berstatus unknown (kedaluwarsa) sebelum dipakai merencanakan.",
            "Hubungi unit bertugas/tersedia untuk memastikan kesiapan; kapasitas unknown tidak dihitung.",
          ],
        },
        missing: tentEntries.length ? [] : ["Registri sumber daya belum memuat tenda"],
        confidence: null,
        numbersUnconfirmed: unconfirmed(["mengungsiJiwa"]),
        versionKey: `${versionKey(impact, ["mengungsiJiwa"])}|${cap.fresh}|${cap.unknown}`,
      })
    );
  }

  // ---- A10 usulan Kelas Respons (hanya dari dampak; kapasitas tidak pernah menurunkan)
  const a10 = rules.aturan.A10!;
  const clsB = a10.ambang.kelasB as { jiwaMin: number; mengungsiJiwaMin: number; korbanMin: number };
  const clsA = a10.ambang.kelasA as { jiwaMin: number; mengungsiJiwaMin: number; korbanMin: number };
  const jiwaT = val(impact, "jiwaTerdampak");
  const jiwaPm = val(impact, "mengungsiJiwa");
  const korbanMin = (val(impact, "meninggal")?.min ?? 0) + (val(impact, "hilang")?.min ?? 0);
  const anyPositive = (jiwaT?.max ?? 0) > 0 || (jiwaPm?.max ?? 0) > 0 || CASUALTY_FIELDS.slice(0, 2).some((f) => (val(impact, f)?.max ?? 0) > 0);
  if (anyPositive) {
    const j = jiwaT?.min ?? 0;
    const p = jiwaPm?.min ?? 0;
    const cls: "A" | "B" | "C" =
      j >= clsA.jiwaMin || p >= clsA.mengungsiJiwaMin || korbanMin >= clsA.korbanMin
        ? "A"
        : j >= clsB.jiwaMin || p >= clsB.mengungsiJiwaMin || korbanMin >= clsB.korbanMin
          ? "B"
          : "C";
    const drivers: ImpactField[] = (["jiwaTerdampak", "mengungsiJiwa", "meninggal", "hilang"] as ImpactField[]).filter((f) => val(impact, f));
    trackDerived(drivers);
    const cap = input.registry !== undefined ? summarizeCapacity(input.registry, input.nowMs, staleHours) : null;
    out.push(
      buildCard(ctx, "A10", {
        incidentId: inc.id,
        headline: `Usulkan Kelas Respons ${cls} untuk ${hazard} di ${geo.region} (Internal MDMC (usulan))`,
        whyText: `Usulan Kelas ${cls} dihitung hanya dari skala dampak: ${drivers.map((f) => `${FIELD_LABEL[f]} ${textOf(val(impact, f)!)}`).join(", ")}. Ini usulan internal, bukan status resmi.${cap ? ` Kapasitas terdaftar: tersedia segar ${formatNumber(cap.fresh)}; unknown ${formatNumber(cap.unknown)} (tidak dihitung tersedia dan tidak menurunkan kelas).` : ""}${unconfirmed(drivers) ? ` ${unverifiedNote()}` : ""}`,
        figures: drivers.map((f) => figureOf(f, val(impact, f)!)),
        who: internalWho(),
        how: {
          kind: "tugas_internal",
          checklist: [
            "Bahas usulan kelas dengan Koordinator/Pimpinan MDMC; keputusan tetap pada manusia.",
            "Tampilkan lencana Internal MDMC (usulan); jangan menyalin ke kolom Status Resmi.",
            "Tinjau ulang kelas bila angka dampak berubah.",
          ],
        },
        confidence: minConfidence(impact, drivers),
        numbersUnconfirmed: unconfirmed(drivers),
        versionKey: `${versionKey(impact, drivers)}|${cls}`,
        proposedResponseClass: cls,
      })
    );
  }

  // ---- A8 fase surut/pulih
  const receding = presentFields.filter((f) => ["SURUT", "PULIH"].includes(val(impact, f)!.phase));
  if (receding.length) {
    const peakNotes = receding
      .filter((f) => impact!.peaks?.[f])
      .map((f) => `${FIELD_LABEL[f] ?? f}: puncak ${textOf(impact!.peaks![f]!)} -> sekarang ${textOf(val(impact, f)!)}`);
    out.push(
      buildCard(ctx, "A8", {
        incidentId: inc.id,
        headline: `Susun transisi pemulihan ${hazard} di ${geo.region}`,
        whyText: `Kejadian memasuki fase surut/pulih (${receding.map((f) => FIELD_LABEL[f] ?? f).join(", ")}).${peakNotes.length ? ` ${peakNotes.join("; ")}.` : ""}${missingBasics.some((m) => m.includes("pengungsi")) ? " Data pengungsi belum ada, sehingga kebutuhan dasar tidak dihitung." : ""}`,
        figures: receding.map((f) => figureOf(f, val(impact, f)!)),
        who: internalWho(),
        how: {
          kind: "tugas_internal",
          checklist: [
            "Rencanakan kaji kerusakan, sanitasi, dan risiko kesehatan lingkungan pascabanjir/longsor.",
            "Jangan menutup kejadian sebelum Gerbang G3 (penutupan kejadian) terpenuhi.",
            "Pantau kemungkinan kejadian susulan.",
          ],
        },
        missing: missingBasics.filter((m) => m.includes("pengungsi")),
        confidence: minConfidence(impact, receding),
        numbersUnconfirmed: unconfirmed(receding),
        versionKey: versionKey(impact, receding),
      })
    );
  }

  // ---- A11 belum ada angka dampak
  if (!hasValues) {
    out.push(
      buildCard(ctx, "A11", {
        incidentId: inc.id,
        headline: `Dapatkan angka dampak ${hazard} di ${geo.region} (Belum ada angka dampak)`,
        whyText: "Belum ada angka dampak dari sumber mana pun. Angka tidak ditampilkan sebagai nol; langkah berikut mencari datanya.",
        figures: [],
        who: coordWho(geo.bpbd),
        how: {
          kind: "permintaan_data",
          checklist: [
            "Telusuri laporan resmi BPBD/BNPB dan berita terbaru untuk angka KK, jiwa, rumah, dan pengungsi.",
            "Buat tugas ground check bila sumber belum ada.",
            "Kirim draf permintaan data ke BPBD lewat kotak keluar (DRY_RUN) setelah ada persetujuan penerima.",
          ],
          draftMessage: buildDraftMessage({
            kind: "permintaan_data",
            counterpart: geo.bpbd,
            incidentLabel: `${hazard} di ${geo.region}`,
            lines: ["Mohon informasi jumlah KK dan jiwa terdampak.", "Mohon informasi jumlah rumah terdampak dan pengungsi.", "Mohon informasi apakah ada korban."],
          }),
        },
        missing: ["Jumlah KK/jiwa terdampak", "Jumlah rumah terdampak", "Jumlah pengungsi", "Korban"],
        confidence: null,
        numbersUnconfirmed: false,
        versionKey: `${inc.id}|kosong`,
        extraAffordances: ["ground_check"],
      })
    );
  }

  // ---- A0 konfirmasi angka turunan/model (mendahului kartu keputusan berisiko tinggi)
  const hasHighRiskDerived = out.some((c) => ["A2", "A3", "A4", "A10"].includes(c.basis.ruleId)) && derivedDrivers.size > 0;
  if (hasHighRiskDerived) {
    const fields = [...derivedDrivers].sort();
    const jiwaFocus = derivedDrivers.has("mengungsiJiwa");
    const items = fields.map((f) => `${FIELD_LABEL[f] ?? f} ${textOf(val(impact, f)!)}`);
    out.push(
      buildCard(ctx, "A0", {
        incidentId: inc.id,
        headline: jiwaFocus ? `Konfirmasi jumlah jiwa pengungsi di ${geo.region} ke ${geo.bpbd}` : `Konfirmasi angka dampak turunan di ${geo.region} ke ${geo.bpbd}`,
        whyText: `Angka berikut hanya turunan/model, bukan laporan langsung: ${items.join(", ")}. Konfirmasi dahulu sebelum dipakai untuk keputusan. ${unverifiedNote()}`,
        figures: fields.map((f) => figureOf(f, val(impact, f)!)),
        who: coordWho(geo.bpbd),
        how: {
          kind: "permintaan_data",
          checklist: [
            `Minta angka terkini (${jiwaFocus ? "jumlah jiwa pengungsi" : "angka terdampak"}) dari ${geo.bpbd} atau posko.`,
            "Catat angka pengganti pada koreksi dampak (dengan alasan) agar kartu lain diperbarui.",
          ],
          draftMessage: buildDraftMessage({
            kind: "permintaan_data",
            counterpart: geo.bpbd,
            incidentLabel: `${hazard} di ${geo.region}`,
            lines: [`Mohon konfirmasi ${items.join("; ")} (angka kami masih turunan, bukan laporan langsung).`],
          }),
        },
        confidence: minConfidence(impact, fields),
        numbersUnconfirmed: true,
        versionKey: versionKey(impact, fields),
      })
    );
  }

  return sortActionCards(out);
}
