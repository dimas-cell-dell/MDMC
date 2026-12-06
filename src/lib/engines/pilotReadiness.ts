import type { MdisDb } from "@/db";
import { aumAssets, fictionalPersonnel, orgUnits } from "@/db/schema";
import { PWM_38_LIST, type PwmProvince } from "@/lib/live/pwm-roadmap";
import { getWorldOperationalFacts } from "@/lib/world/facts";

export const DIY_FIVE_PDM: ReadonlyArray<{
  pdmId: string;
  kabupaten: string;
  name: string;
}> = [
  { pdmId: "pdm_sleman", kabupaten: "Sleman", name: "PDM Sleman" },
  { pdmId: "pdm_bantul", kabupaten: "Bantul", name: "PDM Bantul" },
  {
    pdmId: "pdm_kota_yogyakarta",
    kabupaten: "Kota Yogyakarta",
    name: "PDM Kota Yogyakarta",
  },
  {
    pdmId: "pdm_kulon_progo",
    kabupaten: "Kulon Progo",
    name: "PDM Kulon Progo",
  },
  {
    pdmId: "pdm_gunungkidul",
    kabupaten: "Gunungkidul",
    name: "PDM Gunungkidul",
  },
];

export interface PdmReadinessScore {
  pdmId: string;
  name: string;
  kabupaten: string;
  hasActiveMdmc: boolean;
  totalUnits: number;
  knownUnits: number;
  unknownUnits: number;
  pcmCount: number;
  prmCount: number;
  aumCount: number;
  aumKnownCount: number;
  personnelCount: number;
  scorePct: number;
  readinessTier: "Siap Pilot" | "Perlu Lengkapi Kapasitas" | "Prioritas Impor SICARA";
  nextAction: string;
}

export interface PilotRequirementItem {
  id: string;
  order: number;
  title: string;
  owner: string;
  deliverable: string;
  timeline: string;
}

export interface LimitationItem {
  id: string;
  category: string;
  title: string;
  detail: string;
  mitigation: string;
}

export interface PilotReadinessSnapshot {
  worldTime: string;
  fingerprintShort: string;
  averageDiyScorePct: number;
  totalKnownUnits: number;
  totalUnknownUnits: number;
  totalAumMapped: number;
  totalFictionalPersonnel: number;
  pdmScores: PdmReadinessScore[];
  pilotRequirements: readonly PilotRequirementItem[];
  limitations: readonly LimitationItem[];
  nationalOverview: {
    totalPwm: number;
    pilotActiveCount: number;
    readyReplicationCount: number;
    mappingStageCount: number;
    byRegion: Array<{
      region: PwmProvince["region"];
      total: number;
      pilotActive: number;
      siapReplikasi: number;
      tahapPemetaan: number;
    }>;
    pwmList: readonly PwmProvince[];
  };
  decisionRequests: readonly string[];
  dataStatus: "SIMULASI";
}

export const PILOT_REQUIREMENTS: readonly PilotRequirementItem[] = [
  {
    id: "req_sicara",
    order: 1,
    title: "Ekspor Struktur Resmi PCM & PRM DIY dari SICARA",
    owner: "PWM DIY · Majelis Pustaka & Informasi / Operator SICARA",
    deliverable:
      "Berkas sinkronisasi pohon organisasi resmi 5 PDM, seluruh PCM, dan PRM se-DIY untuk menggantikan sampel simulasi.",
    timeline: "Bulan 1 Pilot (Minggu 1–3)",
  },
  {
    id: "req_kapasitas_pdm",
    order: 2,
    title: "Impor Data Kapasitas Nyata 5 PDM DIY & Aset AUM",
    owner: "MDMC PWM DIY bersama 5 MDMC PDM & Jaringan RS PKU / AUM",
    deliverable:
      "Pengisian jumlah relawan terlatih per 10 kompetensi, ambulans, dapur umum, dan kapasitas AUM sehingga status kapasitas 'unknown' terkonversi menjadi data riil terverifikasi.",
    timeline: "Bulan 1–2 Pilot (Minggu 3–6)",
  },
  {
    id: "req_sk_parameter",
    order: 3,
    title: "Penetapan SK Parameter Ambang Siaga, Kelas Respons, & 1 Latihan Gabungan",
    owner: "Pimpinan MDMC PP & PWM DIY",
    deliverable:
      "Pengesahan resmi ambang curah hujan Siaga, rasio kecukupan Kelas C/B/A, parameter kebutuhan 7 bencana, serta validasi lapangan lewat 1 latihan gabungan DIY.",
    timeline: "Bulan 2–3 Pilot (Minggu 7–12)",
  },
];

