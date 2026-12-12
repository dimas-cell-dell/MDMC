import type { IncidentRegionScope } from "@/lib/types/incident";

/**
 * Tanggal rilis rujukan nyata katalog PVMBG lokal (ANTI-BUG #3: DILARANG timestamp sintetis `now - 4 jam`).
 */
export const PVMBG_CATALOG_RELEASE_DATE = "2026-12-01T00:00:00+07:00";

export type VolcanoActivityLevelLabel =
  | "Level I Normal"
  | "Level II Waspada"
  | "Level III Siaga"
  | "Level IV Awas";

export interface PvmbgVolcanoEntry {
  id: string;
  name: string;
  provinceName: string;
  kabupatenNames: string[];
  regionScope: IncidentRegionScope;
  coordinates: [number, number]; // [lng, lat]
  elevationM: number;
  levelNumber: 1 | 2 | 3 | 4;
  activityLevel: VolcanoActivityLevelLabel;
  dangerRadiusKm: number;
  officialStatus: string;
  recommendation: string;
  dataOrigin: "live_magma" | "katalog_pvmbg";
  releasedAt: string;
  sourceUrl: string;
}

interface VolcanoSeedDef {
  slug: string;
  name: string;
  provinceName: string;
  kabupatenNames: string[];
  regionScope?: IncidentRegionScope;
  lat: number;
  lng: number;
  elevationM: number;
  levelNumber: 1 | 2 | 3 | 4;
  dangerRadiusKm: number;
  recommendation: string;
}

export const VOLCANO_LEVEL_LABELS: Record<1 | 2 | 3 | 4, VolcanoActivityLevelLabel> = {
  1: "Level I Normal",
  2: "Level II Waspada",
  3: "Level III Siaga",
  4: "Level IV Awas",
};