export const PROTOTYPE_LIMITATIONS: readonly LimitationItem[] = [
  {
    id: "lim_hazard_model",
    category: "Model Bahaya Konseptual",
    title: "Model Lahar (mdis-lahar-0.1) & Banjir Belum Tervalidasi Probabilistik",
    detail:
      "Poligon aliran lahar dingin Kali Gendol–Boyong dan banjir Kali Opak–Oyo berstatus probability_validated=false dan memakai pendekatan buffer koridor sungai untuk kebutuhan prototipe.",
    mitigation:
      "Pada fase produksi, integrasikan peta bahaya resmi PVMBG/BPPTKG, InaRISK BNPB, dan pemodelan hidrologi BBWS.",
  },
  {
    id: "lim_simulated_data",
    category: "Data Populasi, Kapasitas, & Identitas",
    title: "Seluruh Angka Penduduk, Relawan, Kontak, dan Rekening Bersifat SIMULASI",
    detail:
      "Tidak ada nama orang nyata, nomor HP nyata, atau rekening bank nyata. Sebagian unit sengaja berstatus 'unknown' guna membuktikan kejujuran sistem tidak mengarang angka kapasitas.",
    mitigation:
      "Ganti dengan data tervalidasi 5 PDM DIY dan SICARA melalui proses onboarding pilot 3 bulan dengan kontrol privasi ketat.",
  },
  {
    id: "lim_official_status",
    category: "Pemisahan Kewenangan Pemerintah",
    title: "Tingkat Siaga & Kelas Respons MDMC Bukan Status Resmi BMKG/BNPB/BPBD",
    detail:
      "Mode Live baru menyambung feed gempa resmi publik BMKG (TEWS). Status gunung api PVMBG dan status darurat BNPB/BPBD di Mode Simulasi diinput manual secara terpisah.",
    mitigation:
      "Tetap pertahankan kolom Status Resmi terpisah dan tambahkan konektor resmi MAGMA Indonesia & peringatan dini BMKG di tahap lanjut.",
  },
  {
    id: "lim_rule_ratification",
    category: "Tata Kelola Aturan",
    title: "Korpus Aturan & Pengesahan di Prototipe Bersifat Demo",
    detail:
      "Korpus referensi memuat ringkasan rujukan pasal untuk verifikasi alur USULAN -> DISAHKAN dan cek konflik SK PP 264/2012, bukan pengganti naskah resmi PP Muhammadiyah.",
    mitigation:
      "Unggah naskah PDF resmi bertanda tangan PP Muhammadiyah / LPB PP saat implementasi pilot dan libatkan majelis/pimpinan berwenang.",
  },
  {
    id: "lim_sqlite_scale",
    category: "Infrastruktur Basis Data Nasional",
    title: "Prototipe Lokal Memakai SQLite (@libsql/client) untuk Keandalan Luring",
    detail:
      "SQLite lokal sangat ideal untuk laptop presentasi dan skenario sinyal putus, namun replikasi operasional 38 PWM bersamaan memerlukan basis data terpusat.",
    mitigation:
      "Skema Drizzle ORM telah dirancang siap migrasi ke PostgreSQL + PostGIS untuk server pusat MDMC PP dengan sinkronisasi luring di perangkat lapangan.",
  },
];

export const PILOT_DECISION_REQUESTS: readonly string[] = [
  "Validasi konsep arsitektur MDIS — pemisahan Dua Jalur Persyarikatan, mesin kebutuhan 7 bencana, QRD <= 5 detik, dan kejujuran kapasitas unknown.",
  "Persetujuan Pilot 3 Bulan di MDMC Wilayah DIY (ekspor SICARA, impor kapasitas nyata 5 PDM, penetapan SK parameter pimpinan, dan 1 latihan gabungan).",
  "Mandat peta jalan pengembangan tahap lanjut agar hasil pilot DIY menjadi standar Region Pack untuk replikasi ke 38 PWM se-Indonesia.",
];

export async function getPilotReadinessSnapshot(
  db: MdisDb
): Promise<PilotReadinessSnapshot> {
  const [facts, allOrgs, allAssets, allPersonnel] = await Promise.all([
    getWorldOperationalFacts(db),
    db.select().from(orgUnits),
    db.select().from(aumAssets),
    db.select().from(fictionalPersonnel),
  ]);

  const pdmScores: PdmReadinessScore[] = DIY_FIVE_PDM.map((pdm) => {
    const kabOrgs = allOrgs.filter(
      (o) =>
        o.kabupaten === pdm.kabupaten &&
        o.level !== "pusat" &&
        o.level !== "wilayah" &&
        o.id !== "pdm_uji_tanpa_mdmc"
    );
    const pdmRow = kabOrgs.find((o) => o.id === pdm.pdmId);
    const mdmcRow = kabOrgs.find(
      (o) => o.orgType === "mdmc" && o.parentId === pdm.pdmId
    );
    const hasActiveMdmc = Boolean(pdmRow?.hasMdmcUnit && mdmcRow);

    const totalUnits = kabOrgs.length;
    const knownUnits = kabOrgs.filter((o) => o.capacityStatus === "known").length;
    const unknownUnits = totalUnits - knownUnits;
    const pcmCount = kabOrgs.filter((o) => o.level === "cabang").length;
    const prmCount = kabOrgs.filter((o) => o.level === "ranting").length;

    const kabAssets = allAssets.filter((a) => a.kabupaten === pdm.kabupaten);
    const aumCount = kabAssets.length;
    const aumKnownCount = kabAssets.filter(
      (a) => a.capacityStatus === "known"
    ).length;

    const personnelCount = allPersonnel.filter(
      (p) => p.kabupaten === pdm.kabupaten
    ).length;

    // Rumus transparan skor kesiapan data (0..100):
    // 25% unit MDMC aktif + 30% rasio unit kapasitas terdata (known) + 20% aset AUM terpetakan + 15% cakupan PCM/PRM + 10% relawan terdata
    const mdmcScore = hasActiveMdmc ? 25 : 0;
    const knownRatio = totalUnits > 0 ? knownUnits / totalUnits : 0;
    const knownScore = Math.round(knownRatio * 30);
    const aumScore = Math.min(20, Math.round((aumKnownCount / 3) * 20));
    const treeScore = Math.min(15, Math.round(((pcmCount + prmCount) / 6) * 15));
    const volScore = Math.min(10, Math.round((personnelCount / 10) * 10));
    const scorePct = Math.min(
      100,
      mdmcScore + knownScore + aumScore + treeScore + volScore
    );

    let readinessTier: PdmReadinessScore["readinessTier"] =
      "Prioritas Impor SICARA";
    let nextAction =
      "Impor pohon PCM/PRM dari SICARA dan lengkapi kapasitas unit berstatus unknown.";

    if (scorePct >= 75) {
      readinessTier = "Siap Pilot";
      nextAction =
        unknownUnits > 0
          ? `Lengkapi ${unknownUnits} unit kapasitas unknown & uji latihan gabungan.`
          : "Siap verifikasi lapangan & sinkronisasi SICARA penuh.";
    } else if (scorePct >= 50) {
      readinessTier = "Perlu Lengkapi Kapasitas";
      nextAction = `Prioritaskan pendataan ${unknownUnits} unit unknown & perluas pemetaan PCM/PRM (${pcmCount} PCM, ${prmCount} PRM saat ini).`;
    }

    return {
      pdmId: pdm.pdmId,
      name: pdm.name,
      kabupaten: pdm.kabupaten,
      hasActiveMdmc,
      totalUnits,
      knownUnits,
      unknownUnits,
      pcmCount,
      prmCount,
      aumCount,
      aumKnownCount,
      personnelCount,
      scorePct,
      readinessTier,
      nextAction,
    };
  });

  const averageDiyScorePct = Math.round(
    pdmScores.reduce((sum, p) => sum + p.scorePct, 0) /
      Math.max(1, pdmScores.length)
  );

  const regionOrder: readonly PwmProvince["region"][] = [
    "Sumatra",
    "Jawa",
    "Bali & Nusa Tenggara",
    "Kalimantan",
    "Sulawesi",
    "Maluku & Papua",
  ];

  const byRegion = regionOrder.map((region) => {
    const items = PWM_38_LIST.filter((p) => p.region === region);
    return {
      region,
      total: items.length,
      pilotActive: items.filter((p) => p.status === "pilot_aktif").length,
      siapReplikasi: items.filter((p) => p.status === "siap_replikasi").length,
      tahapPemetaan: items.filter((p) => p.status === "tahap_pemetaan").length,
    };
  });

  const totalKnownUnits =
    allOrgs.filter((o) => o.capacityStatus === "known").length +
    allAssets.filter((a) => a.capacityStatus === "known").length;
  const totalUnknownUnits =
    allOrgs.filter((o) => o.capacityStatus === "unknown").length +
    allAssets.filter((a) => a.capacityStatus === "unknown").length;

  return {
    worldTime: facts.worldTime,
    fingerprintShort: facts.fingerprint.slice(0, 14),
    averageDiyScorePct,
    totalKnownUnits,
    totalUnknownUnits,
    totalAumMapped: allAssets.length,
    totalFictionalPersonnel: allPersonnel.length,
    pdmScores,
    pilotRequirements: PILOT_REQUIREMENTS,
    limitations: PROTOTYPE_LIMITATIONS,
    nationalOverview: {
      totalPwm: PWM_38_LIST.length,
      pilotActiveCount: PWM_38_LIST.filter((p) => p.status === "pilot_aktif")
        .length,
      readyReplicationCount: PWM_38_LIST.filter(
        (p) => p.status === "siap_replikasi"
      ).length,
      mappingStageCount: PWM_38_LIST.filter(
        (p) => p.status === "tahap_pemetaan"
      ).length,
      byRegion,
      pwmList: PWM_38_LIST,
    },
    decisionRequests: PILOT_DECISION_REQUESTS,
    dataStatus: "SIMULASI",
  };
}