const VOLCANO_SEEDS: readonly VolcanoSeedDef[] = [
  {
    slug: "merapi",
    name: "Gunung Merapi",
    provinceName: "Daerah Istimewa Yogyakarta",
    kabupatenNames: ["Sleman", "Magelang", "Boyolali", "Klaten"],
    regionScope: "DIY",
    lat: -7.5407,
    lng: 110.4457,
    elevationM: 2968,
    levelNumber: 3,
    dangerRadiusKm: 7,
    recommendation:
      "Potensi guguran lava & awan panas pada sektor selatan–barat daya (Kali Boyong, Bedog, Krasak, Bebeng) maks 7 km & sektor tenggara (Kali Woro–Gendol) maks 5 km.",
  },
  {
    slug: "lewotobi-laki-laki",
    name: "Gunung Lewotobi Laki-Laki",
    provinceName: "Nusa Tenggara Timur",
    kabupatenNames: ["Flores Timur"],
    lat: -8.5422,
    lng: 122.775,
    elevationM: 1584,
    levelNumber: 4,
    dangerRadiusKm: 7,
    recommendation:
      "Tidak beraktivitas dalam radius 6–7 km dari pusat erupsi; waspadai banjir lahar hujan pada sungai berhulu di puncak.",
  },
  {
    slug: "semeru",
    name: "Gunung Semeru",
    provinceName: "Jawa Timur",
    kabupatenNames: ["Lumajang", "Malang"],
    lat: -8.108,
    lng: 112.922,
    elevationM: 3676,
    levelNumber: 3,
    dangerRadiusKm: 8,
    recommendation:
      "Tidak melakukan aktivitas di sektor tenggara sepanjang Besuk Kobokan sejauh 8–13 km dari puncak.",
  },
  {
    slug: "ibu",
    name: "Gunung Ibu",
    provinceName: "Maluku Utara",
    kabupatenNames: ["Halmahera Barat"],
    lat: 1.488,
    lng: 127.63,
    elevationM: 1325,
    levelNumber: 3,
    dangerRadiusKm: 5,
    recommendation:
      "Tidak beraktivitas dalam radius 4 km dan perluasan sektoral 5 km arah bukaan kawah utara; gunakan masker saat hujan abu.",
  },
  {
    slug: "marapi",
    name: "Gunung Marapi",
    provinceName: "Sumatra Barat",
    kabupatenNames: ["Agam", "Tanah Datar"],
    lat: -0.381,
    lng: 100.473,
    elevationM: 2891,
    levelNumber: 3,
    dangerRadiusKm: 4.5,
    recommendation:
      "Larangan aktivitas radius 4,5 km dari Kawah Verbeek dan kewaspadaan lahar dingin pada aliran sungai berhulu di puncak.",
  },
  {
    slug: "ili-lewotolok",
    name: "Gunung Ili Lewotolok",
    provinceName: "Nusa Tenggara Timur",
    kabupatenNames: ["Lembata"],
    lat: -8.272,
    lng: 123.505,
    elevationM: 1423,
    levelNumber: 3,
    dangerRadiusKm: 4,
    recommendation:
      "Waspadai guguran lava dan awan panas dalam radius 3–4 km dari puncak kawah.",
  },
  {
    slug: "dukono",
    name: "Gunung Dukono",
    provinceName: "Maluku Utara",
    kabupatenNames: ["Halmahera Utara"],
    lat: 1.693,
    lng: 127.894,
    elevationM: 1229,
    levelNumber: 2,
    dangerRadiusKm: 3,
    recommendation:
      "Hindari pendakian dan aktivitas dalam radius 3 km dari Kawah Malupang Warirang; siagakan masker N95 untuk abu vulkanik.",
  },
  {
    slug: "ruang",
    name: "Gunung Ruang",
    provinceName: "Sulawesi Utara",
    kabupatenNames: ["Kepulauan Siau Tagulandang Biaro"],
    lat: 2.303,
    lng: 125.369,
    elevationM: 725,
    levelNumber: 2,
    dangerRadiusKm: 4,
    recommendation:
      "Waspadai potensi lontaran batu pijar & awan panas di sekitar Pulau Ruang.",
  },
  {
    slug: "karangetang",
    name: "Gunung Karangetang",
    provinceName: "Sulawesi Utara",
    kabupatenNames: ["Kepulauan Siau Tagulandang Biaro"],
    lat: 2.781,
    lng: 125.407,
    elevationM: 1784,
    levelNumber: 2,
    dangerRadiusKm: 2.5,
    recommendation:
      "Tidak mendekati kawah utama dalam radius 2,5 km dan perluasan sektoral selatan–tenggara.",
  },
  {
    slug: "awu",
    name: "Gunung Awu",
    provinceName: "Sulawesi Utara",
    kabupatenNames: ["Kepulauan Sangihe"],
    lat: 3.689,
    lng: 125.447,
    elevationM: 1320,
    levelNumber: 3,
    dangerRadiusKm: 5,
    recommendation:
      "Tidak beraktivitas di dalam radius 5 km dari kawah puncak Gunung Awu.",
  },
  {
    slug: "sinabung",
    name: "Gunung Sinabung",
    provinceName: "Sumatra Utara",
    kabupatenNames: ["Karo"],
    lat: 3.17,
    lng: 98.392,
    elevationM: 2460,
    levelNumber: 2,
    dangerRadiusKm: 3,
    recommendation:
      "Hindari aktivitas pada radius 3 km dari puncak dan sektor tenggara–timur.",
  },
  {
    slug: "kerinci",
    name: "Gunung Kerinci",
    provinceName: "Jambi",
    kabupatenNames: ["Kerinci", "Solok Selatan"],
    lat: -1.697,
    lng: 101.264,
    elevationM: 3805,
    levelNumber: 2,
    dangerRadiusKm: 3,
    recommendation:
      "Tidak mendaki kawah puncak dalam radius 3 km; jalur penerbangan menghindari sekitar puncak.",
  },
  {
    slug: "dempo",
    name: "Gunung Dempo",
    provinceName: "Sumatra Selatan",
    kabupatenNames: ["Pagar Alam", "Lahat"],
    lat: -4.016,
    lng: 103.128,
    elevationM: 3173,
    levelNumber: 2,
    dangerRadiusKm: 2,
    recommendation:
      "Hindari mendekati kawah puncak dalam radius 1–2 km karena potensi freatik mendadak.",
  },
  {
    slug: "anak-krakatau",
    name: "Gunung Anak Krakatau",
    provinceName: "Lampung",
    kabupatenNames: ["Lampung Selatan"],
    lat: -6.102,
    lng: 105.423,
    elevationM: 157,
    levelNumber: 2,
    dangerRadiusKm: 5,
    recommendation:
      "Nelayan dan wisatawan tidak mendekati tubuh Gunung Anak Krakatau dalam radius 5 km.",
  },
  {
    slug: "slamet",
    name: "Gunung Slamet",
    provinceName: "Jawa Tengah",
    kabupatenNames: ["Banyumas", "Purbalingga", "Pemalang", "Tegal", "Brebes"],
    lat: -7.242,
    lng: 109.208,
    elevationM: 3428,
    levelNumber: 2,
    dangerRadiusKm: 2,
    recommendation:
      "Tidak beraktivitas dalam radius 2 km dari kawah puncak Gunung Slamet.",
  },
  {
    slug: "dieng",
    name: "Gunung Dieng",
    provinceName: "Jawa Tengah",
    kabupatenNames: ["Banjarnegara", "Wonosobo"],
    lat: -7.203,
    lng: 109.908,
    elevationM: 2565,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation:
      "Waspadai konsentrasi gas CO2 di sekitar Kawah Timbang dan Kawah Sileri.",
  },
  {
    slug: "bromo",
    name: "Gunung Bromo",
    provinceName: "Jawa Timur",
    kabupatenNames: ["Probolinggo", "Pasuruan", "Lumajang", "Malang"],
    lat: -7.942,
    lng: 112.95,
    elevationM: 2329,
    levelNumber: 2,
    dangerRadiusKm: 1,
    recommendation:
      "Wisatawan dan masyarakat tidak memasuki kawasan dalam radius 1 km dari kawah aktif Bromo.",
  },
  {
    slug: "raung",
    name: "Gunung Raung",
    provinceName: "Jawa Timur",
    kabupatenNames: ["Banyuwangi", "Bondowoso", "Jember"],
    lat: -8.125,
    lng: 114.042,
    elevationM: 3332,
    levelNumber: 2,
    dangerRadiusKm: 3,
    recommendation:
      "Tidak mendekati pusat erupsi di kawah puncak dalam radius 3 km.",
  },
  {
    slug: "ijen",
    name: "Gunung Ijen",
    provinceName: "Jawa Timur",
    kabupatenNames: ["Banyuwangi", "Bondowoso"],
    lat: -8.058,
    lng: 114.242,
    elevationM: 2386,
    levelNumber: 2,
    dangerRadiusKm: 1.5,
    recommendation:
      "Tidak mendekati bibir kawah atau menuruni danau kawah; waspadai gas belerang beracun.",
  },
  {
    slug: "kelud",
    name: "Gunung Kelud",
    provinceName: "Jawa Timur",
    kabupatenNames: ["Kediri", "Blitar", "Malang"],
    lat: -7.93,
    lng: 112.308,
    elevationM: 1731,
    levelNumber: 1,
    dangerRadiusKm: 1.5,
    recommendation:
      "Aktivitas normal; pantau perkembangan seismik dan suhu danau kawah dari PVMBG.",
  },
  {
    slug: "agung",
    name: "Gunung Agung",
    provinceName: "Bali",
    kabupatenNames: ["Karangasem"],
    lat: -8.343,
    lng: 115.508,
    elevationM: 3031,
    levelNumber: 1,
    dangerRadiusKm: 2,
    recommendation:
      "Status Normal; hindari bermalam di area kawah puncak saat cuaca ekstrem.",
  },
  {
    slug: "batur",
    name: "Gunung Batur",
    provinceName: "Bali",
    kabupatenNames: ["Bangli"],
    lat: -8.242,
    lng: 115.375,
    elevationM: 1717,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation:
      "Status Normal; ikuti jalur pendakian resmi dan arahan BPBD Bali.",
  },
  {
    slug: "rinjani",
    name: "Gunung Rinjani",
    provinceName: "Nusa Tenggara Barat",
    kabupatenNames: ["Lombok Timur", "Lombok Utara", "Lombok Tengah"],
    lat: -8.411,
    lng: 116.457,
    elevationM: 3726,
    levelNumber: 2,
    dangerRadiusKm: 1.5,
    recommendation:
      "Hindari berkemah di sekitar kerucut Gunung Barujari di dalam kaldera Segara Anak.",
  },
  {
    slug: "sangeangapi",
    name: "Gunung Sangeangapi",
    provinceName: "Nusa Tenggara Barat",
    kabupatenNames: ["Bima"],
    lat: -8.2,
    lng: 119.07,
    elevationM: 1949,
    levelNumber: 2,
    dangerRadiusKm: 3,
    recommendation:
      "Waspadai aktivitas hembusan abu dan aliran piroklastik di sekitar pulau gunung api.",
  },
  {
    slug: "tambora",
    name: "Gunung Tambora",
    provinceName: "Nusa Tenggara Barat",
    kabupatenNames: ["Dompu", "Bima"],
    lat: -8.247,
    lng: 117.991,
    elevationM: 2850,
    levelNumber: 1,
    dangerRadiusKm: 2,
    recommendation:
      "Status Normal; pemantauan berkala dilakukan Pos Pengamatan Gunung Api PVMBG.",
  },
  {
    slug: "lokon",
    name: "Gunung Lokon",
    provinceName: "Sulawesi Utara",
    kabupatenNames: ["Tomohon", "Minahasa"],
    lat: 1.358,
    lng: 124.792,
    elevationM: 1580,
    levelNumber: 2,
    dangerRadiusKm: 1.5,
    recommendation:
      "Tidak mendekati Kawah Tompaluan dalam radius 1,5 km karena potensi erupsi freatik.",
  },
  {
    slug: "soputan",
    name: "Gunung Soputan",
    provinceName: "Sulawesi Utara",
    kabupatenNames: ["Minahasa Tenggara", "Minahasa Selatan"],
    lat: 1.112,
    lng: 124.737,
    elevationM: 1785,
    levelNumber: 2,
    dangerRadiusKm: 4,
    recommendation:
      "Hindari aktivitas dalam radius 1,5–4 km arah barat–barat daya bukaan kawah.",
  },
  {
    slug: "mahawu",
    name: "Gunung Mahawu",
    provinceName: "Sulawesi Utara",
    kabupatenNames: ["Tomohon"],
    lat: 1.358,
    lng: 124.858,
    elevationM: 1324,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation: "Status Normal; pantau informasi resmi MAGMA Indonesia.",
  },
  {
    slug: "gamalama",
    name: "Gunung Gamalama",
    provinceName: "Maluku Utara",
    kabupatenNames: ["Ternate"],
    lat: 0.808,
    lng: 127.333,
    elevationM: 1715,
    levelNumber: 2,
    dangerRadiusKm: 1.5,
    recommendation:
      "Tidak beraktivitas dalam radius 1,5 km dari kawah puncak; waspadai lahar hujan di alur sungai Kota Ternate.",
  },
  {
    slug: "gamkonora",
    name: "Gunung Gamkonora",
    provinceName: "Maluku Utara",
    kabupatenNames: ["Halmahera Barat"],
    lat: 1.375,
    lng: 127.533,
    elevationM: 1635,
    levelNumber: 2,
    dangerRadiusKm: 1.5,
    recommendation: "Hindari pendakian mendekati kawah puncak radius 1,5 km.",
  },
  {
    slug: "banda-api",
    name: "Gunung Banda Api",
    provinceName: "Maluku",
    kabupatenNames: ["Maluku Tengah"],
    lat: -4.523,
    lng: 129.881,
    elevationM: 641,
    levelNumber: 2,
    dangerRadiusKm: 1,
    recommendation:
      "Waspadai aktivitas vulkanik dangkal di Kepulauan Banda; patuhi arahan BPBD Maluku.",
  },
  {
    slug: "gede",
    name: "Gunung Gede",
    provinceName: "Jawa Barat",
    kabupatenNames: ["Cianjur", "Sukabumi", "Bogor"],
    lat: -6.77,
    lng: 106.965,
    elevationM: 2958,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation: "Status Normal; hindari bermalam di bibir Kawah Wadon.",
  },
  {
    slug: "salak",
    name: "Gunung Salak",
    provinceName: "Jawa Barat",
    kabupatenNames: ["Bogor", "Sukabumi"],
    lat: -6.716,
    lng: 106.733,
    elevationM: 2211,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation: "Status Normal; waspadai gas beracun di Kawah Ratu.",
  },
  {
    slug: "tangkuban-parahu",
    name: "Gunung Tangkuban Parahu",
    provinceName: "Jawa Barat",
    kabupatenNames: ["Bandung Barat", "Subang"],
    lat: -6.76,
    lng: 107.61,
    elevationM: 2084,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation:
      "Status Normal; pengunjung tidak turun ke dasar Kawah Ratu maupun Kawah Upas.",
  },
  {
    slug: "papandayan",
    name: "Gunung Papandayan",
    provinceName: "Jawa Barat",
    kabupatenNames: ["Garut"],
    lat: -7.319,
    lng: 107.731,
    elevationM: 2665,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation: "Status Normal; patuhi rambu kawasan solfatara.",
  },
  {
    slug: "guntur",
    name: "Gunung Guntur",
    provinceName: "Jawa Barat",
    kabupatenNames: ["Garut"],
    lat: -7.143,
    lng: 107.84,
    elevationM: 2249,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation: "Status Normal; pemantauan seismik kontinu oleh PVMBG.",
  },
  {
    slug: "galunggung",
    name: "Gunung Galunggung",
    provinceName: "Jawa Barat",
    kabupatenNames: ["Tasikmalaya"],
    lat: -7.25,
    lng: 108.058,
    elevationM: 2168,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation: "Status Normal; pantau debit air danau kawah saat musim hujan.",
  },
  {
    slug: "ciremai",
    name: "Gunung Ciremai",
    provinceName: "Jawa Barat",
    kabupatenNames: ["Kuningan", "Majalengka"],
    lat: -6.892,
    lng: 108.407,
    elevationM: 3078,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation: "Status Normal; waspadai potensi karhutla lereng saat kemarau.",
  },
  {
    slug: "sindoro",
    name: "Gunung Sindoro",
    provinceName: "Jawa Tengah",
    kabupatenNames: ["Temanggung", "Wonosobo"],
    lat: -7.3,
    lng: 109.992,
    elevationM: 3136,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation: "Status Normal; waspadai bau gas belerang di sekitar puncak.",
  },
  {
    slug: "sumbing",
    name: "Gunung Sumbing",
    provinceName: "Jawa Tengah",
    kabupatenNames: ["Magelang", "Temanggung", "Wonosobo"],
    lat: -7.384,
    lng: 110.07,
    elevationM: 3371,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation: "Status Normal; pantau informasi resmi Pos Pengamatan PVMBG.",
  },
  {
    slug: "rokatenda",
    name: "Gunung Rokatenda (Paluweh)",
    provinceName: "Nusa Tenggara Timur",
    kabupatenNames: ["Sikka"],
    lat: -8.32,
    lng: 121.708,
    elevationM: 875,
    levelNumber: 2,
    dangerRadiusKm: 3,
    recommendation:
      "Waspadai kubah lava dan potensi awan panas guguran di Pulau Palue.",
  },
  {
    slug: "egon",
    name: "Gunung Egon",
    provinceName: "Nusa Tenggara Timur",
    kabupatenNames: ["Sikka"],
    lat: -8.676,
    lng: 122.455,
    elevationM: 1703,
    levelNumber: 2,
    dangerRadiusKm: 1.5,
    recommendation:
      "Hindari area kawah radius 1,5 km karena potensi gas vulkanik beracun.",
  },
  {
    slug: "sirung",
    name: "Gunung Sirung",
    provinceName: "Nusa Tenggara Timur",
    kabupatenNames: ["Alor"],
    lat: -8.508,
    lng: 124.13,
    elevationM: 862,
    levelNumber: 2,
    dangerRadiusKm: 1.5,
    recommendation:
      "Waspadai hembusan gas dan potensi erupsi freatik di Pulau Pantar.",
  },
  {
    slug: "inerie",
    name: "Gunung Inierie",
    provinceName: "Nusa Tenggara Timur",
    kabupatenNames: ["Ngada"],
    lat: -8.875,
    lng: 120.95,
    elevationM: 2245,
    levelNumber: 1,
    dangerRadiusKm: 1,
    recommendation: "Status Normal; pemantauan berkala PVMBG.",
  },
  {
    slug: "seulawah-agam",
    name: "Gunung Seulawah Agam",
    provinceName: "Aceh",
    kabupatenNames: ["Aceh Besar", "Pidie"],
    lat: 5.448,
    lng: 95.658,
    elevationM: 1810,
    levelNumber: 1,
    dangerRadiusKm: 1.5,
    recommendation: "Status Normal; pantau aktivitas solfatara Kawah Heutsz.",
  },
];

export const PVMBG_VOLCANO_CATALOG: readonly PvmbgVolcanoEntry[] = VOLCANO_SEEDS.map(
  (v) => {
    const activityLevel = VOLCANO_LEVEL_LABELS[v.levelNumber];
    return {
      id: `pvmbg_${v.slug}`,
      name: v.name,
      provinceName: v.provinceName,
      kabupatenNames: [...v.kabupatenNames],
      regionScope: v.regionScope ?? "NASIONAL",
      coordinates: [v.lng, v.lat],
      elevationM: v.elevationM,
      levelNumber: v.levelNumber,
      activityLevel,
      dangerRadiusKm: v.dangerRadiusKm,
      officialStatus: `PVMBG/MAGMA (Katalog Rujukan): ${v.name} — ${activityLevel} (Radius Bahaya ${v.dangerRadiusKm} km)`,
      recommendation: v.recommendation,
      dataOrigin: "katalog_pvmbg",
      releasedAt: PVMBG_CATALOG_RELEASE_DATE,
      sourceUrl: "https://magma.esdm.go.id/v1/gunung-api/tingkat-aktivitas",
    };
  }
);
